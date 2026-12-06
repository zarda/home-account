/**
 * A read that fails, on the real SDK (#564). A Firestore client that has
 * shut down, as it does once the site's storage is cleared under the open
 * page, refuses every listener opened after it: the pages that would wait on
 * one say the read failed, with a Retry, where an account with nothing in it
 * would show its empty state or a row of zeros. Each page is opened through
 * the real route configuration over a client of the case's own, which the
 * case terminates before the page is built; `FirestoreService.clientGone`
 * turns true by either sign the SDK gives, a listener that was open ending
 * `aborted` or one refused as it opens with `failed-precondition`.
 *
 * A listener the rules refuse is not a failed read: the page stays as it
 * stood, here on its empty state.
 *
 * A terminated client takes no further call and cannot be brought back, so
 * a Retry that lands is not played here; failed-reads.spec.ts holds it over
 * a listener a case fails and then answers. For the same reason afterEach
 * only deletes the case's client.
 *
 * Runs only under the emulators: `npm run smoke`.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  terminate,
  collection,
  addDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { Subscription } from 'rxjs';
import { routes } from './app.routes';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { AuthService } from './core/services/auth.service';
import { FirestoreService } from './core/services/firestore.service';
import { budgetPeriodWindow, dayKey } from './core/utils/transaction-date.utils';
import {
  MockAuthService,
  createMockUser,
  keepTheThemeWhereFound,
  provideNoMotion,
  setDocumentAsOwner,
  stringField
} from './core/services/testing';
import { DEFAULT_USER_PREFERENCES } from './models';
import { silenceFirebaseWarnings } from './core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from './core/services/testing/provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

describe('a read that fails, on the pages that own up to it (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 60000;
  const BUDGET = 'Failed read groceries';
  const GOAL = 'Failed read trip';

  /** The case's own client, deleted after it whether it passed or not. */
  let caseApp: FirebaseApp | undefined;
  /** The case's routed page, destroyed after it whether it passed or not. */
  let harness: RouterTestingHarness | undefined;
  /** A read the case opened through the service itself, closed after it. */
  let ownRead: Subscription | undefined;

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
   * anonymously, and sets the TestBed up over it: the real routes and the
   * app's dialog options. The page's account is `account`, or the emulator
   * uid when none is named, so `users/{uid}/…` reads pass the isOwner rules;
   * an account of another name is one whose documents the rules refuse the
   * signed-in user. Onboarding is complete, so no welcome dialog opens.
   */
  async function bringOnline(name: string, account?: string): Promise<{ firestore: Firestore; uid: string }> {
    const app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `failed-reads-${name}-${Date.now()}`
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
    mockAuth.setMockUser(createMockUser(account ?? uid, {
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

  /**
   * What the three pages read, written under the account with the raw SDK: a
   * budget stamped with this period, so no recalculation is queued, a goal,
   * and an expense and an income dated now.
   */
  async function seed(firestore: Firestore, uid: string): Promise<void> {
    const now = new Date();
    const stamp = Timestamp.now();
    const budgetStart = new Date(now.getFullYear(), now.getMonth(), 1);
    await addDoc(collection(firestore, `users/${uid}/budgets`), {
      userId: uid,
      categoryId: 'food',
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
    await addDoc(collection(firestore, `users/${uid}/goals`), {
      userId: uid,
      kind: 'saving',
      name: GOAL,
      targetAmount: 800,
      contributedAmount: 120,
      linkedAmount: 0,
      currency: 'USD',
      isActive: true,
      createdAt: stamp,
      updatedAt: stamp
    });
    for (const [type, categoryId, amount] of [['expense', 'food', 60], ['income', 'salary', 200]] as const) {
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type,
        categoryId,
        date: stamp,
        createdAt: stamp,
        updatedAt: stamp,
        isRecurring: false,
        amount,
        currency: 'USD',
        amountInBaseCurrency: amount,
        exchangeRate: 1,
        description: `Failed read ${type}`
      });
    }
  }

  /** What a read the case opened through FirestoreService has brought so far. */
  interface Heard {
    /** The `name` of every document of the last answer. */
    names: string[];
    answers: number;
    /** The `code` of the error that ended the read, once one has. */
    stoppedWith?: string;
  }

  /**
   * Opens a listener on the account's `name` collection through the page's
   * own FirestoreService, as a page's read does, and waits for its first
   * answer: the load before the shutdown, on the client the page will be
   * built on. The read stays open until the case or afterEach closes it.
   */
  async function firstLoad(uid: string, name: string): Promise<Heard> {
    const heard: Heard = { names: [], answers: 0 };
    ownRead = TestBed.inject(FirestoreService)
      .subscribeToCollection<{ name?: string; description?: string }>(`users/${uid}/${name}`)
      .subscribe({
        next: rows => {
          heard.answers++;
          heard.names = rows.map(row => row.name ?? row.description ?? '');
        },
        error: (error: { code?: string }) => {
          heard.stoppedWith = error.code ?? String(error);
        }
      });
    await waitFor(`the first answer of the ${name} read`, () => heard.answers > 0 || heard.stoppedWith !== undefined);
    return heard;
  }

  /** Opens `url` on the case's client and waits until its page has drawn `ready` with no spinner left. */
  async function open(url: string, ready: string): Promise<HTMLElement> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const page = harness.routeNativeElement!;
    await waitFor(`${url}: ${ready}`, () => !!page.querySelector(ready) && !page.querySelector('app-loading-spinner'));
    return page;
  }

  /**
   * The failed state under `host`: one block, its sentence `sentence` in an
   * alert, and a Retry described by that sentence. `block` narrows which
   * blocks are counted, for a page that draws one for each read of its own.
   */
  function expectFailedState(page: HTMLElement, host: string, sentence: string, block = 'app-load-failed'): void {
    const blocks = Array.from(page.querySelectorAll<HTMLElement>(`${host} ${block}`)).filter(
      block => block.getBoundingClientRect().height > 0
    );
    expect(blocks.length).withContext(`${host}: the failed blocks drawn`).toBe(1);
    const alert = blocks[0]?.querySelector('[role="alert"]');
    expect(alert?.textContent?.trim()).withContext(`${host}: the sentence, in an alert, the key here as no catalog is served`).toBe(sentence);
    const retry = blocks[0]?.querySelector<HTMLButtonElement>('button.load-failed-retry');
    expect(retry?.textContent).withContext(`${host}: the Retry`).toContain('common.retry');
    expect(retry?.getAttribute('aria-describedby')).withContext(`${host}: what describes the Retry`).toBe(alert?.id ?? 'no alert');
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
    const read = ownRead;
    caseApp = undefined;
    harness = undefined;
    ownRead = undefined;
    try {
      read?.unsubscribe();
      if (page) {
        page.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    } finally {
      if (app) await deleteApp(app).catch(() => undefined);
      await new Promise(resolve => setTimeout(resolve));
    }
  }, 20000);

  it(
    'says the budgets could not be loaded, with a Retry and no empty state, on a client that shut down after its first load',
    async () => {
      const { firestore, uid } = await bringOnline('budgets');
      await seed(firestore, uid);
      const reads = TestBed.inject(FirestoreService);
      const loaded = await firstLoad(uid, 'budgets');
      expect(loaded.names).withContext('the budgets the first load brought').toEqual([BUDGET]);
      ownRead?.unsubscribe();

      await terminate(firestore);
      expect(reads.clientGone())
        .withContext('clientGone with no listener open at the shutdown, so no sign of it yet')
        .toBeFalse();

      const page = await open('/budgets', 'app-budgets app-load-failed');

      expectFailedState(page, 'app-budgets .tab-content', 'budget.loadFailed');
      expect(page.querySelector('app-budgets .mat-mdc-tab-body-active app-empty-state'))
        .withContext('the empty state of an account with no budget')
        .toBeNull();
      expect(page.querySelector('app-budget-overview')).withContext('a budget card').toBeNull();
      expect(page.textContent).withContext('the seeded budget, which never loaded on this page').not.toContain(BUDGET);
      expect(reads.clientGone())
        .withContext('clientGone once a listener was refused as it opened')
        .toBeTrue();
    },
    CASE_TIMEOUT
  );

  it(
    'says the goals could not be loaded, with a Retry and no empty state, on a client whose shutdown ended an open listener',
    async () => {
      const { firestore, uid } = await bringOnline('goals');
      await seed(firestore, uid);
      const reads = TestBed.inject(FirestoreService);
      const loaded = await firstLoad(uid, 'goals');
      expect(loaded.names).withContext('the goals the first load brought').toEqual([GOAL]);
      expect(reads.clientGone()).withContext('clientGone while the client runs').toBeFalse();

      await terminate(firestore);
      await waitFor('the open listener ended by the shutdown', () => loaded.stoppedWith !== undefined);
      expect(loaded.stoppedWith).withContext('the code the open listener ended with').toBe('aborted');
      expect(reads.clientGone()).withContext('clientGone once an open listener ended aborted').toBeTrue();

      const page = await open('/budgets?tab=goals', 'app-goals app-load-failed');

      expectFailedState(page, 'app-goals', 'goal.loadFailed');
      expect(page.querySelector('app-goals app-empty-state'))
        .withContext('the empty state of an account with no goal')
        .toBeNull();
      expect(page.querySelector('app-goal-progress-card')).withContext('a goal card').toBeNull();
      expect(reads.clientGone()).withContext('clientGone, which never turns false again').toBeTrue();
    },
    CASE_TIMEOUT
  );

  it(
    'says the dashboard could not load where its totals sit, with no summary of zeros, chart or insights, on a client that shut down',
    async () => {
      const { firestore, uid } = await bringOnline('dashboard');
      await seed(firestore, uid);
      const reads = TestBed.inject(FirestoreService);
      const loaded = await firstLoad(uid, 'transactions');
      expect([...loaded.names].sort())
        .withContext('the rows the first load brought')
        .toEqual(['Failed read expense', 'Failed read income']);

      await terminate(firestore);
      await waitFor('the open listener ended by the shutdown', () => loaded.stoppedWith !== undefined);
      expect(loaded.stoppedWith).withContext('the code the open listener ended with').toBe('aborted');

      const page = await open('/dashboard', 'app-dashboard app-load-failed');

      expectFailedState(page, 'app-dashboard', 'dashboard.loadFailed', 'app-load-failed.period-load-failed');
      expectFailedState(page, 'app-dashboard app-recent-transactions', 'dashboard.recentLoadFailed');
      expect(page.querySelector('app-recent-transactions app-empty-state'))
        .withContext('the Recent Transactions card, which would read "No transactions yet" for rows that never loaded')
        .toBeNull();
      const failed = page.querySelector('app-dashboard app-load-failed.period-load-failed');
      expect(failed?.previousElementSibling?.tagName.toLowerCase())
        .withContext('what stands before the failed block: the weekly recap, which the totals follow')
        .toBe('app-weekly-recap');
      expect(page.querySelector('app-financial-summary')).withContext('the summary').toBeNull();
      expect(Array.from(page.querySelectorAll('app-dashboard .stat-value'), value => value.textContent?.trim()))
        .withContext('summary figures, which would read $0.00 for a period that never loaded')
        .toEqual([]);
      expect(page.querySelector('app-spending-chart')).withContext('the spending chart').toBeNull();
      expect(page.querySelector('app-ai-summary')).withContext('the insights card').toBeNull();
      expect(reads.clientGone()).withContext('clientGone').toBeTrue();
    },
    CASE_TIMEOUT
  );

  it(
    'leaves the budgets page on its empty state, with no failed state, when the rules refuse its read',
    async () => {
      const stranger = `failed-reads-stranger-${Date.now()}`;
      const { uid } = await bringOnline('refused', stranger);
      expect(uid).withContext('the signed-in user, who is not the account the page reads').not.toBe(stranger);
      await setDocumentAsOwner(`users/${stranger}/budgets/refused`, { name: stringField(BUDGET) });
      const reads = TestBed.inject(FirestoreService);
      const refused = await firstLoad(stranger, 'budgets');
      expect(refused.stoppedWith).withContext("the code the rules end a read of another account's budgets with").toBe('permission-denied');
      expect(refused.answers).withContext('answers before the refusal').toBe(0);

      const page = await open('/budgets', 'app-budgets .mat-mdc-tab-body-active app-empty-state');

      expect(page.querySelector('app-budgets app-load-failed')).withContext('a failed state over a refusal').toBeNull();
      expect(page.querySelector('app-budgets .mat-mdc-tab-body-active app-empty-state h2')?.textContent?.trim())
        .withContext('the empty state the page stands on')
        .toBe('budget.noBudgets');
      expect(page.textContent).withContext("the other account's budget").not.toContain(BUDGET);
      expect(reads.clientGone()).withContext('clientGone, which a refusal says nothing of').toBeFalse();
    },
    CASE_TIMEOUT
  );
});
