/**
 * The route table's own promises, through the real routes and pages against
 * the emulators, each case on an account and a client of its own that
 * afterEach deletes (docs/testing.md, *Six connections to the emulator*).
 *
 * The sign-in guard runs on every move inside the shell, so a session that
 * ended while a page stayed open cannot reach the next one. Every shell
 * page's arrival writes its name into the tab's title as
 * `<page> · <app's name>`, says it once and puts focus on its heading, whose
 * words are the title's page part, in the reader's language and again after
 * a switch. Each data hub row that names a section lands on it, in view and
 * in focus, and Back returns to the hub: the location's back, with the
 * router listening to the location as the app's bootstrap has it listen,
 * since TestBed boots no app. A new account's first transaction
 * and first budget leave focus on what they added rather than on the page.
 * On a phone the header a scroll took off screen stays laid out under a
 * class of its own, comes back for keyboard focus inside it, and opens the
 * focused button's tooltip below the button once it rests (#620, #619).
 * The settings page stays open while its address moves between ?panel=
 * values, and opens the panel each names, Back's included.
 * A page opened from a scrolled one opens at the top of the content's own
 * scroller (#602), and the phone's drawer puts its first focus on the link
 * of the page it opened on, or on the sidebar's nav where no link owns the
 * page, marking none (#605). The add form, opened from its page and filled
 * by a scan that doubted the type, opens the flag's sentence when the
 * keyboard reaches the checked segment, and Escape closes the sentence and
 * not the form (#464). A share lost while its reader was signed out is said
 * once, on the first page after the sign-in (#697).
 *
 * The title and arrival cases, one walking the twelve pages in English and
 * one each in Japanese and in Traditional Chinese after a switch on the
 * dashboard, so none runs long without reporting, serve the real catalogs
 * through HttpTestingController, as do the case that types an API key on
 * /ai and the one that reads the type flag's sentence in the add form;
 * elsewhere no catalog is served, so every word read is its catalog key.
 * Each walk starts signed out on /login, on the real AuthService, and signs in
 * through the sign-in page's own button, so the first shell page is an
 * arrival too: only Google's popup, which cannot open under Karma, is stood
 * in for, by a custom-token sign-in of the same account against the
 * emulator, made as the service makes its own sign-ins (inside its
 * ownAccountChange, or its listener would take the change for another tab's
 * and reload the page), and the page's own move to /dashboard, the guard and
 * the service's account listener all run as they do in the app. Its harness
 * renders on every application tick, as the app's root does: the
 * page's own move is not the harness's, so nothing else would draw the shell
 * before the tick that runs the arrival's render hook.
 *
 * Every case but one runs with Material's motion off. Smart Search's See all
 * runs with it on: the arrival it holds meets a dialog whose exit is still
 * playing, and with motion off the dialog is gone before the page arrives
 * (#647).
 *
 * Runs only under the emulators: `npm run smoke`.
 */
import { Location } from '@angular/common';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MediaMatcher } from '@angular/cdk/layout';
import { type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NavigationStart, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog, MatDialogState } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signInWithCustomToken, signOut, Auth } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, Firestore, Timestamp } from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { BehaviorSubject } from 'rxjs';
import { routes } from './app.routes';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { AIStrategyService } from './core/services/ai-strategy.service';
import { ANNOUNCEMENT_GAP_MS, AnnouncerService } from './core/services/announcer.service';
import { provideAppRouting } from './core/services/app-title.strategy';
import { AuthService } from './core/services/auth.service';
import { CurrencyService } from './core/services/currency.service';
import { GroundingHistoryService } from './core/services/grounding-history.service';
import { HouseholdService } from './core/services/household.service';
import { InsightSnapshotService } from './core/services/insight-snapshot.service';
import { OfflineQueueProcessorService } from './core/services/offline-queue-processor.service';
import { PAGE_RELOAD } from './core/services/page-reload';
import { NotificationService } from './core/services/notification.service';
import { keptDeletesKey } from './core/services/pending-delete-store';
import { PendingDeleteService } from './core/services/pending-delete.service';
import { ReceiptAttemptService } from './core/services/receipt-attempt.service';
import { ShareIntakeService } from './core/services/share-intake.service';
import { STORED_DATA_KINDS } from './core/services/stored-data.service';
import { ShareStashStore } from './core/services/share-stash.store';
import { TagSuggestionService } from './core/services/tag-suggestion.service';
import { TransactionService } from './core/services/transaction.service';
import { type SupportedLocale, TranslationService } from './core/services/translation.service';
import {
  CATALOGS,
  FakeMediaMatcher,
  MockAuthService,
  closeEveryDialog,
  createMockUser,
  keepTheThemeWhereFound,
  holdKeyRead,
  pressKey,
  provideNoMotion,
  provideProviderStandIn,
  storeStandInKey
} from './core/services/testing';
import { ImportWizardComponent } from './features/ai/import/import-wizard/import-wizard.component';
import { TransactionFormComponent } from './features/transactions/transaction-form/transaction-form.component';
import { LOST_SHARE_STORAGE_KEY } from './core/utils/lost-share.utils';
import { DEFAULT_USER_PREFERENCES } from './models';
import { emulatorCustomToken } from './core/services/testing/emulator-custom-token';
import { silenceFirebaseWarnings } from './core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from './core/services/testing/provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

