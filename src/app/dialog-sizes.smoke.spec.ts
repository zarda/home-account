/**
 * The seven doors of #567, opened from their real pages through the real
 * route configuration against the emulators, under the app's own dialog
 * options (provideAppDialogs): the goal form and the goal's Contribute on
 * Budgets' Goals tab, the recurring form from Recurring's Add and from a
 * rule's Edit, Export on Reports, the recurring form again from Insights'
 * detected list, and the household's budget, goal and contribution dialogs.
 * Each pane names its size's variable as its width and the default max
 * width as its cap, is drawn at its size's cap in Karma's 756px window, and
 * with the phone rule's values laid in its way is as wide as the window.
 * /data's Delete all transactions opens the app's default size, and its
 * confirm button is filled in the error role (#571). Smart Search, opened
 * from the header in a 320px pane, names its box by a label (#590), and the
 * account deletion's two confirms, opened from /data in a 288 by 576 pane,
 * scroll their message as a named tab stop (#617).
 *
 * With them, the one action row every dialog shares (ADR 0250):
 * the transaction form from Transactions' Add, Export on Reports, feedback
 * on About, the recurring form from Recurring's Add and Delete all
 * transactions' confirm on /data, each opened from its page, hold the
 * shared padding, gap, line and button margins, a stroked Cancel, and under
 * the phone rule one start edge for every button; the three primaries that
 * carry a glyph hold it in Material's icon slot. And Smart Search, over
 * saved answers the case writes, draws the pinned one's pin from the filled
 * icon font and the others' from the outlined, and a press swaps them with
 * the emulator's record following (ADR 0248).
 *
 * Each case brings a client of its own online, seeds what its page needs
 * and deletes the client in afterEach, so no case's streams hold one of
 * Chrome's six connections to the emulator through a later case
 * (docs/testing.md, *Six connections to the emulator*). No module is torn
 * down after a case, since a Firestore timer firing into a torn-down
 * injector fails with NG0205; afterEach destroys the routed page by hand.
 */
import { TestBed } from '@angular/core/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { By } from '@angular/platform-browser';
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
import { DialogSize, provideAppDialogs } from './core/config/dialog.config';
import { AuthService } from './core/services/auth.service';
import { CurrencyService } from './core/services/currency.service';
import { HouseholdPlansService } from './core/services/household-plans.service';
import { HouseholdService } from './core/services/household.service';
import { TranslationService } from './core/services/translation.service';
import { addDays } from './core/utils/transaction-date.utils';
import {
  MockAuthService,
  PALETTES,
  type Translator,
  accessibleName,
  actionRowLook,
  afterTwoFrames,
  axeOptions,
  catalogTranslator,
  closeEveryDialog,
  createMockUser,
  expectGlyphInIconSlot,
  expectOneRule,
  expectPainted,
  expectSharedRow,
  expectStacked,
  getDocumentAsOwner,
  inPalette,
  keepTheThemeWhereFound,
  listDocumentIdsAsOwner,
  pinToggleFace,
  pressMenuEntry,
  provideNoMotion,
  rulesUnder,
  runRefusingSkips,
  stackedLook,
  summarizeViolations,
  tokenValue,
  underRule,
  withAppCascade
} from './core/services/testing';
import { DEFAULT_USER_PREFERENCES } from './models';
import { silenceFirebaseWarnings } from './core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from './core/services/testing/provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

/** Each named size's cap, px, as `styles.scss` declares it from 600px up. */
const SIZE_CAPS: Readonly<Record<DialogSize, number>> = {
  compact: 400,
  standard: 480,
  form: 500,
  roomy: 520,
  wide: 560,
  viewer: 720
};

