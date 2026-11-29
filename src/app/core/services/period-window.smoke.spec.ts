import { TestBed } from '@angular/core/testing';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  deleteDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { StorageService } from './storage.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { TransactionService } from './transaction.service';
import { insightWindow } from './insights.service';
import {
  budgetPeriodWindow,
  clampWindowToNow,
  monthWindow,
  periodWindow,
} from '../utils/transaction-date.utils';
import { buildTransactionWhere } from '../utils/transaction-query.utils';
import { Transaction } from '../../models';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('period windows (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  let service: TransactionService;

  const MONTH = { year: 2026, month: 8 };
  const FIRST_MS = new Date(2026, 8, 1, 0, 0, 0, 0);
  const LAST_MS = new Date(2026, 8, 30, 23, 59, 59, 999);
  const ONE_MS_LATER = new Date(2026, 9, 1, 0, 0, 0, 0);

  const row = (id: string, date: Date, categoryId = 'cat-food') => ({
    id,
    type: 'expense' as const,
    amount: 100,
    amountInBaseCurrency: 100,
    exchangeRate: 1,
    currency: 'USD',
    categoryId,
    description: id,
    date: Timestamp.fromDate(date),
    isRecurring: false
  });

  const SEEDED = [
    row('window-first-ms', FIRST_MS),
    row('window-mid-month', new Date(2026, 8, 15, 12)),
    row('window-last-ms', LAST_MS),
    row('window-one-ms-later', ONE_MS_LATER),
    row('budget-short-month-tail', new Date(2026, 1, 28, 9, 30), 'cat-budgeted')
  ];

  /** The rows a named period must contain, newest first as the query orders. */
  const INSIDE_THE_MONTH = ['window-last-ms', 'window-mid-month', 'window-first-ms'];

  async function idsIn(start: Date, end: Date): Promise<string[]> {
    const rows = await firstValueFrom(service.getTransactionsInRange(start, end));
    return rows.map(t => t.id);
  }

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `period-window-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    await Promise.all(
      SEEDED.map(({ id, ...data }) =>
        setDoc(doc(firestore, `users/${uid}/transactions/${id}`), { ...data, userId: uid })
      )
    );
  });

  afterAll(async () => {
    await Promise.all(
      SEEDED.map(t =>
        deleteDoc(doc(firestore, `users/${uid}/transactions/${t.id}`)).catch(() => undefined)
      )
    );
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TransactionService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        {
          provide: CurrencyService,
          useValue: {
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
            ensureRatesLoaded: () => Promise.resolve(),
            getExchangeRate: () => 1
          }
        },
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined } }
      ]
    });
    service = TestBed.inject(TransactionService);
  });

  it('holds a row posted on the last millisecond of the month, and not the next one', async () => {
    const { start, end } = monthWindow(MONTH);

    expect(await idsIn(start, end)).toEqual(INSIDE_THE_MONTH);
  }, 20000);

  it('excludes a row one millisecond past the end against a real Timestamp', async () => {
    const { end } = monthWindow(MONTH);
    expect(end.getTime() + 1).toBe(ONE_MS_LATER.getTime());

    const ids = await idsIn(monthWindow(MONTH).start, end);
    expect(ids).not.toContain('window-one-ms-later');
    expect(ids).toContain('window-last-ms');
  }, 20000);

  it('gives every consumer of the same named period the same rows', async () => {
    const now = new Date(2026, 9, 15, 12, 0);
    const selector = periodWindow('custom', now, { type: 'month', ...MONTH });
    const snapshot = monthWindow(MONTH);
    const dashboard = clampWindowToNow(selector, now);

    for (const window of [selector, snapshot, dashboard]) {
      expect(await idsIn(window.start, window.end))
        .withContext('now is fixed: the to-date clamp reads the clock, so a wall-clock now would change what this asserts on either side of the seeded month')
        .toEqual(INSIDE_THE_MONTH);
    }

    const insights = insightWindow({ option: 'custom', ...selector, label: '' }, now);
    expect(insights.end.getTime()).toBe(snapshot.end.getTime());
    expect(insights.start.getTime()).toBeLessThan(snapshot.start.getTime());

    const trailing = await idsIn(insights.start, insights.end);
    expect(trailing).toEqual(jasmine.arrayContaining(INSIDE_THE_MONTH));
    expect(trailing).not.toContain('window-one-ms-later');
  }, 30000);

  it('agrees with the filter query builder on the same bounds', async () => {
    const { start, end } = monthWindow(MONTH);
    const rows = await TestBed.inject(FirestoreService).getCollection<Transaction>(
      `users/${uid}/transactions`,
      {
        where: buildTransactionWhere({ startDate: start, endDate: end }),
        orderBy: [{ field: 'date', direction: 'desc' }]
      }
    );

    expect(rows.map(t => t.id)).toEqual(INSIDE_THE_MONTH);
  }, 20000);

  it('regression #171: a budget anchored on the 31st counts the 28th of February', async () => {
    const window = budgetPeriodWindow(
      'monthly', new Date(2026, 0, 31), new Date(2026, 1, 28, 12, 0));

    const rows = await firstValueFrom(
      service.getExpensesInRange(window.start, window.end, 'cat-budgeted'));

    expect(rows.map(t => t.id)).toEqual(['budget-short-month-tail']);
  }, 20000);

  it('leaves no day between one budget period and the next', async () => {
    const anchor = new Date(2026, 0, 31);
    const closing = budgetPeriodWindow('monthly', anchor, new Date(2026, 1, 27, 12, 0));
    const opening = budgetPeriodWindow('monthly', anchor, new Date(2026, 1, 28, 12, 0));

    expect(opening.start.getTime()).toBe(closing.end.getTime() + 1);

    const before = await firstValueFrom(
      service.getExpensesInRange(closing.start, closing.end, 'cat-budgeted'));
    const after = await firstValueFrom(
      service.getExpensesInRange(opening.start, opening.end, 'cat-budgeted'));

    expect(before.map(t => t.id)).toEqual([]);
    expect(after.map(t => t.id)).toEqual(['budget-short-month-tail']);
  }, 30000);
});
