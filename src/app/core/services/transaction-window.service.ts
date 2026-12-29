import { Injectable, computed, inject, signal } from '@angular/core';
import { QueryDocumentSnapshot, DocumentData, Timestamp } from '@angular/fire/firestore';
import { FirestoreService, PageQueryOptions, PageResult } from './firestore.service';
import { AuthService } from './auth.service';
import { CategoryService } from './category.service';
import { TranslationService } from './translation.service';
import { Transaction, TransactionFilters } from '../../models';
import {
  applyClientTransactionFilters,
  buildTransactionWhere
} from '../utils/transaction-query.utils';

export type WindowSortDirection = 'asc' | 'desc';
export type WindowLoadError = 'initial' | 'prev' | 'next';

/**
 * The window is capped at MAX_WINDOW rows the list shows: the rows left once
 * the client-only filters have run (visibleWindow). A fetch may briefly grow
 * it to MAX_WINDOW + BATCH_SIZE of them; crossing that threshold is what
 * "confirms" the scroll direction, and only then are rows discarded from the
 * opposite end. A single direction flip therefore never refetches rows that
 * were just dropped, and drops always happen well outside the viewport.
 *
 * The cap counted fetched rows once. Under a search that matched a few rows
 * of an account past the cap, the list stayed shorter than its scroller with
 * both edges in reach, each page at one edge dropped rows at the other, the
 * list asked for them back, and the two went on until the list's own fetch
 * cap stopped them wherever they stood: matches the window had held were
 * gone, with nothing on screen to scroll for them. With no client-only
 * filter the two counts are one.
 */
export const MAX_WINDOW = 100;
export const BATCH_SIZE = 25;
export const INITIAL_BATCH = 50;
const TRIM_THRESHOLD = MAX_WINDOW + BATCH_SIZE;
const MAX_FETCH_ATTEMPTS = 3;

type PageCursor = QueryDocumentSnapshot<DocumentData>;

/**
 * What a published server count describes: the filters its read counted under and which count read
 * it was, so a reader can tell a count read before some moment from one read after it
 * (`countReadsStarted`).
 */
export interface CountBasis {
  /** The read's place in the order count reads were started, from 1. */
  readonly seq: number;
  /** The filters the read counted under, the very object `reset` was handed. */
  readonly filters: TransactionFilters;
}

/** One server count read with its basis; `total` is null when the read failed. */
interface CountRead extends CountBasis {
  readonly total: number | null;
}

/**
 * Fixed-size sliding window over the user's transactions, ordered by date.
 *
 * Bounded alternative to the unbounded live query in
 * TransactionService.getTransactions(): only a window of rows is ever held in
 * memory, and scrolling pages it bidirectionally with document-snapshot
 * cursors. Not provided in root — the transactions page provides its own
 * instance so window state resets per visit.
 */
