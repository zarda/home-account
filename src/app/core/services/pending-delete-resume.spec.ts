import { TestBed } from '@angular/core/testing';
import { ErrorHandler, WritableSignal, signal } from '@angular/core';
import { PendingDeleteResume } from './pending-delete-resume';
import { PendingDeleteService, UNDO_WINDOW_MS } from './pending-delete.service';
import { LOCK_MANAGER, keepDelete, keptDeletesKey, pendingDeleteLockName, readKeptDeletes } from './pending-delete-store';
import { AuthService } from './auth.service';
import { AnnouncerService } from './announcer.service';
import { BudgetService } from './budget.service';
import { FirestoreService } from './firestore.service';
import { NotificationService } from './notification.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { StorageService } from './storage.service';
import { TransactionService } from './transaction.service';
import { TranslationService } from './translation.service';
import { FakeNotice, createTransaction } from './testing';
import { Transaction } from '../../models';

/** Lets every settled promise run its callbacks without moving the clock. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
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
        { provide: AuthService, useValue: { userId } },
        { provide: FirestoreService, useValue: { getDocument } },
        { provide: TransactionService, useValue: { deleteTransaction } },
        { provide: StorageService, useValue: { deleteReceiptSlots } },
        { provide: ReceiptQuotaService, useValue: { invalidateCount } },
        { provide: BudgetService, useValue: { recalculateBudgetsForCategory: recalculate } },
        { provide: NotificationService, useValue: { withAction, error: notificationError } },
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
      expect(deleteTransaction).withContext('the page\'s own, at its window\'s end').toHaveBeenCalledTimes(2);
      expect(kept()).toEqual([]);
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
  });
});
