import { Injectable, effect, inject, signal, computed } from '@angular/core';
import { Timestamp, FieldValue, deleteField } from '@angular/fire/firestore';
import { EMPTY, Observable, catchError, map, of } from 'rxjs';
import { FirestoreService, QueryOptions } from './firestore.service';
import { AuthService } from './auth.service';
import { StaleReadsService } from './stale-reads.service';
import { BudgetService } from './budget.service';
import { CurrencyService } from './currency.service';
import { TranslationService } from './translation.service';
import { addDays, dateAtClampedDay, endOfDay, startOfDay, toDate } from '../utils/transaction-date.utils';
import { isSeed, newSeed, opaqueRowId } from '../utils/opaque-id.utils';
import { listenerStopped, readFailed } from '../utils/firebase-error.utils';
import {
  RecurringTransaction,
  RecurringFrequency,
  CreateRecurringDTO,
  RecurringOccurrence,
  Transaction,
  TransactionType,
  UpcomingSchedule,
  baseCurrencyOf
} from '../../models';

/** Result of atomically claiming a due rule on the server */
interface ClaimResult {
  postedIds: string[];
  categoryId: string;
  type: TransactionType;
}

/**
 * A rule's two dates, coerced: the anchor every walk measures from and the
 * pointer the rule currently stands on. A null pointer means the stored value
 * was not a date the engine could read.
 */
interface RuleSchedule {
  start: Date;
  pointer: Date | null;
}

/**
 * Most occurrences one claim may post. A Firestore transaction is capped at
 * 500 writes; one occurrence is one write plus the rule update, so 400 leaves
 * comfortable headroom. A backlog larger than this drains across successive
 * claims — without the cap, a daily rule dormant for more than ~500 days
 * built a transaction that could never commit, and because posting and the
 * pointer advance commit together, it failed identically forever.
 */
export const MAX_OCCURRENCES_PER_CLAIM = 400;

/**
 * Thrown when a frequency could never advance, or names a day, weekday or
 * month outside its range. validateFrequency throws it for an interval below
 * 1 or not finite, and for a day of the month outside 1-31, a month outside
 * 1-12 or a weekday outside 0-6, values whose walk would still advance (a day
 * of 32, a weekday of 9) included. resumeRecurring also throws it from its
 * step test, for a stored type the step's switch does not know. Every walk
 * over a rule's occurrences asks the frequency for the next date; one that
 * answers with the same date — or with an Invalid Date — turns that walk into
 * a loop with no exit.
 */
export const INVALID_FREQUENCY_ERROR = 'INVALID_RECURRING_FREQUENCY';

/**
 * Thrown when a rule's stored start date is not one `readSchedule` can read.
 * Every caller that reaches this — resume included — has no start to anchor
 * a recomputed pointer on and no substitute ADR 0014 allows it to invent, so
 * it refuses rather than re-dating the rule. The edit form is where such a
 * rule is repaired (a new start date) or deleted.
 */
export const UNREADABLE_SCHEDULE_ERROR = 'RECURRING_SCHEDULE_UNREADABLE';

/**
 * Thrown when a resumed rule's recomputed pointer lands past its own end
 * date: the rule can never post again, so resuming it would leave the list
 * showing an active rule with an unreachable next date. The edit form is
 * where the end date moves.
 */
export const RULE_ENDED_ERROR = 'RECURRING_RULE_ENDED';

/**
 * The id a rule's occurrence falling due at `occurrenceMs` is posted under.
 *
 * Deterministic, so a retried or racing claim lands on the row it already
 * wrote. Keyed by the rule's own salt, which only the owner can read: a shared
 * row's household copy carries this id and the occurrence's date, so without
 * the salt a member who had seen the rule's id could hash it with the date and
 * confirm which rule posted the row (#486). The salt is a required key, so a
 * call site cannot fall back to the unsalted digest by leaving it out.
 */
export function recurringPostingId(
  rule: { id: string; salt: string },
  occurrenceMs: number
): Promise<string> {
  return opaqueRowId('rec', rule.salt, rule.id, occurrenceMs);
}

