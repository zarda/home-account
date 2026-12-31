/**
 * The dashboard when its Firestore shuts down under an open page, as it does
 * once the site's IndexedDB is deleted: `terminate` errors every open
 * listener `aborted` ('Firestore shutting down'). The real route, cards and
 * services on the emulators, on dashboard-layout.smoke.spec.ts's harness,
 * with a client of the case's own that afterEach deletes: a terminated
 * client takes no further call, and the emulators hold six connections per
 * origin. For the first reason afterEach deletes, over REST as the emulator's
 * owner, what the case seeded and the closed months the page wrote. Goals feed
 * no card, so none is read for them here.
 *
 * The shutdown leaves every card its rows and focus where it was, and the
 * shell's line says over them, once, that they may be out of date, with
 * *Reload page*: no snackbar, no failed state and nothing through the
 * announcer, since the line is a status region of its own. The page reload is
 * a double, a real one aborting the Karma run.
 *
 * The second case ends the account's session through the SDK under the same
 * page, and the rules refuse every open listener (`permission-denied`): the
 * cards keep their rows, and no notice, stale line or failed state is drawn.
 *
 * Runs only under the emulators (`npm run smoke`, or this file alone through
 * `firebase emulators:exec --only auth,storage,firestore`).
 */
import { ErrorHandler, NgZone } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { provideAppCharts } from '../../core/config/chart.config';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signOut, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  terminate,
  collection,
  addDoc,
  onSnapshot,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/services/auth.service';
import { PAGE_RELOAD } from '../../core/services/page-reload';
import { InsightSnapshotService } from '../../core/services/insight-snapshot.service';
import { budgetPeriodWindow, dayKey } from '../../core/utils/transaction-date.utils';
import { MockAuthService, createMockUser, provideNoMotion } from '../../core/services/testing';
import { DEFAULT_USER_PREFERENCES } from '../../models';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { keepTheTitleWhereFound } from '../../core/services/testing/page-title';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';
import { unexpectedConsoleErrors } from '../../core/services/testing/firestore-transport-noise';
import { deleteDocumentAsOwner, listDocumentIdsAsOwner } from '../../core/services/testing/emulator-admin';
silenceFirebaseWarnings();
stripProviderKeys();

