import { TestBed } from '@angular/core/testing';
import { Component, EnvironmentInjector, NgZone, createEnvironmentInjector, signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PendingDeleteOutcome, PendingDeleteService, SIGN_OUT_WAIT_MS, UNDO_WINDOW_MS } from './pending-delete.service';
import { ClientGoneService } from './client-gone.service';
import { NOTIFICATION_DURATION_MS, NotificationService } from './notification.service';
import { PAGE_RELOAD } from './page-reload';
import { DeleteLandedError, TransactionService } from './transaction.service';
import { AuthService } from './auth.service';
import { AnnouncerService } from './announcer.service';
import { TranslationService } from './translation.service';
import { UndoWindowService } from './undo-window.service';
import { FakeNotice, catalogTranslator, createTransaction, provideNoMotion } from './testing';
import { ClientShutDownError } from '../utils/firebase-error.utils';
import { quotedTransactionName } from '../utils/transaction-display.utils';
import { KeptDelete, LOCK_MANAGER, keptDeletesKey, readKeptDeletes } from './pending-delete-store';
import { User } from '../../models';

/**
 * Echoes a key and its params, and quotes a name as tc does, so the notice
 * can be seen to carry the description in the reader's own quotation marks.
 */
function t(key: string, params?: Record<string, string | number>): string {
  if (key === 'common.quotedName') return `「${params?.['name']}」`;
  return params ? `${key}:${JSON.stringify(params)}` : key;
}

/** Lets every settled promise run its callbacks without moving the clock. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

/**
 * Waits one real task, which the installed clock does not hold back: by then
 * zone.js has reported any rejection nobody caught, to console.error.
 */
function nextTask(): Promise<void> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

/** A dialog with nothing in it, opened over the Undo notice as the palette, a form or a confirm would be. */
@Component({ template: '' })
class CoveringDialog {}

/** One request the fake lock manager was handed, and where it stands. */
interface FakeLockRequest {
  readonly name: string;
  readonly options: LockOptions;
  state: 'waiting' | 'held' | 'released' | 'refused' | 'aborted';
}

/**
 * A LockManager by shape: it grants a request a turn after it is made, or
 * leaves it waiting until grantWaiting, or refuses it, as `answer` says, and
 * keeps a granted lock until the promise its callback returned settles, as
 * the browser's own does. A request still waiting when its signal aborts
 * leaves the queue and rejects, as the browser's does; `heedsSignal` off
 * stands for a manager that reads no signal.
 */
class FakeLocks {
  readonly requests: FakeLockRequest[] = [];
  answer: 'grant' | 'wait' | 'refuse' = 'grant';
  heedsSignal = true;
  private waiting: (() => void)[] = [];

  request(name: string, ...rest: unknown[]): Promise<unknown> {
    const callback = rest[rest.length - 1] as LockGrantedCallback<unknown>;
    const options = (rest.length > 1 ? rest[0] : {}) as LockOptions;
    const entry: FakeLockRequest = { name, options, state: 'waiting' };
    this.requests.push(entry);
    if (this.answer === 'refuse') {
      entry.state = 'refused';
      return Promise.reject(new DOMException('The lock was refused.', 'SecurityError'));
    }
    return new Promise((resolve, reject) => {
      const grant = () => {
        entry.state = 'held';
        Promise.resolve()
          .then(() => callback({ name, mode: 'exclusive' } as Lock))
          .then(
            value => {
              entry.state = 'released';
              resolve(value);
            },
            error => {
              entry.state = 'released';
              reject(error);
            }
          );
      };
      if (this.answer === 'grant') void Promise.resolve().then(grant);
      else this.waiting.push(grant);
      if (!this.heedsSignal) return;
      options.signal?.addEventListener('abort', () => {
        if (entry.state !== 'waiting') return;
        entry.state = 'aborted';
        this.waiting = this.waiting.filter(queued => queued !== grant);
        reject(new DOMException('The request was aborted.', 'AbortError'));
      });
    });
  }

  /** Grants every request left waiting, as another holder letting go would. */
  grantWaiting(): void {
    for (const grant of this.waiting.splice(0)) grant();
  }

  /** The names of the locks held now. */
  held(): string[] {
    return this.requests.filter(request => request.state === 'held').map(request => request.name);
  }
}

