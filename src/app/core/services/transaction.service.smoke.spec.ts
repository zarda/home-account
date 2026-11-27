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
import { dayKey, parseDateInput } from '../utils/transaction-date.utils';
import { Transaction } from '../../models';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('TransactionService date ranges (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  let service: TransactionService;

  const row = (id: string, type: 'income' | 'expense', date: Date) => ({
    id,
    type,
    amount: 100,
    amountInBaseCurrency: 100,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: type === 'income' ? 'cat-salary' : 'cat-food',
    description: id,
    date: Timestamp.fromDate(date),
    isRecurring: false
  });

  const SEEDED = [
    row('smoke-range-2026-06', 'expense', new Date(2026, 5, 15, 12)),
    row('smoke-range-2026-07', 'income', new Date(2026, 6, 10, 12)),
    row('smoke-range-2025-06', 'expense', new Date(2025, 5, 15, 12)),
    row('smoke-range-2025-07', 'income', new Date(2025, 6, 10, 12)),
    row('smoke-range-2024-12', 'expense', new Date(2024, 11, 5, 12)),
    {
      ...row('smoke-range-2026-06-located', 'expense', new Date(2026, 5, 16, 12)),
      location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71, country: 'JP' }
    }
  ];

  const CURRENT_START = new Date(2026, 5, 1);
  const CURRENT_END = new Date(2026, 6, 31);
  const PRIOR_START = new Date(2025, 5, 1);
  const PRIOR_END = new Date(2025, 6, 31);

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `transaction-range-smoke-${Date.now()}`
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

  it('returns only the prior-year rows for a shifted range', async () => {
    const rows = await firstValueFrom(service.getTransactionsInRange(PRIOR_START, PRIOR_END));

    expect(rows.map(t => t.id)).toEqual(['smoke-range-2025-07', 'smoke-range-2025-06']);
  }, 20000);

  it('round-trips the country derived from a location', async () => {
    const rows = await firstValueFrom(service.getTransactionsInRange(CURRENT_START, CURRENT_END));
    const located = rows.find(t => t.id === 'smoke-range-2026-06-located');

    expect(located?.location).toEqual(
      jasmine.objectContaining({ name: 'Aoyama Market', country: 'JP' })
    );
  }, 20000);

  it('leaves the shared transactions signal untouched', async () => {
    await firstValueFrom(service.getByDateRange(CURRENT_START, CURRENT_END));
    const onScreen = ['smoke-range-2026-07', 'smoke-range-2026-06-located', 'smoke-range-2026-06'];
    expect(service.transactions().map(t => t.id)).toEqual(onScreen);

    await firstValueFrom(service.getTransactionsInRange(PRIOR_START, PRIOR_END));

    expect(service.transactions().map(t => t.id))
      .withContext('the reports page holds the current window here while it fetches the year-earlier one')
      .toEqual(onScreen);
  }, 20000);

  it('a bare getTransactions query cannot repaint the published window', async () => {
    await firstValueFrom(service.getByDateRange(CURRENT_START, CURRENT_END));
    const onScreen = service.transactions().map(t => t.id);
    expect(onScreen.length).toBeGreaterThan(0);

    const priorRows = await firstValueFrom(
      service.getTransactions({ startDate: PRIOR_START, endDate: PRIOR_END })
    );
    expect(priorRows.map(t => t.id)).not.toEqual(onScreen);

    expect(service.transactions().map(t => t.id)).toEqual(onScreen);
  }, 20000);

  it('includes both income and expense rows in the prior window', async () => {
    const rows = await firstValueFrom(service.getTransactionsInRange(PRIOR_START, PRIOR_END));

    expect(rows.map(t => t.type).sort())
      .withContext('a year-over-year income comparison needs both types, so no type filter belongs on this path')
      .toEqual(['expense', 'income']);
  }, 20000);

  it('getTransactionById emits null for an id with no document behind it', async () => {
    const result = await firstValueFrom(service.getTransactionById('smoke-does-not-exist'));

    expect(result).toBeNull();
  }, 20000);

  it('getEarliestTransactionDateFromServer resolves to the oldest row\'s date', async () => {
    const earliest = await service.getEarliestTransactionDateFromServer();

    expect(earliest)
      .withContext('the seeded December 2024 row stays the oldest in any case order: every row the describes below write is dated 2026')
      .toEqual(new Date(2024, 11, 5, 12));
  }, 20000);

  describe('a date-only receipt date', () => {
    const AUGUST_START = new Date(2026, 7, 1);
    const AUGUST_END = new Date(2026, 7, 31);
    let id: string;

    beforeEach(async () => {
      id = await service.addTransaction({
        type: 'income',
        amount: 42.5,
        currency: 'USD',
        categoryId: 'cat-salary',
        description: 'First of the month',
        date: parseDateInput('2026-08-01')!
      });
    });

    afterEach(async () => {
      await deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined);
    });

    it('falls inside the month the receipt names', async () => {
      const rows = await firstValueFrom(service.getTransactionsInRange(AUGUST_START, AUGUST_END));

      expect(rows.map(t => t.id)).toContain(id);
    }, 20000);

    it('does not fall into the month before it', async () => {
      const rows = await firstValueFrom(
        service.getTransactionsInRange(new Date(2026, 6, 1), new Date(2026, 6, 31))
      );

      expect(rows.map(t => t.id)).not.toContain(id);
    }, 20000);

    it('reads back as the first of August, not the last of July', async () => {
      const snapshot = await getDoc(doc(firestore, `users/${uid}/transactions/${id}`));

      expect(dayKey((snapshot.data()!['date'] as Timestamp).toDate())).toBe('2026-08-01');
    }, 20000);
  });

  describe('budget period round-trip', () => {
    const written: string[] = [];

    afterAll(async () => {
      await Promise.all(
        written.map(id =>
          deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined)
        )
      );
    });

    const add = async (period?: 'weekly' | 'monthly' | 'yearly') => {
      const id = await service.addTransaction({
        type: 'income',
        amount: 100,
        currency: 'USD',
        categoryId: 'cat-salary',
        description: 'Period round-trip',
        date: new Date(2026, 5, 20, 12),
        ...(period ? { period } : {})
      });
      written.push(id);
      return id;
    };

    const stored = async (id: string) =>
      (await getDoc(doc(firestore, `users/${uid}/transactions/${id}`))).data() ?? {};

    it('keeps the period through a real write and read back', async () => {
      const id = await add('monthly');
      expect((await stored(id))['period']).toBe('monthly');
    }, 20000);

    it('omits the field entirely when no period was chosen', async () => {
      const id = await add();
      expect('period' in (await stored(id))).toBeFalse();
    }, 20000);

    it('removes the field when the period is cleared, rather than leaving the old one', async () => {
      const id = await add('monthly');

      await service.updateTransaction(id, { period: undefined });

      expect('period' in (await stored(id))).toBeFalse();
    }, 20000);
  });

  describe('name-only location round-trip', () => {
    const written: string[] = [];

    afterAll(async () => {
      await Promise.all(
        written.map(id =>
          deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined)
        )
      );
    });

    it('stores a name-only location the import writes', async () => {
      const id = await service.addTransaction({
        type: 'income',
        amount: 100,
        currency: 'USD',
        categoryId: 'cat-salary',
        description: 'Name-only location',
        date: new Date(2026, 5, 20, 12),
        location: { name: 'Shibuya' }
      });
      written.push(id);

      const stored = (await getDoc(doc(firestore, `users/${uid}/transactions/${id}`))).data() ?? {};
      expect(stored['location'])
        .withContext('a name with no coordinates or country, the narrow map a receipt import writes, takes the other branch of the country rule')
        .toEqual({ name: 'Shibuya' });
    }, 20000);

    it('stores a location carrying only a country', async () => {
      const id = await service.addTransaction({
        type: 'expense',
        amount: 12,
        currency: 'KRW',
        categoryId: 'cat-food',
        description: 'Country-only location',
        date: new Date(2026, 5, 21, 12),
        location: { country: 'KR' }
      });
      written.push(id);

      const stored = (await getDoc(doc(firestore, `users/${uid}/transactions/${id}`))).data() ?? {};
      expect(stored['location']).toEqual({ country: 'KR' });
    }, 20000);
  });

  describe('the country filter', () => {
    it('reads only the transactions recorded in one country', async () => {
      const rows = await firstValueFrom(service.getTransactions({ country: 'JP' }));

      expect(rows.map(r => r.id)).toEqual(['smoke-range-2026-06-located']);
    }, 20000);

    it('reads nothing for a country no row records', async () => {
      const rows = await firstValueFrom(service.getTransactions({ country: 'BR' }));

      expect(rows).toEqual([]);
    }, 20000);
  });
});
