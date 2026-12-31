/**
 * A search on an account longer than one search reads, on the emulators: the
 * real router, the real filters panel and list, and 400 rows paged from the
 * Firestore emulator. The list's unit spec pages a mock collection, so only
 * this shows the cap holding over real query cursors.
 *
 * `FakeMediaMatcher` answers at 1440 px, so the table renders. The switch to
 * Traditional Chinese is there to be answered with a real catalog, Karma
 * serving none. A fresh rates cache keeps the currency service off the
 * network.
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
import { getFirestore, connectFirestoreEmulator, collection, doc, addDoc, writeBatch, Firestore, Timestamp } from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { BehaviorSubject } from 'rxjs';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { provideAppCharts } from '../../core/config/chart.config';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/services/auth.service';
import { DateFormatService } from '../../core/services/date-format.service';
import { TranslationService } from '../../core/services/translation.service';
import {
  CATALOGS,
  FakeMediaMatcher,
  MockAuthService,
  catalogTranslator,
  createMockUser,
  keepTheThemeWhereFound,
  provideNoMotion
} from '../../core/services/testing';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

describe('a search past the pages it reads by itself (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 60000;

  /** Rows seeded an hour apart, and the one the search names: past the 300 a search reads by itself. */
  const ROWS = 400;
  const NAMED = 340;
  const newest = new Date(2026, 5, 30, 12).getTime();
  const dateOf = (row: number): Timestamp => Timestamp.fromMillis(newest - row * 60 * 60 * 1000);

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

  const line = (): HTMLElement | null => document.querySelector<HTMLElement>('.search-reach');
  const button = (): HTMLButtonElement | null => line()?.querySelector('button') ?? null;
  const settled = (): boolean => button() !== null && button()!.getAttribute('aria-disabled') !== 'true';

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
      `transaction-search-reach-smoke-${Date.now()}`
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
    const batch = writeBatch(firestore);
    for (let row = 0; row < ROWS; row++) {
      const date = dateOf(row);
      batch.set(doc(collection(firestore, `users/${uid}/transactions`)), {
        userId: uid,
        type: 'expense',
        categoryId: categoryRef.id,
        date,
        createdAt: date,
        updatedAt: date,
        isRecurring: false,
        amount: 10,
        currency: 'USD',
        amountInBaseCurrency: 10,
        exchangeRate: 1,
        description: row === NAMED ? 'Zebra lamp' : `row ${row}`
      });
    }
    await batch.commit();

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
  }, CASE_TIMEOUT);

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
    'says how far it read with nothing listed, lists the older match for a press, and goes once the oldest row is read',
    async () => {
      mockAuth.setMockUser(createMockUser(uid));
      harness = await RouterTestingHarness.create();
      const http = TestBed.inject(HttpTestingController);
      const lang = document.documentElement.lang;
      try {
        const switching = TestBed.inject(TranslationService).setLocale('tc');
        http.expectOne('/assets/i18n/tc.json').flush(CATALOGS.tc);
        await switching;
        const say = catalogTranslator('tc', { strict: true });

        await harness.navigateByUrl('/transactions?showAll=true');
        await waitFor('the first rows', () => descriptions().length > 0);
        document.querySelector<HTMLElement>('app-transaction-filters .filter-toggle')!.click();
        await waitFor('the search box', () => document.querySelector('app-transaction-filters .search-input') !== null);
        const search = document.querySelector<HTMLInputElement>('app-transaction-filters .search-input')!;
        search.value = 'Zebra lamp';
        search.dispatchEvent(new Event('input', { bubbles: true }));

        await waitFor('the line at the foot of a search with no row', () => settled() && descriptions().length === 0);
        const lastRead = TestBed.inject(DateFormatService).formatDate(dateOf(299));
        expect(line()!.querySelector('p')!.textContent!.trim())
          .withContext('the line, naming the date of the 300th row')
          .toBe(say('transactions.searchedBackTo', { date: lastRead }));
        expect(button()!.textContent).toContain(say('transactions.searchOlder'));
        expect(document.querySelector('app-empty-state')).withContext('nothing-matched, over rows unread').toBeNull();

        button()!.focus();
        button()!.click();
        await waitFor('the older match', () => descriptions().join() === 'Zebra lamp');
        await waitFor('the line gone, every row read', () => line() === null);
        expect(document.activeElement?.closest('tr')?.textContent)
          .withContext('focus, on the row the press found')
          .toContain('Zebra lamp');
      } finally {
        document.documentElement.lang = lang;
      }
    },
    CASE_TIMEOUT
  );
});
