/**
 * The transaction form's tags and location, and its one scan that reaches Firestore, against the
 * emulators with firestore.rules live: the unit spec mocks TransactionService, so only here is the
 * form → DTO → Firestore → rules chain shown to accept tags and location, and a scanned on-device
 * refund stored as income on the category the user picks, the reader's grades left out. A save
 * through the same path raises its one notice, *Added* with View, through the real
 * NotificationService once the row is stored (#574); no catalog is served, so its words are their
 * keys, and afterEach takes down whatever notice a case left up. The last
 * case deletes the Firebase app while its injector lives, and no case's module is torn down, since
 * the library @angular/fire routes Firestore's late callbacks through the injector of the call, and a
 * destroyed one fails afterAll with NG0205; so the cases run in declaration order.
 */
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY, of } from 'rxjs';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  doc,
  deleteDoc,
  getDocs,
  query,
  where,
  Firestore
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';

import { TransactionFormComponent } from './transaction-form/transaction-form.component';
import { FirestoreService } from '../../core/services/firestore.service';
import { StorageService } from '../../core/services/storage.service';
import { TransactionService } from '../../core/services/transaction.service';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { BudgetService } from '../../core/services/budget.service';
import { ReceiptQuotaService } from '../../core/services/receipt-quota.service';
import { AIStrategyService } from '../../core/services/ai-strategy.service';
import { AIImportService } from '../../core/services/ai-import.service';
import { ReceiptToNoteService } from '../../core/services/receipt-to-note.service';
import { PwaService } from '../../core/services/pwa.service';
import { CategoryService } from '../../core/services/category.service';
import { ReceiptAttemptService } from '../../core/services/receipt-attempt.service';
import { TagSuggestionService } from '../../core/services/tag-suggestion.service';
import { GroundingHistoryService } from '../../core/services/grounding-history.service';
import { NOTIFICATION_DURATION_MS, NotificationService } from '../../core/services/notification.service';
import { Transaction } from '../../models';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { provideNoMotion } from '../../core/services/testing';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();
stripProviderKeys();

