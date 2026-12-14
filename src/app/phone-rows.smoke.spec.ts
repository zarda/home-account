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
 * With them, four more rows a phone shows, each on its real page: the
 * household switcher against its column (#611), a detected payment's row on
 * Reports' Patterns tab, whose text opens its payments (#597), the bottom
 * bar's glyphs and a stat card's arrow at Extra large (#570), and Monthly
 * Details' scroll region under End and Home (#618).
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
import { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MediaMatcher } from '@angular/cdk/layout';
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
import { BehaviorSubject } from 'rxjs';
import { routes } from './app.routes';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { AccessibilityService } from './core/services/accessibility.service';
import { AuthService } from './core/services/auth.service';
import { CurrencyService } from './core/services/currency.service';
import { HouseholdService } from './core/services/household.service';
import { TranslationService } from './core/services/translation.service';
import { addDays } from './core/utils/transaction-date.utils';
import {
  FakeMediaMatcher,
  MockAuthService,
  accessibleName,
  atExtraLarge,
  brokenWords,
  catalogTranslator,
  closeEveryDialog,
  createMockUser,
  expectGlyphSquare,
  expectLabelWhole,
  getDocumentAsOwner,
  glyphBox,
  keepTheThemeWhereFound,
  pinToggleFace,
  pressKey,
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
   * options. Onboarding is complete, so no welcome dialog opens. `extra`
   * are providers a case adds of its own, a window's width among them.
   */
  async function bringOnline(name: string, extra: Provider[] = []): Promise<{ firestore: Firestore; uid: string }> {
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
        { provide: AuthService, useValue: mockAuth },
        ...extra
      ],
      teardown: { destroyAfterEach: false }
    });
    harness = await RouterTestingHarness.create();
    return { firestore, uid };
  }

  /** A phone's window, 320px wide, for the breakpoints the shell and a page ask the CDK for. */
  function aPhonesWindow(): Provider[] {
    return [{ provide: MediaMatcher, useValue: new FakeMediaMatcher(new BehaviorSubject<number>(320)) }];
  }

  /** Holds the routed page `selector` to PAGE_WIDTH, in the face a width case pins, and hands it back. */
  function atPageWidth(selector: string): HTMLElement {
    const page = document.querySelector<HTMLElement>(selector)!;
    page.style.display = 'block';
    page.style.width = `${PAGE_WIDTH}px`;
    pinToggleFace(page);
    harness!.detectChanges();
    return page;
  }

  /** Writes one row of the account's own, in the seeded category of its type and dated `on`, and hands back its id. */
  async function addRow(
    firestore: Firestore,
    uid: string,
    row: { type: 'expense' | 'income'; amount: number; description: string; on: Date }
  ): Promise<string> {
    const date = Timestamp.fromDate(row.on);
    return (
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: row.type,
        categoryId: row.type === 'expense' ? 'rows-spent' : 'rows-earned',
        amount: row.amount,
        currency: 'USD',
        amountInBaseCurrency: row.amount,
        exchangeRate: 1,
        description: row.description,
        date,
        createdAt: date,
        updatedAt: date,
        isRecurring: false
      })
    ).id;
  }

  /** Ten in the morning of the local day `days` days before today. */
  function daysBack(days: number): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 10);
  }

  /**
   * Ten in the morning of the 1st, `months` calendar months before this one: the one day of a month
   * that is inside the span the dashboard compares a month still running against, whatever today is.
   */
  function firstOfMonth(months: number): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() - months, 1, 10);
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

  it(
    'makes the household switcher as wide as its column, the whole of the header, in a 280px page over a seeded household, in the keys this run renders and in English',
    async () => {
      const { firestore, uid } = await bringOnline('household');
      await setDoc(doc(firestore, `users/${uid}`), {
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: { baseCurrency: 'USD', language: 'en' }
      });
      const households = TestBed.inject(HouseholdService);
      await households.create('Rows home');
      try {
        await harness!.navigateByUrl('/household');
        await waitFor("the household page's switcher, over the seeded household", () =>
          (document.querySelector('app-household .household-switcher .mat-mdc-select-value')?.textContent ?? '').includes('Rows home'));
        const page = atPageWidth('app-household');

        const read = (words: string): void => {
          const header = page.querySelector<HTMLElement>('app-page-header .page-header')!.getBoundingClientRect();
          const column = page.querySelector<HTMLElement>('app-page-header .page-header-text')!.getBoundingClientRect();
          const field = page.querySelector<HTMLElement>('.household-switcher')!.getBoundingClientRect();
          expect(header.width).withContext(`${words}: the header's row, px, the page's width`).toBeCloseTo(PAGE_WIDTH, 0);
          expect(column.width).withContext(`${words}: the header's text column, px, against its row's`).toBeCloseTo(header.width, 0);
          expect(field.width).withContext(`${words}: the switcher, px, against its column's`).toBeCloseTo(column.width, 0);
          expect(field.left).withContext(`${words}: the switcher's left edge against its column's`).toBeCloseTo(column.left, 0);
        };
        expect(page.querySelector('app-page-header .page-subtitle')?.textContent?.trim())
          .withContext('the subtitle, a key as no catalog is served: one word, shorter than the column')
          .toBe('household.memberSubtitle');
        read('in keys');
        inEnglishWords();
        read('in English');
      } finally {
        await households.deleteAll();
      }
    },
    CASE_TIMEOUT
  );

  it(
    "opens a detected payment's row by its text block, one button, onto the five payments the emulator holds, and sets its amount and Track as recurring on one line at Extra large, on Reports' Patterns tab in a 280px page",
    async () => {
      const { firestore, uid } = await bringOnline('patterns');
      const paid = [12.99, 12.98, 12.97, 12.96, 12.95];
      const ids: string[] = [];
      for (const [back, amount] of paid.entries()) {
        ids.push(await addRow(firestore, uid, {
          type: 'expense',
          amount,
          description: 'Streaming subscription',
          on: daysBack(2 + 30 * back)
        }));
      }

      await harness!.navigateByUrl('/reports?tab=insights');
      const row = (): HTMLElement | null =>
        document.querySelector<HTMLElement>('app-recurring-list .row-convert')?.closest<HTMLElement>('.recurring-row') ?? null;
      await waitFor('the detected payment, with its opener and its Track as recurring', () => !!row()?.querySelector('button.row-text'));
      atPageWidth('app-reports');
      inEnglishWords();
      const say = catalogTranslator('en', { strict: true });

      await atPhonePadding('app-recurring-list', async () => {
        const opener = row()!.querySelector<HTMLButtonElement>('button.row-text')!;
        expect(Array.from(row()!.querySelectorAll('button'), button => button.className.includes('row-convert') ? 'Track as recurring' : button.className))
          .withContext("the row's buttons")
          .toEqual(['row-text', 'Track as recurring']);
        expect(opener.querySelector('.row-label')?.textContent?.trim()).withContext("the opener's name").toBe('Streaming subscription');
        expect(opener.querySelector('.row-meta')?.textContent)
          .withContext("the opener's details, the count of payments among them")
          .toContain(say('insights.occurrences', { count: paid.length }));
        expect(opener.getAttribute('aria-expanded')).withContext('the row, closed').toBe('false');
        expect(row()!.querySelector('app-insight-transaction-list')).withContext('the payments, before the press').toBeNull();

        opener.click();
        await waitFor("the row's payments", () => !!row()?.querySelector('app-insight-transaction-list .transaction-item'));
        expect(opener.getAttribute('aria-expanded')).withContext('the row, open').toBe('true');
        const shown = Array.from(row()!.querySelectorAll<HTMLElement>('app-insight-transaction-list .transaction-item'));
        expect(shown.map(item => item.querySelector('.transaction-description')?.textContent?.trim()))
          .withContext('the payments the row lists, by name')
          .toEqual(paid.map(() => 'Streaming subscription'));
        const held: number[] = [];
        for (const id of ids) {
          const stored = await getDocumentAsOwner(`users/${uid}/transactions/${id}`);
          held.push(Number((stored?.['amount'] as { doubleValue?: number } | undefined)?.doubleValue));
        }
        expect(shown.map(item => Number((item.querySelector('.transaction-amount')?.textContent ?? '').replace(/[^0-9.]/g, ''))).sort())
          .withContext('the amounts the row lists, against the five the emulator holds')
          .toEqual([...held].sort());

        atExtraLarge(harness!.fixture);
        const main = row()!.querySelector<HTMLElement>('.row-main')!.getBoundingClientRect();
        const text = row()!.querySelector<HTMLElement>('button.row-text')!.getBoundingClientRect();
        const amount = row()!.querySelector<HTMLElement>('.row-amount')!.getBoundingClientRect();
        const convert = row()!.querySelector<HTMLElement>('.row-convert')!.getBoundingClientRect();
        expect(amount.top < convert.bottom && convert.top < amount.bottom)
          .withContext(`the amount (${amount.top} to ${amount.bottom}) and Track as recurring (${convert.top} to ${convert.bottom}), on one line`)
          .toBeTrue();
        expect(amount.right).withContext("the amount's far edge, before Track as recurring").toBeLessThanOrEqual(convert.left + 0.5);
        expect(convert.right).withContext("Track as recurring's far edge, inside the row's").toBeLessThanOrEqual(main.right + 0.5);
        expect(amount.left).withContext("the amount's near edge, inside the row's").toBeGreaterThanOrEqual(main.left - 0.5);
        expect(Math.max(amount.bottom, convert.bottom))
          .withContext("the foot of the amount's line, the row's last")
          .toBeCloseTo(main.bottom, 0);
        expect(text.bottom)
          .withContext("the text block's foot, above the amount's line in a row this narrow")
          .toBeLessThanOrEqual(Math.min(amount.top, convert.top) + 0.5);
      });
    },
    CASE_TIMEOUT
  );

  it(
    "draws the bottom bar's four glyphs and a stat card's arrow 1.3 times their default size at Extra large, each in a square of its own size, on the dashboard at a phone's breakpoint",
    async () => {
      const { firestore, uid } = await bringOnline('glyphs', aPhonesWindow());
      await addRow(firestore, uid, { type: 'expense', amount: 30, description: 'Rows expense, last month', on: firstOfMonth(1) });
      await addRow(firestore, uid, { type: 'income', amount: 800, description: 'Rows income, last month', on: firstOfMonth(1) });

      await harness!.navigateByUrl('/dashboard');
      const glyphs = (): [string, Element][] => [
        ...Array.from(
          document.querySelectorAll('.bottom-nav-container.visible .nav-item .icon-pill mat-icon'),
          (icon, index): [string, Element] => [`the bottom bar's glyph ${index + 1}, ${icon.textContent?.trim()}`, icon]
        ),
        ...Array.from(document.querySelectorAll('app-financial-summary app-stat-card .delta-chip mat-icon'))
          .slice(0, 1)
          .map((icon): [string, Element] => [`a stat card's arrow, ${icon.textContent?.trim()}`, icon])
      ];
      await waitFor("the phone's bar under the dashboard, with its four links", () =>
        document.querySelectorAll('.bottom-nav-container.visible .nav-item .icon-pill mat-icon').length === 4);
      await waitFor("a stat card with its change against last month's seeded rows", () => glyphs().length === 5);

      expect(getComputedStyle(document.documentElement).fontSize).withContext('the root font-size, the default').toBe('16px');
      const sizes = glyphs().map(([name, icon]) => {
        const { fontSize } = glyphBox(icon);
        expect(fontSize).withContext(`${name}: its default size, px`).toBeGreaterThan(0);
        expectGlyphSquare(icon, fontSize, `${name}, at the default size`);
        return fontSize;
      });

      atExtraLarge(harness!.fixture);
      const larger = glyphs();
      expect(larger.length).withContext('the same five glyphs at Extra large').toBe(sizes.length);
      larger.forEach(([name, icon], index) => {
        expectGlyphSquare(icon, sizes[index] * 1.3, `${name}, at Extra large, 1.3 times its ${sizes[index]}px`);
      });
    },
    CASE_TIMEOUT
  );

  it(
    "moves Monthly Details to its far edge on a dispatched End and back on a dispatched Home, each keydown coming back cancelled, on /reports?tab=monthly over three seeded months in a 280px page at a phone's breakpoint",
    async () => {
      const { firestore, uid } = await bringOnline('monthly', aPhonesWindow());
      await addRow(firestore, uid, { type: 'expense', amount: 31, description: 'Rows expense, a month back', on: firstOfMonth(1) });
      await addRow(firestore, uid, { type: 'expense', amount: 62, description: 'Rows expense, two months back', on: firstOfMonth(2) });

      await harness!.navigateByUrl('/reports?tab=monthly');
      const rows = (): string[] =>
        Array.from(document.querySelectorAll('app-monthly-comparison .table-container tr.mat-mdc-row'), each => each.textContent ?? '');
      await waitFor("Monthly Details' table", () => rows().length > 0);
      document.querySelector<HTMLElement>('app-period-selector mat-button-toggle[value="last3Months"] button')!.click();
      await waitFor('the three months of Last 3 months, the two seeded behind this one among them', () =>
        rows().length === 3 && rows().some(text => text.includes('31.00')) && rows().some(text => text.includes('62.00')));
      atPageWidth('app-reports');
      inEnglishWords();
      const say = catalogTranslator('en', { strict: true });

      await atPhonePadding('app-monthly-comparison', async () => {
        const region = document.querySelector<HTMLElement>('app-monthly-comparison .table-container')!;
        await waitFor('the container, a tab stop once its table runs past it', () => region.getAttribute('tabindex') === '0');
        const columns = Array.from(region.querySelectorAll<HTMLElement>('th.mat-mdc-header-cell'));
        const first = columns[0];
        const last = columns[columns.length - 1];
        const box = (): DOMRect => region.getBoundingClientRect();
        const reach = region.scrollWidth - region.clientWidth;

        expect(columns.map(column => column.textContent?.trim()))
          .withContext("a phone's four columns, Balance the last")
          .toEqual([say('transactions.month'), say('common.income'), say('common.totalExpenses'), say('common.balance')]);
        expect(region.getAttribute('role')).withContext("the container's role").toBe('region');
        expect(accessibleName(region)).withContext("the region's name, the card's title").toBe(say('reports.monthlyDetails'));
        expect(reach).withContext('how far the table runs past its container, px').toBeGreaterThan(1);
        expect(region.scrollHeight)
          .withContext('the container has nothing to scroll downward, so the browser would give End and Home to the page')
          .toBeLessThanOrEqual(region.clientHeight + 1);
        expect(last.getBoundingClientRect().right)
          .withContext("Balance's far edge before any key, out past the container's")
          .toBeGreaterThan(box().right + 1);

        region.focus();
        expect(document.activeElement).withContext('focus, on the region').toBe(region);

        const end = pressKey(region, 'End');
        expect(end.defaultPrevented).withContext('End, cancelled').toBeTrue();
        expect(region.scrollLeft).withContext('End: as far as the table runs past its container').toBeCloseTo(reach, 0);
        expect(last.getBoundingClientRect().right)
          .withContext("Balance's far edge after End, inside the container's")
          .toBeLessThanOrEqual(box().right + 0.5);

        const home = pressKey(region, 'Home');
        expect(home.defaultPrevented).withContext('Home, cancelled').toBeTrue();
        expect(region.scrollLeft).withContext('Home').toBe(0);
        expect(first.getBoundingClientRect().left)
          .withContext("Month's near edge after Home, inside the container's")
          .toBeGreaterThanOrEqual(box().left - 0.5);
      });
    },
    CASE_TIMEOUT
  );
});
