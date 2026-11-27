// Import the Firebase SDK through @angular/fire (not the root `firebase/*`
// packages). @angular/fire bundles its own pinned Firebase major, and mixing
// the two produces instances that do not interoperate.
/**
 * The transaction form's tags and location, and its one scan that reaches Firestore, against the
 * emulators with firestore.rules live: the unit spec mocks TransactionService, so only here is the
 * form → DTO → Firestore → rules chain shown to accept tags and location, and a scanned on-device
 * refund stored as income on the category the user picks, the reader's grades left out. The last
 * case deletes the Firebase app while its injector lives, and no case's module is torn down, since
 * the library @angular/fire routes Firestore's late callbacks through the injector of the call, and a
 * destroyed one fails afterAll with NG0205; so the cases run in declaration order.
 */
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { of } from 'rxjs';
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
import { Transaction } from '../../models';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { provideNoMotion } from '../../core/services/testing';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

/**
 * Integration smoke test for the transaction form's tag and location fields
 * against the emulators: the real component driving the real
 * TransactionService/FirestoreService, with firestore.rules live.
 *
 * The unit spec mocks TransactionService, so nothing there proves the
 * form → DTO → Firestore → rules chain actually accepts tags and location —
 * which is the whole point of surfacing fields that were persisted-only.
 * It also carries the one in-form scan that has to reach Firestore: a scanned
 * on-device refund is filed as income and stored on the income category the
 * user picks, with the reader's grades left out of the document.
 *
 * The component renders headlessly (template overridden), as its unit spec
 * does: the chip input and the geolocation button are unit-tested; what only
 * the emulator can prove is what lands in the document.
 *
 * Note: `| translate` renders raw keys under Karma because src/assets/i18n
 * is not served by the test asset config.
 *
 * Teardown follows app.smoke.spec.ts: the SDK is terminated (deleteApp)
 * inside the LAST spec while its injector is alive, and the test module is
 * kept undestroyed — @angular/fire routes Firestore's late async callbacks
 * through the injector captured at call time, and a destroyed one turns
 * those no-op callbacks into NG0205 crashes in afterAll.
 *
 * Runs only under the emulators:
 *   npm run test:smoke
 * (CI wraps it with `firebase emulators:exec --only auth,storage,firestore`.)
 */
// Declaration order matters: the last spec tears the shared SDK down.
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
    // Sweep every row this suite wrote, looked up by description.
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
        // Rates play no part; the real service fetches in its constructor.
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
        // AI stays inert: this suite is about what the form persists. The real
        // AIStrategyService would pull in the provider-key read, the native
        // plugins and a constructor effect over the stubbed AuthService, none
        // of which this suite has any use for. The one case that scans wakes
        // what it needs of this double itself.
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
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(false) }) } },
        {
          provide: MatDialogRef,
          useValue: { close: () => undefined, afterClosed: () => of(undefined) }
        },
        // The form asks whether a split can be written at all; the real
        // service would register window and service-worker listeners here.
        { provide: PwaService, useValue: { isOnline: () => true } },
        { provide: MAT_DIALOG_DATA, useValue: { mode: 'add' } }
      ],
      // Keep the module (and its injector) alive after each spec — see the
      // header note on NG0205.
      teardown: { destroyAfterEach: false }
    })
      .overrideComponent(TransactionFormComponent, { set: { imports: [], template: '' } })
      .compileComponents();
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

    // The document made it through firestore.rules with every field intact,
    // including the country derived from the coordinates on device — the rules
    // now check its shape, so a bad one would be rejected here rather than
    // stored.
    const row = await readBack(description);
    expect(row['tags']).toEqual(['groceries', 'reimbursable']);
    expect(row['location']).toEqual({
      name: 'Aoyama Market', lat: 35.66, lng: 139.71, country: 'JP',
    });

    fixture.destroy();
  }, 20000);

  it('files a scanned on-device refund as income, and saves it once the user picks an income category', async () => {
    const description = `smoke-scanned-refund-${Date.now()}`;
    createdDescriptions.push(description);

    // The suite's AI double, woken for this one scan: the live state of a
    // phone that can scan (the direct scanReceipt call below does not ask),
    // and a refund as the on-device reader hands it back. No device lane can
    // name an income category, because the model is offered the expense side
    // alone, so the refund names the category of the goods going back.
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
    // What else a scan reaches: the attempt's event and failure record, and
    // the tag offer's round-trip. None of it is what this case is about.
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

    // The form asked for the live catalogue in its constructor; the scan's
    // category is looked up in it, so it has to have arrived.
    const categories = TestBed.inject(CategoryService);
    const deadline = Date.now() + 10000;
    while (categories.incomeCategories().length === 0 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(categories.incomeCategories().length).toBeGreaterThan(0);

    // Straight to the scan, as the unit spec does: a queued photo would be
    // uploaded with the save, and the receipt path is another suite's.
    await (component as unknown as { scanReceipt: (file: File) => Promise<void> })
      .scanReceipt(new File(['x'], 'refund.jpg', { type: 'image/jpeg' }));

    expect(component.form.get('type')?.value).toBe('income');
    // food is not on the income side, so the required field asks.
    expect(component.form.get('categoryId')?.value).toBe('');

    component.form.patchValue({ categoryId: 'other_income' });
    await component.onSubmit();

    const row = await readBack(description);
    expect(row['type']).toBe('income');
    expect(row['categoryId']).toBe('other_income');
    // The reader's grades were the form's to show, never the ledger's to keep.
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
    // Denial leaves no coordinates behind — name-only, exactly as typed.
    expect('lat' in location).toBeFalse();
    expect('lng' in location).toBeFalse();

    // Last spec: terminate the SDK while this injector is still alive.
    fixture.destroy();
    await teardownFirebase();
  }, 30000);
});