describe('the route table: the guard on every move, titles, arrivals and section links (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 60000;
  const WALK_TIMEOUT = 180000;
  /** Longer than Chrome runs a smooth scroll, so one begun when the keys came in has moved the page, and said so, by the time the scroll is read. */
  const SCROLL_SETTLE_MS = 800;

  /** The twelve shell pages and the catalog key of each one's name. */
  const SHELL_PAGES: readonly { url: string; key: string }[] = [
    { url: '/dashboard', key: 'dashboard.title' },
    { url: '/transactions', key: 'transactions.title' },
    { url: '/budgets', key: 'budget.title' },
    { url: '/reports', key: 'reports.title' },
    { url: '/settings', key: 'settings.title' },
    { url: '/ai', key: 'aiPage.title' },
    { url: '/about', key: 'about.title' },
    { url: '/data', key: 'data.title' },
    { url: '/household', key: 'household.title' },
    { url: '/search-history', key: 'aiSearch.historyPageTitle' },
    { url: '/import/file', key: 'import.title' },
    { url: '/import/history', key: 'import.history' }
  ];

  /** The three catalogs the arrival is walked in; English is the one signed in to, the others are switched to on the dashboard. */
  const WALK_LOCALES: readonly { locale: SupportedLocale; language: string }[] = [
    { locale: 'en', language: 'English' },
    { locale: 'ja', language: 'Japanese' },
    { locale: 'tc', language: 'Traditional Chinese' }
  ];

  /** The six data hub rows that name a section, and what each lands on. */
  const SECTION_LANDINGS: readonly { id: string; target: string }[] = [
    { id: 'securityEvents', target: '#security-activity-label' },
    { id: 'categoryMemory', target: '#category-memory-title' },
    { id: 'tagMemory', target: '#tag-memory-title' },
    { id: 'secrets', target: '#cloud-ai-providers-title' },
    { id: 'savedSearches', target: '.search-input' },
    { id: 'feedback', target: '.feedback-button' }
  ];

  /** The case's own client, deleted after it whether it passed or not. */
  let caseApp: FirebaseApp | undefined;
  /** The case's routed page, destroyed after it whether it passed or not. */
  let harness: RouterTestingHarness | undefined;
  /** The account the case signed in as, whose kept deletes afterEach clears from the device. */
  let caseAccount: string | undefined;
  /** The document's language and title as the case found them, which afterEach puts back. */
  let foundLang = '';
  let foundTitle = '';

  /** Renders, runs the render hooks a focus waits on, and polls `predicate` until it holds. */
  async function waitFor(
    label: string,
    predicate: () => boolean | Promise<boolean>,
    timeoutMs = 15000,
    found?: () => string
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      harness?.detectChanges();
      TestBed.tick();
      if (await predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}${found ? `; found ${found()}` : ''}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /**
   * Waits until `announce` has not been called for a stretch longer than
   * the live announcer's delay and the queue's gap together, rendering
   * and ticking all the while, so a second announcement fired a tick or a
   * turn after the first is counted.
   */
  async function settleAnnouncements(announce: jasmine.Spy, label: string): Promise<void> {
    const deadline = Date.now() + 10000;
    for (;;) {
      const before = announce.calls.count();
      const quietUntil = Date.now() + ANNOUNCEMENT_GAP_MS + 200;
      while (Date.now() < quietUntil) {
        harness?.detectChanges();
        TestBed.tick();
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      if (announce.calls.count() === before) return;
      if (Date.now() > deadline) throw new Error(`${label}: the announcer never went quiet`);
    }
  }

  const squeezed = (node: Element | null | undefined): string => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

  /** What holds focus, for a failure line. */
  function focused(): string {
    const active = document.activeElement;
    if (!active) return 'nothing';
    const id = active.id ? `#${active.id}` : '';
    const classes = typeof active.className === 'string' && active.className ? `.${active.className.trim().split(/\s+/).join('.')}` : '';
    return `<${active.tagName.toLowerCase()}${id}${classes}> "${squeezed(active).slice(0, 40)}"`;
  }

  /** The catalog's words for `key` in `locale`. */
  function catalogWords(locale: SupportedLocale, key: string): string {
    const words = key.split('.').reduce<unknown>(
      (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
      CATALOGS[locale]
    );
    if (typeof words !== 'string') throw new Error(`No ${locale} words for ${key}`);
    return words;
  }

  /** A client of the case's own against the emulators, signed in anonymously as an account that holds nothing. */
  async function bringOnline(name: string): Promise<{ auth: Auth; firestore: Firestore; storage: Storage; uid: string }> {
    const app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `routes-arrival-${name}-${Date.now()}`
    );
    caseApp = app;
    const auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    const storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    const uid = (await signInAnonymously(auth)).user.uid;
    caseAccount = uid;
    return { auth, firestore, storage, uid };
  }

  /**
   * A client of the case's own against the emulators, signed in by a custom
   * token as `uid` just long enough to store a profile with onboarding
   * complete, then signed out, so the case can sign the same account in again.
   */
  async function bringOnlineAs(uid: string): Promise<{ auth: Auth; firestore: Firestore; storage: Storage; uid: string }> {
    const app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `routes-arrival-${uid}`
    );
    caseApp = app;
    const auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    const storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    await signInWithCustomToken(auth, emulatorCustomToken(uid));
    caseAccount = uid;
    const now = Timestamp.now();
    await setDoc(doc(firestore, 'users', uid), {
      email: '',
      displayName: 'Arrival Test',
      createdAt: now,
      lastLoginAt: now,
      preferences: { ...DEFAULT_USER_PREFERENCES, language: 'en', onboardingCompleted: true }
    });
    await signOut(auth);
    return { auth, firestore, storage, uid };
  }

  /**
   * Sets the TestBed up over the case's client: the real routes with the
   * app's title strategy and page arrival, the app's dialog options, and,
   * unless the case brings the real AuthService, the mock user's id the
   * emulator uid with onboarding complete, so no welcome dialog opens over a
   * page and keeps focus from its heading. With `phone`, the breakpoints are
   * answered as a 320px window answers them, through the CDK's own observer.
   * `providers` are laid in last, for a case that brings the provider
   * stand-in (`provideProviderStandIn`).
   * With `motion`, Material and the CDK keep their animations, so a dialog
   * that closes stays open, on its way out, for as long as its exit plays.
   */
  function configure(
    client: { auth: Auth; firestore: Firestore; storage: Storage; uid: string },
    {
      realAuth = false,
      catalogs = false,
      phone = false,
      motion = false,
      providers = []
    }: { realAuth?: boolean; catalogs?: boolean; phone?: boolean; motion?: boolean; providers?: Provider[] } = {}
  ): void {
    const mockAuth = new MockAuthService();
    mockAuth.setMockUser(createMockUser(client.uid, {
      preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
    }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideAppRouting(),
        ...(motion ? [] : [provideNoMotion()]),
        provideHttpClient(),
        ...(catalogs ? [provideHttpClientTesting()] : []),
        provideAppDatepicker(),
        provideAppCharts(),
        provideAppDialogs(),
        { provide: Firestore, useValue: client.firestore },
        { provide: Auth, useValue: client.auth },
        { provide: Storage, useValue: client.storage },
        { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') },
        ...(realAuth ? [] : [{ provide: AuthService, useValue: mockAuth }]),
        ...(phone ? [{ provide: MediaMatcher, useValue: new FakeMediaMatcher(new BehaviorSubject<number>(320)) }] : []),
        ...providers
      ],
      teardown: { destroyAfterEach: false }
    });
  }

  /** Opens `url` and waits until its page has drawn `ready` with no spinner left. */
  async function open(url: string, ready: string): Promise<HTMLElement> {
    harness ??= await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const page = harness.routeNativeElement!;
    await waitFor(`${url}: ${ready}`, () => !!page.querySelector(ready) && !page.querySelector('app-loading-spinner'));
    return page;
  }

  /** Sets a text or number input's value as typing does. */
  function typeInto(input: HTMLInputElement | null | undefined, text: string): void {
    if (!input) throw new Error(`No input to type ${text} into`);
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
  }

  /** Picks the first option of the mat-select `formControlName` names in `form`. */
  async function pickFirst(form: HTMLElement, formControlName: string): Promise<void> {
    const trigger = form.querySelector<HTMLElement>(`mat-select[formcontrolname="${formControlName}"] .mat-mdc-select-trigger`);
    if (!trigger) throw new Error(`No ${formControlName} select in the form`);
    trigger.click();
    await waitFor(`the ${formControlName} options`, () => !!document.querySelector('.mat-mdc-select-panel mat-option'));
    document.querySelector<HTMLElement>('.mat-mdc-select-panel mat-option')!.click();
    await waitFor(`the ${formControlName} options, closed`, () => !document.querySelector('.mat-mdc-select-panel mat-option'));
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

  beforeEach(() => {
    foundLang = document.documentElement.lang;
    foundTitle = document.title;
  });

  afterEach(async () => {
    const app = caseApp;
    const page = harness;
    const account = caseAccount;
    caseApp = undefined;
    harness = undefined;
    caseAccount = undefined;
    try {
      if (page) {
        if (TestBed.inject(MatDialog).openDialogs.length > 0) await closeEveryDialog();
        await TestBed.inject(PendingDeleteService).flushBeforeSignOut();
        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        await new Promise(resolve => setTimeout(resolve, 500));
        page.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    } finally {
      if (app) await deleteApp(app).catch(() => undefined);
      if (account) localStorage.removeItem(keptDeletesKey(account));
      sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY);
      document.documentElement.lang = foundLang;
      document.title = foundTitle;
      await new Promise(resolve => setTimeout(resolve));
    }
  }, 20000);

  it(
    'sends a move to /budgets after a sign-out on /dashboard to /login, through the real AuthService',
    async () => {
      const client = await bringOnline('guard');
      const now = Timestamp.now();
      await setDoc(doc(client.firestore, 'users', client.uid), {
        email: '',
        displayName: 'Guard Test',
        createdAt: now,
        lastLoginAt: now,
        preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
      });
      configure(client, { realAuth: true });

      const authService = TestBed.inject(AuthService);
      await waitFor('the session to settle on the stored profile', () => !authService.isLoading() && authService.isAuthenticated());
      const router = TestBed.inject(Router);
      await open('/dashboard', 'app-dashboard');
      expect(router.url).withContext('the page signed in').toBe('/dashboard');

      await waitFor("the dashboard's month snapshots, written before the session ends", () => !TestBed.inject(InsightSnapshotService).isGenerating());
      await authService.signOut();
      await waitFor('the session, ended', () => !authService.isAuthenticated() && !authService.isLoading());
      expect(router.url).withContext('the page a sign-out leaves open, which nothing moves by itself').toBe('/dashboard');

      await harness!.navigateByUrl('/budgets');
      await waitFor('the move to /budgets, sent to /login', () => router.url === '/login', 10000, () => `router at ${router.url}`);
      expect(router.url).withContext('where the move to /budgets ended').toBe('/login');
      expect(harness!.routeNativeElement?.querySelector('app-budgets') ?? null)
        .withContext('the budgets page, drawn for a signed-out reader')
        .toBeNull();
    },
    CASE_TIMEOUT
  );

  it(
    'never says the households could not be loaded across a sign-out on /household, through the real AuthService',
    async () => {
      const client = await bringOnline('household-sign-out');
      const now = Timestamp.now();
      await setDoc(doc(client.firestore, 'users', client.uid), {
        email: '',
        displayName: 'Sign-out Test',
        createdAt: now,
        lastLoginAt: now,
        preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
      });
      configure(client, { realAuth: true });

      const authService = TestBed.inject(AuthService);
      await waitFor('the session to settle on the stored profile', () => !authService.isLoading() && authService.isAuthenticated());
      const household = TestBed.inject(HouseholdService);
      const page = await open('/household', 'app-household-setup');
      expect(household.status()).withContext('the memberships, answered for an account in no household').toBe('none');

      const asked = spyOn(authService, 'stillSignedInAs').and.callThrough();
      const listener = household as unknown as { indexListenerFailed(error: unknown): void };
      const ended = listener.indexListenerFailed.bind(household);
      const failedAfterAnEnding: boolean[] = [];
      spyOn(listener, 'indexListenerFailed').and.callFake((error: unknown) => {
        ended(error);
        failedAfterAnEnding.push(household.membershipsFailed());
      });
      let rowDrawn = false;
      const drawn = new MutationObserver(() => {
        rowDrawn ||= !!page.querySelector('.household-unavailable');
      });
      drawn.observe(page, { childList: true, subtree: true });

      try {
        await authService.signOut();
        await waitFor('the session, ended', () => !authService.isAuthenticated() && !authService.isLoading());
        await waitFor(
          'the memberships of nobody, once the listeners have left the account',
          () => household.status() === 'none' && !page.querySelector('app-loading-spinner')
        );
        await new Promise(resolve => setTimeout(resolve, 1000));
        harness!.detectChanges();
        TestBed.tick();
        drawn.takeRecords();
        rowDrawn ||= !!page.querySelector('.household-unavailable');
      } finally {
        drawn.disconnect();
      }

      expect(failedAfterAnEnding.filter(failed => failed))
        .withContext('memberships listeners whose ending across the sign-out read as a failed read')
        .toEqual([]);
      expect(asked.calls.all().filter(call => call.returnValue))
        .withContext('answers that the account was still signed in, given once it had signed out')
        .toEqual([]);
      expect(household.membershipsFailed()).withContext('the memberships read, once things settle').toBeFalse();
      expect(rowDrawn).withContext('the notice that the households could not be loaded, drawn at any moment').toBeFalse();
      expect(page.querySelector('.household-unavailable')).withContext('the notice, once things settle').toBeNull();
    },
    CASE_TIMEOUT
  );

  it(
    'says a share lost while signed out once, on the first page after the sign-in, and not again on a move or Back',
    async () => {
      const uid = `routes-arrival-lost-share-${Date.now()}`;
      const client = await bringOnlineAs(uid);
      sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY);
      configure(client, { realAuth: true });
      TestBed.inject(ShareIntakeService);
      const authService = TestBed.inject(AuthService);
      await waitFor('the signed-out session to settle', () => !authService.isLoading() && !authService.isAuthenticated());
      const error = spyOn(TestBed.inject(NotificationService), 'error').and.callThrough();
      const said = () => error.calls.allArgs().filter(([message]) => message === 'import.shareLost').length;
      const router = TestBed.inject(Router);
      const location = TestBed.inject(Location);
      router.setUpLocationChangeListener();

      harness = await RouterTestingHarness.create();
      harness.fixture.autoDetectChanges();
      location.replaceState('/import/file?source=share&error=1');
      await harness.navigateByUrl('/import/file?source=share&error=1');
      const signIn = (): HTMLButtonElement | null => harness?.routeNativeElement?.querySelector<HTMLButtonElement>('button.google-btn') ?? null;
      await waitFor('the lost share, sent to /login', () => router.url === '/login' && !!signIn(), 15000, () => `router at ${router.url}`);
      expect(said()).withContext('on the sign-in page').toBe(0);

      spyOn(authService, 'signInWithGoogle').and.callFake(async () => {
        await authService['ownAccountChange'](() => signInWithCustomToken(client.auth, emulatorCustomToken(uid)));
        await waitFor('the session, signed in on the stored profile', () => !authService.isLoading() && authService.currentUser()?.id === uid);
        return authService.currentUser()!;
      });
      signIn()!.click();
      await waitFor('the dashboard, reached by the sign-in', () => router.url === '/dashboard', 15000, () => `router at ${router.url}`);
      await waitFor(
        'the lost share, said on the dashboard',
        () => (document.querySelector('.snackbar-error')?.textContent ?? '').includes('import.shareLost')
      );
      expect(said()).withContext('on the first page').toBe(1);
      expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).withContext('the note, which a reload would read').toBeNull();

      await harness.navigateByUrl('/budgets');
      location.back();
      await waitFor('Back, on the dashboard', () => router.url === '/dashboard', 15000, () => `router at ${router.url}`);
      expect(said()).withContext('after a move and Back').toBe(1);

      const met: string[] = [];
      const popped = location.subscribe(event => met.push(event.url ?? ''));
      for (let steps = 6; steps > 0 && met.length === 0; steps -= 1) location.historyGo(-steps);
      expect(met.length).withContext('the first entry, reached').toBe(1);
      expect(met[0]).withContext("the first entry, once the lost share's own").not.toContain('error=1');
      await new Promise(resolve => setTimeout(resolve, 500));
      popped.unsubscribe();
      expect(said()).withContext('after Back to the first entry').toBe(1);
      TestBed.inject(MatSnackBar).dismiss();
    },
    CASE_TIMEOUT
  );

  for (const { locale, language } of WALK_LOCALES) {
    it(
      locale === 'en'
        ? 'titles, announces and focuses the heading of each of the twelve shell pages on arrival in English, the first reached by signing in on /login'
        : `titles, announces and focuses the heading of each of the twelve shell pages on arrival in ${language}, after a switch on the dashboard reached by signing in on /login retitles it with no navigation`,
      async () => {
        const uid = `routes-arrival-walk-${locale}-${Date.now()}`;
        const client = await bringOnlineAs(uid);
        configure(client, { realAuth: true, catalogs: true });
        const http = TestBed.inject(HttpTestingController);
        const translation = TestBed.inject(TranslationService);
        const loadingEnglish = translation.setLocale('en');
        http.expectOne('/assets/i18n/en.json').flush(CATALOGS.en);
        await loadingEnglish;
        const authService = TestBed.inject(AuthService);
        await waitFor('the signed-out session to settle', () => !authService.isLoading() && !authService.isAuthenticated());
        const announce = spyOn(TestBed.inject(AnnouncerService), 'announce').and.callThrough();
        const router = TestBed.inject(Router);

        const headings = (): HTMLElement[] =>
          Array.from(harness?.routeNativeElement?.querySelectorAll<HTMLElement>('h1.page-title') ?? []);

        /** The checks every arrival gets: one heading, focused, its first span the title's page part and the announced name, said once. */
        async function expectArrival(url: string, key: string, locale: SupportedLocale): Promise<void> {
          await waitFor(
            `${url} (${locale}): its heading drawn and focused`,
            () => router.url === url && headings().length === 1 && document.activeElement === headings()[0],
            15000,
            () => `router at ${router.url}, ${headings().length} headings, focus on ${focused()}`
          );
          const name = squeezed(headings()[0].querySelector('span'));
          expect(name).withContext(`${url} (${locale}): the heading's first span`).toBe(catalogWords(locale, key));
          expect(document.title)
            .withContext(`${url} (${locale}): the tab's title, its page part the heading's first span`)
            .toBe(`${name} · ${catalogWords(locale, 'app.title')}`);
          await settleAnnouncements(announce, `${url} (${locale})`);
          expect(announce)
            .withContext(`${url} (${locale}): the page's name, said on arrival`)
            .toHaveBeenCalledWith(name, 'polite', 'queue');
          const said = announce.calls.allArgs().filter(args => args[0] === name).length;
          if (said !== 1) throw new Error(`${url} (${locale}): its name was said ${said} times, counted once the announcer is quiet; expected once`);
          expect(document.activeElement).withContext(`${url} (${locale}): focus, still on the heading once things settle`).toBe(headings()[0]);
        }

        async function arriveAt(url: string, key: string, locale: SupportedLocale): Promise<void> {
          announce.calls.reset();
          await harness!.navigateByUrl(url);
          await expectArrival(url, key, locale);
        }

        harness = await RouterTestingHarness.create();
        harness.fixture.autoDetectChanges();
        await harness.navigateByUrl('/login');
        const signIn = (): HTMLButtonElement | null => harness?.routeNativeElement?.querySelector<HTMLButtonElement>('button.google-btn') ?? null;
        await waitFor('/login: the sign-in page, drawn for a signed-out reader', () => router.url === '/login' && !!signIn(), 15000, () => `router at ${router.url}`);
        expect(document.title).withContext("the sign-in page's title").toBe(`${catalogWords('en', 'auth.pageTitle')} · ${catalogWords('en', 'app.title')}`);
        await settleAnnouncements(announce, '/login');
        expect(announce).withContext("the first page's name, not said on the app's first load, read once the announcer is quiet").not.toHaveBeenCalled();

        spyOn(authService, 'signInWithGoogle').and.callFake(async () => {
          await authService['ownAccountChange'](() => signInWithCustomToken(client.auth, emulatorCustomToken(uid)));
          await waitFor('the session, signed in on the stored profile', () => !authService.isLoading() && authService.currentUser()?.id === uid);
          return authService.currentUser()!;
        });
        announce.calls.reset();
        signIn()!.click();
        await expectArrival(SHELL_PAGES[0].url, SHELL_PAGES[0].key, 'en');

        if (locale === 'en') {
          for (const { url, key } of SHELL_PAGES.slice(1)) {
            await arriveAt(url, key, 'en');
          }
          return;
        }

        const switching = translation.setLocale(locale);
        http.expectOne(`/assets/i18n/${locale}.json`).flush(CATALOGS[locale]);
        await switching;
        const dashboardSwitched = catalogWords(locale, 'dashboard.title');
        expect(dashboardSwitched)
          .withContext(`the dashboard's name in ${language}, against its name in English`)
          .not.toBe(catalogWords('en', 'dashboard.title'));
        await waitFor(
          `the dashboard's title in ${language}, with no navigation`,
          () => document.title === `${dashboardSwitched} · ${catalogWords(locale, 'app.title')}`,
          5000,
          () => `"${document.title}"`
        );
        await waitFor(`the dashboard's heading in ${language}`, () => squeezed(headings()[0]?.querySelector('span')) === dashboardSwitched);
        expect(router.url).withContext('the page the switch found').toBe('/dashboard');

        for (const { url, key } of [...SHELL_PAGES.slice(1), SHELL_PAGES[0]]) {
          await arriveAt(url, key, locale);
        }
      },
      WALK_TIMEOUT
    );
  }

  it(
    "puts focus on the saved answers' heading and says the page's name once after Smart Search's See all, pressed with motion on, closes the dialog and moves to /search-history while the dialog's exit still plays",
    async () => {
      const client = await bringOnline('see-all');
      const asked = Timestamp.fromMillis(Date.UTC(2026, 8, 2, 12));
      await setDoc(doc(client.firestore, `users/${client.uid}/searchAnswers/ans-1`), {
        userId: client.uid,
        schemaVersion: 2,
        kind: 'aggregate',
        query: 'how much on food in august',
        operation: 'sum',
        limit: 3,
        scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
        baseCurrency: 'USD',
        value: 80,
        currency: 'USD',
        transactionCount: 1,
        computedAt: asked,
        lastUsedAt: asked
      });
      configure(client, { motion: true });
      const router = TestBed.inject(Router);
      const dialogs = TestBed.inject(MatDialog);
      const announce = spyOn(TestBed.inject(AnnouncerService), 'announce').and.callThrough();
      await open('/dashboard', 'app-dashboard');
      harness!.fixture.autoDetectChanges();

      const opener = document.querySelector<HTMLButtonElement>('app-header [aria-label="aiSearch.title"]');
      expect(opener).withContext("the header's Smart Search button").not.toBeNull();
      if (!opener) return;
      let entered = false;
      const opened = dialogs.afterOpened.subscribe(ref => ref.afterOpened().subscribe(() => (entered = true)));
      opener.focus();
      opener.click();
      const seeAll = (): HTMLButtonElement | null =>
        document.querySelector<HTMLButtonElement>('mat-dialog-container button.history-see-all');
      await waitFor(
        'Smart Search, its entrance ended, with focus inside it and See all over the stored answer',
        () => entered && !!seeAll() && !!document.activeElement?.closest('mat-dialog-container'),
        15000,
        () => `entrance ${entered ? 'ended' : 'playing'}, See all ${seeAll() ? 'drawn' : 'absent'}, focus on ${focused()}`
      );
      opened.unsubscribe();

      announce.calls.reset();
      seeAll()!.focus();
      seeAll()!.click();
      expect(dialogs.openDialogs.map(ref => ref.getState()))
        .withContext('the dialog right after See all, on its way out and not yet gone')
        .toEqual([MatDialogState.CLOSING]);
      expect(document.querySelector('mat-dialog-container')).withContext('the closing dialog, still drawn').not.toBeNull();

      const heading = (): HTMLElement | null => harness?.routeNativeElement?.querySelector<HTMLElement>('h1.page-title') ?? null;
      await waitFor(
        'the saved answers page drawn and the dialog gone',
        () =>
          router.url === '/search-history' &&
          !!heading() &&
          dialogs.openDialogs.length === 0 &&
          !document.querySelector('mat-dialog-container'),
        15000,
        () => `router at ${router.url}, ${dialogs.openDialogs.length} dialogs open`
      );
      expect(router.url).withContext('where See all ended').toBe('/search-history');
      await waitFor(
        "focus on the page's heading once the dialog has closed",
        () => document.activeElement === heading(),
        5000,
        () => `focus on ${focused()}`
      );
      await settleAnnouncements(announce, '/search-history');
      const name = 'aiSearch.historyPageTitle';
      expect(announce.calls.allArgs().filter(args => args[0] === name))
        .withContext("the page's name, said once, counted once the announcer is quiet")
        .toEqual([[name, 'polite', 'queue']]);
      expect(document.activeElement === opener).withContext(`focus, given back to the dialog's opener: ${focused()}`).toBeFalse();
      expect(document.activeElement).withContext(`focus, still on the heading once things settle: ${focused()}`).toBe(heading());
    },
    CASE_TIMEOUT
  );

  it(
    'opens the panel each address names as /settings moves from ?panel=categories to ?panel=dashboard under the open page, and Back opens a Categories the reader had closed',
    async () => {
      configure(await bringOnline('settings-panel'));
      const router = TestBed.inject(Router);
      const shell = await open('/settings?panel=categories', 'app-settings .categories-panel');
      const settings = shell.querySelector('app-settings');
      const PANELS = {
        preferences: 'mat-expansion-panel:not(.dashboard-panel):not(.categories-panel)',
        dashboard: '.dashboard-panel',
        categories: '.categories-panel'
      } as const;
      const header = (panel: keyof typeof PANELS): HTMLElement | null =>
        shell.querySelector<HTMLElement>(`app-settings .settings-accordion > ${PANELS[panel]} > mat-expansion-panel-header`);
      const openPanels = (): string[] =>
        (Object.keys(PANELS) as (keyof typeof PANELS)[]).filter(panel => header(panel)?.getAttribute('aria-expanded') === 'true');
      const settle = async (label: string, expected: string[]): Promise<void> => {
        await waitFor(label, () => openPanels().join() === expected.join(), 5000).catch(() => undefined);
        expect(openPanels()).withContext(`${label}, at ${router.url}: the panels whose header reads expanded`).toEqual(expected);
      };
      expect(Object.keys(PANELS).filter(panel => !header(panel as keyof typeof PANELS)))
        .withContext('panels with no header found')
        .toEqual([]);
      await settle('the arrival', ['categories']);

      router.setUpLocationChangeListener();
      await harness!.navigateByUrl('/settings?panel=dashboard');
      await settle('the move to the other panel, the first left as it was', ['dashboard', 'categories']);

      header('categories')!.click();
      await settle('Categories closed by hand', ['dashboard']);

      TestBed.inject(Location).back();
      await waitFor('Back, to the first address', () => router.url === '/settings?panel=categories', 15000, () => `router at ${router.url}`);
      await settle('Back', ['dashboard', 'categories']);
      expect(shell.querySelector('app-settings'))
        .withContext('the settings page, the one first opened, so no arrival set its panels again')
        .toBe(settings);
    },
    CASE_TIMEOUT
  );

  it(
    "writes a key typed on /ai's Gemini card to the account's provider secrets and says once that it was saved, then deletes it by the card's remove button and says once that it was removed",
    async () => {
      const client = await bringOnline('ai-key');
      configure(client, { catalogs: true });
      const loading = TestBed.inject(TranslationService).setLocale('en');
      TestBed.inject(HttpTestingController).expectOne('/assets/i18n/en.json').flush(CATALOGS.en);
      await loading;
      const notifications = TestBed.inject(NotificationService);
      const success = spyOn(notifications, 'success').and.callThrough();
      const error = spyOn(notifications, 'error').and.callThrough();
      const KEY = 'AIza-routes-arrival-smoke-key';
      const said = (key: string): string => catalogWords('en', key).replace('{{provider}}', 'Gemini');
      const stored = async (): Promise<Record<string, unknown> | undefined> =>
        (await getDoc(doc(client.firestore, `users/${client.uid}/secrets/providers`))).data();
      const notices = (): string[] =>
        Array.from(document.querySelectorAll('.mat-mdc-snack-bar-container .mat-mdc-simple-snack-bar > .mat-mdc-snack-bar-label')).map(squeezed);

      const page = await open('/ai', 'input[placeholder="AIza..."]');
      const field = page.querySelector<HTMLInputElement>('input[placeholder="AIza..."]')!;
      const card = field.closest<HTMLElement>('mat-card')!;
      const connect = (): HTMLButtonElement | null =>
        page.querySelector<HTMLButtonElement>('button[aria-describedby="openrouter-connect-hint"]');
      await waitFor("the stored keys loaded, OpenRouter's connect enabled by them", () => connect()?.disabled === false);
      expect(field.value).withContext("the Gemini field of an account that stores no key").toBe('');
      expect(await stored()).withContext('the provider secrets of an account that stores no key').toBeUndefined();

      field.focus();
      typeInto(field, KEY);
      await waitFor('the typed key, stored', async () => (await stored())?.['gemini'] === KEY);
      await waitFor('the saved notice, shown', () => notices().includes(said('aiPage.keySaved')), 10000, () => `notices ${JSON.stringify(notices())}`);
      expect((await stored())?.['gemini']).withContext("the provider secrets' Gemini key after the blur").toBe(KEY);
      expect(notices()).withContext('the notices in the page after the blur').toEqual([said('aiPage.keySaved')]);
      expect(success.calls.allArgs().map(args => args[0])).withContext('the notices raised by the blur').toEqual([said('aiPage.keySaved')]);

      const remove = card.querySelector<HTMLButtonElement>('mat-form-field button[matSuffix]');
      expect(remove?.getAttribute('aria-label')).withContext("the card's remove button, by its name").toBe(
        catalogWords('en', 'settings.removeApiKey').replace('{{provider}}', 'Gemini')
      );
      if (!remove) return;
      success.calls.reset();
      remove.focus();
      remove.click();
      await waitFor('the key, deleted from the stored secrets', async () => {
        const secrets = await stored();
        return !!secrets && !('gemini' in secrets);
      });
      await waitFor('the removed notice, shown in place of the saved one', () => notices().includes(said('aiPage.keyRemoved')), 10000, () => `notices ${JSON.stringify(notices())}`);
      expect(Object.keys((await stored()) ?? {})).withContext('the fields of the provider secrets after the remove').not.toContain('gemini');
      expect(notices()).withContext('the notices in the page after the remove').toEqual([said('aiPage.keyRemoved')]);
      expect(success.calls.allArgs().map(args => args[0])).withContext('the notices raised by the remove').toEqual([said('aiPage.keyRemoved')]);
      expect(field.value).withContext('the Gemini field after the remove').toBe('');
      expect(error).withContext('failure notices').not.toHaveBeenCalled();
    },
    CASE_TIMEOUT
  );

  for (const { id, target } of SECTION_LANDINGS) {
    const kind = STORED_DATA_KINDS.find(candidate => candidate.id === id);

    it(
      `lands the data hub's ${id} row on its section, in view and in focus, and Back returns to /data`,
      async () => {
        if (!kind?.queryParams?.['section']) throw new Error(`No data hub row ${id} naming a section`);
        configure(await bringOnline(`section-${id}`));
        const router = TestBed.inject(Router);
        const hub = await open('/data', 'a.kind-link');
        const href = router.serializeUrl(router.createUrlTree([kind.route], { queryParams: kind.queryParams }));
        const link = hub.querySelector<HTMLAnchorElement>(`a.kind-link[href="${href}"]`);
        expect(link).withContext(`the ${id} row's link to ${href}`).not.toBeNull();
        if (!link) return;

        link.focus();
        link.click();
        await waitFor(`the move to ${href}`, () => router.url === href, 15000, () => `router at ${router.url}`);
        expect(router.url).withContext("the address, carrying the row's section").toBe(href);

        const landing = (): HTMLElement | null => harness?.routeNativeElement?.querySelector<HTMLElement>(target) ?? null;
        await waitFor(`${target}, focused`, () => !!landing() && document.activeElement === landing(), 20000, () => `focus on ${focused()}`);

        const shell = harness!.routeNativeElement!;
        const container = shell.querySelector<HTMLElement>('.main-container');
        const header = shell.querySelector<HTMLElement>('app-header');
        expect(container).withContext('the scroll container').not.toBeNull();
        if (!container) return;
        const geometry = (): { top: number; floor: number; bottom: number } => {
          const box = container.getBoundingClientRect();
          const headerBottom = header?.getBoundingClientRect().bottom ?? box.top;
          return { top: landing()!.getBoundingClientRect().top, floor: Math.max(box.top, headerBottom), bottom: box.bottom };
        };
        const where = (): string => {
          const { top, floor, bottom } = geometry();
          return `top ${top}, visible from ${floor} to ${bottom}, scrolled ${container.scrollTop}`;
        };
        await waitFor(
          `${target}, inside the scroll container's view below the header`,
          () => {
            const { top, floor, bottom } = geometry();
            return top >= floor - 1 && top < bottom;
          },
          5000,
          where
        );
        const { top, floor, bottom } = geometry();
        expect(top).withContext(`${target}'s top against the header's bottom: ${where()}`).toBeGreaterThanOrEqual(floor - 1);
        expect(top).withContext(`${target}'s top against the container's bottom: ${where()}`).toBeLessThan(bottom);
        expect(document.activeElement).withContext(`focus once in view: ${focused()}`).toBe(landing());

        router.setUpLocationChangeListener();
        TestBed.inject(Location).back();
        await waitFor('Back, to /data', () => router.url === '/data' && !!harness?.routeNativeElement?.querySelector('app-data-hub a.kind-link'), 15000, () => `router at ${router.url}`);
        expect(router.url).withContext('where Back ended').toBe('/data');
      },
      CASE_TIMEOUT
    );
  }

  it(
    "leaves focus on a new account's first transaction, added from the dashboard's empty state, and on its first budget's menu",
    async () => {
      configure(await bringOnline('first-adds'));
      const router = TestBed.inject(Router);
      const dashboard = await open('/dashboard', 'app-recent-transactions app-empty-state button');
      const addFirst = dashboard.querySelector<HTMLButtonElement>('app-recent-transactions app-empty-state button')!;
      expect(squeezed(addFirst)).withContext("the empty state's action").toContain('transactions.addTransaction');

      addFirst.focus();
      addFirst.click();
      await waitFor('the move to the add form', () => router.url.startsWith('/transactions'), 15000, () => `router at ${router.url}`);
      const txForm = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-transaction-form');
      const txSubmit = (): HTMLButtonElement | null => txForm()?.querySelector<HTMLButtonElement>('button.submit-button') ?? null;
      await waitFor('the add form, open', () => !!txSubmit());
      const form = txForm()!;
      typeInto(form.querySelector<HTMLInputElement>('input[formcontrolname="amount"]'), '6.4');
      typeInto(form.querySelector<HTMLInputElement>('input[formcontrolname="description"]'), 'Corner Bakery');
      await pickFirst(form, 'categoryId');
      await waitFor('the add form valid, its submit enabled', () => txSubmit()?.disabled === false);
      txSubmit()!.click();

      const page = harness!.routeNativeElement!;
      const rows = (): Element[] => Array.from(page.querySelectorAll('app-transaction-list [data-tx-id]'));
      await waitFor(
        'the form closed and the new row listed',
        () => !document.querySelector('mat-dialog-container') && rows().length === 1,
        15000,
        () => `${rows().length} rows, dialog ${document.querySelector('mat-dialog-container') ? 'open' : 'closed'}`
      );
      const row = rows()[0];
      expect(squeezed(row)).withContext('the new row, holding the description typed').toContain('Corner Bakery');
      const newRowMenu = (): HTMLElement | null =>
        row.querySelector<HTMLElement>('.row-menu-btn') ?? row.querySelector<HTMLElement>('.action-btn');
      await waitFor(
        "focus on the new row's menu button",
        () => !!newRowMenu() && document.activeElement === newRowMenu(),
        10000,
        () => `focus on ${focused()}`
      );
      expect(document.activeElement).withContext('focus after the first add').not.toBe(document.body);
      expect(document.activeElement)
        .withContext(`the menu button of the row that holds Corner Bakery, its phone row's .row-menu-btn or its table row's .action-btn; focus on ${focused()}`)
        .toBe(newRowMenu());
      expect(document.activeElement?.closest('[data-tx-id]')?.textContent ?? '').withContext('the focused menu\'s row').toContain('Corner Bakery');

      const budgets = await open('/budgets', 'app-budgets .mat-mdc-tab-body-active app-empty-state button');
      const createFirst = budgets.querySelector<HTMLButtonElement>('app-budgets .mat-mdc-tab-body-active app-empty-state button')!;
      createFirst.focus();
      createFirst.click();
      const budgetForm = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-budget-form');
      const budgetSubmit = (): HTMLButtonElement | null =>
        budgetForm()?.querySelector<HTMLButtonElement>('mat-dialog-actions button[type="submit"]') ?? null;
      await waitFor('the budget form, open', () => !!budgetSubmit());
      const bForm = budgetForm()!;
      typeInto(bForm.querySelector<HTMLInputElement>('input[formcontrolname="name"]'), 'Groceries');
      await pickFirst(bForm, 'categoryId');
      typeInto(bForm.querySelector<HTMLInputElement>('input[formcontrolname="amount"]'), '120');
      await waitFor('the budget form valid, its submit enabled', () => budgetSubmit()?.disabled === false);
      budgetSubmit()!.click();

      const menu = (): HTMLElement | null => budgets.querySelector<HTMLElement>('.budget-grid .menu-btn');
      await waitFor('the form closed and the new budget drawn', () => !document.querySelector('mat-dialog-container') && !!menu());
      await waitFor("focus on the new budget's menu", () => document.activeElement === menu(), 10000, () => `focus on ${focused()}`);
      expect(document.activeElement).withContext('focus after the first budget').toBe(menu());
    },
    CASE_TIMEOUT
  );

  for (const locale of ['en', 'ja'] as const) {
    it(
      locale === 'ja'
        ? "balances the lines of the arrived page's heading in Japanese, so no character is left alone on a line"
        : "leaves the arrived page's heading to the default wrap in English",
      async () => {
        configure(await bringOnline(`heading-wrap-${locale}`), { catalogs: true });
        const loading = TestBed.inject(TranslationService).setLocale(locale);
        TestBed.inject(HttpTestingController).expectOne(`/assets/i18n/${locale}.json`).flush(CATALOGS[locale]);
        await loading;
        expect(document.documentElement.lang).toBe(locale);

        const page = await open('/about', 'h1.page-title');
        const heading = page.querySelector<HTMLElement>('h1.page-title')!;
        const lines = heading.querySelector<HTMLElement>('span') ?? heading;
        const wrap = (el: HTMLElement): [string, string] => {
          const style = getComputedStyle(el);
          return [style.textWrapMode, style.textWrapStyle];
        };
        const expected = ['wrap', locale === 'ja' ? 'balance' : 'auto'];
        expect(wrap(heading)).withContext(`the h1's computed text-wrap-mode and text-wrap-style in ${locale}`).toEqual(expected);
        expect(wrap(lines))
          .withContext(`the computed text-wrap-mode and text-wrap-style of the span that holds the heading's lines in ${locale}`)
          .toEqual(expected);
      },
      CASE_TIMEOUT
    );
  }

  it(
    "keeps the phone header laid out under a class of its own once a scroll of /data takes it off screen, brings it back for keyboard focus on each of its three tooltipped buttons with the page still scrolled, and opens that button's tooltip below it only once the header rests, the button answering a hit test at its centre",
    async () => {
      configure(await bringOnline('phone-header'), { phone: true });
      await open('/data', 'a.kind-link');
      harness!.fixture.autoDetectChanges();
      const header = document.querySelector<HTMLElement>('app-header')!;
      const scroller = document.querySelector<HTMLElement>('.main-container')!;
      const TOOLTIPPED = [
        ['Toggle sidebar', '.menu-button', 'common.toggleSidebar'],
        ['Command Palette', '.palette-button', 'palette.title'],
        ['Smart Search', '[aria-label="aiSearch.title"]', 'aiSearch.title']
      ] as const;
      const STEP = 120;
      const buttons = TOOLTIPPED.map(([, selector]) => header.querySelector<HTMLElement>(selector));
      const surfaces = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-tooltip-surface'));
      const held = (): boolean[] => buttons.map(button => !!button?.classList.contains('mat-mdc-tooltip-disabled'));
      const state = (): string =>
        `header ${header.getBoundingClientRect().top} to ${header.getBoundingClientRect().bottom}, class ${header.className}, page scrolled ${scroller.scrollTop}, tooltips ${surfaces().length}, held ${held().join(' ')}`;
      let down = 0;
      const scrollAway = async (label: string): Promise<void> => {
        down += STEP;
        scroller.scrollTop = down;
        await waitFor(
          `${label}: the header off screen, its slide ended and no tooltip left`,
          () => header.classList.contains('scrolled-away') && header.getBoundingClientRect().bottom <= 0 && surfaces().length === 0,
          15000,
          state
        );
      };

      expect(buttons.every(button => button !== null)).withContext("the header's three tooltipped buttons").toBeTrue();
      expect(document.body.classList.contains('bottom-nav-shown')).withContext("the phone's shell, its bottom bar shown").toBeTrue();
      expect(header.getBoundingClientRect().top).withContext("the header's top, the page unscrolled").toBe(0);
      expect(held()).withContext('the three tooltips disabled, the header never yet away').toEqual([false, false, false]);
      expect(scroller.scrollHeight - scroller.clientHeight)
        .withContext("the page's scroll, px, against the four steps down this case takes")
        .toBeGreaterThanOrEqual(STEP * (TOOLTIPPED.length + 1));

      await scrollAway('a scroll down past 64px');
      const utility = document.createElement('div');
      utility.className = 'hidden';
      document.body.appendChild(utility);
      const utilityDisplay = getComputedStyle(utility).display;
      utility.remove();
      expect(utilityDisplay).withContext("the display the page's global stylesheet gives the class hidden").toBe('none');
      expect(header.classList.contains('hidden')).withContext('the off-screen header, marked hidden').toBeFalse();
      expect(header.getAttribute('style')).withContext("the off-screen header's inline style").toBeNull();
      expect(getComputedStyle(header).display).withContext("the off-screen header's computed display").toBe('block');
      expect(held()).withContext('the three tooltips disabled, the header away').toEqual([true, true, true]);

      for (const [index, [name, , words]] of TOOLTIPPED.entries()) {
        const button = buttons[index]!;
        let early = '';
        TestBed.inject(FocusMonitor).focusVia(button, 'keyboard');
        expect(document.activeElement === button).withContext(`${name}: focus took`).toBeTrue();
        expect(button.matches(':focus-visible')).withContext(`${name}: the focus indicator shows, as after a key press`).toBeTrue();
        await waitFor(
          `${name}: the header back at rest with one tooltip open`,
          () => {
            const open = surfaces();
            const top = header.getBoundingClientRect().top;
            if (open.length > 0 && top < 0) early = `a tooltip at ${open[0].getBoundingClientRect().top} with the header's top at ${top}`;
            return !header.classList.contains('scrolled-away') && top === 0 && open.length === 1 && open[0].getBoundingClientRect().height > 0;
          },
          15000,
          state
        );
        expect(early).withContext(`${name}: a tooltip open before the header had come to rest`).toBe('');
        expect(scroller.scrollTop).withContext(`${name}: the page, still scrolled as it was when focus came`).toBe(down);
        expect(held()).withContext(`${name}: the three tooltips disabled, the header at rest`).toEqual([false, false, false]);
        const tip = surfaces()[0].getBoundingClientRect();
        const at = button.getBoundingClientRect();
        expect(squeezed(surfaces()[0])).withContext(`${name}: the tooltip's words`).toBe(words);
        expect(at.top).withContext(`${name}: the button's top, the header back on screen`).toBeGreaterThanOrEqual(0);
        expect(tip.top).withContext(`${name}: the tooltip's top against its button's foot at ${at.bottom}`).toBeGreaterThanOrEqual(at.bottom);
        expect(tip.left).withContext(`${name}: the tooltip's near edge, inside the window`).toBeGreaterThanOrEqual(0);
        expect(tip.right).withContext(`${name}: the tooltip's far edge, inside the window`).toBeLessThanOrEqual(document.documentElement.clientWidth);
        const hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
        expect(button.contains(hit))
          .withContext(`${name}: the element at the button's centre is the button or its content, and it is ${hit?.className}`)
          .toBeTrue();

        button.blur();
        await scrollAway(`${name}: a further scroll down once focus has left`);
        expect(held()).withContext(`${name}: the three tooltips disabled, the header away again`).toEqual([true, true, true]);
      }
    },
    CASE_TIMEOUT
  );

  it(
    "lands focus under the room the phone header takes, with the header off screen after a scroll of /data to its end, so the header the landing's own upward scroll brings back covers none of what was focused (#710)",
    async () => {
      configure(await bringOnline('phone-header-landing'), { phone: true });
      const page = await open('/data', 'a.kind-link');
      harness!.fixture.autoDetectChanges();
      const header = document.querySelector<HTMLElement>('app-header')!;
      const scroller = document.querySelector<HTMLElement>('.main-container')!;
      const padding = parseFloat(getComputedStyle(scroller).scrollPaddingTop);
      expect(padding).withContext("the page's scroll padding with the header on screen: its 64px and the safe area, px").toBeGreaterThanOrEqual(64);
      expect(header.getBoundingClientRect().bottom).withContext("the header's foot at rest, px, which the padding clears").toBeLessThanOrEqual(padding + 0.5);

      for (let down = 120; down < scroller.scrollHeight - scroller.clientHeight; down += 120) {
        scroller.scrollTop = down;
        await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
      }
      scroller.scrollTop = scroller.scrollHeight;
      await waitFor(
        'the header off screen, its slide ended',
        () => header.classList.contains('scrolled-away') && header.getBoundingClientRect().bottom <= 0,
        15000,
        () => `header ${header.getBoundingClientRect().top} to ${header.getBoundingClientRect().bottom}, class ${header.className}, page scrolled ${scroller.scrollTop}`
      );
      expect(parseFloat(getComputedStyle(scroller).scrollPaddingTop))
        .withContext("the page's scroll padding with the header really away, px")
        .toBe(padding);

      const edge = scroller.getBoundingClientRect().top;
      const above = Array.from(page.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')).filter(each => {
        const box = each.getBoundingClientRect();
        return box.height > 0 && box.bottom < edge;
      });
      expect(above.length).withContext('the links and buttons the scroll left above the window').toBeGreaterThan(0);
      const landing = above[above.length - 1];
      const scrolled = scroller.scrollTop;

      landing.focus();

      expect(document.activeElement).withContext('focus, on the landing').toBe(landing);
      expect(scroller.scrollTop).withContext('the page, scrolled up to the landing and not to its top, px').toBeGreaterThan(0);
      expect(scroller.scrollTop).withContext('the page, scrolled up, px').toBeLessThan(scrolled);
      expect(landing.getBoundingClientRect().top - edge)
        .withContext("the landing's top below the window's, px, against the scroll padding")
        .toBeGreaterThanOrEqual(padding - 1);
      await waitFor(
        'the header back at rest, brought by the upward scroll',
        () => !header.classList.contains('scrolled-away') && header.getBoundingClientRect().top === 0,
        15000,
        () => `header ${header.getBoundingClientRect().top} to ${header.getBoundingClientRect().bottom}, class ${header.className}, page scrolled ${scroller.scrollTop}`
      );
      expect(landing.getBoundingClientRect().top)
        .withContext("the landing's top, at or below the returned header's foot, px")
        .toBeGreaterThanOrEqual(header.getBoundingClientRect().bottom - 0.5);
      const box = landing.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(box.height / 2, 8));
      expect(!!hit && landing.contains(hit)).withContext(`a hit test near the landing's top, which finds ${hit?.tagName.toLowerCase()}.${hit?.className}`).toBeTrue();
    },
    CASE_TIMEOUT
  );

  it(
    "moves to /transactions on Smart Search's apply filters, the filters a provider read from the reader's own words: the dialog gone, the list down to the rows they keep, focus on the page's heading and its name said once (#678)",
    async () => {
      const client = await bringOnline('apply-filters');
      const stamp = Timestamp.now();
      for (const [id, description, type, categoryId, amount] of [
        ['tx-coffee', 'Harbour coffee', 'expense', 'food', 7],
        ['tx-pay', 'Monthly pay', 'income', 'salary', 900]
      ] as const) {
        await setDoc(doc(client.firestore, `users/${client.uid}/transactions/${id}`), {
          userId: client.uid, type, categoryId, description, amount, currency: 'USD', amountInBaseCurrency: amount,
          exchangeRate: 1, date: stamp, isRecurring: false, createdAt: stamp, updatedAt: stamp
        });
      }
      await storeStandInKey(client.firestore, client.uid);
      const { providers, standIn } = provideProviderStandIn({
        searchQuery: { kind: 'filter', filters: { type: 'expense', searchQuery: 'coffee' } }
      });
      configure(client, { motion: true, providers });
      const router = TestBed.inject(Router);
      const dialogs = TestBed.inject(MatDialog);
      const announce = spyOn(TestBed.inject(AnnouncerService), 'announce').and.callThrough();
      await open('/dashboard', 'app-dashboard');
      harness!.fixture.autoDetectChanges();
      expect(await TestBed.inject(AIStrategyService).cloudProvidersReady()).withContext('the stand-in, up on the stored key').toBeTrue();

      const opener = document.querySelector<HTMLButtonElement>('app-header [aria-label="aiSearch.title"]')!;
      let entered = false;
      const opened = dialogs.afterOpened.subscribe(ref => ref.afterOpened().subscribe(() => (entered = true)));
      opener.focus();
      opener.click();
      const question = (): HTMLInputElement | null => document.querySelector<HTMLInputElement>('mat-dialog-container #ai-search-question');
      await waitFor('Smart Search, its entrance ended', () => entered && !!question(), 15000, () => `focus on ${focused()}`);
      opened.unsubscribe();
      typeInto(question(), 'what I spent on coffee');
      const submit = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>('mat-dialog-container .search-submit');
      await waitFor('the search button, enabled by the typed words', () => submit()?.disabled === false);
      submit()!.click();
      const apply = (): HTMLButtonElement | null =>
        document.querySelector<HTMLButtonElement>('mat-dialog-container .result-block button');
      await waitFor('the filters the provider read, with their apply button', () => !!apply(), 15000, () =>
        `prompts sent ${standIn.sent.map(sent => sent.promptId).join(' ')}, unanswered ${standIn.unanswered.join(' ')}`
      );
      expect(standIn.sentFor('searchQuery').map(sent => sent.rendered.user.includes('what I spent on coffee')))
        .withContext("the search prompts sent, each holding the reader's words")
        .toEqual([true]);
      expect(squeezed(apply()!)).withContext("the button's words, the key here as no catalog is served").toContain('aiSearch.apply');

      announce.calls.reset();
      apply()!.focus();
      apply()!.click();
      expect(dialogs.openDialogs.map(ref => ref.getState()))
        .withContext('the dialog right after apply filters, on its way out and not yet gone')
        .toEqual([MatDialogState.CLOSING]);

      const heading = (): HTMLElement | null => harness?.routeNativeElement?.querySelector<HTMLElement>('h1.page-title') ?? null;
      const rows = (): string[] =>
        Array.from(harness?.routeNativeElement?.querySelectorAll<HTMLElement>('app-transaction-list [data-tx-id]') ?? []).map(row => squeezed(row));
      await waitFor(
        'the transactions page drawn with its filtered rows and the dialog gone',
        () => router.url === '/transactions' && !!heading() && rows().length > 0 && dialogs.openDialogs.length === 0 && !document.querySelector('mat-dialog-container'),
        15000,
        () => `router at ${router.url}, ${dialogs.openDialogs.length} dialogs open, rows ${rows().join(' | ')}`
      );
      expect(rows().every(row => row.includes('Harbour coffee'))).withContext(`the rows the filters keep, of ${rows().join(' | ')}`).toBeTrue();
      expect(rows().some(row => row.includes('Monthly pay'))).withContext('the income row, filtered out').toBeFalse();
      await waitFor("focus on the page's heading once the dialog has closed", () => document.activeElement === heading(), 5000, () => `focus on ${focused()}`);
      await settleAnnouncements(announce, '/transactions');
      expect(announce.calls.allArgs().filter(args => args[0] === 'transactions.title'))
        .withContext("the page's name, said once, counted once the announcer is quiet")
        .toEqual([['transactions.title', 'polite', 'queue']]);
      expect(document.activeElement === opener).withContext(`focus, given back to the dialog's opener: ${focused()}`).toBeFalse();
      expect(document.activeElement).withContext(`focus, still on the heading once things settle: ${focused()}`).toBe(heading());
    },
    CASE_TIMEOUT
  );

  for (const placed of [false, true]) {
    it(
      placed
        ? "leaves focus on the control a reader reached, and the page where it was read, when /ai?section=api-keys's stored keys answer after a read held open (#678)"
        : "lands /ai?section=api-keys on the section's heading, under the header's room, only once a stored keys read held open has answered, nothing holding focus meanwhile (#678)",
      async () => {
        const client = await bringOnline(`ai-section-held-${placed ? 'placed' : 'untouched'}`);
        await storeStandInKey(client.firestore, client.uid);
        const { providers } = provideProviderStandIn();
        configure(client, { providers });
        const held = holdKeyRead();
        harness ??= await RouterTestingHarness.create();
        await harness.navigateByUrl('/ai?section=api-keys');
        const page = harness.routeNativeElement!;
        const scroller = document.querySelector<HTMLElement>('.main-container')!;
        const section = (): HTMLElement | null => page.querySelector<HTMLElement>('#cloud-ai-providers-title');
        await waitFor('the page drawn and its keys asked for', () => !!section() && held.asked() > 0, 15000, () => `key reads ${held.asked()}`);
        await new Promise(resolve => setTimeout(resolve, 400));
        harness.detectChanges();
        TestBed.tick();

        const connect = (): HTMLButtonElement | null => page.querySelector<HTMLButtonElement>('button[aria-describedby="openrouter-connect-hint"]');
        expect(connect()?.disabled).withContext('OpenRouter\'s connect, held disabled while the keys are out').toBeTrue();
        expect(document.activeElement).withContext(`focus while the keys are out, held by nothing: ${focused()}`).toBe(document.body);
        const before = scroller.scrollTop;
        const control = page.querySelector<HTMLElement>('app-page-header button[header-leading]')!;
        if (placed) {
          control.focus();
          expect(document.activeElement).withContext('focus, placed on Back by the reader').toBe(control);
        }
        const scrolled: number[] = [];
        const onScroll = (): void => {
          scrolled.push(scroller.scrollTop);
        };
        scroller.addEventListener('scroll', onScroll);

        held.release();
        await waitFor(
          "the stored keys in: OpenRouter's connect no longer held disabled",
          () => {
            harness!.detectChanges();
            return connect()?.disabled === false;
          },
          15000,
          () => `connect ${connect() ? (connect()!.disabled ? 'disabled' : 'enabled') : 'not drawn'}`
        );
        TestBed.tick();
        await new Promise(resolve => setTimeout(resolve));
        TestBed.tick();

        if (placed) {
          expect(document.activeElement).withContext(`focus, still where the reader put it: ${focused()}`).toBe(control);
          await new Promise(resolve => setTimeout(resolve, SCROLL_SETTLE_MS));
          scroller.removeEventListener('scroll', onScroll);
          expect(scrolled).withContext('each place a scroll took the page to once the keys were in, a smooth one counted while it ran, px').toEqual([]);
          expect(scroller.scrollTop).withContext("the page's scroll, where it was read, px").toBe(before);
        } else {
          scroller.removeEventListener('scroll', onScroll);
          await waitFor("focus on the section's heading", () => document.activeElement === section(), 5000, () => `focus on ${focused()}`);
          const header = document.querySelector<HTMLElement>('app-header');
          const geometry = (): { top: number; floor: number; bottom: number } => {
            const box = scroller.getBoundingClientRect();
            return {
              top: section()!.getBoundingClientRect().top,
              floor: Math.max(box.top, header?.getBoundingClientRect().bottom ?? box.top),
              bottom: box.bottom
            };
          };
          const where = (): string => `top ${geometry().top}, visible from ${geometry().floor} to ${geometry().bottom}, scrolled ${scroller.scrollTop}`;
          await waitFor("the heading, in the scroller's view below the header", () => geometry().top >= geometry().floor - 1 && geometry().top < geometry().bottom, 5000, where);
          expect(geometry().top).withContext(`the heading's top against the header's foot: ${where()}`).toBeGreaterThanOrEqual(geometry().floor - 1);
          expect(geometry().top).withContext(`the heading's top against the scroller's foot: ${where()}`).toBeLessThan(geometry().bottom);
        }
      },
      CASE_TIMEOUT
    );
  }

  it(
    "hands the add form's own scan of a photo of two receipts to /import/file through the form's door, read by a provider: the form filled from the first, the offer taken, the review at its top with a row for each receipt, the move's state laid in the window's history as a browser's location lays it and the harness's does not (#680)",
    async () => {
      const client = await bringOnline('form-own-scan');
      await storeStandInKey(client.firestore, client.uid);
      const read = (merchant: string, amount: number) => ({ merchant, amount, currency: 'USD', date: '2026-12-01', type: 'expense' });
      const item = (merchant: string, amount: number) => ({
        ...read(merchant, amount), description: merchant, imageIndex: 0, confidence: 0.95, dateConfidence: 0.95, receiptTotal: amount
      });
      const { providers, standIn } = provideProviderStandIn({
        receiptParse: { ...read('Harbour Supplies', 18.4), receiptCount: 2 },
        multiImageReceipts: [
          { ...item('Harbour Supplies', 18.4), receiptId: 1 },
          { ...item('Quay Bakery', 6.2), receiptId: 2 }
        ],
        categorizeTransactions: [
          { index: 0, categoryId: 'other_expense', confidence: 0.6 },
          { index: 1, categoryId: 'other_expense', confidence: 0.6 }
        ]
      });
      configure(client, { providers });
      const router = TestBed.inject(Router);
      const dashboard = await open('/dashboard', 'app-recent-transactions app-empty-state button');
      expect(await TestBed.inject(AIStrategyService).cloudProvidersReady()).withContext('the stand-in, up on the stored key').toBeTrue();
      const scroller = document.querySelector<HTMLElement>('.main-container')!;
      const addFirst = dashboard.querySelector<HTMLButtonElement>('app-recent-transactions app-empty-state button')!;
      addFirst.focus();
      addFirst.click();
      await waitFor('the move to the add form', () => router.url.startsWith('/transactions'), 15000, () => `router at ${router.url}`);
      const txForm = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-transaction-form');
      await waitFor('the add form, open', () => !!txForm()?.querySelector('button.submit-button'));
      const sentIds = (): string => `prompts sent ${standIn.sent.map(sent => sent.promptId).join(' ')}, unanswered ${standIn.unanswered.join(' ')}`;

      const pixel = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      const picker = txForm()!.querySelector<HTMLInputElement>('.receipt-scanner-section input[type="file"]');
      expect(picker).withContext("the form's own photo picker, offered once a provider is up").not.toBeNull();
      if (!picker) return;
      const picked = new DataTransfer();
      picked.items.add(new File([pixel], 'two-receipts.jpg', { type: 'image/jpeg' }));
      picker.files = picked.files;
      picker.dispatchEvent(new Event('change'));
      const offer = (): HTMLButtonElement | null =>
        Array.from(document.querySelectorAll<HTMLButtonElement>('mat-dialog-container app-confirm-dialog button'))
          .find(button => squeezed(button).includes('ai.reviewSeparately')) ?? null;
      await waitFor('the offer to review the two receipts apart', () => !!offer(), 20000, sentIds);
      expect(standIn.sentFor('receiptParse').length).withContext("the form's own scan, sent to the provider").toBe(1);
      expect((txForm()!.querySelector<HTMLInputElement>('input[formcontrolname="description"]'))?.value)
        .withContext('the form, filled from the first receipt')
        .toBe('Harbour Supplies');

      let laid: { unsubscribe(): void } | undefined;
      try {
        scroller.scrollTop = 160;
        expect(scroller.scrollTop).withContext("the page's own scroller, scrolled down before the offer is taken, px").toBeGreaterThan(0);
        const carried: string[][] = [];
        laid = router.events.subscribe(event => {
          if (!(event instanceof NavigationStart) || event.url !== '/import/file') return;
          const state = router.currentNavigation()?.extras.state ?? {};
          carried.push(Object.keys(state).sort());
          history.replaceState(state, '');
        });
        offer()!.click();
        await waitFor('the review, on /import/file', () => router.url === '/import/file' && !document.querySelector('mat-dialog-container'), 30000, () =>
          `router at ${router.url}, ${sentIds()}`
        );
        const page = harness!.routeNativeElement!;
        const rows = (): string[] =>
          Array.from(page.querySelectorAll<HTMLElement>('app-transaction-preview-table [data-row-id]')).map(row => squeezed(row));
        await waitFor('the review step with its rows', () => rows().length > 0, 20000, sentIds);
        expect(rows().map(row => ['Harbour Supplies', 'Quay Bakery'].find(name => row.includes(name))))
          .withContext(`the review's rows, one for each receipt the provider read: ${rows().join(' | ')}`)
          .toEqual(['Harbour Supplies', 'Quay Bakery']);
        expect(standIn.sentFor('multiImageReceipts').map(sent => sent.images.length))
          .withContext('the second read, of the one photo, sent once')
          .toEqual([1]);
        expect(carried).withContext('what each move to /import/file carried').toEqual([['door', 'fromCamera', 'importResult', 'multiImage']]);
        expect((router.lastSuccessfulNavigation()?.extras.state as { door?: string } | undefined)?.door)
          .withContext("the door the hand-off names, the form's")
          .toBe('form');
        expect(scroller.scrollTop).withContext("the page's own scroller, back at its top from where it was scrolled").toBe(0);
        expect(standIn.unanswered).withContext('prompts the app sent that no answer was staged for').toEqual([]);
      } finally {
        laid?.unsubscribe();
        history.replaceState({}, '');
      }
    },
    CASE_TIMEOUT
  );

  it(
    "opens a doubted type's sentence in the add form, opened from its page and filled by a scan, when the keyboard reaches the checked segment, and closes it on Escape with the form still open",
    async () => {
      configure(await bringOnline('form-type-flag'), { catalogs: true });
      const loading = TestBed.inject(TranslationService).setLocale('en');
      TestBed.inject(HttpTestingController).expectOne('/assets/i18n/en.json').flush(CATALOGS.en);
      await loading;
      const router = TestBed.inject(Router);
      const dashboard = await open('/dashboard', 'app-recent-transactions app-empty-state button');
      const addFirst = dashboard.querySelector<HTMLButtonElement>('app-recent-transactions app-empty-state button')!;
      addFirst.focus();
      addFirst.click();
      await waitFor('the move to the add form', () => router.url.startsWith('/transactions'), 15000, () => `router at ${router.url}`);
      const txForm = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-transaction-form');
      await waitFor('the add form, open', () => !!txForm()?.querySelector('button.submit-button'));
      const dialogs = TestBed.inject(MatDialog);
      const formDialog = dialogs.openDialogs.find(ref => ref.componentInstance instanceof TransactionFormComponent);
      expect(formDialog).withContext("the open dialog that holds the page's own form").toBeDefined();

      const strategy = TestBed.inject(AIStrategyService);
      spyOn(strategy, 'canProcessNow').and.returnValue(true);
      spyOn(strategy, 'processReceipt').and.resolveTo({
        transactions: [{
          date: new Date(),
          description: 'Smoke scanned refund',
          amount: 12.8,
          type: 'income',
          currency: 'USD',
          confidence: 0.8,
          source: 'native',
          fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 }
        }],
        source: 'native',
        confidence: 0.8,
        processingTimeMs: 1
      });
      spyOn(TestBed.inject(ReceiptAttemptService), 'begin').and.returnValue({
        succeeded: () => undefined,
        failed: () => undefined,
        queued: () => undefined
      });
      spyOn(TestBed.inject(TagSuggestionService), 'suggest').and.resolveTo([[]]);
      spyOn(TestBed.inject(GroundingHistoryService), 'recent').and.resolveTo([]);

      const surfaces = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-tooltip-surface'));
      const segment = (side: 'income' | 'expense'): HTMLElement | null =>
        txForm()?.querySelector<HTMLElement>(`mat-button-toggle.type-button.${side}`) ?? null;
      const state = (): string =>
        `income segment ${segment('income')?.className}, ${surfaces().length} tooltips, focus on ${focused()}`;

      await (formDialog!.componentInstance as unknown as { scanReceipt: (file: File) => Promise<void> })
        .scanReceipt(new File([new Uint8Array([1])], 'refund.jpg', { type: 'image/jpeg' }));
      await waitFor(
        'the scan, read as income with its type doubted: the income segment checked and flagged',
        () =>
          !!segment('income')?.classList.contains('mat-button-toggle-checked')
          && !!segment('income')?.querySelector('.verify-flag[aria-hidden="true"]'),
        10000,
        state
      );
      expect(strategy.processReceipt).withContext('the scan the form read').toHaveBeenCalledTimes(1);
      expect(segment('expense')?.querySelector('.verify-flag') ?? null)
        .withContext('the unchecked segment wears no flag')
        .toBeNull();
      const checked = segment('income')!.querySelector<HTMLButtonElement>('button')!;
      const sentence = catalogWords('en', 'import.verifyType');
      expect(surfaces().length).withContext('no sentence open before the keyboard arrives').toBe(0);

      TestBed.inject(FocusMonitor).focusVia(checked, 'keyboard');
      expect(document.activeElement === checked).withContext(`focus took: ${focused()}`).toBeTrue();
      expect(checked.matches(':focus-visible')).withContext('the focus indicator shows, as after a key press').toBeTrue();
      await waitFor(
        "the type flag's sentence, open",
        () => surfaces().length === 1 && surfaces()[0].getBoundingClientRect().height > 0,
        10000,
        state
      );
      expect(squeezed(surfaces()[0])).withContext("the sentence, in the catalog's words").toBe(sentence);
      expect([checked.hasAttribute('aria-describedby'), segment('income')!.hasAttribute('aria-describedby')])
        .withContext('no description added to a segment whose name already says the sentence, on its button or on its host')
        .toEqual([false, false]);

      const escape = pressKey(checked, 'Escape', { legacyKeyCode: true });
      await waitFor('the sentence, closed by Escape', () => surfaces().length === 0, 10000, state);
      expect(escape.defaultPrevented).withContext('the press is spent on the sentence').toBeTrue();
      expect(dialogs.openDialogs.length).withContext('the dialogs still open').toBe(1);
      expect(formDialog!.getState()).withContext('the form, still open').toBe(MatDialogState.OPEN);
      expect(txForm()).withContext('the form, still on the page').not.toBeNull();
      expect(document.activeElement === checked).withContext(`focus stays on the checked segment: ${focused()}`).toBeTrue();
      expect(segment('income')!.querySelector('.verify-flag'))
        .withContext('nothing was answered: the flag still stands')
        .not.toBeNull();
    },
    CASE_TIMEOUT
  );

  it(
    "opens a stored row's form from a drain's View pressed on a wizard whose review holds a share, and the wizard on that share only once the reader leaves /transactions",
    async () => {
      const client = await bringOnline('view-over-held-share');
      configure(client);
      const router = TestBed.inject(Router);
      const stash = TestBed.inject(ShareStashStore);
      let waiting = 0;
      spyOn(stash, 'count').and.callFake(async () => waiting);
      spyOn(stash, 'consume').and.callFake(async () => {
        const taken = waiting;
        waiting = 0;
        return Array.from({ length: taken }, () => ({
          id: 'view-over-held-share', name: 'held-share.png', type: 'image/png', blob: new Blob(['x'], { type: 'image/png' }), receivedAt: Date.now()
        }));
      });
      const id = await TestBed.inject(TransactionService).addTransaction({
        type: 'expense',
        amount: 6.4,
        currency: 'USD',
        categoryId: 'food',
        description: 'Corner Bakery',
        date: new Date()
      });
      const where = (): string => `router at ${router.url}, ${waiting} waiting, ${TestBed.inject(MatDialog).openDialogs.length} dialogs`;
      const wizard = (): ImportWizardComponent | null =>
        harness?.fixture.debugElement.query(By.directive(ImportWizardComponent))?.componentInstance ?? null;
      await open('/import/file', 'app-file-dropzone');
      wizard()!.extractedTransactions.set([{
        id: 'held-row',
        description: 'Held Review',
        amount: 12.5,
        currency: 'USD',
        date: new Date(),
        type: 'expense',
        suggestedCategoryId: 'other_expense',
        categoryConfidence: 0.9,
        isDuplicate: false,
        selected: true
      }]);
      waiting = 1;
      await harness!.navigateByUrl('/import/file?source=share');
      await waitFor('the notice that the share waits', () => !!document.querySelector('.snackbar-info'), 15000, where);

      TestBed.inject(OfflineQueueProcessorService)['openRow'](id, client.uid);
      const form = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-transaction-form');
      await waitFor("the row's form, open", () => !!form()?.querySelector('button.submit-button'), 15000, where);
      expect(form()!.querySelector<HTMLInputElement>('input[formcontrolname="description"]')?.value)
        .withContext('the row the form opened on')
        .toBe('Corner Bakery');
      expect(router.url).withContext('the page under the form').toBe('/transactions');
      expect(waiting).withContext('the share, still at its source').toBe(1);

      await closeEveryDialog();
      await harness!.navigateByUrl('/dashboard');
      await waitFor(
        'the wizard, open on the share',
        () => router.url === '/import/file' && wizard()?.selectedFiles().map(file => file.name).join() === 'held-share.png',
        15000,
        where
      );
      expect(waiting).withContext('the share, taken').toBe(0);
      TestBed.inject(MatSnackBar).dismiss();
    },
    CASE_TIMEOUT
  );

  it(
    "opens /import/file at its top after a move from a dashboard scrolled to its end, the arrival's focus kept from scrolling: the content's own scroller and the document both at 0 once the page has rendered (#602)",
    async () => {
      configure(await bringOnline('top-of-page'));
      await open('/dashboard', 'app-dashboard');
      const router = TestBed.inject(Router);
      const scroller = document.querySelector<HTMLElement>('.main-container')!;
      const whole = document.scrollingElement!;
      const reach = (): number => scroller.scrollHeight - scroller.clientHeight;
      const where = (): string =>
        `scroller at ${scroller.scrollTop} of ${reach()}, document at ${whole.scrollTop}, router at ${router.url}`;

      /**
       * Chrome scrolls a focused element into view, and the arrival's focus on
       * the heading alone would bring this scroller to its top. The web view
       * the defect was read in did not, so focus is kept from scrolling here
       * and the shell's own reset is what the scroller answers to.
       */
      const focus = HTMLElement.prototype.focus;
      spyOn(HTMLElement.prototype, 'focus').and.callFake(function (this: HTMLElement): void {
        focus.call(this, { preventScroll: true });
      });
      const end = reach();
      expect(end).withContext("the dashboard's scroll inside the content's scroller, px").toBeGreaterThan(64);
      scroller.scrollTop = end;
      await waitFor('the dashboard, scrolled to its end', () => scroller.scrollTop >= end - 1, 5000, where);

      await harness!.navigateByUrl('/import/file');
      await waitFor(
        '/import/file, drawn with its heading and no dashboard left',
        () =>
          router.url === '/import/file'
          && !!harness!.routeNativeElement?.querySelector('h1.page-title')
          && !document.querySelector('app-dashboard'),
        15000,
        where
      );
      expect(reach())
        .withContext("the import page's own scroll inside the scroller, px: with none, the browser would put it at its top whatever the app did")
        .toBeGreaterThan(0);
      const heading = harness!.routeNativeElement!.querySelector<HTMLElement>('h1.page-title');
      await waitFor("the arrival's focus on the heading", () => document.activeElement === heading, 10000, () => `focus on ${focused()}`);
      expect(scroller.scrollTop).withContext(`the content's scroller once /import/file has rendered; ${where()}`).toBe(0);
      expect(whole.scrollTop).withContext(`the document once /import/file has rendered; ${where()}`).toBe(0);
    },
    CASE_TIMEOUT
  );

  for (const { url, owner } of [
    { url: '/import/file', owner: null },
    { url: '/transactions', owner: '/transactions' }
  ] as const) {
    it(
      owner === null
        ? `marks no item in the phone drawer opened on ${url}, which no link owns, and puts focus on the sidebar's nav and on no link (#605)`
        : `puts focus on the ${owner} link, the one marked, in the phone drawer opened on ${url} (#605)`,
      async () => {
        configure(await bringOnline(`drawer-${owner === null ? 'unowned' : 'owned'}`), { phone: true });
        await open(url, 'h1.page-title');
        const menuButton = document.querySelector<HTMLElement>('app-header .menu-button')!;
        const drawer = (): HTMLElement | null => document.querySelector<HTMLElement>('.sidebar-drawer');
        const marked = (): string[] =>
          Array.from(
            drawer()?.querySelectorAll<HTMLElement>('[aria-current], .active, .mdc-list-item--activated') ?? [],
            item => item.getAttribute('href') ?? item.tagName.toLowerCase()
          );
        expect(document.body.classList.contains('bottom-nav-shown')).withContext("the phone's shell, its bottom bar shown").toBeTrue();
        expect(drawer()).withContext('the drawer before the menu button is pressed').toBeNull();

        menuButton.focus();
        menuButton.click();
        await waitFor(
          'the drawer, open with focus inside it',
          () => !!drawer() && drawer()!.contains(document.activeElement),
          10000,
          () => `focus on ${focused()}`
        );
        await new Promise(resolve => setTimeout(resolve, 200));
        harness!.detectChanges();
        TestBed.tick();

        const nav = drawer()!.querySelector<HTMLElement>('nav')!;
        const links = Array.from(drawer()!.querySelectorAll<HTMLElement>('a.nav-item'));
        expect(links.length).withContext("the drawer's links").toBeGreaterThan(1);
        if (owner === null) {
          expect(marked()).withContext('items drawn or announced as the current page').toEqual([]);
          expect(document.activeElement === nav).withContext(`focus on the sidebar's nav, and it is on ${focused()}`).toBeTrue();
          expect(links.filter(link => link === document.activeElement || link.matches(':focus')).length)
            .withContext('links holding focus, which Material would tint')
            .toBe(0);
        } else {
          const own = links.find(link => link.getAttribute('href') === owner);
          expect(own).withContext(`the drawer's ${owner} link`).toBeDefined();
          expect(document.activeElement === own).withContext(`focus on the ${owner} link, and it is on ${focused()}`).toBeTrue();
          expect(own?.getAttribute('aria-current')).withContext('the focused link, which is the marked one').toBe('page');
          expect(marked()).withContext('items drawn or announced as the current page').toEqual([owner]);
        }
      },
      CASE_TIMEOUT
    );
  }
});
