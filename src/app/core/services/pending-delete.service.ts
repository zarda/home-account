import { DestroyRef, Injectable, NgZone, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { DEFAULT_UNDO_WINDOW_SECONDS, Transaction, undoWindowLabel } from '../../models';
import { AnnouncerService } from './announcer.service';
import { AuthService } from './auth.service';
import { ClientGoneService } from './client-gone.service';
import { ActionNotice, NOTIFICATION_DURATION_MS, NotificationService } from './notification.service';
import {
  LOCK_MANAGER,
  forgetKeptDelete,
  keepDelete,
  markKeptDeleteLanded,
  pendingDeleteLockName,
  readKeptDeletes
} from './pending-delete-store';
import { DeleteLandedError, TransactionService } from './transaction.service';
import { TranslationService } from './translation.service';
import { quotedTransactionName } from '../utils/transaction-display.utils';
import { UndoWindowService } from './undo-window.service';

/**
 * How long a deleted transaction's Undo is offered to an account that chose
 * no other length (effectiveUndoWindowMs), not counting the time the notice
 * is held.
 */
export const UNDO_WINDOW_MS = DEFAULT_UNDO_WINDOW_SECONDS * 1000;

/** The longest a sign-out waits for the deletes it makes real (flushBeforeSignOut). */
export const SIGN_OUT_WAIT_MS = 5_000;

/**
 * How a deferred delete ended: taken back by Undo, carried out, failed, or
 * not sent because the account it was asked for is no longer the one signed
 * in (nobody, or someone else). Nobody is told of that last one, and the
 * device keeps it for that account's next signed-in start
 * (pending-delete-store.ts). A delete whose commit landed is carried out,
 * whether or not the budget recalculation after it was. 'too-late' is a
 * delete carried out too, by the kept deletes' finish, with its Undo pressed
 * after: the row is as gone as one deleted, and the caller is told apart
 * since the row left the server before this outcome, not with it.
 * 'deleted-before' is the same delete with no Undo pressed, its window
 * ended or flushed: this page sent no delete of its own, so no mutation of
 * its own follows the outcome, and nothing is said. Either of the two ends
 * 'signed-out' instead, its record kept, when the kept deletes' finish made
 * the delete with the account that asked no longer signed in. 'kept' is a
 * delete a client that has shut down refused: the device keeps it for the
 * start after the reload (pending-delete-store.ts), so the row is to stay out
 * of sight and the reader is told when the delete finishes.
 */
export type PendingDeleteOutcome =
  | 'undone'
  | 'deleted'
  | 'deleted-before'
  | 'too-late'
  | 'failed'
  | 'kept'
  | 'signed-out';

/** What a kept delete's finish made of its row: deleted, deleted with its budget recalculation owed, or not deleted. */
type KeptFinish = 'made' | 'owed' | 'failed';

/** The one delete waiting for its window to end. */
interface Pending {
  readonly id: string;
  /** The account signed in when the delete was asked for. */
  readonly owner: string | null;
  /** The row as the notices name it, in the reader's own quotation marks. */
  readonly name: string;
  readonly notice: ActionNotice;
  /**
   * Ends the delete with its outcome. `budgetOwed`, for one carried out but
   * for its budget recalculation, keeps its record marked landed, where it
   * would have been forgotten.
   */
  readonly settle: (outcome: PendingDeleteOutcome, budgetOwed?: boolean) => void;
  timer: ReturnType<typeof setTimeout> | null;
  /** When the running timer ends (epoch ms). */
  deadline: number;
  /**
   * What is left of the window while the timer stands still; null for a
   * window the account turned off, which no timer ends.
   */
  remainingMs: number | null;
  /** Whether the pointer over the notice, or focus inside it, holds the window. */
  noticeHeld: boolean;
}

/**
 * A transaction delete that waits out an Undo window before it is real.
 *
 * Undo is a deferred delete, not a restore: `TransactionService.deleteTransaction`
 * sweeps receipt objects, backs a goal link out and removes household copies,
 * none of which writing the row again could put back. So nothing is touched
 * until the window ends, and Undo only tells the caller to show the row
 * again. The caller hides the row meanwhile, and brings it back if its
 * delete fails; the error notice that names it is opened here, wherever the
 * reader is by then, once no Undo notice is up (reportFailures).
 *
 * One delete waits at a time; deferring a second makes the first real. A
 * flush takes the waiting delete synchronously, takes its notice down and
 * only then deletes, so two triggers arriving together delete once (twice
 * would count the receipts out twice), and an Undo pressed after a flush
 * began finds nothing to take back. Every handler a notice is given acts
 * only while its own delete is the one waiting: a notice that leaves late,
 * after the next one has opened, cannot flush the next delete.
 *
 * The window is this service's own timer, not the notice's duration: it
 * stands still while the notice is hovered or focused, and while any dialog
 * is open (MatDialog), since neither Tab nor Ctrl/Cmd+Z reaches Undo from
 * one, though a pointer does where the notice is lifted over the dialog
 * (NotificationService.standClearOfActions), and runs out what
 * was left once neither holds it. The notice has no duration of its own: it
 * stays up under a dialog, and is neither shown nor announced again once
 * the dialog has gone. Its length is the one the account chose
 * (effectiveUndoWindowMs), or one just picked in Settings whose save has
 * not answered yet (UndoWindowService), read as each delete is asked for; a window the
 * account turned off runs no timer, and its delete waits for a flush,
 * another delete, or its notice leaving. A notice that leaves the screen
 * for any other reason than its Undo (another notice took its place) makes
 * the delete real, since its Undo can no longer be reached.
 *
 * The caller flushes on leaving the page and when the page is hidden; the
 * three sign-out doors flush too, and wait (flushBeforeSignOut). A flush
 * finds the account the delete was asked for still signed in or deletes
 * nothing, quietly.
 *
 * From confirm until it settles, the device keeps the delete under its
 * account (pending-delete-store.ts) and this page holds the row's Web Lock
 * (pendingDeleteLockName). Taken back, made in full or failed, the record
 * goes; a delete that met nobody signed in, or still runs when the page goes,
 * keeps it for that account's next signed-in start on this device. A delete
 * whose commit landed and whose budget recalculation then failed
 * (DeleteLandedError) keeps it too, marked landed, for the next start or
 * reconnect to recalculate; its row stays gone and the reader is told
 * nothing. A delete refused because the Firestore client has shut down keeps
 * it as well (#675): the reader is told, in place of a failure, that the
 * delete finishes once the page is reloaded, or the app opened again.
 */
@Injectable({ providedIn: 'root' })
export class PendingDeleteService {
  private transactions = inject(TransactionService);
  private notifications = inject(NotificationService);
  private client = inject(ClientGoneService);
  private auth = inject(AuthService);
  private undoWindow = inject(UndoWindowService);
  private announcer = inject(AnnouncerService);
  private translation = inject(TranslationService);
  private zone = inject(NgZone);
  private locks = inject(LOCK_MANAGER);
  private dialog = inject(MatDialog);

  private pending: Pending | null = null;
  /** The outcome of every delete deferred and not yet settled, by row id. */
  private readonly unsettled = new Map<string, Promise<PendingDeleteOutcome>>();
  /** Deletes running now; a flush resolves once they have all settled. */
  private readonly running = new Set<Promise<void>>();
  /** Deletes that failed, or were kept, and are not yet told (reportFailures), oldest first. */
  private readonly failed: (Pick<Pending, 'owner' | 'name'> & { sentence: string; kept?: boolean })[] = [];
  /** What the kept deletes' finish made of each row it is deleting, or deleted under a delete this page waits on (finishingKept). */
  private readonly keptFinishes = new Map<string, Promise<KeptFinish>>();
  /** What lets go of each row lock this page holds or has asked for (holdLock). */
  private readonly heldLocks = new Set<() => void>();

  /**
   * A dialog opening stands the waiting delete's window still, and the last
   * dialog closing runs it again: every MatDialog in the app reports both
   * through the root one, opened as it starts to appear and closed once it
   * has left the page. A delete asked for under a dialog starts held (run).
   *
   * Every row lock goes with the app that asked for it, whether or not its
   * delete has settled; the record stays for the next start. The browser
   * lets a closed page's locks go itself. The dialogs are listened to no
   * longer either, so a dialog closing after the app has gone starts no
   * window.
   */
  constructor() {
    const dialogs = this.dialog.afterOpened.subscribe(() => {
      if (this.pending) this.pause(this.pending);
    });
    dialogs.add(this.dialog.afterAllClosed.subscribe(() => {
      if (this.pending) this.run(this.pending);
    }));
    inject(DestroyRef).onDestroy(() => {
      dialogs.unsubscribe();
      for (const release of [...this.heldLocks]) release();
    });
  }

  /**
   * Hides nothing itself: opens the Undo notice for the row and starts its
   * window, after making any delete already waiting real. Resolves with how
   * the delete ended. A row already on its way gets no second notice; its
   * outcome is handed back again.
   *
   * Before it returns it has asked for the row's lock and kept the delete on
   * the device, with the row's receipt slots, type and category.
   *
   * The window is the length the account has chosen now; a change made while
   * this delete waits leaves its window as it was. What a screen reader hears
   * names that length, or that the Undo stays while the page is open and on
   * screen: leaving it, or hiding it behind another tab or app or a locked
   * screen, makes the delete real (the caller's flush).
   */
  defer(transaction: Transaction): Promise<PendingDeleteOutcome> {
    const known = this.unsettled.get(transaction.id);
    if (known) return known;

    void this.flush();

    const owner = this.auth.userId();
    const release = this.holdLock(owner, transaction.id);
    if (owner) keepDelete(owner, transaction);

    const windowMs = this.undoWindow.windowMs();
    const t = (key: string, params?: Record<string, string | number>) => this.translation.t(key, params);
    const name = quotedTransactionName(transaction.description, t);
    const undo = this.translation.t('common.undo');
    const notice = this.notifications.withAction(
      this.translation.t('transactions.deleted', { description: name }),
      undo,
      {
        announcement: windowMs
          ? this.translation.t('transactions.deletedWithUndoFor', {
            description: name,
            action: undo,
            length: undoWindowLabel(windowMs / 1000, t),
          })
          : this.translation.t('transactions.deletedWithUndoUntilLeft', { description: name, action: undo }),
      }
    );
    let settle!: (outcome: PendingDeleteOutcome) => void;
    const outcome = new Promise<PendingDeleteOutcome>(resolve => (settle = resolve));
    const record: Pending = {
      id: transaction.id,
      owner,
      name,
      notice,
      settle: (result, budgetOwed = false) => {
        this.unsettled.delete(transaction.id);
        this.keptFinishes.delete(transaction.id);
        if (owner && budgetOwed) markKeptDeleteLanded(owner, transaction.id);
        else if (owner && result !== 'signed-out' && result !== 'kept') forgetKeptDelete(owner, transaction.id);
        release();
        settle(result);
      },
      timer: null,
      deadline: 0,
      remainingMs: windowMs || null,
      noticeHeld: false,
    };
    this.pending = record;
    this.unsettled.set(transaction.id, outcome);

    notice.onAction(() => {
      if (this.pending === record) this.takeBack(record);
    });
    notice.afterDismissed(byAction => {
      if (!byAction && this.pending === record) this.finish(record);
    });
    notice.onHold(held => {
      if (this.pending !== record) return;
      record.noticeHeld = held;
      if (held) this.pause(record);
      else this.run(record);
    });
    this.run(record);
    return outcome;
  }

  /**
   * Takes back the delete of the row with this id while it still waits:
   * true when it did. False once a flush has begun, since by then the delete
   * is on its way, and for any other row.
   */
  undo(id: string): boolean {
    const record = this.pending;
    if (!record || record.id !== id) return false;
    this.takeBack(record);
    return true;
  }

  /**
   * Takes back the delete still waiting, whichever row it is: true when there
   * was one (Ctrl/Cmd+Z, KeyboardShortcutService). Only the newest can be
   * waiting, since deferring a second makes the first real: with two asked
   * for in turn, this takes back the second, and the first is already on its
   * way. False with none waiting, and once a flush has begun.
   */
  undoWaiting(): boolean {
    const record = this.pending;
    return record ? this.undo(record.id) : false;
  }

  /**
   * Whether a delete this page deferred for the row has yet to settle, its
   * window still running or its delete on its way. A kept delete's finish at
   * a reconnect (pending-delete-resume.ts) leaves such a row to this page.
   */
  holds(id: string): boolean {
    return this.unsettled.has(id);
  }

  /**
   * Told by the kept deletes' finish (pending-delete-resume.ts) that it is
   * deleting this row now, with the promise of that delete. The finish left
   * the row alone while this page held it; a row the reader confirms again
   * after the finish began its delete is deleted under this page's Undo all
   * the same, and that Undo must not say it restored a row that is gone
   * (takeBack, #621).
   *
   * What the delete came to is kept while it runs, and after it only for a
   * delete this page still waits on: a delete that failed left the row
   * standing, and one made with no Undo of this page over it is nobody's to
   * take back, so either is forgotten as it ends. The rest goes as the page's
   * own delete settles.
   */
  finishingKept(id: string, made: Promise<unknown>): void {
    const came: Promise<KeptFinish> = made.then(
      () => 'made',
      error => (error instanceof DeleteLandedError ? 'owed' : 'failed')
    );
    this.keptFinishes.set(id, came);
    void came.then(result => {
      if (this.keptFinishes.get(id) !== came) return;
      if (result === 'failed' || !this.unsettled.has(id)) this.keptFinishes.delete(id);
    });
  }

  /**
   * Makes the waiting delete real now, and resolves once every delete
   * running has settled, so a sign-out door that awaits it signs out after
   * the delete, never in the middle of it.
   */
  flush(): Promise<void> {
    if (this.pending) this.finish(this.pending);
    return Promise.all(this.running).then(() => undefined);
  }

  /**
   * flush(), for a door that signs out: the delete waiting is made real and
   * the sign-out waits for the deletes running to settle, so none is cut off
   * half done, but for SIGN_OUT_WAIT_MS at most. A delete made offline
   * settles only once the connection returns, and a sign-out must never wait
   * on that: on the lock screen it is the one way off the screen.
   *
   * The page stays in use meanwhile, so a delete confirmed during the wait is
   * made real and waited for too, within the same time: left waiting, it
   * would meet nobody signed in once the sign-out lands, and wait on this
   * device for that account's next signed-in start.
   */
  flushBeforeSignOut(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let waited = false;
    const waitedEnough = new Promise<void>(resolve => (timer = setTimeout(() => {
      waited = true;
      resolve();
    }, SIGN_OUT_WAIT_MS)));
    const drain = (): Promise<void> =>
      this.flush().then(() => (this.pending && !waited ? drain() : undefined));
    return Promise.race([drain(), waitedEnough]).finally(() => clearTimeout(timer));
  }

  /**
   * Asks for the row's lock and holds it until the function handed back is
   * called, which the delete's settle does. Nothing waits for the lock: a
   * browser with no Web Locks, a request refused, or one another holder
   * keeps waiting, leaves the delete to run as it would, and a lock granted
   * after its delete settled is let go at once. Nothing here throws or
   * leaves a rejection unhandled.
   *
   * The request carries an abort signal, which letting go raises (#621). A
   * request still queued behind another holder then leaves the queue, where
   * it used to stay until it was granted and let go, and another tab's start
   * meanwhile found the row's lock asked for and skipped the row. A lock
   * already granted is not touched by the signal: it goes as the promise it
   * holds resolves.
   */
  private holdLock(owner: string | null, id: string): () => void {
    let letGo!: () => void;
    const held = new Promise<void>(resolve => (letGo = resolve));
    const asking = new AbortController();
    const release = () => {
      this.heldLocks.delete(release);
      letGo();
      asking.abort();
    };
    if (!owner || !this.locks) return release;
    this.heldLocks.add(release);
    try {
      void this.locks
        .request(pendingDeleteLockName(owner, id), { signal: asking.signal }, () => held)
        .catch(release);
    } catch {
      release();
    }
    return release;
  }

  /**
   * Undo: the delete is taken back and the row announced restored, unless
   * the kept deletes' finish is deleting the row or has deleted it since
   * (finishingKept). Then nothing is restored until that delete has said how
   * it went. Made, the row is gone: the delete ends 'too-late', its
   * record marked landed when the budget is still owed, and the reader is
   * told the Undo came too late, in an error notice opened as a failed
   * delete's is, once no Undo notice is up (reportFailures).
   *
   * Signed in means one thing in both branches that ask it, and the same as
   * in finish (signedInFor): the page's signal names the account that asked
   * and the SDK's session still does too, so another tab's sign-out counts
   * before this page's signal has moved. Made with that account no longer
   * signed in, nobody is told and the delete ends 'signed-out' with its
   * record kept for that account's next start, which sweeps the receipt and
   * recalculates the budget. Failed, the row still stands and is restored as
   * ever, while that account is still signed in. Failed with it no longer
   * signed in, nothing is announced: the delete ends 'signed-out', and its
   * record goes all the same, since its reader took the delete back and no
   * later start may make it. The Undo notice goes at the press either way,
   * and the row stays this page's to settle meanwhile (holds).
   */
  private takeBack(record: Pending): void {
    this.pending = null;
    this.stop(record);
    record.notice.dismiss();
    const keptFinish = this.keptFinishes.get(record.id);
    if (!keptFinish) {
      this.restore(record);
      return;
    }
    void keptFinish.then(result => {
      if (result === 'failed') {
        if (this.signedInFor(record)) {
          this.restore(record);
          return;
        }
        if (record.owner) forgetKeptDelete(record.owner, record.id);
        record.settle('signed-out');
        return;
      }
      if (result === 'made' && !this.signedInFor(record)) {
        record.settle('signed-out');
        return;
      }
      record.settle('too-late', result === 'owed');
      this.failed.push({ owner: record.owner, name: record.name, sentence: 'transactions.undoTooLate' });
      this.reportFailures();
    });
  }

  private restore(record: Pending): void {
    record.settle('undone');
    this.announcer.announce(this.translation.t('transactions.restored', { description: record.name }), 'polite');
    this.reportFailures();
  }

  /**
   * Makes the delete real, or settles it 'signed-out' and sends nothing when
   * its account is no longer signed in, by the page's own signal or by the
   * SDK's session (AuthService.stillSignedInAs). Another tab's sign-out
   * moves the session at once, while this page's signals stay on the account
   * until the reload it asks for, and a write sent then would go out under
   * the session that replaced it and be refused. The record stays for that
   * account's next signed-in start.
   *
   * A delete that rejects with DeleteLandedError is made: only its budget
   * recalculation is owed, which its record is kept for.
   *
   * A row the kept deletes' finish is deleting, or has deleted under this
   * page's Undo (finishingKept), is not deleted a second time: a second
   * delete reads the row as gone, recalculates nothing and forgets the
   * record a budget step still owed, and counts the receipt images out
   * twice. What that delete came to is waited for, in the deletes a flush
   * waits on: made, this one ends 'deleted-before', carried out with no
   * delete of this page's; made with its budget owed, the same, its record
   * marked landed for the next start to recalculate; made with the account
   * no longer signed in by then, 'signed-out' with its record kept; failed,
   * the row still stands and is deleted here, for the account still signed
   * in by then.
   */
  private finish(record: Pending): void {
    this.pending = null;
    this.stop(record);
    record.notice.dismiss();

    if (!this.signedInFor(record)) {
      record.settle('signed-out');
      return;
    }

    const keptFinish = this.keptFinishes.get(record.id);
    const running = keptFinish
      ? keptFinish.then(result => {
        if (result === 'made' && !this.signedInFor(record)) {
          record.settle('signed-out');
          return undefined;
        }
        if (result !== 'failed') {
          record.settle('deleted-before', result === 'owed');
          return undefined;
        }
        if (this.signedInFor(record)) return this.remove(record);
        record.settle('signed-out');
        return undefined;
      })
      : this.remove(record);
    this.running.add(running);
    void running.then(() => this.running.delete(running));
    this.reportFailures();
  }

  private signedInFor(record: Pending): boolean {
    const signedIn = this.auth.userId();
    return signedIn !== null && signedIn === record.owner && this.auth.stillSignedInAs(signedIn);
  }

  /**
   * The delete itself, settled whichever way it goes; never rejects. One that
   * failed on a client known gone is kept, whatever the error: the row may
   * still stand, no try on this page can succeed, and the start after the
   * reload reads the row again before it deletes it. It is a failure like any
   * other where the device holds no record for that start to read.
   */
  private remove(record: Pending): Promise<void> {
    return this.transactions.deleteTransaction(record.id).then(
      () => record.settle('deleted'),
      error => {
        if (error instanceof DeleteLandedError) {
          console.warn('[PendingDelete] Deleted, with its budget recalculation left for the next start:', error);
          record.settle('deleted', true);
          return;
        }
        if (this.client.gone() && this.keptOnDevice(record)) {
          console.warn('[PendingDelete] Refused by a client that has shut down; kept for the next start:', error);
          record.settle('kept');
          this.failed.push({
            owner: record.owner,
            name: record.name,
            sentence: this.client.canReload ? 'transactions.deleteKeptReload' : 'transactions.deleteKeptReopen',
            kept: true
          });
          this.reportFailures();
          return;
        }
        console.error('[PendingDelete] Delete failed:', error);
        record.settle('failed');
        this.failed.push({ owner: record.owner, name: record.name, sentence: 'transactions.deleteFailed' });
        this.reportFailures();
      }
    );
  }

  private keptOnDevice(record: Pending): boolean {
    return record.owner !== null && readKeptDeletes(record.owner).some(kept => kept.id === record.id);
  }

  /**
   * Names each row whose delete failed, or whose Undo came too late
   * (takeBack), in the error notice, and each whose delete was kept for the
   * next start in a neutral one that stays up as long, but only once no
   * Undo notice is up. A failure arrives late, up to a window after its
   * confirm, and by then the next row's notice may be the one on screen: an
   * error notice opened over it would take it down, and a notice that leaves
   * for any reason but its Undo makes its delete real, so one row's failure
   * would delete the next row with no Undo, under a notice the reader would
   * take to be about that row. With the account's window off, that notice
   * can stay up as long as the page does, and the failure waits as long,
   * untold. Looked at a turn later, so a flush that a defer starts, just
   * before it opens its own notice, is not taken for the last notice going.
   * A failure is told only to the account it was asked for: with nobody, or
   * someone else, signed in by then it is dropped.
   */
  private reportFailures(): void {
    if (this.failed.length === 0) return;
    void Promise.resolve().then(() => {
      if (this.pending) return;
      const signedIn = this.auth.userId();
      for (const { owner, name, sentence, kept } of this.failed.splice(0)) {
        if (signedIn === null || signedIn !== owner) continue;
        const words = this.translation.t(sentence, { description: name });
        if (kept) this.notifications.info(words, { durationMs: NOTIFICATION_DURATION_MS.error });
        else this.notifications.error(words);
      }
    });
  }

  /**
   * Starts the timer on what is left of the window; a window the account
   * turned off has none to start, and none starts while the notice is held
   * or a dialog is open. The timer runs outside Angular, so a waiting delete
   * does not keep the app from reporting itself stable for as long as the
   * window lasts; the delete itself runs inside.
   *
   * What is left is the deadline the timer was started for less the time
   * read as it stopped (pause), both by Date.now, so a hold takes nothing
   * from the window and adds nothing to it.
   */
  private run(record: Pending): void {
    const remainingMs = record.remainingMs;
    if (record.timer !== null || remainingMs === null || record.noticeHeld || this.dialog.openDialogs.length) return;
    record.deadline = Date.now() + remainingMs;
    record.timer = this.zone.runOutsideAngular(() =>
      setTimeout(() => this.zone.run(() => {
        if (this.pending === record) this.finish(record);
      }), remainingMs)
    );
  }

  private pause(record: Pending): void {
    if (record.timer === null) return;
    this.stop(record);
    record.remainingMs = Math.max(0, record.deadline - Date.now());
  }

  private stop(record: Pending): void {
    if (record.timer !== null) clearTimeout(record.timer);
    record.timer = null;
  }
}
