/**
 * The Reports page's Categories tab through the real router configuration and
 * the Firestore emulator (#488): two categories with equal totals are listed in
 * category id order, in both panels and the donut's legend, on each side of the
 * toggle. Unlike the stubbed doubles of category-breakdown.component.spec.ts,
 * the emulator hands the window back date-descending, so an order by first-seen
 * row would show here. A category with a long name, opened at Extra large in
 * a 280px page, keeps its header as tall as its name needs (#597).
 *
 * No module is torn down after a case, since a Firestore timer firing into a
 * torn-down injector fails with NG0205; each case destroys its routed page by
 * hand instead.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { HttpResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { of } from 'rxjs';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { provideAppCharts } from '../../core/config/chart.config';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  addDoc,
  deleteDoc,
  doc,
  setDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/services/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { startOfDay } from '../../core/utils/transaction-date.utils';
import {
  CATALOGS,
  MockAuthService,
  atExtraLarge,
  createMockUser,
  keepTheThemeWhereFound,
  pinToggleFace,
  provideNoMotion,
  textLines
} from '../../core/services/testing';
import { DEFAULT_USER_PREFERENCES } from '../../models';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';
silenceFirebaseWarnings();
stripProviderKeys();

describe('reports Categories tab (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const STORAGE_HOST = '127.0.0.1';
  const STORAGE_PORT = 9199;
  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 30000;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  let mockAuth: MockAuthService;
  let harness: RouterTestingHarness;

  async function waitForDom(label: string, predicate: () => boolean, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      harness.detectChanges();
      if (predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  beforeAll(async () => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );

    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `reports-categories-smoke-${Date.now()}`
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

  afterAll(async () => {
    localStorage.removeItem(RATES_CACHE_KEY);
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(async () => {
    mockAuth = new MockAuthService();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideNoMotion(),
        provideHttpClient(withInterceptors([
          (request, next) => request.url === '/assets/i18n/en.json'
            ? of(new HttpResponse({ status: 200, url: request.url, body: CATALOGS.en }))
            : next(request)
        ])),
        provideAppDatepicker(),
        provideAppCharts(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth }
      ],
      teardown: { destroyAfterEach: false }
    });
    harness = await RouterTestingHarness.create();
  });

  it(
    'lists two categories with equal totals in category id order, on each side of the toggle',
    async () => {
      const categoryIds = ['smoke-tie-a', 'smoke-tie-b', 'smoke-tie-c', 'smoke-tie-d'];
      const transactionIds: string[] = [];
      const seedCategory = (id: string, name: string, type: 'expense' | 'income') =>
        setDoc(doc(firestore, `users/${uid}/categories/${id}`), {
          userId: uid,
          name,
          icon: 'category',
          color: '#607D8B',
          type,
          order: 1,
          isActive: true,
          isDefault: false
        });
      const seedRow = async (type: 'expense' | 'income', categoryId: string, date: Timestamp) => {
        const ref = await addDoc(collection(firestore, `users/${uid}/transactions`), {
          userId: uid,
          type,
          categoryId,
          date,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          isRecurring: false,
          amount: 25,
          currency: 'USD',
          amountInBaseCurrency: 25,
          exchangeRate: 1,
          description: `Smoke ${categoryId}`
        });
        transactionIds.push(ref.id);
      };

      try {
        const earlier = Timestamp.fromDate(startOfDay(new Date()));
        await seedCategory('smoke-tie-a', 'Tie Alpha', 'expense');
        await seedCategory('smoke-tie-b', 'Tie Beta', 'expense');
        await seedCategory('smoke-tie-c', 'Tie Gamma', 'income');
        await seedCategory('smoke-tie-d', 'Tie Delta', 'income');
        await seedRow('expense', 'smoke-tie-a', earlier);
        await seedRow('expense', 'smoke-tie-b', Timestamp.now());
        await seedRow('income', 'smoke-tie-c', earlier);
        await seedRow('income', 'smoke-tie-d', Timestamp.now());

        mockAuth.setMockUser(createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
        }));

        await harness.navigateByUrl('/reports?tab=categories');
        const page = harness.routeNativeElement!.ownerDocument;
        const tied = (names: string[]): string[] => names.filter(name => name.startsWith('Tie '));
        const panelNames = (): string[] =>
          tied(Array.from(page.querySelectorAll('app-category-breakdown .category-name'))
            .map(el => (el.textContent ?? '').replace(/\s*\(\d+\)\s*$/, '').trim()));
        const legendNames = (): string[] =>
          tied(Array.from(page.querySelectorAll('app-category-breakdown app-spending-chart .legend-name'))
            .map(el => el.textContent?.trim() ?? ''));

        await waitForDom(
          'both tied expense categories in the panels and the legend',
          () => panelNames().length === 2 && legendNames().length === 2
        );
        expect(panelNames()).withContext('expense panels').toEqual(['Tie Alpha', 'Tie Beta']);
        expect(legendNames()).withContext('expense legend').toEqual(['Tie Alpha', 'Tie Beta']);

        const incomeToggle = page.querySelector<HTMLButtonElement>(
          'app-category-breakdown mat-button-toggle[value="income"] button'
        );
        expect(incomeToggle).withContext('the income toggle').not.toBeNull();
        incomeToggle!.click();

        await waitForDom(
          'both tied income categories in the panels and the legend',
          () => panelNames().includes('Tie Gamma') && legendNames().includes('Tie Gamma')
            && panelNames().length === 2 && legendNames().length === 2
        );
        expect(panelNames()).withContext('income panels').toEqual(['Tie Gamma', 'Tie Delta']);
        expect(legendNames()).withContext('income legend').toEqual(['Tie Gamma', 'Tie Delta']);
      } finally {
        harness.fixture.destroy();
        for (const id of transactionIds) {
          await deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined);
        }
        for (const id of categoryIds) {
          await deleteDoc(doc(firestore, `users/${uid}/categories/${id}`)).catch(() => undefined);
        }
        await new Promise(resolve => setTimeout(resolve, 200));
      }
    },
    CASE_TIMEOUT
  );

  it(
    "reads a yen row without decimals while the category's figures keep the base currency's cents",
    async () => {
      const categoryId = 'smoke-yen';
      const transactionIds: string[] = [];

      try {
        await setDoc(doc(firestore, `users/${uid}/categories/${categoryId}`), {
          userId: uid,
          name: 'Yen Smoke',
          icon: 'category',
          color: '#607D8B',
          type: 'expense',
          order: 1,
          isActive: true,
          isDefault: false
        });
        const ref = await addDoc(collection(firestore, `users/${uid}/transactions`), {
          userId: uid,
          type: 'expense',
          categoryId,
          date: Timestamp.now(),
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          isRecurring: false,
          amount: 1000,
          currency: 'JPY',
          amountInBaseCurrency: 6.67,
          exchangeRate: 1 / 150,
          description: 'Smoke yen'
        });
        transactionIds.push(ref.id);

        mockAuth.setMockUser(createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
        }));

        await harness.navigateByUrl('/reports?tab=categories');
        const page = harness.routeNativeElement!.ownerDocument;
        const panel = (): Element | undefined =>
          Array.from(page.querySelectorAll('app-category-breakdown mat-expansion-panel')).find(candidate =>
            (candidate.querySelector('.category-name')?.textContent ?? '').trim().startsWith('Yen Smoke')
          );

        await waitForDom(
          "the yen category's panel with its row",
          () => panel()?.querySelector('.transaction-amount') != null
        );
        const yen = panel()!;
        expect(yen.querySelector('.transaction-amount')?.textContent?.trim())
          .withContext("the row, in its own currency")
          .toBe('¥1,000');
        const stats = Array.from(yen.querySelectorAll('.stats-grid .stat-value'))
          .map(el => el.textContent?.trim());
        expect(stats[0]).withContext('the total, in the base currency').toBe('$6.67');
        expect(stats[1]).withContext('the average, in the base currency').toBe('$6.67');
      } finally {
        harness.fixture.destroy();
        for (const id of transactionIds) {
          await deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined);
        }
        await deleteDoc(doc(firestore, `users/${uid}/categories/${categoryId}`)).catch(() => undefined);
        await new Promise(resolve => setTimeout(resolve, 200));
      }
    },
    CASE_TIMEOUT
  );

  it(
    'reads a share under one percent in the words for it, and the largest as the same whole percent, on its row, in its panel and in the donut\'s list',
    async () => {
      const categoryIds = ['smoke-share-major', 'smoke-share-middle', 'smoke-share-sliver'];
      const transactionIds: string[] = [];
      const foundLang = document.documentElement.lang;

      try {
        const seedCategory = (id: string, name: string) =>
          setDoc(doc(firestore, `users/${uid}/categories/${id}`), {
            userId: uid,
            name,
            icon: 'category',
            color: '#607D8B',
            type: 'expense',
            order: 1,
            isActive: true,
            isDefault: false
          });
        const seedRow = async (categoryId: string, amount: number) => {
          const ref = await addDoc(collection(firestore, `users/${uid}/transactions`), {
            userId: uid,
            type: 'expense',
            categoryId,
            date: Timestamp.now(),
            createdAt: Timestamp.now(),
            updatedAt: Timestamp.now(),
            isRecurring: false,
            amount,
            currency: 'USD',
            amountInBaseCurrency: amount,
            exchangeRate: 1,
            description: `Smoke ${categoryId}`
          });
          transactionIds.push(ref.id);
        };
        await seedCategory('smoke-share-major', 'Share Major');
        await seedCategory('smoke-share-middle', 'Share Middle');
        await seedCategory('smoke-share-sliver', 'Share Sliver');
        await seedRow('smoke-share-major', 700);
        await seedRow('smoke-share-middle', 296);
        await seedRow('smoke-share-sliver', 4);

        await TestBed.inject(TranslationService).setLocale('en');
        const underOne = CATALOGS.en.common.shareUnderOne;
        expect(TestBed.inject(TranslationService).t('common.shareUnderOne'))
          .withContext("en's catalog, served to the page")
          .toBe(underOne);

        mockAuth.setMockUser(createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
        }));

        await harness.navigateByUrl('/reports?tab=categories');
        const page = harness.routeNativeElement!.ownerDocument;
        const panelOf = (name: string): Element | undefined =>
          Array.from(page.querySelectorAll('app-category-breakdown mat-expansion-panel')).find(candidate =>
            (candidate.querySelector('.category-name')?.textContent ?? '').trim().startsWith(name)
          );
        const legendOf = (name: string): Element | undefined =>
          Array.from(page.querySelectorAll('app-category-breakdown app-spending-chart .legend-item')).find(candidate =>
            candidate.querySelector('.legend-name')?.textContent?.trim() === name
          );

        await waitForDom(
          'the three categories in the panels and the donut\'s list',
          () => ['Share Major', 'Share Middle', 'Share Sliver'].every(name => !!panelOf(name) && !!legendOf(name))
        );

        const shares = (name: string) => {
          const panel = panelOf(name)!;
          panel.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
          harness.detectChanges();
          const stats = Array.from(panel.querySelectorAll('.stats-grid .stat-item'));
          const ofTotal = stats.find(item =>
            item.querySelector('.stat-label')?.textContent?.trim() === CATALOGS.en.reports.percentOfTotal);
          return {
            row: panel.querySelector('.category-percentage')?.textContent?.trim(),
            panel: ofTotal?.querySelector('.stat-value')?.textContent?.trim(),
            open: panel.classList.contains('mat-expanded'),
            list: legendOf(name)!.querySelector('.legend-percentage')?.textContent?.trim(),
            spoken: legendOf(name)!.getAttribute('aria-label') ?? ''
          };
        };

        const sliver = shares('Share Sliver');
        expect(sliver.open).withContext('the sliver\'s panel, opened').toBeTrue();
        expect(sliver.row).withContext('4 of 1,000 on its row').toBe(underOne);
        expect(sliver.panel).withContext("4 of 1,000 under its opened panel's % of Total").toBe(underOne);
        expect(sliver.list).withContext("4 of 1,000 in the donut's list").toBe(underOne);
        expect(sliver.spoken).withContext("the list row's spoken name").toContain(underOne);

        const major = shares('Share Major');
        expect(major.open).withContext('the largest\'s panel, opened').toBeTrue();
        expect([major.row, major.panel, major.list])
          .withContext('700 of 1,000, one whole percent in all three places')
          .toEqual(['70%', '70%', '70%']);
        expect(major.spoken).withContext("the list row's spoken name").toContain('70%');
      } finally {
        harness.fixture.destroy();
        document.documentElement.lang = foundLang;
        for (const id of transactionIds) {
          await deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined);
        }
        for (const id of categoryIds) {
          await deleteDoc(doc(firestore, `users/${uid}/categories/${id}`)).catch(() => undefined);
        }
        await new Promise(resolve => setTimeout(resolve, 200));
      }
    },
    CASE_TIMEOUT
  );

  it(
    'keeps the header of a long-named category no shorter open than closed, its name inside it, at Extra large in a 280px page',
    async () => {
      const categoryId = 'smoke-long-name';
      const LONG_NAME = 'Board games, puzzles & tabletop';
      const transactionIds: string[] = [];
      const foundLang = document.documentElement.lang;

      try {
        await setDoc(doc(firestore, `users/${uid}/categories/${categoryId}`), {
          userId: uid,
          name: LONG_NAME,
          icon: 'category',
          color: '#607D8B',
          type: 'expense',
          order: 1,
          isActive: true,
          isDefault: false
        });
        const ref = await addDoc(collection(firestore, `users/${uid}/transactions`), {
          userId: uid,
          type: 'expense',
          categoryId,
          date: Timestamp.now(),
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          isRecurring: false,
          amount: 48,
          currency: 'USD',
          amountInBaseCurrency: 48,
          exchangeRate: 1,
          description: 'Smoke long name'
        });
        transactionIds.push(ref.id);

        await TestBed.inject(TranslationService).setLocale('en');
        mockAuth.setMockUser(createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
        }));

        await harness.navigateByUrl('/reports?tab=categories');
        const page = harness.routeNativeElement!.ownerDocument;
        const panel = (): HTMLElement | undefined =>
          Array.from(page.querySelectorAll<HTMLElement>('app-category-breakdown mat-expansion-panel')).find(candidate =>
            (candidate.querySelector('.category-name')?.textContent ?? '').trim().startsWith(LONG_NAME)
          );
        await waitForDom("the long-named category's panel", () => !!panel());

        const reports = page.querySelector<HTMLElement>('app-reports')!;
        reports.style.display = 'block';
        reports.style.width = '280px';
        pinToggleFace(reports);
        atExtraLarge(harness.fixture);

        const header = panel()!.querySelector<HTMLElement>('mat-expansion-panel-header')!;
        const name = panel()!.querySelector<HTMLElement>('.category-name')!;
        expect(reports.getBoundingClientRect().width).withContext("the page's width, px").toBe(280);
        expect(panel()!.classList.contains('mat-expanded')).withContext('the panel, closed').toBeFalse();
        expect(textLines(name)).withContext('the lines the name takes in a page this narrow').toBeGreaterThan(1);
        const closed = header.getBoundingClientRect().height;
        expect(closed).withContext("the closed header, px, against its wrapped name's").toBeGreaterThanOrEqual(name.getBoundingClientRect().height);

        header.click();
        await waitForDom('the panel, open', () => panel()!.classList.contains('mat-expanded') && header.classList.contains('mat-expanded'));

        const open = header.getBoundingClientRect();
        const words = name.getBoundingClientRect();
        expect(open.height).withContext(`the open header, px, against the ${closed}px it had closed`).toBeGreaterThanOrEqual(closed - 0.5);
        expect(words.top).withContext("the name's top against its open header's").toBeGreaterThanOrEqual(open.top - 0.5);
        expect(words.bottom).withContext("the name's foot against its open header's").toBeLessThanOrEqual(open.bottom + 0.5);
        expect(words.left).withContext("the name's near edge against its open header's").toBeGreaterThanOrEqual(open.left - 0.5);
        expect(words.right).withContext("the name's far edge against its open header's").toBeLessThanOrEqual(open.right + 0.5);
      } finally {
        harness.fixture.destroy();
        document.documentElement.lang = foundLang;
        for (const id of transactionIds) {
          await deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined);
        }
        await deleteDoc(doc(firestore, `users/${uid}/categories/${categoryId}`)).catch(() => undefined);
        await new Promise(resolve => setTimeout(resolve, 200));
      }
    },
    CASE_TIMEOUT
  );
});
