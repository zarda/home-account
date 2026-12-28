import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { deleteField } from '@angular/fire/firestore';
import { EMPTY, Observable, catchError, map, of } from 'rxjs';
import { FirestoreService, QueryOptions } from './firestore.service';
import { AuthService } from './auth.service';
import { StaleReadsService } from './stale-reads.service';
import { listenerStopped, readFailed } from '../utils/firebase-error.utils';
import { roundMoney } from '../utils/transaction-aggregation.utils';
import { CreateGoalDTO, Goal, Transaction } from '../../models';

/** A contribution that would drive the stored amount below zero. */
export const GOAL_CONTRIBUTION_BELOW_ZERO = 'GOAL_CONTRIBUTION_BELOW_ZERO';

/**
 * Savings goals and projects at users/{uid}/goals, mirroring the budget
 * pattern: a signal published by the collection subscription, CRUD through
 * FirestoreService, and restore-friendly creation at caller-chosen ids.
 *
 * Contributions are manual entries on a single counter and commit through a
 * Firestore transaction (the ADR 0007 precedent) — two devices contributing
 * at once must both land, and a withdrawal must see the amount it is
 * shrinking. See ADR 0021.
 */
@Injectable({ providedIn: 'root' })
export class GoalService {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);
  private staleReads = inject(StaleReadsService);

  goals = signal<Goal[]>([]);
  isLoading = signal<boolean>(false);

  constructor() {
    effect(() => {
      if (this.authService.userId() === null) {
        this.goals.set([]);
      }
    });
  }

  activeGoals = computed(() => this.goals().filter(goal => goal.isActive));

  private get userGoalsPath(): string {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');
    return `users/${userId}/goals`;
  }

  /**
   * The ledger's path, addressed directly rather than through
   * TransactionService: that service already reaches into goals for the
   * linked counter, and injecting each into the other would close a cycle
   * for the sake of a template literal.
   */
  private get userTransactionsPath(): string {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');
    return `users/${userId}/transactions`;
  }

  /**
   * Whether the stop that last ended the goals read was a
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
   * Live list; publishes the signal. Callers own the subscription (ADR 0009).
   * A listener that stops before it answered, or on a refusal or an abort,
   * ends the stream as a completion (listenerStopped), with the signal as it
   * last stood and isLoading lowered; the next call opens a new listener.
   * One that fails after it answered is held open and marked stale
   * (StaleReadsService).
   */
  getGoals(): Observable<Goal[]> {
    const userId = this.authService.userId();
    if (!userId) return of([]);

    this.isLoading.set(true);
    return this.staleReads
      .holdAnyAnswer('Goals', 'goals', () =>
        this.firestoreService.subscribeToCollection<Goal>(this.userGoalsPath, this.goalQueryOptions()))
      .pipe(
        catchError(error => {
          listenerStopped('Goals', 'goals')(error);
          this.isLoading.set(false);
          this.stopFailed = readFailed(error);
          return EMPTY;
        }),
        map(goals => {
          this.goals.set(goals);
          this.isLoading.set(false);
          return goals;
        })
      );
  }

  private goalQueryOptions(): QueryOptions {
    return { orderBy: [{ field: 'name', direction: 'asc' }] };
  }

  /**
   * Every goal, enumerated once for a name rendered off the live signal
   * (a search chip that opens before anything subscribed). The value is
   * corrected the moment the signal warms, so a cached name showing offline
   * beats an empty chip — unlike `exportAll`'s backup, nothing here is a
   * figure that must match the server.
   */
  async listAll(): Promise<Goal[]> {
    const userId = this.authService.userId();
    if (!userId) return [];
    return this.firestoreService.getCollection<Goal>(
      this.userGoalsPath, this.goalQueryOptions());
  }

  /** One-shot read for the backup export. Server-only. */
  async exportAll(): Promise<Goal[]> {
    const userId = this.authService.userId();
    if (!userId) return [];
    return this.firestoreService.getCollectionFromServer<Goal>(
      this.userGoalsPath, this.goalQueryOptions());
  }

  /**
   * Create a new goal.
   *
   * `options.id` writes at a caller-chosen id so restoring a backup twice
   * overwrites rather than duplicating; `options.contributedAmount` carries
   * a restored balance verbatim — unlike a budget's `spent`, contributions
   * have no transaction source to recompute from. `options.isActive` is the
   * same channel for a stored flag. Nothing in the shipped app can deactivate
   * a goal yet, so it cannot fire today; it is here so wiring up archiving
   * later does not have to discover that restore silently reactivates
   * everything.
   */
  async createGoal(
    data: CreateGoalDTO,
    options?: { id?: string; contributedAmount?: number; isActive?: boolean }
  ): Promise<string> {
    this.isLoading.set(true);

    try {
      const userId = this.authService.userId();
      if (!userId) throw new Error('User not authenticated');

      const goal: Omit<Goal, 'id' | 'targetDate' | 'items' | 'note'> &
        Partial<Pick<Goal, 'targetDate' | 'items' | 'note'>> = {
        userId,
        kind: data.kind,
        name: data.name,
        targetAmount: data.targetAmount,
        contributedAmount: options?.contributedAmount ?? 0,
        linkedAmount: 0,
        currency: data.currency,
        isActive: options?.isActive ?? true,
        createdAt: this.firestoreService.getTimestamp(),
        updatedAt: this.firestoreService.getTimestamp()
      };

      if (data.targetDate) {
        goal.targetDate = this.firestoreService.dateToTimestamp(data.targetDate);
      }
      if (data.items?.length) {
        goal.items = data.items;
      }
      if (data.note) {
        goal.note = data.note;
      }

      if (options?.id) {
        await this.firestoreService.setDocument(`${this.userGoalsPath}/${options.id}`, goal);
        return options.id;
      }
      return await this.firestoreService.addDocument(this.userGoalsPath, goal);
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Update a goal's editable fields.
   *
   * The currency is editable only while the goal holds no money. It is the
   * unit both counters are denominated in, and neither can be re-derived:
   * `linkedAmount` is a sum of figures already converted and stored on the
   * rows, and `contributedAmount` has no per-row provenance at all. Changing
   * it would relabel those magnitudes rather than convert them — 300,000 yen
   * of progress reading as $300,000 — and the next linked-row write would
   * then mix the units and floor the counter at zero. So a change is dropped
   * rather than rejected: the form disables the control, this is the
   * backstop, and the rest of the edit has no reason to fail with it.
   */
  async updateGoal(id: string, data: Partial<CreateGoalDTO>): Promise<void> {
    this.isLoading.set(true);

    try {
      const goalPath = `${this.userGoalsPath}/${id}`;
      const updateData: Record<string, unknown> = {};

      if (data.currency !== undefined) {
        const current = await this.firestoreService.getDocument<Goal>(goalPath);
        const funded =
          (current?.contributedAmount ?? 0) !== 0 || (current?.linkedAmount ?? 0) !== 0;
        if (!funded || data.currency === current?.currency) {
          updateData['currency'] = data.currency;
        }
      }

      if (data.kind !== undefined) updateData['kind'] = data.kind;
      if (data.name !== undefined) updateData['name'] = data.name;
      if (data.targetAmount !== undefined) updateData['targetAmount'] = data.targetAmount;
      if (data.items !== undefined) updateData['items'] = data.items;
      if (data.note !== undefined) updateData['note'] = data.note;

      if (data.targetDate !== undefined) {
        updateData['targetDate'] = data.targetDate
          ? this.firestoreService.dateToTimestamp(data.targetDate)
          : deleteField();
      }

      updateData['updatedAt'] = this.firestoreService.getTimestamp();
      await this.firestoreService.updateDocument(goalPath, updateData);
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Delete a goal, first clearing its link off every transaction that
   * carries it — a dangling goalId would otherwise ride through edits and
   * backups forever. The sweep needs no counter math (the counter dies
   * with the document), and it runs before the delete so a failure leaves
   * the goal in place rather than orphaning the links.
   */
  async deleteGoal(id: string): Promise<void> {
    const linked = await this.firestoreService.getCollection<Transaction>(
      this.userTransactionsPath,
      { where: [{ field: 'goalId', op: '==', value: id }] }
    );
    for (const row of linked) {
      await this.firestoreService.updateDocument(
        `${this.userTransactionsPath}/${row.id}`,
        {
          goalId: deleteField(),
          goalAmount: deleteField(),
          updatedAt: this.firestoreService.getTimestamp()
        }
      );
    }
    await this.firestoreService.deleteDocument(`${this.userGoalsPath}/${id}`);
  }

  async deactivateGoal(id: string): Promise<void> {
    await this.firestoreService.updateDocument(`${this.userGoalsPath}/${id}`, {
      isActive: false,
      updatedAt: this.firestoreService.getTimestamp()
    });
  }

  async activateGoal(id: string): Promise<void> {
    await this.firestoreService.updateDocument(`${this.userGoalsPath}/${id}`, {
      isActive: true,
      updatedAt: this.firestoreService.getTimestamp()
    });
  }

  /**
   * Add to (or, with a negative amount, take from) the contributed counter.
   * Transactional: the write lands on the amount it actually read, and a
   * withdrawal past zero aborts with GOAL_CONTRIBUTION_BELOW_ZERO.
   */
  async contribute(id: string, amount: number): Promise<void> {
    const ref = this.firestoreService.getDocRef(`${this.userGoalsPath}/${id}`);

    await this.firestoreService.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists()) throw new Error('Goal not found');

      const current = (snapshot.data() as Goal).contributedAmount ?? 0;
      const next = roundMoney(current + amount);
      if (next < 0) throw new Error(GOAL_CONTRIBUTION_BELOW_ZERO);

      tx.update(ref, {
        contributedAmount: next,
        updatedAt: this.firestoreService.getTimestamp()
      });
    });
  }

  /**
   * Rewrite `linkedAmount` as the sum the ledger actually carries — every
   * transaction linked to this goal, by its stored converted figure. The
   * restore path's only counter write: restored rows carry their links
   * verbatim without touching counters (the goal may not even exist yet
   * mid-restore), and this pass then makes the counter agree with the
   * ledger, so restoring twice or over a live account cannot double-count.
   * A goal id the account has no document for is skipped silently — a
   * cross-account backup may link rows to goals it does not contain.
   */
  async recomputeLinkedAmount(goalId: string): Promise<void> {
    const goalPath = `${this.userGoalsPath}/${goalId}`;
    if (!(await this.firestoreService.getDocument<Goal>(goalPath))) return;

    const linked = await this.firestoreService.getCollection<Transaction>(
      this.userTransactionsPath,
      { where: [{ field: 'goalId', op: '==', value: goalId }] }
    );
    const sum = linked.reduce((total, row) => total + (row.goalAmount ?? 0), 0);

    await this.firestoreService.updateDocument(goalPath, {
      linkedAmount: Math.max(0, roundMoney(sum)),
      updatedAt: this.firestoreService.getTimestamp()
    });
  }

  /** Check or uncheck one item on a project's list, by position. */
  async toggleItem(id: string, index: number, done: boolean): Promise<void> {
    const ref = this.firestoreService.getDocRef(`${this.userGoalsPath}/${id}`);

    await this.firestoreService.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists()) throw new Error('Goal not found');

      const items = [...((snapshot.data() as Goal).items ?? [])];
      if (index < 0 || index >= items.length) throw new Error('Item out of range');

      items[index] = { ...items[index], done };
      tx.update(ref, {
        items,
        updatedAt: this.firestoreService.getTimestamp()
      });
    });
  }

  /**
   * Remove every goal, for account deletion. Enumerates the collection
   * rather than the signal — the signal only holds what a subscription
   * happened to deliver.
   */
  async deleteAll(): Promise<number> {
    const userId = this.authService.userId();
    if (!userId) return 0;
    const rows = await this.firestoreService.getCollection<Goal>(this.userGoalsPath);
    for (const row of rows) {
      await this.firestoreService.deleteDocument(`${this.userGoalsPath}/${row.id}`);
    }
    this.goals.set([]);
    return rows.length;
  }
}
