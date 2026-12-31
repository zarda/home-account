/**
 * Finishes the deletes this device kept (pending-delete-store.ts) and never
 * saw settle: a page closed, or an app swiped away, inside its Undo window
 * or while its delete ran, a delete that met nobody signed in, and one still
 * queued offline when its account signed out. It also settles what a landed
 * delete still owes, its budget recalculation. armPendingDeleteResume
 * (app.config.ts) starts it at each signed-in start of an account and at
 * each reconnect, and names this module only in a dynamic import, so it
 * stays out of the initial bundle.
 *
 * Each kept delete is left to the page that confirmed it while that page
 * still has it: a row this page holds unsettled (PendingDeleteService.holds),
 * and a row whose Web Lock is taken, which the confirming page holds, in
 * this tab or another, until its delete settles. The lock is asked for only
 * if it is free, and held while the delete is finished. Where the browser
 * has no Web Locks, this page's own hold is all there is to go on.
 *
 * Under the lock the row is read: still stored, it is deleted in full
 * (TransactionService.deleteTransaction, with its household copies, its goal
 * back-out, its receipts and its budget); already gone, as a commit queued
 * before its page went leaves it, what that commit's chain did not live to
 * do is done: the kept receipt slots are swept, the cached receipt count is
 * dropped, and an expense's category budgets are recalculated. Then the
 * record goes. The receipt sweep is best-effort, as deleteTransaction's own
 * is (StorageService.deleteReceiptSlots never rejects): an object storage
 * refuses to delete is left behind, as ADR 0007's Known gaps record, and
 * does not keep the record.
 *
 * A record marked landed is never a delete to make: its commit went through
 * and its budget recalculation is still owed. Its row is not read, and one of
 * its id that stands again, as a restored backup leaves it, is kept: the
 * cached receipt count is dropped, an expense's budgets are recalculated and
 * the record goes. No receipt slot is swept: they were swept before the
 * record was marked, and a row restored under the same id can hold a new
 * image at a kept slot number. A delete made here whose own recalculation
 * fails (DeleteLandedError) marks its record so, and so does a row found
 * gone, once its slots are swept and before its budgets are recalculated.
 *
 * It is finished silently, since the reader confirmed the delete: nothing is
 * shown or announced. Only the account signed in is finished, and only on
 * this device. A step that fails, the row's read, its delete or a budget's
 * recalculation, leaves its record for the next start and is logged, never
 * handed to the ErrorHandler; each step is safe to run again.
 */

import { Injectable, inject } from '@angular/core';
import { Transaction } from '../../models';
import { AuthService } from './auth.service';
import { BudgetService } from './budget.service';
import { FirestoreService } from './firestore.service';
import { PendingDeleteService } from './pending-delete.service';
import {
  KeptDelete,
  LOCK_MANAGER,
  forgetKeptDelete,
  markKeptDeleteLanded,
  pendingDeleteLockName,
  readKeptDeletes
} from './pending-delete-store';
import { ReceiptQuotaService } from './receipt-quota.service';
import { StorageService } from './storage.service';
import { DeleteLandedError, TransactionService } from './transaction.service';

const LOG = '[PendingDeleteResume]';

/** Finishes the deletes this device kept for the account signed in. */
@Injectable({ providedIn: 'root' })
export class PendingDeleteResume {
  private auth = inject(AuthService);
  private firestore = inject(FirestoreService);
  private transactions = inject(TransactionService);
  private storage = inject(StorageService);
  private quota = inject(ReceiptQuotaService);
  private budgets = inject(BudgetService);
  private pendingDeletes = inject(PendingDeleteService);
  private locks = inject(LOCK_MANAGER);

  /** The finish started last for each account: the next one for that account waits for it. */
  private readonly last = new Map<string, Promise<void>>();

  /**
   * Finishes, one at a time, every delete this device kept for `uid` while
   * that account is the one signed in, and resolves once each is finished or
   * left for the next start. It never rejects. A finish started while
   * another for the same account runs waits for it and then reads the
   * records afresh, so a sign-in and a reconnect in one tick finish each
   * delete once. Each account waits only on its own: a finish held on a
   * write still queued when its account signed out, which the SDK answers
   * only once that account is signed in again, never holds back the next
   * account's.
   */
  finishKeptDeletes(uid: string): Promise<void> {
    const run = (this.last.get(uid) ?? Promise.resolve())
      .then(() => this.finishAll(uid))
      .catch(error => console.warn(`${LOG} The kept deletes were left for the next start`, error));
    this.last.set(uid, run);
    return run;
  }