describe('dialog sizes, through the doors of #567 (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 60000;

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
   * Brings the case's client online against the emulators, signed in
   * anonymously, and sets the TestBed up over it: the real routes, the
   * app's dialog options, and the mock user's id the emulator uid, so
   * `users/{uid}/…` reads pass the isOwner rules. Onboarding is complete, so
   * no welcome dialog opens over the page.
   */
  async function bringOnline(name: string): Promise<{ firestore: Firestore; uid: string }> {
    const app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `dialog-sizes-${name}-${Date.now()}`
    );
    caseApp = app;
    const auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    const storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    const uid = (await signInAnonymously(auth)).user.uid;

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
    return { firestore, uid };
  }

  async function open(url: string, ready: string): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const page = harness.routeNativeElement!;
    await waitFor(`${url}: ${ready}`, () => !!page.querySelector(ready) && !page.querySelector('app-loading-spinner'));
    return page;
  }

  function panes(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.cdk-overlay-pane.mat-mdc-dialog-panel'));
  }

  /**
   * Opens a door by `press` and holds the pane it opened: its width is the
   * variable of `size`, its max width the default's, and it is drawn at the
   * size's cap in Karma's window, which is wider than every cap and its 16px
   * gutters. Then, with the phone rule's values laid on the overlay
   * container that holds every pane (a pane reads both variables from its
   * ancestors, as it does from the root), the pane is as wide as the window.
   * The rule is laid on the container rather than on `<html>`, where an
   * inline style would stand in for the root's own and drop the text size the
   * page set there. Gives the open pane back, for a case that reads inside it.
   */
  async function expectDoor(door: string, size: DialogSize, press: () => void | Promise<void>): Promise<HTMLElement> {
    const before = new Set(panes());
    await press();
    await waitFor(`${door}: its dialog`, () => panes().some(pane => !before.has(pane) && !!pane.querySelector('mat-dialog-container')));
    TestBed.tick();
    const pane = panes().find(candidate => !before.has(candidate))!;

    expect(pane.style.width).withContext(`${door}: the pane's width`).toBe(`var(--dialog-width-${size})`);
    expect(pane.style.maxWidth).withContext(`${door}: the pane's max width`).toBe('var(--dialog-max-width)');
    expect(pane.getBoundingClientRect().width)
      .withContext(`${door}: the pane's drawn width, px, in a ${window.innerWidth}px window`)
      .toBeCloseTo(SIZE_CAPS[size], 0);

    const phone = rulesUnder('max-width: 599.98px', selector => selector === ':root');
    expectOneRule(phone);
    const container = pane.closest<HTMLElement>('.cdk-overlay-container');
    await underRule(phone[0], container ? [container] : [], `${door}: the phone rule for the dialog sizes`, () => {
      expect(pane.getBoundingClientRect().width)
        .withContext(`${door}: the pane's width under the phone rule, px, against the window's`)
        .toBeCloseTo(document.documentElement.clientWidth, 0);
      expect(pane.getBoundingClientRect().left).withContext(`${door}: the pane's left edge under the phone rule`).toBeCloseTo(0, 0);
    });
    return pane;
  }

  async function closeDialogs(): Promise<void> {
    await closeEveryDialog();
    await waitFor('every dialog closed', () => panes().length === 0);
  }

  /**
   * Renders the page in the English catalog's words and hands back that catalog's reader. This run
   * serves no catalog, so a page shows each key as it stands: one unbroken word, which names nothing
   * and never wraps. Called before the page is opened.
   */
  function inEnglish(): Translator {
    spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en'));
    return catalogTranslator('en', { strict: true });
  }

  /**
   * Gives every dialog of `size` a pane `width`px wide, as a window of that width gives it: the
   * size's variable and the max width's, laid on the overlay container every pane stands in and
   * reads both from. Karma's own window stays 756px wide. The container's words take the face a
   * width case pins (docs/testing.md, Karma serves no fonts). Hands back what puts the container
   * as it was.
   */
  function sizeDialogs(size: DialogSize, width: number): () => void {
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    const found = overlay.getAttribute('style');
    pinToggleFace(overlay);
    overlay.style.setProperty('--mat-sys-headline-small-font', overlay.style.fontFamily);
    overlay.style.setProperty(`--dialog-width-${size}`, `${width}px`);
    overlay.style.setProperty('--dialog-max-width', `${width}px`);
    return () => {
      if (found === null) overlay.removeAttribute('style');
      else overlay.setAttribute('style', found);
    };
  }

  /** The open pane whose dialog is titled `title`, or nothing. */
  function paneTitled(title: string): HTMLElement | undefined {
    return panes().find(pane => pane.querySelector('[mat-dialog-title]')?.textContent?.trim() === title);
  }

  const SCROLLABLE_REGION = { type: 'rule' as const, values: ['scrollable-region-focusable'] };

  /** The height the account deletion's confirms are read in: a 320 by 568 phone's, less the room round a dialog. */
  const PHONE_PANE_HEIGHT = 576;

  /**
   * Waits for the confirm titled `title`, caps its pane at PHONE_PANE_HEIGHT as a window that tall
   * caps it (Karma's is 413px tall, and the app opens the dialog, so the cap is laid on the pane the
   * way an open's `maxHeight` lays it), and fails the case unless the pane is `width`px wide and no
   * taller than the cap, first focus is on the first button, the message's container has more than
   * it shows and is a tab stop before the buttons, a region named by the title, and axe's
   * scrollable-region-focusable finds nothing in the dialog. Hands back the confirm's buttons.
   */
  async function expectScrollingConfirm(title: string, width: number): Promise<HTMLButtonElement[]> {
    await waitFor(`the confirm titled "${title}"`, () => !!paneTitled(title));
    TestBed.tick();
    const pane = paneTitled(title)!;
    const container = pane.querySelector<HTMLElement>('mat-dialog-container')!;
    const heading = pane.querySelector<HTMLElement>('[mat-dialog-title]')!;
    const content = pane.querySelector<HTMLElement>('mat-dialog-content')!;
    const buttons = Array.from(pane.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'));
    expect(buttons.length).withContext(`${title}: its two answers`).toBe(2);
    expect(document.activeElement).withContext(`${title}: first focus, on the first button`).toBe(buttons[0]);

    pane.style.maxHeight = `${PHONE_PANE_HEIGHT}px`;
    harness?.detectChanges();
    await afterTwoFrames();
    harness?.detectChanges();

    const box = pane.getBoundingClientRect();
    expect(box.width).withContext(`${title}: the pane's width, px`).toBeCloseTo(width, 0);
    expect(box.height).withContext(`${title}: the pane's height, no more than its cap`).toBeLessThanOrEqual(PHONE_PANE_HEIGHT + 0.5);
    expect(content.scrollHeight)
      .withContext(`${title}: the message's container has more than the ${content.clientHeight}px it shows`)
      .toBeGreaterThan(content.clientHeight + 1);
    expect([content.getAttribute('tabindex'), content.getAttribute('role'), content.getAttribute('aria-labelledby')])
      .withContext(`${title}: the message's container, a tab stop and a region named by the title`)
      .toEqual(['0', 'region', heading.id]);
    expect(content.tabIndex).withContext(`${title}: the message's container, a tab stop`).toBe(0);
    expect(accessibleName(content)).withContext(`${title}: the region's name, the title's words`).toBe(title);
    expect(!!(content.compareDocumentPosition(buttons[0]) & Node.DOCUMENT_POSITION_FOLLOWING))
      .withContext(`${title}: the region, before the buttons in the tab order`)
      .toBeTrue();
    expect(document.activeElement).withContext(`${title}: focus, still on the first button`).toBe(buttons[0]);

    const results = await runRefusingSkips(container, { ...axeOptions(), runOnly: SCROLLABLE_REGION });
    expect(summarizeViolations(results)).withContext(`${title}: axe's scrollable-region-focusable over the dialog`).toEqual([]);
    return buttons;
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
    "sizes the goal form roomy and Contribute compact, from a seeded goal on Budgets' Goals tab",
    async () => {
      const { firestore, uid } = await bringOnline('goals');
      await addDoc(collection(firestore, `users/${uid}/goals`), {
        userId: uid,
        kind: 'saving',
        name: 'Sized trip',
        targetAmount: 800,
        contributedAmount: 120,
        linkedAmount: 0,
        currency: 'USD',
        isActive: true,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });
      const page = await open('/budgets?tab=goals', 'app-goal-progress-card');

      await expectDoor('the goal form, from Add goal', 'roomy', () => {
        page.querySelector<HTMLElement>('app-goals .goals-header button')!.click();
      });
      await closeDialogs();
      await expectDoor("the goal's Contribute", 'compact', () => {
        page.querySelector<HTMLElement>('app-goal-progress-card mat-card-actions button[color="primary"]')!.click();
      });
      await closeDialogs();
    },
    CASE_TIMEOUT
  );

  it(
    "sizes the recurring form form, from Recurring's Add and from a seeded rule's Edit",
    async () => {
      const { firestore, uid } = await bringOnline('recurring');
      const inThreeDays = Timestamp.fromDate(addDays(new Date(), 3));
      await addDoc(collection(firestore, `users/${uid}/recurring`), {
        userId: uid,
        name: 'Sized gym',
        type: 'expense',
        amount: 30,
        currency: 'USD',
        categoryId: 'food',
        description: 'Gym membership',
        frequency: { type: 'monthly', interval: 1 },
        startDate: inThreeDays,
        nextOccurrence: inThreeDays,
        isActive: true,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });
      const page = await open('/budgets?tab=recurring', 'app-recurring-transactions .action-btn');

      await expectDoor('the recurring form, from Add', 'form', () => {
        page.querySelector<HTMLElement>('app-recurring-transactions .add-btn')!.click();
      });
      await closeDialogs();
      await expectDoor("the recurring form, from the rule's Edit", 'form', async () => {
        await pressMenuEntry(
          harness!.fixture,
          page.querySelector<HTMLElement>('app-recurring-transactions .action-btn')!,
          'button.mat-mdc-menu-item:first-of-type'
        );
      });
      await closeDialogs();
    },
    CASE_TIMEOUT
  );

  it(
    "sizes Export form on Reports, and the recurring form form from a group Insights detects",
    async () => {
      const { firestore, uid } = await bringOnline('reports');
      for (const daysAgo of [4, 34, 64]) {
        const date = Timestamp.fromDate(addDays(new Date(), -daysAgo));
        await addDoc(collection(firestore, `users/${uid}/transactions`), {
          userId: uid,
          type: 'expense',
          categoryId: 'entertainment',
          amount: 12.99,
          currency: 'USD',
          amountInBaseCurrency: 12.99,
          exchangeRate: 1,
          description: 'Streamly Plus',
          date,
          createdAt: date,
          updatedAt: date,
          isRecurring: false
        });
      }
      const today = Timestamp.now();
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: 'food_groceries',
        amount: 4.5,
        currency: 'USD',
        amountInBaseCurrency: 4.5,
        exchangeRate: 1,
        description: 'Sized row, in the period Export opens over',
        date: today,
        createdAt: today,
        updatedAt: today,
        isRecurring: false
      });
      const page = await open('/reports', 'app-page-header .export-btn');

      await expectDoor('Export', 'form', () => {
        page.querySelector<HTMLElement>('app-page-header .export-btn')!.click();
      });
      await closeDialogs();

      await harness!.navigateByUrl('/reports?tab=insights');
      await waitFor("Insights' detected group, with its Convert", () => !!page.querySelector('app-recurring-list .row-convert'));
      await expectDoor("the recurring form, from a detected group's Convert", 'form', () => {
        page.querySelector<HTMLElement>('app-recurring-list .row-convert')!.click();
      });
      await closeDialogs();
    },
    CASE_TIMEOUT
  );

  it(
    "sizes the household's budget, goal and contribution dialogs roomy, in a seeded household",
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
      await households.create('Sized home');
      try {
        const page = await open('/household', 'app-household-plans .plans-new-budget');
        const plans = harness!.fixture.debugElement.query(By.css('app-household')).injector.get(HouseholdPlansService);
        await plans.createGoal({ name: 'Sized goal', targetAmount: 500, currency: 'USD' });
        await waitFor("the household goal's Add contribution", () => !!page.querySelector('app-household-plans .plan-contribute'));

        await expectDoor("the household's New budget", 'roomy', () => {
          page.querySelector<HTMLElement>('app-household-plans .plans-new-budget')!.click();
        });
        await closeDialogs();
        await expectDoor("the household's New goal", 'roomy', () => {
          page.querySelector<HTMLElement>('app-household-plans .plans-new-goal')!.click();
        });
        await closeDialogs();
        await expectDoor("the household goal's Add contribution", 'roomy', () => {
          page.querySelector<HTMLElement>('app-household-plans .plan-contribute')!.click();
        });
        await closeDialogs();
      } finally {
        await households.deleteAll();
      }
    },
    CASE_TIMEOUT
  );

  it(
    "opens Delete all transactions' confirm at the default size, its confirm button filled in the error role",
    async () => {
      const { firestore, uid } = await bringOnline('data');
      const today = Timestamp.now();
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: 'entertainment',
        amount: 12.99,
        currency: 'USD',
        amountInBaseCurrency: 12.99,
        exchangeRate: 1,
        description: 'Sized row',
        date: today,
        createdAt: today,
        updatedAt: today,
        isRecurring: false
      });
      const page = await open('/data', 'app-data-management .danger-zone');

      const pane = await expectDoor('Delete all transactions', 'standard', () => {
        page.querySelector<HTMLElement>('app-data-management .danger-zone .danger-item button')!.click();
      });
      const confirm = Array.from(pane.querySelectorAll<HTMLElement>('mat-dialog-actions button')).at(-1) ?? null;
      expect(confirm?.textContent?.trim()).withContext("the confirm's last answer").toBe('settings.deleteAll');
      expect(confirm?.classList.contains('mat-mdc-unelevated-button')).withContext('the confirm button is filled').toBeTrue();
      for (const palette of PALETTES) {
        inPalette(palette.classes, () => {
          if (!confirm) return;
          expect(getComputedStyle(confirm).backgroundColor)
            .withContext(`${palette.name}: the confirm button's container`)
            .toBe(tokenValue('--mat-sys-error', 'background-color'));
          expectPainted(confirm, '--mat-sys-on-error', `${palette.name}: the confirm button's words`);
        });
      }
      await closeDialogs();
    },
    CASE_TIMEOUT
  );

  it(
    "names Smart Search's box by the label above it, with no placeholder, in a 320px pane opened from the header",
    async () => {
      await bringOnline('smart-search');
      const say = inEnglish();
      await open('/data', 'app-data-management .danger-zone');
      const restore = sizeDialogs('roomy', 320);
      try {
        const door = Array.from(document.querySelectorAll<HTMLElement>('app-header button')).find(
          button => button.getAttribute('aria-label') === say('aiSearch.title')
        );
        expect(door).withContext("the header's Smart Search").toBeDefined();
        door?.click();
        await waitFor('Smart Search, open', () => panes().some(pane => !!pane.querySelector('#ai-search-question')));
        TestBed.tick();
        const pane = panes().find(candidate => !!candidate.querySelector('#ai-search-question'))!;
        const box = pane.querySelector<HTMLInputElement>('#ai-search-question')!;
        const label = pane.querySelector<HTMLLabelElement>('label.search-label');
        const field = box.closest<HTMLElement>('mat-form-field');
        if (!label || !field) throw new Error("Smart Search has no label over its box, or no field round it");

        expect(pane.getBoundingClientRect().width).withContext("the pane's width, px").toBeCloseTo(320, 0);
        expect(label.textContent?.trim()).withContext("the label's words").toBe(say('aiSearch.questionLabel'));
        expect(label.htmlFor).withContext('the box the label is for').toBe(box.id);
        expect(box.placeholder).withContext("the box's placeholder").toBe('');
        expect(accessibleName(box)).withContext("the box's name").toBe(say('aiSearch.questionLabel'));

        const edge = pane.getBoundingClientRect();
        const words = label.getBoundingClientRect();
        expect(words.height).withContext("the label's height, px").toBeGreaterThan(0);
        expect(words.left).withContext("the label's left edge, inside the pane's").toBeGreaterThanOrEqual(edge.left);
        expect(words.right).withContext("the label's right edge, inside the pane's").toBeLessThanOrEqual(edge.right);
        expect(label.scrollWidth).withContext("the label's words, none cut").toBeLessThanOrEqual(label.clientWidth + 1);
        expect(words.bottom)
          .withContext("the label's foot, above the box's field")
          .toBeLessThanOrEqual(field.getBoundingClientRect().top + 1);
        await closeDialogs();
      } finally {
        restore();
      }
    },
    CASE_TIMEOUT
  );

  it(
    "scrolls the message of each of the account deletion's two confirms as a tab stop named by the title, first focus on the first button, in a 288 by 576 pane opened from /data, and leaves the account and its data in the emulator once both are cancelled",
    async () => {
      const { firestore, uid } = await bringOnline('account-deletion');
      const say = inEnglish();
      const today = Timestamp.now();
      await setDoc(doc(firestore, `users/${uid}`), {
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: today,
        lastLoginAt: today,
        preferences: { baseCurrency: 'USD', language: 'en' }
      });
      const row = await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: 'entertainment',
        amount: 12.99,
        currency: 'USD',
        amountInBaseCurrency: 12.99,
        exchangeRate: 1,
        description: 'Kept row',
        date: today,
        createdAt: today,
        updatedAt: today,
        isRecurring: false
      });
      const page = await open('/data', 'app-data-management .danger-zone');
      const restore = sizeDialogs('standard', 288);
      try {
        const door = Array.from(page.querySelectorAll<HTMLElement>('app-data-management .danger-zone .danger-item button')).find(
          button => button.textContent?.trim() === say('settings.deleteAccount')
        );
        expect(door).withContext("/data's Delete Account").toBeDefined();
        door?.click();

        const backup = await expectScrollingConfirm(say('settings.deleteAccountBackupTitle'), 288);
        expect(backup.map(button => button.textContent?.trim()))
          .withContext("the backup offer's answers, the one that exports nothing first")
          .toEqual([say('settings.deleteAccountBackupSkip'), say('settings.deleteAccountBackupExport')]);
        backup[0].click();

        const warning = await expectScrollingConfirm(say('settings.deleteAccountTitle'), 288);
        expect(warning.map(button => button.textContent?.trim()))
          .withContext("the warning's answers, Cancel first")
          .toEqual([say('common.cancel'), say('settings.deleteAccountConfirm')]);
        warning[0].click();

        await waitFor('both confirms closed', () => panes().length === 0);
        await afterTwoFrames();
        harness!.detectChanges();
        expect(panes().length).withContext('the dialogs open once the warning is cancelled').toBe(0);
        expect(page.querySelector('app-data-management .danger-zone mat-progress-bar'))
          .withContext('the bar a running deletion shows')
          .toBeNull();
      } finally {
        restore();
      }

      const account = TestBed.inject(Auth).currentUser;
      await account?.reload();
      expect(account?.uid).withContext("the account, read back from the emulator's sign-in").toBe(uid);
      expect(await getDocumentAsOwner(`users/${uid}`)).withContext("the account's profile, in the emulator").not.toBeNull();
      expect(await listDocumentIdsAsOwner(`users/${uid}/transactions`))
        .withContext("the account's transactions, in the emulator")
        .toEqual([row.id]);
    },
    CASE_TIMEOUT
  );

  /** Writes one expense of today, so a page that lists or exports the period has a row. */
  async function addTodaysRow(firestore: Firestore, uid: string, description: string): Promise<void> {
    const today = Timestamp.now();
    await addDoc(collection(firestore, `users/${uid}/transactions`), {
      userId: uid,
      type: 'expense',
      categoryId: 'entertainment',
      amount: 12.99,
      currency: 'USD',
      amountInBaseCurrency: 12.99,
      exchangeRate: 1,
      description,
      date: today,
      createdAt: today,
      updatedAt: today,
      isRecurring: false
    });
  }

  /**
   * Opens a dialog by `press` and fails the case unless its action row, read
   * from the overlay under the app's sheet order, holds the shared row, its
   * Cancel (the key this run renders) is one stroked button, and with the
   * phone rule laid on the row its buttons stand in a column on one start
   * edge, each the row's width. With `glyphed`, the selector of the primary
   * that carries a glyph, that glyph is held in Material's icon slot. The
   * dialog is closed after.
   */
  async function expectActionRow(door: string, press: () => void | Promise<void>, glyphed?: string): Promise<void> {
    const before = new Set(panes());
    await press();
    await waitFor(`${door}: its dialog`, () => panes().some(pane => !before.has(pane) && !!pane.querySelector('mat-dialog-actions button')));
    TestBed.tick();
    await afterTwoFrames();
    harness!.detectChanges();
    const pane = panes().find(candidate => !before.has(candidate))!;
    withAppCascade(() => {
      const look = actionRowLook(pane);
      expectSharedRow(look, door);
      expect(look.buttons.filter(button => button.text === 'common.cancel').map(button => button.kind))
        .withContext(`${door}: its Cancel, by kind`)
        .toEqual(['stroked']);
      expectStacked(stackedLook(pane), `${door}, under the phone rule`);
    });
    if (glyphed) {
      const primary = pane.querySelector<HTMLElement>(glyphed);
      expect(primary).withContext(`${door}: its primary, ${glyphed}`).toBeTruthy();
      if (primary) expectGlyphInIconSlot(pane, primary, `${door}: its primary's glyph`);
    }
    await closeDialogs();
  }

  it(
    "holds the transaction form's, Export's and feedback's action rows to the shared row, a stroked Cancel and one start edge under the phone rule, each opened from its page, the primary's glyph in its icon slot",
    async () => {
      const { firestore, uid } = await bringOnline('action-rows');
      await addTodaysRow(firestore, uid, 'Row for the action rows');
      const page = await open('/transactions', 'app-transactions .add-fab');

      await expectActionRow(
        "the transaction form, from Transactions' Add",
        async () => {
          page.querySelector<HTMLElement>('app-transactions .add-fab')!.click();
          await waitFor('the add menu', () => !!document.querySelector('.mat-mdc-menu-panel button.mat-mdc-menu-item'));
          document.querySelector<HTMLElement>('.mat-mdc-menu-panel button.mat-mdc-menu-item')!.click();
        },
        'app-transaction-form mat-dialog-actions button.submit-button'
      );

      await harness!.navigateByUrl('/reports');
      await waitFor("Reports' Export, its page loaded", () =>
        !!document.querySelector('app-reports app-page-header .export-btn') && !document.querySelector('app-reports app-loading-spinner'));
      await expectActionRow(
        'Export, on Reports',
        () => document.querySelector<HTMLElement>('app-reports app-page-header .export-btn')!.click(),
        'mat-dialog-actions button.mat-mdc-unelevated-button'
      );

      await harness!.navigateByUrl('/about');
      await waitFor("About's feedback button", () => !!document.querySelector('app-about .feedback-button') && !document.querySelector('app-about app-loading-spinner'));
      await expectActionRow(
        'feedback, on About',
        () => document.querySelector<HTMLElement>('app-about .feedback-button')!.click(),
        'mat-dialog-actions button.mat-mdc-unelevated-button'
      );
    },
    CASE_TIMEOUT
  );

  it(
    "holds the recurring form's and Delete all transactions' confirm's action rows to the shared row, a stroked Cancel and one start edge under the phone rule, each opened from its page",
    async () => {
      const { firestore, uid } = await bringOnline('action-rows-two');
      await addTodaysRow(firestore, uid, 'Row for the confirm');
      const page = await open('/budgets?tab=recurring', 'app-recurring-transactions .add-btn');

      await expectActionRow("the recurring form, from Recurring's Add", () => {
        page.querySelector<HTMLElement>('app-recurring-transactions .add-btn')!.click();
      });

      await harness!.navigateByUrl('/data');
      await waitFor("/data's Danger Zone", () => !!document.querySelector('app-data-management .danger-zone .danger-item button'));
      await expectActionRow('Delete all transactions, its confirm', () => {
        document.querySelector<HTMLElement>('app-data-management .danger-zone .danger-item button')!.click();
      });
    },
    CASE_TIMEOUT
  );

  it(
    "draws the pinned saved answer's pin from the filled icon font and the others' from the outlined in Smart Search, swaps them on a press, and the emulator's records follow",
    async () => {
      const { firestore, uid } = await bringOnline('pins');
      const at = (day: number) => Timestamp.fromMillis(Date.UTC(2026, 7, day, 12));
      const answers = [
        { id: 'pin-held', query: 'how much on food in august', pinned: true, day: 3 },
        { id: 'pin-loose-one', query: 'how much on rent in august', pinned: false, day: 4 },
        { id: 'pin-loose-two', query: 'how much on fuel in august', pinned: false, day: 5 }
      ];
      for (const answer of answers) {
        await setDoc(doc(firestore, `users/${uid}/searchAnswers/${answer.id}`), {
          userId: uid,
          schemaVersion: 2,
          kind: 'aggregate',
          query: answer.query,
          operation: 'sum',
          limit: 3,
          scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
          baseCurrency: 'USD',
          value: 100,
          currency: 'USD',
          transactionCount: 1,
          pinned: answer.pinned,
          computedAt: at(answer.day),
          lastUsedAt: at(answer.day)
        });
      }
      await open('/data', 'app-data-management .danger-zone');
      const door = Array.from(document.querySelectorAll<HTMLElement>('app-header button')).find(
        button => button.getAttribute('aria-label') === 'aiSearch.title'
      );
      expect(door).withContext("the header's Smart Search").toBeDefined();
      door?.click();

      const FILLED = 'Material Icons';
      const OUTLINED = 'Material Icons Outlined';
      const pinOf = (query: string): HTMLButtonElement | null =>
        Array.from(document.querySelectorAll<HTMLElement>('app-ai-search-dialog .history-row'))
          .find(row => row.querySelector('.history-query')?.textContent?.trim() === query)
          ?.querySelector<HTMLButtonElement>('.history-pin') ?? null;
      const state = (query: string) => {
        const pin = pinOf(query)!;
        const glyph = pin.querySelector<HTMLElement>('mat-icon')!;
        return {
          face: getComputedStyle(glyph).fontFamily.split(',')[0].replace(/["']/g, '').trim(),
          pressed: pin.getAttribute('aria-pressed')
        };
      };
      const faces = () => answers.map(answer => state(answer.query));
      await waitFor("Smart Search's saved answers, all three", () => answers.every(answer => !!pinOf(answer.query)));

      expect(faces()).withContext('the three pins, as written: the first pinned').toEqual([
        { face: FILLED, pressed: 'true' },
        { face: OUTLINED, pressed: 'false' },
        { face: OUTLINED, pressed: 'false' }
      ]);

      const storedPin = async (id: string, want: boolean): Promise<boolean | undefined> => {
        const deadline = Date.now() + 10000;
        let held: boolean | undefined;
        do {
          const stored = await getDocumentAsOwner(`users/${uid}/searchAnswers/${id}`);
          held = (stored?.['pinned'] as { booleanValue?: boolean } | undefined)?.booleanValue;
          if (held === want) return held;
          await new Promise(resolve => setTimeout(resolve, 200));
        } while (Date.now() < deadline);
        return held;
      };

      pinOf(answers[1].query)!.click();
      await waitFor('the second pin, pinned', () => state(answers[1].query).pressed === 'true');
      expect(faces()).withContext('after pinning the second').toEqual([
        { face: FILLED, pressed: 'true' },
        { face: FILLED, pressed: 'true' },
        { face: OUTLINED, pressed: 'false' }
      ]);
      expect(await storedPin(answers[1].id, true)).withContext("the second's record in the emulator, pinned").toBeTrue();

      pinOf(answers[0].query)!.click();
      await waitFor('the first pin, let go', () => state(answers[0].query).pressed === 'false');
      expect(faces()).withContext('after letting the first go').toEqual([
        { face: OUTLINED, pressed: 'false' },
        { face: FILLED, pressed: 'true' },
        { face: OUTLINED, pressed: 'false' }
      ]);
      expect(await storedPin(answers[0].id, false)).withContext("the first's record in the emulator, let go").toBeFalse();
      expect(await storedPin(answers[2].id, false)).withContext("the third's record in the emulator, untouched").toBeFalse();
      await closeDialogs();
    },
    CASE_TIMEOUT
  );
});
