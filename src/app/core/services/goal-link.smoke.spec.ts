import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signInWithCustomToken, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  connectFirestoreEmulator,
  disableNetwork,
  clearIndexedDbPersistence,
  doc,
  getDoc,
  deleteDoc,
  Firestore
} from '@angular/fire/firestore';

import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { NotificationService } from './notification.service';
import { keptDeletesKey, readKeptDeletes } from './pending-delete-store';
import { PendingDeleteService } from './pending-delete.service';
import { StorageService } from './storage.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { TransactionService, GOAL_LINK_INVALID } from './transaction.service';
import { TranslationService } from './translation.service';
import { GoalService } from './goal.service';
import { CreateTransactionDTO, Goal, Transaction } from '../../models';
import {
  FakeNotice,
  consoleLines,
  createTranslationStub,
  emulatorCustomToken,
  getDocumentAsOwner,
  quietConsole
} from './testing';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('Goal-linked transactions (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  let transactionService: TransactionService;
  let goalService: GoalService;

  const createdGoals: string[] = [];
  const createdTransactions: string[] = [];

  /** Live rates, reset before each spec so one can move them mid-test. */
  const market = { base: 1, cross: 2 };

  beforeAll(async () => {
    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `goal-link-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterAll(async () => {
    await Promise.all([
      ...createdTransactions.map(id =>
        deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined)
      ),
      ...createdGoals.map(id =>
        deleteDoc(doc(firestore, `users/${uid}/goals/${id}`)).catch(() => undefined)
      )
    ]);
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    market.base = 1;
    market.cross = 2;

    TestBed.configureTestingModule({
      providers: [
        TransactionService,
        GoalService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        {
          provide: CurrencyService,
          useValue: {
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
            ensureRatesLoaded: () => Promise.resolve(),
            getExchangeRate: () => market.base,
            convert: (amount: number, from: string, to: string) =>
              from === to ? amount : amount * market.cross
          }
        },
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined } }
      ]
    });
    transactionService = TestBed.inject(TransactionService);
    goalService = TestBed.inject(GoalService);
  });

  async function makeGoal(name: string, currency: string): Promise<string> {
    const id = await goalService.createGoal({
      kind: 'saving',
      name,
      targetAmount: 1000,
      currency
    });
    createdGoals.push(id);
    return id;
  }

  async function readGoal(id: string): Promise<Goal> {
    const snapshot = await getDoc(doc(firestore, `users/${uid}/goals/${id}`));
    return snapshot.data() as Goal;
  }

  async function readRow(id: string): Promise<Transaction | undefined> {
    const snapshot = await getDoc(doc(firestore, `users/${uid}/transactions/${id}`));
    return snapshot.data() as Transaction | undefined;
  }

  const dto = (goalId?: string): CreateTransactionDTO => ({
    type: 'expense',
    amount: 100,
    currency: 'USD',
    categoryId: 'cat-savings',
    description: 'Transfer to savings',
    date: new Date(2026, 5, 15, 12),
    ...(goalId ? { goalId } : {})
  });

  it('keeps the counter equal to the stored figures across the whole life cycle', async () => {
    const eurGoal = await makeGoal('EUR goal', 'EUR');
    const usdGoal = await makeGoal('USD goal', 'USD');

    const rowId = await transactionService.addTransaction(dto(eurGoal));
    createdTransactions.push(rowId);
    expect((await readRow(rowId))?.goalId).toBe(eurGoal);
    expect((await readRow(rowId))?.goalAmount).toBe(200);
    expect((await readGoal(eurGoal)).linkedAmount).toBe(200);

    await transactionService.updateTransaction(rowId, { amount: 50 });
    expect((await readRow(rowId))?.goalAmount).toBe(100);
    expect((await readGoal(eurGoal)).linkedAmount).toBe(100);

    await transactionService.updateTransaction(rowId, { goalId: usdGoal });
    expect((await readRow(rowId))?.goalAmount).toBe(50);
    expect((await readGoal(eurGoal)).linkedAmount).toBe(0);
    expect((await readGoal(usdGoal)).linkedAmount).toBe(50);

    await transactionService.updateTransaction(rowId, { goalId: undefined });
    const unlinked = await readRow(rowId);
    expect(unlinked && 'goalId' in unlinked).toBeFalse();
    expect(unlinked && 'goalAmount' in unlinked).toBeFalse();
    expect((await readGoal(usdGoal)).linkedAmount).toBe(0);

    await transactionService.updateTransaction(rowId, { goalId: usdGoal });
    expect((await readGoal(usdGoal)).linkedAmount).toBe(50);
    await transactionService.deleteTransaction(rowId);
    expect(await readRow(rowId)).toBeUndefined();
    expect((await readGoal(usdGoal)).linkedAmount).toBe(0);
  }, 30000);

  it('refuses a new link to a deactivated goal through the same rules', async () => {
    const goalId = await makeGoal('Paused goal', 'USD');
    await goalService.deactivateGoal(goalId);

    await expectAsync(transactionService.addTransaction(dto(goalId)))
      .toBeRejectedWithError(GOAL_LINK_INVALID);
    expect((await readGoal(goalId)).linkedAmount).toBe(0);
  }, 30000);

  it('restores links verbatim and recompute settles the counter from the ledger', async () => {
    const rowId = `goal-link-restore-${Date.now()}`;
    await transactionService.addTransaction(dto(), {
      id: rowId,
      goalSnapshot: { goalId: 'goal-link-restored-goal', goalAmount: 77 }
    });
    createdTransactions.push(rowId);
    expect((await readRow(rowId))?.goalAmount).toBe(77);

    const goalId = await goalService.createGoal(
      { kind: 'saving', name: 'Restored goal', targetAmount: 1000, currency: 'USD' },
      { id: 'goal-link-restored-goal', contributedAmount: 5 }
    );
    createdGoals.push(goalId);
    expect((await readGoal(goalId)).linkedAmount).toBe(0);

    await goalService.recomputeLinkedAmount(goalId);
    expect((await readGoal(goalId)).linkedAmount).toBe(77);
    await goalService.recomputeLinkedAmount(goalId);
    expect((await readGoal(goalId)).linkedAmount).toBe(77);
  }, 30000);

  /**
   * The literal DTO TransactionForm.onSubmit builds on edit: every key
   * travels, including the ones the user left empty. A spy can be satisfied
   * by a narrower object; the rules cannot.
   */
  const formEditDto = (overrides: Partial<CreateTransactionDTO> = {}): CreateTransactionDTO => ({
    ...dto(),
    period: undefined,
    goalId: undefined,
    tags: [],
    location: undefined,
    ...overrides
  });

  it('a description-only edit moves neither the row money nor the counter', async () => {
    const goalId = await makeGoal('Untouched goal', 'EUR');
    const rowId = await transactionService.addTransaction(dto(goalId));
    createdTransactions.push(rowId);

    const written = await readRow(rowId);
    expect(written?.goalAmount).toBe(200);
    expect((await readGoal(goalId)).linkedAmount).toBe(200);

    market.base = 1.25;
    market.cross = 3;

    await transactionService.updateTransaction(
      rowId,
      formEditDto({ goalId, description: 'Transfer to savings, June' })
    );

    const edited = await readRow(rowId);
    expect(edited?.description).toBe('Transfer to savings, June');
    expect(edited?.exchangeRate).toBe(written?.exchangeRate);
    expect(edited?.amountInBaseCurrency).toBe(written?.amountInBaseCurrency);
    expect(edited?.goalAmount).toBe(200);
    expect((await readGoal(goalId)).linkedAmount).toBe(200);
  }, 30000);

  it('a funded goal keeps its currency, and its counter survives a later row edit', async () => {
    const goalId = await makeGoal('Kyoto', 'JPY');
    const rowId = await transactionService.addTransaction(dto(goalId));
    createdTransactions.push(rowId);
    expect((await readGoal(goalId)).linkedAmount).toBe(200);

    await goalService.updateGoal(goalId, { currency: 'USD', name: 'Kyoto trip' });

    const goal = await readGoal(goalId);
    expect(goal.currency).toBe('JPY');
    expect(goal.name).toBe('Kyoto trip');

    await transactionService.updateTransaction(rowId, { amount: 50 });

    const row = await readRow(rowId);
    expect(row?.goalAmount).toBe(100);
    expect((await readGoal(goalId)).linkedAmount).toBe(100);
  }, 30000);

  it('deleteGoal sweeps its links off the rows that carried them', async () => {
    const goalId = await makeGoal('Swept goal', 'USD');
    const rowId = await transactionService.addTransaction(dto(goalId));
    createdTransactions.push(rowId);
    expect((await readRow(rowId))?.goalId).toBe(goalId);

    await goalService.deleteGoal(goalId);

    const row = await readRow(rowId);
    expect(row && 'goalId' in row).toBeFalse();
    expect(row && 'goalAmount' in row).toBeFalse();
  }, 30000);

  describe('with no connection', () => {
    /**
     * A port Chrome refuses to open (10080 is on its restricted list), so a Firestore pointed at it
     * reaches no server, whatever else runs on the machine.
     */
    const UNREACHABLE_PORT = 10080;

    const apps: FirebaseApp[] = [];
    const disks: Firestore[] = [];
    let page: EnvironmentInjector | undefined;

    /**
     * A second client of the suite's account, named `name`, whose Firestore keeps a persistent cache
     * under that name, one tab's and taken over at once, which a later client of the same name opens
     * again. Offline, that Firestore points at UNREACHABLE_PORT with its network off before its first
     * read: it answers reads from the cache, as a device with no connection does, and a transaction
     * it runs fails, since a transaction's reads and commit go to the server whether the network is
     * on or off.
     */
    async function diskClient(name: string, offline: boolean): Promise<{ app: FirebaseApp; firestore: Firestore }> {
      const client = initializeApp({ apiKey: 'fake-api-key', projectId: 'demo-home-account' }, name);
      apps.push(client);
      const clientAuth = getAuth(client);
      connectAuthEmulator(clientAuth, AUTH_URL, { disableWarnings: true });
      const store = initializeFirestore(client, {
        localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({ forceOwnership: true }) })
      });
      connectFirestoreEmulator(store, FIRESTORE_HOST, offline ? UNREACHABLE_PORT : FIRESTORE_PORT);
      disks.push(store);
      if (offline) await disableNetwork(store);
      await signInWithCustomToken(clientAuth, emulatorCustomToken(uid));
      return { app: client, firestore: store };
    }

    afterEach(async () => {
      page?.destroy();
      page = undefined;
      for (const client of apps.splice(0)) await deleteApp(client).catch(() => undefined);
      for (const store of disks.splice(0)) await clearIndexedDbPersistence(store).catch(() => undefined);
      localStorage.removeItem(keptDeletesKey(uid));
    });

    it("brings a linked row deleted offline back with the error, deleting nothing and backing nothing out of its goal", async () => {
      const goalId = await makeGoal('Offline goal', 'USD');
      const rowId = await transactionService.addTransaction(dto(goalId));
      createdTransactions.push(rowId);
      expect((await readGoal(goalId)).linkedAmount).withContext("the goal's counter, the row linked").toBe(100);
      const rowPath = `users/${uid}/transactions/${rowId}`;

      const name = `goal-link-offline-${Date.now()}`;
      const online = await diskClient(name, false);
      expect((await getDoc(doc(online.firestore, rowPath))).exists())
        .withContext('the row, read online so the disk cache holds it')
        .toBeTrue();
      apps.splice(apps.indexOf(online.app), 1);
      await deleteApp(online.app);

      await expectAsync(fetch(`http://${FIRESTORE_HOST}:${UNREACHABLE_PORT}/`, { mode: 'no-cors' }))
        .withContext('the port the offline client is pointed at, which the browser will not open')
        .toBeRejected();
      const offline = await diskClient(name, true);
      const errors: string[] = [];
      page = createEnvironmentInjector(
        [
          PendingDeleteService,
          TransactionService,
          FirestoreService,
          { provide: Firestore, useValue: offline.firestore },
          {
            provide: AuthService,
            useValue: { userId: () => uid, currentUser: () => null, stillSignedInAs: (id: string) => id === uid }
          },
          {
            provide: CurrencyService,
            useValue: {
              amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
              ensureRatesLoaded: () => Promise.resolve(),
              getExchangeRate: () => 1,
              convert: (amount: number) => amount
            }
          },
          { provide: StorageService, useValue: {} },
          { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined, noteImagesRemoved: () => undefined } },
          {
            provide: NotificationService,
            useValue: {
              withAction: (message: string, action: string) => new FakeNotice(message, action),
              error: (message: string) => errors.push(message)
            }
          },
          { provide: TranslationService, useValue: createTranslationStub() }
        ],
        TestBed.inject(EnvironmentInjector)
      );
      const row = await page.get(FirestoreService).getDocument<Transaction>(rowPath);
      expect(row?.goalId).withContext('the row, read from the disk cache with no connection').toBe(goalId);
      const deletes = page.get(PendingDeleteService);
      const outcome = deletes.defer(row!);
      expect(readKeptDeletes(uid).map(kept => kept.id)).withContext('the delete, kept on the device once confirmed').toEqual([rowId]);

      const failures = quietConsole('error', ['[PendingDelete]']);
      void deletes.flush();
      let deadline!: ReturnType<typeof setTimeout>;
      const unsettled = new Promise<string>(resolve => (deadline = setTimeout(resolve, 15000, 'no outcome within 15 s')));
      try {
        expect(await Promise.race([outcome, unsettled]))
          .withContext("the delete's outcome once its window ended with no connection")
          .toBe('failed');
      } finally {
        clearTimeout(deadline);
      }
      expect(consoleLines(failures, '[PendingDelete] Delete failed:').map(([, error]) => (error as { code?: string }).code))
        .withContext('what the linked delete met, logged')
        .toEqual(['unavailable']);
      expect(errors)
        .withContext('the error notice, naming the row brought back')
        .toEqual(['transactions.deleteFailed:{"description":"Transfer to savings"}']);
      expect(localStorage.getItem(keptDeletesKey(uid)))
        .withContext('the kept delete, dropped with its row back on screen')
        .toBeNull();
      expect((await getDocumentAsOwner(rowPath))?.['goalId'])
        .withContext('the row on the server, still linked')
        .toEqual({ stringValue: goalId });
      expect((await readGoal(goalId)).linkedAmount).withContext("the goal's counter, nothing backed out").toBe(100);
    }, 30000);
  });
});