  private async finishAll(uid: string): Promise<void> {
    for (const { id } of readKeptDeletes(uid)) {
      if (this.auth.userId() !== uid) return;
      if (this.pendingDeletes.holds(id)) continue;
      try {
        await this.whenFree(pendingDeleteLockName(uid, id), () => this.finishOne(uid, id));
      } catch (error) {
        console.warn(`${LOG} A kept delete was left for the next start`, error);
      }
    }
  }

  /** Runs `finish` holding the lock `name` when it is free, and nothing when it is not; with no Web Locks, it runs it. */
  private whenFree(name: string, finish: () => Promise<void>): Promise<unknown> {
    if (!this.locks) return finish();
    return this.locks.request(name, { ifAvailable: true }, lock => (lock ? finish() : undefined));
  }

  /**
   * Finishes one kept delete, read again from the device first: another tab
   * may have finished it, or this page confirmed it again, since the records
   * were read. A row this page confirms again while its row is read is left
   * to the page, whose Undo is up; one it confirms again while the delete
   * runs keeps the page's record, for the page to settle. The page is told
   * of the delete as it starts (PendingDeleteService.finishingKept), so an
   * Undo pressed over a row this delete took says it came too late, not
   * that the row was restored. It is told the same of a row found already
   * gone, whose delete was made before this one began (#716): made, or, when
   * the clearing up fails, made with its budget owed. A record that came
   * marked tells the page nothing, since its row is not read and one may
   * stand again under its id. The record goes
   * only while its account is still the one signed in, so steps a sign-out
   * cut short run again at its next start.
   *
   * Once the delete has landed, or its row reads as gone, which a delete still
   * queued on this device does too, a record left behind is marked so, whoever
   * is signed in by then, and the next start recalculates, and deletes and
   * sweeps nothing. A delete made here that leaves its budget owed marks its
   * record before the failure is passed on; a row that reads as gone marks it
   * once the kept slots are swept, before the budget step, which can fail; and
   * a record that came marked is finished as it stands. A page's own newer
   * record is left as it is.
   */
  private async finishOne(uid: string, id: string): Promise<void> {
    const kept = readKeptDeletes(uid).find(record => record.id === id);
    if (!kept || this.pendingDeletes.holds(id)) return;
    const row = kept.landed
      ? null
      : await this.firestore.getDocument<Transaction>(`users/${uid}/transactions/${id}`);
    if (this.auth.userId() !== uid || this.pendingDeletes.holds(id)) return;
    if (row) {
      const deleting = this.transactions.deleteTransaction(id);
      this.pendingDeletes.finishingKept(id, deleting);
      try {
        await deleting;
      } catch (error) {
        if (error instanceof DeleteLandedError && !this.pendingDeletes.holds(id)) markKeptDeleteLanded(uid, id);
        throw error;
      }
    } else {
      const clearing = this.clearUp(uid, kept);
      if (!kept.landed) {
        this.pendingDeletes.finishingKept(id, clearing.catch(cause => {
          throw new DeleteLandedError(id, { cause });
        }));
      }
      await clearing;
    }
    if (this.auth.userId() === uid && !this.pendingDeletes.holds(id)) forgetKeptDelete(uid, id);
  }

  /** What a delete whose row is gone still owes: its slots swept and its record marked, unless it came marked, and its count and budgets. */
  private async clearUp(uid: string, kept: KeptDelete): Promise<void> {
    if (!kept.landed) await this.storage.deleteReceiptSlots(uid, kept.id, [...kept.slots]);
    if (!kept.landed && !this.pendingDeletes.holds(kept.id)) markKeptDeleteLanded(uid, kept.id);
    this.quota.invalidateCount();
    if (kept.type === 'expense') await this.budgets.recalculateBudgetsForCategory(kept.categoryId);
  }
}