describe('TransactionFormComponent tags and location (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const STORAGE_HOST = '127.0.0.1';
  const STORAGE_PORT = 9199;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;

  const createdDescriptions: string[] = [];

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `transaction-form-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    storage = getStorage(app);
    connectStorageEmulator(storage, STORAGE_HOST, STORAGE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  /** Runs at the tail of the LAST spec, while its injector is alive. */
  async function teardownFirebase(): Promise<void> {
    for (const description of createdDescriptions) {
      const snapshot = await getDocs(
        query(
          collection(firestore, `users/${uid}/transactions`),
          where('description', '==', description)
        )
      ).catch(() => null);
      for (const row of snapshot?.docs ?? []) {
        await deleteDoc(doc(firestore, `users/${uid}/transactions/${row.id}`)).catch(() => undefined);
      }
    }
    await new Promise(resolve => setTimeout(resolve, 300));
    await deleteApp(app).catch(() => undefined);
    await new Promise(resolve => setTimeout(resolve, 300));
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TransactionFormComponent],
      providers: [
        provideHttpClient(),
        provideNoMotion(),
        provideAppDatepicker(),
        TransactionService,
        FirestoreService,
        StorageService,
        { provide: Firestore, useValue: firestore },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        {
          provide: CurrencyService,
          useValue: {
            ensureRatesLoaded: async () => undefined,
            getExchangeRate: () => 1,
            amountInBase: (t: Transaction) => t.amountInBaseCurrency,
            getSupportedCurrencies: () => [{ code: 'USD', name: 'US Dollar', symbol: '$' }]
          }
        },
        { provide: BudgetService, useValue: { recalculateBudgetsForCategory: async () => undefined } },
        {
          provide: ReceiptQuotaService,
          useValue: {
            canAddImages: async () => true,
            noteImagesAdded: () => undefined,
            noteImagesRemoved: () => undefined
          }
        },
        {
          provide: AIStrategyService,
          useValue: {
            hasAnyEngine: () => false,
            canProcessNow: () => false,
            canUseCloud: () => false,
            processReceipt: async () => { throw new Error('AI is inert in this suite'); },
            suggestCategory: async () => null,
          }
        },
        { provide: AIImportService, useValue: {} },
        { provide: ReceiptToNoteService, useValue: {} },
        { provide: MatDialog, useValue: { openDialogs: [], afterOpened: EMPTY, open: () => ({ afterClosed: () => of(false) }) } },
        {
          provide: MatDialogRef,
          useValue: { close: () => undefined, afterClosed: () => of(undefined) }
        },
        { provide: PwaService, useValue: { isOnline: () => true } },
        { provide: MAT_DIALOG_DATA, useValue: { mode: 'add' } }
      ],
      teardown: { destroyAfterEach: false }
    })
      .overrideComponent(TransactionFormComponent, { set: { imports: [], template: '' } })
      .compileComponents();
  });

  afterEach(async () => {
    const snackBar = TestBed.inject(MatSnackBar);
    const up = snackBar._openedSnackBarRef;
    if (!up) return;
    const gone = new Promise<void>(resolve => up.afterDismissed().subscribe(() => resolve()));
    snackBar.dismiss();
    await Promise.race([gone, new Promise(resolve => setTimeout(resolve, 2000))]);
  });

  const readBack = async (description: string): Promise<Record<string, unknown>> => {
    const snapshot = await getDocs(
      query(
        collection(firestore, `users/${uid}/transactions`),
        where('description', '==', description)
      )
    );
    expect(snapshot.size).toBe(1);
    return snapshot.docs[0].data() as Record<string, unknown>;
  };

  it('persists typed tags and location through the real write path', async () => {
    const description = `smoke-tags-location-${Date.now()}`;
    createdDescriptions.push(description);

    const fixture = TestBed.createComponent(TransactionFormComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();

    component.form.patchValue({
      type: 'expense',
      amount: '12.5',
      currency: 'USD',
      categoryId: 'food_groceries',
      description,
      date: new Date(),
      locationName: 'Aoyama Market'
    });
    const chipInput = { clear: () => undefined };
    component.addTag({ value: 'Groceries', chipInput } as never);
    component.addTag({ value: 'reimbursable', chipInput } as never);
    component.locationCoords.set({ lat: 35.66, lng: 139.71 });

    await component.onSubmit();

    const row = await readBack(description);
    expect(row['tags']).toEqual(['groceries', 'reimbursable']);
    expect(row['location']).toEqual({
      name: 'Aoyama Market', lat: 35.66, lng: 139.71, country: 'JP',
    });

    fixture.destroy();
  }, 20000);

  it('raises one notice, Added with View, once the real write path has stored the row', async () => {
    const description = `smoke-save-notice-${Date.now()}`;
    createdDescriptions.push(description);

    const notifications = TestBed.inject(NotificationService);
    const withAction = spyOn(notifications, 'withAction').and.callThrough();
    const plain = [
      spyOn(notifications, 'success').and.callThrough(),
      spyOn(notifications, 'info').and.callThrough(),
      spyOn(notifications, 'error').and.callThrough(),
    ];
    const transactions = TestBed.inject(TransactionService);
    const order: string[] = [];
    const add = transactions.addTransaction.bind(transactions);
    spyOn(transactions, 'addTransaction').and.callFake(async (...args: Parameters<TransactionService['addTransaction']>) => {
      const id = await add(...args);
      order.push(`stored, ${withAction.calls.count()} notices raised before it`);
      return id;
    });

    const fixture = TestBed.createComponent(TransactionFormComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();
    component.form.patchValue({
      type: 'expense',
      amount: '4.2',
      currency: 'USD',
      categoryId: 'food_groceries',
      description,
      date: new Date()
    });

    await component.onSubmit();

    const row = await readBack(description);
    expect(row['amount']).withContext("the stored row's amount").toBe(4.2);
    expect(order).withContext('the write, resolved with no notice yet raised').toEqual(['stored, 0 notices raised before it']);
    expect(withAction.calls.count()).withContext('notices with an action raised by the save').toBe(1);
    const [message, action, options] = withAction.calls.mostRecent().args;
    expect(message).withContext("the notice's words, the key here").toBe('transactions.added');
    expect(action).withContext("the notice's action, the key here").toBe('common.view');
    expect(options?.durationMs).withContext('how long the notice stays').toBe(NOTIFICATION_DURATION_MS.success);
    expect(plain.map(spy => spy.calls.count())).withContext('success, info and error notices beside it').toEqual([0, 0, 0]);

    const shown = (): HTMLElement | null => document.querySelector<HTMLElement>('.mat-mdc-snack-bar-container');
    const deadline = Date.now() + 2000;
    while (!shown()?.querySelector('.mat-mdc-snack-bar-action') && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(shown()?.querySelector('.mat-mdc-simple-snack-bar > .mat-mdc-snack-bar-label')?.textContent?.trim())
      .withContext('the words of the notice on screen')
      .toBe('transactions.added');
    expect(shown()?.querySelector('.mat-mdc-snack-bar-action')?.textContent?.trim())
      .withContext('the action of the notice on screen')
      .toBe('common.view');

    fixture.destroy();
  }, 20000);

  it('files a scanned on-device refund as income, and saves it once the user picks an income category', async () => {
    const description = `smoke-scanned-refund-${Date.now()}`;
    createdDescriptions.push(description);

    const strategy = TestBed.inject(AIStrategyService);
    spyOn(strategy, 'canProcessNow').and.returnValue(true);
    spyOn(strategy, 'processReceipt').and.resolveTo({
      transactions: [{
        date: new Date(),
        description,
        amount: 12.8,
        type: 'income',
        currency: 'USD',
        confidence: 0.8,
        source: 'native',
        suggestedCategoryId: 'food',
        fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 },
      }],
      source: 'native',
      confidence: 0.8,
      processingTimeMs: 1,
    });
    spyOn(TestBed.inject(ReceiptAttemptService), 'begin').and.returnValue({
      succeeded: () => undefined,
      failed: () => undefined,
      queued: () => undefined,
    });
    spyOn(TestBed.inject(TagSuggestionService), 'suggest').and.resolveTo([[]]);
    spyOn(TestBed.inject(GroundingHistoryService), 'recent').and.resolveTo([]);

    const fixture = TestBed.createComponent(TransactionFormComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();

    const categories = TestBed.inject(CategoryService);
    const deadline = Date.now() + 10000;
    while (categories.incomeCategories().length === 0 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(categories.incomeCategories().length).toBeGreaterThan(0);

    await (component as unknown as { scanReceipt: (file: File) => Promise<void> })
      .scanReceipt(new File(['x'], 'refund.jpg', { type: 'image/jpeg' }));

    expect(component.form.get('type')?.value).toBe('income');
    expect(component.form.get('categoryId')?.value).toBe('');

    component.form.patchValue({ categoryId: 'other_income' });
    await component.onSubmit();

    const row = await readBack(description);
    expect(row['type']).toBe('income');
    expect(row['categoryId']).toBe('other_income');
    expect('fieldConfidence' in row)
      .withContext("the reader's grades, the form's to show and not the ledger's to keep")
      .toBeFalse();

    fixture.destroy();
  }, 30000);

  it('degrades to a name-only location when geolocation is denied', async () => {
    const description = `smoke-location-denied-${Date.now()}`;
    createdDescriptions.push(description);

    const fixture = TestBed.createComponent(TransactionFormComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();

    spyOn(navigator.geolocation, 'getCurrentPosition').and.callFake((success, error) => {
      (error as PositionErrorCallback)({ code: 1 } as GeolocationPositionError);
    });
    component.useMyLocation();

    component.form.patchValue({
      type: 'expense',
      amount: '8',
      currency: 'USD',
      categoryId: 'food_groceries',
      description,
      date: new Date(),
      locationName: 'Aoyama Market'
    });

    await component.onSubmit();

    const row = await readBack(description);
    const location = row['location'] as Record<string, unknown>;
    expect(location['name']).toBe('Aoyama Market');
    expect('lat' in location).toBeFalse();
    expect('lng' in location).toBeFalse();

    fixture.destroy();
    await teardownFirebase();
  }, 30000);
});