describe('PendingDeleteService', () => {
  let service: PendingDeleteService;
  let notices: FakeNotice[];
  let withAction: jasmine.Spy;
  let notificationError: jasmine.Spy;
  let notificationInfo: jasmine.Spy;
  let deleteTransaction: jasmine.Spy<(id: string) => Promise<void>>;
  let announce: jasmine.Spy;
  let userId: ReturnType<typeof signal<string | null>>;
  /** AuthService.stillSignedInAs: the SDK's session, which follows the signal until a case moves it apart. */
  let stillSignedInAs: jasmine.Spy<(uid: string) => boolean>;
  /** AuthService.currentUser: no profile, so the window is the default, until a case chooses one. */
  let currentUser: ReturnType<typeof signal<User | null>>;
  let locks: FakeLocks;

  const coffee = createTransaction({ id: 'txn-coffee', description: 'Coffee' });
  const rent = createTransaction({ id: 'txn-rent', description: 'Rent' });

  const forgetKept = () => {
    for (const uid of ['user-1', 'user-2']) localStorage.removeItem(keptDeletesKey(uid));
  };

  beforeEach(() => {
    forgetKept();
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 19, 9, 0, 0));

    notices = [];
    withAction = jasmine.createSpy('withAction').and.callFake((message: string, action: string) => {
      const notice = new FakeNotice(message, action);
      notices.push(notice);
      return notice;
    });
    notificationError = jasmine.createSpy('error');
    notificationInfo = jasmine.createSpy('info');
    deleteTransaction = jasmine.createSpy('deleteTransaction').and.resolveTo();
    announce = jasmine.createSpy('announce');
    userId = signal<string | null>('user-1');
    stillSignedInAs = jasmine.createSpy('stillSignedInAs').and.callFake((uid: string) => userId() === uid);
    currentUser = signal<User | null>(null);
    locks = new FakeLocks();
    build(locks);
  });

  /** Builds the service over this describe's doubles and the lock manager given, in place of any built before. */
  function build(lockManager: FakeLocks | LockManager | null, reload: (() => void) | null = () => undefined): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: NotificationService, useValue: { withAction, error: notificationError, info: notificationInfo } },
        { provide: PAGE_RELOAD, useValue: reload },
        { provide: TransactionService, useValue: { deleteTransaction } },
        { provide: AuthService, useValue: { userId, stillSignedInAs, currentUser } },
        { provide: AnnouncerService, useValue: { announce } },
        { provide: TranslationService, useValue: { t } },
        { provide: LOCK_MANAGER, useValue: lockManager },
        provideNoMotion(),
      ],
    });
    service = TestBed.inject(PendingDeleteService);
  }

  afterEach(() => {
    jasmine.clock().uninstall();
    forgetKept();
  });

  /** The account's profile, with the time to undo a delete it chose. */
  function chose(undoWindowSeconds: number): void {
    currentUser.set({ id: 'user-1', preferences: { undoWindowSeconds } } as User);
  }

  /** Defers a row and keeps its outcome as it lands. */
  function deferred(row = coffee): { outcome: Promise<PendingDeleteOutcome>; landed: () => PendingDeleteOutcome | null } {
    let landed: PendingDeleteOutcome | null = null;
    const outcome = service.defer(row);
    void outcome.then(value => (landed = value));
    return { outcome, landed: () => landed };
  }

  it('opens the undo notice naming the row in quotation marks, and deletes once ten seconds have passed', async () => {
    const { outcome, landed } = deferred();

    expect(UNDO_WINDOW_MS).toBe(10_000);
    expect(withAction).toHaveBeenCalledOnceWith(
      t('transactions.deleted', { description: '「Coffee」' }),
      'common.undo',
      {
        announcement: t('transactions.deletedWithUndoFor', {
          description: '「Coffee」',
          action: 'common.undo',
          length: t('settings.undoWindowSeconds', { seconds: 10 }),
        }),
      }
    );
    const [, action, { announcement }] = withAction.calls.mostRecent().args;
    expect(announcement).withContext('the spoken text names the action').toContain(action);

    jasmine.clock().tick(UNDO_WINDOW_MS - 1);
    await settle();
    expect(deleteTransaction).not.toHaveBeenCalled();
    expect(landed()).toBeNull();

    jasmine.clock().tick(1);
    expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
    expect(notices[0].dismissCalls).withContext('the notice is taken down as the delete starts').toBe(1);
    await expectAsync(outcome).toBeResolvedTo('deleted');
  });

  it('names an untitled row by the catalog\'s words, bare', () => {
    service.defer(createTransaction({ id: 'txn-blank', description: '  ' }));

    expect(withAction).toHaveBeenCalledOnceWith(
      t('transactions.deleted', { description: 'transactions.untitledRow' }),
      'common.undo',
      {
        announcement: t('transactions.deletedWithUndoFor', {
          description: 'transactions.untitledRow',
          action: 'common.undo',
          length: t('settings.undoWindowSeconds', { seconds: 10 }),
        }),
      }
    );
  });

  it('takes the delete back on Undo inside the window, deletes nothing and says the row is back', async () => {
    const { outcome } = deferred();
    jasmine.clock().tick(4000);

    notices[0].press();

    await expectAsync(outcome).toBeResolvedTo('undone');
    expect(announce).toHaveBeenCalledOnceWith(
      t('transactions.restored', { description: '「Coffee」' }),
      'polite'
    );
    jasmine.clock().tick(60_000);
    await settle();
    expect(deleteTransaction).not.toHaveBeenCalled();
    await expectAsync(service.flush()).toBeResolved();
    expect(deleteTransaction).not.toHaveBeenCalled();
  });

  it('answers undo(id) true inside the window and takes the notice down', async () => {
    const { outcome } = deferred();

    expect(service.undo('txn-rent')).withContext('another row is not the one waiting').toBe(false);
    expect(service.undo('txn-coffee')).toBe(true);

    expect(notices[0].dismissCalls).toBe(1);
    await expectAsync(outcome).toBeResolvedTo('undone');
    expect(service.undo('txn-coffee')).withContext('nothing is waiting any more').toBe(false);
    jasmine.clock().tick(UNDO_WINDOW_MS);
    expect(deleteTransaction).not.toHaveBeenCalled();
  });

  it('undoWaiting takes back the waiting delete, false with none', async () => {
    expect(service.undoWaiting()).withContext('nothing asked for yet').toBe(false);

    const { outcome } = deferred();
    jasmine.clock().tick(4000);

    expect(service.undoWaiting()).toBe(true);
    expect(notices[0].dismissCalls).withContext('its notice, taken down').toBe(1);
    await expectAsync(outcome).toBeResolvedTo('undone');
    expect(announce).toHaveBeenCalledOnceWith(t('transactions.restored', { description: '「Coffee」' }), 'polite');
    expect(service.undoWaiting()).withContext('nothing is waiting any more').toBe(false);

    const made = deferred(rent);
    void service.flush();
    expect(service.undoWaiting()).withContext('once a flush has begun').toBe(false);
    await expectAsync(made.outcome).toBeResolvedTo('deleted');
    jasmine.clock().tick(UNDO_WINDOW_MS);
    expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-rent');
  });

  it('undoWaiting takes back the newer of two deletes asked for in turn, the first already on its way', async () => {
    const first = deferred(coffee);
    const second = deferred(rent);
    expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');

    expect(service.undoWaiting()).toBe(true);

    expect(notices[1].dismissCalls).withContext('the second notice, taken down').toBe(1);
    await expectAsync(second.outcome).toBeResolvedTo('undone');
    await expectAsync(first.outcome).toBeResolvedTo('deleted');
    expect(announce).toHaveBeenCalledOnceWith(t('transactions.restored', { description: '「Rent」' }), 'polite');
    jasmine.clock().tick(UNDO_WINDOW_MS);
    expect(deleteTransaction).toHaveBeenCalledTimes(1);
    expect(service.undoWaiting()).withContext('the first cannot be taken back').toBe(false);
  });

  it('deletes once when two flush triggers land together', async () => {
    const { outcome } = deferred();

    const first = service.flush();
    const second = service.flush();
    jasmine.clock().tick(UNDO_WINDOW_MS);
    notices[0].left();

    await Promise.all([first, second]);
    expect(deleteTransaction)
      .withContext('the end of the window and the notice leaving, after the flush, find nothing left to delete')
      .toHaveBeenCalledTimes(1);
    await expectAsync(outcome).toBeResolvedTo('deleted');
  });

  it('resolves every flush only once the delete it started has settled', async () => {
    let finish!: () => void;
    deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
    deferred();

    let firstDone = false;
    let secondDone = false;
    void service.flush().then(() => (firstDone = true));
    void service.flush().then(() => (secondDone = true));
    await settle();
    expect(deleteTransaction).toHaveBeenCalledTimes(1);
    expect(firstDone).toBe(false);
    expect(secondDone).withContext('a door that flushes while the delete runs waits for it too').toBe(false);

    finish();
    await settle();
    expect(firstDone).toBe(true);
    expect(secondDone).toBe(true);
  });

  it('answers Undo after a flush began with false and restores nothing', async () => {
    let finish!: () => void;
    deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
    const { outcome, landed } = deferred();

    void service.flush();

    expect(service.undo('txn-coffee')).toBe(false);
    notices[0].press();
    await settle();
    expect(landed()).withContext('an Undo pressed as the delete runs takes nothing back').toBeNull();
    expect(announce).not.toHaveBeenCalled();

    finish();
    await expectAsync(outcome).toBeResolvedTo('deleted');
    expect(deleteTransaction).toHaveBeenCalledTimes(1);
  });

  it('flushes the first pending delete when a second is deferred, and gives the second its own window', async () => {
    const first = deferred(coffee);
    jasmine.clock().tick(3000);

    const second = deferred(rent);

    expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
    expect(notices[0].dismissCalls).toBe(1);
    expect(notices.length).toBe(2);
    await expectAsync(first.outcome).toBeResolvedTo('deleted');

    jasmine.clock().tick(UNDO_WINDOW_MS - 1);
    expect(deleteTransaction).toHaveBeenCalledTimes(1);
    jasmine.clock().tick(1);
    expect(deleteTransaction).toHaveBeenCalledWith('txn-rent');
    await expectAsync(second.outcome).toBeResolvedTo('deleted');
  });

  it('lets no handler of an earlier notice reach the delete waiting now', async () => {
    deferred(coffee);
    const second = deferred(rent);
    expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');

    notices[0].left();
    notices[0].press();
    notices[0].hold(true);
    await settle();

    expect(deleteTransaction)
      .withContext('the first notice leaves only after the second opens, as Material reports it, and its action is pressed late')
      .toHaveBeenCalledTimes(1);
    expect(second.landed()).toBeNull();
    expect(announce).not.toHaveBeenCalled();

    jasmine.clock().tick(UNDO_WINDOW_MS);
    expect(deleteTransaction).toHaveBeenCalledWith('txn-rent');
    await expectAsync(second.outcome).toBeResolvedTo('deleted');
  });

  it('flushes when its notice leaves the screen for any other reason than Undo', async () => {
    const { outcome } = deferred();
    jasmine.clock().tick(2000);

    notices[0].left(false);

    expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
    await expectAsync(outcome).toBeResolvedTo('deleted');
  });

  it('holds the window while the notice is hovered or focused, and runs out what was left once released', async () => {
    deferred();
    jasmine.clock().tick(4000);

    notices[0].hold(true);
    jasmine.clock().tick(60_000);
    expect(deleteTransaction).not.toHaveBeenCalled();

    notices[0].hold(false);
    jasmine.clock().tick(UNDO_WINDOW_MS - 4000 - 1);
    expect(deleteTransaction).not.toHaveBeenCalled();

    notices[0].hold(true);
    jasmine.clock().tick(30_000);
    expect(deleteTransaction).not.toHaveBeenCalled();
    notices[0].hold(false);
    jasmine.clock().tick(1);
    expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
  });

  it('runs the window the account chose', async () => {
    for (const [seconds, row] of [[30, coffee], [120, rent]] as const) {
      chose(seconds);
      deleteTransaction.calls.reset();
      const { outcome } = deferred(row);

      jasmine.clock().tick(seconds * 1000 - 1);
      await settle();
      expect(deleteTransaction).withContext(`${seconds} seconds, a moment before they are up`).not.toHaveBeenCalled();

      jasmine.clock().tick(1);
      expect(deleteTransaction).withContext(`${seconds} seconds, once they are up`).toHaveBeenCalledOnceWith(row.id);
      await expectAsync(outcome).toBeResolvedTo('deleted');
    }
  });

  it('arms no timer when the account turned it off, and deletes on a flush', async () => {
    chose(0);
    const arming = spyOn(TestBed.inject(NgZone), 'runOutsideAngular').and.callThrough();
    const { outcome, landed } = deferred(coffee);
    await settle();

    jasmine.clock().tick(24 * 60 * 60 * 1000);
    await settle();
    expect(arming).withContext('no timer armed').not.toHaveBeenCalled();
    expect(deleteTransaction).withContext('a day later').not.toHaveBeenCalled();
    expect(landed()).withContext('still waiting').toBeNull();
    expect(notices[0].dismissCalls).withContext('its notice, still up').toBe(0);
    expect(service.holds(coffee.id)).toBeTrue();
    expect(readKeptDeletes('user-1').map(record => record.id)).withContext('kept on the device').toEqual([coffee.id]);
    expect(locks.held()).withContext('its lock, held').toEqual(['pending-delete:user-1:txn-coffee']);

    await service.flush();
    expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
    expect(notices[0].dismissCalls).withContext('its notice, taken down as the delete starts').toBe(1);
    await expectAsync(outcome).toBeResolvedTo('deleted');
    await settle();
    expect(readKeptDeletes('user-1')).withContext('once made').toEqual([]);
    expect(locks.held()).withContext('once made').toEqual([]);
  });

  it('keeps the window a delete was asked with when the account changes it while the delete waits', async () => {
    chose(30);
    const timed = deferred(coffee);
    jasmine.clock().tick(5000);
    chose(0);
    notices[0].hold(true);
    jasmine.clock().tick(1000);
    notices[0].hold(false);
    jasmine.clock().tick(25_000 - 1);
    await settle();
    expect(deleteTransaction).withContext('asked with 30 seconds, held for one, turned off since').not.toHaveBeenCalled();
    jasmine.clock().tick(1);
    expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
    await expectAsync(timed.outcome).toBeResolvedTo('deleted');

    const untimed = deferred(rent);
    chose(10);
    notices[1].hold(true);
    notices[1].hold(false);
    jasmine.clock().tick(60 * 60 * 1000);
    await settle();
    expect(deleteTransaction).withContext('asked with the window off, given ten seconds since').not.toHaveBeenCalledWith(rent.id);
    expect(untimed.landed()).toBeNull();
    await service.flush();
    await expectAsync(untimed.outcome).toBeResolvedTo('deleted');
  });

  it("gives a delete the length picked in Settings while that pick's save is still out, in what is heard and in the wait, and the account's length again once the save was refused", async () => {
    chose(10);
    const answered = TestBed.inject(UndoWindowService).hold(120);

    const picked = deferred(coffee);

    expect(withAction.calls.mostRecent().args[2].announcement)
      .withContext('what is heard, with the profile still holding ten seconds')
      .toBe(t('transactions.deletedWithUndoFor', {
        description: '「Coffee」',
        action: 'common.undo',
        length: t('settings.undoWindowMinutes', { minutes: 2 }),
      }));
    jasmine.clock().tick(120_000 - 1);
    await settle();
    expect(deleteTransaction).withContext('before two minutes have passed').not.toHaveBeenCalled();
    jasmine.clock().tick(1);
    expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
    await expectAsync(picked.outcome).toBeResolvedTo('deleted');

    answered();
    const stored = deferred(rent);
    jasmine.clock().tick(UNDO_WINDOW_MS);
    expect(deleteTransaction).withContext("after the refusal, the account's ten seconds").toHaveBeenCalledWith(rent.id);
    await expectAsync(stored.outcome).toBeResolvedTo('deleted');
  });

  it('runs no timer for a window turned off when its notice is hovered or focused and let go', async () => {
    chose(0);
    const arming = spyOn(TestBed.inject(NgZone), 'runOutsideAngular').and.callThrough();
    const { landed } = deferred(coffee);

    for (let turn = 0; turn < 3; turn++) {
      notices[0].hold(true);
      jasmine.clock().tick(1000);
      notices[0].hold(false);
    }
    expect(arming).withContext('no timer armed, let go three times').not.toHaveBeenCalled();
    jasmine.clock().tick(60 * 60 * 1000);
    await settle();

    expect(deleteTransaction).withContext('let go three times, an hour later').not.toHaveBeenCalled();
    expect(landed()).toBeNull();
    expect(notices[0].dismissCalls).withContext('its notice, still up').toBe(0);
    notices[0].press();
    await settle();
    expect(landed()).withContext('its Undo still takes it back').toBe('undone');
  });

  describe('while a dialog covers its notice', () => {
    let dialog: MatDialog;

    beforeEach(() => (dialog = TestBed.inject(MatDialog)));

    /** Opens a dialog over the notice, through the app's one MatDialog. */
    const cover = (): MatDialogRef<CoveringDialog> => dialog.open(CoveringDialog);

    /** Closes a dialog and waits until it has left the page. */
    async function uncover(ref: MatDialogRef<CoveringDialog>): Promise<void> {
      ref.close();
      await settle();
      expect(dialog.openDialogs).withContext('the dialog closed, gone from the open list').not.toContain(ref);
    }

    it('stands the window still while a dialog is open, and runs out what was left once the last closes', async () => {
      const { landed } = deferred();
      jasmine.clock().tick(4000);

      const palette = cover();
      jasmine.clock().tick(60_000);
      await settle();
      expect(deleteTransaction).withContext('a minute under one dialog').not.toHaveBeenCalled();

      const confirm = cover();
      await uncover(confirm);
      jasmine.clock().tick(60_000);
      await settle();
      expect(deleteTransaction).withContext('a dialog opened over it and closed, the first still open').not.toHaveBeenCalled();

      await uncover(palette);
      jasmine.clock().tick(UNDO_WINDOW_MS - 4000 - 1);
      await settle();
      expect(deleteTransaction).withContext('a moment before what was left runs out').not.toHaveBeenCalled();
      expect(withAction).withContext('one notice, never shown again').toHaveBeenCalledTimes(1);
      expect(notices[0].dismissCalls).withContext('its notice, up under the dialogs and after them').toBe(0);
      expect(announce).withContext('nothing heard again as the last dialog closes').not.toHaveBeenCalled();

      jasmine.clock().tick(1);
      expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
      await settle();
      expect(landed()).toBe('deleted');
    });

    it('holds the window again under a second dialog opened after the first closed, counting only the time no dialog was open', async () => {
      const { landed } = deferred();
      jasmine.clock().tick(2000);

      const form = cover();
      jasmine.clock().tick(30_000);
      await uncover(form);
      jasmine.clock().tick(3000);

      const palette = cover();
      jasmine.clock().tick(30_000);
      await settle();
      expect(deleteTransaction).withContext('under the second dialog, with 5 of the 10 seconds gone').not.toHaveBeenCalled();

      await uncover(palette);
      jasmine.clock().tick(5000 - 1);
      await settle();
      expect(deleteTransaction).withContext('a moment before the 5 seconds left run out').not.toHaveBeenCalled();

      jasmine.clock().tick(1);
      expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
      await settle();
      expect(landed()).toBe('deleted');
    });

    it('starts the window as the confirm that asked for the delete closes, and holds it from the start under a dialog still open beneath', async () => {
      let alone: ReturnType<typeof deferred> | undefined;
      const confirm = cover();
      confirm.afterClosed().subscribe(() => (alone = deferred(coffee)));
      await uncover(confirm);
      expect(alone).withContext('asked for as the confirm closed').toBeDefined();

      jasmine.clock().tick(UNDO_WINDOW_MS - 1);
      await settle();
      expect(deleteTransaction).withContext('the confirm gone, a moment before the window ends').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
      await settle();
      expect(alone?.landed()).toBe('deleted');

      let beneath: ReturnType<typeof deferred> | undefined;
      const form = cover();
      const confirmOverForm = cover();
      confirmOverForm.afterClosed().subscribe(() => (beneath = deferred(rent)));
      await uncover(confirmOverForm);
      expect(beneath).withContext('asked for as the confirm over the form closed').toBeDefined();

      jasmine.clock().tick(60_000);
      await settle();
      expect(deleteTransaction).withContext('a minute under the form beneath the confirm').not.toHaveBeenCalledWith(rent.id);

      await uncover(form);
      jasmine.clock().tick(UNDO_WINDOW_MS - 1);
      await settle();
      expect(deleteTransaction).withContext('the form gone, a moment before the whole window ends').not.toHaveBeenCalledWith(rent.id);
      jasmine.clock().tick(1);
      expect(deleteTransaction).toHaveBeenCalledWith(rent.id);
      await settle();
      expect(beneath?.landed()).toBe('deleted');
    });

    it('runs no timer for a window turned off when dialogs open and close over it, and makes it on a flush', async () => {
      chose(0);
      const { landed } = deferred();

      const palette = cover();
      jasmine.clock().tick(60_000);
      await uncover(palette);
      await uncover(cover());
      jasmine.clock().tick(60 * 60 * 1000);
      await settle();

      expect(deleteTransaction).withContext('two dialogs opened and closed, an hour later').not.toHaveBeenCalled();
      expect(landed()).withContext('still waiting').toBeNull();
      expect(notices[0].dismissCalls).withContext('its notice, still up').toBe(0);

      await service.flush();
      expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
      await settle();
      expect(landed()).toBe('deleted');
    });

    it('takes the delete back on its Undo while a dialog holds the window, and starts nothing as the dialog closes', async () => {
      const { landed } = deferred();
      const palette = cover();
      jasmine.clock().tick(2000);

      notices[0].press();
      await settle();
      expect(landed()).withContext('taken back under the dialog').toBe('undone');
      expect(announce).toHaveBeenCalledOnceWith(t('transactions.restored', { description: '「Coffee」' }), 'polite');

      await uncover(palette);
      jasmine.clock().tick(60 * 60 * 1000);
      await settle();
      expect(deleteTransaction).withContext('the dialog gone, an hour later').not.toHaveBeenCalled();
    });

    it('makes the delete on a flush while a dialog holds the window, and once only', async () => {
      const { landed } = deferred();
      const palette = cover();
      jasmine.clock().tick(2000);

      await service.flush();
      expect(deleteTransaction).withContext('made under the dialog').toHaveBeenCalledOnceWith(coffee.id);
      expect(notices[0].dismissCalls).withContext('its notice, taken down as the delete starts').toBe(1);
      await settle();
      expect(landed()).toBe('deleted');

      await uncover(palette);
      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();
      expect(deleteTransaction).withContext('the dialog gone, the window long over').toHaveBeenCalledTimes(1);
    });

    it('makes the delete before a sign-out while a dialog holds the window, and waits for it', async () => {
      let finish!: () => void;
      deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
      const { landed } = deferred();
      const palette = cover();

      let done = false;
      void service.flushBeforeSignOut().then(() => (done = true));
      await settle();
      expect(deleteTransaction).withContext('made under the dialog').toHaveBeenCalledOnceWith(coffee.id);
      expect(done).withContext('while the delete runs').toBeFalse();

      finish();
      await settle();
      expect(done).toBeTrue();
      expect(landed()).toBe('deleted');
      await uncover(palette);
    });

    it('still makes the delete when a notice opened from inside the dialog takes the Undo notice\'s place, the window timed or off', async () => {
      for (const [seconds, row, at] of [[10, coffee, 0], [0, rent, 1]] as const) {
        const which = seconds ? 'a timed window' : 'the window off';
        chose(seconds);
        const { landed } = deferred(row);
        const form = cover();

        notices[at].left(false);
        await settle();

        expect(deleteTransaction).withContext(`${which}: made under the open dialog, its Undo gone`).toHaveBeenCalledWith(row.id);
        expect(landed()).withContext(which).toBe('deleted');
        await uncover(form);
      }
      expect(deleteTransaction).toHaveBeenCalledTimes(2);
    });

    it('keeps the window still while either the notice or a dialog holds it, and runs once neither does', async () => {
      deferred();
      jasmine.clock().tick(3000);

      notices[0].hold(true);
      const palette = cover();
      notices[0].hold(false);
      jasmine.clock().tick(60_000);
      await settle();
      expect(deleteTransaction).withContext('focus gone into the dialog, the dialog still open').not.toHaveBeenCalled();

      notices[0].hold(true);
      await uncover(palette);
      jasmine.clock().tick(60_000);
      await settle();
      expect(deleteTransaction).withContext('the dialog gone, focus given back to the notice').not.toHaveBeenCalled();

      notices[0].hold(false);
      jasmine.clock().tick(7000 - 1);
      await settle();
      expect(deleteTransaction).withContext('a moment before the 7 seconds left run out').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
    });

    it('listens to the dialogs no longer once its app has gone, so a dialog closing then starts no window', async () => {
      const app = createEnvironmentInjector([PendingDeleteService], TestBed.inject(EnvironmentInjector));
      const palette = cover();
      void app.get(PendingDeleteService).defer(rent);
      expect(notices.length).withContext('its Undo notice, under the dialog').toBe(1);

      app.destroy();
      await uncover(palette);
      jasmine.clock().tick(60 * 60 * 1000);
      await settle();

      expect(deleteTransaction).withContext('the dialog closed after the app went, an hour later').not.toHaveBeenCalled();
    });
  });

  it('flushes quietly with nobody signed in', async () => {
    const consoleError = spyOn(console, 'error');
    const { outcome } = deferred();

    userId.set(null);
    await service.flush();

    expect(deleteTransaction).not.toHaveBeenCalled();
    await expectAsync(outcome).toBeResolvedTo('signed-out');
    expect(notices[0].dismissCalls).toBe(1);
    expect(notificationError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  it('never deletes for an account that signed in after the delete was asked for', async () => {
    const { outcome } = deferred();

    userId.set('user-2');
    jasmine.clock().tick(UNDO_WINDOW_MS);

    expect(deleteTransaction).not.toHaveBeenCalled();
    await expectAsync(outcome).toBeResolvedTo('signed-out');
  });

  it('sends nothing when another tab signed the account out before this page reloaded', async () => {
    const { landed } = deferred(coffee);
    stillSignedInAs.and.returnValue(false);

    jasmine.clock().tick(UNDO_WINDOW_MS);
    await settle();

    expect(userId()).withContext('the page\'s own signal, left on the account until the reload').toBe('user-1');
    expect(stillSignedInAs).withContext('the SDK\'s session, asked for the account the delete was asked for').toHaveBeenCalledWith('user-1');
    expect(deleteTransaction).withContext('nothing written under the session that replaced it').not.toHaveBeenCalled();
    expect(landed()).toBe('signed-out');
    expect(notices[0].dismissCalls).withContext('its notice, taken down at the window\'s end').toBe(1);
    expect(notificationError).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  describe('a failed delete, while the next row\'s Undo is up', () => {
    let fail: (error: Error) => void;

    beforeEach(() => {
      spyOn(console, 'error');
      deleteTransaction.and.callFake((id: string) =>
        id === coffee.id ? new Promise<void>((_, reject) => (fail = reject)) : Promise.resolve()
      );
    });

    it('leaves that notice up and its delete waiting, and names the failed row once its window has run out', async () => {
      const first = deferred(coffee);
      const second = deferred(rent);

      fail(new Error('permission-denied'));
      await expectAsync(first.outcome).toBeResolvedTo('failed');
      await settle();
      expect(notificationError).withContext('while the second notice is up').not.toHaveBeenCalled();
      expect(notices[1].dismissCalls).toBe(0);
      expect(deleteTransaction).not.toHaveBeenCalledWith(rent.id);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(second.outcome).toBeResolvedTo('deleted');
      await settle();
      expect(notificationError).toHaveBeenCalledOnceWith(t('transactions.deleteFailed', { description: '「Coffee」' }));
    });

    it('names the failed row once the next one is taken back', async () => {
      deferred(coffee);
      const second = deferred(rent);
      fail(new Error('permission-denied'));
      await settle();

      notices[1].press();
      await expectAsync(second.outcome).toBeResolvedTo('undone');
      await settle();

      expect(notificationError).toHaveBeenCalledOnceWith(t('transactions.deleteFailed', { description: '「Coffee」' }));
      expect(deleteTransaction).not.toHaveBeenCalledWith(rent.id);
    });

    it('holds it through a third row deferred as the second is made real', async () => {
      deferred(coffee);
      deferred(rent);
      fail(new Error('permission-denied'));
      await settle();

      const third = deferred(createTransaction({ id: 'txn-tea', description: 'Tea' }));
      await settle();
      expect(notificationError).withContext('while the third notice is up').not.toHaveBeenCalled();
      expect(notices[2].dismissCalls).toBe(0);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(third.outcome).toBeResolvedTo('deleted');
      await settle();
      expect(notificationError).toHaveBeenCalledOnceWith(t('transactions.deleteFailed', { description: '「Coffee」' }));
    });

    it('waits as long as that Undo has no window, an hour on included, and names the failed row once its notice goes', async () => {
      chose(0);
      deferred(coffee);
      const second = deferred(rent);
      fail(new Error('permission-denied'));
      await settle();

      jasmine.clock().tick(60 * 60 * 1000);
      await settle();
      const failedRow = t('transactions.deleteFailed', { description: '「Coffee」' });
      expect(notificationError).withContext('an hour on, the second notice still up').not.toHaveBeenCalled();
      expect(announce.calls.allArgs().map(([text]) => text))
        .withContext('nothing heard of the failed row meanwhile')
        .not.toContain(failedRow);
      expect(notices[1].dismissCalls).toBe(0);
      expect(deleteTransaction).not.toHaveBeenCalledWith(rent.id);

      await service.flush();
      await expectAsync(second.outcome).toBeResolvedTo('deleted');
      await settle();
      expect(notificationError).withContext('the page left, the second notice gone').toHaveBeenCalledOnceWith(failedRow);
    });
  });

  it('names no failed row to an account that is no longer the one signed in', async () => {
    spyOn(console, 'error');
    let fail!: (error: Error) => void;
    deleteTransaction.and.returnValue(new Promise<void>((_, reject) => (fail = reject)));
    const { outcome } = deferred();
    void service.flush();

    userId.set(null);
    fail(new Error('permission-denied'));

    await expectAsync(outcome).toBeResolvedTo('failed');
    await settle();
    expect(notificationError).not.toHaveBeenCalled();
  });

  it('reports a delete that failed as failed, logs why and names the row in the error notice', async () => {
    const consoleError = spyOn(console, 'error');
    const failure = new Error('permission-denied');
    deleteTransaction.and.rejectWith(failure);
    const { outcome } = deferred();

    jasmine.clock().tick(UNDO_WINDOW_MS);

    await expectAsync(outcome).toBeResolvedTo('failed');
    expect(consoleError).toHaveBeenCalledWith(jasmine.any(String), failure);
    await settle();
    expect(notificationError).toHaveBeenCalledOnceWith(t('transactions.deleteFailed', { description: '「Coffee」' }));
    await expectAsync(service.flush()).toBeResolved();
  });

  describe('refused by a client known gone (#675)', () => {
    beforeEach(() => spyOn(console, 'warn'));

    /** The client shuts down, and refuses the delete as FirestoreService does from then on. */
    function clientGoes(): void {
      TestBed.inject(ClientGoneService).mark();
      deleteTransaction.and.rejectWith(new ClientShutDownError());
    }

    for (const [where, reload, sentence] of [
      ['on the web', () => undefined, 'transactions.deleteKeptReload'],
      ['on a device', null, 'transactions.deleteKeptReopen']
    ] as const) {
      it(`ends kept, its record and lock left for the next start, and says when it finishes and not that it failed, ${where}`, async () => {
        const consoleError = spyOn(console, 'error');
        build(locks, reload);
        clientGoes();
        const { outcome } = deferred();
        await settle();

        jasmine.clock().tick(UNDO_WINDOW_MS);

        await expectAsync(outcome).toBeResolvedTo('kept');
        await settle();
        expect(readKeptDeletes('user-1').map(record => [record.id, record.landed])).toEqual([['txn-coffee', undefined]]);
        expect(locks.held()).withContext("the row's lock").toEqual([]);
        expect(notificationInfo).toHaveBeenCalledOnceWith(
          t(sentence, { description: '「Coffee」' }),
          { durationMs: NOTIFICATION_DURATION_MS.error }
        );
        expect(notificationError).not.toHaveBeenCalled();
        expect(consoleError).not.toHaveBeenCalled();
      });
    }

    it('waits for the next row\'s Undo to go before it says so', async () => {
      clientGoes();
      deferred(coffee);
      deferred(rent);
      await settle();
      expect(notificationInfo).withContext('while the second notice is up').not.toHaveBeenCalled();

      notices[1].press();
      await settle();

      expect(notificationInfo).toHaveBeenCalledTimes(1);
      expect(readKeptDeletes('user-1').map(record => record.id)).withContext('the second, taken back').toEqual(['txn-coffee']);
    });

    it('keeps a delete the shutdown cut off with an error of the SDK\'s own', async () => {
      const { outcome } = deferred();
      TestBed.inject(ClientGoneService).mark();
      deleteTransaction.and.rejectWith(Object.assign(new Error('terminated'), { code: 'aborted' }));

      jasmine.clock().tick(UNDO_WINDOW_MS);

      await expectAsync(outcome).toBeResolvedTo('kept');
    });

    it('still ends deleted, marked landed, when the shutdown cut off only the budget step', async () => {
      const { outcome } = deferred();
      TestBed.inject(ClientGoneService).mark();
      deleteTransaction.and.rejectWith(new DeleteLandedError('txn-coffee', { cause: new ClientShutDownError() }));

      jasmine.clock().tick(UNDO_WINDOW_MS);

      await expectAsync(outcome).toBeResolvedTo('deleted');
      expect(readKeptDeletes('user-1').map(record => record.landed)).toEqual([true]);
    });

    it('ends failed where the device kept no record, since no later start would finish it', async () => {
      spyOn(console, 'error');
      clientGoes();
      const { outcome } = deferred();
      forgetKept();

      jasmine.clock().tick(UNDO_WINDOW_MS);

      await expectAsync(outcome).toBeResolvedTo('failed');
      await settle();
      expect(notificationError).toHaveBeenCalledOnceWith(t('transactions.deleteFailed', { description: '「Coffee」' }));
      expect(notificationInfo).not.toHaveBeenCalled();
    });
  });

  it('settles a delete whose commit landed as deleted when its budget step fails, keeps its record marked landed, tells nobody and logs why', async () => {
    const consoleError = spyOn(console, 'error');
    const warn = spyOn(console, 'warn');
    const landedError = new DeleteLandedError('txn-coffee', { cause: new Error('unavailable') });
    deleteTransaction.and.rejectWith(landedError);
    const { outcome } = deferred();
    await settle();
    expect(locks.held()).withContext('its lock, while it waits').toEqual(['pending-delete:user-1:txn-coffee']);

    jasmine.clock().tick(UNDO_WINDOW_MS);

    await expectAsync(outcome).toBeResolvedTo('deleted');
    await settle();
    expect(readKeptDeletes('user-1')).withContext('the budget still owed, never an instruction to delete').toEqual([
      { id: 'txn-coffee', slots: [], type: coffee.type, categoryId: coffee.categoryId, landed: true }
    ]);
    expect(service.holds('txn-coffee')).withContext('left to the next arrival').toBeFalse();
    expect(locks.held()).withContext('its lock, let go').toEqual([]);
    expect(notificationError).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnceWith(jasmine.stringMatching(/^\[PendingDelete\]/), landedError);
    expect(consoleError).withContext('not told as a failed delete').not.toHaveBeenCalled();
    await expectAsync(service.flush()).toBeResolved();
  });

  describe('before a sign-out', () => {
    it('makes the waiting delete real and waits for it to settle', async () => {
      let finish!: () => void;
      deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
      const { outcome } = deferred();

      let done = false;
      void service.flushBeforeSignOut().then(() => (done = true));
      await settle();
      expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);
      expect(done).withContext('while the delete runs').toBe(false);

      finish();
      await settle();
      expect(done).toBe(true);
      await expectAsync(outcome).toBeResolvedTo('deleted');
    });

    it('signs out after SIGN_OUT_WAIT_MS at most, when the delete does not settle (offline)', async () => {
      deleteTransaction.and.returnValue(new Promise<void>(() => undefined));
      deferred();

      let done = false;
      void service.flushBeforeSignOut().then(() => (done = true));
      await settle();
      jasmine.clock().tick(SIGN_OUT_WAIT_MS - 1);
      await settle();
      expect(done).withContext('just before the wait runs out').toBe(false);

      jasmine.clock().tick(1);
      await settle();
      expect(done).toBe(true);
      expect(deleteTransaction).toHaveBeenCalledTimes(1);
    });

    it('waits for nothing when no delete waits or runs', async () => {
      let done = false;
      void service.flushBeforeSignOut().then(() => (done = true));
      await settle();

      expect(done).toBe(true);
      expect(deleteTransaction).not.toHaveBeenCalled();
    });

    it('makes real a delete confirmed while it waits, and waits for that one too', async () => {
      const finishes = new Map<string, () => void>();
      deleteTransaction.and.callFake(id => new Promise<void>(resolve => finishes.set(id, resolve)));
      deferred(coffee);

      let done = false;
      void service.flushBeforeSignOut().then(() => (done = true));
      await settle();
      expect(deleteTransaction).toHaveBeenCalledOnceWith(coffee.id);

      const { outcome } = deferred(rent);
      finishes.get(coffee.id)!();
      await settle();
      expect(deleteTransaction).withContext('the row deleted during the wait').toHaveBeenCalledWith(rent.id);
      expect(done).withContext('while that delete runs').toBe(false);

      finishes.get(rent.id)!();
      await settle();
      expect(done).toBe(true);
      await expectAsync(outcome).toBeResolvedTo('deleted');
    });

    it('waits SIGN_OUT_WAIT_MS at most in all, for a delete confirmed while it waits too', async () => {
      const finishes = new Map<string, () => void>();
      deleteTransaction.and.callFake(id => new Promise<void>(resolve => finishes.set(id, resolve)));
      deferred(coffee);

      let done = false;
      void service.flushBeforeSignOut().then(() => (done = true));
      await settle();
      jasmine.clock().tick(1000);
      deferred(rent);
      finishes.get(coffee.id)!();
      await settle();
      expect(deleteTransaction).toHaveBeenCalledWith(rent.id);

      jasmine.clock().tick(SIGN_OUT_WAIT_MS - 1000 - 1);
      await settle();
      expect(done).withContext('just before the wait runs out').toBe(false);

      jasmine.clock().tick(1);
      await settle();
      expect(done).withContext('the wait counted from the sign-out, not from the later delete').toBe(true);
    });
  });

  it('opens no second notice for a row already on its way, and hands back the same outcome', async () => {
    let finish!: () => void;
    deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
    const first = service.defer(coffee);

    expect(service.defer(coffee)).toBe(first);
    void service.flush();
    expect(service.defer(coffee)).withContext('while its delete runs').toBe(first);

    expect(withAction).toHaveBeenCalledTimes(1);
    finish();
    await expectAsync(first).toBeResolvedTo('deleted');
    expect(deleteTransaction).toHaveBeenCalledTimes(1);
  });

  describe('kept on the device until it settles', () => {
    const LOCK = 'pending-delete:user-1:txn-coffee';
    const kept = () => readKeptDeletes('user-1').map(record => record.id);

    it('keeps a confirmed delete under its account\'s key, with its slots, type and category, until it settles', async () => {
      let finish!: () => void;
      deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
      const groceries = createTransaction({
        id: 'txn-groceries',
        description: 'Groceries',
        type: 'expense',
        categoryId: 'food',
        receiptUrls: ['https://receipts/0', '', 'https://receipts/2']
      });
      const record: KeptDelete = { id: 'txn-groceries', slots: [0, 2], type: 'expense', categoryId: 'food' };

      service.defer(groceries);

      expect(readKeptDeletes('user-1')).withContext('the moment it is confirmed').toEqual([record]);
      expect(readKeptDeletes('user-2')).withContext('another account\'s').toEqual([]);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();
      expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-groceries');
      expect(readKeptDeletes('user-1')).withContext('while its delete runs').toEqual([record]);

      finish();
      await settle();
      expect(readKeptDeletes('user-1')).withContext('once it is made').toEqual([]);
    });

    it('forgets it on Undo, once made and once failed, but keeps it when signed out', async () => {
      spyOn(console, 'error');

      const undone = deferred(coffee);
      expect(kept()).toEqual(['txn-coffee']);
      notices[0].press();
      await expectAsync(undone.outcome).toBeResolvedTo('undone');
      expect(kept()).withContext('taken back').toEqual([]);

      const made = deferred(rent);
      expect(kept()).toEqual(['txn-rent']);
      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(made.outcome).toBeResolvedTo('deleted');
      expect(kept()).withContext('made').toEqual([]);

      deleteTransaction.and.rejectWith(new Error('permission-denied'));
      const failed = deferred(createTransaction({ id: 'txn-tea', description: 'Tea' }));
      expect(kept()).toEqual(['txn-tea']);
      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(failed.outcome).toBeResolvedTo('failed');
      expect(kept()).withContext('failed, its row back on screen').toEqual([]);

      spyOn(console, 'warn');
      deleteTransaction.and.rejectWith(new DeleteLandedError('txn-jam', { cause: new Error('unavailable') }));
      const owed = deferred(createTransaction({ id: 'txn-jam', description: 'Jam' }));
      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(owed.outcome).toBeResolvedTo('deleted');
      expect(kept()).withContext('made, its budget still owed').toEqual(['txn-jam']);

      const signedOut = deferred(createTransaction({ id: 'txn-bread', description: 'Bread' }));
      userId.set(null);
      await service.flush();
      await expectAsync(signedOut.outcome).toBeResolvedTo('signed-out');
      expect(kept()).withContext('signed out, for that account\'s next start').toEqual(['txn-jam', 'txn-bread']);
    });

    it('keeps a delete still running at sign-out for that account\'s next start', async () => {
      deleteTransaction.and.returnValue(new Promise<void>(() => undefined));
      const { landed } = deferred(coffee);

      let done = false;
      void service.flushBeforeSignOut().then(() => (done = true));
      jasmine.clock().tick(SIGN_OUT_WAIT_MS);
      await settle();
      expect(done).withContext('the sign-out waited all it may').toBe(true);
      userId.set(null);
      await settle();

      expect(landed()).withContext('the delete has not settled').toBeNull();
      expect(readKeptDeletes('user-1')).toEqual([
        { id: 'txn-coffee', slots: [], type: coffee.type, categoryId: coffee.categoryId }
      ]);
      expect(locks.held()).withContext('its lock, held while it runs').toEqual([LOCK]);
    });

    it('keeps a delete whose account was signed out elsewhere, for that account\'s next start', async () => {
      deleteTransaction.and.rejectWith(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
      const { outcome } = deferred(coffee);
      await settle();
      stillSignedInAs.and.returnValue(false);

      await service.flush();

      await expectAsync(outcome).withContext('the hide-time flush, as the page reloads').toBeResolvedTo('signed-out');
      expect(deleteTransaction).withContext('a write the next session\'s rules refuse, never sent').not.toHaveBeenCalled();
      expect(kept()).withContext('for that account\'s next signed-in start on this device').toEqual(['txn-coffee']);
      expect(locks.held()).withContext('its lock, let go').toEqual([]);
      await settle();
      expect(notificationError).withContext('no failure told on a page about to reload').not.toHaveBeenCalled();
    });

    it('holds the row\'s lock from confirm until its delete settles', async () => {
      let finish!: () => void;
      deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));

      service.defer(coffee);
      expect(locks.requests.map(request => request.name)).withContext('asked for as it is confirmed').toEqual([LOCK]);
      await settle();
      expect(locks.held()).toEqual([LOCK]);

      jasmine.clock().tick(UNDO_WINDOW_MS - 1);
      await settle();
      expect(locks.held()).withContext('inside the window').toEqual([LOCK]);

      jasmine.clock().tick(1);
      await settle();
      expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
      expect(locks.held()).withContext('while its delete runs').toEqual([LOCK]);

      finish();
      await settle();
      expect(locks.held()).withContext('once it is made').toEqual([]);
      expect(locks.requests.length).withContext('one request for the row').toBe(1);
    });

    it('says it holds a row from its defer until its outcome lands, its delete on its way included', async () => {
      let finish!: () => void;
      deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
      expect(service.holds('txn-coffee')).withContext('before it is confirmed').toBeFalse();

      const { outcome } = deferred(coffee);
      expect(service.holds('txn-coffee')).withContext('its window running').toBeTrue();
      expect(service.holds('txn-rent')).withContext('another row').toBeFalse();

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();
      expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
      expect(service.holds('txn-coffee')).withContext('its delete on its way').toBeTrue();

      finish();
      await expectAsync(outcome).toBeResolvedTo('deleted');
      expect(service.holds('txn-coffee')).withContext('once it is made').toBeFalse();

      const undone = deferred(rent);
      notices[1].press();
      await expectAsync(undone.outcome).toBeResolvedTo('undone');
      expect(service.holds('txn-rent')).withContext('taken back').toBeFalse();
    });

    it('lets go of the row\'s lock on Undo, on a failed delete and when its account has gone', async () => {
      spyOn(console, 'error');

      deferred(coffee);
      await settle();
      expect(locks.held()).toEqual([LOCK]);
      notices[0].press();
      await settle();
      expect(locks.held()).withContext('taken back').toEqual([]);

      deleteTransaction.and.rejectWith(new Error('permission-denied'));
      deferred(rent);
      await settle();
      expect(locks.held()).toEqual(['pending-delete:user-1:txn-rent']);
      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();
      expect(locks.held()).withContext('failed').toEqual([]);

      deferred(createTransaction({ id: 'txn-bread', description: 'Bread' }));
      await settle();
      userId.set(null);
      await service.flush();
      await settle();
      expect(locks.held()).withContext('nobody signed in').toEqual([]);
      expect(kept()).withContext('the record, kept all the same').toEqual(['txn-bread']);
    });

    it('keeps the delete and makes it at the window\'s end where the browser has no Web Locks', async () => {
      build(null);

      const { outcome } = deferred(coffee);
      expect(kept()).toEqual(['txn-coffee']);
      expect(notices.length).withContext('its Undo notice').toBe(1);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(outcome).toBeResolvedTo('deleted');
      expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
      expect(kept()).toEqual([]);
    });

    it('makes the delete at the window\'s end when its lock is refused, and leaves no rejection uncaught', async () => {
      const consoleError = spyOn(console, 'error');
      locks.answer = 'refuse';

      const { outcome } = deferred(coffee);
      await nextTask();
      expect(locks.requests.map(request => request.state)).toEqual(['refused']);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(outcome).toBeResolvedTo('deleted');
      expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
      expect(kept()).toEqual([]);
      await nextTask();
      expect(consoleError).withContext('nothing reported as uncaught').not.toHaveBeenCalled();
    });

    it('opens the notice and makes the delete at the window\'s end when asking for its lock throws at once', async () => {
      const consoleError = spyOn(console, 'error');
      build({
        request: () => {
          throw new DOMException('The lock manager is gone.', 'InvalidStateError');
        }
      } as unknown as LockManager);

      const { outcome } = deferred(coffee);
      expect(notices.length).withContext('its Undo notice').toBe(1);
      expect(kept()).toEqual(['txn-coffee']);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(outcome).toBeResolvedTo('deleted');
      expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
      expect(kept()).toEqual([]);
      await nextTask();
      expect(consoleError).withContext('nothing reported as uncaught').not.toHaveBeenCalled();
    });

    it('takes its request for the lock back once its delete has settled while another holder kept the lock, so nothing stays queued behind that holder (#621)', async () => {
      const consoleError = spyOn(console, 'error');
      locks.answer = 'wait';

      const { outcome } = deferred(coffee);
      await settle();
      expect(locks.requests.map(request => request.state)).withContext('another holder has it').toEqual(['waiting']);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(outcome).toBeResolvedTo('deleted');
      await settle();

      expect(locks.requests.map(request => request.state)).withContext('the request, once the delete is made').toEqual(['aborted']);
      locks.grantWaiting();
      await settle();
      expect(locks.held()).withContext('a lock granted to a delete long settled').toEqual([]);
      await nextTask();
      expect(consoleError).withContext('the aborted request, reported as uncaught').not.toHaveBeenCalled();
    });

    it('takes its request back on Undo too, and leaves a lock it was granted to its delete', async () => {
      locks.answer = 'wait';
      deferred(coffee);
      await settle();
      notices[0].press();
      await settle();
      expect(locks.requests.map(request => request.state)).withContext('taken back while it waited for the lock').toEqual(['aborted']);

      locks.answer = 'grant';
      deferred(rent);
      await settle();
      expect(locks.held()).withContext('a lock granted, its delete waiting').toEqual(['pending-delete:user-1:txn-rent']);
      expect((locks.requests[1].options.signal as AbortSignal).aborted).withContext('its signal, while the delete waits').toBeFalse();
    });

    it('makes the delete at the window\'s end while another holder keeps the lock, and lets go of one granted late at once, under a manager that reads no signal', async () => {
      locks.answer = 'wait';
      locks.heedsSignal = false;

      const { outcome } = deferred(coffee);
      await settle();
      expect(locks.requests.map(request => request.state)).withContext('another holder has it').toEqual(['waiting']);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await expectAsync(outcome).toBeResolvedTo('deleted');
      expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');

      locks.grantWaiting();
      await settle();
      expect(locks.requests.map(request => request.state)).withContext('granted after it settled').toEqual(['released']);
    });

    it('lets go of the row\'s lock when the app goes, and keeps the delete for the next start', async () => {
      deferred(coffee);
      await settle();
      expect(locks.held()).toEqual([LOCK]);

      TestBed.resetTestingModule();
      await settle();

      expect(locks.held()).toEqual([]);
      expect(kept()).toEqual(['txn-coffee']);
    });

    it('opens the notice and makes the delete when the device storage is refused or full', async () => {
      spyOn(Storage.prototype, 'getItem').and.throwError('SecurityError');
      const setItem = spyOn(Storage.prototype, 'setItem').and.throwError('QuotaExceededError');
      const removeItem = spyOn(Storage.prototype, 'removeItem').and.throwError('SecurityError');

      const { outcome } = deferred(coffee);
      expect(notices.length).withContext('its Undo notice').toBe(1);
      jasmine.clock().tick(UNDO_WINDOW_MS);

      await expectAsync(outcome).toBeResolvedTo('deleted');
      expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
      setItem.and.callThrough();
      removeItem.and.callThrough();
    });

    it('keeps one record and asks for one lock for a row deferred again on its way, and fresh ones once it has settled', async () => {
      let finish!: () => void;
      deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
      const first = service.defer(coffee);
      void service.flush();
      expect(service.defer({ ...coffee, categoryId: 'drinks' })).toBe(first);

      expect(readKeptDeletes('user-1').map(record => record.categoryId)).toEqual([coffee.categoryId]);
      expect(locks.requests.length).toBe(1);
      finish();
      await expectAsync(first).toBeResolvedTo('deleted');

      deferred({ ...coffee, categoryId: 'drinks' });
      expect(readKeptDeletes('user-1').map(record => record.categoryId)).withContext('confirmed again').toEqual(['drinks']);
      expect(locks.requests.length).toBe(2);
      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();
    });

    it('holds the row\'s lock in the browser\'s own Web Locks until its delete settles', async () => {
      build(navigator.locks);
      const row = createTransaction({ id: 'txn-browser-lock', description: 'Stamps' });
      const held = async () =>
        ((await navigator.locks.query()).held ?? []).some(lock => lock.name === 'pending-delete:user-1:txn-browser-lock');
      const heldBy = async (want: boolean) => {
        for (let task = 0; task < 20 && (await held()) !== want; task++) await nextTask();
        return held();
      };

      const { outcome } = deferred(row);
      expect(await heldBy(true)).withContext('granted').toBeTrue();
      for (let task = 0; task < 5; task++) await nextTask();
      expect(await held()).withContext('a few tasks later, with its Undo still up').toBeTrue();

      notices[0].press();
      await expectAsync(outcome).toBeResolvedTo('undone');
      expect(await heldBy(false)).withContext('taken back').toBeFalse();
    });

    it('leaves nothing queued in the browser\'s own Web Locks for a row another holder keeps, once its delete is taken back', async () => {
      build(navigator.locks);
      const row = createTransaction({ id: 'txn-browser-queued', description: 'Stamps' });
      const name = 'pending-delete:user-1:txn-browser-queued';
      let letGo!: () => void;
      let granted!: () => void;
      const taken = new Promise<void>(resolve => (granted = resolve));
      const other = navigator.locks.request(name, () => {
        granted();
        return new Promise<void>(resolve => (letGo = resolve));
      });
      await taken;
      const queued = async () => ((await navigator.locks.query()).pending ?? []).some(lock => lock.name === name);
      const queuedBy = async (want: boolean) => {
        for (let task = 0; task < 20 && (await queued()) !== want; task++) await nextTask();
        return queued();
      };

      const { outcome } = deferred(row);
      expect(await queuedBy(true)).withContext('queued behind the other holder').toBeTrue();

      notices[0].press();
      await expectAsync(outcome).toBeResolvedTo('undone');
      expect(await queuedBy(false)).withContext('once taken back').toBeFalse();
      letGo();
      await other;
    });
  });

  describe('a row whose kept delete the resume makes real under its Undo (#621)', () => {
    const kept = () => readKeptDeletes('user-1');
    const restored = t('transactions.restored', { description: '「Coffee」' });
    const tooLate = t('transactions.undoTooLate', { description: '「Coffee」' });
    let land: () => void;
    let fail: (error: Error) => void;
    let made: Promise<void>;

    beforeEach(() => {
      made = new Promise<void>((resolve, reject) => {
        land = resolve;
        fail = reject;
      });
    });

    it('does not say the row was restored when Undo is pressed after that delete landed: it ends as too late, and an error notice says the Undo came too late', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      land();
      await settle();

      notices[0].press();

      await expectAsync(outcome).toBeResolvedTo('too-late');
      await settle();
      expect(announce).withContext('announced as restored, the row gone').not.toHaveBeenCalledWith(restored, 'polite');
      expect(notificationError).toHaveBeenCalledOnceWith(tooLate);
      expect(deleteTransaction).withContext('a delete of the page\'s own').not.toHaveBeenCalled();
      expect(kept()).withContext('the record, the delete made').toEqual([]);
      expect(locks.held()).toEqual([]);
    });

    it('waits for a delete still running when Undo is pressed, and says which way it went', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome, landed } = deferred(coffee);

      notices[0].press();
      await settle();

      expect(notices[0].dismissCalls).withContext('the Undo notice, taken down at the press').toBe(1);
      expect(landed()).withContext('settled before the resume\'s delete has').toBeNull();
      expect(announce).not.toHaveBeenCalledWith(restored, 'polite');
      expect(service.holds('txn-coffee')).withContext('still this page\'s to settle').toBeTrue();

      land();
      await expectAsync(outcome).toBeResolvedTo('too-late');
      await settle();
      expect(notificationError).toHaveBeenCalledOnceWith(tooLate);
    });

    it('restores the row, and says so, when the resume\'s delete failed: the row still stands', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      notices[0].press();
      fail(new Error('permission-denied'));

      await expectAsync(outcome).toBeResolvedTo('undone');
      expect(announce).toHaveBeenCalledOnceWith(restored, 'polite');
      expect(notificationError).not.toHaveBeenCalled();
      expect(kept()).toEqual([]);
    });

    it('announces no row restored to another account signed in by the time the resume\'s delete has failed: the Undo stands, and its record goes', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      notices[0].press();
      userId.set('user-2');
      fail(new Error('permission-denied'));

      await expectAsync(outcome).toBeResolvedTo('signed-out');
      await settle();
      expect(announce).withContext('said to an account that never held the row').not.toHaveBeenCalledWith(restored, 'polite');
      expect(notificationError).not.toHaveBeenCalled();
      expect(kept()).withContext('the row its reader took back, left for no later start to delete').toEqual([]);
      expect(locks.held()).toEqual([]);
    });

    it('announces no row restored once nobody is signed in by the time the resume\'s delete has failed', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      notices[0].press();
      userId.set(null);
      fail(new Error('permission-denied'));

      await expectAsync(outcome).toBeResolvedTo('signed-out');
      expect(announce).not.toHaveBeenCalledWith(restored, 'polite');
      expect(kept()).toEqual([]);
    });

    it('announces no row restored once another tab signed out and the resume\'s delete was refused, the signal not yet moved: ends signed out, and its record goes', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      notices[0].press();
      stillSignedInAs.and.returnValue(false);
      fail(new Error('permission-denied'));

      await expectAsync(outcome).toBeResolvedTo('signed-out');
      await settle();
      expect(stillSignedInAs).withContext('the SDK\'s session, asked for the account the delete was asked for').toHaveBeenCalledWith('user-1');
      expect(announce).withContext('said under a session that is no longer the reader\'s').not.toHaveBeenCalledWith(restored, 'polite');
      expect(notificationError).not.toHaveBeenCalled();
      expect(kept()).withContext('the row its reader took back, left for no later start to delete').toEqual([]);
      expect(locks.held()).toEqual([]);
    });

    it('keeps the record marked landed when the resume\'s delete landed and left its budget owed', async () => {
      spyOn(console, 'warn');
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      fail(new DeleteLandedError('txn-coffee', { cause: new Error('unavailable') }));
      await settle();

      notices[0].press();

      await expectAsync(outcome).toBeResolvedTo('too-late');
      expect(kept().map(record => [record.id, record.landed])).withContext('for the next start to recalculate').toEqual([['txn-coffee', true]]);
      expect(announce).not.toHaveBeenCalledWith(restored, 'polite');
    });

    it('owed, then the window ends: sends no second delete and keeps the record marked landed, so a later start repairs the budget', async () => {
      spyOn(console, 'warn');
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      fail(new DeleteLandedError('txn-coffee', { cause: new Error('unavailable') }));
      await settle();

      jasmine.clock().tick(UNDO_WINDOW_MS);

      await expectAsync(outcome).toBeResolvedTo('deleted-before');
      expect(deleteTransaction).withContext('a second delete, over a row already gone').not.toHaveBeenCalled();
      expect(kept().map(record => [record.id, record.landed])).withContext('for the next start to recalculate').toEqual([['txn-coffee', true]]);
      expect(notificationError).not.toHaveBeenCalled();
      expect(locks.held()).toEqual([]);
    });

    it('made, then the window ends: sends no second delete and forgets the record', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      land();
      await settle();

      jasmine.clock().tick(UNDO_WINDOW_MS);

      await expectAsync(outcome).toBeResolvedTo('deleted-before');
      expect(deleteTransaction).not.toHaveBeenCalled();
      expect(kept()).toEqual([]);
    });

    it('made after the reader signed out, with the Undo pressed before: ends signed out and keeps the record for that account\'s next start', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      notices[0].press();
      userId.set(null);
      land();

      await expectAsync(outcome).toBeResolvedTo('signed-out');
      await settle();
      expect(notificationError).withContext('an Undo that came too late, said to nobody').not.toHaveBeenCalled();
      expect(announce).not.toHaveBeenCalledWith(restored, 'polite');
      expect(kept().map(record => record.id)).withContext('the record, kept').toEqual(['txn-coffee']);
      expect(locks.held()).toEqual([]);
    });

    it('made after another tab signed out, with the Undo pressed before and the signal not yet moved: ends signed out and keeps the record', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      notices[0].press();
      stillSignedInAs.and.returnValue(false);
      land();

      await expectAsync(outcome).toBeResolvedTo('signed-out');
      await settle();
      expect(stillSignedInAs).withContext('the SDK\'s session, asked for the account the delete was asked for').toHaveBeenCalledWith('user-1');
      expect(notificationError).withContext('an Undo that came too late, said to nobody').not.toHaveBeenCalled();
      expect(kept().map(record => record.id)).withContext('the record, kept').toEqual(['txn-coffee']);
      expect(locks.held()).toEqual([]);
    });

    it('made after the reader signed out, with the window ended before: ends signed out and keeps the record for that account\'s next start', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome } = deferred(coffee);
      jasmine.clock().tick(UNDO_WINDOW_MS);
      userId.set(null);
      land();

      await expectAsync(outcome).toBeResolvedTo('signed-out');
      expect(deleteTransaction).not.toHaveBeenCalled();
      expect(kept().map(record => record.id)).withContext('the record, kept').toEqual(['txn-coffee']);
      expect(locks.held()).toEqual([]);
    });

    describe('on a client that has shut down (#675)', () => {
      const keptNotice = t('transactions.deleteKeptReload', { description: '「Coffee」' });

      /** The client goes, and every delete from then on is refused as FirestoreService refuses it. */
      function clientGoes(): void {
        spyOn(console, 'warn');
        TestBed.inject(ClientGoneService).mark();
        deleteTransaction.and.rejectWith(new ClientShutDownError());
      }

      it('refused, then the window ends: the page\'s own delete is refused too and ends kept, its record left unmarked for the next start', async () => {
        service.finishingKept('txn-coffee', made);
        const { outcome } = deferred(coffee);
        clientGoes();
        fail(new ClientShutDownError());
        await settle();

        jasmine.clock().tick(UNDO_WINDOW_MS);

        await expectAsync(outcome).toBeResolvedTo('kept');
        await settle();
        expect(deleteTransaction).withContext('the row may still stand').toHaveBeenCalledOnceWith('txn-coffee');
        expect(kept().map(record => [record.id, record.landed])).withContext('a delete still to make').toEqual([['txn-coffee', undefined]]);
        expect(notificationInfo).toHaveBeenCalledOnceWith(keptNotice, { durationMs: NOTIFICATION_DURATION_MS.error });
        expect(notificationError).not.toHaveBeenCalled();
      });

      it('refused while the page\'s own delete waits for it: ends kept all the same', async () => {
        service.finishingKept('txn-coffee', made);
        const { outcome } = deferred(coffee);
        jasmine.clock().tick(UNDO_WINDOW_MS);
        clientGoes();
        fail(new ClientShutDownError());

        await expectAsync(outcome).toBeResolvedTo('kept');
        expect(kept().map(record => [record.id, record.landed])).toEqual([['txn-coffee', undefined]]);
      });

      for (const [when, pressFirst] of [['after', false], ['before', true]] as const) {
        it(`refused, with Undo pressed ${when}: the row is restored and its record goes, so no later start deletes it`, async () => {
          service.finishingKept('txn-coffee', made);
          const { outcome } = deferred(coffee);
          clientGoes();
          if (pressFirst) notices[0].press();
          fail(new ClientShutDownError());
          await settle();
          if (!pressFirst) notices[0].press();

          await expectAsync(outcome).toBeResolvedTo('undone');
          await settle();
          expect(announce).toHaveBeenCalledOnceWith(restored, 'polite');
          expect(kept()).withContext('a row its reader took back').toEqual([]);
          expect(deleteTransaction).not.toHaveBeenCalled();
          expect(notificationInfo).withContext('a delete kept, told of a row restored').not.toHaveBeenCalled();
        });
      }

      for (const [ending, act, ended] of [
        ['the window ends', () => jasmine.clock().tick(UNDO_WINDOW_MS), 'deleted-before'],
        ['Undo is pressed', () => notices[0].press(), 'too-late']
      ] as const) {
        it(`made, but for a budget step the shutdown refused, then ${ending}: ends ${ended} and never kept, its record marked landed`, async () => {
          service.finishingKept('txn-coffee', made);
          const { outcome } = deferred(coffee);
          clientGoes();
          fail(new DeleteLandedError('txn-coffee', { cause: new ClientShutDownError() }));
          await settle();

          act();

          await expectAsync(outcome).toBeResolvedTo(ended);
          await settle();
          expect(kept().map(record => [record.id, record.landed])).withContext('only the budget owed').toEqual([['txn-coffee', true]]);
          expect(deleteTransaction).withContext('a delete of a row already gone').not.toHaveBeenCalled();
          expect(notificationInfo).withContext('told that its delete is still to come').not.toHaveBeenCalled();
        });
      }
    });

    it('waits, at a flush, for the resume\'s delete still running, and deletes itself only when that one failed', async () => {
      service.finishingKept('txn-coffee', made);
      const { outcome, landed } = deferred(coffee);

      let flushed = false;
      void service.flush().then(() => (flushed = true));
      await settle();
      expect(deleteTransaction).withContext('while the resume\'s delete runs').not.toHaveBeenCalled();
      expect(flushed).withContext('a flush waits for it').toBeFalse();
      expect(landed()).toBeNull();

      fail(new Error('unavailable'));
      await expectAsync(outcome).toBeResolvedTo('deleted');
      await settle();
      expect(deleteTransaction).withContext('the row still stood').toHaveBeenCalledOnceWith('txn-coffee');
      expect(flushed).toBeTrue();
    });

    it('holds the too-late notice back while a later row\'s Undo is up, which it would take down', async () => {
      service.finishingKept('txn-coffee', made);
      const first = deferred(coffee);
      notices[0].press();
      deferred(rent);
      land();
      await expectAsync(first.outcome).toBeResolvedTo('too-late');
      await settle();

      expect(notificationError).withContext('over the next row\'s Undo').not.toHaveBeenCalled();

      notices[1].press();
      await settle();
      expect(notificationError).toHaveBeenCalledOnceWith(tooLate);
    });

    it('restores as ever a row confirmed after the resume\'s delete failed, and one the resume never touched', async () => {
      service.finishingKept('txn-coffee', made);
      fail(new Error('unavailable'));
      await settle();
      const again = deferred(coffee);
      notices[0].press();
      await expectAsync(again.outcome).toBeResolvedTo('undone');

      const other = deferred(rent);
      notices[1].press();
      await expectAsync(other.outcome).toBeResolvedTo('undone');
      expect(notificationError).not.toHaveBeenCalled();
    });

    it('forgets a delete the resume made with no Undo of this page over it, so a row of that id restored and confirmed later is taken back as any', async () => {
      service.finishingKept('txn-coffee', made);
      land();
      await settle();

      const { outcome } = deferred(coffee);
      notices[0].press();

      await expectAsync(outcome).toBeResolvedTo('undone');
      expect(announce).toHaveBeenCalledOnceWith(restored, 'polite');
    });
  });
});

