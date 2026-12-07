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
 * confirm button is filled in the error role (#571).
 *
 * Each case brings a client of its own online, seeds what its page needs
 * and deletes the client in afterEach, so no case's streams hold one of
 * Chrome's six connections to the emulator through a later case
 * (docs/testing.md, *Six connections to the emulator*). No module is torn
 * down after a case, since a Firestore timer firing into a torn-down
 * injector fails with NG0205; afterEach destroys the routed page by hand.
 */
import { TestBed } from '@angular/core/testing';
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
import { addDays } from './core/utils/transaction-date.utils';
import {
  MockAuthService,
  PALETTES,
  closeEveryDialog,
  createMockUser,
  expectOneRule,
  expectPainted,
  inPalette,
  keepTheThemeWhereFound,
  pressMenuEntry,
  provideNoMotion,
  rulesUnder,
  tokenValue,
  underRule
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
});
