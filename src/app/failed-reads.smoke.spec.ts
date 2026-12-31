/**
 * A read that fails, on the real SDK (#564). A Firestore client that has
 * shut down, as it does once the site's storage is cleared under the open
 * page, refuses every listener opened after it: the pages that would wait on
 * one say the read failed, where an account with nothing in it would show
 * its empty state or a row of zeros. Each page is opened through the real
 * route configuration over a client of the case's own, which the case
 * terminates before the page is built; `FirestoreService.clientGone` turns
 * true by either sign the SDK gives, a listener that was open ending
 * `aborted` or one refused as it opens with `failed-precondition`.
 *
 * A terminated client takes no further call and cannot be brought back, so
 * no Retry stands on one (#638): each failed state offers Reload page, and
 * the press reaches the PAGE_RELOAD double every case here provides, since a
 * real reload aborts the Karma run. For the same reason afterEach only
 * deletes the case's client.
 *
 * A listener the rules refuse is not a failed read: the page stays as it
 * stood, here on its empty state.
 *
 * On a client that runs, a failure is one the case makes (`tapReads`): the
 * emulator has no way to end one listener of a healthy client with
 * `unavailable`, so the case stands between the service and the SDK for the
 * reads it names and fails those alone, and every other read, and every
 * later open of the named ones, is the SDK's own. That is how a budgets
 * listener that answered from the emulator stops and is refreshed (#642),
 * and how Forecast (#639) and the comparison with last year (#640) fail
 * their first read and land a Retry.
 *
 * A failure that takes the focused control away hands focus on: from the
 * household's member view to its notice, and from a Retry the shutdown takes
 * away to the Reload page in its place. Those cases read
 * `document.activeElement`.
 *
 * A Retry leaves the page as its read is reopened, and focus stands on the
 * page's heading until that read answers (#708). Three cases hold the
 * reopened read: the budgets' and the memberships' with `tapReads` in `wait`
 * mode, let through to the emulator by `answerWaiting`, and the transaction
 * list's first page with a stand-in on `getPage`, which is no listener and so
 * nothing `tapReads` wraps.
 *
 * Runs only under the emulators: `npm run smoke`.
 */
import { NgZone } from '@angular/core';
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
  disableNetwork,
  enableNetwork,
  onSnapshot,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { Observable, Subscription } from 'rxjs';