describe("PendingDeleteService, under the real notices: a saved transaction's notice in the Undo's place", () => {
  let deleteTransaction: jasmine.Spy<(id: string) => Promise<void>>;

  beforeEach(() => {
    localStorage.removeItem(keptDeletesKey('user-1'));
    deleteTransaction = jasmine.createSpy('deleteTransaction').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        { provide: TransactionService, useValue: { deleteTransaction } },
        {
          provide: AuthService,
          useValue: { userId: signal<string | null>('user-1'), currentUser: signal<User | null>(null), stillSignedInAs: () => true },
        },
        { provide: AnnouncerService, useValue: { announce: jasmine.createSpy('announce') } },
        { provide: TranslationService, useValue: { t } },
        { provide: LOCK_MANAGER, useValue: null },
        provideNoMotion(),
      ],
    });
  });

  afterEach(async () => {
    TestBed.inject(MatSnackBar).dismiss();
    await nextTask();
    localStorage.removeItem(keptDeletesKey('user-1'));
  });

  const notices = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-snack-bar-container [matSnackBarLabel]'))
      .map(label => label.textContent?.trim() ?? '');

  /** Waits, a short while at most, for a condition the snack bar's hand-over settles. */
  async function until(done: () => boolean): Promise<void> {
    const deadline = Date.now() + 2000;
    while (!done() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
  }

  it('shows in place of the Undo, and the delete the Undo held is made final, never taken back', async () => {
    const service = TestBed.inject(PendingDeleteService);
    const outcome = service.defer(createTransaction({ id: 'txn-coffee', description: 'Coffee' }));
    await until(() => notices().length === 1);
    expect(deleteTransaction).withContext('while the Undo is up').not.toHaveBeenCalled();

    TestBed.inject(NotificationService).withAction('Added Lunch', 'View', { durationMs: 3000 });
    await until(() => deleteTransaction.calls.count() > 0);

    expect(deleteTransaction).toHaveBeenCalledOnceWith('txn-coffee');
    await expectAsync(outcome).toBeResolvedTo('deleted');
    await until(() => notices().length === 1 && notices()[0] === 'Added Lunch');
    expect(notices()).toEqual(['Added Lunch']);
    expect(service.undoWaiting()).withContext('nothing is left to take back').toBeFalse();
  });
});

