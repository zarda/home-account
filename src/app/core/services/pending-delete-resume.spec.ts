import { TestBed } from '@angular/core/testing';
import { ErrorHandler, WritableSignal, signal } from '@angular/core';
import { PendingDeleteResume } from './pending-delete-resume';
import { PendingDeleteService, UNDO_WINDOW_MS } from './pending-delete.service';
import { LOCK_MANAGER, forgetKeptDelete, keepDelete, keptDeletesKey, markKeptDeleteLanded, pendingDeleteLockName, readKeptDeletes } from './pending-delete-store';
import { AuthService } from './auth.service';
import { AnnouncerService } from './announcer.service';
import { ClientGoneService } from './client-gone.service';
import { BudgetService } from './budget.service';
import { FirestoreService } from './firestore.service';
import { NotificationService } from './notification.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { StorageService } from './storage.service';
import { DeleteLandedError, TransactionService } from './transaction.service';
import { TranslationService } from './translation.service';
import { FakeNotice, createTransaction } from './testing';
import { Transaction } from '../../models';
import { ClientShutDownError } from '../utils/firebase-error.utils';

/** Lets every settled promise run its callbacks without moving the clock. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/**
 * Waits one real task, which the installed clock does not hold back: by then
 * the browser's Web Locks have answered a request made before it, and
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

/** Whether the browser's Web Locks hold `name`, read until it says `want` or twenty tasks have passed. */
async function heldInBrowser(name: string, want: boolean): Promise<boolean> {
  const held = async () => ((await navigator.locks.query()).held ?? []).some(lock => lock.name === name);
  for (let task = 0; task < 20 && (await held()) !== want; task++) await nextTask();
  return held();
}

/** One request the fake lock manager was handed, and where it stands. */
interface FakeLockRequest {
  readonly name: string;
  readonly options: LockOptions;
  state: 'waiting' | 'held' | 'released' | 'not available';
}

/**
 * A LockManager by shape, as one origin's tabs share it: a request is
 * granted once every earlier holder of its name has let go, and kept until
 * the promise its callback returned settles; one asked `ifAvailable` while
 * the name is held or asked for is handed null at once, as the browser's is.
 */
class FakeLocks {
  readonly requests: FakeLockRequest[] = [];
  private readonly tails = new Map<string, Promise<void>>();

  request(name: string, ...rest: unknown[]): Promise<unknown> {
    const callback = rest[rest.length - 1] as LockGrantedCallback<unknown>;
    const options = (rest.length > 1 ? rest[0] : {}) as LockOptions;
    const taken = this.requests.some(other => other.name === name && (other.state === 'waiting' || other.state === 'held'));
    const entry: FakeLockRequest = { name, options, state: 'waiting' };
    this.requests.push(entry);
    if (options.ifAvailable && taken) {
      entry.state = 'not available';
      return Promise.resolve().then(() => callback(null));
    }
    const granted = (this.tails.get(name) ?? Promise.resolve())
      .then(() => {
        entry.state = 'held';
        return callback({ name, mode: 'exclusive' } as Lock);
      })
      .finally(() => (entry.state = 'released'));
    this.tails.set(name, granted.then(() => undefined, () => undefined));
    return granted;
  }

  /** Holds `name` as another tab's page would, until the function handed back is called. */
  holdElsewhere(name: string): () => void {
    let letGo!: () => void;
    void this.request(name, () => new Promise<void>(resolve => (letGo = resolve)));
    return () => letGo();
  }

  /** The names of the locks held now. */
  held(): string[] {
    return this.requests.filter(request => request.state === 'held').map(request => request.name);
  }
}