import { routes } from './app.routes';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { AuthService } from './core/services/auth.service';
import { FirestoreService, QueryOptions } from './core/services/firestore.service';
import { HouseholdService } from './core/services/household.service';
import { PAGE_RELOAD } from './core/services/page-reload';
import { REFRESH_BOUND_MS } from './core/services/stale-reads.service';
import { budgetPeriodWindow, dayKey } from './core/utils/transaction-date.utils';
import {
  MockAuthService,
  createMockUser,
  consoleLines,
  expectEveryHeldLineRead,
  keepTheThemeWhereFound,
  pressAndReadTheHold,
  provideNoMotion,
  quietConsole,
  setDocumentAsOwner,
  stringField
} from './core/services/testing';
import { inView } from './shared/utils/focus-when-rendered';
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
  const LATER_BUDGET = 'Failed read transport';
  const RULE = 'Failed read gym';
  const HOUSEHOLD = 'Failed read home';
  const DAY_MS = 24 * 60 * 60 * 1000;

  type Action = 'common.retry' | 'common.reloadPage';

  /** The case's own client, deleted after it whether it passed or not. */
  let caseApp: FirebaseApp | undefined;
  /** The case's routed page, destroyed after it whether it passed or not. */
  let harness: RouterTestingHarness | undefined;
  /** A read the case opened through the service itself, closed after it. */
  let ownRead: Subscription | undefined;
  /** The case's `holdLines` spies, whose lines the afterEach expects read. */
  const heldSpies: jasmine.Spy[] = [];
  /** The case's double of the page reload, which a press of Reload page must reach. */
  let reload: jasmine.Spy;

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

    reload = jasmine.createSpy('reload');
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
        { provide: AuthService, useValue: mockAuth },
        { provide: PAGE_RELOAD, useValue: reload }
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
   * alert, and a button reading `action` described by that sentence, which
   * is answered. `block` narrows which blocks are counted, for a page that
   * draws one for each read of its own.
   */
  function expectFailedState(
    page: HTMLElement,
    host: string,
    sentence: string,
    action: Action,
    block = 'app-load-failed'
  ): HTMLButtonElement | null {
    const blocks = Array.from(page.querySelectorAll<HTMLElement>(`${host} ${block}`)).filter(
      block => block.getBoundingClientRect().height > 0
    );
    expect(blocks.length).withContext(`${host}: the failed blocks drawn`).toBe(1);
    const alert = blocks[0]?.querySelector('[role="alert"]');
    expect(alert?.textContent?.trim()).withContext(`${host}: the sentence, in an alert, the key here as no catalog is served`).toBe(sentence);
    const button = blocks[0]?.querySelector<HTMLButtonElement>('button.load-failed-retry') ?? null;
    expect(wordsOf(button)).withContext(`${host}: the button's words`).toBe(action);
    expect(button?.getAttribute('aria-describedby')).withContext(`${host}: what describes the button`).toBe(alert?.id ?? 'no alert');
    return button;
  }

  /** A button's words without its icon's name. */
  function wordsOf(button: HTMLElement | null | undefined): string | undefined {
    const label = button?.cloneNode(true) as HTMLElement | undefined;
    label?.querySelector('mat-icon')?.remove();
    return label?.textContent?.trim();
  }

  /**
   * The page on a client that has shut down: Retry is written nowhere on it,
   * the shell's stale line leaves the reload to the failed state, and a
   * press of `button`, a Reload page, reaches the reload double once. The
   * line follows what an application render has drawn, which the harness's
   * own change detection does not run.
   */
  function expectReloadAlone(page: HTMLElement, button: HTMLButtonElement | null, name: string): void {
    TestBed.tick();
    harness?.detectChanges();
    expect(page.textContent).withContext(`${name}: a Retry anywhere on the page`).not.toContain('common.retry');
    expect(staleLine(page).shown).withContext(`${name}: the stale line beside a failed state that reloads`).toBeFalse();
    expect(reload).withContext(`${name}: reloads before the press`).not.toHaveBeenCalled();
    button?.click();
    expect(reload).withContext(`${name}: reloads once Reload page is pressed`).toHaveBeenCalledTimes(1);
  }

  /** What `tapReads` does with a named read as it opens. */
  type TapMode = 'sdk' | 'wait' | 'refuse';

  /** The case's hands on the reads it named. */
  interface Tap {
    /** `sdk` opens the SDK's own listener, `wait` opens none and stays silent, `refuse` fails the read as it opens. */
    mode: TapMode;
    /** How many of the named reads opened a listener on the SDK. */
    sdkOpens: number;
    /**
     * Fails every named read that stands open, closing its SDK listener, and
     * says how many: with `unavailable` unless the case names another code.
     */
    failOpen: (code?: string) => number;
    /** Opens the SDK's own listener under every named read that `wait` left silent, or those of `path` alone, and says how many. */
    answerWaiting: (path?: string) => number;
  }

  /**
   * Stands between FirestoreService and the SDK for the collection reads
   * `named` picks, on the service the page will use, whichever of
   * `subscribeToCollection` and `subscribeToCollectionAnswers` opens them. A
   * read not named, and a named one opened in `sdk` mode, is that read itself
   * on the emulator. A failure is delivered inside the Angular zone, where
   * AngularFire runs a listener's callbacks, with the code a dropped
   * connection ends a listener with.
   */
  function tapReads(named: (path: string, options?: QueryOptions) => boolean, mode: TapMode): Tap {
    const reads = TestBed.inject(FirestoreService);
    const zone = TestBed.inject(NgZone);
    const open = new Set<(code?: string) => void>();
    const waiting = new Map<() => void, string>();
    const tap: Tap = {
      mode,
      sdkOpens: 0,
      failOpen: (code?: string) => {
        const failing = [...open];
        for (const fail of failing) fail(code);
        return failing.length;
      },
      answerWaiting: (path?: string) => {
        const answering = [...waiting].filter(([, of]) => path === undefined || of === path);
        for (const [listen] of answering) listen();
        return answering.length;
      }
    };
    const tapped = <A>(sdk: (path: string, options?: QueryOptions) => Observable<A>) =>
      (path: string, options?: QueryOptions): Observable<A> => {
        if (!named(path, options)) return sdk(path, options);
        return new Observable<A>(subscriber => {
          let listener = Subscription.EMPTY;
          const listen = (): void => {
            waiting.delete(listen);
            tap.sdkOpens++;
            listener = sdk(path, options).subscribe({
              next: answer => subscriber.next(answer),
              error: (error: unknown) => subscriber.error(error),
              complete: () => subscriber.complete()
            });
          };
          const fail = (code = 'unavailable'): void => {
            open.delete(fail);
            waiting.delete(listen);
            listener.unsubscribe();
            zone.run(() => subscriber.error(Object.assign(new Error('The case stopped this read'), { code })));
          };
          if (tap.mode === 'refuse') {
            fail();
            return undefined;
          }
          open.add(fail);
          if (tap.mode === 'sdk') listen();
          else waiting.set(listen, path);
          return () => {
            open.delete(fail);
            waiting.delete(listen);
            listener.unsubscribe();
          };
        });
      };
    const rows = tapped(reads.subscribeToCollection.bind(reads));
    const answers = tapped(reads.subscribeToCollectionAnswers.bind(reads));
    spyOn(reads, 'subscribeToCollection').and.callFake(rows as never);
    spyOn(reads, 'subscribeToCollectionAnswers').and.callFake(answers as never);
    return tap;
  }

  /** What holds focus, for a failure line. */
  function focused(): string {
    const active = document.activeElement as HTMLElement | null;
    return `<${active?.tagName.toLowerCase()} class="${active?.className}"> ${(wordsOf(active) ?? '').slice(0, 40)}`;
  }

  /**
   * Waits until a button reading `action` holds focus, ticking the
   * application, since the harness's own render runs no hook a hand-off waits
   * on, and answers whether it did. Asked again after a pause, so a hand-off
   * that moves on is seen.
   */
  async function focusRestsOn(action: Action): Promise<boolean> {
    const holds = (): boolean => {
      TestBed.tick();
      return document.activeElement?.tagName === 'BUTTON' && wordsOf(document.activeElement as HTMLElement) === action;
    };
    await waitFor(`focus on ${action}`, holds, 5000).catch(() => undefined);
    await new Promise(resolve => setTimeout(resolve, 200));
    harness?.detectChanges();
    return holds();
  }

  /** Waits, ticking the application, until focus stands on what `landing` finds, and answers whether it did. */
  async function focusLandsOn(landing: () => Element | null): Promise<boolean> {
    const lands = (): boolean => {
      TestBed.tick();
      const target = landing();
      return target !== null && document.activeElement === target;
    };
    await waitFor('focus on the landing', lands, 5000).catch(() => undefined);
    await new Promise(resolve => setTimeout(resolve, 200));
    harness?.detectChanges();
    return lands();
  }

  /** The shell's stale line on the page: its host, its status region's words and its button. */
  function staleLine(page: HTMLElement): { shown: boolean; words: string; button: HTMLButtonElement | null } {
    const host = page.querySelector('.main-container > app-stale-line');
    return {
      shown: !!host?.classList.contains('stale-line-shown'),
      words: host?.querySelector('.stale-line-box > p.stale-line[role="status"] span')?.textContent?.trim() ?? '',
      button: host?.querySelector<HTMLButtonElement>('button.stale-line-action') ?? null
    };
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

  /** Holds back the lines `quietConsole` would, for the case to read; the afterEach fails a case that left one unread. */
  function holdLines(method: 'warn' | 'error', prefixes: readonly string[]): jasmine.Spy {
    const spy = quietConsole(method, prefixes);
    heldSpies.push(spy);
    return spy;
  }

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
      for (const spy of heldSpies.splice(0)) expectEveryHeldLineRead(spy);
    }
  }, 20000);

  it(
    'says the budgets could not be loaded, with a Reload page, no Retry and no empty state, on a client that shut down after its first load',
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

      const button = expectFailedState(page, 'app-budgets .tab-content', 'budget.loadFailed', 'common.reloadPage');
      expect(page.querySelector('app-budgets .mat-mdc-tab-body-active app-empty-state'))
        .withContext('the empty state of an account with no budget')
        .toBeNull();
      expect(page.querySelector('app-budget-overview')).withContext('a budget card').toBeNull();
      expect(page.textContent).withContext('the seeded budget, which never loaded on this page').not.toContain(BUDGET);
      expect(reads.clientGone())
        .withContext('clientGone once a listener was refused as it opened')
        .toBeTrue();
      expectReloadAlone(page, button, '/budgets');
    },
    CASE_TIMEOUT
  );

  it(
    'says the goals could not be loaded, with a Reload page, no Retry and no empty state, on a client whose shutdown ended an open listener',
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

      const button = expectFailedState(page, 'app-goals', 'goal.loadFailed', 'common.reloadPage');
      expect(page.querySelector('app-goals app-empty-state'))
        .withContext('the empty state of an account with no goal')
        .toBeNull();
      expect(page.querySelector('app-goal-progress-card')).withContext('a goal card').toBeNull();
      expect(reads.clientGone()).withContext('clientGone, which never turns false again').toBeTrue();
      expectReloadAlone(page, button, '/budgets?tab=goals');
    },
    CASE_TIMEOUT
  );

  it(
    'says the dashboard could not load where its totals sit, with a Reload page, no Retry and no summary of zeros, chart or insights, on a client that shut down',
    async () => {
      const { firestore, uid } = await bringOnline('dashboard');
      await seed(firestore, uid);
      const error = holdLines('error', ['[InsightSnapshot]']);
      const reads = TestBed.inject(FirestoreService);
      const loaded = await firstLoad(uid, 'transactions');
      expect([...loaded.names].sort())
        .withContext('the rows the first load brought')
        .toEqual(['Failed read expense', 'Failed read income']);

      await terminate(firestore);
      await waitFor('the open listener ended by the shutdown', () => loaded.stoppedWith !== undefined);
      expect(loaded.stoppedWith).withContext('the code the open listener ended with').toBe('aborted');

      const page = await open('/dashboard', 'app-dashboard app-load-failed');

      const button = expectFailedState(
        page,
        'app-dashboard',
        'dashboard.loadFailed',
        'common.reloadPage',
        'app-load-failed.period-load-failed'
      );
      expectFailedState(page, 'app-dashboard app-recent-transactions', 'dashboard.recentLoadFailed', 'common.reloadPage');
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
      expectReloadAlone(page, button, '/dashboard');
      await waitFor("the closed months' backfill, refused by the client", () => consoleLines(error, '[InsightSnapshot] Generation failed').length > 0);
      expect(consoleLines(error, '[InsightSnapshot] Generation failed').length)
        .withContext("errors of the closed months' backfill")
        .toBe(1);
    },
    CASE_TIMEOUT
  );

  it(
    'says the transactions could not be loaded, with a Reload page and no Retry, on a client that shut down',
    async () => {
      const { firestore, uid } = await bringOnline('transactions');
      await seed(firestore, uid);
      const error = holdLines('error', ['[TransactionWindow]']);
      const reads = TestBed.inject(FirestoreService);
      const loaded = await firstLoad(uid, 'transactions');
      expect(loaded.answers).withContext('answers of the first load').toBeGreaterThan(0);

      await terminate(firestore);
      await waitFor('the open listener ended by the shutdown', () => loaded.stoppedWith !== undefined);
      expect(reads.clientGone()).withContext('clientGone once an open listener ended aborted').toBeTrue();

      const page = await open('/transactions', 'app-transaction-list .initial-error');

      const failed = page.querySelector('app-transaction-list .initial-error');
      expect(failed?.querySelector('[role="alert"]')?.textContent?.trim())
        .withContext("the list's failed row, the key here as no catalog is served")
        .toBe('transactions.loadMoreError');
      const button = failed?.querySelector<HTMLButtonElement>('button.load-failed-landing') ?? null;
      expect(wordsOf(button)).withContext("the failed row's button").toBe('common.reloadPage');
      expect(page.textContent).withContext('a seeded row, which never loaded on this page').not.toContain('Failed read expense');
      expectReloadAlone(page, button, '/transactions');
      expect(consoleLines(error, '[TransactionWindow] Initial page failed').length)
        .withContext("errors of the list's first page")
        .toBe(1);
    },
    CASE_TIMEOUT
  );

  it(
    'keeps the budgets shown when their listener stops after it answered, says so in the shell, and a Refresh brings a budget added since',
    async () => {
      const { firestore, uid } = await bringOnline('stale');
      await seed(firestore, uid);
      const warn = holdLines('warn', ['[Budgets]']);
      const budgets = tapReads(path => path === `users/${uid}/budgets`, 'sdk');

      const page = await open('/budgets', 'app-budgets app-budget-overview');
      expect(page.textContent).withContext('the budget the emulator answered with').toContain(BUDGET);
      expect(budgets.sdkOpens).withContext('budgets listeners opened on the SDK by the page').toBeGreaterThan(0);
      expect(staleLine(page)).withContext('the stale line while the listener runs').toEqual({ shown: false, words: '', button: null });
      const opensBefore = budgets.sdkOpens;

      expect(budgets.failOpen()).withContext('budgets listeners the case stopped').toBe(opensBefore);
      await waitFor('the stale line', () => staleLine(page).shown);

      expect(staleLine(page).words).withContext("the line's words, the key here as no catalog is served").toBe('shell.stale');
      expect(wordsOf(staleLine(page).button)).withContext("the line's button").toBe('common.refresh');
      expect(page.textContent).withContext('the budget, kept on the page behind the stopped listener').toContain(BUDGET);
      expect(page.querySelector('app-budgets app-load-failed')).withContext('a failed state over rows that are shown').toBeNull();
      expect(consoleLines(warn, '[Budgets] The budgets read stopped').length)
        .withContext('warnings of the stop, one for each listener stopped')
        .toBe(opensBefore);
      expect(reload).withContext('reloads').not.toHaveBeenCalled();

      const stamp = Timestamp.now();
      const start = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      await addDoc(collection(firestore, `users/${uid}/budgets`), {
        userId: uid,
        categoryId: 'transport',
        name: LATER_BUDGET,
        amount: 90,
        currency: 'USD',
        period: 'monthly',
        startDate: Timestamp.fromDate(start),
        spent: 0,
        spentPeriod: dayKey(budgetPeriodWindow('monthly', start, new Date()).start),
        isActive: true,
        alertThreshold: 80,
        createdAt: stamp,
        updatedAt: stamp
      });
      await new Promise(resolve => setTimeout(resolve, 500));
      harness?.detectChanges();
      expect(page.textContent).withContext('the budget added on the server, with no listener open to bring it').not.toContain(LATER_BUDGET);
      expect(budgets.sdkOpens).withContext('budgets listeners opened on the SDK before the Refresh').toBe(opensBefore);

      staleLine(page).button?.click();
      await waitFor('the budget added since, brought by the Refresh', () => !!page.textContent?.includes(LATER_BUDGET));
      await waitFor('the stale line gone', () => !staleLine(page).shown);

      expect(budgets.sdkOpens).withContext('budgets listeners opened on the SDK once refreshed').toBe(opensBefore * 2);
      expect(staleLine(page)).withContext('the stale line once the read answered again').toEqual({ shown: false, words: '', button: null });
      expect(page.textContent).withContext('the first budget, still shown').toContain(BUDGET);
    },
    CASE_TIMEOUT
  );

  for (const control of ['common.retry', 'common.refresh'] as const) {
    it(
      `clears a goals tab whose first read failed and the stale line over the budgets with one press of ${control}, the emulator answering both reads`,
      async () => {
        const { firestore, uid } = await bringOnline(`one-control-${control === 'common.retry' ? 'retry' : 'refresh'}`);
        await seed(firestore, uid);
        quietConsole('warn', ['[Budgets]', '[Goals]']);
        const reads = tapReads(path => path === `users/${uid}/budgets` || path === `users/${uid}/goals`, 'wait');
        harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/budgets');
        const page = harness.routeNativeElement!;
        expect(reads.answerWaiting(`users/${uid}/budgets`)).withContext('budgets listeners opened').toBeGreaterThan(0);
        await waitFor('the seeded budget, held', () => !!page.querySelector('app-budgets .budget-grid')?.textContent?.includes(BUDGET));

        expect(reads.failOpen()).withContext('open reads stopped, the goals one before it answered').toBeGreaterThan(1);
        page.querySelectorAll<HTMLElement>('app-budgets [role="tab"]')[2].click();
        await waitFor('the goals tab, failed', () => !!page.querySelector('app-goals app-load-failed'));
        await waitFor('the stale line', () => staleLine(page).shown);
        const retry = expectFailedState(page, 'app-goals', 'goal.loadFailed', 'common.retry');
        const opens = reads.sdkOpens;

        reads.mode = 'sdk';
        const pressed = control === 'common.retry' ? retry : staleLine(page).button;
        expect(wordsOf(pressed)).withContext("the control's words").toBe(control);
        pressed?.click();

        await waitFor('the goal, drawn', () => !!page.querySelector('app-goals')?.textContent?.includes(GOAL));
        await waitFor('the stale line gone', () => !staleLine(page).shown);
        expect(page.querySelector('app-goals app-load-failed')).withContext('the failed state').toBeNull();
        expect(reads.sdkOpens).withContext('listeners the press opened, one for each collection').toBeGreaterThan(opens + 1);
        expect(reload).withContext('reloads').not.toHaveBeenCalled();
      },
      CASE_TIMEOUT
    );
  }

  it(
    "keeps the stale line through a Refresh that hears only the device's own copy, hides it under the offline line, says the refresh failed at the bound, and clears it when the server answers",
    async () => {
      const { firestore, uid } = await bringOnline('stale-cache');
      await seed(firestore, uid);
      const warn = holdLines('warn', ['[Budgets]']);
      const budgets = tapReads(path => path === `users/${uid}/budgets`, 'sdk');
      let kept = 0;
      const keepCached = onSnapshot(collection(firestore, `users/${uid}/budgets`), () => kept++);
      const offlineWords = (): string =>
        document.querySelector('.main-container > app-offline-line p.offline-line[role="status"] span')?.textContent?.trim() ?? '';

      try {
        const page = await open('/budgets', 'app-budgets app-budget-overview');
        await waitFor("the budgets in the device's own copy, held there by a listener of the case's", () => kept > 0);
        const opensBefore = budgets.sdkOpens;
        expect(budgets.failOpen()).withContext('budgets listeners the case stopped').toBe(opensBefore);
        await waitFor('the stale line', () => staleLine(page).shown);
        expect(consoleLines(warn, '[Budgets] The budgets read stopped').length).withContext('warnings of the stop').toBe(opensBefore);

        await disableNetwork(firestore);
        const pressedAt = Date.now();
        staleLine(page).button?.click();
        await waitFor('the listeners the Refresh opened', () => budgets.sdkOpens === opensBefore * 2);
        await new Promise(resolve => setTimeout(resolve, 500));
        harness?.detectChanges();

        expect(page.textContent).withContext("the budget, given again from the device's own copy").toContain(BUDGET);
        expect(staleLine(page).shown).withContext('the stale line over rows the server has not answered for').toBeTrue();
        expect(staleLine(page).words).withContext("the line's words while the refresh is out").toBe('shell.stale');
        expect(staleLine(page).button?.getAttribute('aria-busy')).withContext('the Refresh, busy until the server answers').toBe('true');
        expect(offlineWords()).withContext('the offline line, the window being online').toBe('');

        window.dispatchEvent(new Event('offline'));
        await waitFor("the shell's offline line", () => offlineWords() === 'shell.offline');
        expect(staleLine(page)).withContext('the stale line beside the offline line').toEqual({ shown: false, words: '', button: null });

        window.dispatchEvent(new Event('online'));
        await waitFor('the offline line gone', () => offlineWords() === '');
        await waitFor('the stale line back with the connection, its mark standing', () => staleLine(page).shown);

        await waitFor(
          'the refresh said to have failed, the server never having answered',
          () => staleLine(page).words === 'shell.staleStill',
          REFRESH_BOUND_MS + 5000
        );
        expect(Date.now() - pressedAt).withContext('milliseconds from the press to the failed sentence').toBeGreaterThanOrEqual(REFRESH_BOUND_MS);
        expect(staleLine(page).button?.getAttribute('aria-busy')).withContext('the Refresh once the bound ran out').toBeNull();
        expect(page.textContent).withContext('the budget, still shown').toContain(BUDGET);

        await enableNetwork(firestore);
        staleLine(page).button?.click();
        await waitFor('the stale line gone once the server answered', () => !staleLine(page).shown);

        expect(budgets.sdkOpens).withContext('budgets listeners opened on the SDK by the two presses').toBe(opensBefore * 3);
        expect(page.textContent).withContext('the budget, shown to the end').toContain(BUDGET);
        expect(page.querySelector('app-budgets app-load-failed')).withContext('a failed state over rows that are shown').toBeNull();
        expect(consoleLines(warn, '[Budgets] The budgets read stopped').length)
          .withContext('warnings by the end, none for a refresh that failed')
          .toBe(opensBefore);
      } finally {
        window.dispatchEvent(new Event('online'));
        keepCached();
        await enableNetwork(firestore).catch(() => undefined);
      }
    },
    CASE_TIMEOUT
  );

  it(
    'says the forecast is loading, then that it could not be loaded when its first read fails, and draws it after a Retry',
    async () => {
      const { firestore, uid } = await bringOnline('forecast');
      await seed(firestore, uid);
      const due = Timestamp.fromDate(new Date(Date.now() + 3 * DAY_MS));
      const stamp = Timestamp.now();
      await addDoc(collection(firestore, `users/${uid}/recurring`), {
        userId: uid,
        name: RULE,
        type: 'expense',
        amount: 30,
        currency: 'USD',
        categoryId: 'food',
        description: RULE,
        frequency: { type: 'monthly', interval: 1 },
        startDate: due,
        nextOccurrence: due,
        isActive: true,
        createdAt: stamp,
        updatedAt: stamp
      });
      const warn = holdLines('warn', ['[Recurring]']);
      const rules = tapReads(path => path === `users/${uid}/recurring`, 'wait');

      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/reports?tab=forecast');
      const page = harness.routeNativeElement!;
      await waitFor('the forecast waiting on its rules', () => !!page.querySelector('app-forecast app-loading-spinner'));
      expect(page.querySelector('app-forecast app-loading-spinner')?.textContent?.trim())
        .withContext('what the forecast says while its rules have not answered')
        .toBe('reports.loadingForecast');
      expect(page.querySelector('app-forecast app-empty-state')).withContext('the no-rules state before the rules answered').toBeNull();

      rules.mode = 'refuse';
      expect(rules.failOpen()).withContext('rules reads waiting when the case failed them').toBeGreaterThan(0);
      await waitFor('the forecast owning up', () => !!page.querySelector('app-forecast app-load-failed'));

      const retry = expectFailedState(page, 'app-forecast', 'reports.forecastLoadFailed', 'common.retry');
      expect(page.querySelector('app-forecast app-loading-spinner')).withContext('the loading state once the read failed').toBeNull();
      expect(page.querySelector('app-forecast app-empty-state')).withContext('the no-rules state over rules that never loaded').toBeNull();
      expect(page.querySelector('app-forecast canvas')).withContext('a chart over rules that never loaded').toBeNull();
      expect(consoleLines(warn, '[Recurring] The recurring rules read stopped').length)
        .withContext('warnings of the failed rules read')
        .toBeGreaterThan(0);
      expect(rules.sdkOpens).withContext('rules listeners opened on the SDK before the Retry').toBe(0);

      rules.mode = 'sdk';
      retry?.click();
      await waitFor('the forecast drawn from the seeded rule', () => !!page.querySelector('app-forecast canvas'));

      expect(rules.sdkOpens).withContext('rules listeners the Retry opened on the SDK').toBeGreaterThan(0);
      expect(page.querySelector('app-forecast app-load-failed')).withContext('the failed state once the Retry landed').toBeNull();
      expect(page.querySelector('app-forecast .forecast-summary')?.textContent)
        .withContext('the projected net under the chart')
        .toContain('reports.forecastProjectedNet');
      expect(reload).withContext('reloads').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  it(
    'says the comparison with last year could not be loaded when its first read fails, beside the months it has, and compares after a Retry',
    async () => {
      const { firestore, uid } = await bringOnline('monthly');
      await seed(firestore, uid);
      const now = new Date();
      const stamp = Timestamp.now();
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: 'food',
        date: Timestamp.fromDate(new Date(now.getFullYear() - 1, now.getMonth(), 1, 12)),
        createdAt: stamp,
        updatedAt: stamp,
        isRecurring: false,
        amount: 40,
        currency: 'USD',
        amountInBaseCurrency: 40,
        exchangeRate: 1,
        description: 'Failed read last year'
      });
      const longAgo = Date.now() - 200 * DAY_MS;
      const yearBefore = tapReads(
        (path, options) =>
          path === `users/${uid}/transactions` &&
          (options?.where ?? []).length === 2 &&
          (options?.where ?? []).every(bound => bound.value instanceof Timestamp && bound.value.toMillis() < longAgo),
        'refuse'
      );

      const page = await open('/reports?tab=monthly', 'app-monthly-comparison app-load-failed.prior-year-failed');

      const retry = expectFailedState(
        page,
        'app-monthly-comparison',
        'reports.priorYearLoadFailed',
        'common.retry',
        'app-load-failed.prior-year-failed'
      );
      expect(page.querySelectorAll('app-monthly-comparison table.monthly-table tr.mat-mdc-row').length)
        .withContext("the period's own months, which did load")
        .toBeGreaterThan(0);
      expect(page.querySelector('app-monthly-comparison .yoy-cell .change-indicator'))
        .withContext('a change against a year that never loaded')
        .toBeNull();
      expect(page.querySelector('app-reports .tab-content > app-load-failed'))
        .withContext("the period's own failed state, whose read answered")
        .toBeNull();
      expect(yearBefore.sdkOpens).withContext('reads of the year before opened on the SDK before the Retry').toBe(0);

      yearBefore.mode = 'sdk';
      retry?.click();
      await waitFor('the change against last year', () => !!page.querySelector('app-monthly-comparison .yoy-cell .change-indicator'));

      expect(yearBefore.sdkOpens).withContext('reads of the year before the Retry opened on the SDK').toBe(1);
      expect(page.querySelector('app-monthly-comparison app-load-failed')).withContext('the failed state once the Retry landed').toBeNull();
      expect(reload).withContext('reloads').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  /**
   * The household page's notice of a memberships read that failed: its
   * sentence in an alert and its one button, with neither the set-up form,
   * which would offer a second household to an account that has one, nor a
   * spinner.
   */
  function expectMembershipsUnavailable(page: HTMLElement, action: Action): HTMLButtonElement | null {
    expect(page.querySelector('.household-unavailable [role="alert"]')?.textContent?.trim())
      .withContext('the sentence, in an alert, the key here as no catalog is served')
      .toBe('household.membershipsUnavailable');
    const button = page.querySelector<HTMLButtonElement>('button.household-retry.load-failed-landing');
    expect(wordsOf(button)).withContext("the notice's button").toBe(action);
    expect(page.querySelector('app-household-setup'))
      .withContext('the set-up form, over memberships that never loaded')
      .toBeNull();
    expect(page.querySelector('app-loading-spinner')).withContext('a spinner beside the notice').toBeNull();
    expect(page.querySelector('.member-view')).withContext('a household drawn from a read that failed').toBeNull();
    expect(page.querySelector('app-household .page-subtitle')?.textContent?.trim())
      .withContext("the line under the title, which names no household's members while none could be loaded")
      .toBe('household.subtitle');
    return button;
  }

  /**
   * Reads the two lines HouseholdService prints for a client that has shut
   * down: the page's memberships listener stopped, and the received invites'
   * with it, which no notice on the page tells of.
   */
  async function expectShutdownWarnings(warn: jasmine.Spy): Promise<void> {
    for (const listener of ['memberships', 'received invites']) {
      await waitFor(
        `the warning of the ${listener} listener`,
        () => consoleLines(warn, `[HouseholdService] The ${listener} listener stopped`).length > 0
      );
    }
  }

  it(
    'says the households could not be loaded, with a Retry and no set-up form, when the memberships read fails, and shows the household after the Retry',
    async () => {
      const { uid } = await bringOnline('household');
      await TestBed.inject(HouseholdService).create(HOUSEHOLD);
      const warn = holdLines('warn', ['[HouseholdService]']);
      const memberships = tapReads(path => path === `users/${uid}/households`, 'refuse');

      const page = await open('/household', '.household-unavailable');

      const retry = expectMembershipsUnavailable(page, 'common.retry');
      expect(page.textContent).withContext('the household, which never loaded on this page').not.toContain(HOUSEHOLD);
      expect(consoleLines(warn, '[HouseholdService] The memberships listener stopped').length)
        .withContext('warnings of the failed memberships read')
        .toBeGreaterThan(0);
      expect(memberships.sdkOpens).withContext('memberships listeners opened on the SDK before the Retry').toBe(0);

      memberships.mode = 'sdk';
      retry?.click();
      await waitFor(
        'the household the Retry brought',
        () => !!page.querySelector('.member-view') && !!page.textContent?.includes(HOUSEHOLD)
      );

      expect(memberships.sdkOpens).withContext('memberships listeners the Retry opened on the SDK').toBe(1);
      expect(page.querySelector('.household-unavailable')).withContext('the notice once the Retry landed').toBeNull();
      expect(page.querySelector('app-household-setup')).withContext('the set-up form beside the household').toBeNull();
      expect(reload).withContext('reloads').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  it(
    'says the households could not be loaded, with a Reload page, no Retry and no set-up form, on a client that shut down',
    async () => {
      const { firestore } = await bringOnline('household-gone');
      await TestBed.inject(HouseholdService).create(HOUSEHOLD);
      const reads = TestBed.inject(FirestoreService);
      const warn = holdLines('warn', ['[HouseholdService]']);

      await terminate(firestore);

      const page = await open('/household', '.household-unavailable');

      const button = expectMembershipsUnavailable(page, 'common.reloadPage');
      await expectShutdownWarnings(warn);
      expect(reads.clientGone()).withContext('clientGone once a listener was refused as it opened').toBeTrue();
      expectReloadAlone(page, button, '/household');
    },
    CASE_TIMEOUT
  );

  it(
    "keeps the line under the title naming no household's members when the client shuts down under a page that had drawn the household",
    async () => {
      const { firestore } = await bringOnline('household-open');
      await TestBed.inject(HouseholdService).create(HOUSEHOLD);
      const reads = TestBed.inject(FirestoreService);
      const warn = holdLines('warn', ['[HouseholdService]']);

      const page = await open('/household', '.member-view');
      expect(page.querySelector('app-household .page-subtitle')?.textContent?.trim())
        .withContext('the line under the title while the household is drawn')
        .toBe('household.memberSubtitle');

      await terminate(firestore);
      await waitFor('the notice once the shutdown ended the memberships listener', () => {
        harness?.detectChanges();
        return !!page.querySelector('.household-unavailable');
      });

      expectMembershipsUnavailable(page, 'common.reloadPage');
      expect(reads.clientGone()).withContext('clientGone once an open listener ended').toBeTrue();
      await expectShutdownWarnings(warn);
    },
    CASE_TIMEOUT
  );

  /** Opens the household page on its member view and puts focus in the invitation's email field. */
  async function focusInMemberView(): Promise<HTMLElement> {
    const page = await open('/household', '.member-view .invite-form input');
    const field = page.querySelector<HTMLInputElement>('.member-view .invite-form input')!;
    field.focus();
    expect(document.activeElement).withContext('focus in the member view before the failure').toBe(field);
    return page;
  }

  it(
    "hands focus from the member view's email field to the notice's Reload page when the client shuts down under the open household",
    async () => {
      const { firestore } = await bringOnline('household-focus-gone');
      await TestBed.inject(HouseholdService).create(HOUSEHOLD);
      const warn = holdLines('warn', ['[HouseholdService]']);
      const page = await focusInMemberView();

      await terminate(firestore);
      await waitFor('the notice once the shutdown ended the memberships listener', () => !!page.querySelector('.household-unavailable'));

      const button = expectMembershipsUnavailable(page, 'common.reloadPage');
      expect(await focusRestsOn('common.reloadPage')).withContext(`focus on Reload page, and it is on ${focused()}`).toBeTrue();
      expect(document.activeElement).withContext("the focused button, the notice's own").toBe(button);
      expect(reload).withContext('reloads, which only a press asks for').not.toHaveBeenCalled();
      await expectShutdownWarnings(warn);
    },
    CASE_TIMEOUT
  );

  it(
    "hands focus from the member view's email field to the notice's Retry when a stand-in refuses the memberships listener of a running client whose account is still signed in",
    async () => {
      /**
       * The rules never refuse an owner their own index and the emulator ends
       * no one listener of a healthy client, so the refusal is `tapReads`'s
       * over a listener that had answered from the emulator. A refusal is
       * not held under the stale mark, so it reaches the page's own notice.
       */
      const { uid } = await bringOnline('household-focus-retry');
      await TestBed.inject(HouseholdService).create(HOUSEHOLD);
      const memberships = tapReads(path => path === `users/${uid}/households`, 'sdk');
      const page = await focusInMemberView();
      expect(memberships.sdkOpens).withContext('memberships listeners the page opened on the SDK').toBeGreaterThan(0);

      expect(memberships.failOpen('permission-denied')).withContext('memberships listeners the case refused').toBeGreaterThan(0);
      await waitFor('the notice once the listener was refused', () => !!page.querySelector('.household-unavailable'));

      const button = expectMembershipsUnavailable(page, 'common.retry');
      expect(await focusRestsOn('common.retry')).withContext(`focus on Retry, and it is on ${focused()}`).toBeTrue();
      expect(document.activeElement).withContext("the focused button, the notice's own").toBe(button);
      expect(TestBed.inject(FirestoreService).clientGone()).withContext('clientGone on a client that runs').toBeFalse();
      expect(staleLine(page).shown).withContext('the stale line beside the notice').toBeFalse();
    },
    CASE_TIMEOUT
  );

  it(
    "keeps the household on show and focus in its email field when a stand-in stops the memberships listener after it answered, says so in the shell's stale line with no notice of the page's own, and a Refresh clears the line",
    async () => {
      const { uid } = await bringOnline('household-held');
      await TestBed.inject(HouseholdService).create(HOUSEHOLD);
      const warn = holdLines('warn', ['[HouseholdService]']);
      const memberships = tapReads(path => path === `users/${uid}/households`, 'sdk');
      const page = await focusInMemberView();
      const field = document.activeElement;
      const opensBefore = memberships.sdkOpens;
      expect(opensBefore).withContext('memberships listeners the page opened on the SDK').toBeGreaterThan(0);
      expect(staleLine(page).shown).withContext('the stale line while the listener runs').toBeFalse();

      expect(memberships.failOpen()).withContext('memberships listeners the case stopped').toBe(opensBefore);
      await waitFor('the stale line', () => staleLine(page).shown);

      expect(staleLine(page).words).withContext("the line's words").toBe('shell.stale');
      expect(page.querySelector('.household-unavailable')).withContext("the page's own notice").toBeNull();
      expect(page.querySelector('.household-lost')).withContext('the lost-access notice').toBeNull();
      expect(page.querySelector('.household-offline')).withContext('the offline notice').toBeNull();
      expect(page.querySelector('.member-view .invite-form input')).withContext('the member view, still on show').toBe(field);
      expect(document.activeElement).withContext('focus, where the reader had it').toBe(field);
      expect(page.textContent).withContext("the household's name, kept").toContain(HOUSEHOLD);
      expect(consoleLines(warn, '[HouseholdService] The memberships read stopped').length)
        .withContext('warnings of the stop, one for each listener stopped')
        .toBe(opensBefore);

      staleLine(page).button?.click();
      await waitFor('the stale line gone once the reopened read answered', () => !staleLine(page).shown);

      expect(memberships.sdkOpens).withContext('memberships listeners opened on the SDK once refreshed').toBe(opensBefore * 2);
      expect(page.querySelector('.member-view .invite-form input')).withContext('the member view, the same one').toBe(field);
      expect(page.querySelector('.household-unavailable')).withContext("the page's own notice, to the end").toBeNull();
    },
    CASE_TIMEOUT
  );

  it(
    "hands focus from the transaction list's Retry, its first page failed by a stand-in on getPage, to the Reload page that takes its place when the client shuts down",
    async () => {
      const { firestore, uid } = await bringOnline('list-focus-gone');
      await seed(firestore, uid);
      const error = holdLines('error', ['[TransactionWindow]']);
      const reads = TestBed.inject(FirestoreService);
      const pages = spyOn(reads, 'getPage').and.callFake(() =>
        Promise.reject(Object.assign(new Error('The case failed this page'), { code: 'unavailable' }))
      );

      const page = await open('/transactions', 'app-transaction-list .initial-error button.load-failed-landing');
      expect(pages).withContext('pages asked for, each failed by the stand-in').toHaveBeenCalled();
      expect(consoleLines(error, '[TransactionWindow] Initial page failed').length)
        .withContext("errors of the list's first page, which the stand-in failed")
        .toBe(1);
      const landing = (): HTMLButtonElement | null =>
        page.querySelector<HTMLButtonElement>('app-transaction-list .initial-error button.load-failed-landing');
      const retry = landing()!;
      expect(wordsOf(retry)).withContext("the failed row's button while the client runs").toBe('common.retry');
      retry.focus();
      expect(document.activeElement).withContext('focus before the shutdown').toBe(retry);

      await terminate(firestore);
      await waitFor('the shutdown, heard by a listener the page holds', () => reads.clientGone());

      expect(await focusRestsOn('common.reloadPage')).withContext(`focus on Reload page, and it is on ${focused()}`).toBeTrue();
      expect(document.activeElement).withContext("the focused button, the failed row's own").toBe(landing());
      expect(retry.isConnected).withContext('the Retry that held focus, still on the page').toBeFalse();
      expect(reload).withContext('reloads, which only a press asks for').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  it(
    "keeps focus on the budgets page's heading while the read its Retry reopened is out, and hands it to the first budget's menu button once the emulator answers",
    async () => {
      const { firestore, uid } = await bringOnline('budgets-hold');
      await seed(firestore, uid);
      holdLines('warn', ['[Budgets]']);
      const budgets = tapReads(path => path === `users/${uid}/budgets`, 'refuse');

      const page = await open('/budgets', 'app-budgets app-load-failed');
      const retry = expectFailedState(page, 'app-budgets .tab-content', 'budget.loadFailed', 'common.retry');
      const heading = page.querySelector('app-budgets h1.page-title');
      expect(heading).withContext("the page's heading").not.toBeNull();

      budgets.mode = 'wait';
      const held = await pressAndReadTheHold(retry, () => harness?.detectChanges());

      expect(budgets.sdkOpens).withContext('budgets listeners opened on the SDK while the read is held').toBe(0);
      expect(retry?.isConnected).withContext('the Retry, gone with the failed state').toBeFalse();
      expect(held).withContext(`focus while the read is out, and it is on ${focused()}`).toBe(heading);

      expect(budgets.answerWaiting()).withContext('held budgets reads the case let through to the emulator').toBeGreaterThan(0);
      await waitFor('the seeded budget, drawn', () => !!page.querySelector('app-budgets .budget-grid .menu-btn'));

      expect(await focusLandsOn(() => page.querySelector('app-budgets .budget-grid .menu-btn')))
        .withContext(`focus on the first budget's menu button, and it is on ${focused()}`)
        .toBeTrue();
      expect(page.textContent).withContext('the budget the emulator answered with').toContain(BUDGET);
      expect(reload).withContext('reloads').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  it(
    "leaves a reader who left the budgets page's heading and came back to it on it once the emulator answers the read their Retry reopened",
    async () => {
      const { firestore, uid } = await bringOnline('budgets-hold-left');
      await seed(firestore, uid);
      holdLines('warn', ['[Budgets]']);
      const budgets = tapReads(path => path === `users/${uid}/budgets`, 'refuse');
      const elsewhere = document.body.appendChild(document.createElement('button'));
      try {
        const page = await open('/budgets', 'app-budgets app-load-failed');
        const retry = expectFailedState(page, 'app-budgets .tab-content', 'budget.loadFailed', 'common.retry');
        const heading = page.querySelector<HTMLElement>('app-budgets h1.page-title');

        budgets.mode = 'wait';
        const held = await pressAndReadTheHold(retry, () => harness?.detectChanges());
        expect(held).withContext(`focus while the read is out, and it is on ${focused()}`).toBe(heading);
        elsewhere.focus();
        heading?.focus();
        expect(document.activeElement).withContext('focus, brought back to the heading by the reader').toBe(heading);

        expect(budgets.answerWaiting()).withContext('held budgets reads the case let through to the emulator').toBeGreaterThan(0);
        await waitFor('the seeded budget, drawn', () => !!page.querySelector('app-budgets .budget-grid .menu-btn'));

        expect(await focusLandsOn(() => heading))
          .withContext(`focus still on the heading once the budget is drawn, and it is on ${focused()}`)
          .toBeTrue();
        expect(page.textContent).withContext('the budget the emulator answered with').toContain(BUDGET);
      } finally {
        elsewhere.remove();
      }
    },
    CASE_TIMEOUT
  );

  it(
    "focuses the analysis's table toggle where it stands, below the shell's scroll container, and leaves the page where the reader was once the emulator answers the period's read their Retry reopened",
    async () => {
      const { firestore, uid } = await bringOnline('period-far');
      await seed(firestore, uid);
      holdLines('warn', ['[Transactions]']);
      const recent = Date.now() - 200 * DAY_MS;
      const period = tapReads(
        (path, options) =>
          path === `users/${uid}/transactions` &&
          (options?.where ?? []).length === 2 &&
          (options?.where ?? []).every(bound => bound.value instanceof Timestamp && bound.value.toMillis() > recent),
        'refuse'
      );
      const page = await open('/reports', 'app-reports .reports-tabs app-load-failed');
      const shell = page.querySelector<HTMLElement>('.main-container');
      expect(shell).withContext("the shell's scroll container, around the page").not.toBeNull();
      const retry = page.querySelector<HTMLButtonElement>('app-reports .mat-mdc-tab-body-active button.load-failed-retry');
      expect(wordsOf(retry)).withContext("the failed state's button").toBe('common.retry');
      const heading = page.querySelector('app-reports h1.page-title');
      const toggle = (): HTMLElement | null =>
        page.querySelector<HTMLElement>('app-reports .mat-mdc-tab-body-active app-chart-data-table button');

      period.mode = 'wait';
      const held = await pressAndReadTheHold(retry, () => harness?.detectChanges());
      expect(held).withContext(`focus while the read is out, and it is on ${focused()}`).toBe(heading);
      page.querySelector('app-reports app-loading-spinner')?.scrollIntoView({ block: 'end' });
      const before = shell!.scrollTop;

      expect(period.answerWaiting()).withContext('held reads of the period the case let through to the emulator').toBeGreaterThan(0);
      await waitFor("the analysis's table toggle, drawn", () => toggle() !== null);

      expect(await focusLandsOn(toggle))
        .withContext(`focus on the analysis's table toggle, and it is on ${focused()}`)
        .toBeTrue();
      expect(toggle()!.getBoundingClientRect().top)
        .withContext("the toggle's top edge, below the shell's bottom edge, px")
        .toBeGreaterThanOrEqual(shell!.getBoundingClientRect().bottom);
      expect(inView(toggle()!)).withContext('the toggle, in view').toBeFalse();
      expect(shell!.scrollTop)
        .withContext("the shell's scroll, never taken down to the toggle: at most where the reader was reading, less what the tabs replacing the spinner took off the page's height, px")
        .toBeLessThanOrEqual(before);
      expect(reload).withContext('reloads').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  it(
    "keeps focus on the household page's heading while the memberships read its Retry reopened is out, and hands it to the household's first heading once the emulator answers",
    async () => {
      const { uid } = await bringOnline('household-hold');
      await TestBed.inject(HouseholdService).create(HOUSEHOLD);
      const warn = holdLines('warn', ['[HouseholdService]']);
      const memberships = tapReads(path => path === `users/${uid}/households`, 'refuse');

      const page = await open('/household', '.household-unavailable');
      expect(consoleLines(warn, '[HouseholdService] The memberships listener stopped').length)
        .withContext('warnings of the failed memberships read')
        .toBeGreaterThan(0);
      const retry = expectMembershipsUnavailable(page, 'common.retry');
      const heading = page.querySelector('app-household h1.page-title');
      expect(heading).withContext("the page's heading").not.toBeNull();

      memberships.mode = 'wait';
      const held = await pressAndReadTheHold(retry, () => harness?.detectChanges());

      expect(memberships.sdkOpens).withContext('memberships listeners opened on the SDK while the read is held').toBe(0);
      expect(retry?.isConnected).withContext('the Retry, gone with the notice').toBeFalse();
      expect(held).withContext(`focus while the read is out, and it is on ${focused()}`).toBe(heading);

      expect(memberships.answerWaiting()).withContext('held memberships reads the case let through to the emulator').toBe(1);
      await waitFor('the household the Retry brought', () => !!page.querySelector('.member-view #household-overview-title'));

      expect(await focusLandsOn(() => page.querySelector('#household-overview-title')))
        .withContext(`focus on the household's first heading, and it is on ${focused()}`)
        .toBeTrue();
      expect(page.textContent).withContext('the household the emulator answered with').toContain(HOUSEHOLD);
      expect(reload).withContext('reloads').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  it(
    "keeps focus on the transactions page's heading while the first page its Retry asked for again is out, held by a stand-in on getPage that failed it before, and hands it to the first row's menu button once the emulator answers",
    async () => {
      const { firestore, uid } = await bringOnline('list-hold');
      await seed(firestore, uid);
      const error = holdLines('error', ['[TransactionWindow]']);
      const reads = TestBed.inject(FirestoreService);
      const sdkPage = reads.getPage.bind(reads) as (...asked: unknown[]) => Promise<unknown>;
      let failing = true;
      let letThrough: () => void = () => undefined;
      const gate = new Promise<void>(resolve => (letThrough = resolve));
      let heldPages = 0;
      const pages = (spyOn(reads, 'getPage') as jasmine.Spy).and.callFake((...asked: unknown[]) => {
        if (failing) {
          return Promise.reject(Object.assign(new Error('The case failed this page'), { code: 'unavailable' }));
        }
        heldPages++;
        return gate.then(() => sdkPage(...asked));
      });

      const page = await open('/transactions', 'app-transaction-list .initial-error button.load-failed-landing');
      expect(pages).withContext('pages asked for, each failed by the stand-in').toHaveBeenCalled();
      expect(consoleLines(error, '[TransactionWindow] Initial page failed').length)
        .withContext("errors of the list's first page, which the stand-in failed")
        .toBe(1);
      const retry = page.querySelector<HTMLButtonElement>('app-transaction-list .initial-error button.load-failed-landing');
      expect(wordsOf(retry)).withContext("the failed row's button").toBe('common.retry');
      const heading = page.querySelector('h1.page-title');
      expect(heading).withContext("the page's heading").not.toBeNull();

      failing = false;
      const held = await pressAndReadTheHold(retry, () => harness?.detectChanges());

      expect(heldPages).withContext('pages the Retry asked for, held by the stand-in').toBeGreaterThan(0);
      expect(retry?.isConnected).withContext('the Retry, gone with the failed row').toBeFalse();
      expect(held).withContext(`focus while the page is out, and it is on ${focused()}`).toBe(heading);

      letThrough();
      const firstMenu = (): Element | null => {
        const first = page.querySelector('app-transaction-list [data-tx-id]')?.getAttribute('data-tx-id') ?? '';
        const buttons = Array.from(
          page.querySelectorAll(`[data-tx-id="${first}"] .action-btn, [data-tx-id="${first}"] .row-menu-btn`)
        );
        return buttons.find(button => button === document.activeElement) ?? buttons[0] ?? null;
      };
      await waitFor('the seeded rows, drawn', () => !!page.textContent?.includes('Failed read expense') && firstMenu() !== null);

      expect(await focusLandsOn(firstMenu))
        .withContext(`focus on the first row's menu button, and it is on ${focused()}`)
        .toBeTrue();
      expect(reload).withContext('reloads').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  /** Adds the recurring rule the forecast and the rules tab draw, due in three days. */
  async function addRule(firestore: Firestore, uid: string): Promise<void> {
    const due = Timestamp.fromDate(new Date(Date.now() + 3 * DAY_MS));
    const stamp = Timestamp.now();
    await addDoc(collection(firestore, `users/${uid}/recurring`), {
      userId: uid,
      name: RULE,
      type: 'expense',
      amount: 30,
      currency: 'USD',
      categoryId: 'food',
      description: RULE,
      frequency: { type: 'monthly', interval: 1 },
      startDate: due,
      nextOccurrence: due,
      isActive: true,
      createdAt: stamp,
      updatedAt: stamp
    });
  }

  /**
   * The four reads whose Retry was held to its hand-off in a host built for
   * its spec alone, each here in the page the app mounts it in (#710): the
   * collection the case refuses and then holds, the prefix and the read's
   * words its warning is printed with, the page and what marks its failed
   * state, the heading or header focus is held on, and where it lands once the
   * emulator answers.
   */
  const HELD_IN_THEIR_PAGES: readonly {
    name: string;
    collection: string;
    quiet: string;
    words: string;
    url: string;
    host: string;
    sentence: string;
    held: string;
    landing: string;
    shows: string;
  }[] = [
    {
      name: 'the goals tab',
      collection: 'goals',
      quiet: '[Goals]',
      words: 'goals',
      url: '/budgets?tab=goals',
      host: 'app-goals',
      sentence: 'goal.loadFailed',
      held: 'app-budgets h1.page-title',
      landing: 'app-goals .goals-grid button',
      shows: GOAL
    },
    {
      name: 'the recurring tab',
      collection: 'recurring',
      quiet: '[Recurring]',
      words: 'recurring rules',
      url: '/budgets?tab=recurring',
      host: 'app-recurring-transactions',
      sentence: 'settings.recurringLoadFailed',
      held: 'app-budgets h1.page-title',
      landing: 'app-recurring-transactions .recurring-grid .action-btn',
      shows: RULE
    },
    {
      name: 'the forecast',
      collection: 'recurring',
      quiet: '[Recurring]',
      words: 'recurring rules',
      url: '/reports?tab=forecast',
      host: 'app-forecast',
      sentence: 'reports.forecastLoadFailed',
      held: 'app-reports h1.page-title',
      landing: 'app-forecast .horizon-toggle .mat-button-toggle-checked button',
      shows: 'reports.forecastProjectedNet'
    },
    {
      name: "Settings' category manager",
      collection: 'categories',
      quiet: '[Categories]',
      words: 'categories',
      url: '/settings?panel=categories',
      host: 'app-category-manager',
      sentence: 'settings.categoriesLoadFailed',
      held: 'mat-expansion-panel.categories-panel mat-expansion-panel-header',
      landing: 'app-category-manager .categories-list button[aria-haspopup="menu"]',
      shows: 'categoryNames.food'
    }
  ];

  for (const read of HELD_IN_THEIR_PAGES) {
    it(
      `keeps focus on ${read.held} while the read ${read.name}'s Retry reopened is out, in the page the app mounts it in, and hands it to ${read.landing} once the emulator answers`,
      async () => {
        const { firestore, uid } = await bringOnline(`held-${read.collection}-${read.host.replace(/\W+/g, '-')}`);
        await seed(firestore, uid);
        await addRule(firestore, uid);
        const warn = holdLines('warn', [read.quiet]);
        const tap = tapReads(path => path === `users/${uid}/${read.collection}`, 'refuse');

        const page = await open(read.url, `${read.host} app-load-failed`);
        expect(consoleLines(warn, `${read.quiet} The ${read.words} read stopped`).length)
          .withContext(`warnings of the failed ${read.words} read`)
          .toBeGreaterThan(0);
        const retry = expectFailedState(page, read.host, read.sentence, 'common.retry');
        const held = page.querySelector(read.held);
        expect(held).withContext(`what focus is held on, ${read.held}`).not.toBeNull();

        tap.mode = 'wait';
        const stood = await pressAndReadTheHold(retry, () => harness?.detectChanges());

        expect(tap.sdkOpens).withContext('listeners opened on the SDK while the read is held').toBe(0);
        expect(retry?.isConnected).withContext('the Retry, gone with the failed state').toBeFalse();
        expect(stood).withContext(`focus while the read is out, and it is on ${focused()}`).toBe(held);

        expect(tap.answerWaiting()).withContext('held reads the case let through to the emulator').toBeGreaterThan(0);
        await waitFor(`${read.landing}, drawn`, () => !!page.querySelector(read.landing));

        expect(await focusLandsOn(() => page.querySelector(read.landing)))
          .withContext(`focus on ${read.landing}, and it is on ${focused()}`)
          .toBeTrue();
        expect(page.textContent).withContext('what the emulator answered with').toContain(read.shows);
        expect(reload).withContext('reloads').not.toHaveBeenCalled();
      },
      CASE_TIMEOUT
    );
  }

  it(
    "carries the rules' own permission-denied on a memberships index to the household page as the notice and a Retry, never the set-up form, for an account the auth double says is signed in",
    async () => {
      /**
       * The rules never refuse an owner their own index, so the emulator can
       * refuse only another account's, and the auth double names that account
       * as the one signed in: what this holds is the refusal's road from the
       * rules to the page. Whether the account is still signed in is asked of
       * the real AuthService elsewhere, in `routes-arrival.smoke.spec.ts`;
       * `household.service.spec.ts` asks it of a spy.
       */
      const stranger = `failed-reads-stranger-${Date.now()}`;
      const { uid } = await bringOnline('household-refused', stranger);
      expect(uid).withContext('the signed-in user, who is not the account the page reads').not.toBe(stranger);
      expect(TestBed.inject(AuthService).stillSignedInAs(stranger))
        .withContext('the auth double, of the account the page reads')
        .toBeTrue();
      const reads = TestBed.inject(FirestoreService);
      const refused = await firstLoad(stranger, 'households');
      expect(refused.stoppedWith)
        .withContext("the code the rules end a read of another account's memberships index with")
        .toBe('permission-denied');
      expect(refused.answers).withContext('answers before the refusal').toBe(0);

      const page = await open('/household', '.household-unavailable');

      expectMembershipsUnavailable(page, 'common.retry');
      expect(reads.clientGone()).withContext('clientGone, which a refusal says nothing of').toBeFalse();
      expect(reload).withContext('reloads').not.toHaveBeenCalled();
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
