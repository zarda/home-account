import { Injectable, effect, inject, signal, computed, Injector } from '@angular/core';
import {
  DocumentReference,
  Timestamp,
  deleteField,
  Transaction as FirestoreTransaction
} from '@angular/fire/firestore';
import { Observable, map, of, tap } from 'rxjs';
import { FirestoreService, QueryOptions } from './firestore.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { StorageService, MAX_RECEIPTS_PER_TRANSACTION } from './storage.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import type { LedgerRowChange, LedgerShareService } from './ledger-share.service';
import type { HouseholdIndexData } from '../utils/household-index.utils';

/**
 * Thrown when storing a receipt image would exceed the user's tier limit.
 * Callers surface the quota dialog instead of a generic error message.
 */
export const RECEIPT_IMAGE_LIMIT_ERROR = 'RECEIPT_IMAGE_LIMIT_REACHED';

/**
 * Thrown when a batch of receipt images could not be stored — one upload
 * failed and the ones that landed were rolled back, or the batch would push
 * the transaction past MAX_RECEIPTS_PER_TRANSACTION. Nothing was saved;
 * callers can say so instead of showing a generic error.
 */
export const RECEIPT_ATTACH_FAILED = 'RECEIPT_ATTACH_FAILED';

/**
 * Thrown when an amount is zero, negative or not a number. Import sources
 * (CSV columns, model-extracted receipts) can produce these; the write would
 * be rejected by firestore.rules anyway.
 */
export const INVALID_AMOUNT_ERROR = 'INVALID_TRANSACTION_AMOUNT';

/**
 * Thrown when a new link names a goal that does not exist or is no longer
 * active. Only the act of linking demands an active target — a link a row
 * already carries keeps counting through later edits whatever the goal's
 * state, and a vanished goal never blocks an unlink or a delete.
 */
export const GOAL_LINK_INVALID = 'GOAL_LINK_INVALID';

/**
 * Thrown when a split cannot be written: the purchase names a goal (a
 * contribution is a whole-purchase notion, and N counter moves on one goal
 * is the contention stageGoalTransition exists to avoid) or the parts do
 * not leave a positive remainder on the purchase's own category.
 */
export const SPLIT_REFUSED = 'SPLIT_REFUSED';
import {
  Transaction,
  TransactionFilters,
  CreateTransactionDTO,
  CategoryTotal,
  Goal,
  SplitPart,
  receiptImageCount,
  receiptImageSlots,
  baseCurrencyOf,
  roundToMinorUnit,
  householdIndexPath,
  ledgerCopyPath
} from '../../models';
import { roundMoney } from '../utils/transaction-aggregation.utils';
import { splitRemainder } from '../utils/split-purchase.utils';
import {
  applyClientTransactionFilters,
  buildTransactionWhere
} from '../utils/transaction-query.utils';
import { endOfDay, monthWindow, toDate } from '../utils/transaction-date.utils';
import { TransactionSnapshot } from '../utils/import-dto.utils';

/**
 * Whether a row holds any share key (a non-empty sharedWith). The sharing
 * code parses and validates each key; this only decides whether to load it.
 */
function isShared(row: { sharedWith?: unknown } | null | undefined): boolean {
  const shares = row?.sharedWith;
  return Array.isArray(shares) && shares.length > 0;
}

export interface UpdateTransactionOptions {
  /**
   * Called once the edit's write has been issued (and a shared row's copies
   * followed), before the server answers; never when the edit is refused
   * before that. Offline the answer waits for the connection, and a caller
   * can queue a write of its own right behind the edit from here: the
   * persistent mutation queue keeps both, in order, across a restart. The
   * edits that commit in a transaction reach it only once the commit is
   * answered, which offline they never are. Must not throw.
   */
  onIssued?: () => void;
}

export interface TransactionMutation {
  kind: 'add' | 'update' | 'delete';
  id: string;
  // Where the affected row now lives in date order; absent for deletes and
  // for updates that did not touch the date.
  date?: Timestamp;
  seq: number;
}

/** What a wipe removed: the account's rows, and their copies in the households. */
export interface TransactionWipe {
  deleted: number;
  copiesPurged: number;
}

/**
 * A wipe whose rows are all deleted while copies of them may still stand in a
 * household: the purge failed, or the index naming the households could not
 * be read, or the sharing code did not load. It still rejects, so an erasure
 * step reports failure and keeps the auth user; `deleted` counts the rows
 * this call removed, and `cause` is the first purge failure. A retry finds no
 * rows and runs the purge again.
 */
export class CopiesNotPurgedError extends Error {
  override name = 'CopiesNotPurgedError';

  constructor(readonly deleted: number, options?: ErrorOptions) {
    super(`${deleted} transactions deleted, but their household copies were not all purged`, options);
  }
}

