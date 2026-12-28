import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { deleteField } from '@angular/fire/firestore';
import { EMPTY, Observable, catchError, map, of } from 'rxjs';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { StaleReadsService } from './stale-reads.service';
import {
  AggregateAnswer,
  AggregateOperation,
  SEARCH_SCOPE_CATEGORY_ID_MAX_LENGTH,
  SearchAnswerRecord,
  SearchRecord,
  TransactionFilters,
  baseCurrencyOf,
} from '../../models';
import {
  SearchAnswerSnapshot,
  SearchFilterSnapshot,
  buildAnswerFields,
  buildFilterFields,
  searchRecordDedupeKey,
} from '../utils/search-answer.utils';
import { optionalTimestamp, reviveTimestamp } from '../utils/backup-revive.utils';
import { listenerStopped, readFailed } from '../utils/firebase-error.utils';

export const MAX_SEARCH_ANSWERS = 50;

/**
 * Per-user history of interpreted smart searches, one Firestore subcollection
 * (`users/{uid}/searchAnswers`). Two kinds share it: an aggregate record is a
 * snapshot of the figures at `computedAt` over a resolved scope, a filter
 * record is the scope alone. Both cost the same model call, which is why both
 * are worth storing.
 *
 * Re-asking the same question over the same scope reuses the one record
 * instead of duplicating it — refreshing its figures for an aggregate, its
 * recency for a filter. The newest MAX_SEARCH_ANSWERS unpinned records win;
 * the rest are pruned on write.
 */