@Injectable({ providedIn: 'root' })
export class RecurringService {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);
  private staleReads = inject(StaleReadsService);
  private budgetService = inject(BudgetService);
  private currencyService = inject(CurrencyService);
  private translationService = inject(TranslationService);

  /**
   * The rules `getRecurring`'s listener last delivered, emptied on sign-out
   * and never read or written by the catch-up.
   */
  recurringTransactions = signal<RecurringTransaction[]>([]);
  isLoading = signal<boolean>(false);

  constructor() {
    effect(() => {
      if (this.authService.userId() === null) {
        this.recurringTransactions.set([]);
      }
    });
  }

  /** Shared promise so concurrent catch-up triggers run the engine only once */
  private catchUpInFlight: Promise<Transaction[]> | null = null;

  /**
   * The rules of `recurringTransactions` that are not paused; the forecast
   * reads it to tell whether there is a rule to project.
   */
  activeRecurring = computed(() =>
    this.recurringTransactions().filter(r => r.isActive)
  );

  private get userRecurringPath(): string {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');
    return `users/${userId}/recurring`;
  }

  /**
   * Shared by the live listener, the export enumeration and the catch-up
   * work list, so the three queries cannot drift.
   */
  private recurringQueryOptions(): QueryOptions {
    return { orderBy: [{ field: 'nextOccurrence', direction: 'asc' }] };
  }

  /**
   * Whether the stop that last ended the recurring rules read was a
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
   * The live list of rules; publishes the signal. A listener that stops
   * before it answered, or on a refusal or an abort, ends the stream as a
   * completion (listenerStopped), with the signal as it last stood, and so
   * does every read built on it (getNextOccurrences, getUpcomingSchedule);
   * the next call opens a new listener. One that fails after it answered is
   * held open and marked stale (StaleReadsService), and those reads with it.
   */
  getRecurring(): Observable<RecurringTransaction[]> {
    const userId = this.authService.userId();
    if (!userId) return of([]);

    return this.staleReads.holdAnyAnswer('Recurring', 'recurring rules', () =>
      this.firestoreService.subscribeToCollection<RecurringTransaction>(
        this.userRecurringPath,
        this.recurringQueryOptions()
      )
    ).pipe(
      catchError(error => {
        listenerStopped('Recurring', 'recurring rules')(error);
        this.stopFailed = readFailed(error);
        return EMPTY;
      }),
      map(recurring => {
        this.recurringTransactions.set(recurring);
        return recurring;
      })
    );
  }

  /** Get a single recurring transaction by ID */
  getRecurringById(id: string): Observable<RecurringTransaction | null> {
    return this.firestoreService.subscribeToDocument<RecurringTransaction>(
      `${this.userRecurringPath}/${id}`
    );
  }

  /**
   * Every rule, enumerated from the collection.
   *
   * A correctness-bearing read, so it does not come off `recurringTransactions`
   * (ADR 0034, docs/one-shot-reads.md). Two callers depend on completeness: the
   * snapshot generator, whose recurring figures depend on which rules exist and
   * which runs at dashboard open with no ordering against the listener that
   * fills the signal, and the import, which offers each row the active rule it
   * looks like and needs the same completeness to find one on a cold page.
   */
  async listAll(): Promise<RecurringTransaction[]> {
    const userId = this.authService.userId();
    if (!userId) return [];
    return this.firestoreService.getCollection<RecurringTransaction>(
      this.userRecurringPath, this.recurringQueryOptions());
  }

  /** One-shot read for the backup export. Server-only. */
  async exportAll(): Promise<RecurringTransaction[]> {
    const userId = this.authService.userId();
    if (!userId) return [];
    return this.firestoreService.getCollectionFromServer<RecurringTransaction>(
      this.userRecurringPath, this.recurringQueryOptions());
  }

  /**
   * Remove every recurring rule, for account deletion. Enumerates the
   * collection rather than the signal — the signal only holds what a
   * subscription happened to deliver.
   */
  async deleteAll(): Promise<number> {
    const userId = this.authService.userId();
    if (!userId) return 0;
    const rows = await this.firestoreService.getCollection<RecurringTransaction>(this.userRecurringPath);
    for (const row of rows) {
      await this.firestoreService.deleteDocument(`${this.userRecurringPath}/${row.id}`);
    }
    this.recurringTransactions.set([]);
    return rows.length;
  }

  /**
   * Create a new recurring transaction.
   *
   * `options.id` writes at a caller-chosen id instead of an auto-generated
   * one, so restoring a backup twice overwrites rather than duplicating.
   * `options.isActive` is the restore's channel for a rule that was paused
   * when the backup was taken: nothing in the ledger can recompute a pause,
   * so it has to travel verbatim or the restore silently resumes it. Note
   * `nextOccurrence` is still recomputed from today either way, so resuming a
   * restored pause behaves like a fresh resume rather than restoring the
   * stored pointer — the same thing `resumeRecurring` does.
   * `options.salt` is the restore's channel for the salt a backed-up rule
   * held. It keys the ids the rule's postings take, so the rule names them as
   * it did before. The pointer above still moves past now, so this matters
   * only where it lands on a date already posted: a stalled rule's stuck
   * date, which the claim's lookup then finds under this salt. A value that
   * is not 32 lower-case hex characters is not kept, and a rule handed none
   * draws a fresh one.
   */
  async createRecurring(
    data: CreateRecurringDTO,
    options?: { id?: string; isActive?: boolean; salt?: string }
  ): Promise<string> {
    this.isLoading.set(true);

    try {
      const userId = this.authService.userId();
      if (!userId) throw new Error('User not authenticated');

      this.validateFrequency(data.frequency);

      const nextOccurrence = this.calculateNextOccurrence(
        data.startDate,
        data.frequency
      );

      const recurring: Omit<RecurringTransaction, 'id'> = {
        userId,
        name: data.name,
        type: data.type,
        amount: data.amount,
        currency: data.currency,
        categoryId: data.categoryId,
        description: data.description,
        frequency: data.frequency,
        startDate: this.firestoreService.dateToTimestamp(data.startDate),
        ...(data.endDate
          ? { endDate: this.firestoreService.dateToTimestamp(data.endDate) }
          : {}),
        ...(data.remindDaysBefore != null
          ? { remindDaysBefore: data.remindDaysBefore }
          : {}),
        nextOccurrence: this.firestoreService.dateToTimestamp(nextOccurrence),
        isActive: options?.isActive ?? true,
        salt: isSeed(options?.salt) ? options.salt : newSeed(),
        createdAt: this.firestoreService.getTimestamp(),
        updatedAt: this.firestoreService.getTimestamp()
      };

      if (options?.id) {
        await this.firestoreService.setDocument(
          `${this.userRecurringPath}/${options.id}`,
          recurring
        );
        return options.id;
      }

      return await this.firestoreService.addDocument(
        this.userRecurringPath,
        recurring
      );
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Update an existing recurring transaction.
   *
   * The pointer is recomputed only when the frequency or the start date
   * really changed: the edit dialog submits both on every save, so a
   * recompute on a rename would move the pointer past occurrences due and not
   * yet posted.
   */
  async updateRecurring(
    id: string,
    data: Partial<CreateRecurringDTO>
  ): Promise<void> {
    this.isLoading.set(true);

    try {
      if (data.frequency !== undefined) {
        this.validateFrequency(data.frequency);
      }

      const updateData: Partial<Omit<RecurringTransaction, 'endDate' | 'remindDaysBefore'>> & {
        endDate?: Timestamp | FieldValue;
        remindDaysBefore?: number | FieldValue;
      } = {};

      if (data.name !== undefined) updateData.name = data.name;
      if (data.type !== undefined) updateData.type = data.type;
      if (data.amount !== undefined) updateData.amount = data.amount;
      if (data.currency !== undefined) updateData.currency = data.currency;
      if (data.categoryId !== undefined) updateData.categoryId = data.categoryId;
      if (data.description !== undefined) updateData.description = data.description;
      if (data.frequency !== undefined) updateData.frequency = data.frequency;

      if (data.startDate !== undefined) {
        updateData.startDate = this.firestoreService.dateToTimestamp(data.startDate);
      }

      if (data.endDate !== undefined) {
        updateData.endDate = data.endDate === null
          ? deleteField()
          : this.firestoreService.dateToTimestamp(data.endDate);
      }

      if (data.remindDaysBefore !== undefined) {
        updateData.remindDaysBefore = data.remindDaysBefore === null
          ? deleteField()
          : data.remindDaysBefore;
      }

      if (data.frequency !== undefined || data.startDate !== undefined) {
        const current = await this.firestoreService.getDocument<RecurringTransaction>(
          `${this.userRecurringPath}/${id}`
        );

        if (current) {
          const schedule = this.readSchedule(current);
          if (!schedule && data.startDate === undefined) {
            throw new Error(UNREADABLE_SCHEDULE_ERROR);
          }

          const frequencyChanged = data.frequency !== undefined &&
            !this.isSameFrequency(data.frequency, current.frequency);
          const startDateChanged = data.startDate !== undefined &&
            data.startDate.getTime() !== schedule?.start.getTime();

          if (frequencyChanged || startDateChanged) {
            const frequency = data.frequency ?? current.frequency;
            const startDate = data.startDate ?? schedule!.start;
            const nextOccurrence = this.calculateNextOccurrence(startDate, frequency);
            updateData.nextOccurrence = this.firestoreService.dateToTimestamp(nextOccurrence);
          }
        }
      }

      await this.firestoreService.updateDocument(
        `${this.userRecurringPath}/${id}`,
        updateData
      );
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Deletes the rule's document alone: the transactions it already posted
   * stay in the ledger.
   */
  async deleteRecurring(id: string): Promise<void> {
    this.isLoading.set(true);

    try {
      await this.firestoreService.deleteDocument(
        `${this.userRecurringPath}/${id}`
      );
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Sets `isActive` false and leaves the pointer: the catch-up claims only
   * active rules, so nothing accrues while the rule is paused.
   */
  async pauseRecurring(id: string): Promise<void> {
    await this.firestoreService.updateDocument(
      `${this.userRecurringPath}/${id}`,
      { isActive: false }
    );
  }

  /**
   * Sets the rule active on the first occurrence after now on its start
   * date's cadence, or throws `INVALID_FREQUENCY_ERROR`,
   * `UNREADABLE_SCHEDULE_ERROR` or `RULE_ENDED_ERROR` and writes nothing.
   */
  async resumeRecurring(id: string): Promise<void> {
    const recurring = await this.firestoreService.getDocument<RecurringTransaction>(
      `${this.userRecurringPath}/${id}`
    );

    if (!recurring) return;

    this.validateFrequency(recurring.frequency);

    const schedule = this.readSchedule(recurring);
    if (!schedule) throw new Error(UNREADABLE_SCHEDULE_ERROR);

    const nextOccurrence = this.calculateNextOccurrence(schedule.start, recurring.frequency);

    if (
      schedule.start.getTime() <= Date.now() &&
      !(nextOccurrence.getTime() > schedule.start.getTime())
    ) {
      throw new Error(INVALID_FREQUENCY_ERROR);
    }

    const end = toDate(recurring.endDate);
    if (end && nextOccurrence > end) {
      throw new Error(RULE_ENDED_ERROR);
    }

    await this.firestoreService.updateDocument(
      `${this.userRecurringPath}/${id}`,
      {
        isActive: true,
        nextOccurrence: this.firestoreService.dateToTimestamp(nextOccurrence)
      }
    );
  }

  /**
   * In-app catch-up: enumerate the rules, then post every occurrence due
   * since the app was last open. Safe to call repeatedly; concurrent
   * callers share one run, and repeated runs find nothing due because
   * nextOccurrence has already advanced past now. The exchange rates are
   * loaded first, since each posting converts its amount with them; budgets
   * need no warming, as their recalculation reads the collection after the
   * claims commit.
   */
  catchUpRecurringTransactions(): Promise<Transaction[]> {
    if (!this.authService.userId()) return Promise.resolve([]);
    if (this.catchUpInFlight) return this.catchUpInFlight;

    this.catchUpInFlight = (async () => {
      try {
        await this.currencyService.ensureRatesLoaded();
        const rules = await this.firestoreService.getCollectionFromServer<RecurringTransaction>(
          this.userRecurringPath,
          this.recurringQueryOptions()
        );
        return await this.processRecurringTransactions(rules);
      } finally {
        this.catchUpInFlight = null;
      }
    })();

    return this.catchUpInFlight;
  }

  /**
   * Process due recurring transactions and create actual transactions.
   * The rule set arrives as an argument so every caller names its source —
   * the engine reads neither the recurringTransactions signal nor a
   * listener, and it never writes the signal; the pages' own subscriptions
   * maintain it. Each due rule is claimed on the SERVER inside a Firestore
   * transaction: the rule doc is re-read fresh, every due occurrence is
   * written and the rule's nextOccurrence is advanced in the same atomic
   * commit. A racing device's transaction sees the advanced pointer and
   * no-ops, so a stale entry in the work list can never double-post or
   * overwrite user-edited occurrences — only a missing entry costs
   * anything, which is why the catch-up enumerates rather than trusting
   * shared state (ADR 0044).
   */
  async processRecurringTransactions(rules: RecurringTransaction[]): Promise<Transaction[]> {
    this.isLoading.set(true);

    try {
      const userId = this.authService.userId();
      if (!userId) return [];

      const now = new Date();
      const createdTransactions: Transaction[] = [];
      const affectedExpenseCategories = new Set<string>();

      const dueRecurring: RecurringTransaction[] = [];
      for (const rule of rules) {
        if (!rule.isActive) continue;

        const schedule = this.readSchedule(rule);
        if (!schedule) continue;

        if (!schedule.pointer) {
          await this.repairPointer(rule, schedule.start);
          continue;
        }

        if (schedule.pointer <= now) dueRecurring.push(rule);
      }

      for (const recurring of dueRecurring) {
        let keepClaiming = true;
        while (keepClaiming) {
          let claim: ClaimResult | null;
          try {
            claim = await this.claimDueOccurrences(recurring.id, userId, now);
          } catch {
            break;
          }

          if (!claim || claim.postedIds.length === 0) break;
          keepClaiming = claim.postedIds.length === MAX_OCCURRENCES_PER_CLAIM;

          if (claim.type === 'expense') {
            affectedExpenseCategories.add(claim.categoryId);
          }

          for (const transactionId of claim.postedIds) {
            const transaction = await this.firestoreService.getDocument<Transaction>(
              `users/${userId}/transactions/${transactionId}`
            );

            if (transaction) {
              createdTransactions.push(transaction);
            }
          }
        }
      }

      for (const categoryId of affectedExpenseCategories) {
        await this.budgetService.recalculateBudgetsForCategory(categoryId);
      }

      return createdTransactions;
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Atomically claim a due rule and post its occurrences on the server.
   * Returns null when there is nothing to claim (rule missing, paused, or a
   * racing device already advanced nextOccurrence past now).
   *
   * The posting ids are computed inside the transaction callback, from the
   * salt this attempt settled: a retry on a rule with no salt yet draws a new
   * one, so an id computed outside the callback, or kept from an earlier
   * attempt, would name rows under a salt nothing stores.
   */
  private async claimDueOccurrences(
    recurringId: string,
    userId: string,
    now: Date
  ): Promise<ClaimResult | null> {
    const ruleRef = this.firestoreService.getDocRef(
      `${this.userRecurringPath}/${recurringId}`
    );

    return this.firestoreService.runTransaction(async (tx) => {
      const snapshot = await tx.get(ruleRef);
      if (!snapshot.exists()) return null;

      const rule = { ...snapshot.data(), id: snapshot.id } as RecurringTransaction;
      const schedule = this.readSchedule(rule);

      if (!schedule?.pointer || !rule.isActive || schedule.pointer > now) return null;

      const salt = isSeed(rule.salt) ? rule.salt : newSeed();

      let occurrenceDate = schedule.pointer;
      const anchor = schedule.start;

      const endDate = toDate(rule.endDate);
      const endDatePassed = endDate !== null && endDate < now;
      const postUntil = endDatePassed ? endDate : now;

      const occurrenceDates: Date[] = [];
      let stalled = false;

      while (occurrenceDate <= postUntil && occurrenceDates.length < MAX_OCCURRENCES_PER_CLAIM) {
        occurrenceDates.push(occurrenceDate);

        const next = this.calculateNextOccurrenceFromDate(occurrenceDate, rule.frequency, anchor);
        if (!(next.getTime() > occurrenceDate.getTime())) {
          stalled = true;
          break;
        }
        occurrenceDate = next;
      }

      const walkedCount = occurrenceDates.length;
      if (stalled) {
        const stuckMs = occurrenceDates[walkedCount - 1].getTime();
        const earlierIds = [...new Set([
          `rec-${rule.id}-${stuckMs}`,
          await opaqueRowId('rec', rule.id, stuckMs),
          ...(isSeed(rule.salt)
            ? [await recurringPostingId({ id: rule.id, salt: rule.salt }, stuckMs)]
            : [])
        ])];
        const earlier = await Promise.all(
          earlierIds.map(id => tx.get(
            this.firestoreService.getDocRef(`users/${userId}/transactions/${id}`)
          ))
        );
        if (earlier.some(row => row.exists())) occurrenceDates.pop();
      }

      const postedIds = await Promise.all(
        occurrenceDates.map(date => recurringPostingId({ id: rule.id, salt }, date.getTime()))
      );
      postedIds.forEach((transactionId, i) => {
        const transactionRef = this.firestoreService.getDocRef(
          `users/${userId}/transactions/${transactionId}`
        );
        tx.set(transactionRef, this.buildOccurrenceDocument(rule, occurrenceDates[i], userId));
      });

      const capped = walkedCount >= MAX_OCCURRENCES_PER_CLAIM;
      const update: Partial<RecurringTransaction> = {
        updatedAt: this.firestoreService.getTimestamp()
      };
      if (postedIds.length > 0) {
        update.nextOccurrence = this.firestoreService.dateToTimestamp(occurrenceDate);
        update.lastProcessed = this.firestoreService.getTimestamp();
      }
      if (postedIds.length > 0 && salt !== rule.salt) {
        update.salt = salt;
      }
      if (endDatePassed && !capped) {
        update.isActive = false;
      }
      if (Object.keys(update).some(key => key !== 'updatedAt')) {
        tx.update(ruleRef, update);
      }

      return { postedIds, categoryId: rule.categoryId, type: rule.type };
    });
  }

  /**
   * Build an occurrence transaction document with the exact shape
   * TransactionService.addTransaction persists for a recurring posting.
   */
  private buildOccurrenceDocument(
    rule: RecurringTransaction,
    occurrenceDate: Date,
    userId: string
  ): Omit<Transaction, 'id'> {
    const baseCurrency = baseCurrencyOf(this.authService.currentUser());
    const exchangeRate = this.currencyService.getExchangeRate(rule.currency, baseCurrency);

    return {
      userId,
      type: rule.type,
      amount: rule.amount,
      currency: rule.currency,
      amountInBaseCurrency: rule.amount * exchangeRate,
      exchangeRate,
      baseCurrency,
      categoryId: rule.categoryId,
      description: rule.description,
      date: this.firestoreService.dateToTimestamp(occurrenceDate),
      createdAt: this.firestoreService.getTimestamp(),
      updatedAt: this.firestoreService.getTimestamp(),
      isRecurring: true,
      recurringId: rule.id
    };
  }

  /**
   * Occurrences inside the next N days, for a reader that wants the rows and
   * nothing else. The floor below applies here too: the reminder sweep
   * already drops anything dated before today, and the forecast's first
   * bucket is today, so neither loses a row it would have drawn.
   */
  getNextOccurrences(days: number): Observable<RecurringOccurrence[]> {
    return this.getRecurring().pipe(
      map(recurring => this.walkSchedule(recurring, days, new Date()).occurrences)
    );
  }

  /**
   * The same walk with its count, for the dashboard card — which is the one
   * reader that can say how much of the schedule it is not showing.
   */
  getUpcomingSchedule(days: number): Observable<UpcomingSchedule> {
    return this.getRecurring().pipe(
      map(recurring => this.walkSchedule(recurring, days, new Date()))
    );
  }

  /**
   * The same walk over what the server holds, for a bill link the card says
   * it has no row for. That answer sends the user away once, and the
   * listener's first emission can be this device's cache from before the rule
   * existed, so it is checked here rather than trusted (ADR 0139,
   * docs/one-shot-reads.md). Offline it rejects.
   */
  async getUpcomingScheduleFromServer(days: number): Promise<UpcomingSchedule> {
    const userId = this.authService.userId();
    if (!userId) return { occurrences: [], olderCount: 0 };
    const rules = await this.firestoreService.getCollectionFromServer<RecurringTransaction>(
      this.userRecurringPath,
      this.recurringQueryOptions()
    );
    return this.walkSchedule(rules, days, new Date());
  }

  /**
   * Walk every active rule across the window and split what it finds.
   *
   * The window has a floor as well as a horizon, and the floor mirrors it:
   * as many whole local days behind today as the window reaches ahead. A few
   * days overdue is the failed-catch-up case the card exists to surface, so
   * those rows still come back; a rule that stopped paying years ago used to
   * come back as one row per day from then to the horizon, burying everything
   * genuinely upcoming underneath it. ADR 0091 recorded "no lower bound" as a
   * decision on the strength of the overdue case alone; ADR 0141 revisits it.
   *
   * The count of what the floor left out is exact and uncapped. Stopping the
   * first loop early would leave the pointer short of the floor, and the
   * collecting loop after it would then either start below the floor or not
   * run at all — the rule's in-window occurrences would be the price of the
   * cap. The walk costs one `calculateNextOccurrenceFromDate` per step, the
   * same arithmetic a rule's creation already pays.
   */
  private walkSchedule(
    rules: RecurringTransaction[],
    days: number,
    now: Date
  ): UpcomingSchedule {
    const today = startOfDay(now);
    const horizon = endOfDay(addDays(today, days));
    const floor = startOfDay(addDays(today, -days));
    const occurrences: RecurringOccurrence[] = [];
    let olderCount = 0;

    for (const r of rules) {
      if (!r.isActive) continue;

      const schedule = this.readSchedule(r);
      if (!schedule?.pointer) continue;

      const ruleEnd = toDate(r.endDate);

      let nextDate = schedule.pointer;

      while (nextDate < floor) {
        if (ruleEnd && nextDate > ruleEnd) break;
        olderCount++;

        const next = this.calculateNextOccurrenceFromDate(
          nextDate, r.frequency, schedule.start
        );
        if (!(next.getTime() > nextDate.getTime())) break;
        nextDate = next;
      }

      if (nextDate < floor) continue;

      while (nextDate <= horizon) {
        if (ruleEnd && nextDate > ruleEnd) break;

        occurrences.push({
          recurringId: r.id,
          name: r.name,
          type: r.type,
          amount: r.amount,
          currency: r.currency,
          categoryId: r.categoryId,
          date: new Date(nextDate),
          ...(r.remindDaysBefore != null ? { remindDaysBefore: r.remindDaysBefore } : {})
        });

        const next = this.calculateNextOccurrenceFromDate(
          nextDate, r.frequency, schedule.start
        );
        if (!(next.getTime() > nextDate.getTime())) break;
        nextDate = next;
      }
    }

    occurrences.sort((a, b) => a.date.getTime() - b.date.getTime());
    return { occurrences, olderCount };
  }

  /**
   * The one seam every reader takes a rule's dates through.
   *
   * A stored document need not honour the type it is read as: a restore, an
   * older build or a hand edit can leave either field holding something that
   * is not a Timestamp, and `.toDate()` on it throws out of whichever pass met
   * it first.
   *
   * A rule with no readable start is answered null and skipped, by name. The
   * start is the anchor every walk measures from, and a substitute would
   * silently re-date the rule and every occurrence it has yet to post — the
   * decision ADR 0014 made and this keeps. The pointer is derived from the
   * start rather than given, so an unreadable one is answered as a null
   * pointer and the caller that can write recomputes it.
   */
  private readSchedule(rule: RecurringTransaction): RuleSchedule | null {
    const start = toDate(rule.startDate);
    if (!start) {
      console.warn('[Recurring] Skipping a rule with no readable start date:', rule.id);
      return null;
    }

    return { start, pointer: toDate(rule.nextOccurrence) };
  }

  /**
   * Rewrite an unreadable pointer from the rule's start date.
   *
   * The frequency is checked first because `calculateNextOccurrence` answers
   * the start date itself for an interval that could never advance: storing
   * that would leave the rule permanently due, which is worse than leaving it
   * inert. That guard names the interval and the three ranges; it does not
   * cover every way a frequency can fail to advance — a `type` outside the four
   * known kinds falls through `calculateNextOccurrenceFromDate`'s switch
   * unchanged and also answers the start back. So a single step off the
   * start is taken and checked as well: whichever guard catches it, storing
   * the start as "next" would make the rule permanently due and re-post the
   * same idempotent id on every run, and that is as true of a rule whose
   * start is still months off as of one already due. `resumeRecurring` asks
   * the same question of the date it has computed instead, which costs it
   * the future-start case and is why it carries a `start <= now` prefix this
   * does not. The write carries `nextOccurrence` alone — `updatedAt` is
   * FirestoreService's to stamp, and nothing here says the rule has run.
   */
  private async repairPointer(rule: RecurringTransaction, start: Date): Promise<void> {
    try {
      this.validateFrequency(rule.frequency);
    } catch {
      console.warn('[Recurring] Leaving a pointer unrepaired, the frequency cannot advance or is out of range:', rule.id);
      return;
    }

    const step = this.calculateNextOccurrenceFromDate(start, rule.frequency, start);
    if (!(step.getTime() > start.getTime())) {
      console.warn('[Recurring] Leaving a pointer unrepaired, the computed next date does not move past the start:', rule.id);
      return;
    }

    const next = this.calculateNextOccurrence(start, rule.frequency);

    const endDate = toDate(rule.endDate);
    if (endDate && next > endDate) {
      try {
        await this.firestoreService.updateDocument<RecurringTransaction>(
          `${this.userRecurringPath}/${rule.id}`,
          { isActive: false }
        );
      } catch (error) {
        console.warn('[Recurring] A rule\'s deactivation past its end date did not land:', rule.id, error);
      }
      return;
    }

    try {
      await this.firestoreService.updateDocument<RecurringTransaction>(
        `${this.userRecurringPath}/${rule.id}`,
        { nextOccurrence: this.firestoreService.dateToTimestamp(next) }
      );
    } catch (error) {
      console.warn('[Recurring] A pointer repair did not land:', rule.id, error);
    }
  }

  /**
   * Reject a frequency no walk over its occurrences could ever finish, or one
   * that names a day, weekday or month outside the range the model documents.
   *
   * `Number.isFinite` covers NaN and ±Infinity, which a restored or
   * hand-edited document can carry and which make every date comparison
   * downstream false. The floor is `>= 1` rather than an integer test so it
   * matches the rule in firestore.rules, which has to keep accepting older
   * documents even though nothing guarantees their interval was stored as
   * an integer.
   *
   * The three ranges are `dayOfMonth` 1-31, `monthOfYear` 1-12 and
   * `dayOfWeek` 0-6. Each key is optional, and once present is a finite
   * number inside its range: null, a string and NaN are refused with the
   * rest. The low values are the ones that stall. A day of 0 or less falls
   * on the last day of the month before the one the step lands in, or earlier
   * still, and a month of 0 or less in the year before it, so the step can
   * land on or before the date it started from and the rule is permanently
   * due. A high day clamps to the month and a high month or weekday wraps, so
   * the rule still advances, only on a date it was not given. The weekly step
   * takes its week first, so a weekday outside 0-6 never stalls and is
   * refused for being wrong.
   */
  private validateFrequency(frequency: RecurringFrequency): void {
    const inRange = (v: number | undefined, lo: number, hi: number) =>
      v === undefined || (Number.isFinite(v) && v >= lo && v <= hi);

    if (
      !(
        Number.isFinite(frequency.interval) &&
        frequency.interval >= 1 &&
        inRange(frequency.dayOfMonth, 1, 31) &&
        inRange(frequency.monthOfYear, 1, 12) &&
        inRange(frequency.dayOfWeek, 0, 6)
      )
    ) {
      throw new Error(INVALID_FREQUENCY_ERROR);
    }
  }

  /** Whether two frequencies describe the same schedule */
  private isSameFrequency(a: RecurringFrequency, b: RecurringFrequency): boolean {
    return a.type === b.type &&
      a.interval === b.interval &&
      a.dayOfWeek === b.dayOfWeek &&
      a.dayOfMonth === b.dayOfMonth &&
      a.monthOfYear === b.monthOfYear;
  }

  /** Calculate next occurrence from today */
  private calculateNextOccurrence(startDate: Date, frequency: RecurringFrequency): Date {
    const now = new Date();
    let nextDate = new Date(startDate);

    if (nextDate > now) {
      return nextDate;
    }

    while (nextDate <= now) {
      const next = this.calculateNextOccurrenceFromDate(nextDate, frequency, startDate);
      if (!(next.getTime() > nextDate.getTime())) break;
      nextDate = next;
    }

    return nextDate;
  }

  /**
   * Calculate the occurrence that follows `fromDate`.
   *
   * `anchor` is the rule's start date and is what the monthly and yearly
   * branches take their target day (and month) from when the frequency does
   * not name one. It is required rather than defaulted: a default would let
   * the next caller silently re-open the drift below, and the compiler
   * pointing at every call site is worth more than the convenience.
   *
   * The monthly and yearly branches build the date from its parts rather than
   * shifting the month and clamping after, which overflows (31 January plus a
   * month is 3 March) and then clamps to the wrong month's length. The day
   * comes from the anchor, not from `fromDate`, because read off the previous
   * occurrence one short month moved the rule onto the 28th for good.
   *
   * Every walk over these steps stops on one that does not move past the date
   * it left, tested as `!(next > current)` rather than `next <= current`, so an
   * Invalid Date, which loses every comparison, stops the walk too instead of
   * becoming the stored pointer.
   */
  private calculateNextOccurrenceFromDate(
    fromDate: Date,
    frequency: RecurringFrequency,
    anchor: Date
  ): Date {
    const next = new Date(fromDate);

    switch (frequency.type) {
      case 'daily':
        next.setDate(next.getDate() + frequency.interval);
        break;

      case 'weekly':
        next.setDate(next.getDate() + (7 * frequency.interval));
        if (frequency.dayOfWeek !== undefined) {
          const currentDay = next.getDay();
          const targetDay = frequency.dayOfWeek;
          const diff = (targetDay - currentDay + 7) % 7;
          if (diff > 0) {
            next.setDate(next.getDate() + diff);
          }
        }
        break;

      case 'monthly':
        return dateAtClampedDay(
          fromDate.getFullYear(),
          fromDate.getMonth() + frequency.interval,
          frequency.dayOfMonth ?? anchor.getDate(),
          fromDate
        );

      case 'yearly':
        return dateAtClampedDay(
          fromDate.getFullYear() + frequency.interval,
          (frequency.monthOfYear ?? anchor.getMonth() + 1) - 1,
          frequency.dayOfMonth ?? anchor.getDate(),
          fromDate
        );
    }

    return next;
  }

  /**
   * Helper: Get frequency display text (localized). Previously hardcoded
   * English ("Every 2 months"), which leaked into ja/tc; now every branch
   * routes through the translation catalog.
   */
  getFrequencyText(frequency: RecurringFrequency): string {
    const interval = frequency.interval;
    const t = (key: string, params?: Record<string, string | number>) =>
      this.translationService.t(key, params);

    switch (frequency.type) {
      case 'daily':
        return interval === 1 ? t('frequency.daily') : t('settings.everyNDays', { n: interval });
      case 'weekly':
        return interval === 1 ? t('frequency.weekly') : t('settings.everyNWeeks', { n: interval });
      case 'monthly':
        return interval === 1 ? t('frequency.monthly') : t('settings.everyNMonths', { n: interval });
      case 'yearly':
        return interval === 1 ? t('frequency.yearly') : t('settings.everyNYears', { n: interval });
      default:
        return t('frequency.custom');
    }
  }
}