/** How long the Undo stays, in the words each catalog's heard sentence should hold. */
const HEARD_LENGTHS = {
  en: { ten: 'for 10 seconds', thirty: 'for 30 seconds', twoMinutes: 'for 2 minutes', untilLeft: 'while this page is open and on screen' },
  ja: { ten: '10秒間', thirty: '30秒間', twoMinutes: '2分間', untilLeft: 'このページを開いて画面に表示している間' },
  tc: { ten: '10 秒內', thirty: '30 秒內', twoMinutes: '2 分鐘內', untilLeft: '此頁面保持開啟並顯示在螢幕上時' },
} as const;

/** What ends a timed window before its time, in the words each catalog's timed sentence should hold. */
const HEARD_ENDS_EARLY = {
  en: ['this page is closed or leaves the screen', 'another transaction is deleted', 'another notice takes its place'],
  ja: ['このページを閉じるか画面に表示されなくなったとき', '別の取引を削除したとき', '別の通知に置き換わったとき'],
  tc: ['關閉此頁面或頁面不再顯示在螢幕上', '刪除另一筆交易', '有其他通知取代此通知'],
} as const;

describe('PendingDeleteService, in each catalog', () => {
  beforeEach(() => jasmine.clock().install());
  afterEach(() => {
    jasmine.clock().uninstall();
    localStorage.removeItem(keptDeletesKey('user-1'));
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names the Undo and the row in what a screen reader hears, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const withAction = jasmine.createSpy('withAction').and.callFake(
        (message: string, action: string) => new FakeNotice(message, action)
      );
      TestBed.configureTestingModule({
        providers: [
          { provide: NotificationService, useValue: { withAction, error: jasmine.createSpy('error') } },
          { provide: TransactionService, useValue: { deleteTransaction: jasmine.createSpy('deleteTransaction').and.resolveTo() } },
          { provide: AuthService, useValue: { userId: signal<string | null>('user-1'), currentUser: signal<User | null>(null) } },
          { provide: AnnouncerService, useValue: { announce: jasmine.createSpy('announce') } },
          { provide: TranslationService, useValue: { t } },
        ],
      });

      TestBed.inject(PendingDeleteService).defer(createTransaction({ id: 'txn-coffee', description: 'Coffee' }));

      const [message, action, { announcement }] = withAction.calls.mostRecent().args;
      expect(action).toBe(t('common.undo'));
      expect(announcement).withContext('the spoken text names the button').toContain(t('common.undo'));
      expect(announcement).withContext('the spoken text names the row').toContain(quotedTransactionName('Coffee', t));
      expect(announcement).withContext('the spoken text says more than the shown message').not.toBe(message);
    });

    it(`names the Undo, its length and, for a timed window, what ends it sooner in what is heard, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const withAction = jasmine.createSpy('withAction').and.callFake(
        (message: string, action: string) => new FakeNotice(message, action)
      );
      const currentUser = signal<User | null>(null);
      TestBed.configureTestingModule({
        providers: [
          { provide: NotificationService, useValue: { withAction, error: jasmine.createSpy('error') } },
          { provide: TransactionService, useValue: { deleteTransaction: jasmine.createSpy('deleteTransaction').and.resolveTo() } },
          {
            provide: AuthService,
            useValue: { userId: signal<string | null>('user-1'), currentUser, stillSignedInAs: () => true },
          },
          { provide: AnnouncerService, useValue: { announce: jasmine.createSpy('announce') } },
          { provide: TranslationService, useValue: { t } },
        ],
      });
      const service = TestBed.inject(PendingDeleteService);
      const heard = (undoWindowSeconds: number): string => {
        currentUser.set({ id: 'user-1', preferences: { undoWindowSeconds } } as User);
        service.defer(createTransaction({ id: `txn-heard-${undoWindowSeconds}`, description: 'Coffee' }));
        return withAction.calls.mostRecent().args[2].announcement;
      };
      const words = HEARD_LENGTHS[locale];

      for (const [seconds, length] of [[10, words.ten], [30, words.thirty], [120, words.twoMinutes], [0, words.untilLeft]] as const) {
        const sentence = heard(seconds);
        expect(sentence).withContext(`${seconds}: the spoken text names the button`).toContain(t('common.undo'));
        expect(sentence).withContext(`${seconds}: the spoken text names the row`).toContain(quotedTransactionName('Coffee', t));
        expect(sentence).withContext(`${seconds}: the spoken text says how long the Undo stays`).toContain(length);
        for (const ending of HEARD_ENDS_EARLY[locale]) {
          if (seconds === 0) {
            expect(sentence).withContext('0: the untimed sentence, which has no time to end before').not.toContain(ending);
          } else {
            expect(sentence).withContext(`${seconds}: the timed sentence says what ends the window sooner`).toContain(ending);
          }
        }
      }
    });
  }
});
