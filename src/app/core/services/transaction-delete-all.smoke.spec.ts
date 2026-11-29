import { TestBed } from '@angular/core/testing';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  Firestore,
  Timestamp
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

describe('TransactionService.deleteAllTransactions (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  /**
   * The suite's own anonymous account: every case wipes its transactions, so
   * no other suite's rows may live there.
   */
  let uid: string;
  let service: TransactionService;
  let firestoreService: FirestoreService;

  const row = (id: string, date: Date) => ({
    id,
    type: 'expense' as const,
    amount: 100,
    amountInBaseCurrency: 100,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat-food',
    description: id,
    date: Timestamp.fromDate(date),
    isRecurring: false
  });

  const SEEDED = [
    row('smoke-wipe-a', new Date(2026, 5, 15, 12)),
    row('smoke-wipe-b', new Date(2026, 6, 10, 12)),
    row('smoke-wipe-c', new Date(2026, 7, 2, 12)),
    row('smoke-wipe-d', new Date(2026, 7, 20, 12))
  ];

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `transaction-delete-all-smoke-${Date.now()}`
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
        TransactionService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        {
          provide: CurrencyService,
          useValue: { amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount }
        },
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined } }
      ]
    });
    service = TestBed.inject(TransactionService);
    firestoreService = TestBed.inject(FirestoreService);

    await Promise.all(
      SEEDED.map(({ id, ...data }) =>
        setDoc(doc(firestore, `users/${uid}/transactions/${id}`), { ...data, userId: uid })
      )
    );
  });

  it('deletes every document when nothing has ever been subscribed', async () => {
    expect(service.transactions()).toEqual([]);

    const deleted = await service.deleteAllTransactions();

    expect(deleted).toBe(SEEDED.length);
    const remaining = await firestoreService.getCollection<Transaction>(
      `users/${uid}/transactions`
    );
    expect(remaining).toEqual([]);
  }, 30000);

  it('deletes rows outside the window the signal happens to hold', async () => {
    service.transactions.set([{ ...SEEDED[0], userId: uid } as unknown as Transaction]);

    const deleted = await service.deleteAllTransactions();

    expect(deleted).toBe(SEEDED.length);
    const remaining = await firestoreService.getCollection<Transaction>(
      `users/${uid}/transactions`
    );
    expect(remaining).toEqual([]);
    expect(service.transactions()).toEqual([]);
  }, 30000);
});
