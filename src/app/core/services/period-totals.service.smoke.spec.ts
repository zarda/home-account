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
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { TranslationService } from './translation.service';
import { PeriodTotalsService } from './period-totals.service';
import { TransactionWindowService, MAX_WINDOW } from './transaction-window.service';
import { Transaction } from '../../models';
import { sumByType } from '../utils/transaction-aggregation.utils';
import { endOfDay } from '../utils/transaction-date.utils';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
import { keepTheStorageWhereFound } from './testing/page-storage';
silenceFirebaseWarnings();

describe('PeriodTotalsService sweep (emulator smoke test)', () => {
  keepTheStorageWhereFound();

  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  const BASE = Date.UTC(2026, 5, 30, 12);
  const HOUR = 60 * 60 * 1000;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: ReturnType<typeof getFirestore>;
  let uid: string;
  let service: PeriodTotalsService;
  let currencyService: CurrencyService;
  let firestoreService: FirestoreService;

  const SEEDED: Transaction[] = Array.from({ length: 160 }, (_, i) => {
    const id = `txn-${String(i).padStart(4, '0')}`;
    const date = Timestamp.fromMillis(BASE - i * 18 * HOUR);
    if (i % 8 === 5 && i < 40) {
      return {
        id,
        type: 'income',
        amount: 100,
        currency: 'USD',
        amountInBaseCurrency: 100,
        exchangeRate: 1,
        categoryId: 'cat-salary',
        description: `income ${i}`,
        date,
        isRecurring: false
      } as Transaction;
    }
    if (i % 8 === 1 && i < 120) {
      return {
        id,
        type: 'expense',
        amount: 10,
        currency: 'EUR',
        amountInBaseCurrency: 10,
        exchangeRate: 1,
        categoryId: 'cat-food',
        description: `euro ${i}`,
        date,
        isRecurring: false
      } as Transaction;
    }
    return {
      id,
      type: 'expense',
      amount: 10,
      currency: 'USD',
      amountInBaseCurrency: 10,
      exchangeRate: 1,
      categoryId: 'cat-food',
      description: i === 60 ? 'Aurora telescope deposit' : `expense ${i}`,
      date,
      isRecurring: false
    } as Transaction;
  });

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `period-totals-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    localStorage.removeItem('home-account.exchangeRates');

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

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        PeriodTotalsService,
        TransactionWindowService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        {
          provide: AuthService,
          useValue: {
            userId: () => uid,
            currentUser: () => ({ preferences: { baseCurrency: 'USD' } })
          }
        },
        { provide: TranslationService, useValue: { t: (key: string) => key } }
      ]
    });

    service = TestBed.inject(PeriodTotalsService);
    firestoreService = TestBed.inject(FirestoreService);
    service.sweepPageSize = 50;

    currencyService = TestBed.inject(CurrencyService);
    await currencyService.ensureRatesLoaded();
    currencyService.exchangeRates.set(new Map([['USD', 1], ['EUR', 0.5]]));
  });

  function expectedTotals(rows: Transaction[]) {
    return sumByType(rows, t => currencyService.amountInBase(t, 'USD'));
  }

  it('sweeps the whole set beyond the window cap, matching the dashboard fold', async () => {
    await service.reset({});

    expect(service.status().kind).toBe('ready');
    const totals = service.totals()!;
    expect(totals.count).toBe(160);
    expect(totals.expense).toBe(1700);
    expect(totals.income).toBe(500);
    expect(totals.balance).toBe(-1200);
    expect(totals).toEqual(expectedTotals(SEEDED));
  });

  it('repairs corrupt foreign snapshots through the loaded table, never at 1:1', async () => {
    await service.reset({});

    const euroContribution = service.totals()!.expense - 1400;
    expect(euroContribution)
      .withContext('the seeded 0.5 rate differs from the compiled-in 0.92 and any live rate, so a fold that bypasses the loaded table, or runs before it, gives another figure')
      .toBe(300);
  });

  it('does not move while the window scrolls and trims', async () => {
    await service.reset({});
    const before = service.totals();

    const windowSource = TestBed.inject(TransactionWindowService);
    await windowSource.reset();
    for (let i = 0; i < 20 && !windowSource.reachedEnd(); i++) {
      await windowSource.fetchNext();
    }
    expect(windowSource.reachedEnd()).toBeTrue();
    expect(windowSource.reachedStart()).toBeFalse();
    expect(windowSource.window().length).toBeLessThan(SEEDED.length);
    expect(windowSource.window().length).toBeGreaterThanOrEqual(MAX_WINDOW);

    expect(service.totals()).toEqual(before);
  });

  it('applies a search over the whole swept set without re-reading', async () => {
    await service.reset({});

    const getPage = spyOn(firestoreService, 'getPage').and.callThrough();
    await service.reset({ searchQuery: 'aurora telescope' });

    expect(getPage).not.toHaveBeenCalled();
    expect(service.status().kind).toBe('ready');
    expect(service.totals()!.count).toBe(1);
    expect(service.totals()!.expense).toBe(10);
  });

  it('recounts and sweeps again on retry after a failed count', async () => {
    const count = spyOn(firestoreService, 'countDocuments').and.rejectWith(new Error('unavailable'));
    await service.reset({});
    expect(service.status().kind).toBe('unavailable');
    expect(service.totals()).toBeNull();

    count.and.callThrough();
    await expectAsync(service.retry()).toBeResolvedTo(true);

    expect(count).toHaveBeenCalledTimes(2);
    expect(service.status().kind).toBe('ready');
    expect(service.totals()!.count).toBe(160);
    expect(service.totals()).toEqual(expectedTotals(SEEDED));
  });

  it('scopes a server-side date range exactly', async () => {
    const startDate = new Date(BASE - 30 * 24 * HOUR);
    const endDate = new Date(BASE - 10 * 24 * HOUR);
    await service.reset({ startDate, endDate });

    const inRange = SEEDED.filter(
      t =>
        t.date.toMillis() >= startDate.getTime() &&
        t.date.toMillis() <= endOfDay(endDate).getTime()
    );
    expect(inRange.length).toBeGreaterThan(10);
    expect(service.totals()).toEqual(expectedTotals(inRange));
  });
});
