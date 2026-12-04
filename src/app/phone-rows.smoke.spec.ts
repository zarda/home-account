/**
 * The toggle rows of #583 on their real pages, through the real route
 * configuration against the emulators: Reports' Expense/Income pair on its
 * Categories tab and the Forecast's horizon, each with seeded rows in a 280px
 * page, and the goal form's kind toggle in a 320px pane, opened from
 * Budgets' Goals tab. Whichever segment is checked, each segment's label is
 * laid inside its segment and its group clips nothing; the pair's and the
 * goal form's labels sit on one line. The Forecast's three labels, in the
 * face the runner measures in, take two lines each in the 214px row a 320px
 * window gives them, which the row's container rule lets them do, so theirs
 * are held to splitting no word, as the Forecast's unit spec holds them.
 *
 * The smoke run serves no catalog, so a page renders its keys, and Reports'
 * pair is read for the key it carries, `common.expense`. A key is one long
 * unbroken word no row is sized for, so the rows are measured in the English
 * catalog's words, laid in through the real TranslationService's `t`, in
 * the face the runner measures in (pinToggleFace).
 *
 * Each case brings a client of its own online and deletes it in afterEach
 * (docs/testing.md, *Six connections to the emulator*). No module is torn
 * down after a case, since a Firestore timer firing into a torn-down
 * injector fails with NG0205; afterEach destroys the routed page by hand.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  addDoc,
  doc,
  setDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { routes } from './app.routes';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { AccessibilityService } from './core/services/accessibility.service';
import { AuthService } from './core/services/auth.service';
import { CurrencyService } from './core/services/currency.service';
import { TranslationService } from './core/services/translation.service';
import { addDays } from './core/utils/transaction-date.utils';
import {
  MockAuthService,
  atExtraLarge,
  brokenWords,
  catalogTranslator,
  closeEveryDialog,
  createMockUser,
  expectLabelWhole,
  keepTheThemeWhereFound,
  pinToggleFace,
  provideNoMotion,
  rulesUnder,
  settleAnimations,
  textLines,
  underRule
} from './core/services/testing';
import { DEFAULT_USER_PREFERENCES, FONT_SCALES } from './models';
import { silenceFirebaseWarnings } from './core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from './core/services/testing/provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

describe('toggle rows at a phone width, on their real pages (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 60000;
  /**
   * The page's width: with Reports' 16px phone padding a side it leaves the
   * 248px tab content the unit specs read at a 320px window.
   */
  const PAGE_WIDTH = 280;
  /**
   * The Forecast's header row in that page: the tab's 248px content less 16px
   * of padding a side and the 1px border the card carries in a spec's page,
   * where the app's own row is 216px; the row its unit spec holds.
   */
  const FORECAST_ROW_WIDTH = 214;
  /** A dialog's pane in a 320px window, which a phone gives its whole width. */
  const PANE_WIDTH = 320;

  /** The case's own client, deleted after it whether it passed or not. */
  let caseApp: FirebaseApp | undefined;
  /** The case's routed page, destroyed after it whether it passed or not. */
  let harness: RouterTestingHarness | undefined;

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

  /**
   * Brings the case's client online, signed in anonymously, seeds an
   * expense and an income in two categories of the account's own, and sets
   * the TestBed up over it with the real routes and the app's dialog
   * options. Onboarding is complete, so no welcome dialog opens.
   */
  async function bringOnline(name: string): Promise<{ firestore: Firestore; uid: string }> {
    const app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `phone-rows-${name}-${Date.now()}`
    );
    caseApp = app;
    const auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    const storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    const uid = (await signInAnonymously(auth)).user.uid;

    for (const [id, type] of [['rows-spent', 'expense'], ['rows-earned', 'income']] as const) {
      await setDoc(doc(firestore, `users/${uid}/categories/${id}`), {
        userId: uid,
        name: type === 'expense' ? 'Rows spent' : 'Rows earned',
        icon: 'category',
        color: '#607D8B',
        type,
        order: 1,
        isActive: true,
        isDefault: false
      });
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type,
        categoryId: id,
        amount: type === 'expense' ? 42 : 900,
        currency: 'USD',
        amountInBaseCurrency: type === 'expense' ? 42 : 900,
        exchangeRate: 1,
        description: `Rows ${type}`,
        date: Timestamp.now(),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        isRecurring: false
      });
    }

    const mockAuth = new MockAuthService();
    mockAuth.setMockUser(createMockUser(uid, {
      preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
    }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideNoMotion(),
        provideHttpClient(),
        provideAppDatepicker(),
        provideAppCharts(),
        provideAppDialogs(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth }
      ],
      teardown: { destroyAfterEach: false }
    });
    harness = await RouterTestingHarness.create();
    return { firestore, uid };
  }

  /** The words a segment's label shows, its icon's ligature left out. */
  function labelText(segment: Element): string {
    const label = segment.querySelector('.mat-button-toggle-label-content');
    return Array.from(label?.childNodes ?? [])
      .filter(node => !(node instanceof Element && node.tagName === 'MAT-ICON'))
      .map(node => node.textContent ?? '')
      .join('')
      .trim();
  }

  /** Renders the English catalog's words through the real service from here on, as a reader sees them. */
  function inEnglishWords(): void {
    const translation = TestBed.inject(TranslationService);
    spyOn(translation, 't').and.callFake(catalogTranslator('en'));
    translation.translationsVersion.update(version => version + 1);
    harness!.detectChanges();
  }

  /**
   * Checks each segment of the group named by `groupSelector` in turn, at
   * text size 1 and then Extra large (set through the AccessibilityService
   * the page built, which `keepTheThemeWhereFound` puts back), and fails the
   * case unless, with it checked, the group is no wider than the row that
   * names its container (`rowSelector`), every segment's label is laid
   * inside its segment, the group clips nothing, and the label sits on one line, or
   * with `whole words`, splits no word across two. The group is found
   * afresh, since a page may draw it again as its data settles.
   */
  async function expectEveryLabelInItsSegment(
    where: string,
    rowSelector: string,
    groupSelector: string,
    lines: 'one line' | 'whole words'
  ): Promise<void> {
    for (const scale of [1, 1.3] as const) {
      if (scale === 1.3) {
        atExtraLarge(harness!.fixture);
      } else {
        TestBed.inject(AccessibilityService).setFontScale(FONT_SCALES[0]);
        harness!.detectChanges();
        settleAnimations(document);
      }
      const row = document.querySelector<HTMLElement>(rowSelector);
      const group = row?.querySelector<HTMLElement>(groupSelector);
      expect(group).withContext(`${where}: the group in its row`).toBeTruthy();
      if (!row || !group) return;
      const segments = Array.from(group.querySelectorAll<HTMLElement>('mat-button-toggle'));
      expect(segments.length).withContext(`${where}: its segments`).toBeGreaterThan(1);
      for (const [index, checked] of segments.entries()) {
        checked.querySelector<HTMLElement>('.mat-button-toggle-button')!.click();
        harness!.detectChanges();
        settleAnimations(document);
        await waitFor(`${where}: segment ${index + 1} checked`, () => checked.classList.contains('mat-button-toggle-checked'));
        const name = `${where}, segment ${index + 1} checked, text size ${scale}`;
        expect(group.getBoundingClientRect().width)
          .withContext(`${name}: the group's width, px, against its row's`)
          .toBeLessThanOrEqual(row.getBoundingClientRect().width + 0.5);
        for (const segment of segments) {
          const label = segment.querySelector<HTMLElement>('.mat-button-toggle-label-content')!;
          const words = labelText(segment);
          if (lines === 'one line') {
            expect(textLines(label)).withContext(`${name}: the lines "${words}" is laid on`).toBe(1);
          } else {
            expect(brokenWords(label)).withContext(`${name}: words of "${words}" split across lines`).toEqual([]);
          }
          expect(label.getBoundingClientRect().left)
            .withContext(`${name}: "${words}"'s left edge against its segment's`)
            .toBeGreaterThanOrEqual(segment.getBoundingClientRect().left - 1);
          expectLabelWhole(group, segment, `${name}, "${words}"`);
        }
      }
    }
  }

  /**
   * Runs `fn` with Reports' phone rule for its tab content, a 16px padding
   * where Karma's window gives 24, laid on the tab that holds `tabBody`, so
   * the row inside is as wide as a phone's.
   */
  async function atPhonePadding(tabBody: string, fn: () => Promise<void>): Promise<void> {
    const rule = rulesUnder('max-width: 599.98px', selector => /^\.tab-content\[[^\]]+\]$/.test(selector))[0];
    const content = document.querySelector<HTMLElement>(tabBody)?.closest<HTMLElement>('.tab-content');
    await underRule(rule, content ? [content] : [], "Reports' phone rule for its tab content", fn);
  }

  beforeAll(() => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );
  });

  afterAll(() => {
    localStorage.removeItem(RATES_CACHE_KEY);
  });

  afterEach(async () => {
    const app = caseApp;
    const page = harness;
    caseApp = undefined;
    harness = undefined;
    try {
      if (page) {
        if (TestBed.inject(MatDialog).openDialogs.length > 0) await closeEveryDialog();
        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        page.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    } finally {
      if (app) await deleteApp(app).catch(() => undefined);
      await new Promise(resolve => setTimeout(resolve));
    }
  }, 20000);

  it(
    "lays Reports' Expense/Income pair, which carries common.expense, and the Forecast's horizon on one line a segment, in a 280px page",
    async () => {
      const { firestore, uid } = await bringOnline('reports');
      const inThreeDays = Timestamp.fromDate(addDays(new Date(), 3));
      await addDoc(collection(firestore, `users/${uid}/recurring`), {
        userId: uid,
        name: 'Rows rent',
        type: 'expense',
        amount: 700,
        currency: 'USD',
        categoryId: 'rows-spent',
        description: 'Rent',
        frequency: { type: 'monthly', interval: 1 },
        startDate: inThreeDays,
        nextOccurrence: inThreeDays,
        isActive: true,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });

      await harness!.navigateByUrl('/reports?tab=categories');
      await waitFor("Reports' Categories tab with the seeded expense", () =>
        !!document.querySelector('app-category-breakdown .type-toggle mat-button-toggle-group')
        && (document.querySelector('app-category-breakdown')?.textContent ?? '').includes('Rows spent'));
      const page = document.querySelector<HTMLElement>('app-reports')!;
      page.style.display = 'block';
      page.style.width = `${PAGE_WIDTH}px`;
      pinToggleFace(page);

      const pair = Array.from(document.querySelectorAll('app-category-breakdown .type-toggle mat-button-toggle'));
      expect(pair.map(labelText))
        .withContext("Reports' pair, the keys it renders as no catalog is served")
        .toEqual(['common.expense', 'common.income']);

      inEnglishWords();
      await atPhonePadding('app-category-breakdown', async () => {
        await expectEveryLabelInItsSegment("Reports' Expense/Income pair", 'app-category-breakdown .type-toggle', 'mat-button-toggle-group', 'one line');
      });

      const tabs = Array.from(page.querySelectorAll<HTMLElement>('.mdc-tab'));
      tabs[tabs.length - 1].click();
      await waitFor("the Forecast's horizon, once the seeded rule is drawn", () =>
        !!document.querySelector('app-forecast .horizon-toggle mat-button-toggle'));
      await atPhonePadding('app-forecast', async () => {
        expect(document.querySelector('app-forecast .forecast-header')!.getBoundingClientRect().width)
          .withContext("the Forecast's header row, px, as a 320px window gives it")
          .toBeCloseTo(FORECAST_ROW_WIDTH, 0);
        await expectEveryLabelInItsSegment("the Forecast's horizon", 'app-forecast .forecast-header', '.horizon-toggle', 'whole words');
      });
    },
    CASE_TIMEOUT
  );

  it(
    "lays the goal form's kind toggle on one line a segment, in a 320px pane opened from Budgets' Goals tab",
    async () => {
      await bringOnline('goal-form');
      await harness!.navigateByUrl('/budgets?tab=goals');
      await waitFor("the Goals tab's Add goal", () =>
        !!document.querySelector('app-goals .goals-header button') && !document.querySelector('app-goals app-loading-spinner'));
      inEnglishWords();

      document.querySelector<HTMLElement>('app-goals .goals-header button')!.click();
      await waitFor('the goal form', () => !!document.querySelector('app-goal-form .kind-toggle mat-button-toggle'));
      TestBed.tick();
      const pane = document.querySelector<HTMLElement>('app-goal-form')!.closest<HTMLElement>('.cdk-overlay-pane')!;
      pane.style.width = `${PANE_WIDTH}px`;
      pinToggleFace(pane);
      expect(pane.getBoundingClientRect().width).withContext('the pane, px').toBeCloseTo(PANE_WIDTH, 0);

      await expectEveryLabelInItsSegment("the goal form's kind toggle", 'app-goal-form .kind-row', '.kind-toggle', 'one line');
    },
    CASE_TIMEOUT
  );
});