@Injectable({ providedIn: 'root' })
export class SearchAnswerHistoryService {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);
  private staleReads = inject(StaleReadsService);

  /** All records, lastUsedAt desc (the query order). */
  private allAnswers = signal<SearchRecord[]>([]);

  /**
   * Pinned records first, then the rest by recency.
   *
   * Sorted here rather than as a compound orderBy: at fifty records the client
   * sort costs nothing, and a `pinned desc, lastUsedAt desc` query would need
   * a composite index deployed before the feature worked at all.
   */
  readonly answers = computed(() =>
    [...this.allAnswers()].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  );

  constructor() {
    effect(() => {
      if (this.authService.userId() === null) {
        this.allAnswers.set([]);
      }
    });
  }

  private get userAnswersPath(): string {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');
    return `users/${userId}/searchAnswers`;
  }

  /**
   * Whether the stop that last ended the saved answers read was a
   * failure (readFailed), not a refusal or an abort. Many pages and dialogs
   * open this read at once, each on a listener of its own, so this is one fact for all of them and holds
   * only for an instant: a page reads it inside its own `complete` callback,
   * which RxJS runs synchronously after the catch that set it, and only if
   * its own subscription never got a `next`. Read anywhere else it may be
   * another caller's stop. It is never cleared, and it is not a signal: no
   * template reads it.
   */
  get lastStopFailed(): boolean {
    return this.stopFailed;
  }
  private stopFailed = false;

  /**
   * Live list of the account's stored answers; publishes the signal. A
   * listener that stops before it answered, or on a refusal or an abort,
   * ends the stream as a completion (listenerStopped), with the signal as it
   * last stood; the next call opens a new listener. One that fails after it
   * answered is held open and marked stale (StaleReadsService).
   */
  loadAnswers(): Observable<SearchRecord[]> {
    const userId = this.authService.userId();
    if (!userId) {
      this.allAnswers.set([]);
      return of([]);
    }

    return this.staleReads
      .hold('SearchAnswerHistory', 'saved answers', () =>
        this.firestoreService.subscribeToCollectionAnswers<SearchRecord>(this.userAnswersPath, {
          orderBy: [{ field: 'lastUsedAt', direction: 'desc' }]
        }))
      .pipe(
        catchError(error => {
          listenerStopped('SearchAnswerHistory', 'saved answers')(error);
          this.stopFailed = readFailed(error);
          return EMPTY;
        }),
        map(records => {
          const normalized = records.map(record => ({
            ...record,
            kind: record.kind ?? 'aggregate',
          })) as SearchRecord[];
          this.allAnswers.set(normalized);
          return normalized;
        })
      );
  }

  /**
   * Persist a freshly computed aggregate answer. The same question over the
   * same resolved scope refreshes its existing record — new figures, new
   * computedAt — rather than appending a duplicate; a genuinely new question
   * takes a slot and pushes the oldest record out past the cap.
   */
  async recordAnswer(
    query: string,
    intent: { operation: AggregateOperation; limit: number },
    answer: AggregateAnswer,
  ): Promise<void> {
    const userId = this.authService.userId();
    if (!userId) return;

    const fields = buildAnswerFields(query, intent, answer, this.baseCurrencyFor(answer));
    const existing = this.findByIdentity(fields);
    if (existing) {
      await this.writeSnapshot(existing.id, answer);
      return;
    }

    if (this.storable(fields)) await this.create(userId, fields);
  }

  /**
   * Persist a filter-shaped interpretation. It costs the same model call as
   * an aggregate one, so it earns the same slot: reopening it re-applies the
   * scope without asking the model again.
   *
   * Re-asking the same question over the same scope only refreshes recency —
   * there are no figures to rewrite, which is the whole difference from
   * recordAnswer.
   */
  async recordFilter(query: string, filters: TransactionFilters): Promise<void> {
    const userId = this.authService.userId();
    if (!userId) return;

    const fields = buildFilterFields(query, filters);
    const existing = this.findByIdentity(fields);
    if (existing) {
      await this.touch(existing.id);
      return;
    }

    if (this.storable(fields)) await this.create(userId, fields);
  }

  /**
   * Whether the rules would store a new record: a scope whose category id is
   * longer than they hold one to (SEARCH_SCOPE_CATEGORY_ID_MAX_LENGTH) is
   * refused there, so it is not sent. Asked only before a create: a record
   * stored before the bound keeps its scope, which an update never writes,
   * so the rules allow its refresh and it is refreshed as any. The question was answered all the
   * same; it only takes no slot in the history. Cutting the id instead
   * would store a scope the figures were not computed over.
   */
  private storable(fields: SearchAnswerSnapshot | SearchFilterSnapshot): boolean {
    return (fields.scope.categoryId?.length ?? 0) <= SEARCH_SCOPE_CATEGORY_ID_MAX_LENGTH;
  }

  private findByIdentity(
    fields: SearchAnswerSnapshot | SearchFilterSnapshot,
  ): SearchRecord | undefined {
    const key = searchRecordDedupeKey(fields);
    return this.allAnswers().find(record => searchRecordDedupeKey(record) === key);
  }

  /**
   * Write a new record and prune the unpinned tail back to the cap.
   *
   * The new record is left out of the count by its id: with a live
   * subscription its local snapshot lands in the signal before `addDocument`
   * resolves, and counting it again would prune one record too many.
   */
  private async create(
    userId: string,
    fields: SearchAnswerSnapshot | SearchFilterSnapshot,
  ): Promise<void> {
    const now = this.firestoreService.getTimestamp();
    const newId = await this.firestoreService.addDocument(this.userAnswersPath, {
      userId,
      ...fields,
      computedAt: now,
      lastUsedAt: now,
    });

    const others = this.allAnswers().filter(record => !record.pinned && record.id !== newId);
    const overflow = others.length + 1 - MAX_SEARCH_ANSWERS;
    if (overflow > 0) {
      await Promise.all(
        others
          .slice(others.length - overflow)
          .map(record => this.firestoreService.deleteDocument(`${this.userAnswersPath}/${record.id}`))
      );
    }
  }

  /**
   * Replace a record's figures with a fresh local recomputation. The identity
   * — question, operation, limit, scope — never changes; only the numbers,
   * their currency context and the computed-at stamp do.
   */
  async refreshAnswer(id: string, answer: AggregateAnswer): Promise<void> {
    await this.writeSnapshot(id, answer);
  }

  /**
   * Keep a record out of the prune, or release it back into it.
   *
   * Deliberately not part of writeSnapshot, which only ever writes figures:
   * pinning is a decision about the record, and a refresh must not disturb it.
   */
  async togglePin(id: string, pinned: boolean): Promise<void> {
    await this.firestoreService.updateDocument<SearchRecord>(
      `${this.userAnswersPath}/${id}`,
      { pinned }
    );
  }

  /** Re-opening a record refreshes its recency. */
  async touch(id: string): Promise<void> {
    await this.firestoreService.updateDocument<SearchRecord>(
      `${this.userAnswersPath}/${id}`,
      { lastUsedAt: this.firestoreService.getTimestamp() }
    );
  }

  async deleteAnswer(id: string): Promise<void> {
    await this.firestoreService.deleteDocument(`${this.userAnswersPath}/${id}`);
  }

  /**
   * Write one stored interpretation back from a backup, at its own id.
   *
   * `create()` is the wrong door for this: it takes an auto id, stamps both
   * `computedAt` and `lastUsedAt` from now — which would claim every restored
   * answer was computed during the restore — and prunes the unpinned tail back
   * to MAX_SEARCH_ANSWERS on every write.
   *
   * The record arrives already in stored form, so nothing is rebuilt from an
   * AggregateAnswer or a TransactionFilters; what the file carries is what the
   * document held. Three things still change. `id` is stripped, because
   * answerCreateValid `hasOnly()`s a field list without it and a write
   * carrying it is denied outright. `userId` becomes the current account's.
   * And the three stamps are revived from the objects JSON.stringify left
   * behind — but `scope.startDate`/`endDate` are deliberately untouched:
   * answerScopeValid requires day-key strings, because a calendar window with
   * a timezone in it is not the window that was asked about.
   *
   * `setDocument` stamps `updatedAt` from today regardless; it is in the
   * allowed field list, and it is the one field a restore cannot carry
   * verbatim.
   */
  async restore(record: SearchRecord): Promise<void> {
    const userId = this.authService.userId();
    if (!userId) return;

    const stored: Record<string, unknown> = { ...record };
    delete stored['id'];
    delete stored['createdAt'];
    delete stored['updatedAt'];

    await this.firestoreService.setDocument(
      `${this.userAnswersPath}/${record.id}`,
      {
        ...stored,
        userId,
        computedAt: reviveTimestamp(record.computedAt) ?? this.firestoreService.getTimestamp(),
        lastUsedAt: reviveTimestamp(record.lastUsedAt) ?? this.firestoreService.getTimestamp(),
        ...optionalTimestamp('createdAt', record.createdAt),
      },
      true
    );
  }

  /**
   * One-shot read of every stored interpretation, for the backup export.
   * Server-only: a cache-served subset is safe for the app but not for a file
   * the user is offered before deleting the account.
   *
   * Not the `answers` signal and not capped at MAX_SEARCH_ANSWERS: the cap is
   * a write-path prune, and the backup has to carry what erasure removes.
   */
  async exportAll(): Promise<SearchRecord[]> {
    const userId = this.authService.userId();
    if (!userId) return [];
    return this.firestoreService.getCollectionFromServer<SearchRecord>(
      this.userAnswersPath, { orderBy: [{ field: 'lastUsedAt', direction: 'desc' }] });
  }

  /**
   * Remove every persisted answer, for account deletion. Enumerates the
   * collection rather than the signal — the signal only holds what a
   * subscription happened to deliver.
   */
  async deleteAll(): Promise<number> {
    const userId = this.authService.userId();
    if (!userId) return 0;
    const rows = await this.firestoreService.getCollection<SearchRecord>(this.userAnswersPath);
    for (const row of rows) {
      await this.firestoreService.deleteDocument(`${this.userAnswersPath}/${row.id}`);
    }
    this.allAnswers.set([]);
    return rows.length;
  }

  /**
   * The snapshot fields a refresh (or dedupe re-record) overwrites. Vanished
   * optionals are cleared with deleteField() sentinels — leaving a stale
   * extreme-row id or category breakdown on a record whose fresh computation
   * has neither would misdescribe the stored figures.
   */
  private async writeSnapshot(id: string, answer: AggregateAnswer): Promise<void> {
    const now = this.firestoreService.getTimestamp();
    await this.firestoreService.updateDocument<SearchAnswerRecord>(`${this.userAnswersPath}/${id}`, {
      value: answer.value,
      transactionCount: answer.transactionCount,
      baseCurrency: this.baseCurrencyFor(answer),
      currency: answer.currency ?? (deleteField() as unknown as string),
      extremeTransactionId:
        answer.extremeTransaction?.id ?? (deleteField() as unknown as string),
      groups:
        answer.groups?.map(group => ({ ...group }))
        ?? (deleteField() as unknown as SearchAnswerRecord['groups']),
      computedAt: now,
      lastUsedAt: now,
    });
  }

  /**
   * Money operations already carry the base currency on the answer; count is
   * currency-free, so the profile's base stands in — the figures must always
   * say what currency they were computed in.
   */
  private baseCurrencyFor(answer: AggregateAnswer): string {
    return answer.currency ?? baseCurrencyOf(this.authService.currentUser());
  }
}
