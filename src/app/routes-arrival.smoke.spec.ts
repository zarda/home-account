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
 *
 * The title and arrival cases, one walking the twelve pages in English and
 * one in Japanese after a switch on the dashboard, so neither runs long
 * without reporting, serve the real catalogs through HttpTestingController;
 * elsewhere no catalog is served, so every word read is its catalog key.
 * Each starts signed out on /login, on the real AuthService, and signs in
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
 * Runs only under the emulators: `npm run smoke`.
 */
import { Location } from '@angular/common';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MediaMatcher } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signInWithCustomToken, signOut, Auth } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, Firestore, Timestamp } from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { BehaviorSubject } from 'rxjs';
import { routes } from './app.routes';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { ANNOUNCEMENT_GAP_MS, AnnouncerService } from './core/services/announcer.service';
import { provideAppRouting } from './core/services/app-title.strategy';
import { AuthService } from './core/services/auth.service';
import { CurrencyService } from './core/services/currency.service';
import { InsightSnapshotService } from './core/services/insight-snapshot.service';
import { PAGE_RELOAD } from './core/services/page-reload';
import { keptDeletesKey } from './core/services/pending-delete-store';
import { PendingDeleteService } from './core/services/pending-delete.service';
import { STORED_DATA_KINDS } from './core/services/stored-data.service';
import { type SupportedLocale, TranslationService } from './core/services/translation.service';
import {
  CATALOGS,
  FakeMediaMatcher,
  MockAuthService,
  closeEveryDialog,
  createMockUser,
  keepTheThemeWhereFound,
  provideNoMotion
} from './core/services/testing';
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
   */
  function configure(
    client: { auth: Auth; firestore: Firestore; storage: Storage; uid: string },
    { realAuth = false, catalogs = false, phone = false }: { realAuth?: boolean; catalogs?: boolean; phone?: boolean } = {}
  ): void {
    const mockAuth = new MockAuthService();
    mockAuth.setMockUser(createMockUser(client.uid, {
      preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
    }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideAppRouting(),
        provideNoMotion(),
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
        ...(phone ? [{ provide: MediaMatcher, useValue: new FakeMediaMatcher(new BehaviorSubject<number>(320)) }] : [])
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

  for (const inJapanese of [false, true]) {
    it(
      inJapanese
        ? "titles, announces and focuses the heading of each of the twelve shell pages on arrival in Japanese, after a switch on the dashboard reached by signing in on /login retitles it with no navigation"
        : 'titles, announces and focuses the heading of each of the twelve shell pages on arrival in English, the first reached by signing in on /login',
      async () => {
        const uid = `routes-arrival-walk-${inJapanese ? 'ja' : 'en'}-${Date.now()}`;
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

        /**
         * Waits until no announcement has been made for a stretch longer than
         * the live announcer's delay and the queue's gap together, rendering
         * and ticking all the while, so a second one fired a tick or a turn
         * after the first is counted.
         */
        async function settleAnnouncements(label: string): Promise<void> {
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
          await settleAnnouncements(`${url} (${locale})`);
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
        await settleAnnouncements('/login');
        expect(announce).withContext("the first page's name, not said on the app's first load, read once the announcer is quiet").not.toHaveBeenCalled();

        spyOn(authService, 'signInWithGoogle').and.callFake(async () => {
          await authService['ownAccountChange'](() => signInWithCustomToken(client.auth, emulatorCustomToken(uid)));
          await waitFor('the session, signed in on the stored profile', () => !authService.isLoading() && authService.currentUser()?.id === uid);
          return authService.currentUser()!;
        });
        announce.calls.reset();
        signIn()!.click();
        await expectArrival(SHELL_PAGES[0].url, SHELL_PAGES[0].key, 'en');

        if (!inJapanese) {
          for (const { url, key } of SHELL_PAGES.slice(1)) {
            await arriveAt(url, key, 'en');
          }
          return;
        }

        const switching = translation.setLocale('ja');
        http.expectOne('/assets/i18n/ja.json').flush(CATALOGS.ja);
        await switching;
        const dashboardInJapanese = catalogWords('ja', 'dashboard.title');
        await waitFor(
          "the dashboard's title in Japanese, with no navigation",
          () => document.title === `${dashboardInJapanese} · ${catalogWords('ja', 'app.title')}`,
          5000,
          () => `"${document.title}"`
        );
        await waitFor("the dashboard's heading in Japanese", () => squeezed(headings()[0]?.querySelector('span')) === dashboardInJapanese);
        expect(router.url).withContext('the page the switch found').toBe('/dashboard');

        for (const { url, key } of [...SHELL_PAGES.slice(1), SHELL_PAGES[0]]) {
          await arriveAt(url, key, 'ja');
        }
      },
      WALK_TIMEOUT
    );
  }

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
});