@Injectable({ providedIn: 'root' })
export class TransactionService {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);
  private currencyService = inject(CurrencyService);
  private storageService = inject(StorageService);
  private receiptQuota = inject(ReceiptQuotaService);
  private injector = inject(Injector);
  /** The sharing code once loaded, so a later write does not wait on the import. */
  private sharing: LedgerShareService | null = null;

  /** Helper to update budgets after transaction changes */
  private async updateAffectedBudgets(categoryId: string): Promise<void> {
    // Lazy import to avoid circular dependency
    const { BudgetService } = await import('./budget.service');
    const budgetService = this.injector.get(BudgetService);
    await budgetService.recalculateBudgetsForCategory(categoryId);
  }

  /**
   * The code that keeps a shared row's household copies in step
   * (LedgerShareService). Reached only by this dynamic import, and only for
   * a row that names a household or a wipe of an account whose index lists
   * one, so it stays out of the initial bundle and a private row never loads
   * it.
   */
  private async ledgerShare(): Promise<LedgerShareService> {
    const { LedgerShareService } = await import('./ledger-share.service');
    return this.injector.get(LedgerShareService);
  }

  /**
   * The sharing code, or null when it does not load: a personal write never
   * fails for want of it, and the sweep repairs the copies it left behind.
   *
   * A plain write to a shared row resolves this before it issues the write,
   * then issues the write, hands its change to follow and only then awaits
   * it, all in one step: nothing the app could stop in lies between the write
   * entering the persistent queue and its change being journaled, and the
   * copy writes queue behind it.
   */
  private async sharingOrNull(): Promise<LedgerShareService | null> {
    try {
      return (this.sharing ??= await this.ledgerShare());
    } catch (error) {
      console.warn('[Transactions] The sharing code did not load; the sweep repairs the copies', error);
      return null;
    }
  }

  /**
   * For changes a transaction commits: when any row is shared, journals each
   * change (intend) before the commit, and answers the sharing code to hand
   * them to once the commit lands. Null when every row is private, or when
   * the code does not load.
   */
  private async journalShared(changes: readonly LedgerRowChange[]): Promise<LedgerShareService | null> {
    if (!changes.some(([, before, after]) => isShared(before) || isShared(after))) return null;
    const ledger = await this.sharingOrNull();
    for (const change of changes) ledger?.intend(...change);
    return ledger;
  }

  /**
   * Hands a transaction's changes to the sharing code once its commit has
   * landed, all together, so the copies of several rows share commits. A
   * no-op when `ledger` is null: every row private, or the code did not load.
   */
  private followAll(ledger: LedgerShareService | null, changes: readonly LedgerRowChange[]): void {
    ledger?.followMany(changes);
  }

  /**
   * The households the account's index names, ended memberships included:
   * a row's copy may sit in any of them. Read through getCollection, which
   * answers from the cache offline.
   */
  private async indexedHouseholds(): Promise<string[]> {
    const userId = this.authService.userId();
    if (!userId) return [];
    const index = await this.firestoreService.getCollection<HouseholdIndexData>(householdIndexPath(userId));
    return index.map(entry => entry.id);
  }

  /**
   * Where the row's copy would sit in every household of the index. A delete
   * takes each out in the row's own commit, whatever the row's sharedWith
   * says, since a stale cache may not hold its latest share; the rules pass
   * an author's delete of its own copy, one that is missing included.
   */
  private async copyPathsOf(txId: string): Promise<string[]> {
    const households = await this.indexedHouseholds();
    const userId = this.authService.userId();
    if (households.length === 0 || !userId) return [];
    try {
      return households.map(hid => ledgerCopyPath(hid, userId, txId));
    } catch {
      // An account id no copy can be named for: none was ever written.
      return [];
    }
  }

  /**
   * The window getByDateRange last published, which the dashboard and the
   * reports render; no other read writes it, and it empties on sign-out and
   * after a wipe.
   */
  transactions = signal<Transaction[]>([]);
  isLoading = signal<boolean>(false);

  /**
   * Last successful write, for consumers that read via one-shot windowed
   * queries instead of a live subscription (the transactions page). The seq
   * makes back-to-back writes to the same document distinct signal values.
   */
  lastMutation = signal<TransactionMutation | null>(null);
  private mutationSeq = 0;

  private noteMutation(kind: TransactionMutation['kind'], id: string, date?: Timestamp): void {
    this.lastMutation.set({ kind, id, date, seq: ++this.mutationSeq });
  }

  constructor() {
    // Root singletons survive the router navigation a sign-out performs, so
    // the published window has to be told or the next account renders the
    // previous account's totals until its first snapshot lands. Driven from
    // here rather than AuthService.signOut() because this service injects
    // AuthService — calling back the other way would close a dependency
    // cycle — and an effect also covers a session the SDK ends itself on a
    // device (a revoked token). On the web a sign-out from another tab or a
    // revoked token reloads the page instead, as does every account change
    // the page did not start (ADR 0163). Reset only on the signed-out edge:
    // resetting on sign-in as well could race the first snapshot of a fresh
    // load and blank it with nothing to re-emit.
    effect(() => {
      if (this.authService.userId() === null) {
        this.transactions.set([]);
        this.lastMutation.set(null);
      }
    });
  }

  /**
   * Computed signals. Totals go through amountInBase so rows whose stored
   * snapshot is stale (base currency changed) or corrupt (written against
   * unloaded rates) are converted live instead of summed as raw amounts.
   */
  totalIncome = computed(() => {
    const baseCurrency = baseCurrencyOf(this.authService.currentUser());
    return this.transactions()
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + this.currencyService.amountInBase(t, baseCurrency), 0);
  });

  totalExpense = computed(() => {
    const baseCurrency = baseCurrencyOf(this.authService.currentUser());
    return this.transactions()
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + this.currencyService.amountInBase(t, baseCurrency), 0);
  });

  balance = computed(() => this.totalIncome() - this.totalExpense());

  private get userTransactionsPath(): string {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');
    return `users/${userId}/transactions`;
  }

  /**
   * The goals collection, addressed directly rather than through
   * GoalService: the linked counter must commit in the same Firestore
   * transaction as the row write, GoalService reaches into transactions
   * for its delete sweep, and injecting each service into the other would
   * close a cycle for the sake of a template literal.
   */
  private get userGoalsPath(): string {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');
    return `users/${userId}/goals`;
  }

  /**
   * Get transactions with optional filters. A pure query: it never writes the
   * shared `transactions` signal, so importers and detectors can run narrow
   * windows without moving what the dashboard displays. Publishing is owned by
   * getByDateRange alone.
   *
   * Its text search matches no category name: nothing passes the names in,
   * since no caller searches through it, so wire them in as
   * TransactionWindowService does before a `searchQuery` is routed here.
   */
  getTransactions(filters?: TransactionFilters): Observable<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return of([]);

    return this.firestoreService.subscribeToCollection<Transaction>(
      this.userTransactionsPath,
      this.transactionsOptions(filters)
    ).pipe(
      map(transactions => {
        // Amount range and text search cannot be expressed on this Firestore
        // query, so they are applied after fetch. No context is passed: no
        // caller of this path searches, so category-name matching (supplied
        // by TransactionWindowService for the transactions page) is not
        // wired here — wire it up before routing a searchQuery through this.
        return applyClientTransactionFilters(transactions, filters);
      })
    );
  }

  /**
   * One-shot sibling of getTransactions, sharing its options builder and
   * client-side filter pass so the two queries cannot drift apart. For a
   * caller that acts on the result once — persists it, counts it, or gates
   * a decision on it — rather than rendering it and letting a listener
   * correct it: a listener's first emission here is whatever narrow window
   * this session happened to cache, not necessarily the account's actual
   * rows for these filters.
   */
  async getTransactionsOnce(filters?: TransactionFilters): Promise<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return [];

    const transactions = await this.firestoreService.getCollection<Transaction>(
      this.userTransactionsPath,
      this.transactionsOptions(filters)
    );
    return applyClientTransactionFilters(transactions, filters);
  }

  /** Shared by the live and one-shot variants so the two queries cannot drift. */
  private transactionsOptions(filters?: TransactionFilters): QueryOptions {
    const options: QueryOptions = {
      orderBy: [{ field: 'date', direction: 'desc' }]
    };

    const whereConditions = buildTransactionWhere(filters);
    if (whereConditions) {
      options.where = whereConditions;
    }

    return options;
  }

  /** Get a single transaction by ID */
  getTransactionById(id: string): Observable<Transaction | null> {
    return this.firestoreService.subscribeToDocument<Transaction>(
      `${this.userTransactionsPath}/${id}`
    );
  }

  /**
   * One-shot sibling of getTransactionById: a caller with nothing to keep a
   * subscription alive for gets this row's current data once, without
   * opening a listener. Maps a missing document to null the same way the
   * listener does.
   */
  async getTransactionOnce(id: string): Promise<Transaction | null> {
    const userId = this.authService.userId();
    if (!userId) return null;

    return this.firestoreService.getDocument<Transaction>(
      `${this.userTransactionsPath}/${id}`
    );
  }

  /**
   * Does a transaction already exist at this id?
   *
   * A one-shot read rather than a subscription: callers writing at
   * deterministic ids (the recurring engine, the queue processor replaying a
   * reclaimed receipt) need to know whether a write already landed before
   * they issue another, and have nothing to keep a subscription alive for.
   */
  async hasTransaction(id: string): Promise<boolean> {
    return (await this.firestoreService.getDocument(
      `${this.userTransactionsPath}/${id}`
    )) !== null;
  }

  /**
   * Add a new transaction.
   *
   * `options.id` writes at a caller-chosen id (backup restore, and the offline
   * queue replaying a row it already keyed). `options.snapshot` writes a
   * caller-supplied base-currency conversion verbatim instead of recomputing
   * it: a restore keeps a row's historical rate so restoring the same backup
   * twice produces the same document, and the import wizard's JSON door
   * stamps the rate a backup file recorded, because today's rate is not the
   * one the file was written at. `options.goalSnapshot` is the same contract
   * for a goal link: the pair is written verbatim and no goal counter is
   * touched — mid-restore the goal may not even exist yet, and the restore
   * flow recomputes every counter from the ledger afterwards. `data.goalId`
   * is the live path instead: the link and the goal's counter commit in one
   * Firestore transaction.
   *
   * `options.merge` and `options.createdAt` are restore-only. Merging leaves
   * keys the write does not mention alone, which is what stops a restore
   * erasing the receipt fields a live row already carries — a backup holds no
   * storage objects, so it can never re-supply them. The cost is that a
   * restore can no longer *clear* a field the backup dropped. And
   * `createdAt` has to come from the file for the same reason a restored rate
   * does: stamping now would restamp every pre-existing row and make a
   * second restore of the same file produce different documents.
   *
   * `options.skipBudgetRecalc` is for batch importers posting many rows in a
   * loop: recalculating per row reads and rewrites the same budgets over and
   * over. A caller that sets it owns the recalculation — one
   * recalculateBudgetsForCategory per distinct expense category, after the
   * loop.
   */
  async addTransaction(
    data: CreateTransactionDTO,
    options?: {
      id?: string;
      merge?: boolean;
      createdAt?: Timestamp;
      snapshot?: TransactionSnapshot;
      goalSnapshot?: { goalId: string; goalAmount: number };
      skipBudgetRecalc?: boolean;
    }
  ): Promise<string> {
    this.isLoading.set(true);

    try {
      const userId = this.authService.userId();
      if (!userId) throw new Error('User not authenticated');

      // firestore.rules rejects non-positive amounts. Fail here so importers
      // get a row they can report rather than an opaque permission error.
      if (!Number.isFinite(data.amount) || data.amount <= 0) {
        throw new Error(INVALID_AMOUNT_ERROR);
      }

      // Both refusals are the same shape as the two below: a merge that cannot
      // reach the write would be dropped in silence, and silence is what made
      // the receipt erasure survive a spec suite. Without an id the write goes
      // through addDocument, which has no merge to pass; with a goal link it
      // goes through createWithGoalLink, whose set() inside runTransaction
      // replaces the document outright — exactly the write being fixed here.
      if (options?.merge && !options.id) {
        throw new Error('A merge write needs a caller-chosen id');
      }
      if (options?.merge && data.goalId) {
        throw new Error('A merge write cannot be combined with a goal link');
      }
      // A merge write is a restore's, and a restored row is private: a file
      // never shares a row into a household.
      if (options?.merge && isShared(data)) {
        throw new Error('A merge write cannot carry shares');
      }

      let baseCurrency: string;
      let exchangeRate: number;
      let amountInBaseCurrency: number;
      if (options?.snapshot) {
        // The caller already computed this conversion — a restore's own
        // record, or a backup door's historical rate — so it is kept rather
        // than recomputed at today's rate.
        ({ baseCurrency, exchangeRate, amountInBaseCurrency } = options.snapshot);
      } else {
        baseCurrency = baseCurrencyOf(this.authService.currentUser());
        // The persisted base-currency snapshot must never be computed against
        // the not-yet-loaded default rate table (which silently maps unknown
        // currencies to 1:1 and stores raw foreign amounts as base amounts).
        await this.currencyService.ensureRatesLoaded();
        exchangeRate = this.currencyService.getExchangeRate(data.currency, baseCurrency);
        amountInBaseCurrency = data.amount * exchangeRate;
      }

      const transaction: Omit<Transaction, 'id'> = this.composeRow(
        userId,
        data,
        { baseCurrency, exchangeRate, amountInBaseCurrency },
        options?.createdAt ?? this.firestoreService.getTimestamp()
      );

      if (options?.goalSnapshot) {
        // Refused rather than resolved by precedence, like receipts+merge below.
        if (data.goalId) {
          throw new Error('A goal snapshot cannot be combined with a goal link');
        }
        transaction.goalId = options.goalSnapshot.goalId;
        transaction.goalAmount = options.goalSnapshot.goalAmount;
      }

      let id: string;
      const receiptFiles = data.receiptFiles ?? [];
      // A merge write is a restore's: it carries URLs, never files, and
      // replaying it here would re-point receiptUrls at slot 0 over
      // whatever the stale keys already held. Refuse the combination;
      // a plain overwrite is the only write receipt files ever get.
      if (receiptFiles.length > 0 && options?.merge) {
        throw new Error('A merge write cannot be combined with receipt files');
      }

      if (receiptFiles.length > 0) {
        if (receiptFiles.length > MAX_RECEIPTS_PER_TRANSACTION) {
          throw new Error(RECEIPT_ATTACH_FAILED);
        }
        // A new transaction always stores NEW images — enforce the tier quota
        if (!(await this.receiptQuota.canAddImages(receiptFiles.length))) {
          throw new Error(RECEIPT_IMAGE_LIMIT_ERROR);
        }
        // The storage objects and the Firestore document share this id as
        // their key. A caller-chosen id is as good a slot key as a
        // generated one — the object path is the id either way — so a
        // replayed queue row re-uploads into the same slot and writes the
        // same document instead of duplicating it.
        id = options?.id ?? this.firestoreService.generateId(this.userTransactionsPath);
        const urls = await this.uploadReceiptBatch(userId, id, receiptFiles, 0);
        transaction.receiptUrl = urls[0];
        transaction.receiptUrls = urls;
        transaction.receiptCount = urls.length;
        if (data.goalId) {
          await this.createWithGoalLink(id, transaction, data.goalId);
        } else {
          await this.writeNewRow(id, transaction);
        }
        this.receiptQuota.noteImagesAdded(urls.length);
      } else if (options?.id) {
        // Caller-supplied deterministic id: writing the same row twice lands
        // on one document instead of duplicating it. Whether that write
        // replaces or merges is the caller's to say — a restore merges so a
        // live row keeps what the file could not carry, while a replayed
        // queue row wants the plain overwrite.
        id = options.id;
        if (data.goalId) {
          await this.createWithGoalLink(id, transaction, data.goalId);
        } else {
          await this.writeNewRow(id, transaction, options.merge ?? false);
        }
      } else if (data.goalId) {
        // A linked create commits row and counter together, which needs a
        // ref before the write — so the id is pre-generated like the
        // receipts branch's rather than taken from addDocument.
        id = this.firestoreService.generateId(this.userTransactionsPath);
        await this.createWithGoalLink(id, transaction, data.goalId);
      } else if (isShared(transaction)) {
        // addDocument names the id only once the server answers, and the
        // row's copies are keyed by it as soon as the row is written.
        id = this.firestoreService.generateId(this.userTransactionsPath);
        await this.writeNewRow(id, transaction);
      } else {
        id = await this.firestoreService.addDocument(
          this.userTransactionsPath,
          transaction
        );
      }

      // Update affected budgets if this is an expense
      if (data.type === 'expense' && !options?.skipBudgetRecalc) {
        await this.updateAffectedBudgets(data.categoryId);
      }

      this.noteMutation('add', id, transaction.date);
      return id;
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * The row literal shared by every write path: a plain add, a restore
   * (whose DTO carries its own splitGroupId), and the split seams below
   * (which carry theirs via a synthesized DTO per row, never the caller's).
   * Takes the conversion pre-resolved so callers that skip currency work
   * (a restore's stored snapshot) and callers that split one purchase's
   * amount across several rows can each pass their own figures.
   */
  private composeRow(
    userId: string,
    data: CreateTransactionDTO,
    conversion: { baseCurrency: string; exchangeRate: number; amountInBaseCurrency: number },
    createdAt: Timestamp
  ): Omit<Transaction, 'id'> {
    return {
      userId,
      type: data.type,
      amount: data.amount,
      currency: data.currency,
      amountInBaseCurrency: conversion.amountInBaseCurrency,
      exchangeRate: conversion.exchangeRate,
      baseCurrency: conversion.baseCurrency,
      categoryId: data.categoryId,
      description: data.description,
      date: this.firestoreService.dateToTimestamp(data.date),
      createdAt,
      updatedAt: this.firestoreService.getTimestamp(),
      isRecurring: data.isRecurring ?? false,
      // Only include optional fields if they have values (Firestore rejects undefined)
      ...(data.note ? { note: data.note } : {}),
      ...(data.tags?.length ? { tags: data.tags } : {}),
      ...(data.recurringId ? { recurringId: data.recurringId } : {}),
      ...(data.splitGroupId ? { splitGroupId: data.splitGroupId } : {}),
      ...(data.period ? { period: data.period } : {}),
      ...(data.location ? { location: data.location } : {}),
      ...(data.sharedWith?.length ? { sharedWith: [...new Set(data.sharedWith)] } : {})
    };
  }

  /**
   * A new row written at a known id. A shared row's copies follow it: with
   * the sharing code at hand, the write is issued, then followed, then
   * awaited (sharingOrNull).
   */
  private async writeNewRow(id: string, row: Omit<Transaction, 'id'>, merge = false): Promise<void> {
    const ledger = isShared(row) ? await this.sharingOrNull() : null;
    const write = this.firestoreService.setDocument(`${this.userTransactionsPath}/${id}`, row, merge);
    ledger?.follow(id, null, row);
    await write;
  }

  /**
   * Write a new linked row and its goal's counter in one Firestore
   * transaction (the contribute() precedent): the link cannot land without
   * the counter moving, and two devices linking rows to the same goal both
   * land because the loser retries against the winner's counter. The
   * converted figure snapshots here, at write time, against loaded rates.
   */
  private async createWithGoalLink(
    id: string,
    transaction: Omit<Transaction, 'id'>,
    goalId: string
  ): Promise<void> {
    // Same guard as the base-currency snapshot: never against the unloaded
    // 1:1 fallback table.
    await this.currencyService.ensureRatesLoaded();
    const rowRef = this.firestoreService.getDocRef(`${this.userTransactionsPath}/${id}`);
    const goalRef = this.firestoreService.getDocRef(`${this.userGoalsPath}/${goalId}`);
    const ledger = await this.journalShared([[id, null, transaction]]);
    let linked!: Omit<Transaction, 'id'>;

    await this.firestoreService.runTransaction(async tx => {
      const goalSnapshot = await tx.get(goalRef);
      if (!goalSnapshot.exists()) throw new Error(GOAL_LINK_INVALID);
      const goal = goalSnapshot.data() as Goal;
      if (!goal.isActive) throw new Error(GOAL_LINK_INVALID);

      const goalAmount = roundMoney(
        this.currencyService.convert(transaction.amount, transaction.currency, goal.currency)
      );
      linked = { ...transaction, goalId, goalAmount };
      tx.set(rowRef, linked);
      tx.update(goalRef, {
        linkedAmount: roundMoney((goal.linkedAmount ?? 0) + goalAmount),
        updatedAt: this.firestoreService.getTimestamp()
      });
    });
    this.followAll(ledger, [[id, null, linked]]);
  }

  /**
   * Write a purchase's remainder and its parts as sibling rows sharing the
   * first row's id, in one Firestore transaction — no reads, since every
   * part is brand new. Parts copy the purchase's identity (type, currency,
   * rate, base currency, description, date, tags, location, period, and the
   * households it is shared into) but never its note, receipts, goal link or
   * recurring link (splitImportRow's exclusions); each part's own
   * amountInBaseCurrency is the purchase's own rate applied to the part,
   * never re-resolved (docs/money-snapshots.md).
   * Receipts stay on the first row — storage is keyed by row id, and a part
   * has no row of its own to key against until this transaction commits.
   * A commit that fails sweeps the receipt objects already uploaded:
   * uploadReceiptBatch rolls back only a failure inside its own batch, and no
   * row would ever name them. The quota learns of the images as soon as the
   * commit lands, before the budgets are recomputed, so a recompute that
   * fails cannot leave committed images uncounted.
   * Returns every id this call wrote, first row first, then each part in
   * the order given.
   */
  async addSplitTransaction(data: CreateTransactionDTO, parts: SplitPart[]): Promise<string[]> {
    this.isLoading.set(true);

    try {
      const userId = this.authService.userId();
      if (!userId) throw new Error('User not authenticated');

      // A contribution is a whole-purchase notion; the form hides the goal
      // field for a split, so reaching this is a caller bug, not user input.
      if (data.goalId) throw new Error(SPLIT_REFUSED);

      const remainder = splitRemainder(data.amount, parts, data.currency);
      if (remainder === null) throw new Error(SPLIT_REFUSED);

      const baseCurrency = baseCurrencyOf(this.authService.currentUser());
      // Same guard as the plain add: never against the not-yet-loaded 1:1
      // fallback table.
      await this.currencyService.ensureRatesLoaded();
      const exchangeRate = this.currencyService.getExchangeRate(data.currency, baseCurrency);
      const createdAt = this.firestoreService.getTimestamp();

      // Every id up front: the first keys the receipts and names the group,
      // and a transaction with pre-generated ids needs no read to place its
      // sibling writes (the recurring claim's own pattern).
      const firstId = this.firestoreService.generateId(this.userTransactionsPath);
      const partIds = parts.map(() => this.firestoreService.generateId(this.userTransactionsPath));

      const receiptFiles = data.receiptFiles ?? [];
      let uploadedUrls: string[] = [];
      if (receiptFiles.length > 0) {
        if (receiptFiles.length > MAX_RECEIPTS_PER_TRANSACTION) {
          throw new Error(RECEIPT_ATTACH_FAILED);
        }
        if (!(await this.receiptQuota.canAddImages(receiptFiles.length))) {
          throw new Error(RECEIPT_IMAGE_LIMIT_ERROR);
        }
        uploadedUrls = await this.uploadReceiptBatch(userId, firstId, receiptFiles, 0);
      }

      const conversion = (amount: number) => ({
        baseCurrency,
        exchangeRate,
        amountInBaseCurrency: amount * exchangeRate
      });

      const firstRow: Omit<Transaction, 'id'> = {
        ...this.composeRow(userId, { ...data, amount: remainder }, conversion(remainder), createdAt),
        splitGroupId: firstId,
        ...(uploadedUrls.length > 0
          ? { receiptUrl: uploadedUrls[0], receiptUrls: uploadedUrls, receiptCount: uploadedUrls.length }
          : {})
      };
      const partRows: Omit<Transaction, 'id'>[] = parts.map(part => {
        // splitRemainder already rounded this figure when it subtracted the
        // part from the total; writing the raw part.amount here would leave
        // the group summing to more (or less) than the purchase it split.
        const amount = roundToMinorUnit(part.amount, data.currency);
        return {
          ...this.composeRow(
            userId,
            {
              ...data,
              amount,
              categoryId: part.categoryId,
              note: undefined,
              recurringId: undefined,
              // A part is a brand-new manual row, never itself the posting of
              // a rule — true regardless of what the purchase being split was.
              isRecurring: false
            },
            conversion(amount),
            createdAt
          ),
          splitGroupId: firstId
        };
      });

      const changes: LedgerRowChange[] = [
        [firstId, null, firstRow],
        ...partIds.map((id, i): LedgerRowChange => [id, null, partRows[i]])
      ];
      const ledger = await this.journalShared(changes);
      try {
        await this.firestoreService.runTransaction(async tx => {
          tx.set(this.firestoreService.getDocRef(`${this.userTransactionsPath}/${firstId}`), firstRow);
          partIds.forEach((id, i) => {
            tx.set(this.firestoreService.getDocRef(`${this.userTransactionsPath}/${id}`), partRows[i]);
          });
        });
      } catch (error) {
        // uploadReceiptBatch's own rollback only covers a failure during the
        // upload itself; this covers the window after it succeeded but
        // before the row that references it ever committed, so the objects
        // it left behind would otherwise outlive every row that names them.
        if (uploadedUrls.length > 0) {
          await this.storageService.deleteReceiptSlots(
            userId,
            firstId,
            uploadedUrls.map((_, i) => i)
          );
        }
        throw error;
      }
      this.followAll(ledger, changes);

      // The rows and their receipt objects are already committed at this
      // point, so the quota must learn of them regardless of what the
      // budget recompute below does — matching addTransaction's own order.
      if (uploadedUrls.length > 0) {
        this.receiptQuota.noteImagesAdded(uploadedUrls.length);
      }

      if (data.type === 'expense') {
        const categoryIds = new Set([data.categoryId, ...parts.map(part => part.categoryId)]);
        for (const categoryId of categoryIds) {
          await this.updateAffectedBudgets(categoryId);
        }
      }

      this.noteMutation('add', firstId, firstRow.date);
      return [firstId, ...partIds];
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Shrink a stored row to its remainder and write its parts as sibling
   * rows, in one Firestore transaction that starts with its own tx.get —
   * never a pre-read — so a rival write between the caller's optimistic
   * view and this commit decides the remainder, not the other way round.
   * No side effects inside the callback but journaling the rows' shares,
   * which a rerun only repeats: the SDK re-runs it on contention, so budgets,
   * the copies and the mutation note all happen after the commit.
   * A row already in a group keeps its group id and the parts join it,
   * matching addSplitTransaction's own exclusions (note, receipts, goal
   * link, recurring link never copy to a part); a part is shared wherever
   * the row is.
   * Returns only the parts' ids; the row being split keeps its own.
   */
  async splitTransaction(id: string, parts: SplitPart[]): Promise<string[]> {
    this.isLoading.set(true);

    try {
      const userId = this.authService.userId();
      if (!userId) throw new Error('User not authenticated');

      const rowRef = this.firestoreService.getDocRef(`${this.userTransactionsPath}/${id}`);
      // Pre-generated, like the recurring claim and addSplitTransaction:
      // the callback itself must do no id-bearing side effect, since a
      // contended commit replays it.
      const partIds = parts.map(() => this.firestoreService.generateId(this.userTransactionsPath));
      const createdAt = this.firestoreService.getTimestamp();

      let row!: Transaction;
      // Known only from the transaction's own read: the rows are journaled
      // inside it, before its commit, and followed once it lands.
      let ledger: LedgerShareService | null = null;
      let changes: LedgerRowChange[] = [];

      await this.firestoreService.runTransaction(async tx => {
        const snapshot = await tx.get(rowRef);
        if (!snapshot.exists()) throw new Error('Transaction not found');
        row = snapshot.data() as Transaction;

        // A contribution is a whole-purchase notion; N counter moves on one
        // goal is the contention stageGoalTransition exists to avoid.
        if (row.goalId) throw new Error(SPLIT_REFUSED);

        const remainder = splitRemainder(row.amount, parts, row.currency);
        if (remainder === null) throw new Error(SPLIT_REFUSED);

        const groupId = row.splitGroupId ?? id;

        const shrunk = {
          amount: remainder,
          amountInBaseCurrency: remainder * row.exchangeRate,
          updatedAt: this.firestoreService.getTimestamp(),
          // Only stamped the first time this row is split — a row already
          // in a group keeps it, so the field alone still says "which
          // group", never a second one layered on top.
          ...(row.splitGroupId ? {} : { splitGroupId: id })
        };
        tx.update(rowRef, shrunk);
        changes = [[id, row, { ...row, ...shrunk }]];

        // A row written before base-currency stamping carries no base of its
        // own; the account's current base is the only value available for
        // its part.
        const baseCurrency = row.baseCurrency ?? baseCurrencyOf(this.authService.currentUser());
        partIds.forEach((partId, i) => {
          const part = parts[i];
          // Same rounding splitRemainder already applied when it subtracted
          // this part from the row's amount, so the group still sums to it.
          const amount = roundToMinorUnit(part.amount, row.currency);
          const partData: CreateTransactionDTO = {
            type: row.type,
            currency: row.currency,
            description: row.description,
            date: row.date.toDate(),
            categoryId: part.categoryId,
            amount,
            isRecurring: false,
            splitGroupId: groupId,
            ...(row.tags?.length ? { tags: row.tags } : {}),
            ...(row.location ? { location: row.location } : {}),
            ...(row.period ? { period: row.period } : {}),
            // A part is shared wherever the purchase it came from is.
            ...(isShared(row) ? { sharedWith: row.sharedWith } : {})
          };
          const partRow = this.composeRow(
            userId,
            partData,
            { baseCurrency, exchangeRate: row.exchangeRate, amountInBaseCurrency: amount * row.exchangeRate },
            createdAt
          );
          tx.set(this.firestoreService.getDocRef(`${this.userTransactionsPath}/${partId}`), partRow);
          changes.push([partId, null, partRow]);
        });
        ledger = await this.journalShared(changes);
      });
      this.followAll(ledger, changes);

      if (row.type === 'expense') {
        const categoryIds = new Set([row.categoryId, ...parts.map(part => part.categoryId)]);
        for (const categoryId of categoryIds) {
          await this.updateAffectedBudgets(categoryId);
        }
      }

      this.noteMutation('update', id, row.date);
      return partIds;
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Stage the goal-counter consequences of an update, against the row as
   * this transaction actually read it. Only reads: it returns the row's
   * link fields and the goal writes for the caller to apply after its own
   * reads, because Firestore orders every read in a transaction before the
   * first write.
   *
   * The stored figure is re-snapshotted only when the update touches amount
   * or currency — an unrelated edit converting at today's rates would move
   * a counter the user never touched. `moneyTouched` is that decision, made
   * once in updateTransaction against the stored row and passed in rather
   * than re-derived here: it is a comparison, not something the shape of
   * `updateData` can be trusted to reveal. Decrements clamp at zero so
   * counter drift can never block an edit; a vanished goal is finished off
   * rather than resurrected; only a NEW link demands an existing, active goal.
   *
   * Precondition: rates are loaded whenever a conversion may be needed
   * (updateTransaction awaits ensureRatesLoaded before any link-involved
   * branch).
   */
  private async stageGoalTransition(
    tx: FirestoreTransaction,
    row: Transaction,
    data: Partial<CreateTransactionDTO>,
    updateData: Partial<Transaction>,
    moneyTouched: boolean
  ): Promise<{
    linkFields: Record<string, unknown>;
    goalWrites: { ref: DocumentReference; data: Record<string, unknown> }[];
  }> {
    const none = { linkFields: {}, goalWrites: [] };
    const oldGoalId = row.goalId;
    // A PRESENCE test, deliberately: it separates "clear the link" (key
    // present, value undefined) from "the caller did not mention it" (key
    // absent), which a truthiness test would collapse into an unlink. Not the
    // same question as the `linkInvolved` gate in updateTransaction, which
    // tests the value.
    const newGoalId = 'goalId' in data ? data.goalId : oldGoalId;
    if (!oldGoalId && !newGoalId) return none;

    const oldGoalAmount = row.goalAmount ?? 0;
    // What the row will hold after this update, whichever side supplies it.
    const amount = updateData.amount ?? row.amount;
    const currency = updateData.currency ?? row.currency;
    const clearedLink = { goalId: deleteField(), goalAmount: deleteField() };
    const goalRefOf = (goalId: string): DocumentReference =>
      this.firestoreService.getDocRef(`${this.userGoalsPath}/${goalId}`);
    const counterWrite = (ref: DocumentReference, linkedAmount: number) => ({
      ref,
      data: {
        linkedAmount: Math.max(0, roundMoney(linkedAmount)),
        updatedAt: this.firestoreService.getTimestamp()
      }
    });

    // Unlink: back the stored figure out and clear the pair.
    if (oldGoalId && !newGoalId) {
      const goalRef = goalRefOf(oldGoalId);
      const snapshot = await tx.get(goalRef);
      if (!snapshot.exists()) return { linkFields: clearedLink, goalWrites: [] };
      const goal = snapshot.data() as Goal;
      return {
        linkFields: clearedLink,
        goalWrites: [counterWrite(goalRef, (goal.linkedAmount ?? 0) - oldGoalAmount)]
      };
    }

    // Link kept (active or not — leaving needs no gate, only arriving does).
    if (oldGoalId && oldGoalId === newGoalId) {
      const goalRef = goalRefOf(oldGoalId);
      const snapshot = await tx.get(goalRef);
      if (!snapshot.exists()) {
        // A deleteGoal sweep raced this edit: finish the sweep's work
        // rather than resurrect a link to nothing.
        return { linkFields: clearedLink, goalWrites: [] };
      }
      if (!moneyTouched) return none;
      const goal = snapshot.data() as Goal;
      const goalAmount = roundMoney(
        this.currencyService.convert(amount, currency, goal.currency)
      );
      if (goalAmount === oldGoalAmount) return none;
      return {
        linkFields: { goalAmount },
        goalWrites: [
          counterWrite(goalRef, (goal.linkedAmount ?? 0) - oldGoalAmount + goalAmount)
        ]
      };
    }

    // New link, possibly a switch: the target must exist and be active.
    const newRef = goalRefOf(newGoalId as string);
    const newSnapshot = await tx.get(newRef);
    if (!newSnapshot.exists()) throw new Error(GOAL_LINK_INVALID);
    const newGoal = newSnapshot.data() as Goal;
    if (!newGoal.isActive) throw new Error(GOAL_LINK_INVALID);
    const goalAmount = roundMoney(
      this.currencyService.convert(amount, currency, newGoal.currency)
    );

    const goalWrites = [counterWrite(newRef, (newGoal.linkedAmount ?? 0) + goalAmount)];
    if (oldGoalId) {
      const oldRef = goalRefOf(oldGoalId);
      const oldSnapshot = await tx.get(oldRef);
      if (oldSnapshot.exists()) {
        const oldGoal = oldSnapshot.data() as Goal;
        goalWrites.push(counterWrite(oldRef, (oldGoal.linkedAmount ?? 0) - oldGoalAmount));
      }
    }
    return { linkFields: { goalId: newGoalId, goalAmount }, goalWrites };
  }

  /**
   * Commit a link-involved update: one transaction re-reads the row, stages
   * the link against that fresh read and adjusts the affected counters, so
   * the link fields and the goal counters cannot disagree.
   */
  private async updateWithGoalSync(
    id: string,
    data: Partial<CreateTransactionDTO>,
    updateData: Partial<Transaction>,
    moneyTouched: boolean
  ): Promise<void> {
    const rowRef = this.firestoreService.getDocRef(`${this.userTransactionsPath}/${id}`);
    let ledger: LedgerShareService | null = null;
    let changes: LedgerRowChange[] = [];

    await this.firestoreService.runTransaction(async tx => {
      const snapshot = await tx.get(rowRef);
      if (!snapshot.exists()) throw new Error('Transaction not found');
      const row = snapshot.data() as Transaction;

      const staged = await this.stageGoalTransition(
        tx,
        row,
        data,
        updateData,
        moneyTouched
      );
      tx.update(rowRef, {
        ...updateData,
        ...staged.linkFields,
        updatedAt: this.firestoreService.getTimestamp()
      });
      for (const write of staged.goalWrites) {
        tx.update(write.ref, write.data);
      }
      // Journaled from the transaction's own read, before its commit.
      changes = [[id, row, { ...row, ...updateData }]];
      ledger = await this.journalShared(changes);
    });
    this.followAll(ledger, changes);
  }

  /**
   * Edits a stored row: an edit that appends receipts, sets a goal link or
   * changes a linked row commits in a Firestore transaction, which needs the
   * network, and any other is a plain update, which offline waits in the
   * persistent queue.
   */
  async updateTransaction(
    id: string,
    data: Partial<CreateTransactionDTO>,
    options: UpdateTransactionOptions = {}
  ): Promise<void> {
    this.isLoading.set(true);

    try {
      // An edit sent from a stale read would undo a share or an unshare made
      // since; LedgerShareService's share and unshare change them alone.
      if (data.sharedWith !== undefined) {
        throw new Error('An edit cannot carry shares: share and unshare change them');
      }

      // Get the current transaction to track category changes
      const currentTransaction = await this.firestoreService.getDocument<Transaction>(
        `${this.userTransactionsPath}/${id}`
      );

      const updateData: Partial<Transaction> = {};

      if (data.type !== undefined) updateData.type = data.type;
      if (data.categoryId !== undefined) updateData.categoryId = data.categoryId;
      if (data.description !== undefined) updateData.description = data.description;
      if (data.note !== undefined) updateData.note = data.note;
      if (data.tags !== undefined) updateData.tags = data.tags;
      // Distinguish "not part of this update" (key absent — e.g. the
      // note-only update conversion issues) from "cleared" (key present,
      // value undefined): a cleared location or budget period is removed from
      // the document rather than left at its old value.
      if ('location' in data) {
        updateData.location = data.location
          ?? (deleteField() as unknown as Transaction['location']);
      }
      if ('period' in data) {
        updateData.period = data.period
          ?? (deleteField() as unknown as Transaction['period']);
      }

      if (data.date !== undefined) {
        updateData.date = this.firestoreService.dateToTimestamp(data.date);
      }

      // Whether this edit moved the money, measured against the STORED row
      // rather than against which keys the caller supplied. The transaction
      // form sends amount and currency on every edit, so a key-presence test
      // re-snapshots at today's rate under a description edit — rewriting the
      // row's base-currency value and every total that reads it.
      const moneyTouched = !!currentTransaction && (
        (data.amount !== undefined && data.amount !== currentTransaction.amount) ||
        (data.currency !== undefined && data.currency !== currentTransaction.currency)
      );

      // Recalculate amount in base currency if amount or currency changed
      if (moneyTouched && currentTransaction) {
        const amount = data.amount ?? currentTransaction.amount;
        const currency = data.currency ?? currentTransaction.currency;
        const baseCurrency = baseCurrencyOf(this.authService.currentUser());
        // Same guard as addTransaction: never snapshot against unloaded rates.
        await this.currencyService.ensureRatesLoaded();
        const exchangeRate = this.currencyService.getExchangeRate(currency, baseCurrency);

        updateData.amount = amount;
        updateData.currency = currency;
        updateData.exchangeRate = exchangeRate;
        updateData.amountInBaseCurrency = amount * exchangeRate;
        updateData.baseCurrency = baseCurrency;
      }

      // Whether this update can move a goal counter: it names a link (set or
      // switch), or the row already carries one — which covers clearing it
      // too, since there is nothing to clear otherwise. A test on the VALUE,
      // not the key: the transaction form installs `goalId` on every edit, so
      // a presence test sends every unlinked edit down the transactional path
      // and off the offline-capable one. Not to be confused with the presence
      // test in stageGoalTransition, which answers a different question.
      // Conversions must never run against the unloaded 1:1 fallback table.
      const linkInvolved = !!data.goalId || !!currentTransaction?.goalId;
      if (linkInvolved) {
        await this.currencyService.ensureRatesLoaded();
      }

      // Append newly provided receipt images after the existing ones.
      // Replacing an image is remove-then-attach; an update never overwrites
      // a stored object another writer still references.
      const appendUserId = data.receiptFiles?.length ? this.authService.userId() : null;
      if (data.receiptFiles?.length && appendUserId) {
        const total = receiptImageCount(currentTransaction) + data.receiptFiles.length;
        if (total > MAX_RECEIPTS_PER_TRANSACTION) {
          throw new Error(RECEIPT_ATTACH_FAILED);
        }
        // Appended images are always new — enforce the tier quota
        if (!(await this.receiptQuota.canAddImages(data.receiptFiles.length))) {
          throw new Error(RECEIPT_IMAGE_LIMIT_ERROR);
        }

        const appended = await this.appendReceiptsTransactionally(
          id,
          appendUserId,
          data.receiptFiles,
          this.receiptSlotsOf(currentTransaction).length,
          updateData,
          data,
          moneyTouched
        );
        // After the commit, not before: a placement retry or abort must not
        // bump the local quota count for images that never landed.
        this.receiptQuota.noteImagesAdded(appended);
        options.onIssued?.();
      } else if (linkInvolved) {
        await this.updateWithGoalSync(id, data, updateData, moneyTouched);
        options.onIssued?.();
      } else {
        // Issued, followed, then awaited, with the sharing code at hand first
        // (sharingOrNull).
        const shared = currentTransaction && isShared(currentTransaction) ? currentTransaction : null;
        const ledger = shared ? await this.sharingOrNull() : null;
        const write = this.firestoreService.updateDocument(
          `${this.userTransactionsPath}/${id}`,
          updateData
        );
        if (shared) ledger?.follow(id, shared, { ...shared, ...updateData });
        // In the step that issued the write, so nothing a caller queues from
        // here can land ahead of the edit or its copies.
        options.onIssued?.();
        await write;
      }

      // Update affected budgets for expense transactions
      if (currentTransaction) {
        const wasExpense = currentTransaction.type === 'expense';
        const isExpense = (data.type ?? currentTransaction.type) === 'expense';
        const oldCategoryId = currentTransaction.categoryId;
        const newCategoryId = data.categoryId ?? oldCategoryId;

        // If category changed or amount/type changed, recalculate affected budgets
        if (wasExpense || isExpense) {
          if (oldCategoryId !== newCategoryId) {
            // Category changed - update both old and new
            await this.updateAffectedBudgets(oldCategoryId);
            await this.updateAffectedBudgets(newCategoryId);
          } else if (wasExpense || isExpense) {
            // Same category but amount or type might have changed
            await this.updateAffectedBudgets(oldCategoryId);
          }
        }
      }

      this.noteMutation('update', id, updateData.date ?? currentTransaction?.date);
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Upload a batch of receipt images into consecutive slots, all-or-nothing:
   * if any upload rejects, the slots that did land are deleted best-effort
   * and the whole batch fails. The caller writes the document only after
   * this resolves, so a failed batch leaves the row exactly as it was — and
   * because the document never referenced the attempted slots, a retry
   * simply overwrites them, so even a rollback whose deletes fail leaves no
   * permanent orphan.
   */
  private async uploadReceiptBatch(
    userId: string,
    transactionId: string,
    files: File[],
    firstSlot: number
  ): Promise<string[]> {
    const results = await Promise.allSettled(
      files.map((file, i) =>
        this.storageService.uploadReceipt(userId, transactionId, file, firstSlot + i)
      )
    );

    const failure = results.find(result => result.status === 'rejected');
    if (failure) {
      const landed = results
        .map((result, i) => (result.status === 'fulfilled' ? firstSlot + i : -1))
        .filter(slot => slot >= 0);
      await this.storageService.deleteReceiptSlots(userId, transactionId, landed);
      // The sentinel is the contract every caller matches on; the cause is the
      // diagnosis. Replacing one with the other is why a photo that was simply
      // too large reached the user as "could not be saved", and took a code
      // read to explain (#334).
      const cause = (failure as PromiseRejectedResult).reason;
      console.error('[Transactions] Receipt upload failed:', cause);
      throw new Error(RECEIPT_ATTACH_FAILED, { cause });
    }

    return results.map(result => (result as PromiseFulfilledResult<string>).value);
  }

  /**
   * The slot array as stored: a legacy row's single receiptUrl is its slot 0.
   * Length (tombstones included) is the next free slot — interior tombstones
   * are never reused so images keep their order.
   */
  private receiptSlotsOf(
    transaction: Pick<Transaction, 'receiptUrl' | 'receiptUrls'> | null | undefined
  ): string[] {
    return transaction?.receiptUrls
      ? [...transaction.receiptUrls]
      : transaction?.receiptUrl
        ? [transaction.receiptUrl]
        : [];
  }

  /**
   * The three receipt fields for a slot array, trailing tombstones truncated.
   * A truncated slot is safe to append into later because its object is
   * confirmed gone. Clearing the last image deletes the fields rather than
   * writing [] or '' — the quota query's receiptUrl > '' range filter
   * requires it (ADR 0006).
   */
  private receiptFieldPayload(slots: string[]): Record<string, unknown> {
    const truncated = [...slots];
    while (truncated.length > 0 && !truncated[truncated.length - 1]) truncated.pop();

    const remaining = truncated.filter(url => !!url).length;
    if (remaining === 0) {
      return { receiptUrl: deleteField(), receiptUrls: deleteField(), receiptCount: 0 };
    }
    return {
      // The pointer follows the first live image so the quota query and
      // single-image read sites keep resolving.
      receiptUrl: truncated.find(url => !!url),
      receiptUrls: truncated,
      receiptCount: remaining
    };
  }

  /**
   * Upload the files at optimistically chosen slots, then place their URLs
   * into receiptUrls inside a Firestore transaction that re-reads the
   * document, so a rival's concurrent slot edit is never clobbered by a
   * stale array. The upload has to happen before the transaction (a
   * transaction cannot wait on Storage), which is why placement can fail:
   *
   * - A rival append committed the same indices first: back off and retry at
   *   fresh slots (bounded). The contested keys hold our bytes but the
   *   rival's committed URLs — never delete them; the orphaned uncontested
   *   uploads are invisible and get overwritten by any later append.
   * - The document vanished, or fresh state is at the cap: sweep whatever we
   *   uploaded that no committed entry references, and fail the attach whole.
   *
   * Returns the number of images appended. The scalar fields of updateData
   * commit in the same transaction so an update is atomic as a whole —
   * including, via `data`, any goal-link transition the update carries.
   */
  private async appendReceiptsTransactionally(
    id: string,
    userId: string,
    files: File[],
    optimisticFirstSlot: number,
    updateData: Partial<Transaction>,
    data: Partial<CreateTransactionDTO>,
    moneyTouched: boolean
  ): Promise<number> {
    const path = `${this.userTransactionsPath}/${id}`;
    const docRef = this.firestoreService.getDocRef(path);
    const maxPlacementAttempts = 3;

    let firstSlot = optimisticFirstSlot;
    let uploadedSlots: number[] = [];
    let ledger: LedgerShareService | null = null;
    let changes: LedgerRowChange[] = [];

    for (let attempt = 1; attempt <= maxPlacementAttempts; attempt++) {
      const urls = await this.uploadReceiptBatch(userId, id, files, firstSlot);
      uploadedSlots = urls.map((_, i) => firstSlot + i);

      let outcome: 'vanished' | 'collision' | 'over_cap' | 'committed';
      try {
        outcome = await this.firestoreService.runTransaction(async tx => {
          const snapshot = await tx.get(docRef);
          if (!snapshot.exists()) return 'vanished';

          const row = snapshot.data() as Transaction;
          const slots = this.receiptSlotsOf(row);
          // A live entry at one of our indices means a rival append won them.
          if (uploadedSlots.some(slot => !!slots[slot])) return 'collision';

          const liveCount = slots.filter(url => !!url).length;
          if (liveCount + urls.length > MAX_RECEIPTS_PER_TRANSACTION) return 'over_cap';

          // Goal reads must land here, after the row read and before the
          // first write (Firestore orders all of a transaction's reads
          // ahead of its writes).
          const staged = await this.stageGoalTransition(
            tx, row, data, updateData, moneyTouched
          );

          // Pad up to our first index with tombstones — a racing removal may
          // have truncated the array underneath the upload — so that
          // index == storage slot keeps holding.
          while (slots.length < firstSlot) slots.push('');
          urls.forEach((url, i) => {
            slots[firstSlot + i] = url;
          });

          tx.update(docRef, {
            ...updateData,
            ...staged.linkFields,
            ...this.receiptFieldPayload(slots),
            updatedAt: this.firestoreService.getTimestamp()
          });
          for (const write of staged.goalWrites) {
            tx.update(write.ref, write.data);
          }
          // Journaled from the transaction's own read, before its commit.
          changes = [[id, row, { ...row, ...updateData }]];
          ledger = await this.journalShared(changes);
          return 'committed';
        });
      } catch (error) {
        // A link error (dead or inactive goal) aborts the attach whole.
        // Nothing committed references the uploads, so sweep them like any
        // other failed attempt before letting the error surface.
        await this.sweepUncommittedSlots(path, userId, id, uploadedSlots);
        throw error;
      }

      if (outcome === 'committed') {
        this.followAll(ledger, changes);
        return urls.length;
      }

      if (outcome === 'collision' && attempt < maxPlacementAttempts) {
        const fresh = await this.firestoreService.getDocument<Transaction>(path);
        if (fresh) {
          firstSlot = this.receiptSlotsOf(fresh).length;
          continue;
        }
      }
      break;
    }

    await this.sweepUncommittedSlots(path, userId, id, uploadedSlots);
    throw new Error(RECEIPT_ATTACH_FAILED);
  }

  /**
   * Delete the uploaded objects a failed attach left behind — but only at
   * slots no committed entry references: a contested slot is the rival's
   * now, and deleting it would break their committed image.
   */
  private async sweepUncommittedSlots(
    path: string,
    userId: string,
    id: string,
    uploadedSlots: number[]
  ): Promise<void> {
    const fresh = await this.firestoreService.getDocument<Transaction>(path);
    const freshSlots = this.receiptSlotsOf(fresh);
    const orphaned = uploadedSlots.filter(slot => !freshSlots[slot]);
    await this.storageService.deleteReceiptSlots(userId, id, orphaned);
  }

  /**
   * Remove one of a transaction's stored receipt images, freeing one quota
   * slot. The slot is tombstoned in receiptUrls (never re-indexed) so the
   * remaining entries keep matching their storage keys; the transaction
   * itself is untouched. Removing an already-empty slot is a no-op.
   *
   * The object is deleted before the slot is tombstoned, never after:
   * committing first would let this delete land after a racing append reused
   * the slot, destroying that image (ADR 0007).
   */
  async removeReceiptAt(id: string, slot: number): Promise<void> {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');

    const path = `${this.userTransactionsPath}/${id}`;
    const transaction = await this.firestoreService.getDocument<Transaction>(path);
    if (!transaction) return;
    if (!this.receiptSlotsOf(transaction)[slot]) return;

    // Storage before Firestore, deliberately: the truncation invariant ("a
    // truncated slot is safe to append into because its object is confirmed
    // gone") only holds if the object is deleted before the array commits.
    // Committing first would let this delete land after a racing append
    // reused the slot, silently destroying the appender's object. The
    // residual the other way — this delete lands, then the commit fails —
    // leaves a visibly broken image that retrying the removal heals, since
    // deleteReceipt treats object-not-found as success. See ADR 0007.
    await this.storageService.deleteReceipt(userId, id, slot);

    const docRef = this.firestoreService.getDocRef(path);
    const removed = await this.firestoreService.runTransaction(async tx => {
      const snapshot = await tx.get(docRef);
      if (!snapshot.exists()) return false;

      // Tombstone against the transaction's fresh read, never the earlier
      // one: a rival's tombstone or truncation must not be resurrected by a
      // stale copy of the array.
      const slots = this.receiptSlotsOf(snapshot.data() as Transaction);
      if (!slots[slot]) return false;

      slots[slot] = '';
      tx.update(docRef, {
        ...this.receiptFieldPayload(slots),
        updatedAt: this.firestoreService.getTimestamp()
      });
      return true;
    });

    // Only a commit that actually tombstoned the slot frees a quota slot — a
    // rival that emptied it first already took the decrement.
    if (removed) this.receiptQuota.noteImagesRemoved(1);
  }

  /**
   * Remove every stored receipt image of a transaction, freeing their quota
   * slots. The transaction itself is untouched.
   *
   * It removes what existed when it was called: only the slots that held an
   * image at that read are swept and tombstoned, so an image another device
   * appends meanwhile, past them or into a slot that was empty then, survives
   * with its object. Storage is swept before the commit, as in removeReceiptAt.
   */
  async removeAllReceipts(id: string): Promise<void> {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');

    const path = `${this.userTransactionsPath}/${id}`;
    const transaction = await this.firestoreService.getDocument<Transaction>(path);
    const count = receiptImageCount(transaction);
    if (!transaction || count === 0) return;

    // "Remove what existed when clicked": the sweep asks only for the slots
    // that held an image at read time (an emptied slot's object went with its
    // image), and the tombstones below cover those slots alone. Another
    // device can append past the span seen here or, once its removal has
    // truncated trailing tombstones, into a slot that was empty here; either
    // way that image is neither swept nor tombstoned, so it survives the
    // clear together with its object. Storage before Firestore for the same
    // reason as removeReceiptAt.
    const sweptSlots = receiptImageSlots(transaction).map(image => image.slot);
    await this.storageService.deleteReceiptSlots(userId, id, sweptSlots);

    const docRef = this.firestoreService.getDocRef(path);
    const removed = await this.firestoreService.runTransaction(async tx => {
      const snapshot = await tx.get(docRef);
      if (!snapshot.exists()) return 0;

      // Only the slots swept: each lies inside the span read above.
      const slots = this.receiptSlotsOf(snapshot.data() as Transaction);
      let tombstoned = 0;
      for (const slot of sweptSlots) {
        if (slot < slots.length && slots[slot]) {
          slots[slot] = '';
          tombstoned += 1;
        }
      }
      if (tombstoned === 0) return 0;

      tx.update(docRef, {
        ...this.receiptFieldPayload(slots),
        updatedAt: this.firestoreService.getTimestamp()
      });
      return tombstoned;
    });

    // The delta is what the commit actually tombstoned, not the count seen
    // at read time — a rival removal may have taken some slots first.
    if (removed > 0) this.receiptQuota.noteImagesRemoved(removed);
  }

  /**
   * Deletes the row in one commit with its household copies and, for a
   * linked row, its goal counter's back-out, then sweeps the row's receipt
   * objects and frees their quota slots.
   */
  async deleteTransaction(id: string): Promise<void> {
    this.isLoading.set(true);

    try {
      // Get the transaction before deleting to know which budget to update
      const transaction = await this.firestoreService.getDocument<Transaction>(
        `${this.userTransactionsPath}/${id}`
      );
      const copies = await this.copyPathsOf(id);

      if (transaction?.goalId) {
        // A linked row's delete and its counter back-out commit together.
        // The tx's own read decides what to back out, so the figure is the
        // one actually stored; a goal already gone never blocks the delete.
        // Unlinked deletes keep the plain (offline-capable) path below —
        // a transaction requires the network, as every link write does.
        const rowRef = this.firestoreService.getDocRef(`${this.userTransactionsPath}/${id}`);
        await this.firestoreService.runTransaction(async tx => {
          const snapshot = await tx.get(rowRef);
          if (!snapshot.exists()) return;

          const row = snapshot.data() as Transaction;
          let goalWrite: { ref: DocumentReference; data: Record<string, unknown> } | null = null;
          if (row.goalId) {
            const goalRef = this.firestoreService.getDocRef(
              `${this.userGoalsPath}/${row.goalId}`
            );
            const goalSnapshot = await tx.get(goalRef);
            if (goalSnapshot.exists()) {
              const goal = goalSnapshot.data() as Goal;
              goalWrite = {
                ref: goalRef,
                data: {
                  linkedAmount: Math.max(
                    0,
                    roundMoney((goal.linkedAmount ?? 0) - (row.goalAmount ?? 0))
                  ),
                  updatedAt: this.firestoreService.getTimestamp()
                }
              };
            }
          }
          for (const path of copies) tx.delete(this.firestoreService.getDocRef(path));
          tx.delete(rowRef);
          if (goalWrite) tx.update(goalWrite.ref, goalWrite.data);
        });
      } else if (copies.length > 0) {
        // One commit, so the row never outlives a copy or the other way
        // round; no rule refuses it, so it works offline as a plain delete does.
        await this.firestoreService.commitBatch([
          ...copies.map(path => ({ op: 'delete' as const, path })),
          { op: 'delete', path: `${this.userTransactionsPath}/${id}` }
        ]);
      } else {
        await this.firestoreService.deleteDocument(
          `${this.userTransactionsPath}/${id}`
        );
      }

      // Remove the stored receipt objects to avoid orphaned files. The sweep
      // asks only for the slots that still hold an image (a tombstoned
      // removal's object is already gone) and never rejects, so the document
      // delete wins either way.
      const imageCount = receiptImageCount(transaction);
      if (transaction && imageCount > 0) {
        const userId = this.authService.userId();
        if (userId) {
          await this.storageService.deleteReceiptSlots(
            userId,
            id,
            receiptImageSlots(transaction).map(image => image.slot)
          );
        }
        // The document is gone either way, so the images no longer count
        // against the quota
        this.receiptQuota.noteImagesRemoved(imageCount);
      }

      // Update affected budget if this was an expense
      if (transaction?.type === 'expense') {
        await this.updateAffectedBudgets(transaction.categoryId);
      }

      this.noteMutation('delete', id);
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Rewrite every transaction's stored base-currency snapshot against the
   * given base currency. Run after the user changes their base currency so
   * stored aggregates and the per-row "≈" conversions match the new base
   * (the snapshots are otherwise permanently frozen against the old one).
   * Returns the number of rows that needed rewriting.
   */
  async resnapshotBaseCurrency(baseCurrency: string): Promise<number> {
    this.isLoading.set(true);

    try {
      await this.currencyService.ensureRatesLoaded();
      const transactions = await this.firestoreService.getCollection<Transaction>(
        this.userTransactionsPath
      );

      let updated = 0;
      for (const t of transactions) {
        const exchangeRate = this.currencyService.getExchangeRate(t.currency, baseCurrency);
        const amountInBaseCurrency = t.amount * exchangeRate;

        const alreadyCurrent =
          t.baseCurrency === baseCurrency &&
          t.exchangeRate === exchangeRate &&
          t.amountInBaseCurrency === amountInBaseCurrency;
        if (alreadyCurrent) continue;

        await this.firestoreService.updateDocument(
          `${this.userTransactionsPath}/${t.id}`,
          { exchangeRate, amountInBaseCurrency, baseCurrency }
        );
        updated++;
      }

      return updated;
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Delete every transaction in the account (danger zone), answering how many
   * rows it removed and how many of their copies it took out of the
   * households, so the caller can report numbers rather than an unconditional
   * "all deleted".
   *
   * Enumerates the collection, never the `transactions` signal: that signal
   * holds only whatever the last live query published — usually the current
   * month, and nothing at all if the user reached Settings without visiting
   * the dashboard first. Reading it deleted a slice of the account and called
   * it complete.
   *
   * Once the rows are gone, the account's copies are taken out of every
   * household its index lists (users/{uid}/households), ended memberships
   * included. So it can reject after every row is already deleted: when a
   * household's copies are not purged, the index is not read, or the sharing
   * code does not load. That rejection is a CopiesNotPurgedError carrying the
   * count, so a caller can say the rows are gone while a household still
   * shows them. A retry then finds no rows, deletes 0 and runs the purge
   * again; its copies count is then the only sign of what it did.
   */
  async wipeTransactions(): Promise<TransactionWipe> {
    this.isLoading.set(true);

    try {
      const userId = this.authService.userId();
      const transactions = await this.firestoreService.getCollection<Transaction>(
        this.userTransactionsPath
      );

      let deleted = 0;
      let lastId = '';
      for (const transaction of transactions) {
        await this.firestoreService.deleteDocument(
          `${this.userTransactionsPath}/${transaction.id}`
        );
        deleted++;
        lastId = transaction.id;

        // Remove any stored receipts to avoid orphaned files, asking only for
        // the slots that still hold an image. Best-effort: the slot sweep
        // never rejects.
        if (userId && receiptImageCount(transaction) > 0) {
          await this.storageService.deleteReceiptSlots(
            userId,
            transaction.id,
            receiptImageSlots(transaction).map(image => image.slot)
          );
        }
      }

      // Every link died with the wipe, so every counter must read zero —
      // else the goals would keep reporting progress from rows that no
      // longer exist.
      const goals = await this.firestoreService.getCollection<Goal>(this.userGoalsPath);
      for (const goal of goals) {
        if ((goal.linkedAmount ?? 0) !== 0) {
          await this.firestoreService.updateDocument(
            `${this.userGoalsPath}/${goal.id}`,
            { linkedAmount: 0 }
          );
        }
      }

      this.transactions.set([]);
      // Everything is gone — force a quota recount on next check
      this.receiptQuota.invalidateCount();
      // One mutation for the whole wipe. Consumers refresh their window per
      // emission, so emitting per row would trigger a refresh per row.
      if (deleted > 0) {
        this.noteMutation('delete', lastId);
      }

      let copiesPurged: number;
      try {
        copiesPurged = await this.purgeCopies();
      } catch (error) {
        throw new CopiesNotPurgedError(deleted, { cause: error });
      }
      return { deleted, copiesPurged };
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * The wipe, answering only how many rows it deleted: an erasure step needs
   * no more than whether it resolved. It rejects as the wipe does.
   */
  async deleteAllTransactions(): Promise<number> {
    return (await this.wipeTransactions()).deleted;
  }

  /**
   * Takes the account's copies out of every household its index names, once
   * its rows are gone: a copy needs its row, so none can be written again.
   * Tries every household, then rejects with the first failure; otherwise
   * answers how many copies went.
   */
  private async purgeCopies(): Promise<number> {
    const households = await this.indexedHouseholds();
    if (households.length === 0) return 0;
    const ledger = (this.sharing ??= await this.ledgerShare());
    const failures: unknown[] = [];
    let purged = 0;
    for (const hid of households) {
      try {
        purged += await ledger.purgeOwn(hid);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length > 0) throw failures[0];
    return purged;
  }

  /**
   * Get transactions by date range. The ONE path that publishes the shared
   * `transactions` signal the dashboard and reports render from — every other
   * reader in this service is non-mutating by contract, so a query run for
   * duplicate detection or AI import cannot repaint the visible window.
   */
  getByDateRange(start: Date, end: Date): Observable<Transaction[]> {
    return this.getTransactions({
      startDate: start,
      endDate: end
    }).pipe(
      tap(result => this.transactions.set(result))
    );
  }

  /**
   * Get period totals without updating the main transactions signal
   * Used for comparing with previous periods
   */
  getPeriodTotals(start: Date, end: Date): Observable<{ income: number; expense: number }> {
    const userId = this.authService.userId();
    if (!userId) return of({ income: 0, expense: 0 });

    const options: Parameters<typeof this.firestoreService.subscribeToCollection>[1] = {
      orderBy: [{ field: 'date', direction: 'desc' }],
      where: [
        { field: 'date', op: '>=', value: Timestamp.fromDate(start) },
        { field: 'date', op: '<=', value: Timestamp.fromDate(endOfDay(end)) }
      ]
    };

    return this.firestoreService.subscribeToCollection<Transaction>(
      this.userTransactionsPath,
      options
    ).pipe(
      map(transactions => {
        const baseCurrency = baseCurrencyOf(this.authService.currentUser());
        const toBase = (t: Transaction) => this.currencyService.amountInBase(t, baseCurrency);

        const income = transactions
          .filter(t => t.type === 'income')
          .reduce((sum, t) => sum + toBase(t), 0);
        const expense = transactions
          .filter(t => t.type === 'expense')
          .reduce((sum, t) => sum + toBase(t), 0);
        return { income, expense };
      })
    );
  }

  /**
   * Non-mutating period totals with a per-category expense breakdown
   * (in base currency). Used for previous-period comparisons.
   */
  getPeriodCategoryTotals(start: Date, end: Date): Observable<{ income: number; expense: number; byCategory: CategoryTotal[] }> {
    const userId = this.authService.userId();
    if (!userId) return of({ income: 0, expense: 0, byCategory: [] });

    const options: Parameters<typeof this.firestoreService.subscribeToCollection>[1] = {
      orderBy: [{ field: 'date', direction: 'desc' }],
      where: [
        { field: 'date', op: '>=', value: Timestamp.fromDate(start) },
        { field: 'date', op: '<=', value: Timestamp.fromDate(endOfDay(end)) }
      ]
    };

    return this.firestoreService.subscribeToCollection<Transaction>(
      this.userTransactionsPath,
      options
    ).pipe(
      map(transactions => {
        const baseCurrency = baseCurrencyOf(this.authService.currentUser());
        const toBase = (t: Transaction) => this.currencyService.amountInBase(t, baseCurrency);

        let income = 0;
        let expense = 0;
        const categoryTotals = new Map<string, number>();
        for (const t of transactions) {
          const amount = toBase(t);
          if (t.type === 'income') {
            income += amount;
          } else if (t.type === 'expense') {
            expense += amount;
            categoryTotals.set(t.categoryId, (categoryTotals.get(t.categoryId) ?? 0) + amount);
          }
        }

        const byCategory: CategoryTotal[] = Array.from(categoryTotals.entries())
          .map(([categoryId, total]) => ({ categoryId, total }));
        return { income, expense, byCategory };
      })
    );
  }

  /**
   * Non-mutating fetch of expense transactions within a date range,
   * optionally narrowed to a single category. Used to build a longer
   * historical baseline (e.g. the trailing few months) for anomaly detection
   * and for budget-spent recalculation, without disturbing the main
   * `transactions` signal.
   */
  getExpensesInRange(start: Date, end: Date, categoryId?: string): Observable<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return of([]);

    return this.firestoreService.subscribeToCollection<Transaction>(
      this.userTransactionsPath,
      this.expensesInRangeOptions(start, end, categoryId)
    ).pipe(
      map(transactions => transactions.filter(t => t.type === 'expense'))
    );
  }

  /**
   * One-shot variant of getExpensesInRange, for figures that get persisted.
   * The budget-spent recalculation stores what this returns; taking a live
   * listener's first emission there meant a warm cache could hand back a
   * subset (rows written on another device sync in later) and the short sum
   * would be written as the budget's spent.
   */
  async getExpensesInRangeOnce(start: Date, end: Date, categoryId?: string): Promise<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return [];

    const transactions = await this.firestoreService.getCollection<Transaction>(
      this.userTransactionsPath,
      this.expensesInRangeOptions(start, end, categoryId)
    );
    return transactions.filter(t => t.type === 'expense');
  }

  /** Shared by the live and one-shot variants so the two queries cannot drift. */
  private expensesInRangeOptions(start: Date, end: Date, categoryId?: string): QueryOptions {
    const options: QueryOptions = {
      orderBy: [{ field: 'date', direction: 'desc' }],
      where: [
        { field: 'date', op: '>=', value: Timestamp.fromDate(start) },
        { field: 'date', op: '<=', value: Timestamp.fromDate(endOfDay(end)) }
      ]
    };

    if (categoryId) {
      options.where!.push({ field: 'categoryId', op: '==', value: categoryId });
    }

    return options;
  }

  /**
   * Non-mutating fetch of every transaction (both types) in a date range.
   * Unlike getByDateRange(), this leaves the main `transactions` signal
   * untouched; used for aggregate computations that must not disturb the
   * visible list (smart search answers).
   */
  getTransactionsInRange(start: Date, end: Date): Observable<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return of([]);

    return this.firestoreService.subscribeToCollection<Transaction>(
      this.userTransactionsPath,
      this.transactionsInRangeOptions(start, end)
    );
  }

  /**
   * One-shot variant of getTransactionsInRange, for figures that get
   * persisted. A smart-search aggregate is computed here and then written to
   * the account's searchAnswers — on the live search that records it, and
   * again on every Refresh of a stored one. Taking the live listener's first
   * emission meant reading the cache: on a page that never browsed the
   * record's window it holds no rows for that range, so Refresh recomputed a
   * short or empty answer and wrote it back over a good one.
   *
   * Plain getCollection, not the server-only variant: nothing here gates an
   * irreversible action — a stored answer is a snapshot the user can refresh
   * again — so an offline replay may legitimately answer from the cache.
   */
  async getTransactionsInRangeOnce(start: Date, end: Date): Promise<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return [];

    return this.firestoreService.getCollection<Transaction>(
      this.userTransactionsPath,
      this.transactionsInRangeOptions(start, end)
    );
  }

  /**
   * Server-only sibling of getTransactionsInRangeOnce, for a figure that
   * will be stored: the cache is not an acceptable answer for a value that
   * gets written down and then acted on, rather than refreshed by hand.
   * Offline it rejects instead of quietly answering from whatever window a
   * warm cache happens to remember.
   */
  async getTransactionsInRangeFromServer(start: Date, end: Date): Promise<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return [];

    return this.firestoreService.getCollectionFromServer<Transaction>(
      this.userTransactionsPath,
      this.transactionsInRangeOptions(start, end)
    );
  }

  /**
   * The date of the account's oldest row, or null when it has none: the floor
   * of the month and year pickers in the period selector and the transaction
   * filters.
   *
   * Asked of the server, because a warm cache's oldest row is only the oldest
   * of whatever windows this session browsed, and a floor read from it would
   * hide every month before them. Offline it rejects, and the caller shows
   * the pickers with no floor rather than a wrong one.
   */
  async getEarliestTransactionDateFromServer(): Promise<Date | null> {
    const userId = this.authService.userId();
    if (!userId) return null;

    const [oldest] = await this.firestoreService.getCollectionFromServer<Transaction>(
      this.userTransactionsPath,
      { orderBy: [{ field: 'date', direction: 'asc' }], limit: 1 }
    );
    return oldest ? toDate(oldest.date) : null;
  }

  /** Shared by the live and one-shot variants so the three queries cannot drift. */
  private transactionsInRangeOptions(start: Date, end: Date): QueryOptions {
    return {
      orderBy: [{ field: 'date', direction: 'desc' }],
      where: [
        { field: 'date', op: '>=', value: Timestamp.fromDate(start) },
        { field: 'date', op: '<=', value: Timestamp.fromDate(endOfDay(end)) }
      ]
    };
  }

  /**
   * One-shot read of every transaction, for the backup and CSV exports.
   *
   * Answered by the server, not the cache: this read gates account deletion,
   * and with the persistent cache enabled a warm session's first listener
   * emission is whatever narrow windows it happened to browse. Offline it
   * rejects, so the export reports failure instead of writing a subset and
   * calling it a backup.
   */
  async exportAll(): Promise<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return [];
    return this.firestoreService.getCollectionFromServer<Transaction>(
      this.userTransactionsPath,
      { orderBy: [{ field: 'date', direction: 'desc' }] }
    );
  }

  /**
   * Get every transaction with a stored receipt image, newest first.
   * Backs the receipt image manager (quota housekeeping).
   */
  getTransactionsWithReceipts(): Observable<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return of([]);

    return this.firestoreService.subscribeToCollection<Transaction>(
      this.userTransactionsPath,
      this.receiptsOptions()
    ).pipe(
      map(transactions => this.newestFirst(transactions))
    );
  }

  /**
   * One-shot sibling of getTransactionsWithReceipts, sharing its query and
   * sort so a count taken once cannot drift from what the live manager
   * renders. For a caller that needs the current set once rather than a
   * live, self-correcting list.
   */
  async getTransactionsWithReceiptsOnce(): Promise<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return [];

    const transactions = await this.firestoreService.getCollection<Transaction>(
      this.userTransactionsPath,
      this.receiptsOptions()
    );
    return this.newestFirst(transactions);
  }

  /**
   * Shared by the live and one-shot variants so the two queries cannot drift.
   * Filters on receiptUrl, which stays a string even once a transaction can
   * hold several images — it points at the first one. An inequality against
   * a field that can hold an array would match every document, since
   * Firestore orders arrays after strings. Ordering on the inequality field
   * is implicit, so sort by date client-side instead.
   */
  private receiptsOptions(): QueryOptions {
    return { where: [{ field: 'receiptUrl', op: '>', value: '' }] };
  }

  private newestFirst(transactions: Transaction[]): Transaction[] {
    return [...transactions].sort((a, b) => b.date.toMillis() - a.date.toMillis());
  }

  /**
   * A live listener on the `count` newest rows by date, for the dashboard's
   * recent list; it leaves the `transactions` signal as it is.
   */
  getRecentTransactions(count = 10): Observable<Transaction[]> {
    const userId = this.authService.userId();
    if (!userId) return of([]);

    return this.firestoreService.subscribeToCollection<Transaction>(
      this.userTransactionsPath,
      {
        orderBy: [{ field: 'date', direction: 'desc' }],
        limit: count
      }
    );
  }

  /** Get transaction dates for a month (for calendar highlighting) */
  getTransactionDatesForMonth(year: number, month: number): Observable<Map<string, 'income' | 'expense' | 'both'>> {
    const { start: startDate, end: endDate } = monthWindow({ year, month });

    const userId = this.authService.userId();
    if (!userId) return of(new Map());

    return this.firestoreService.subscribeToCollection<Transaction>(
      this.userTransactionsPath,
      {
        where: [
          { field: 'date', op: '>=', value: Timestamp.fromDate(startDate) },
          { field: 'date', op: '<=', value: Timestamp.fromDate(endDate) }
        ]
      }
    ).pipe(
      map(transactions => {
        const dateMap = new Map<string, 'income' | 'expense' | 'both'>();

        for (const t of transactions) {
          const date = t.date.toDate();
          const dateKey = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
          const existing = dateMap.get(dateKey);

          if (!existing) {
            dateMap.set(dateKey, t.type);
          } else if (existing !== t.type) {
            dateMap.set(dateKey, 'both');
          }
        }

        return dateMap;
      })
    );
  }
}