describe('the dashboard when its Firestore shuts down (emulator smoke test)', () => {
  keepTheTitleWhereFound();

  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const STORAGE_HOST = '127.0.0.1';
  const STORAGE_PORT = 9199;
  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 30000;
  const CATEGORY = 'Shutdown Groceries';
  const BUDGET = 'Shutdown Groceries Budget';
  /** The description `seededClient` gives this month's expense. */
  const EXPENSE = 'Shutdown expense';

  /** The account's collections the case seeds, and the one the page writes its closed months to. */
  const WRITTEN = ['categories', 'transactions', 'budgets', 'insightSnapshots'];

  /** The shell's stale line, while it is shown. */
  const STALE_LINE = 'app-stale-line.stale-line-shown';
  /** A notice or a card's failed state, which neither ending may draw. */
  const NOTICES = '.mat-mdc-snack-bar-container, app-load-failed';

  /** What each card shows that the shutdown could take away. */
  interface Shown {
    budgets: string | null;
    legend: string[];
    deltas: string[];
    recent: string | null;
    upcoming: string | null;
    insights: string | null;
  }

  let app: FirebaseApp | undefined;
  let seededUid: string | undefined;
  let harness: RouterTestingHarness | undefined;

  /** The page the harness renders into. */
  const page = (): Document => harness!.routeNativeElement!.ownerDocument;

  const squeezed = (node: Element | null): string | null =>
    node === null ? null : (node.textContent ?? '').replace(/\s+/g, ' ').trim();

  /**
   * Every card on the page: the budget card, the chart's legend, the
   * summary's deltas, and the whole of the Recent Transactions, Upcoming and
   * insights cards.
   */
  function shown(): Shown {
    return {
      budgets: squeezed(page().querySelector('app-budget-progress')),
      legend: Array.from(page().querySelectorAll('app-spending-chart .legend-name')).map(el => squeezed(el) ?? ''),
      deltas: Array.from(page().querySelectorAll('app-financial-summary .stat-delta')).map(el => squeezed(el) ?? ''),
      recent: squeezed(page().querySelector('app-recent-transactions')),
      upcoming: squeezed(page().querySelector('app-upcoming-bills')),
      insights: squeezed(page().querySelector('app-ai-summary'))
    };
  }

  /**
   * Polls until the rendered page satisfies `predicate`, running change
   * detection between polls, since listener callbacks arrive outside the
   * harness's knowledge (app.smoke.spec.ts's idiom).
   */
  async function waitForDom(label: string, predicate: () => boolean, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      harness!.detectChanges();
      if (predicate()) return;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${label}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /** Lets the timers the SDK delivers a listener's error on run, and the page take in what they changed. */
  async function settle(ms = 1000): Promise<void> {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      await new Promise(resolve => setTimeout(resolve, 100));
      harness!.detectChanges();
    }
  }

  /**
   * A client of the case's own, signed in anonymously, with what the cards
   * read written under its account: a category, an expense and an income
   * this month and on the first of last month (inside the comparison window
   * whatever today's date), and a budget stamped with this period, so
   * BudgetService queues no recalculation that the shutdown would cut short.
   */
  async function seededClient(): Promise<{ auth: Auth; firestore: Firestore; storage: Storage; uid: string }> {
    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `dashboard-shutdown-smoke-${Date.now()}`
    );
    const auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
    const storage = getStorage(app);
    connectStorageEmulator(storage, STORAGE_HOST, STORAGE_PORT);
    const uid = (await signInAnonymously(auth)).user.uid;
    seededUid = uid;

    const now = new Date();
    const stamp = Timestamp.now();
    const category = await addDoc(collection(firestore, `users/${uid}/categories`), {
      userId: uid,
      name: CATEGORY,
      icon: 'shopping_cart',
      color: '#FF9800',
      type: 'expense',
      order: 0,
      isActive: true,
      isDefault: false
    });

    const row = (type: 'income' | 'expense', categoryId: string, amount: number, date: Date) =>
      addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type,
        categoryId,
        date: Timestamp.fromDate(date),
        createdAt: stamp,
        updatedAt: stamp,
        isRecurring: false,
        amount,
        currency: 'USD',
        amountInBaseCurrency: amount,
        exchangeRate: 1,
        description: `Shutdown ${type}`
      });
    const firstOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1, 12);
    await row('expense', category.id, 60, now);
    await row('income', 'salary', 200, now);
    await row('expense', category.id, 40, firstOfLastMonth);
    await row('income', 'salary', 100, firstOfLastMonth);

    const budgetStart = new Date(now.getFullYear(), now.getMonth(), 1);
    await addDoc(collection(firestore, `users/${uid}/budgets`), {
      userId: uid,
      categoryId: category.id,
      name: BUDGET,
      amount: 300,
      currency: 'USD',
      period: 'monthly',
      startDate: Timestamp.fromDate(budgetStart),
      spent: 60,
      spentPeriod: dayKey(budgetPeriodWindow('monthly', budgetStart, now).start),
      isActive: true,
      alertThreshold: 80,
      createdAt: stamp,
      updatedAt: stamp
    });

    return { auth, firestore, storage, uid };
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
    harness?.fixture.destroy();
    harness = undefined;
    if (app) await deleteApp(app).catch(() => undefined);
    app = undefined;
    if (seededUid) {
      for (const name of WRITTEN) {
        const path = `users/${seededUid}/${name}`;
        for (const id of await listDocumentIdsAsOwner(path)) await deleteDocumentAsOwner(`${path}/${id}`);
      }
    }
    seededUid = undefined;
  });

  /**
   * The two ways the page's listeners are ended under it. A shutdown errors
   * each `aborted`. A session ended through the SDK, while the page's own
   * signals still hold the account, as they do until another tab's sign-out
   * reloads the page and for as long as the iOS app stays on it, has the
   * rules refuse each (`permission-denied`).
   */
  const ENDINGS: readonly {
    title: string;
    code: string;
    /** Whether the shell's line speaks for the rows the page still shows. */
    lineSpeaks: boolean;
    end: (client: { auth: Auth; firestore: Firestore }) => Promise<void>;
  }[] = [
    {
      title: 'keeps every card when its Firestore shuts down, says over them once to reload, and nothing to the global handler (#675)',
      code: 'aborted',
      lineSpeaks: true,
      end: ({ firestore }) => terminate(firestore)
    },
    {
      title: 'keeps every card, its rows among them, and raises no notice when the account is signed out under it (#621)',
      code: 'permission-denied',
      lineSpeaks: false,
      end: ({ auth }) => signOut(auth)
    }
  ];

  for (const { title, code, lineSpeaks, end } of ENDINGS) it(
    title,
    async () => {
      const { auth, firestore, storage, uid } = await seededClient();
      const errorHandler = jasmine.createSpyObj<ErrorHandler>('ErrorHandler', ['handleError']);
      const mockAuth = new MockAuthService();
      const reload = jasmine.createSpy('reload');
      TestBed.configureTestingModule({
        providers: [
          provideRouter(routes),
          provideNoMotion(),
          provideHttpClient(),
          provideAppDatepicker(),
          provideAppCharts(),
          { provide: Firestore, useValue: firestore },
          { provide: Auth, useValue: auth },
          { provide: Storage, useValue: storage },
          { provide: AuthService, useValue: mockAuth },
          { provide: ErrorHandler, useValue: errorHandler },
          { provide: PAGE_RELOAD, useValue: reload }
        ]
      });
      const zoneErrors: unknown[] = [];
      const zoneWatch = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));
      mockAuth.setMockUser(createMockUser(uid, {
        preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
      }));

      try {
        harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/dashboard');
        await waitForDom('every card, with the budget, the legend, the three deltas and the recent rows', () => {
          const now = shown();
          return (now.budgets ?? '').includes(BUDGET) && now.legend.includes(CATEGORY) && now.deltas.length === 3
            && (now.recent ?? '').includes(EXPENSE) && now.upcoming !== null && now.insights !== null;
        });
        const snapshots = TestBed.inject(InsightSnapshotService);
        await waitForDom('the closed months written', () => !snapshots.isGenerating());
        await settle();
        const before = shown();

        const row = page().querySelector<HTMLElement>('app-recent-transactions .row-activate');
        row?.focus();
        const focused = page().activeElement;
        expect(focused).withContext('a row of the Recent Transactions card holds focus').toBe(row);

        let stoppedWith: { code?: string } | undefined;
        const probe = onSnapshot(collection(firestore, `users/${uid}/budgets`), () => undefined, error => {
          stoppedWith = error;
        });
        const consoleError = spyOn(console, 'error').and.callThrough();
        const consoleWarn = spyOn(console, 'warn').and.callThrough();
        const announce = spyOn(TestBed.inject(LiveAnnouncer), 'announce').and.callThrough();
        let noticeDrawn = false;
        let lineDrawn = false;
        const notices = new MutationObserver(() => {
          noticeDrawn ||= !!page().querySelector(NOTICES);
          lineDrawn ||= !!page().querySelector(STALE_LINE);
        });
        notices.observe(page().body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        try {
          await end({ auth, firestore });
          await waitForDom(`the listeners ended ${code}`, () => stoppedWith?.code === code);
          await settle();
        } finally {
          notices.takeRecords();
          notices.disconnect();
        }
        probe();

        expect(noticeDrawn).withContext('a notice or a failed state, drawn at any moment').toBeFalse();
        expect(page().querySelector(NOTICES))
          .withContext('a notice or a failed state, once things settle')
          .toBeNull();
        expect(lineDrawn).withContext("the shell's stale line, drawn at any moment").toBe(lineSpeaks);
        expect(page().querySelectorAll(STALE_LINE).length)
          .withContext("the shell's stale line, once things settle")
          .toBe(lineSpeaks ? 1 : 0);
        expect(page().querySelectorAll('app-recent-transactions .row-activate').length)
          .withContext('the rows of the Recent Transactions card')
          .toBeGreaterThan(0);

        expect(announce.calls.allArgs().map(args => String(args[0])))
          .withContext('what was announced').toEqual([]);
        expect(page().activeElement).withContext('focus').toBe(focused);
        expect(errorHandler.handleError.calls.allArgs().map(args => args.map(String)))
          .withContext('the global handler').toEqual([]);
        expect(zoneErrors.map(String)).withContext('NgZone.onError').toEqual([]);
        const errors = unexpectedConsoleErrors(consoleError.calls.allArgs());
        expect(errors).withContext(`console.error: ${JSON.stringify(errors)}`).toEqual([]);
        const stopped = consoleWarn.calls.allArgs()
          .filter(args => String(args[0]).includes('read stopped; the page keeps what it last showed'))
          .map(args => args.map(String));
        expect(stopped).withContext(`a read that says it stopped: ${JSON.stringify(stopped)}`).toEqual([]);

        const after = shown();
        expect(after.budgets).withContext('the Budget Progress card').toBe(before.budgets);
        expect(after.legend).withContext("the chart's legend").toEqual(before.legend);
        expect(after.deltas).withContext("the summary's vs previous period deltas").toEqual(before.deltas);
        expect(after.recent).withContext('the Recent Transactions card').toBe(before.recent);
        expect(after.upcoming).withContext('the Upcoming card').toBe(before.upcoming);
        expect(after.insights).withContext('the insights card').toBe(before.insights);

        if (lineSpeaks) {
          const line = page().querySelector(STALE_LINE);
          expect(squeezed(line?.querySelector('[role="status"] > span') ?? null))
            .withContext('the line').toBe('shell.stale');
          const button = line?.querySelector<HTMLButtonElement>('button.stale-line-action');
          expect(squeezed(button?.querySelector('.mdc-button__label') ?? null))
            .withContext("the line's button").toBe('common.reloadPage');
          button?.click();
        }
        expect(reload).withContext('the page reload').toHaveBeenCalledTimes(lineSpeaks ? 1 : 0);
      } finally {
        zoneWatch.unsubscribe();
      }
    },
    CASE_TIMEOUT
  );
});
