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
import { StaleReadsService } from './stale-reads.service';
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

/**
 * A delete whose commit landed, with the row, its household copies and its
 * goal back-out all made, while the budget recalculation after it failed
 * (`cause`). The row is gone and its delete is told (`lastMutation`), so a
 * caller neither shows it again nor deletes it again: only the recalculation
 * of its category's budgets is still owed.
 */
export class DeleteLandedError extends Error {
  override name = 'DeleteLandedError';

  constructor(readonly id: string, options?: ErrorOptions) {
    super(`Transaction ${id} was deleted, but its budgets were not recalculated`, options);
  }
}

/**
 * A save whose write landed while a step after it failed (`cause`): a
 * transaction added, edited or split whose category's budgets were not
 * recalculated, or a budget created or edited whose `spent` was not. The
 * document named by `id` is stored as the caller asked, and a transaction's
 * write is told (`lastMutation`), so a caller neither says it was not saved
 * nor writes it again: a second add would be a second row. Any other
 * rejection came before the write and left the account as it was. The
 * delete's counterpart is DeleteLandedError.
 */
export class SaveLandedError extends Error {
  override name = 'SaveLandedError';

  constructor(readonly id: string, options?: ErrorOptions) {
    super(`${id} was saved, but the figures that follow from it were not recalculated`, options);
  }
}

