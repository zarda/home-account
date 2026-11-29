/**
 * The doors onto a transaction's stored receipt, the desktop list icon and the phone's trailing
 * menu, on the real route with the real overlays and providers and the emulators behind the page's
 * reads: the unit specs mount the dialog on stubs, so only here does a door open it on the image
 * really stored, and the lens beside it leave the transaction untouched. The last case deletes the
 * Firebase app while its injector lives, after the exchange-rate load, which would otherwise outlive
 * the app and stall the browser, has settled and the page's listeners are closed; so no case may
 * follow it, and the cases run in declaration order.
 */
import { Injector, Provider, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { provideAppCharts } from '../../core/config/chart.config';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  doc,
  setDoc,
  getDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { MediaMatcher } from '@angular/cdk/layout';
import { BehaviorSubject } from 'rxjs';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { StorageService } from '../../core/services/storage.service';
import { ReceiptTranslationService } from '../../core/services/receipt-translation.service';
import { FakeMediaMatcher, MockAuthService, createMockUser, keepTheThemeWhereFound, provideNoMotion } from '../../core/services/testing';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

/**
 * A minimal but genuinely decodable PNG (1x1, from a base64 literal) rather
 * than `new Blob(['img'])`: this goes to the real Storage emulator and is
 * then rendered by a real `<img>` tag, which needs bytes it can actually
 * decode to avoid a broken-image console error.
 */
const RECEIPT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function receiptFile(): File {
  const bytes = Uint8Array.from(atob(RECEIPT_PNG_BASE64), c => c.charCodeAt(0));
  return new File([bytes], 'receipt.png', { type: 'image/png' });
}

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();
stripProviderKeys();

describe('Receipt viewer doors and lens (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const SPEC_TIMEOUT = 60000;
  const DESCRIPTION = 'Lawson Ginza';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  let transactionId: string;
  let receiptUrl: string;
  let mockAuth: MockAuthService;
  let width$: BehaviorSubject<number>;

  function bodyText(): string {
    return document.body.textContent ?? '';
  }

  function menuItems(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]'));
  }

  function viewReceiptItem(): HTMLElement | undefined {
    return menuItems().find(item => (item.textContent ?? '').includes('transactions.viewReceipt'));
  }

  async function waitFor(label: string, predicate: () => boolean, flush?: () => void, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      flush?.();
      if (predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /**
   * The transactions page, loaded and showing the seeded row, for a mock user whose id is the
   * emulator uid, so users/{uid}/… reads pass the isOwner rules.
   */
  async function openTransactions(): Promise<RouterTestingHarness> {
    mockAuth.setMockUser(createMockUser(uid));
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/transactions');
    await waitFor(
      'transactions page with the seeded row',
      () => bodyText().includes('transactions.title') && bodyText().includes(DESCRIPTION),
      () => harness.detectChanges()
    );
    return harness;
  }

  /**
   * Base providers every case needs; a case with its own lens state adds to them. The testing
   * module is reset first rather than left to the reset scheduled for the next case: in a whole-suite
   * run this file can follow one that left its module instantiated, and configuring over that throws.
   */
  function configureTestBed(extraProviders: Provider[] = []): void {
    mockAuth = new MockAuthService();
    width$ = new BehaviorSubject<number>(1440);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: MediaMatcher, useValue: new FakeMediaMatcher(width$) },
        provideNoMotion(),
        provideHttpClient(),
        provideAppDatepicker(),
        provideAppCharts(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth },
        ...extraProviders
      ],
      teardown: { destroyAfterEach: false }
    });
  }

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `receipt-viewer-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    const now = Timestamp.now();
    const categoryDoc = doc(collection(firestore, `users/${uid}/categories`));
    await setDoc(categoryDoc, {
      userId: uid,
      name: 'Groceries',
      icon: 'shopping_cart',
      color: '#FF9800',
      type: 'expense',
      order: 0,
      isActive: true,
      isDefault: false
    });

    const transactionRef = doc(collection(firestore, `users/${uid}/transactions`));
    transactionId = transactionRef.id;

    /**
     * A plain injector, not TestBed: beforeAll runs before any beforeEach resets the testing module,
     * and an earlier file's module still standing would make configuring it here throw. Through it
     * the receipt takes the real StorageService path, prepareReceiptImage included, which a raw SDK
     * put would skip.
     */
    const uploaderInjector = Injector.create({
      providers: [StorageService, { provide: Storage, useValue: storage }]
    });
    receiptUrl = await uploaderInjector.get(StorageService).uploadReceipt(uid, transactionId, receiptFile());

    await setDoc(transactionRef, {
      userId: uid,
      type: 'expense',
      categoryId: categoryDoc.id,
      date: now,
      createdAt: now,
      updatedAt: now,
      isRecurring: false,
      amount: 4.2,
      currency: 'USD',
      amountInBaseCurrency: 4.2,
      exchangeRate: 1,
      description: DESCRIPTION,
      receiptUrl,
      receiptUrls: [receiptUrl],
      receiptCount: 1
    });
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  describe('no vision provider configured', () => {
    beforeEach(() => configureTestBed());

    it(
      'opens the stored receipt from the desktop list icon, the lens honest about having no provider',
      async () => {
        const harness = await openTransactions();

        const icon = document.querySelector<HTMLElement>('.receipt-icon-button');
        expect(icon).withContext('the desktop receipt control').not.toBeNull();
        icon!.click();
        await waitFor(
          'receipt dialog',
          () => document.querySelector('img.receipt-image') !== null,
          () => harness.detectChanges()
        );

        expect(document.querySelector('img.receipt-image')?.getAttribute('src')).toBe(receiptUrl);

        const translate = document.querySelector<HTMLButtonElement>('.translate-button');
        expect(translate).withContext('the lens rendered its button').not.toBeNull();
        expect(translate!.getAttribute('aria-disabled')).withContext('no provider can answer').toBe('true');
        expect(translate!.disabled).withContext('still in the tab order').toBeFalse();
        const hint = document.querySelector<HTMLElement>('.no-provider-hint');
        expect(hint?.textContent).toContain('receiptViewer.noVisionProvider');
        expect(hint?.id).withContext('the hint carries an id').toBeTruthy();
        expect(translate!.getAttribute('aria-describedby')).toBe(hint!.id);

        document.querySelector<HTMLElement>('.close-button')!.click();
        await waitFor(
          'receipt dialog closed',
          () => document.querySelector('img.receipt-image') === null,
          () => harness.detectChanges()
        );
        harness.fixture.destroy();
      },
      SPEC_TIMEOUT
    );

    it(
      'opens the same receipt from the phone trailing menu, the image never overflowing the real window',
      async () => {
        width$.next(430);
        const harness = await openTransactions();
        await waitFor(
          'mobile list',
          () => document.querySelector('.row-menu-btn') !== null,
          () => harness.detectChanges()
        );

        document.querySelector<HTMLElement>('.row-menu-btn')!.click();
        await waitFor(
          'row trailing menu',
          () => menuItems().length > 0,
          () => harness.detectChanges()
        );

        const item = viewReceiptItem();
        expect(item).withContext('the only route to the receipt on a phone').toBeDefined();
        item!.click();
        await waitFor(
          'receipt dialog from the phone menu',
          () => document.querySelector('img.receipt-image') !== null,
          () => harness.detectChanges()
        );

        const image = document.querySelector<HTMLImageElement>('img.receipt-image')!;
        expect(image.getAttribute('src')).toBe(receiptUrl);
        const rect = image.getBoundingClientRect();
        expect(rect.right)
          .withContext("right edge inside Karma's real window, which width$ does not narrow: the fit in a phone's own window is journey 22's, at 375px")
          .toBeLessThanOrEqual(window.innerWidth);
        expect(rect.left).withContext('left edge inside the viewport').toBeGreaterThanOrEqual(0);

        document.querySelector<HTMLElement>('.close-button')!.click();
        await waitFor(
          'receipt dialog closed',
          () => document.querySelector('img.receipt-image') === null,
          () => harness.detectChanges()
        );
        harness.fixture.destroy();
      },
      SPEC_TIMEOUT
    );
  });

  describe('vision provider available (lens double)', () => {
    /**
     * The translate of a ReceiptTranslationService double. The service itself is doubled, since a
     * stubbed cloud façade leaves available() false with no key, the held state the describe above
     * already proves.
     */
    let translateSpy: jasmine.Spy;
    let failureKeySpy: jasmine.Spy;

    beforeEach(() => {
      translateSpy = jasmine.createSpy('translate')
        .and.resolveTo({ text: 'Rice ball 150', sourceLanguage: 'Japanese' });
      failureKeySpy = jasmine.createSpy('failureKey');
      configureTestBed([
        {
          provide: ReceiptTranslationService,
          useValue: { available: signal(true), translate: translateSpy, failureKey: failureKeySpy }
        }
      ]);
    });

    it(
      'reads the photo on demand and leaves the stored transaction untouched',
      async () => {
        const harness = await openTransactions();

        const transactionRef = doc(firestore, `users/${uid}/transactions/${transactionId}`);
        const before = JSON.stringify((await getDoc(transactionRef)).data());

        document.querySelector<HTMLElement>('.receipt-icon-button')!.click();
        await waitFor(
          'receipt dialog',
          () => document.querySelector('img.receipt-image') !== null,
          () => harness.detectChanges()
        );

        document.querySelector<HTMLButtonElement>('.translate-button')!.click();
        await waitFor(
          'translation panel',
          () => document.querySelector('.translation-panel') !== null,
          () => harness.detectChanges()
        );

        expect(translateSpy).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: transactionId }), 0);
        expect(document.querySelector('.translated-text')?.textContent).toContain('Rice ball 150');
        expect(document.querySelector('.translation-marker')?.textContent).toContain('noteTranslation.marker');

        const after = JSON.stringify((await getDoc(transactionRef)).data());
        expect(after).withContext('the lens never writes').toBe(before);

        document.querySelector<HTMLElement>('.close-button')!.click();
        await waitFor(
          'receipt dialog closed',
          () => document.querySelector('img.receipt-image') === null,
          () => harness.detectChanges()
        );

        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        await new Promise(resolve => setTimeout(resolve, 500));

        harness.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
        await deleteApp(app);
        await new Promise(resolve => setTimeout(resolve, 300));
      },
      SPEC_TIMEOUT
    );
  });
});