describe('PendingDeleteResume', () => {
  const UID = 'resume-spec-account';
  const OTHER = 'resume-spec-other';

  let userId: WritableSignal<string | null>;
  let getDocument: jasmine.Spy<(path: string) => Promise<Transaction | null>>;
  let deleteTransaction: jasmine.Spy<(id: string) => Promise<void>>;
  let deleteReceiptSlots: jasmine.Spy<(uid: string, id: string, slots: number[]) => Promise<void>>;
  let invalidateCount: jasmine.Spy<() => void>;
  let recalculate: jasmine.Spy<(categoryId: string) => Promise<void>>;
  let withAction: jasmine.Spy;
  let notificationError: jasmine.Spy;
  let notificationInfo: jasmine.Spy;
  let announce: jasmine.Spy;
  let handleError: jasmine.Spy;
  let locks: FakeLocks;
  let resume: PendingDeleteResume;
  let pendingDeletes: PendingDeleteService;

  const kept = (uid = UID) => readKeptDeletes(uid).map(record => record.id);
  const rowPath = (id: string) => `users/${UID}/transactions/${id}`;
  const forgetKept = () => {
    for (const uid of [UID, OTHER]) localStorage.removeItem(keptDeletesKey(uid));
  };

  /** Builds the resume and the page's service over this describe's doubles and the lock manager given. */
  function build(lockManager: FakeLocks | LockManager | null): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { userId, stillSignedInAs: (uid: string) => userId() === uid, currentUser: () => null } },
        { provide: FirestoreService, useValue: { getDocument } },
        { provide: TransactionService, useValue: { deleteTransaction } },
        { provide: StorageService, useValue: { deleteReceiptSlots } },
        { provide: ReceiptQuotaService, useValue: { invalidateCount } },
        { provide: BudgetService, useValue: { recalculateBudgetsForCategory: recalculate } },
        { provide: NotificationService, useValue: { withAction, error: notificationError, info: notificationInfo } },
        { provide: AnnouncerService, useValue: { announce } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
        { provide: ErrorHandler, useValue: { handleError } },
        { provide: LOCK_MANAGER, useValue: lockManager },
      ],
    });
    resume = TestBed.inject(PendingDeleteResume);
    pendingDeletes = TestBed.inject(PendingDeleteService);
  }

  beforeEach(() => {
    forgetKept();
    userId = signal<string | null>(UID);
    getDocument = jasmine.createSpy('getDocument').and.resolveTo(null);
    deleteTransaction = jasmine.createSpy('deleteTransaction').and.resolveTo();
    deleteReceiptSlots = jasmine.createSpy('deleteReceiptSlots').and.resolveTo();
    invalidateCount = jasmine.createSpy('invalidateCount');
    recalculate = jasmine.createSpy('recalculateBudgetsForCategory').and.resolveTo();
    withAction = jasmine.createSpy('withAction').and.callFake((message: string, action: string) => new FakeNotice(message, action));
    notificationError = jasmine.createSpy('error');
    notificationInfo = jasmine.createSpy('info');
    announce = jasmine.createSpy('announce');
    handleError = jasmine.createSpy('handleError');
    locks = new FakeLocks();
    build(locks);
  });

  afterEach(() => forgetKept());

  const groceries = createTransaction({
    id: 'txn-groceries',
    description: 'Groceries',
    type: 'expense',
    categoryId: 'food',
    receiptUrls: ['https://receipts/0', '', 'https://receipts/2'],
  });

  it('deletes in full a kept row still stored', async () => {
    keepDelete(UID, groceries);
    getDocument.and.resolveTo(groceries);

    await resume.finishKeptDeletes(UID);

    expect(getDocument).toHaveBeenCalledOnceWith(rowPath('txn-groceries'));
    expect(deleteTransaction)
      .withContext('the whole delete: copies, goal back-out, receipts and budget')
      .toHaveBeenCalledOnceWith('txn-groceries');
    expect(deleteReceiptSlots).withContext('left to deleteTransaction').not.toHaveBeenCalled();
    expect(recalculate).withContext('left to deleteTransaction').not.toHaveBeenCalled();
    expect(kept()).withContext('the record, once the delete is made').toEqual([]);
    expect(withAction).withContext('no notice: the reader confirmed it').not.toHaveBeenCalled();
    expect(notificationError).not.toHaveBeenCalled();
    expect(announce).withContext('nothing announced').not.toHaveBeenCalled();
  });

  it('sweeps the kept slots, drops the cached quota and recalculates the category budget when the row is already gone', async () => {
    keepDelete(UID, groceries);
    getDocument.and.resolveTo(null);

    await resume.finishKeptDeletes(UID);

    expect(deleteTransaction).withContext('nothing left to delete').not.toHaveBeenCalled();
    expect(deleteReceiptSlots).toHaveBeenCalledOnceWith(UID, 'txn-groceries', [0, 2]);
    expect(invalidateCount).toHaveBeenCalledTimes(1);
    expect(recalculate).toHaveBeenCalledOnceWith('food');
    expect(kept()).toEqual([]);
    expect(withAction).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  it('finishes the next account\'s kept deletes while the finish of an account that signed out never settles', async () => {
    const theirs = createTransaction({ id: 'txn-theirs' });
    keepDelete(UID, groceries);
    keepDelete(OTHER, theirs);
    getDocument.and.callFake(path => Promise.resolve(path === rowPath(groceries.id) ? groceries : theirs));
    deleteTransaction.and.callFake(id => (id === groceries.id ? new Promise<void>(() => undefined) : Promise.resolve()));

    void resume.finishKeptDeletes(UID);
    await settle();
    expect(deleteTransaction)
      .withContext('a write still queued, which the SDK answers only once that account is signed in again')
      .toHaveBeenCalledOnceWith(groceries.id);

    userId.set(OTHER);
    let done = false;
    void resume.finishKeptDeletes(OTHER).then(() => (done = true));
    for (let round = 0; round < 5 && !done; round++) await settle();

    expect(done).withContext('not held back by the first account\'s finish').toBeTrue();
    expect(deleteTransaction).toHaveBeenCalledWith(theirs.id);
    expect(kept(OTHER)).toEqual([]);
    expect(kept()).withContext('the first account\'s, for its next sign-in').toEqual([groceries.id]);
  });

  it('leaves a record another tab\'s lock holds', async () => {
    keepDelete(UID, groceries);
    getDocument.and.resolveTo(groceries);
    const name = pendingDeleteLockName(UID, 'txn-groceries');
    const letGo = locks.holdElsewhere(name);
    await settle();

    await resume.finishKeptDeletes(UID);

    expect(locks.requests.filter(request => request.options.ifAvailable).map(request => [request.name, request.state]))
      .withContext('asked only if free, and refused')
      .toEqual([[name, 'not available']]);
    expect(getDocument).not.toHaveBeenCalled();
    expect(deleteTransaction).not.toHaveBeenCalled();
    expect(kept()).withContext('left for the tab that holds it').toEqual(['txn-groceries']);

    letGo();
    await settle();
    await resume.finishKeptDeletes(UID);

    expect(deleteTransaction).withContext('once that tab has let it go').toHaveBeenCalledOnceWith('txn-groceries');
    expect(kept()).toEqual([]);
  });

  it('leaves a record another tab holds in the browser\'s own Web Locks, without waiting for it', async () => {
    build(navigator.locks);
    const stamps = createTransaction({ id: 'txn-browser-held', description: 'Stamps' });
    keepDelete(UID, stamps);
    getDocument.and.resolveTo(stamps);
    const name = pendingDeleteLockName(UID, stamps.id);
    let letGo!: () => void;
    const elsewhere = navigator.locks.request(name, () => new Promise<void>(resolve => (letGo = resolve)));
    expect(await heldInBrowser(name, true)).withContext('held by the other tab').toBeTrue();

    let done = false;
    void resume.finishKeptDeletes(UID).then(() => (done = true));
    for (let trip = 0; trip < 20 && !done; trip++) {
      await navigator.locks.query();
      await nextTask();
    }

    expect(done).withContext('the finish does not wait for the lock, within twenty round trips to the browser\'s lock manager').toBeTrue();
    expect(getDocument).not.toHaveBeenCalled();
    expect(kept()).toEqual([stamps.id]);

    letGo();
    await elsewhere;
    await resume.finishKeptDeletes(UID);
    expect(deleteTransaction).withContext('once that tab has let it go').toHaveBeenCalledOnceWith(stamps.id);
    expect(kept()).toEqual([]);
  });

  it('holds the row\'s lock while it finishes the delete, and lets it go after', async () => {
    let finish!: () => void;
    deleteTransaction.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
    keepDelete(UID, groceries);
    getDocument.and.resolveTo(groceries);
    const name = pendingDeleteLockName(UID, groceries.id);

    const run = resume.finishKeptDeletes(UID);
    await settle();
    expect(deleteTransaction).toHaveBeenCalledOnceWith(groceries.id);
    expect(locks.held()).withContext('while its delete runs, so another tab\'s start leaves it').toEqual([name]);

    finish();
    await run;
    expect(locks.held()).withContext('once it is made').toEqual([]);
    expect(kept()).toEqual([]);
  });

  it('recalculates no budget for a kept income whose row is gone', async () => {
    keepDelete(UID, createTransaction({
      id: 'txn-salary',
      type: 'income',
      categoryId: 'employment_salary',
      receiptUrls: ['https://receipts/0'],
    }));

    await resume.finishKeptDeletes(UID);

    expect(deleteReceiptSlots).toHaveBeenCalledOnceWith(UID, 'txn-salary', [0]);
    expect(invalidateCount).toHaveBeenCalledTimes(1);
    expect(recalculate).withContext('no budget counts an income').not.toHaveBeenCalled();
    expect(kept()).toEqual([]);
  });

  it('finishes each kept delete once when a sign-in and a reconnect start it in one tick', async () => {
    const stored = createTransaction({ id: 'txn-stored', type: 'expense', categoryId: 'food' });
    const gone = createTransaction({ id: 'txn-gone', type: 'expense', categoryId: 'transport', receiptUrls: ['https://receipts/0'] });
    const managers: [string, FakeLocks | null][] = [['with Web Locks', new FakeLocks()], ['with none', null]];
    for (const [label, lockManager] of managers) {
      build(lockManager);
      keepDelete(UID, stored);
      keepDelete(UID, gone);
      getDocument.and.callFake(path => Promise.resolve(path === rowPath(stored.id) ? stored : null));
      for (const spy of [getDocument, deleteTransaction, deleteReceiptSlots, invalidateCount, recalculate]) spy.calls.reset();

      await Promise.all([resume.finishKeptDeletes(UID), resume.finishKeptDeletes(UID)]);

      expect(deleteTransaction.calls.allArgs()).withContext(`${label}: the row still stored`).toEqual([[stored.id]]);
      expect(deleteReceiptSlots.calls.allArgs()).withContext(`${label}: the slots swept`).toEqual([[UID, gone.id, [0]]]);
      expect(recalculate.calls.allArgs()).withContext(`${label}: the budget recalculated`).toEqual([['transport']]);
      expect(kept()).withContext(label).toEqual([]);
    }
  });

  it('leaves a record another tab finished after this start read the list', async () => {
    const stored = createTransaction({ id: 'txn-stored' });
    keepDelete(UID, stored);
    keepDelete(UID, groceries);
    getDocument.and.resolveTo(stored);
    deleteTransaction.and.callFake(async () => forgetKeptDelete(UID, groceries.id));

    await resume.finishKeptDeletes(UID);

    expect(getDocument.calls.allArgs()).withContext('read afresh under its lock, and gone').toEqual([[rowPath(stored.id)]]);
    expect(deleteTransaction.calls.allArgs()).toEqual([[stored.id]]);
    expect(deleteReceiptSlots).not.toHaveBeenCalled();
    expect(recalculate).not.toHaveBeenCalled();
  });

  it('finishes nothing for an account no longer signed in, nor another account\'s, and keeps the record of one that left mid-finish', async () => {
    const theirs = createTransaction({ id: 'txn-theirs' });
    keepDelete(UID, groceries);
    keepDelete(OTHER, theirs);

    userId.set(OTHER);
    await resume.finishKeptDeletes(UID);
    expect(getDocument).withContext('another account signed in').not.toHaveBeenCalled();
    expect(kept()).toEqual([groceries.id]);

    userId.set(UID);
    getDocument.and.callFake(() => {
      userId.set(null);
      return Promise.resolve(groceries);
    });
    await resume.finishKeptDeletes(UID);
    expect(deleteTransaction).withContext('signed out while its row was read').not.toHaveBeenCalled();
    expect(kept()).toEqual([groceries.id]);

    userId.set(UID);
    getDocument.and.resolveTo(null);
    deleteReceiptSlots.and.callFake(async () => userId.set(null));
    await resume.finishKeptDeletes(UID);
    expect(deleteReceiptSlots).toHaveBeenCalledTimes(1);
    expect(kept()).withContext('signed out while its receipts were swept: run again at its next start').toEqual([groceries.id]);

    expect(kept(OTHER)).withContext('another account\'s, never read').toEqual([theirs.id]);
  });

  it('keeps the record of a step that fails for the next start, finishes the rest, and lets nothing reach the reader or the error handler', async () => {
    const warn = spyOn(console, 'warn');
    const consoleError = spyOn(console, 'error');
    const unread = createTransaction({ id: 'txn-unread' });
    const unbudgeted = createTransaction({ id: 'txn-unbudgeted', type: 'expense', categoryId: 'food' });
    const stored = createTransaction({ id: 'txn-stored' });
    for (const row of [unread, unbudgeted, stored]) keepDelete(UID, row);
    const offline = Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' });
    getDocument.and.callFake(path => {
      if (path === rowPath(unread.id)) return Promise.reject(offline);
      return Promise.resolve(path === rowPath(stored.id) ? stored : null);
    });
    recalculate.and.rejectWith(new Error('permission-denied'));

    await expectAsync(resume.finishKeptDeletes(UID)).toBeResolved();

    expect(deleteTransaction).withContext('the rest, finished').toHaveBeenCalledOnceWith(stored.id);
    expect(kept()).withContext('the two that failed, for the next start').toEqual([unread.id, unbudgeted.id]);
    expect(warn.calls.allArgs().map(args => [String(args[0]).startsWith('[PendingDeleteResume]'), String(args[1])]))
      .toEqual([[true, `Error: ${offline.message}`], [true, 'Error: permission-denied']]);
    await nextTask();
    expect(handleError).not.toHaveBeenCalled();
    expect(consoleError).withContext('nothing reported as uncaught').not.toHaveBeenCalled();
    expect(withAction).not.toHaveBeenCalled();
    expect(notificationError).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();

    getDocument.and.resolveTo(null);
    recalculate.and.resolveTo();
    await resume.finishKeptDeletes(UID);
    expect(kept()).withContext('at the next start').toEqual([]);
  });

  for (const { stands, row } of [
    { stands: 'is gone', row: null },
    { stands: 'stands again, as a restored backup leaves it', row: groceries }
  ]) {
    it(`recounts, recalculates and forgets a landed delete, and deletes and sweeps nothing, when its row ${stands}`, async () => {
      keepDelete(UID, groceries);
      markKeptDeleteLanded(UID, groceries.id);
      getDocument.and.resolveTo(row);

      await resume.finishKeptDeletes(UID);

      expect(deleteTransaction).withContext('a landed record is never an instruction to delete').not.toHaveBeenCalled();
      expect(deleteReceiptSlots).withContext('swept by the delete itself, before its budget step').not.toHaveBeenCalled();
      expect(invalidateCount).toHaveBeenCalledTimes(1);
      expect(recalculate).toHaveBeenCalledOnceWith('food');
      expect(kept()).toEqual([]);
      expect(withAction).not.toHaveBeenCalled();
      expect(notificationError).not.toHaveBeenCalled();
      expect(announce).not.toHaveBeenCalled();
    });
  }

  it('leaves the receipt slots of a row standing again under a landed record\'s id alone, since a new image may hold a kept slot number', async () => {
    const restored = createTransaction({ ...groceries, receiptUrls: ['https://receipts/new-0'] });
    const stored = new Set([0]);
    deleteReceiptSlots.and.callFake(async (_uid, _id, slots) => slots.forEach(slot => stored.delete(slot)));
    keepDelete(UID, groceries);
    markKeptDeleteLanded(UID, groceries.id);
    expect(readKeptDeletes(UID)[0].slots).withContext('the kept slots, the new image\'s number among them').toContain(0);
    getDocument.and.resolveTo(restored);

    await resume.finishKeptDeletes(UID);

    expect([...stored]).withContext('the image attached since the restore').toEqual([0]);
    expect(kept()).withContext('the debt, settled all the same').toEqual([]);
  });

  it('marks a record landed when only the budget step of its own delete fails, tells nobody, and recalculates without deleting at the next start', async () => {
    const warn = spyOn(console, 'warn');
    const consoleError = spyOn(console, 'error');
    keepDelete(UID, groceries);
    getDocument.and.resolveTo(groceries);
    const landedError = new DeleteLandedError(groceries.id, { cause: new Error('unavailable') });
    deleteTransaction.and.rejectWith(landedError);

    await expectAsync(resume.finishKeptDeletes(UID)).toBeResolved();

    expect(readKeptDeletes(UID)).toEqual([
      { id: groceries.id, slots: [0, 2], type: 'expense', categoryId: 'food', landed: true }
    ]);
    expect(warn).toHaveBeenCalledOnceWith(jasmine.stringMatching(/^\[PendingDeleteResume\]/), landedError);
    await nextTask();
    expect(handleError).not.toHaveBeenCalled();
    expect(consoleError).withContext('nothing reported as uncaught').not.toHaveBeenCalled();
    expect(withAction).not.toHaveBeenCalled();
    expect(notificationError).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();

    await resume.finishKeptDeletes(UID);

    expect(deleteTransaction).withContext('the row, standing again, is not deleted twice').toHaveBeenCalledTimes(1);
    expect(recalculate).toHaveBeenCalledOnceWith('food');
    expect(kept()).toEqual([]);
  });

  it('marks the record of the account that asked for a landed delete when another has signed in by the time its budget step fails, and forgets nothing', async () => {
    spyOn(console, 'warn');
    const theirs = createTransaction({ id: 'txn-theirs', type: 'expense', categoryId: 'transport' });
    keepDelete(UID, groceries);
    keepDelete(OTHER, theirs);
    getDocument.and.resolveTo(groceries);
    deleteTransaction.and.callFake(async id => {
      userId.set(OTHER);
      throw new DeleteLandedError(id, { cause: new Error('unavailable') });
    });

    await resume.finishKeptDeletes(UID);

    expect(deleteTransaction).toHaveBeenCalledOnceWith(groceries.id);
    expect(readKeptDeletes(UID)).withContext('for its own next start, never a delete again').toEqual([
      { id: groceries.id, slots: [0, 2], type: 'expense', categoryId: 'food', landed: true }
    ]);
    expect(readKeptDeletes(OTHER)).withContext('the account signed in now, its record as it was').toEqual([
      { id: theirs.id, slots: [], type: 'expense', categoryId: 'transport' }
    ]);
  });

  it('keeps the record on a client known gone, and makes the delete at the start after the reload (#675)', async () => {
    spyOn(console, 'warn');
    keepDelete(UID, groceries);
    getDocument.and.rejectWith(new ClientShutDownError());

    await resume.finishKeptDeletes(UID);
    expect(readKeptDeletes(UID)).toEqual([{ id: groceries.id, slots: [0, 2], type: 'expense', categoryId: 'food' }]);
    expect(deleteTransaction).not.toHaveBeenCalled();

    build(locks);
    getDocument.and.resolveTo(groceries);
    await resume.finishKeptDeletes(UID);
    expect(deleteTransaction).toHaveBeenCalledOnceWith(groceries.id);
    expect(kept()).toEqual([]);
  });

  it('leaves a record unmarked when its own delete is refused before the commit', async () => {
    spyOn(console, 'warn');
    keepDelete(UID, groceries);
    getDocument.and.resolveTo(groceries);
    deleteTransaction.and.rejectWith(new Error('permission-denied'));

    await resume.finishKeptDeletes(UID);

    expect(readKeptDeletes(UID)).toEqual([{ id: groceries.id, slots: [0, 2], type: 'expense', categoryId: 'food' }]);
  });

  it('marks a record landed once its row is found gone and its slots are swept, so a row standing again after a failed recalculation is not deleted', async () => {
    spyOn(console, 'warn');
    keepDelete(UID, groceries);
    getDocument.and.resolveTo(null);
    recalculate.and.rejectWith(new Error('unavailable'));
    const markedAtSweep: (boolean | undefined)[] = [];
    deleteReceiptSlots.and.callFake(async () => {
      markedAtSweep.push(readKeptDeletes(UID)[0].landed);
    });

    await resume.finishKeptDeletes(UID);

    expect(readKeptDeletes(UID)).withContext('the budget still owed, the delete made').toEqual([
      { id: groceries.id, slots: [0, 2], type: 'expense', categoryId: 'food', landed: true }
    ]);
    expect(deleteReceiptSlots).toHaveBeenCalledOnceWith(UID, groceries.id, [0, 2]);
    expect(markedAtSweep).withContext('not marked while its slots are swept').toEqual([undefined]);

    getDocument.and.resolveTo(groceries);
    recalculate.calls.reset();
    recalculate.and.resolveTo();
    await resume.finishKeptDeletes(UID);

    expect(deleteTransaction).withContext('the row standing again, as a restored backup leaves it').not.toHaveBeenCalled();
    expect(deleteReceiptSlots).withContext('swept once, never again').toHaveBeenCalledTimes(1);
    expect(recalculate).toHaveBeenCalledOnceWith('food');
    expect(kept()).toEqual([]);
  });

  describe('beside a delete its page still waits on', () => {
    beforeEach(() => jasmine.clock().install());
    afterEach(() => jasmine.clock().uninstall());

    it('leaves to its page a row confirmed again while the finish reads it, so its Undo takes the delete back', async () => {
      keepDelete(UID, groceries);
      getDocument.and.callFake(() => {
        pendingDeletes.defer(groceries);
        return Promise.resolve(groceries);
      });

      await resume.finishKeptDeletes(UID);

      expect(getDocument).toHaveBeenCalledTimes(1);
      expect(deleteTransaction).withContext('left to the page whose Undo is up').not.toHaveBeenCalled();
      expect(kept()).withContext('the page\'s own record').toEqual([groceries.id]);

      (withAction.calls.mostRecent().returnValue as FakeNotice).press();
      await settle();
      expect(deleteTransaction).withContext('taken back').not.toHaveBeenCalled();
      expect(kept()).toEqual([]);
    });

    it('keeps for its page the record of a row confirmed again while the finish deletes it', async () => {
      keepDelete(UID, groceries);
      getDocument.and.resolveTo(groceries);
      deleteTransaction.and.callFake(async () => {
        if (!pendingDeletes.holds(groceries.id)) pendingDeletes.defer(groceries);
      });

      await resume.finishKeptDeletes(UID);

      expect(deleteTransaction).toHaveBeenCalledTimes(1);
      expect(kept()).withContext('the page\'s record, while its Undo is up').toEqual([groceries.id]);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();
      expect(deleteTransaction).withContext('no second delete at the page\'s window\'s end, the row gone').toHaveBeenCalledTimes(1);
      expect(kept()).toEqual([]);
    });

    it('leaves unmarked the record of a row its page confirmed again before the finish\'s own delete landed with its budget owed', async () => {
      spyOn(console, 'warn');
      keepDelete(UID, groceries);
      getDocument.and.resolveTo(groceries);
      deleteTransaction.and.callFake(async id => {
        pendingDeletes.defer({ ...groceries, categoryId: 'drinks', receiptUrls: ['https://receipts/0'] });
        throw new DeleteLandedError(id, { cause: new Error('unavailable') });
      });

      await resume.finishKeptDeletes(UID);

      expect(deleteTransaction).toHaveBeenCalledOnceWith(groceries.id);
      expect(pendingDeletes.holds(groceries.id)).withContext('its Undo still up').toBeTrue();
      expect(readKeptDeletes(UID)).withContext('the page\'s own record, as the page kept it').toEqual([
        { id: groceries.id, slots: [0], type: 'expense', categoryId: 'drinks' }
      ]);

      (withAction.calls.mostRecent().returnValue as FakeNotice).press();
      await settle();
      expect(readKeptDeletes(UID)).withContext('Undo over a row the finish deleted: its budget still owed, the record marked').toEqual([
        { id: groceries.id, slots: [0], type: 'expense', categoryId: 'drinks', landed: true }
      ]);
      expect(announce).withContext('announced as restored, the row gone').not.toHaveBeenCalled();
    });

    it('tells its page of the delete it makes, so an Undo pressed over the row it deleted says it came too late and restores nothing (#621)', async () => {
      keepDelete(UID, groceries);
      getDocument.and.resolveTo(groceries);
      const ended: string[] = [];
      deleteTransaction.and.callFake(async () => {
        void pendingDeletes.defer(groceries).then(outcome => ended.push(outcome));
      });

      await resume.finishKeptDeletes(UID);
      expect(pendingDeletes.holds(groceries.id)).withContext('its Undo still up').toBeTrue();

      (withAction.calls.mostRecent().returnValue as FakeNotice).press();
      await settle();

      expect(ended).withContext('how the page\'s delete ended').toEqual(['too-late']);
      expect(announce).withContext('announced as restored').not.toHaveBeenCalled();
      expect(notificationError).toHaveBeenCalledTimes(1);
      expect(deleteTransaction).withContext('the finish\'s delete, and no second').toHaveBeenCalledTimes(1);
      expect(kept()).toEqual([]);
    });

    it('tells its page of a row it found already gone, so an Undo pressed over it says it came too late and restores nothing (#716)', async () => {
      keepDelete(UID, groceries);
      getDocument.and.resolveTo(null);
      const ended: string[] = [];
      deleteReceiptSlots.and.callFake(async () => {
        await settle();
        void pendingDeletes.defer(groceries).then(outcome => ended.push(outcome));
      });

      await resume.finishKeptDeletes(UID);
      expect(pendingDeletes.holds(groceries.id)).withContext('its Undo still up').toBeTrue();

      (withAction.calls.mostRecent().returnValue as FakeNotice).press();
      await settle();

      expect(ended).withContext('how the page\'s delete ended').toEqual(['too-late']);
      expect(announce).withContext('announced as restored').not.toHaveBeenCalled();
      expect(notificationError).toHaveBeenCalledOnceWith('transactions.undoTooLate');
      expect(deleteTransaction).withContext('the row already gone').not.toHaveBeenCalled();
      expect(kept()).toEqual([]);
    });

    it('leaves unmarked the record of a row its page confirmed again while the slots of the row found gone were swept', async () => {
      spyOn(console, 'warn');
      keepDelete(UID, groceries);
      getDocument.and.resolveTo(null);
      deleteReceiptSlots.and.callFake(async () => {
        pendingDeletes.defer({ ...groceries, categoryId: 'drinks', receiptUrls: ['https://receipts/0'] });
      });
      recalculate.and.rejectWith(new Error('unavailable'));

      await resume.finishKeptDeletes(UID);

      expect(recalculate).toHaveBeenCalledOnceWith('food');
      expect(pendingDeletes.holds(groceries.id)).withContext('its Undo still up').toBeTrue();
      expect(readKeptDeletes(UID)).withContext('the page\'s own record, as the page kept it').toEqual([
        { id: groceries.id, slots: [0], type: 'expense', categoryId: 'drinks' }
      ]);

      (withAction.calls.mostRecent().returnValue as FakeNotice).press();
      await settle();
      expect(readKeptDeletes(UID)).withContext('Undo over a row already gone: its budget still owed, the record marked').toEqual([
        { id: groceries.id, slots: [0], type: 'expense', categoryId: 'drinks', landed: true }
      ]);
      expect(announce).withContext('announced as restored, the row gone').not.toHaveBeenCalled();
    });

    it('sends no delete for a row it found already gone when the page\'s window ends', async () => {
      keepDelete(UID, groceries);
      getDocument.and.resolveTo(null);
      const ended: string[] = [];
      deleteReceiptSlots.and.callFake(async () => {
        void pendingDeletes.defer(groceries).then(outcome => ended.push(outcome));
      });
      await resume.finishKeptDeletes(UID);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();

      expect(deleteTransaction).not.toHaveBeenCalled();
      expect(ended).withContext('how the page\'s delete ended').toEqual(['deleted-before']);
      expect(kept()).toEqual([]);
    });

    for (const [ending, act, ended] of [
      ['the window ends', () => jasmine.clock().tick(UNDO_WINDOW_MS), 'deleted-before'],
      ['Undo is pressed', () => (withAction.calls.mostRecent().returnValue as FakeNotice).press(), 'too-late']
    ] as const) {
      it(`marks landed, never kept as a delete to make, a row it found already gone whose budget step a client shut down refuses, once ${ending} (#675)`, async () => {
        spyOn(console, 'warn');
        keepDelete(UID, groceries);
        getDocument.and.resolveTo(null);
        const outcomes: string[] = [];
        deleteReceiptSlots.and.callFake(async () => {
          void pendingDeletes.defer(groceries).then(outcome => outcomes.push(outcome));
        });
        recalculate.and.callFake(async () => {
          TestBed.inject(ClientGoneService).mark();
          throw new ClientShutDownError();
        });
        await resume.finishKeptDeletes(UID);
        expect(pendingDeletes.holds(groceries.id)).withContext('its Undo still up').toBeTrue();

        act();
        await settle();

        expect(outcomes).withContext('how the page\'s delete ended').toEqual([ended]);
        expect(readKeptDeletes(UID).map(record => [record.id, record.landed])).withContext('the budget alone owed').toEqual([[groceries.id, true]]);
        expect(deleteTransaction).not.toHaveBeenCalled();
        expect(notificationInfo).not.toHaveBeenCalled();
      });
    }

    it('leaves a delete to its page, which keeps it, when the client shuts down as the finish deletes the row (#675)', async () => {
      spyOn(console, 'warn');
      keepDelete(UID, groceries);
      getDocument.and.resolveTo(groceries);
      const outcomes: string[] = [];
      deleteTransaction.and.callFake(async () => {
        TestBed.inject(ClientGoneService).mark();
        if (!pendingDeletes.holds(groceries.id)) void pendingDeletes.defer(groceries).then(outcome => outcomes.push(outcome));
        throw new ClientShutDownError();
      });
      await resume.finishKeptDeletes(UID);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();

      expect(outcomes).withContext('how the page\'s delete ended').toEqual(['kept']);
      expect(readKeptDeletes(UID).map(record => [record.id, record.landed])).withContext('the delete, still to make').toEqual([[groceries.id, undefined]]);
      expect(notificationInfo).toHaveBeenCalledTimes(1);
      expect(notificationError).not.toHaveBeenCalled();
    });

    it('tells its page nothing of a record that came marked landed, whose row may stand again, so an Undo restores it', async () => {
      keepDelete(UID, groceries);
      markKeptDeleteLanded(UID, groceries.id);
      const ended: string[] = [];
      recalculate.and.callFake(async () => {
        void pendingDeletes.defer(groceries).then(outcome => ended.push(outcome));
      });
      await resume.finishKeptDeletes(UID);

      (withAction.calls.mostRecent().returnValue as FakeNotice).press();
      await settle();

      expect(ended).withContext('how the page\'s delete ended').toEqual(['undone']);
      expect(notificationError).not.toHaveBeenCalled();
    });

    it('finishes nothing whose Undo is still up when a reconnect comes inside the window', async () => {
      pendingDeletes.defer(groceries);
      await settle();
      expect(kept()).withContext('kept by its page').toEqual(['txn-groceries']);

      jasmine.clock().tick(UNDO_WINDOW_MS / 2);
      await resume.finishKeptDeletes(UID);

      expect(getDocument).not.toHaveBeenCalled();
      expect(deleteTransaction).withContext('inside the window').not.toHaveBeenCalled();
      expect(kept()).toEqual(['txn-groceries']);

      jasmine.clock().tick(UNDO_WINDOW_MS / 2);
      await settle();
      expect(deleteTransaction).withContext('by its own page, at the window\'s end').toHaveBeenCalledOnceWith('txn-groceries');
      expect(kept()).toEqual([]);
    });

    it('skips a delete this page still holds where the browser has no Web Locks, and finishes it once its page has let it go', async () => {
      build(null);
      pendingDeletes.defer(groceries);
      getDocument.and.resolveTo(groceries);

      await resume.finishKeptDeletes(UID);
      expect(getDocument).withContext('its Undo still up').not.toHaveBeenCalled();
      expect(kept()).toEqual([groceries.id]);

      userId.set(null);
      await pendingDeletes.flush();
      expect(deleteTransaction).withContext('nobody signed in to delete it for').not.toHaveBeenCalled();
      expect(kept()).withContext('kept through the sign-out').toEqual([groceries.id]);

      userId.set(UID);
      await resume.finishKeptDeletes(UID);
      expect(deleteTransaction).withContext('at the next sign-in').toHaveBeenCalledOnceWith(groceries.id);
      expect(kept()).toEqual([]);
    });

    it('skips a delete this page still holds when the browser refused the page its lock, and leaves it to the page', async () => {
      build({
        request: (name: string, ...rest: unknown[]) =>
          rest.length > 1 ? locks.request(name, ...rest) : Promise.reject(new DOMException('The lock was refused.', 'SecurityError'))
      } as unknown as LockManager);
      pendingDeletes.defer(groceries);
      getDocument.and.resolveTo(groceries);
      await settle();

      await resume.finishKeptDeletes(UID);

      expect(getDocument).withContext('its Undo still up, with no lock to say so').not.toHaveBeenCalled();
      expect(deleteTransaction).not.toHaveBeenCalled();
      expect(kept()).toEqual([groceries.id]);

      jasmine.clock().tick(UNDO_WINDOW_MS);
      await settle();
      expect(deleteTransaction).withContext('by its own page, at the window\'s end').toHaveBeenCalledOnceWith(groceries.id);
      expect(kept()).toEqual([]);
    });
  });
});