@Injectable({ providedIn: 'root' })
export class TransactionService {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);
  private staleReads = inject(StaleReadsService);
  private currencyService = inject(CurrencyService);
  private storageService = inject(StorageService);
  private receiptQuota = inject(ReceiptQuotaService);
  private injector = inject(Injector);
  /** The sharing code once loaded, so a later write does not wait on the import. */
  private sharing: LedgerShareService | null = null;

  /** Helper to update budgets after transaction changes */
  private async updateAffectedBudgets(categoryId: string): Promise<void> {
    const { BudgetService } = await import('./budget.service');
    const budgetService = this.injector.get(BudgetService);
    await budgetService.recalculateBudgetsForCategory(categoryId);
  }

  /**
   * The budget step of a write that has landed: each distinct category's
   * budgets recalculated, in the order given. A failure here is not a failed
   * save. The write is told (`tell`) all the same, since the row is stored,
   * and the call rejects with SaveLandedError naming `id`, as a delete does
   * with DeleteLandedError.
   */
  private async budgetsAfterWrite(id: string, categoryIds: string[], tell: () => void): Promise<void> {
    try {
      for (const categoryId of new Set(categoryIds)) {
        await this.updateAffectedBudgets(categoryId);
      }
    } catch (error) {
      tell();
      throw new SaveLandedError(id, { cause: error });
    }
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
   * Whether the account's index names any household, ended memberships
   * included: whether a wipe would walk any household for copies to purge
   * (`wipeTransactions`), which it does even when no row is left to delete.
   * It says nothing of whether a copy stands in one. False with nobody
   * signed in. Read as `indexedHouseholds` reads, from the cache offline,
   * and rejects when that read does, so a caller can tell unknown from none.
   */
  async hasIndexedHouseholds(): Promise<boolean> {
    return (await this.indexedHouseholds()).length > 0;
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

    return this.staleReads.hold('Transactions', 'transactions', () =>
      this.firestoreService.subscribeToCollectionAnswers<Transaction>(
        this.userTransactionsPath,
        this.transactionsOptions(filters)
      )
    ).pipe(
      map(transactions => {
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
   *
   * `options.onIssued` is called once the new row's write has been handed to
   * Firestore (and a shared row's copies followed), before the server
   * answers: after the rates are loaded and after every receipt is uploaded,
   * neither of which waits in a queue offline. From that call on the row is
   * in the persistent mutation queue and lands when the connection returns,
   * so a caller may say it will be saved. It is never called for an add
   * refused before that, and never for a goal-linked add, which commits in a
   * Firestore transaction that offline is never answered. Must not throw.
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
      onIssued?: () => void;
    }
  ): Promise<string> {
    this.isLoading.set(true);

    try {
      const userId = this.authService.userId();
      if (!userId) throw new Error('User not authenticated');
      const rowsPath = `users/${userId}/transactions`;

      if (!Number.isFinite(data.amount) || data.amount <= 0) {
        throw new Error(INVALID_AMOUNT_ERROR);
      }

      if (options?.merge && !options.id) {
        throw new Error('A merge write needs a caller-chosen id');
      }
      if (options?.merge && data.goalId) {
        throw new Error('A merge write cannot be combined with a goal link');
      }
      if (options?.merge && isShared(data)) {
        throw new Error('A merge write cannot carry shares');
      }

      let baseCurrency: string;
      let exchangeRate: number;
      let amountInBaseCurrency: number;
      if (options?.snapshot) {
        ({ baseCurrency, exchangeRate, amountInBaseCurrency } = options.snapshot);
      } else {
        baseCurrency = baseCurrencyOf(this.authService.currentUser());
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
        if (data.goalId) {
          throw new Error('A goal snapshot cannot be combined with a goal link');
        }
        transaction.goalId = options.goalSnapshot.goalId;
        transaction.goalAmount = options.goalSnapshot.goalAmount;
      }

      let id: string;
      const receiptFiles = data.receiptFiles ?? [];
      if (receiptFiles.length > 0 && options?.merge) {
        throw new Error('A merge write cannot be combined with receipt files');
      }

      if (receiptFiles.length > 0) {
        if (receiptFiles.length > MAX_RECEIPTS_PER_TRANSACTION) {
          throw new Error(RECEIPT_ATTACH_FAILED);
        }
        if (!(await this.receiptQuota.canAddImages(receiptFiles.length))) {
          throw new Error(RECEIPT_IMAGE_LIMIT_ERROR);
        }
        id = options?.id ?? this.firestoreService.generateId(rowsPath);
        const urls = await this.uploadReceiptBatch(userId, id, receiptFiles, 0);
        transaction.receiptUrl = urls[0];
        transaction.receiptUrls = urls;
        transaction.receiptCount = urls.length;
        if (data.goalId) {
          await this.createWithGoalLink(userId, id, transaction, data.goalId);
        } else {
          await this.writeNewRow(userId, id, transaction, false, options?.onIssued);
        }
        this.receiptQuota.noteImagesAdded(urls.length);
      } else if (options?.id) {
        id = options.id;
        if (data.goalId) {
          await this.createWithGoalLink(userId, id, transaction, data.goalId);
        } else {
          await this.writeNewRow(userId, id, transaction, options.merge ?? false, options.onIssued);
        }
      } else if (data.goalId) {
        id = this.firestoreService.generateId(rowsPath);
        await this.createWithGoalLink(userId, id, transaction, data.goalId);
      } else if (isShared(transaction)) {
        id = this.firestoreService.generateId(rowsPath);
        await this.writeNewRow(userId, id, transaction, false, options?.onIssued);
      } else {
        this.requireSignedIn();
        const write = this.firestoreService.addDocument(rowsPath, transaction);
        options?.onIssued?.();
        id = await write;
      }

      if (data.type === 'expense' && !options?.skipBudgetRecalc) {
        await this.budgetsAfterWrite(id, [data.categoryId], () => this.noteMutation('add', id, transaction.date));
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
   * Refuses a new row once nobody is signed in, asked just before its write:
   * the account can sign out while the rates, a receipt or the sharing code
   * load. The rules would refuse such a write, but only once the server is
   * reached, and offline it would be said to wait for a connection.
   */
  private requireSignedIn(): void {
    if (!this.authService.userId()) throw new Error('User not authenticated');
  }

  /**
   * A new row written at a known id, to the account the add started with: the
   * signed-in one can change while the sharing code loads. A shared row's
   * copies follow it: with the sharing code at hand, the write is issued,
   * then followed, then awaited (sharingOrNull). `onIssued` is called between
   * the follow and the wait, in the step that issued the write. With nobody
   * signed in by then nothing is written (requireSignedIn).
   */
  private async writeNewRow(
    userId: string,
    id: string,
    row: Omit<Transaction, 'id'>,
    merge = false,
    onIssued?: () => void
  ): Promise<void> {
    const ledger = isShared(row) ? await this.sharingOrNull() : null;
    this.requireSignedIn();
    const write = this.firestoreService.setDocument(`users/${userId}/transactions/${id}`, row, merge);
    ledger?.follow(id, null, row);
    onIssued?.();
    await write;
  }

  /**
   * Write a new linked row and its goal's counter in one Firestore
   * transaction (the contribute() precedent): the link cannot land without
   * the counter moving, and two devices linking rows to the same goal both
   * land because the loser retries against the winner's counter. The
   * converted figure snapshots here, at write time, against loaded rates.
   * Both paths are the account's the add started with, as writeNewRow's is,
   * and nothing is written once nobody is signed in.
   */
  private async createWithGoalLink(
    userId: string,
    id: string,
    transaction: Omit<Transaction, 'id'>,
    goalId: string
  ): Promise<void> {
    await this.currencyService.ensureRatesLoaded();
    const rowRef = this.firestoreService.getDocRef(`users/${userId}/transactions/${id}`);
    const goalRef = this.firestoreService.getDocRef(`users/${userId}/goals/${goalId}`);
    const ledger = await this.journalShared([[id, null, transaction]]);
    this.requireSignedIn();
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

      if (data.goalId) throw new Error(SPLIT_REFUSED);

      const remainder = splitRemainder(data.amount, parts, data.currency);
      if (remainder === null) throw new Error(SPLIT_REFUSED);

      const baseCurrency = baseCurrencyOf(this.authService.currentUser());
      await this.currencyService.ensureRatesLoaded();
      const exchangeRate = this.currencyService.getExchangeRate(data.currency, baseCurrency);
      const createdAt = this.firestoreService.getTimestamp();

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

      if (uploadedUrls.length > 0) {
        this.receiptQuota.noteImagesAdded(uploadedUrls.length);
      }

      if (data.type === 'expense') {
        await this.budgetsAfterWrite(
          firstId,
          [data.categoryId, ...parts.map(part => part.categoryId)],
          () => this.noteMutation('add', firstId, firstRow.date)
        );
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
      const partIds = parts.map(() => this.firestoreService.generateId(this.userTransactionsPath));
      const createdAt = this.firestoreService.getTimestamp();

      let row!: Transaction;
      let ledger: LedgerShareService | null = null;
      let changes: LedgerRowChange[] = [];

      await this.firestoreService.runTransaction(async tx => {
        const snapshot = await tx.get(rowRef);
        if (!snapshot.exists()) throw new Error('Transaction not found');
        row = snapshot.data() as Transaction;

        if (row.goalId) throw new Error(SPLIT_REFUSED);

        const remainder = splitRemainder(row.amount, parts, row.currency);
        if (remainder === null) throw new Error(SPLIT_REFUSED);

        const groupId = row.splitGroupId ?? id;

        const shrunk = {
          amount: remainder,
          amountInBaseCurrency: remainder * row.exchangeRate,
          updatedAt: this.firestoreService.getTimestamp(),
          ...(row.splitGroupId ? {} : { splitGroupId: id })
        };
        tx.update(rowRef, shrunk);
        changes = [[id, row, { ...row, ...shrunk }]];

        const baseCurrency = row.baseCurrency ?? baseCurrencyOf(this.authService.currentUser());
        partIds.forEach((partId, i) => {
          const part = parts[i];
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
        await this.budgetsAfterWrite(
          id,
          [row.categoryId, ...parts.map(part => part.categoryId)],
          () => this.noteMutation('update', id, row.date)
        );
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
    const newGoalId = 'goalId' in data ? data.goalId : oldGoalId;
    if (!oldGoalId && !newGoalId) return none;

    const oldGoalAmount = row.goalAmount ?? 0;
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

    if (oldGoalId && oldGoalId === newGoalId) {
      const goalRef = goalRefOf(oldGoalId);
      const snapshot = await tx.get(goalRef);
      if (!snapshot.exists()) {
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
      if (data.sharedWith !== undefined) {
        throw new Error('An edit cannot carry shares: share and unshare change them');
      }

      const currentTransaction = await this.firestoreService.getDocument<Transaction>(
        `${this.userTransactionsPath}/${id}`
      );

      const updateData: Partial<Transaction> = {};

      if (data.type !== undefined) updateData.type = data.type;
      if (data.categoryId !== undefined) updateData.categoryId = data.categoryId;
      if (data.description !== undefined) updateData.description = data.description;
      if (data.note !== undefined) updateData.note = data.note;
      if (data.tags !== undefined) updateData.tags = data.tags;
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

      const moneyTouched = !!currentTransaction && (
        (data.amount !== undefined && data.amount !== currentTransaction.amount) ||
        (data.currency !== undefined && data.currency !== currentTransaction.currency)
      );

      if (moneyTouched && currentTransaction) {
        const amount = data.amount ?? currentTransaction.amount;
        const currency = data.currency ?? currentTransaction.currency;
        const baseCurrency = baseCurrencyOf(this.authService.currentUser());
        await this.currencyService.ensureRatesLoaded();
        const exchangeRate = this.currencyService.getExchangeRate(currency, baseCurrency);

        updateData.amount = amount;
        updateData.currency = currency;
        updateData.exchangeRate = exchangeRate;
        updateData.amountInBaseCurrency = amount * exchangeRate;
        updateData.baseCurrency = baseCurrency;
      }

      const linkInvolved = !!data.goalId || !!currentTransaction?.goalId;
      if (linkInvolved) {
        await this.currencyService.ensureRatesLoaded();
      }

      const appendUserId = data.receiptFiles?.length ? this.authService.userId() : null;
      if (data.receiptFiles?.length && appendUserId) {
        const total = receiptImageCount(currentTransaction) + data.receiptFiles.length;
        if (total > MAX_RECEIPTS_PER_TRANSACTION) {
          throw new Error(RECEIPT_ATTACH_FAILED);
        }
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
        this.receiptQuota.noteImagesAdded(appended);
        options.onIssued?.();
      } else if (linkInvolved) {
        await this.updateWithGoalSync(id, data, updateData, moneyTouched);
        options.onIssued?.();
      } else {
        const shared = currentTransaction && isShared(currentTransaction) ? currentTransaction : null;
        const ledger = shared ? await this.sharingOrNull() : null;
        const write = this.firestoreService.updateDocument(
          `${this.userTransactionsPath}/${id}`,
          updateData
        );
        if (shared) ledger?.follow(id, shared, { ...shared, ...updateData });
        options.onIssued?.();
        await write;
      }

      if (currentTransaction) {
        const wasExpense = currentTransaction.type === 'expense';
        const isExpense = (data.type ?? currentTransaction.type) === 'expense';
        const oldCategoryId = currentTransaction.categoryId;
        const newCategoryId = data.categoryId ?? oldCategoryId;

        if (wasExpense || isExpense) {
          await this.budgetsAfterWrite(
            id,
            [oldCategoryId, newCategoryId],
            () => this.noteMutation('update', id, updateData.date ?? currentTransaction.date)
          );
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
          if (uploadedSlots.some(slot => !!slots[slot])) return 'collision';

          const liveCount = slots.filter(url => !!url).length;
          if (liveCount + urls.length > MAX_RECEIPTS_PER_TRANSACTION) return 'over_cap';

          const staged = await this.stageGoalTransition(
            tx, row, data, updateData, moneyTouched
          );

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
          changes = [[id, row, { ...row, ...updateData }]];
          ledger = await this.journalShared(changes);
          return 'committed';
        });
      } catch (error) {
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

    await this.storageService.deleteReceipt(userId, id, slot);

    const docRef = this.firestoreService.getDocRef(path);
    const removed = await this.firestoreService.runTransaction(async tx => {
      const snapshot = await tx.get(docRef);
      if (!snapshot.exists()) return false;

      const slots = this.receiptSlotsOf(snapshot.data() as Transaction);
      if (!slots[slot]) return false;

      slots[slot] = '';
      tx.update(docRef, {
        ...this.receiptFieldPayload(slots),
        updatedAt: this.firestoreService.getTimestamp()
      });
      return true;
    });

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

    const sweptSlots = receiptImageSlots(transaction).map(image => image.slot);
    await this.storageService.deleteReceiptSlots(userId, id, sweptSlots);

    const docRef = this.firestoreService.getDocRef(path);
    const removed = await this.firestoreService.runTransaction(async tx => {
      const snapshot = await tx.get(docRef);
      if (!snapshot.exists()) return 0;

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

    if (removed > 0) this.receiptQuota.noteImagesRemoved(removed);
  }

  /**
   * Deletes the row in one commit with its household copies and, for a
   * linked row, its goal counter's back-out, then sweeps the row's receipt
   * objects, frees their quota slots and recalculates an expense's budgets.
   *
   * That recalculation is the one step after the commit that can fail. The
   * delete is told (`lastMutation`) all the same, since the row is gone, and
   * then rejects with DeleteLandedError; any other rejection came before the
   * commit and left the row as it was.
   */
  async deleteTransaction(id: string): Promise<void> {
    this.isLoading.set(true);

    try {
      const transaction = await this.firestoreService.getDocument<Transaction>(
        `${this.userTransactionsPath}/${id}`
      );
      const copies = await this.copyPathsOf(id);

      if (transaction?.goalId) {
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
        await this.firestoreService.commitBatch([
          ...copies.map(path => ({ op: 'delete' as const, path })),
          { op: 'delete', path: `${this.userTransactionsPath}/${id}` }
        ]);
      } else {
        await this.firestoreService.deleteDocument(
          `${this.userTransactionsPath}/${id}`
        );
      }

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
        this.receiptQuota.noteImagesRemoved(imageCount);
      }

      if (transaction?.type === 'expense') {
        try {
          await this.updateAffectedBudgets(transaction.categoryId);
        } catch (error) {
          this.noteMutation('delete', id);
          throw new DeleteLandedError(id, { cause: error });
        }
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

        if (userId && receiptImageCount(transaction) > 0) {
          await this.storageService.deleteReceiptSlots(
            userId,
            transaction.id,
            receiptImageSlots(transaction).map(image => image.slot)
          );
        }
      }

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
      this.receiptQuota.invalidateCount();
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

    return this.staleReads.hold('Transactions', 'period totals by category', () =>
      this.firestoreService.subscribeToCollectionAnswers<Transaction>(this.userTransactionsPath, options)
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

    return this.staleReads.hold('Transactions', 'expenses in a range', () =>
      this.firestoreService.subscribeToCollectionAnswers<Transaction>(
        this.userTransactionsPath,
        this.expensesInRangeOptions(start, end, categoryId)
      )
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

    return this.staleReads.hold('Transactions', 'transactions in a range', () =>
      this.firestoreService.subscribeToCollectionAnswers<Transaction>(
        this.userTransactionsPath,
        this.transactionsInRangeOptions(start, end)
      )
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

    return this.staleReads.hold('Transactions', 'recent transactions', () =>
      this.firestoreService.subscribeToCollectionAnswers<Transaction>(
        this.userTransactionsPath,
        {
          orderBy: [{ field: 'date', direction: 'desc' }],
          limit: count
        }
      )
    );
  }

  /** Get transaction dates for a month (for calendar highlighting) */
  getTransactionDatesForMonth(year: number, month: number): Observable<Map<string, 'income' | 'expense' | 'both'>> {
    const { start: startDate, end: endDate } = monthWindow({ year, month });

    const userId = this.authService.userId();
    if (!userId) return of(new Map());

    return this.staleReads.hold('Transactions', 'transaction dates', () =>
      this.firestoreService.subscribeToCollectionAnswers<Transaction>(
        this.userTransactionsPath,
        {
          where: [
            { field: 'date', op: '>=', value: Timestamp.fromDate(startDate) },
            { field: 'date', op: '<=', value: Timestamp.fromDate(endDate) }
          ]
        }
      )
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
