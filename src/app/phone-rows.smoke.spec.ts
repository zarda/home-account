/**
 * The toggle rows of #583 on their real pages, through the real route
 * configuration against the emulators: Reports' Expense/Income pair on its
 * Categories tab and the Forecast's horizon, each with seeded rows in a 280px
 * page, and the goal form's kind toggle in a 320px pane, opened from
 * Budgets' Goals tab. Whichever segment is checked, each segment's label is
 * laid inside its segment and its group clips nothing; the pair's and the
 * goal form's labels sit on one line. The Forecast's three labels, in the
 * face the runner measures in, take two lines each in the 216px row a 320px
 * window gives them, which the row's container rule lets them do, so theirs
 * are held to splitting no word, as the Forecast's unit spec holds them.
 *
 * With them, four more rows a phone shows, each on its real page: the
 * household switcher against its column (#611), a detected payment's row on
 * Reports' Patterns tab, whose text opens its payments (#597), the bottom
 * bar's glyphs and a stat card's arrow at Extra large (#570), and Monthly
 * Details' scroll region under End and Home (#618). Two glyphs no rule
 * sizes, the header's sidebar button's and a dashboard card's menu button's,
 * are read beside them: 24px at the default text size and 31.2px at Extra
 * large, each in a button whose box does not move.
 *
 * And what ADRs 0245, 0246, 0248 and 0249 changed, read on the real pages
 * over seeded rows: the dashboard's three totals and its content cards in
 * one look, and each card's edge at 3:1 once high contrast is set through
 * the AccessibilityService the settings page calls, with a card that draws
 * its own border showing that border alone; Spending Analysis's and the
 * Forecast's tables, opened by their buttons and holding a row for each
 * point the chart was given; the period selector's tick on the chosen
 * period, kept inside its strip in a 320px page; the chosen month chip's
 * tick over the months the app's own backfill saved; and a transaction
 * saved through the real form, marked by the ringed tick until the
 * highlight goes.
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
import { Chart } from 'chart.js';
import { routes } from './app.routes';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { AccessibilityService } from './core/services/accessibility.service';
import { AuthService } from './core/services/auth.service';
import { BudgetService } from './core/services/budget.service';
import { CurrencyService } from './core/services/currency.service';
import { HouseholdService } from './core/services/household.service';
import { ThemeService } from './core/services/theme.service';
import { TranslationService } from './core/services/translation.service';
import { addDays } from './core/utils/transaction-date.utils';
import {
  FakeMediaMatcher,
  MockAuthService,
  PALETTES,
  accessibleName,
  afterTwoFrames,
  atExtraLarge,
  brokenWords,
  catalogTranslator,
  channels,
  closeEveryDialog,
  createMockUser,
  expectGlyphSquare,
  expectIconHeld,
  expectLabelWhole,
  getDocumentAsOwner,
  glyphBox,
  iconBox,
  keepTheThemeWhereFound,
  listDocumentIdsAsOwner,
  overflowOf,
  paintedBackground,
  pinToggleFace,
  pressKey,
  provideNoMotion,
  ratio,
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
   * of padding a side; the row its unit spec holds.
   */
  const FORECAST_ROW_WIDTH = 216;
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
    "draws a glyph no rule sizes, the header's sidebar button's and a dashboard card's menu button's, at 24px and at 31.2px once Extra large is set, in a button whose box stays the size it was and holds the glyph whole",
    async () => {
      await bringOnline('unsized');
      await harness!.navigateByUrl('/dashboard');
      const buttons: [string, string][] = [
        ["the header's sidebar button", 'app-header button.menu-button'],
        ["a dashboard card's menu button", 'app-dashboard app-dashboard-card-menu button.card-menu-trigger']
      ];
      const drawn = (selector: string): { button: HTMLElement; glyph: HTMLElement } => {
        const button = document.querySelector<HTMLElement>(selector)!;
        return { button, glyph: button.querySelector<HTMLElement>('mat-icon')! };
      };
      await waitFor("the header's sidebar button and a card's menu button over the seeded rows, each with its glyph", () =>
        buttons.every(([, selector]) => !!document.querySelector(`${selector} mat-icon`)) &&
        !document.querySelector('app-dashboard app-loading-spinner'));
      settleAnimations(document);

      expect(getComputedStyle(document.documentElement).fontSize).withContext('the root font-size, the default').toBe('16px');
      const before = buttons.map(([name, selector]) => {
        const { button, glyph } = drawn(selector);
        expectGlyphSquare(glyph, 24, `${name}'s glyph, ${glyph.textContent?.trim()}, at the default text size`);
        const box = iconBox(button);
        expect(box.width).withContext(`${name}: drawn, its width, px`).toBeGreaterThanOrEqual(40);
        expect(box.height).withContext(`${name}: drawn, its height, px`).toBeGreaterThanOrEqual(40);
        const overflow = overflowOf(button);
        expectIconHeld(button, glyph, `${name}, at the default text size`, overflow);
        return { box, overflow };
      });

      atExtraLarge(harness!.fixture);
      buttons.forEach(([name, selector], index) => {
        const { button, glyph } = drawn(selector);
        expectGlyphSquare(glyph, 31.2, `${name}'s glyph, ${glyph.textContent?.trim()}, at Extra large, one and a half of the 20.8px root`);
        const box = iconBox(button);
        expect(box.width).withContext(`${name}: its width at Extra large against its width before, px`).toBeCloseTo(before[index].box.width, 1);
        expect(box.height).withContext(`${name}: its height at Extra large against its height before, px`).toBeCloseTo(before[index].box.height, 1);
        expectIconHeld(button, glyph, `${name}, at Extra large`, before[index].overflow);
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
          .toEqual([say('common.month'), say('common.income'), say('common.totalExpenses'), say('common.balance')]);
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

  /** The palette the page is in, by the classes the page's ThemeService and AccessibilityService stamped on `<html>`. */
  function paletteShown(): string {
    const root = document.documentElement.classList;
    return PALETTES.find(({ classes }) => classes.every(name => root.contains(name)) && classes.includes('high-contrast') === root.contains('high-contrast'))?.name ?? 'no palette';
  }

  /**
   * Fails the case unless `colour`, an edge's, is opaque and reads at 3:1 or
   * better against the fill painted under `card` and against the page under
   * the card's host, in the palette the page is in.
   */
  function expectEdgeAtThreeToOne(colour: string, card: HTMLElement, name: string): void {
    const page = card.parentElement!;
    expect(channels(colour).alpha).withContext(`${name}: opaque, ${colour}`).toBe(1);
    expect(ratio(channels(colour).rgb, paintedBackground(card)))
      .withContext(`${name}: against the card's fill`)
      .toBeGreaterThanOrEqual(3);
    expect(ratio(channels(colour).rgb, paintedBackground(page)))
      .withContext(`${name}: against the page`)
      .toBeGreaterThanOrEqual(3);
  }

  it(
    "gives the dashboard's three totals the content cards' radius, fill and border, firms every card's edge to 3:1 against its fill and the page once high contrast is set as the settings page sets it, and leaves a budget card, which draws its own border, one edge",
    async () => {
      await bringOnline('cards');
      await TestBed.inject(BudgetService).createBudget({
        categoryId: 'rows-spent',
        name: 'Rows budget',
        amount: 100,
        currency: 'USD',
        period: 'monthly'
      });
      const accessibility = TestBed.inject(AccessibilityService);
      await harness!.navigateByUrl('/dashboard');
      const totals = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('app-financial-summary app-stat-card > mat-card'));
      const content = (): HTMLElement[] =>
        Array.from(document.querySelectorAll<HTMLElement>('app-dashboard .dashboard-grid mat-card:not(.mat-mdc-card-outlined)'));
      await waitFor("the dashboard's three totals and its content cards, over the seeded rows", () =>
        totals().length === 3 && content().length > 1 && !document.querySelector('app-dashboard app-loading-spinner'));
      settleAnimations(document);

      const look = (card: HTMLElement) => {
        const style = getComputedStyle(card);
        return { radius: style.borderTopLeftRadius, fill: style.backgroundColor, border: style.borderTopWidth };
      };
      const model = look(content()[0]);
      expect(model.radius).withContext('the first content card\'s radius, the 16px every card takes').toBe('16px');
      for (const [index, card] of content().entries()) {
        expect(look(card)).withContext(`content card ${index + 1}, ${card.className}, against the first`).toEqual(model);
        expect(getComputedStyle(card, '::after').borderTopColor)
          .withContext(`content card ${index + 1}'s edge before high contrast, transparent as Material ships it`)
          .toBe('rgba(0, 0, 0, 0)');
      }
      for (const [index, card] of totals().entries()) {
        expect(card.classList).withContext(`total ${index + 1}: a Material card`).toContain('mat-mdc-card');
        expect(card.classList).withContext(`total ${index + 1}: no elevation-card class`).not.toContain('elevation-card');
        expect(look(card)).withContext(`total ${index + 1}, against the first content card`).toEqual(model);
      }

      try {
        accessibility.setHighContrast(true);
        TestBed.tick();
        await waitFor('high contrast on the page', () => document.documentElement.classList.contains('high-contrast'));
        settleAnimations(document);
        const palette = paletteShown();
        for (const [name, card] of [
          ...totals().map((card, index): [string, HTMLElement] => [`total ${index + 1}`, card]),
          ...content().map((card, index): [string, HTMLElement] => [`content card ${index + 1}, ${card.className}`, card])
        ]) {
          const edge = getComputedStyle(card, '::after');
          expect([edge.borderTopStyle, edge.borderTopWidth]).withContext(`${palette}: ${name}'s edge, style and width`).toEqual(['solid', '1px']);
          expect(edge.borderTopLeftRadius).withContext(`${palette}: ${name}'s edge follows its corner`).toBe(getComputedStyle(card).borderTopLeftRadius);
          expectEdgeAtThreeToOne(edge.borderTopColor, card, `${palette}: ${name}'s edge`);
        }

        await harness!.navigateByUrl('/budgets');
        const own = (): HTMLElement | null => document.querySelector<HTMLElement>('app-budget-progress-card mat-card.budget-card');
        await waitFor("Budgets' card for the seeded budget", () => !!own() && (own()!.textContent ?? '').includes('Rows budget'));
        settleAnimations(document);
        const card = own()!;
        expect(getComputedStyle(card, '::after').borderTopColor)
          .withContext(`${palette}: the budget card's Material edge, left off, so one edge shows`)
          .toBe('rgba(0, 0, 0, 0)');
        expect(getComputedStyle(card).borderTopWidth).withContext(`${palette}: the budget card's own border, its width`).toBe('1px');
        expectEdgeAtThreeToOne(getComputedStyle(card).borderTopColor, card, `${palette}: the budget card's own border`);
      } finally {
        accessibility.setHighContrast(false);
        TestBed.tick();
        harness!.detectChanges();
      }
      expect(document.documentElement.classList.contains('high-contrast')).withContext('high contrast, off again').toBeFalse();
    },
    CASE_TIMEOUT
  );

  /** What `--radius-card` computes to on this page, read off a probe that draws nothing else. */
  function cardRadiusToken(): string {
    const probe = document.createElement('div');
    probe.style.borderRadius = 'var(--radius-card)';
    document.body.appendChild(probe);
    try {
      return getComputedStyle(probe).borderTopLeftRadius;
    } finally {
      probe.remove();
    }
  }

  /** Opens `url` and hands back the one element `selector` names once it is drawn with no spinner on the page. */
  async function drawnOn(url: string, selector: string): Promise<HTMLElement> {
    await harness!.navigateByUrl(url);
    await waitFor(`${url}: ${selector}`, () => !!document.querySelector(selector) && !document.querySelector('app-loading-spinner'));
    settleAnimations(document);
    return document.querySelector<HTMLElement>(selector)!;
  }

  it(
    "draws a budget card, a goal card, Reports' tab strip and chart card and /data's Danger Zone, a card each on a page of its own, with the one 16px corner of --radius-card on all four corners",
    async () => {
      const { firestore, uid } = await bringOnline('corners');
      await TestBed.inject(BudgetService).createBudget({
        categoryId: 'rows-spent',
        name: 'Rows budget',
        amount: 100,
        currency: 'USD',
        period: 'monthly'
      });
      await addDoc(collection(firestore, `users/${uid}/goals`), {
        userId: uid,
        kind: 'saving',
        name: 'Rows goal',
        targetAmount: 800,
        contributedAmount: 120,
        linkedAmount: 0,
        currency: 'USD',
        isActive: true,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });
      const token = cardRadiusToken();
      expect(token).withContext('--radius-card, as the page computes it').toBe('16px');

      const corners = (card: HTMLElement): string[] => {
        const style = getComputedStyle(card);
        return [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius];
      };
      const cards: [string, string, string][] = [
        ['/budgets', 'app-budget-progress-card mat-card.budget-card', "Budgets' card for the seeded budget"],
        ['/budgets?tab=goals', 'app-goal-progress-card mat-card.goal-card', "Goals' card for the seeded goal"],
        ['/reports?tab=analysis', 'app-reports .reports-tabs', "Reports' tab strip"],
        ['/reports?tab=analysis', 'app-spending-analysis mat-card.chart-card', "Spending Analysis's chart card"],
        ['/data', 'app-data-management .danger-zone', "/data's Danger Zone"]
      ];
      for (const [url, selector, name] of cards) {
        const card = await drawnOn(url, selector);
        expect(card.getBoundingClientRect().height).withContext(`${name}: drawn, its height`).toBeGreaterThan(0);
        expect(corners(card)).withContext(`${name}: its four corners, against --radius-card`).toEqual([token, token, token, token]);
      }
    },
    CASE_TIMEOUT
  );

  it(
    "firms /data's Danger Zone's tinted edge, translucent as it ships, to an opaque 3:1 against its own fill and the page once high contrast is set as the settings page sets it, in light and in dark",
    async () => {
      await bringOnline('danger-edge');
      const accessibility = TestBed.inject(AccessibilityService);
      const theme = TestBed.inject(ThemeService);
      const chosen = theme.theme();
      const zone = await drawnOn('/data', 'app-data-management .danger-zone');
      const edge = (): string => getComputedStyle(zone).borderTopColor;

      try {
        for (const [scheme, palette] of [['light', 'high contrast'], ['dark', 'dark high contrast']] as const) {
          theme.setTheme(scheme);
          accessibility.setHighContrast(false);
          TestBed.tick();
          await waitFor(`${scheme}, without high contrast`, () => !document.documentElement.classList.contains('high-contrast'));
          settleAnimations(document);
          expect(channels(edge()).alpha)
            .withContext(`${scheme}: the edge's alpha before high contrast, the 30% tint it ships with`)
            .toBeLessThan(1);

          accessibility.setHighContrast(true);
          TestBed.tick();
          await waitFor(`${palette} on the page`, () => paletteShown() === palette);
          settleAnimations(document);
          const style = getComputedStyle(zone);
          expect([style.borderTopStyle, style.borderTopWidth]).withContext(`${palette}: the edge, style and width`).toEqual(['solid', '1px']);
          expect(new Set([style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor]).size)
            .withContext(`${palette}: colours across the four sides`)
            .toBe(1);
          expectEdgeAtThreeToOne(edge(), zone, `${palette}: the Danger Zone's edge`);
        }
      } finally {
        accessibility.setHighContrast(false);
        theme.setTheme(chosen);
        TestBed.tick();
        harness!.detectChanges();
      }
      expect(document.documentElement.classList.contains('high-contrast')).withContext('high contrast, off again').toBeFalse();
    },
    CASE_TIMEOUT
  );

  /**
   * Opens the chart table in `page` by its button, a real click, and fails
   * the case unless the button's words say it is open, with no aria-expanded
   * to say so a second time, and it names the scroll region it opened, the
   * table has its caption and a column head for each column, and
   * it holds one row for each label the chart beside it was drawn with,
   * headed by that label, first to last. Closes it again by the same button.
   * Hands back the rows' cells, by row.
   */
  async function expectTableOfTheChart(page: string, name: string): Promise<string[][]> {
    const root = document.querySelector<HTMLElement>(`${page} app-chart-data-table`)!.parentElement!;
    const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
    await waitFor(`${name}: the chart, drawn with its labels`, () => (Chart.getChart(canvas)?.data.labels?.length ?? 0) > 0);
    const labels = (Chart.getChart(canvas)!.data.labels ?? []).map(label => String(label));
    expect(canvas.getAttribute('role')).withContext(`${name}: the canvas's role`).toBe('img');
    expect(accessibleName(canvas)).withContext(`${name}: the canvas's name`).not.toBe('');

    const button = root.querySelector<HTMLButtonElement>('app-chart-data-table button.chart-data-table-toggle')!;
    expect(button.textContent?.trim()).withContext(`${name}: the button, closed`).toBe('common.showAsTable');
    expect(button.hasAttribute('aria-expanded')).withContext(`${name}: aria-expanded, closed, which the words already say`).toBeFalse();
    expect(root.querySelector('app-chart-data-table table')).withContext(`${name}: no table before the press`).toBeNull();

    button.click();
    await waitFor(`${name}: the table`, () => !!root.querySelector('app-chart-data-table table'));
    const region = root.querySelector<HTMLElement>('app-chart-data-table .chart-data-table-scroller')!;
    const table = region.querySelector<HTMLTableElement>('table')!;
    expect(button.textContent?.trim()).withContext(`${name}: the button, open`).toBe('common.hideTable');
    expect(button.hasAttribute('aria-expanded')).withContext(`${name}: aria-expanded, open, which the words already say`).toBeFalse();
    expect(button.getAttribute('aria-controls')).withContext(`${name}: aria-controls, the region it opened`).toBe(region.id);
    expect(table.caption?.textContent?.trim()).withContext(`${name}: the caption`).not.toBe('');
    const heads = Array.from(table.querySelectorAll('thead th'));
    expect(heads.length).withContext(`${name}: column heads`).toBeGreaterThan(1);
    expect(heads.every(head => head.getAttribute('scope') === 'col')).withContext(`${name}: every column head scoped to its column`).toBeTrue();
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    const headers = rows.map(row => row.querySelector('th[scope="row"]')?.textContent?.trim() ?? '');
    expect(rows.length).withContext(`${name}: a row for each of the chart's ${labels.length} points`).toBe(labels.length);
    expect(headers[0]).withContext(`${name}: the first row's header, the chart's first label`).toBe(labels[0]);
    expect(headers.at(-1)).withContext(`${name}: the last row's header, the chart's last label`).toBe(labels.at(-1));
    expect(headers).withContext(`${name}: every row's header, the chart's labels in order`).toEqual(labels);
    const cells = rows.map(row => Array.from(row.querySelectorAll('td'), cell => cell.textContent?.trim() ?? ''));
    expect(cells.every(row => row.length === heads.length - 1)).withContext(`${name}: a cell under each head after the first`).toBeTrue();

    button.click();
    await waitFor(`${name}: the table, closed again`, () => !root.querySelector('app-chart-data-table table'));
    expect(button.textContent?.trim()).withContext(`${name}: the button, closed again`).toBe('common.showAsTable');
    expect(button.hasAttribute('aria-expanded')).withContext(`${name}: aria-expanded, closed again`).toBeFalse();
    expect(button.getAttribute('aria-controls')).withContext(`${name}: aria-controls, closed again`).toBeNull();
    return cells;
  }

  it(
    "opens Spending Analysis's and the Forecast's tables by their buttons on /reports, each with a row for each point the chart draws from the emulator's rows",
    async () => {
      const { firestore, uid } = await bringOnline('chart-tables');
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

      await harness!.navigateByUrl('/reports?tab=analysis');
      await waitFor("Spending Analysis's table button, over the seeded rows", () =>
        !!document.querySelector('app-spending-analysis app-chart-data-table button')
        && !document.querySelector('app-reports app-loading-spinner'));
      const trend = await expectTableOfTheChart('app-spending-analysis', 'Spending Analysis');
      expect(trend.some(row => row.some(cell => cell.includes('900.00'))))
        .withContext("Spending Analysis's cells, the seeded income of 900 among them")
        .toBeTrue();

      await harness!.navigateByUrl('/reports?tab=forecast');
      await waitFor("the Forecast's table button, once the seeded rule is drawn", () =>
        !!document.querySelector('app-forecast app-chart-data-table button'));
      const forecast = await expectTableOfTheChart('app-forecast', 'the Forecast');
      expect(forecast.some(row => row.some(cell => cell.includes('700.00'))))
        .withContext("the Forecast's cells, the seeded rule's 700 projected among them")
        .toBeTrue();
    },
    CASE_TIMEOUT
  );

  /**
   * Runs `fn` with the dashboard's header as a phone lays it, in the page
   * `page`: the header's host back in the column its base rule sets, which
   * the tablet rule Karma's 756px window meets lays in a row, the period
   * selector's short labels in place of its long ones, and the selector's
   * two phone rules for its segments and their labels laid on them.
   */
  async function atPhoneHeader(page: HTMLElement, fn: () => Promise<void>): Promise<void> {
    const header = page.querySelector<HTMLElement>('app-page-header')!;
    header.style.flexDirection = 'column';
    header.style.alignItems = 'stretch';
    page.querySelectorAll<HTMLElement>('app-period-selector .desktop-label').forEach(label => (label.style.display = 'none'));
    page.querySelectorAll<HTMLElement>('app-period-selector .mobile-label').forEach(label => (label.style.display = 'inline'));
    const phone = 'max-width: 599.98px';
    const labels = Array.from(page.querySelectorAll<HTMLElement>('app-period-selector .mat-button-toggle-label-content'));
    const segments = Array.from(page.querySelectorAll<HTMLElement>('app-period-selector mat-button-toggle'));
    await underRule(
      rulesUnder(phone, text => text.includes('.period-toggle') && text.includes('mat-button-toggle-label-content'))[0],
      labels, "the period selector's phone rule for its labels", () =>
        underRule(rulesUnder(phone, text => /\.period-toggle\b.*mat-button-toggle(?!-)/.test(text))[0], segments,
          "the period selector's phone rule for its segments", fn)
    );
  }

  it(
    "ticks the chosen period, and keeps it inside its strip once the last period is chosen, on the dashboard in a 320px page laid as a phone lays it, the selector held to 200px so its strip runs well past its box on any face, in English at Extra large",
    async () => {
      await bringOnline('period', aPhonesWindow());
      await harness!.navigateByUrl('/dashboard');
      await waitFor("the dashboard's period selector", () =>
        document.querySelectorAll('app-dashboard app-period-selector mat-button-toggle').length === 4);
      const page = document.querySelector<HTMLElement>('app-dashboard')!;
      page.style.display = 'block';
      page.style.width = '320px';
      pinToggleFace(page);
      inEnglishWords();
      atExtraLarge(harness!.fixture);

      const scroller = page.querySelector<HTMLElement>('app-period-selector .period-toggle-scroller')!;
      const segments = (): HTMLElement[] => Array.from(scroller.querySelectorAll<HTMLElement>('mat-button-toggle'));
      const ticked = (): (string | null)[] =>
        segments().filter(segment => {
          const wrapper = segment.querySelector<HTMLElement>('.mat-button-toggle-checkbox-wrapper');
          const pseudo = wrapper?.querySelector('mat-pseudo-checkbox');
          const mark = pseudo ? getComputedStyle(pseudo, '::after') : null;
          return !!wrapper && wrapper.getBoundingClientRect().width > 0 && !!mark
            && mark.opacity === '1' && parseFloat(mark.borderBottomWidth) > 0 && parseFloat(mark.borderLeftWidth) > 0;
        }).map(segment => segment.getAttribute('value'));
      const scrollerOfThePage = document.scrollingElement as HTMLElement;
      const pageAt = { left: scrollerOfThePage.scrollLeft, top: scrollerOfThePage.scrollTop };

      const selector = page.querySelector<HTMLElement>('app-period-selector')!;
      selector.style.display = 'block';
      selector.style.width = '200px';

      await atPhoneHeader(page, async () => {
        harness!.detectChanges();
        settleAnimations(document);
        expect(page.querySelector<HTMLElement>('app-page-header .page-header')!.getBoundingClientRect().width)
          .withContext("the header's row, px, the page's width")
          .toBeCloseTo(320, 0);
        expect(selector.getBoundingClientRect().width).withContext("the selector's box, px").toBeCloseTo(200, 0);
        expect(scroller.scrollWidth - scroller.clientWidth)
          .withContext(
            `how far the strip runs past its ${scroller.clientWidth}px box, px: about 110 in this Mac's face, and over 40 in a narrower one, which still proves the strip scrolls`
          )
          .toBeGreaterThan(40);
        expect(scroller.scrollLeft).withContext('the strip, at its start before a choice').toBe(0);
        expect(ticked()).withContext('the segments with a tick, on arrival').toEqual(['thisMonth']);

        const last = segments()[3];
        last.querySelector<HTMLElement>('.mat-button-toggle-button')!.click();
        await waitFor('the last period, chosen', () => last.classList.contains('mat-button-toggle-checked'));
        await afterTwoFrames();
        harness!.detectChanges();
        settleAnimations(document);

        expect(ticked()).withContext('the segments with a tick, after the choice').toEqual(['thisYear']);
        const visible = scroller.getBoundingClientRect();
        const box = last.getBoundingClientRect();
        expect(scroller.scrollLeft).withContext("the strip's own scroll, moved").toBeGreaterThan(0);
        expect(box.left).withContext("the chosen segment's start against the strip's").toBeGreaterThanOrEqual(visible.left - 0.5);
        expect(box.right)
          .withContext("the chosen segment's end against the strip's")
          .toBeLessThanOrEqual(visible.left + scroller.clientLeft + scroller.clientWidth + 0.5);
        expect(scrollerOfThePage.scrollLeft).withContext("the page's own scroller, sideways").toBe(pageAt.left);
        expect(scrollerOfThePage.scrollTop).withContext("the page's own scroller, down").toBe(pageAt.top);
      });
    },
    CASE_TIMEOUT
  );

  it(
    "leads the chosen month chip with a check glyph and holds every chip 40px tall, over the closed months the app's own backfill saves from the seeded rows",
    async () => {
      const { firestore, uid } = await bringOnline('months');
      await addRow(firestore, uid, { type: 'expense', amount: 31, description: 'Rows expense, a month back', on: firstOfMonth(1) });
      await addRow(firestore, uid, { type: 'expense', amount: 62, description: 'Rows expense, two months back', on: firstOfMonth(2) });

      await harness!.navigateByUrl('/dashboard');
      const deadline = Date.now() + 15000;
      let saved: string[] = [];
      while (saved.length < 2 && Date.now() < deadline) {
        harness!.detectChanges();
        saved = await listDocumentIdsAsOwner(`users/${uid}/insightSnapshots`);
        if (saved.length < 2) await new Promise(resolve => setTimeout(resolve, 200));
      }
      const month = (back: number): string => {
        const at = firstOfMonth(back);
        return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;
      };
      expect([...saved].sort()).withContext("the months the dashboard's backfill saved").toEqual([month(2), month(1)]);

      await harness!.navigateByUrl('/reports?tab=insights');
      const chips = (): HTMLButtonElement[] => Array.from(document.querySelectorAll<HTMLButtonElement>('app-snapshot-timeline .month-chip'));
      await waitFor('a chip for each saved month', () => chips().length === saved.length);

      const read = (where: string, chosen: number | null): void => {
        chips().forEach((chip, index) => {
          const name = `${where}, chip ${index + 1}`;
          const glyph = chip.querySelector('mat-icon');
          expect(chip.getBoundingClientRect().height).withContext(`${name}: its height, px`).toBeGreaterThanOrEqual(40);
          if (index === chosen) {
            expect(chip.getAttribute('aria-pressed')).withContext(`${name}: aria-pressed`).toBe('true');
            expect(glyph?.textContent?.trim()).withContext(`${name}: its glyph`).toBe('check');
            expect(chip.firstElementChild).withContext(`${name}: the glyph, its first element`).toBe(glyph);
            const words = Array.from(chip.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
            expect(!!words && !!glyph && !!(glyph.compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING))
              .withContext(`${name}: the glyph before the month's words`)
              .toBeTrue();
            expect(glyph!.getBoundingClientRect().width).withContext(`${name}: the glyph's width, px`).toBeGreaterThan(0);
          } else {
            expect(chip.getAttribute('aria-pressed')).withContext(`${name}: aria-pressed`).toBe('false');
            expect(glyph).withContext(`${name}: no glyph`).toBeNull();
          }
        });
      };
      read('before a choice', null);
      chips()[0].click();
      await waitFor('the first chip, chosen', () => chips()[0].getAttribute('aria-pressed') === 'true');
      read('the first chosen', 0);
      chips()[1].click();
      await waitFor('the second chip, chosen', () => chips()[1].getAttribute('aria-pressed') === 'true');
      read('the second chosen', 1);
    },
    CASE_TIMEOUT
  );

  /** Sets an input's value and tells the form, as typing ends. */
  function typeInto(input: HTMLInputElement | null, text: string): void {
    if (!input) throw new Error(`No input to type ${text} into`);
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
  }

  it(
    "marks a transaction saved through the real form with the ringed tick, in the layout the lane renders, until the highlight goes",
    async () => {
      const { uid } = await bringOnline('saved-row');
      await harness!.navigateByUrl('/transactions');
      const listed = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('app-transaction-list [data-tx-id]'));
      await waitFor('the two seeded rows', () => listed().length === 2);

      document.querySelector<HTMLElement>('app-transactions .add-fab')!.click();
      await waitFor('the add menu', () => !!document.querySelector('.mat-mdc-menu-panel button.mat-mdc-menu-item'));
      document.querySelector<HTMLElement>('.mat-mdc-menu-panel button.mat-mdc-menu-item')!.click();
      const form = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-transaction-form');
      const submit = (): HTMLButtonElement | null => form()?.querySelector<HTMLButtonElement>('button.submit-button') ?? null;
      await waitFor('the add form', () => !!submit());
      typeInto(form()!.querySelector<HTMLInputElement>('input[formcontrolname="amount"]'), '6.4');
      typeInto(form()!.querySelector<HTMLInputElement>('input[formcontrolname="description"]'), 'Rows saved row');
      form()!.querySelector<HTMLElement>('mat-select[formcontrolname="categoryId"] .mat-mdc-select-trigger')!.click();
      await waitFor('the category options', () => !!document.querySelector('.mat-mdc-select-panel mat-option'));
      document.querySelector<HTMLElement>('.mat-mdc-select-panel mat-option')!.click();
      await waitFor('the form valid', () => submit()?.disabled === false);
      submit()!.click();

      const marked = (): HTMLElement | null => document.querySelector<HTMLElement>('app-transaction-list .row-highlight');
      await waitFor('the saved row, marked', () => !document.querySelector('mat-dialog-container') && !!marked(), 10000);
      const row = marked()!;
      const holder = row.tagName === 'TR' ? row.querySelector<HTMLElement>('td')! : row;
      const layout = row.tagName === 'TR' ? 'the table' : 'the phone list';
      const id = (row.closest('[data-tx-id]') ?? row.querySelector('[data-tx-id]'))?.getAttribute('data-tx-id') ?? '';
      expect(row.textContent).withContext(`${layout}: the marked row, the one saved`).toContain('Rows saved row');
      const tick = getComputedStyle(holder, '::after');
      expect(tick.content).withContext(`${layout}: the mark's content`).toContain('✓');
      expect([tick.borderTopWidth, tick.borderTopStyle]).withContext(`${layout}: the mark's ring`).toEqual(['1px', 'solid']);
      expect(tick.borderTopColor).withContext(`${layout}: the ring, in the tick's colour`).toBe(tick.color);
      expect(channels(tick.color).alpha).withContext(`${layout}: the tick, opaque`).toBe(1);
      expect(tick.position).withContext(`${layout}: the mark, laid over the row`).toBe('absolute');
      expect(await getDocumentAsOwner(`users/${uid}/transactions/${id}`)).withContext(`${layout}: the marked row's record, in the emulator`).not.toBeNull();

      await waitFor('the highlight, gone', () => !row.classList.contains('row-highlight'), 5000);
      expect(getComputedStyle(holder, '::after').content).withContext(`${layout}: the mark, once the highlight is gone`).toBe('none');
    },
    CASE_TIMEOUT
  );
});
