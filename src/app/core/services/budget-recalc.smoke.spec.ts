import { TestBed } from '@angular/core/testing';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  getDocs,
  collection,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { StorageService } from './storage.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { SaveLandedError, TransactionService } from './transaction.service';
import { BudgetService } from './budget.service';
import { Budget, CreateTransactionDTO, Transaction } from '../../models';
import { patchFieldsAsOwner, stringField } from './testing';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('BudgetService.recalculateBudgetsForCategory (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  let service: BudgetService;

  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12);

  const budgetRow = (id: string, overrides: Partial<Budget> = {}) => ({
    id,
    name: id,
    categoryId: 'cat-food',
    amount: 500,
    currency: 'USD',
    period: 'monthly' as const,
    startDate: Timestamp.fromDate(periodStart),
    spent: 0,
    isActive: true,
    alertThreshold: 80,
    ...overrides
  });

  const expenseRow = (id: string, amount: number, overrides: Partial<Transaction> = {}) => ({
    id,
    type: 'expense' as const,
    amount,
    amountInBaseCurrency: amount,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat-food',
    description: id,
    date: Timestamp.fromDate(now),
    isRecurring: false,
    ...overrides
  });

  const BUDGETS = [
    budgetRow('smoke-recalc-food-1'),
    budgetRow('smoke-recalc-food-2', { amount: 200 }),
    budgetRow('smoke-recalc-other', { categoryId: 'cat-transport', spent: 123 }),
    budgetRow('smoke-recalc-food-off', { isActive: false, spent: 77 })
  ];

  const EXPENSES = [
    expenseRow('smoke-recalc-t1', 40),
    expenseRow('smoke-recalc-t2', 25),
    expenseRow('smoke-recalc-t3', 500, { date: Timestamp.fromDate(lastMonth) }),
    expenseRow('smoke-recalc-t4', 999, { categoryId: 'cat-transport' })
  ];

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `budget-recalc-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        BudgetService,
        TransactionService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        {
          provide: CurrencyService,
          useValue: {
            ensureRatesLoaded: async () => undefined,
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
            convert: (amount: number) => amount,
            getExchangeRate: () => 1
          }
        },
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined } }
      ]
    });
    service = TestBed.inject(BudgetService);

    await Promise.all([
      ...BUDGETS.map(({ id, ...data }) =>
        setDoc(doc(firestore, `users/${uid}/budgets/${id}`), { ...data, userId: uid })
      ),
      ...EXPENSES.map(({ id, ...data }) =>
        setDoc(doc(firestore, `users/${uid}/transactions/${id}`), { ...data, userId: uid })
      )
    ]);
  });

  const storedBudget = async (id: string): Promise<Budget> =>
    (await getDoc(doc(firestore, `users/${uid}/budgets/${id}`))).data() as Budget;

  it('writes spent for every active budget in the category with the signal never populated', async () => {
    expect(service.budgets()).toEqual([]);

    await service.recalculateBudgetsForCategory('cat-food');

    const food1 = await storedBudget('smoke-recalc-food-1');
    const food2 = await storedBudget('smoke-recalc-food-2');
    expect(food1.spent)
      .withContext("this period's 40 + 25, last month's 500 outside the window: the seeds sit in the current month because the period is windowed off the real clock")
      .toBe(65);
    expect(food2.spent).toBe(65);
    expect(food1.spentPeriod).toBeDefined();

    expect((await storedBudget('smoke-recalc-other')).spent).toBe(123);
    expect((await storedBudget('smoke-recalc-food-off')).spent).toBe(77);

    expect(service.budgets()).toEqual([]);
  }, 30000);

  it('lowers spent after a deletion the signal never saw', async () => {
    await service.recalculateBudgetsForCategory('cat-food');
    expect((await storedBudget('smoke-recalc-food-1')).spent).toBe(65);

    await deleteDoc(doc(firestore, `users/${uid}/transactions/smoke-recalc-t2`));
    await service.recalculateBudgetsForCategory('cat-food');

    expect((await storedBudget('smoke-recalc-food-1')).spent).toBe(40);
  }, 30000);

  describe('a save whose budget step the rules refuse', () => {
    /**
     * The save every case here sends or stands beside. It lands, and a budget
     * step after it is refused by the emulator's rules (ADR 0307): the row is
     * on the server, once, and the call says so with SaveLandedError, the
     * refusal its cause. The rules never refuse an account its own budgets,
     * so a read that fails is sent to another account's, and the write that
     * fails is on a budget given, past the rules, a `createdAt` that is no
     * timestamp, which every later update of it is held to. Each refusal is
     * the server's own.
     */
    const purchase: CreateTransactionDTO = {
      type: 'expense',
      amount: 12,
      currency: 'USD',
      categoryId: 'cat-food',
      description: 'smoke-landed-purchase',
      date: now
    };

    const landedRows = async (): Promise<{ id: string; amount: unknown }[]> =>
      (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs
        .filter(row => row.data()['description'] === purchase.description)
        .map(row => ({ id: row.id, amount: row.data()['amount'] }));

    const landed = async (save: Promise<unknown>): Promise<SaveLandedError> => {
      const outcome = await save.then(
        () => 'the save answered as if nothing had failed',
        (error: unknown) => error
      );
      expect(outcome).toBeInstanceOf(SaveLandedError);
      return outcome as SaveLandedError;
    };

    afterEach(async () => {
      for (const { id } of await landedRows()) await deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`));
      await deleteDoc(doc(firestore, `users/${uid}/budgets/smoke-recalc-food-1`));
    });

    it('stores an added row once and names it, the read of its category\'s budgets refused', async () => {
      const documents = TestBed.inject(FirestoreService);
      const read = documents.getCollection.bind(documents);
      spyOn(documents, 'getCollection').and.callFake(((path: string, options?: never) =>
        read(path === `users/${uid}/budgets` ? 'users/another-account/budgets' : path, options)) as never);
      const transactions = TestBed.inject(TransactionService);

      const error = await landed(transactions.addTransaction(purchase));

      expect((error.cause as { code?: string }).code).withContext("the budget read's own refusal").toBe('permission-denied');
      expect(await landedRows()).withContext('the row on the server').toEqual([{ id: error.id, amount: 12 }]);
      expect(transactions.lastMutation()).withContext('the write, told all the same').not.toBeNull();
      expect((await storedBudget('smoke-recalc-food-1')).spent).withContext('the figure left behind').toBe(0);
    }, 30000);

    it('stores an edited row and names it, the write of its budget refused', async () => {
      await patchFieldsAsOwner(`users/${uid}/budgets/smoke-recalc-food-1`, { createdAt: stringField('no date') });
      const transactions = TestBed.inject(TransactionService);

      const error = await landed(transactions.updateTransaction('smoke-recalc-t1', { amount: 45 }));

      expect(error.id).toBe('smoke-recalc-t1');
      expect((error.cause as { code?: string }).code).withContext("the budget write's own refusal").toBe('permission-denied');
      expect((await getDoc(doc(firestore, `users/${uid}/transactions/smoke-recalc-t1`))).data()?.['amount'])
        .withContext('the edit on the server')
        .toBe(45);
    }, 30000);

    it('names a budget whose fields landed while the read of its rows was refused', async () => {
      const documents = TestBed.inject(FirestoreService);
      const read = documents.getCollection.bind(documents);
      spyOn(documents, 'getCollection').and.callFake(((path: string, options?: never) =>
        read(path === `users/${uid}/transactions` ? 'users/another-account/transactions' : path, options)) as never);

      const error = await landed(service.updateBudget('smoke-recalc-food-1', { categoryId: 'cat-transport' }));

      expect(error.id).toBe('smoke-recalc-food-1');
      expect((error.cause as { code?: string }).code).withContext("the rows read's own refusal").toBe('permission-denied');
      expect((await storedBudget('smoke-recalc-food-1')).categoryId).withContext('the edit on the server').toBe('cat-transport');
    }, 30000);
  });
});
