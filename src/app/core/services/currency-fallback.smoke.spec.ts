import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  deleteDoc,
  Firestore
} from '@angular/fire/firestore';

import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { StorageService } from './storage.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { TransactionService } from './transaction.service';
import { Transaction } from '../../models';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('Currency fallback ladder (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const RATES_API_PREFIX = 'https://open.er-api.com/';
  const HOUR_MS = 60 * 60 * 1000;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;

  const createdTransactions: string[] = [];

  /** How the intercepted rates endpoint fails; each spec picks its shape. */
  let ratesFailure: 'reject' | 'error-body';
  /** Every URL the fetch fake saw, so specs can prove the ladder really ran. */
  let fetchedUrls: string[];

  beforeAll(async () => {
    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `currency-fallback-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterAll(async () => {
    await Promise.all(
      createdTransactions.map(id =>
        deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined)
      )
    );
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    ratesFailure = 'reject';
    fetchedUrls = [];

    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({
        rates: { USD: 1, JPY: 157, MXN: 17.2 },
        lastUpdatedMs: Date.now() - 13 * HOUR_MS
      })
    );

    const realFetch = window.fetch.bind(window);
    spyOn(window, 'fetch').and.callFake(((input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      fetchedUrls.push(url);
      if (url.startsWith(RATES_API_PREFIX)) {
        return ratesFailure === 'reject'
          ? Promise.reject(new Error('rates endpoint unreachable'))
          : Promise.resolve(
              new Response(
                JSON.stringify({ result: 'error', 'error-type': 'rate-limited' }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
              )
            );
      }
      return realFetch(input, init);
    }) as typeof window.fetch);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        TransactionService,
        CurrencyService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined } }
      ]
    });
  });

  afterEach(() => {
    localStorage.removeItem(RATES_CACHE_KEY);
  });

  /**
   * Injected inside each spec, after ratesFailure is set: CurrencyService
   * starts its initialization chain the moment the injector constructs it.
   */
  function buildTransactionService(): TransactionService {
    return TestBed.inject(TransactionService);
  }

  async function addYenRow(service: TransactionService): Promise<Transaction | undefined> {
    const id = await service.addTransaction({
      type: 'expense',
      amount: 1000,
      currency: 'JPY',
      categoryId: 'cat-food',
      description: 'Offline ramen',
      date: new Date(2026, 7, 10, 12)
    });
    createdTransactions.push(id);

    const snapshot = await getDoc(doc(firestore, `users/${uid}/transactions/${id}`));
    return snapshot.data() as Transaction | undefined;
  }

  function expectCachedRateSnapshot(row: Transaction | undefined): void {
    expect(row?.exchangeRate).toBeCloseTo(1 / 157, 6);
    expect(row?.exchangeRate).not.toBeCloseTo(1 / 149.5, 6);
    expect(row?.exchangeRate).not.toBe(1);
    expect(row?.amountInBaseCurrency).toBeCloseTo(1000 / 157, 4);
    expect(row?.amountInBaseCurrency).not.toBe(1000);
    expect(row?.baseCurrency).toBe('USD');
    expect(fetchedUrls.some(url => url.startsWith(RATES_API_PREFIX))).toBeTrue();
    expect(TestBed.inject(CurrencyService).rateSource()).toBe('expired');
  }

  function expectConstantsRateSnapshot(row: Transaction | undefined): void {
    expect(row?.exchangeRate).toBeCloseTo(1 / 149.5, 6);
    expect(row?.exchangeRate).not.toBeCloseTo(1 / 157, 6);
    expect(row?.exchangeRate).not.toBe(1);
    expect(row?.amountInBaseCurrency).toBeCloseTo(1000 / 149.5, 4);
    expect(row?.amountInBaseCurrency).not.toBe(1000);
    expect(row?.baseCurrency).toBe('USD');
    expect(fetchedUrls.some(url => url.startsWith(RATES_API_PREFIX))).toBeTrue();

    const currency = TestBed.inject(CurrencyService);
    expect(currency.rateSource()).toBe('fallback');
    expect(currency.lastUpdated()).toBeNull();
  }

  it('persists a row converted through the expired cache when the rates endpoint is down', async () => {
    ratesFailure = 'reject';
    const service = buildTransactionService();

    const row = await addYenRow(service);

    expectCachedRateSnapshot(row);
  }, 30000);

  it('persists a row converted through the expired cache when the API answers 200 with an error body', async () => {
    ratesFailure = 'error-body';
    const service = buildTransactionService();

    const row = await addYenRow(service);

    expectCachedRateSnapshot(row);
  }, 30000);

  it('persists a row converted through the compiled-in constants when this device has never cached a table', async () => {
    localStorage.removeItem(RATES_CACHE_KEY);
    ratesFailure = 'reject';
    const service = buildTransactionService();

    const row = await addYenRow(service);

    expectConstantsRateSnapshot(row);
  }, 30000);
});
