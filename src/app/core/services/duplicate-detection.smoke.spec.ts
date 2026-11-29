import { TestBed } from '@angular/core/testing';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  Auth
} from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  deleteDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { StorageService } from './storage.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { TransactionService } from './transaction.service';
import { DuplicateDetectionService } from './duplicate-detection.service';
import { CategorizedImportTransaction, Transaction } from '../../models';
import { addMonths } from '../utils/transaction-date.utils';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
import { stripProviderKeys } from './testing/provider-keys';
silenceFirebaseWarnings();
stripProviderKeys();

describe('DuplicateDetectionService source of truth (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  const WARM_CATEGORY = 'cat-duplicate-source-warm';
  const COLD_CATEGORY = 'cat-duplicate-source-cold';

  const WARM_ID = 'smoke-duplicate-source-warm';
  const TWIN_ID = 'smoke-duplicate-source-twin';

  const EMAIL = `duplicate-source-${Date.now()}@smoke.test`;
  const PASSWORD = 'duplicate-source-smoke';

  let writerApp: FirebaseApp;
  let writerFirestore: Firestore;
  let app: FirebaseApp;
  let firestore: Firestore;
  let uid: string;
  let transactionService: TransactionService;
  let service: DuplicateDetectionService;
  let warmListener: Subscription | null = null;

  /**
   * Three months back on the real clock, not jasmine.clock(): the check windows
   * its query around the import row's own date, so the seeded day need only be
   * old enough to miss whatever a neighbouring suite writes.
   */
  const anchor = addMonths(new Date(), -3);
  const DAY = new Date(anchor.getFullYear(), anchor.getMonth(), 12, 12, 0, 0);

  const TWIN_AMOUNT = 87.65;
  const TWIN_DESCRIPTION = 'Harbour bakery';

  const expenseRow = (
    id: string,
    categoryId: string,
    amount: number,
    description: string
  ) => ({
    id,
    userId: uid,
    type: 'expense' as const,
    amount,
    amountInBaseCurrency: amount,
    exchangeRate: 1,
    currency: 'USD',
    categoryId,
    description,
    date: Timestamp.fromDate(DAY),
    isRecurring: false
  });

  const importRow = (): CategorizedImportTransaction => ({
    id: 'import-duplicate-source-1',
    description: TWIN_DESCRIPTION,
    amount: TWIN_AMOUNT,
    currency: 'USD',
    date: DAY,
    type: 'expense',
    suggestedCategoryId: COLD_CATEGORY,
    categoryConfidence: 0.9,
    isDuplicate: false,
    selected: true
  });

  const connect = (name: string): { app: FirebaseApp; auth: Auth; firestore: Firestore } => {
    const created = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' }, name);
    const createdAuth = getAuth(created);
    connectAuthEmulator(createdAuth, AUTH_URL, { disableWarnings: true });
    const createdFirestore = getFirestore(created);
    connectFirestoreEmulator(createdFirestore, FIRESTORE_HOST, FIRESTORE_PORT);
    return { app: created, auth: createdAuth, firestore: createdFirestore };
  };

  beforeAll(async () => {
    const stamp = Date.now();
    const writer = connect(`duplicate-detection-source-smoke-writer-${stamp}`);
    writerApp = writer.app;
    writerFirestore = writer.firestore;

    const credential = await createUserWithEmailAndPassword(writer.auth, EMAIL, PASSWORD);
    uid = credential.user.uid;

    await Promise.all([
      setDoc(
        doc(writerFirestore, `users/${uid}/transactions/${WARM_ID}`),
        expenseRow(WARM_ID, WARM_CATEGORY, 12.34, 'Ferry ticket')
      ),
      setDoc(
        doc(writerFirestore, `users/${uid}/transactions/${TWIN_ID}`),
        expenseRow(TWIN_ID, COLD_CATEGORY, TWIN_AMOUNT, TWIN_DESCRIPTION)
      )
    ]);

    const reader = connect(`duplicate-detection-source-smoke-${stamp}`);
    app = reader.app;
    firestore = reader.firestore;
    await signInWithEmailAndPassword(reader.auth, EMAIL, PASSWORD);
  });

  afterAll(async () => {
    warmListener?.unsubscribe();
    await Promise.all(
      [WARM_ID, TWIN_ID].map(id =>
        deleteDoc(doc(writerFirestore, `users/${uid}/transactions/${id}`)).catch(() => undefined)
      )
    );
    await deleteApp(app).catch(() => undefined);
    await deleteApp(writerApp).catch(() => undefined);
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TransactionService,
        DuplicateDetectionService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        {
          provide: CurrencyService,
          useValue: {
            ensureRatesLoaded: async () => undefined,
            getExchangeRate: () => 1,
            convert: (amount: number) => amount,
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount
          }
        },
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined } }
      ]
    });
    transactionService = TestBed.inject(TransactionService);
    service = TestBed.inject(DuplicateDetectionService);
  });

  it('flags a twin the warmed cache never held', async () => {
    const warmed = await new Promise<Transaction[]>(resolve => {
      warmListener = transactionService
        .getExpensesInRange(DAY, DAY, WARM_CATEGORY)
        .subscribe(rows => {
          if (rows.length === 1) {
            resolve(rows);
          }
        });
    });
    expect(warmed.map(row => row.id))
      .withContext('the held listener must cache the day without the twin')
      .toEqual([WARM_ID]);

    const checks = await service.checkDuplicates([importRow()]);

    expect(checks.length).toBe(1);
    expect(checks[0].isDuplicate)
      .withContext('the stored twin is outside the warmed window and must still be found')
      .toBeTrue();
    expect(checks[0].matchType).toBe('exact');
    expect(checks[0].existingTransactionId).toBe(TWIN_ID);
  }, 30000);

  it('does not call a same-day refund a twin of the purchase it returns', async () => {
    const refund: CategorizedImportTransaction = {
      ...importRow(),
      id: 'import-duplicate-source-refund',
      type: 'income'
    };

    const checks = await service.checkDuplicates([importRow(), refund]);

    const purchase = checks.find(c => c.transactionId === importRow().id);
    expect(purchase?.matchType)
      .withContext('the same purchase imported twice is an exact duplicate')
      .toBe('exact');
    expect(purchase?.existingTransactionId).toBe(TWIN_ID);

    const refunded = checks.find(c => c.transactionId === refund.id);
    expect(refunded?.isDuplicate)
      .withContext('a refund is never a duplicate of the purchase it returns')
      .toBeFalse();
    expect(refunded?.matchType).toBe('none');
    expect(refunded?.existingTransactionId).toBeUndefined();
  }, 30000);
});