@Injectable()
export class TransactionWindowService {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);
  private categoryService = inject(CategoryService);
  private translationService = inject(TranslationService);

  /**
   * Parallel arrays: items[i] corresponds to snaps[i], so after any trim the
   * boundary cursors are always the snapshots of the boundary items.
   */
  private items: Transaction[] = [];
  private snaps: PageCursor[] = [];

  /**
   * Supersedes in-flight work: every async op captures the generation at start
   * and discards its result if a reset/refresh/jump bumped it meanwhile.
   */
  private generation = 0;
  /**
   * Symbol lock: a preempting op (reset/refresh/jump) takes over the lock and
   * a superseded fetch's cleanup cannot release it out from under the new op.
   */
  private currentOp: symbol | null = null;

  /**
   * The newest reset, refresh or jump while it is out, and null once it has
   * ended (track). A scroll page is not one: it replaces no rows.
   */
  private newestRead: Promise<void> | null = null;

  /** Backoff base for fetch retries; tests shrink this to keep specs fast. */
  retryBaseDelayMs = 1000;

  private filters = signal<TransactionFilters>({});
  private sortDirection = signal<WindowSortDirection>('desc');

  /** Raw fetched rows in server query order. */
  readonly window = signal<Transaction[]>([]);
  /**
   * categoryId -> display name as rendered, so search can match what the user
   * sees. Tracks late category loads and locale switches.
   */
  private categoryNames = computed(() => {
    const names = new Map<string, string>();
    for (const category of this.categoryService.categories()) {
      names.set(category.id, this.translationService.t(category.name));
    }
    return names;
  });
  /**
   * What the list renders: the window minus client-only filters. Cursors always
   * operate on the raw rows, so paging never skips server documents.
   */
  readonly visibleWindow = computed(() =>
    applyClientTransactionFilters(this.window(), this.filters(), {
      categoryNames: this.categoryNames()
    })
  );

  /**
   * Starts true: the page renders before the filter bar emits its initial
   * filter set (which triggers the first reset), and the spinner covers that gap.
   * The newest reset, refresh or jump lowers it as it ends, landed or failed:
   * one that overtakes the first reset is then the read the page waits on,
   * and the reset it replaced lowers nothing.
   */
  readonly isInitialLoading = signal<boolean>(true);
  /** Which edge a scroll prefetch is currently loading (drives the edge spinners). */
  readonly fetchingEdge = signal<'next' | 'prev' | null>(null);
  readonly isFetching = computed(() => this.fetchingEdge() !== null);
  readonly reachedStart = signal<boolean>(true);
  readonly reachedEnd = signal<boolean>(false);
  /**
   * Completed reset() count; consumers use it to react once per filter/sort
   * change instead of once per scrolled page.
   */
  readonly resetSeq = signal<number>(0);
  readonly totalCount = signal<number | null>(null);
  /**
   * The basis of `totalCount`, set in the same step from the same read, and null until the first
   * count lands. A count read that failed still names its basis. A scroll page reads no count and
   * never moves it.
   */
  readonly countBasis = signal<CountBasis | null>(null);
  private countReads = 0;
  readonly loadError = signal<WindowLoadError | null>(null);
  /**
   * Row the list should scroll to and highlight once it is rendered (set
   * after a mutation lands in the window). The list clears it when consumed.
   */
  readonly scrollTarget = signal<{ id: string; seq: number } | null>(null);
  private scrollSeq = 0;

  /**
   * How many count reads have been started: the `seq` the newest of them carries. A basis whose
   * `seq` is above a number taken from here came from a read started after it was taken.
   */
  countReadsStarted(): number {
    return this.countReads;
  }

  requestScrollTo(id: string): void {
    this.scrollTarget.set({ id, seq: ++this.scrollSeq });
  }

  clearScrollTarget(): void {
    this.scrollTarget.set(null);
  }

  readonly sort = this.sortDirection.asReadonly();

  private get userTransactionsPath(): string {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');
    return `users/${userId}/transactions`;
  }

  /**
   * Load the first page for a new filter/sort context. Existing rows stay
   * visible until the replacement page arrives (matching the previous live
   * query's behavior on filter changes); scroll fetches are blocked meanwhile
   * by the operation lock, so stale cursors are never used with new filters.
   */
  reset(
    filters: TransactionFilters = {},
    sort: WindowSortDirection = 'desc'
  ): Promise<void> {
    return this.track(this.readFirstPage(filters, sort));
  }

  private async readFirstPage(filters: TransactionFilters, sort: WindowSortDirection): Promise<void> {
    if (!this.authService.userId()) return;

    const op = this.takeLock();
    const gen = ++this.generation;
    this.filters.set(filters);
    this.sortDirection.set(sort);
    this.loadError.set(null);
    const count = this.readTotalCount();

    try {
      const page = await this.fetchPage({ limit: INITIAL_BATCH }, gen);
      const read = await count;
      if (gen !== this.generation) return;
      this.items = page.items;
      this.snaps = page.snapshots as PageCursor[];
      this.reachedStart.set(true);
      this.reachedEnd.set(page.items.length < INITIAL_BATCH);
      this.publishCount(read);
      this.publish();
      this.resetSeq.update(seq => seq + 1);
    } catch (error) {
      console.error('[TransactionWindow] Initial page failed:', error);
      const read = await count;
      if (gen !== this.generation) return;
      this.publishCount(read);
      this.loadError.set('initial');
    } finally {
      if (gen === this.generation) this.isInitialLoading.set(false);
      this.releaseLock(op);
    }
  }

  /**
   * Append a batch below the window. Returns rows added (0 when guarded,
   * already at the end, or the fetch failed).
   */
  async fetchNext(): Promise<number> {
    if (this.currentOp || this.reachedEnd() || this.snaps.length === 0) return 0;
    return this.fetchEdge('next');
  }

  /** Prepend a batch above the window (scrolling back up). */
  async fetchPrev(): Promise<number> {
    if (this.currentOp || this.reachedStart() || this.snaps.length === 0) return 0;
    return this.fetchEdge('prev');
  }

  private async fetchEdge(direction: 'next' | 'prev'): Promise<number> {
    const op = this.takeLock();
    const gen = this.generation;
    this.fetchingEdge.set(direction);
    this.loadError.set(null);

    try {
      const cursor: Partial<PageQueryOptions> =
        direction === 'next'
          ? { startAfterDoc: this.snaps[this.snaps.length - 1] }
          : { endBeforeDoc: this.snaps[0] };
      const page = await this.fetchPage({ ...cursor, limit: BATCH_SIZE }, gen);
      if (gen !== this.generation) return 0;

      if (direction === 'next') {
        this.items = [...this.items, ...page.items];
        this.snaps = [...this.snaps, ...(page.snapshots as PageCursor[])];
        if (page.items.length < BATCH_SIZE) this.reachedEnd.set(true);
        if (this.dropPast(TRIM_THRESHOLD, 'head')) this.reachedStart.set(false);
      } else {
        this.items = [...page.items, ...this.items];
        this.snaps = [...(page.snapshots as PageCursor[]), ...this.snaps];
        if (page.items.length < BATCH_SIZE) this.reachedStart.set(true);
        if (this.dropPast(TRIM_THRESHOLD, 'tail')) this.reachedEnd.set(false);
      }

      this.publish();
      return page.items.length;
    } catch {
      if (gen === this.generation) this.loadError.set(direction);
      return 0;
    } finally {
      this.fetchingEdge.set(null);
      this.releaseLock(op);
    }
  }

  /** Fallback entry point for the "couldn't load" UI: re-run whatever failed. */
  async retry(): Promise<void> {
    const failed = this.loadError();
    if (!failed) return;
    this.loadError.set(null);

    if (failed === 'next') {
      await this.fetchNext();
    } else if (failed === 'prev') {
      await this.fetchPrev();
    } else {
      await this.reset(this.filters(), this.sortDirection());
    }
  }

  /** Re-fetch the current view after a mutation, without blanking the list. */
  refresh(): Promise<void> {
    return this.track(this.readAgain());
  }

  private async readAgain(): Promise<void> {
    if (!this.authService.userId()) return;

    const op = this.takeLock();
    const gen = ++this.generation;
    this.loadError.set(null);
    const count = this.readTotalCount();

    try {
      let read: CountRead;
      if (this.reachedStart() || this.items.length === 0) {
        const requested = Math.max(this.items.length, INITIAL_BATCH);
        const page = await this.fetchPage({ limit: requested }, gen);
        read = await count;
        if (gen !== this.generation) return;
        this.items = page.items;
        this.snaps = page.snapshots as PageCursor[];
        this.reachedStart.set(true);
        this.reachedEnd.set(page.items.length < requested);
      } else {
        const held = this.items.length;
        const requested = held + BATCH_SIZE;
        const page = await this.fetchPage(
          { startAtValues: [this.items[0].date], limit: requested },
          gen
        );
        read = await count;
        if (gen !== this.generation) return;
        this.items = page.items;
        this.snaps = page.snapshots as PageCursor[];
        this.reachedEnd.set(page.items.length < requested);
        if (this.dropPast(MAX_WINDOW + 1, 'tail')) {
          this.reachedEnd.set(false);
        } else if (page.items.length === requested) {
          this.keepFirst(held);
          this.reachedEnd.set(false);
        }
      }
      this.publishCount(read);
      this.publish();
    } catch {
      if (gen === this.generation) this.loadError.set('initial');
    } finally {
      if (gen === this.generation) this.isInitialLoading.set(false);
      this.releaseLock(op);
    }
  }

  /**
   * Re-seed the window around a date that lies outside the current range
   * (e.g. an item added with a far-away date), so the list can show it.
   *
   * The rows above the target are read from the document cursor of its page's
   * first row, not from a date value, so the two pages meet exactly even where
   * rows share a date.
   */
  jumpTo(date: Timestamp): Promise<void> {
    return this.track(this.readAround(date));
  }

  private async readAround(date: Timestamp): Promise<void> {
    if (!this.authService.userId()) return;

    const op = this.takeLock();
    const gen = ++this.generation;
    this.loadError.set(null);
    const count = this.readTotalCount();

    try {
      const below = await this.fetchPage(
        { startAtValues: [date], limit: INITIAL_BATCH },
        gen
      );
      if (gen !== this.generation) return;

      if (below.items.length === 0) {
        const page = await this.fetchPage({ limit: INITIAL_BATCH }, gen);
        const read = await count;
        if (gen !== this.generation) return;
        this.items = page.items;
        this.snaps = page.snapshots as PageCursor[];
        this.reachedStart.set(true);
        this.reachedEnd.set(page.items.length < INITIAL_BATCH);
        this.publishCount(read);
        this.publish();
        return;
      }

      const above = await this.fetchPage(
        { endBeforeDoc: below.snapshots[0] as PageCursor, limit: BATCH_SIZE },
        gen
      );
      const read = await count;
      if (gen !== this.generation) return;

      this.items = [...above.items, ...below.items];
      this.snaps = [
        ...(above.snapshots as PageCursor[]),
        ...(below.snapshots as PageCursor[])
      ];
      this.reachedStart.set(above.items.length < BATCH_SIZE);
      this.reachedEnd.set(below.items.length < INITIAL_BATCH);
      this.publishCount(read);
      this.publish();
    } catch {
      if (gen === this.generation) this.loadError.set('initial');
    } finally {
      if (gen === this.generation) this.isInitialLoading.set(false);
      this.releaseLock(op);
    }
  }

  /**
   * Whether a date falls inside the currently loaded range — the caller uses
   * this to choose refresh() (in range) vs jumpTo() (outside). A boundary the
   * window has actually reached counts as in range, since a refresh from that
   * edge will include the row.
   */
  isInLoadedRange(date: Timestamp): boolean {
    if (this.items.length === 0) return this.reachedStart() && this.reachedEnd();

    const t = date.toMillis();
    const first = this.items[0].date.toMillis();
    const last = this.items[this.items.length - 1].date.toMillis();
    const hi = Math.max(first, last);
    const lo = Math.min(first, last);
    const desc = this.sortDirection() === 'desc';

    if (t > hi) return desc ? this.reachedStart() : this.reachedEnd();
    if (t < lo) return desc ? this.reachedEnd() : this.reachedStart();
    return true;
  }

  /**
   * Cuts the window back to MAX_WINDOW rows the list shows once it holds
   * `threshold` of them or more, dropping from `end`, and says whether it
   * cut. The cut falls beside the last shown row kept, so every fetched row
   * between two shown rows stays and the cursors still stand on the
   * window's own first and last rows.
   */
  private dropPast(threshold: number, end: 'head' | 'tail'): boolean {
    const shown = applyClientTransactionFilters(this.items, this.filters(), {
      categoryNames: this.categoryNames()
    });
    if (shown.length < threshold) return false;

    if (end === 'head') {
      const from = this.items.indexOf(shown[shown.length - MAX_WINDOW]);
      this.items = this.items.slice(from);
      this.snaps = this.snaps.slice(from);
    } else {
      const to = this.items.indexOf(shown[MAX_WINDOW - 1]) + 1;
      this.items = this.items.slice(0, to);
      this.snaps = this.snaps.slice(0, to);
    }
    return true;
  }

  /**
   * Cuts a re-read window back to the `count` rows it held before the read.
   * The read asks for a batch more than was held, and where the rows shown
   * stay under the cap (a search that matches few) nothing else cut that
   * batch off again: every refresh left the window a batch longer than the
   * last. Only a full page is cut, so a row added inside a window that has
   * reached the end stays.
   */
  private keepFirst(count: number): void {
    this.items = this.items.slice(0, count);
    this.snaps = this.snaps.slice(0, count);
  }

  /**
   * Hands `items` to the signal by reference, which is safe because the arrays
   * are only ever replaced (by slice or spread), never changed in place.
   */
  private publish(): void {
    this.window.set(this.items);
  }

  /** Sets the server count and its basis together, from one read. */
  private publishCount(read: CountRead): void {
    this.totalCount.set(read.total);
    this.countBasis.set({ seq: read.seq, filters: read.filters });
  }

  private baseOptions(): Pick<PageQueryOptions, 'where' | 'orderBy'> {
    return {
      where: buildTransactionWhere(this.filters()),
      orderBy: [{ field: 'date', direction: this.sortDirection() }]
    };
  }

  private async fetchPage(
    options: Omit<PageQueryOptions, 'where' | 'orderBy'>,
    gen: number
  ): Promise<PageResult<Transaction>> {
    const fullOptions: PageQueryOptions = { ...this.baseOptions(), ...options };
    let lastError: unknown;

    for (let attempt = 0; attempt < MAX_FETCH_ATTEMPTS; attempt++) {
      if (gen !== this.generation) break;
      try {
        return await this.firestoreService.getPage<Transaction>(
          this.userTransactionsPath,
          fullOptions
        );
      } catch (error) {
        lastError = error;
        if ((error as { code?: string }).code === 'failed-precondition') break;
        if (attempt < MAX_FETCH_ATTEMPTS - 1) {
          await this.delay(this.retryBaseDelayMs * 2 ** attempt);
        }
      }
    }
    throw lastError ?? new Error('superseded');
  }

  private readTotalCount(): Promise<CountRead> {
    const seq = ++this.countReads;
    const filters = this.filters();
    return this.firestoreService
      .countDocuments(this.userTransactionsPath, {
        where: buildTransactionWhere(filters)
      })
      .catch(() => null)
      .then(total => ({ seq, filters, total }));
  }

  /** Holds `read` as the newest reset, refresh or jump until it ends, however it ends. */
  private track(read: Promise<void>): Promise<void> {
    this.newestRead = read;
    const ended = (): void => {
      if (this.newestRead === read) this.newestRead = null;
    };
    read.then(ended, ended);
    return read;
  }

  /**
   * Resolves once no reset, refresh or jump is out, landed or failed: the one
   * out now, and any that replaces it meanwhile. A caller that is about to
   * decide something from the window waits on it first, since a read that is
   * out will replace the rows it would have read (#678), and waits on it again
   * after a read of its own, which a newer one may have replaced unanswered.
   */
  async settled(): Promise<void> {
    while (this.newestRead) {
      await this.newestRead.catch(() => undefined);
    }
  }

  private takeLock(): symbol {
    const op = Symbol('window-op');
    this.currentOp = op;
    return op;
  }

  private releaseLock(op: symbol): void {
    if (this.currentOp === op) this.currentOp = null;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
