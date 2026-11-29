/**
 * The transaction list's Description sort, walked on the emulators: the real
 * router, the real table and its sort header, the real provider graph, and
 * rows read from the Firestore emulator. The list's unit spec stubs the
 * language the comparator reads, and app.smoke.spec.ts keeps Karma's own
 * width, where the list is cards with no header to sort by, so neither shows
 * a reader's click on the header ordering the page's rows, or a switch of
 * language ordering them again.
 *
 * `FakeMediaMatcher` answers at 1440 px, so the table renders. Karma serves no
 * catalog: until the switch every label is its key, and the switch's request
 * is answered with the Traditional Chinese catalog itself, as
 * widget-snapshot.smoke.spec.ts answers its own. A fresh rates cache keeps the
 * currency service off the network, so no other request is left unanswered.
 *
 * The case brings its own client online and deletes it in `afterEach`
 * (docs/testing.md, Six connections to the emulator).
 *
 * Runs only under the emulators: `npm run smoke`.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MediaMatcher } from '@angular/cdk/layout';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator, collection, addDoc, Firestore, Timestamp } from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { BehaviorSubject } from 'rxjs';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { provideAppCharts } from '../../core/config/chart.config';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/services/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import {
  CATALOGS,
  FakeMediaMatcher,
  MockAuthService,
  createMockUser,
  keepTheThemeWhereFound,
  provideNoMotion
} from '../../core/services/testing';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

describe('the transaction list sorted by description (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 60000;

  /**
   * Seeded oldest first, a second apart and all today, so the list opens
   * newest first on 東京, apple, 家賃: neither language's order.
   */
  const SEEDED = ['家賃', 'apple', '東京'];

  let app: FirebaseApp | undefined;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  let mockAuth: MockAuthService;
  let harness: RouterTestingHarness | undefined;

  /** Polls until the predicate holds, running change detection between polls. */
  async function waitFor(label: string, predicate: () => boolean, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      harness?.detectChanges();
      if (predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /** The Description cells' text, top to bottom. */
  function descriptions(): string[] {
    return Array.from(document.querySelectorAll('td.mat-column-description .description-text')).map(
      cell => cell.textContent?.trim() ?? ''
    );
  }

  function descriptionHeader(): HTMLElement | null {
    return document.querySelector<HTMLElement>('th.mat-column-description');
  }

  const inOrder = (expected: readonly string[]) => () => descriptions().join(' ') === expected.join(' ');

  beforeEach(async () => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );

    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `transaction-sort-smoke-${Date.now()}`
    );
    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    uid = (await signInAnonymously(auth)).user.uid;

    const categoryRef = await addDoc(collection(firestore, `users/${uid}/categories`), {
      userId: uid,
      name: 'Groceries',
      icon: 'shopping_cart',
      color: '#FF9800',
      type: 'expense',
      order: 0,
      isActive: true,
      isDefault: false
    });
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    for (const [index, description] of SEEDED.entries()) {
      const date = Timestamp.fromMillis(startOfToday.getTime() + (index + 1) * 1000);
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: categoryRef.id,
        date,
        createdAt: date,
        updatedAt: date,
        isRecurring: false,
        amount: 10 + index,
        currency: 'USD',
        amountInBaseCurrency: 10 + index,
        exchangeRate: 1,
        description
      });
    }

    mockAuth = new MockAuthService();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: MediaMatcher, useValue: new FakeMediaMatcher(new BehaviorSubject<number>(1440)) },
        provideNoMotion(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAppDatepicker(),
        provideAppCharts(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth }
      ],
      teardown: { destroyAfterEach: false }
    });
  });

  afterEach(async () => {
    const client = app;
    app = undefined;
    try {
      harness?.fixture.destroy();
    } finally {
      harness = undefined;
      localStorage.removeItem(RATES_CACHE_KEY);
      if (client) await deleteApp(client).catch(() => undefined);
      await new Promise(resolve => setTimeout(resolve));
    }
  });

  it(
    "orders descriptions through the Description header in the account's language, and re-orders on a switch",
    async () => {
      mockAuth.setMockUser(createMockUser(uid));
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/transactions');
      await waitFor(
        'the three seeded rows in the table, the whole list loaded, so its Description header sorts',
        () => descriptions().length === 3 && !descriptionHeader()?.classList.contains('mat-sort-header-disabled')
      );
      expect(descriptions())
        .withContext('the list as it opens, newest first, which is neither language\'s order')
        .toEqual(['東京', 'apple', '家賃']);

      descriptionHeader()!.click();
      await waitFor('the rows in English order', inOrder(['apple', '家賃', '東京']));
      expect(descriptionHeader()!.getAttribute('aria-sort')).withContext('the header, once clicked').toBe('ascending');

      const http = TestBed.inject(HttpTestingController);
      const lang = document.documentElement.lang;
      try {
        const switching = TestBed.inject(TranslationService).setLocale('tc');
        http.expectOne('/assets/i18n/tc.json').flush(CATALOGS.tc);
        await switching;

        await waitFor('the rows in Traditional Chinese order, with no second click', inOrder(['東京', '家賃', 'apple']));
        expect(descriptionHeader()!.getAttribute('aria-sort'))
          .withContext('the same sort, still ascending')
          .toBe('ascending');
        expect(http.match(() => true).map(request => request.request.url))
          .withContext('no other request left unanswered')
          .toEqual([]);
      } finally {
        document.documentElement.lang = lang;
      }
    },
    CASE_TIMEOUT
  );
});
