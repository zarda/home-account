// Route-level UI smoke test: boots the real router configuration and page
// components against the Firebase emulators and asserts that each main page
// renders its landmark heading (and live Firestore data) without errors.
//
// Import the Firebase SDK through @angular/fire (not the root `firebase/*`
// packages). @angular/fire bundles its own pinned Firebase major, so instances
// built from root `firebase/*` are incompatible with the ones the app's
// services receive via DI — they must come from the same copy.
//
// Runs only under the emulators:
//   npm run smoke
// (CI wraps `npm run test:smoke` with `firebase emulators:exec --only auth,storage,firestore`.)
//
// Notes:
// - `app.config.ts` / `src/environments/environment` are NOT imported: the
//   local environment file is gitignored, and the app's persistent-cache
//   Firestore factory stalls Karma teardown (see app.config.spec.ts). The
//   emulator-connected instances are provided directly via the DI tokens.
// - i18n JSON is not served by the Karma asset config, so `| translate`
//   renders raw keys — assertions match keys and seeded data, never copy.
// - All authenticated pages are visited inside ONE spec: @angular/fire routes
//   Firestore's async callbacks through the injector that was active at call
//   time, so the SDK must be terminated (deleteApp) while that spec's
//   injector is still alive — otherwise pending stream timers fire into a
//   destroyed injector and crash the run with NG0205 after the specs pass.
/**
 * Firebase is imported through @angular/fire, not the root `firebase/*`
 * packages, whose separate copy builds instances the app's services cannot
 * take. app.config.ts is not imported either: its environment file is
 * gitignored and its persistent-cache Firestore factory stalls Karma's
 * teardown, so the emulator-connected instances are provided by their DI
 * tokens.
 *
 * Every signed-in page is visited in one case, the last, with no module torn
 * down after a case and the cases run in declaration order. @angular/fire runs
 * Firestore's callbacks through the injector active at the call, so that case
 * deletes the app while its injector lives, or a timer firing into a destroyed
 * injector fails the run with NG0205 after the cases pass; the afterAll
 * deletes it again for a run that failed first.
 *
 * Before that delete the case waits out the exchange-rate load and the
 * emulator writes still in flight, and destroys the routed pages so their
 * Firestore listeners are closed: a stream still open when the app is deleted
 * rejects later and surfaces as an unhandled error.
 */
import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { DateAdapter } from '@angular/material/core';
import { MatDatepickerIntl } from '@angular/material/datepicker';
import { MatSelect } from '@angular/material/select';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  addDoc,
  deleteDoc,
  doc,
  setDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { routes } from './app.routes';
import { addDays, startOfMonth } from './core/utils/transaction-date.utils';
import { currentScreenView } from './core/services/analytics-screen-view';
import { AuthService } from './core/services/auth.service';
import { CurrencyService } from './core/services/currency.service';
import { HouseholdService } from './core/services/household.service';
import { HouseholdPlansService } from './core/services/household-plans.service';
import { LedgerShareService } from './core/services/ledger-share.service';
import { ThemeService } from './core/services/theme.service';
import { TranslationService } from './core/services/translation.service';
import {
  getDocumentAsOwner,
  setDocumentAsOwner,
  stringField,
  timestampField
} from './core/services/testing/emulator-admin';
import {
  AUDIT_SCHEMES,
  MockAuthService,
  accessibleName,
  auditInView,
  createMockUser,
  echoTranslation,
  expectPageHeadingsInOrder,
  expectPainted,
  headingOutline,
  keepTheThemeWhereFound,
  runAxe,
  styleRules,
  tokenValue,
  unexpectedViolations,
  withScheme,
  withTheme,
  provideNoMotion
} from './core/services/testing';
import { BUDGET_TABS } from './features/budgets/budgets.component';
import { REPORT_TABS } from './features/reports/reports.component';
import { silenceFirebaseWarnings } from './core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from './core/services/testing/provider-keys';

// Declaration order matters here: the final spec shuts the shared Firebase
// app down, so no spec may run after it. Random ordering would break that.
jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();
stripProviderKeys();

describe('App routes (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const STORAGE_HOST = '127.0.0.1';
  const STORAGE_PORT = 9199;
  const AUTH_URL = 'http://127.0.0.1:9099';
  // Raised from 60s when the axe pass joined expectPage: nine routes plus
  // the tab variants, and `color-contrast` — the rule with the most to say
  // here, and the slowest — costs a few seconds on a page the size of the
  // dashboard. Raised again when /household's member view joined: a second
  // household page, with the rows, cards and members of a formed household.
  // Raised to 300s when every pass began running once per scheme, and the
  // cards below the fold and the recurring rules joined: from 11 passes to
  // 36.
  const WALKTHROUGH_TIMEOUT = 300000;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  // The seeded row the walkthrough shares into its household.
  let blueBottleId: string;
  // The seeded orange category. The recurring rules sit in it, so the
  // tiles that draw their glyph on its colour are swept in both schemes.
  let groceriesId: string;
  let mockAuth: MockAuthService;
  let harness: RouterTestingHarness;
  /**
   * The running case's ThemeService, which every pass forces each scheme
   * through: taken by takeThemeService, let go by restoreTheme. The
   * describe's afterAll lets go of it as well, without restoreTheme's flush,
   * for a case a timeout abandoned: jasmine moves on while that case's body
   * runs, and the body's own restoreTheme then does nothing, where it would
   * reset the preference and tick whichever module is current by then, in a
   * later spec. The flush itself, run from the afterAll, would come after
   * keepTheThemeWhereFound's afterEach and could stamp a class on <html>
   * after both were put back.
   *
   * The walkthrough sets its theme to the first audit scheme before its first
   * page, not 'system', which follows the host (dark on a dark Mac, light on
   * CI), so between its passes it renders the same scheme on every host.
   */
  let themeService: ThemeService | undefined;

  // Polls until the rendered DOM satisfies the predicate; flushes change
  // detection between polls because Firestore listener callbacks arrive
  // outside the harness's knowledge.
  async function waitForDom(label: string, predicate: () => boolean, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      harness.detectChanges();
      if (predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  function pageText(): string {
    return (harness.routeNativeElement?.ownerDocument.body.textContent ?? '');
  }

  /**
   * Opens `url` and waits for its landmark, its data and every loading spinner
   * to go before the checks each route gets. A pass audits whatever has
   * rendered, and a landmark can render above a section still loading:
   * /settings' categories and sign-in activity after its profile, /reports'
   * tabs after its title.
   */
  async function expectPage(
    url: string,
    landmark: string,
    data?: string,
    screenClass?: string
  ): Promise<void> {
    await harness.navigateByUrl(url);
    await waitForDom(`${url} landmark "${landmark}"`, () => pageText().includes(landmark));
    if (data) {
      await waitForDom(`${url} data "${data}"`, () => pageText().includes(data));
    }
    // A pass audits whatever has rendered, and a landmark can render above
    // a section still loading: /settings' categories and sign-in activity
    // load after its profile, and /reports' tabs after its title.
    await waitForDom(
      `${url} loaded`,
      () => !harness.routeNativeElement?.querySelector('app-loading-spinner')
    );
    expectScreenName(url, screenClass);
    expectCurrentRouteMarked(url);
    await expectNoAxeViolations(url);
  }

  /**
   * An axe-core pass over the page just opened, WCAG 2.0 A and AA (axe's
   * wcag2a and wcag2aa tags).
   *
   * Asserted inside expectPage for the same reason expectCurrentRouteMarked
   * is: every route this spec visits gets it, so the sweep widens whenever
   * the walkthrough does, and nobody has to remember. The options — what is
   * disabled, what is deliberately left on, and the three harness
   * constraints that bound what any of it can mean — live in
   * core/services/testing/axe.ts, and the harness itself is proven against a
   * deliberately broken fixture in its own unit spec.
   *
   * Scoped to `routeNativeElement`, never the document: Karma's debug.html
   * owns the `<html>` element, a banner and its own headings, and auditing
   * the test runner's chrome would report failures nobody can fix here.
   *
   * The violation classes that still stand are frozen per route in
   * `KNOWN_VIOLATIONS`, each with its reason in `KNOWN_VIOLATION_REASONS`.
   * Anything else fails. A class is frozen rather than fixed inside a gate
   * because each fix is a production change to a surface the gate has no
   * business touching; frozen, it stays visible and named instead of
   * nobody's problem.
   *
   * Every pass runs once per scheme in `AUDIT_SCHEMES`, forced through the
   * real ThemeService, so a pair that fails only in the scheme the host
   * does not resolve to (light on a dark Mac, dark on CI) still fails here.
   *
   * Then the page's headings are ordered, once, since a scheme cannot move
   * one: `pageHeadingsOutOfOrder`, axe's `heading-order` plus a line when the
   * first heading a reader reaches is not an h1. It fails a heading more than
   * one level under the heading before it, a page that opens below h1, and a
   * page with no heading at all. `heading-order` is best practice, outside the
   * two tags, so the pass itself never asks it.
   *
   * The routes this reaches are /login, signed out, where the redirect case
   * lands, and the walkthrough's: /dashboard (its top,
   * then the spending legend and the budget widget scrolled into view, and
   * once a rule exists, Upcoming), /transactions, /budgets (its Budgets tab,
   * with the overview scrolled into view, then its Recurring tab with an
   * active rule and a paused one, then its Goals tab with a goal's header,
   * progress, items, note and actions scrolled into view), /reports (its
   * first tab, then its Forecast tab's header and summary once a rule exists),
   * /settings, /data, /import/file (its empty upload step, with the upload
   * area's contents scrolled into view), /household (its setup state, then
   * its member view before and after the household's own budget and goal
   * are made, and the switcher's open panel over two memberships, once the
   * walkthrough's account forms its households) and /about. Every other
   * route is **unswept**: /lock, /ai, /search-history and /import/history
   * are never visited — see docs/emulator-blind-spots.md.
   */
  async function expectNoAxeViolations(url: string): Promise<void> {
    const element = harness.routeNativeElement;
    if (!element) {
      throw new Error(`No routed element to audit for ${url}`);
    }

    for (const scheme of AUDIT_SCHEMES) {
      await withScheme(requireThemeService(), scheme, async () => {
        // runAxe finishes the transitions already running, but not one that
        // has yet to start: the quick filters bind "This month" from a
        // zero-delay timer, and a class landing during the pass would move
        // mid-audit. Let such timers land first.
        await new Promise(resolve => setTimeout(resolve));
        harness.detectChanges();

        const results = await runAxe(element);

        expect(unexpectedViolations(results, url))
          .withContext(`axe-core (wcag2a, wcag2aa) violations on ${url} in the ${scheme} scheme beyond the frozen ones`)
          .toEqual([]);
      });
    }

    await expectPageHeadingsInOrder(element, url);
  }

  /**
   * The same pass, once per scheme, over one card or list of the page just
   * opened, scrolled into the band axe can score.
   *
   * A page pass never scores what starts below Karma's frame: every page
   * sits in the shell's fixed scroller, and axe skips a node under a fixed
   * ancestor once its top is past the viewport's bottom (`auditInView`, in
   * core/services/testing/axe.ts). The node must fit between the header and
   * that bottom once centred, about 285px where the frame is 413px tall, so
   * a tall card is audited as its parts.
   */
  async function expectNoAxeViolationsInView(url: string, selector: string): Promise<void> {
    const node = harness.routeNativeElement?.querySelector(selector);
    if (!node) {
      throw new Error(`No ${selector} to audit on ${url}`);
    }

    for (const scheme of AUDIT_SCHEMES) {
      await withScheme(requireThemeService(), scheme, async () => {
        harness.detectChanges();

        const results = await auditInView(node);

        expect(unexpectedViolations(results, url))
          .withContext(
            `axe-core (wcag2a, wcag2aa) violations in ${selector} on ${url} in the ${scheme} scheme beyond the frozen ones`
          )
          .toEqual([]);
      });
    }
  }

  function requireThemeService(): ThemeService {
    if (!themeService) {
      throw new Error('No ThemeService to force a scheme through: a case takes one with takeThemeService before its first pass');
    }
    return themeService;
  }

  /**
   * Takes the running case's ThemeService for every pass to force each scheme
   * through. A case that takes it calls restoreTheme in a finally, and
   * keepTheThemeWhereFound's afterEach then puts back the theme classes the
   * case found, so the case after it, and the smoke files after this one,
   * start from them.
   */
  function takeThemeService(): ThemeService {
    themeService = TestBed.inject(ThemeService);
    return themeService;
  }

  /**
   * Puts the running case's theme preference back on 'system' and flushes
   * it, before keepTheThemeWhereFound's afterEach puts both classes on <html>
   * back as the case found them.
   *
   * The preference goes first: ThemeService stamps a class whenever the
   * effective theme changes, so classes put back before it is flushed would
   * be overwritten on the next tick, and a forced scheme would leak into the
   * case or the smoke files that run after it (ADR 0151). Safe to call twice;
   * the second call does nothing.
   */
  function restoreTheme(): void {
    const service = themeService;
    if (!service) return;
    themeService = undefined;
    service.setTheme('system');
    TestBed.inject(NgZone).run(() => TestBed.tick());
  }

  /**
   * The navigation link for the page just opened claims it, and no other
   * link does (ADR 0055).
   *
   * Asserted inside expectPage rather than as its own case, so every route
   * this spec visits checks it. What it adds over the component specs is
   * real navigation through the real route configuration: the attribute has
   * to keep up with the router, and a stubbed router cannot show that.
   *
   * Gated on a link for the route actually being on screen. The surfaces
   * this harness renders do not carry all nine destinations — /settings,
   * /data, /household and /about have no link here — and a route with no
   * link is not a failure. The gate tests for the anchor, not the
   * attribute, so a regression that drops aria-current still fails on every
   * route that does have one. Where both surfaces render they mark the same
   * route, so the assertion is on the distinct set of destinations rather
   * than a count.
   */
  function expectCurrentRouteMarked(url: string): void {
    const doc = harness.routeNativeElement?.ownerDocument;
    if (!doc?.querySelector(`a.nav-item[href="${url}"]`)) return;

    const marked = new Set(
      Array.from(
        doc.querySelectorAll<HTMLAnchorElement>('a.nav-item[aria-current="page"]')
      ).map(link => link.getAttribute('href'))
    );

    expect(Array.from(marked))
      .withContext(`links marking themselves current on ${url}`)
      .toEqual([url]);
  }

  /**
   * The shell's two navigation landmarks carry names, and not the same one.
   *
   * At Karma's tablet width the sidebar exists only inside the overlay
   * drawer, so the drawer is opened the way a reader opens it, through the
   * header's menu button. The bottom nav is in the document at every width,
   * shown by class. The drawer is closed again before anything else runs,
   * so no later axe pass audits a page behind its backdrop.
   */
  async function expectLandmarksNamed(): Promise<void> {
    const shell = harness.routeNativeElement;
    if (!shell) {
      throw new Error('No shell to read the navigation landmarks from');
    }
    const menuButton = () => shell.querySelector<HTMLButtonElement>('app-header .menu-button');
    expect(menuButton()).withContext('the header menu button').not.toBeNull();

    menuButton()!.click();
    await waitForDom('the navigation drawer', () => !!shell.querySelector('.sidebar-drawer app-sidebar nav'));

    const labels = Array.from(
      shell.querySelectorAll<HTMLElement>('nav'),
      nav => (nav.getAttribute('aria-label') ?? '').trim()
    );
    expect(labels.length).withContext('navigation landmarks with the drawer open').toBe(2);
    expect(labels.every(label => label !== ''))
      .withContext(`every navigation landmark is named: ${JSON.stringify(labels)}`)
      .toBeTrue();
    expect(new Set(labels).size)
      .withContext(`no two navigation landmarks share a name: ${JSON.stringify(labels)}`)
      .toBe(labels.length);

    menuButton()!.click();
    await waitForDom('the navigation drawer closed', () => !shell.querySelector('.sidebar-drawer'));
  }

  /**
   * The screen name analytics would report for the page just navigated to.
   *
   * Worth asserting here rather than only in the unit spec: this is a real
   * activated router state built from the real route configuration, so it
   * catches the case a synthetic snapshot cannot — a route nested or renamed
   * in app.routes.ts silently changing what GA4 calls the screen. The names
   * are a published contract in three places at once (docs/analytics.md, the
   * web transport, and the hand-written iOS one), and this is what keeps all
   * three describing the same screen.
   *
   * The screen class is read from the activated snapshot's component, which
   * the router fills in only once a lazy route resolves, so a real navigation
   * is what shows a page still reporting its own selector rather than
   * 'unknown'.
   */
  function expectScreenName(
    url: string,
    screenClass?: string,
    expected = url.replace(/^\//, '').split('?')[0]
  ): void {
    const screen = currentScreenView(TestBed.inject(Router));

    expect(screen?.screenName).withContext(`screen_name for ${url}`).toBe(expected);
    if (screenClass) {
      // screen_class reads the activated snapshot's component, which the
      // router fills in from the loaded component only after a lazy route
      // resolves. Asserting it on a real navigation is what proves a page
      // still reports its own selector rather than 'unknown' now that every
      // child route loads on demand.
      expect(screen?.screenClass).withContext(`screen_class for ${url}`).toBe(screenClass);
    }
  }

  // beforeAll takes an explicit 30 s rather than Jasmine's 5000 ms default: a
  // cold emulator's first anonymous sign-in and the seed writes can take
  // longer than that on a loaded machine. A timed-out beforeAll is reported
  // as a suite error, and Karma ends the run there: every smoke case not yet
  // run is lost, not only this file's.
  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `route-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    storage = getStorage(app);
    connectStorageEmulator(storage, STORAGE_HOST, STORAGE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    // Seed a category, two transactions (one foreign-currency) and a budget so
    // the pages exercise their real Firestore read paths, mirroring the shapes
    // TransactionService.addTransaction / BudgetService write.
    const now = Timestamp.now();
    const categoryRef = await addDoc(collection(firestore, `users/${uid}/categories`), {
      userId: uid,
      name: 'Groceries',
      icon: 'shopping_cart',
      color: '#FF9800',
      type: 'expense',
      order: 0,
      isActive: true,
      isDefault: false
    });
    groceriesId = categoryRef.id;

    const transactionBase = {
      userId: uid,
      type: 'expense',
      categoryId: categoryRef.id,
      date: now,
      createdAt: now,
      updatedAt: now,
      isRecurring: false
    };
    blueBottleId = (await addDoc(collection(firestore, `users/${uid}/transactions`), {
      ...transactionBase,
      amount: 6.4,
      currency: 'USD',
      amountInBaseCurrency: 6.4,
      exchangeRate: 1,
      description: 'Blue Bottle Coffee'
    })).id;
    await addDoc(collection(firestore, `users/${uid}/transactions`), {
      ...transactionBase,
      amount: 3800,
      currency: 'JPY',
      amountInBaseCurrency: 25.42,
      exchangeRate: 1 / 149.5,
      description: 'Tokyo Dinner'
    });

    await addDoc(collection(firestore, `users/${uid}/budgets`), {
      userId: uid,
      categoryId: categoryRef.id,
      name: 'Groceries Budget',
      amount: 300,
      currency: 'USD',
      period: 'monthly',
      startDate: now,
      spent: 50,
      isActive: true,
      alertThreshold: 80,
      createdAt: now,
      updatedAt: now
    });
  }, 30000);

  afterAll(async () => {
    // Normally already done at the end of the walkthrough spec; this is the
    // safety net if a spec failed before reaching it.
    themeService = undefined;
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(async () => {
    mockAuth = new MockAuthService();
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
        { provide: AuthService, useValue: mockAuth }
      ],
      // Keep the module (and its injector) alive after the spec: Firestore
      // timers scheduled through @angular/fire's zone wrapper re-enter the
      // capturing injector when they fire, and a destroyed injector turns
      // those late no-op callbacks into NG0205 crashes in afterAll.
      teardown: { destroyAfterEach: false }
    });
    harness = await RouterTestingHarness.create();
  });

  // No Firestore API is exercised on this path (mocked AuthService + login
  // page only), so it is safe to run under its own short-lived injector.
  it('redirects unauthenticated visitors to the login page', async () => {
    await harness.navigateByUrl('/dashboard');
    expect(TestBed.inject(Router).url).toBe('/login');
    await waitForDom('login landmark', () => pageText().includes('app.title'));

    // The page's lead line wears a role alias, which ships because a
    // template names it: on the real route it paints the token the alias
    // stands for, in each scheme. The Karma page's stylesheet comes from
    // the same Tailwind config as the shipped one, whose content leaves
    // specs out, so a utility only a spec names ships no rule: `.ring`,
    // the bare focus halo, among them.
    const lead = harness.routeNativeElement?.querySelector<HTMLElement>('p.text-fg-secondary');
    expect(lead).withContext("the login page's lead line").toBeTruthy();
    if (lead) {
      for (const scheme of AUDIT_SCHEMES) {
        withTheme(scheme, () => {
          const token = tokenValue('--text-secondary');
          expect(getComputedStyle(lead).color)
            .withContext(`the lead line's colour in the ${scheme} scheme, against --text-secondary`)
            .toBe(token);
        });
      }
    }
    const selectors = styleRules().map(({ rule }) => rule.selectorText);
    expect(selectors)
      .withContext('the Tailwind sheet is read: the alias the lead line wears is in it')
      .toContain('.text-fg-secondary');
    expect(selectors.filter(selector => /\.ring(?![\w-])/.test(selector)))
      .withContext('rules for the bare focus halo, a word only specs hold')
      .toEqual([]);

    takeThemeService();
    try {
      await expectNoAxeViolations('/login');
    } finally {
      restoreTheme();
    }
  }, 20000);

  it(
    'renders every main page with its landmark and seeded data',
    async () => {
      // The mock user's id must match the emulator uid so the services'
      // users/{uid}/… reads pass the isOwner Firestore rules. It stored the
      // ISO date format, which a picker shows only through the app's adapter.
      /**
       * The emulator's own uid, so the services' `users/{uid}/…` reads pass
       * the isOwner rules, with the ISO date format stored, which a picker
       * shows only through the app's adapter.
       */
      const user = createMockUser(uid);
      mockAuth.setMockUser({ ...user, preferences: { ...user.preferences, dateFormat: 'YYYY-MM-DD' } });

      // Forced before the first page rather than left on 'system', which
      // follows the host (dark on a dark Mac, light on CI): between its
      // passes the walkthrough renders the same scheme on every host.
      takeThemeService().setTheme(AUDIT_SCHEMES[0]);

      try {
        await expectPage('/dashboard', 'dashboard.title', 'Blue Bottle Coffee', 'app-dashboard');
        await expectLandmarksNamed();

        // Every component checks with OnPush (ADR 0024), so a view only
        // repaints when something marks it dirty. Both seeded transactions are
        // dated today, so the period totals must fall to zero on last month and
        // come back on this month. The recent-transactions list is deliberately
        // not the probe: it shows the last five regardless of period.
        //
        // A stale view here is the failure mode OnPush introduces, and no
        // TestBed spec catches it — fixture.detectChanges() checks the view
        // whether or not anything marked it.
        /**
         * The dashboard's figures, the OnPush probe (ADR 0024): both seeded rows
         * are dated today, so the totals fall to zero on last month and come
         * back on this month only if the view is marked dirty, which no TestBed
         * spec shows since detectChanges checks a view either way. The recent
         * list is not the probe, as it shows the last five whatever the period.
         */
        const statValues = () =>
          Array.from(
            harness.routeNativeElement?.ownerDocument.querySelectorAll('.stat-value') ?? []
          ).map(el => (el as HTMLElement).innerText);
        const periodToggles =
          harness.routeNativeElement?.ownerDocument.querySelectorAll<HTMLElement>(
            '.mat-button-toggle-button'
          );
        expect(periodToggles?.length).toBeGreaterThan(1);
        await waitForDom('dashboard totals for this month', () =>
          statValues().some(v => /[1-9]/.test(v))
        );

        periodToggles?.[1]?.click();
        await waitForDom('dashboard totals repainted for last month', () => {
          const values = statValues();
          return values.length > 0 && values.every(v => !/[1-9]/.test(v));
        });

        periodToggles?.[0]?.click();
        await waitForDom('dashboard totals repainted back to this month', () =>
          statValues().some(v => /[1-9]/.test(v))
        );

        // The cards below the fold, where the category glyphs are: the
        // spending legend's tiles and the budget widget's icons.
        await waitForDom(
          'the spending legend and the budget widget, each with its item',
          () =>
            !!harness.routeNativeElement?.querySelector('app-spending-chart .legend-list .legend-item')
            && !!harness.routeNativeElement?.querySelector('app-budget-progress .budget-item')
        );
        await expectNoAxeViolationsInView('/dashboard', 'app-spending-chart .legend-list');
        await expectNoAxeViolationsInView('/dashboard', 'app-budget-progress');

        // #497: an expense whose category the catalog lacks (one deleted, or
        // written on another device) names its legend row with the catalog's
        // word for one, in the reader's language. No catalog is served here,
        // so the row reads the key, where the English literal it replaced
        // read "Unknown". Above every seeded total, so it ranks in the
        // legend's top six; deleted before any other page can read it.
        const legendNames = (): string[] =>
          Array.from(harness.routeNativeElement?.querySelectorAll('app-spending-chart .legend-name') ?? [])
            .map(el => el.textContent?.trim() ?? '');
        /**
         * An expense in a category the catalog lacks, above every seeded total
         * so its row ranks in the legend's top six, and deleted before any
         * other page can read it.
         */
        const goneRef = await addDoc(collection(firestore, `users/${uid}/transactions`), {
          userId: uid,
          type: 'expense',
          categoryId: 'smoke-gone',
          amount: 100,
          currency: 'USD',
          amountInBaseCurrency: 100,
          exchangeRate: 1,
          description: 'Gone category row',
          date: Timestamp.now(),
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          isRecurring: false
        });
        try {
          await waitForDom('the legend row of a category the catalog lacks', () =>
            legendNames().includes('common.unknownCategory')
          );
          expect(legendNames())
            .withContext('legend names: a category the catalog lacks reads the catalog\'s word for one, the key here, not the English "Unknown" it replaced (#497)')
            .not.toContain('Unknown');
        } finally {
          await deleteDoc(goneRef);
        }
        await waitForDom('the legend without the deleted row', () =>
          !legendNames().includes('common.unknownCategory')
        );

        await expectPage('/transactions', 'transactions.title', 'Blue Bottle Coffee');
        // #497: each filter's All option is bound to undefined, which Material
        // reads as a reset unless the select can select it: the trigger then
        // showed nothing and the field its resting label. With no filter set,
        // every select reads All, the key here, as no catalog is served. No
        // goal is seeded, so the goal select is absent and four render.
        /**
         * What each filter select's trigger shows, read a turn after the first
         * pass, since ngModel hands each select its value a microtask after it.
         */
        const filterTriggers = (): string[] =>
          Array.from(harness.routeNativeElement?.querySelectorAll('.filter-grid mat-select') ?? [])
            .map(select => select.querySelector('.mat-mdc-select-value')?.textContent?.trim() ?? '');
        harness.routeNativeElement?.querySelector<HTMLElement>('app-transaction-filters .filter-toggle')?.click();
        await waitForDom('the filter grid with its selects', () =>
          !!harness.routeNativeElement?.querySelector('.filter-grid mat-select')
        );
        // ngModel hands each select its value a microtask after the first pass.
        await new Promise(resolve => setTimeout(resolve));
        harness.detectChanges();
        expect(filterTriggers())
          .withContext(
            'the filter selects, Type, Category, Currency and Country (no goal is seeded, so no goal select), each showing its All, the key here: ' +
              'an All bound to undefined is a reset Material shows as nothing unless the select can select it (#497)'
          )
          .toEqual(Array<string>(4).fill('transactions.all'));
        // #500: a routed page's picker reads the root's adapter, not one its
        // own imports brought.
        const fromInput = harness.fixture.debugElement.query(By.css('.filter-grid input.mat-datepicker-input'));
        expect(fromInput).withContext('the From input').not.toBeNull();
        expect(fromInput.injector.get(DateAdapter) === TestBed.inject(DateAdapter))
          .withContext("the From input's adapter is the root's, not one the routed page's own imports brought (#500)")
          .toBeTrue();
        // The root's adapter shows the account's own format, here the ISO
        // date the mock user stored.
        expect((fromInput.nativeElement as HTMLInputElement).value)
          .withContext("the From date, in the account's YYYY-MM-DD")
          .toMatch(/^\d{4}-\d{2}-\d{2}$/);
        // Each toggle is named from the catalog by the one slotted name,
        // filled with its own field's label. With no catalog served both read
        // the slotted key; the unit spec reads the filled words in each
        // language...
        const toggleNames = (): string[] =>
          Array.from(
            harness.routeNativeElement?.querySelectorAll('.filter-grid mat-datepicker-toggle button') ?? []
          ).map(toggle => accessibleName(toggle));
        const translation = TestBed.inject(TranslationService);
        const echo = spyOn(translation, 't').and.callFake(echoTranslation);
        translation.translationsVersion.update(version => version + 1);
        harness.detectChanges();
        expect(toggleNames())
          .withContext("the From and To toggles through an echoing t, each slotting its own field's key, so the two read apart")
          .toEqual([
            'datepicker.openCalendarFor:{"field":"transactions.from"}',
            'datepicker.openCalendarFor:{"field":"transactions.to"}'
          ]);
        echo.and.callThrough();
        translation.translationsVersion.update(version => version + 1);
        harness.detectChanges();
        expect(toggleNames())
          .withContext(
            'the From and To toggles once the echo is lifted, both the slotted key again as no catalog is served, which every later read of the walkthrough expects'
          )
          .toEqual(['datepicker.openCalendarFor', 'datepicker.openCalendarFor']);
        // ...and the labels its calendar reads are still the root's, where
        // Material's English default stood: an intl a routed parent provided
        // would put the calendar's previous, next and close back in English.
        const fromToggle = harness.fixture.debugElement.query(By.css('.filter-grid mat-datepicker-toggle'));
        expect(fromToggle).withContext('the From toggle').not.toBeNull();
        const toggleIntl = fromToggle.injector.get(MatDatepickerIntl);
        expect(toggleIntl === TestBed.inject(MatDatepickerIntl))
          .withContext("the From toggle's labels are the root's")
          .toBeTrue();
        expect(toggleIntl.openCalendarLabel).withContext("the root's label, the key here").toBe('datepicker.openCalendar');
        await expectNoAxeViolationsInView('/transactions', '.filter-grid');
        // #505: the grid hides Material's subscript, so text that is no date
        // in From showed the error outline and told a screen reader nothing.
        // The reason is the field's description, off the screen, once the
        // reader leaves the field. No catalog is served, so it is the key.
        const from = fromInput.nativeElement as HTMLInputElement;
        /**
         * The words of what describes `input`. The grid takes Material's
         * subscript away, so text in From that is no date is explained by the
         * field's description, off the screen, once the reader leaves it (#505).
         */
        const describedBy = (input: HTMLInputElement): string =>
          (input.getAttribute('aria-describedby') ?? '')
            .split(/\s+/)
            .filter(Boolean)
            .map(id => input.ownerDocument.getElementById(id)?.textContent?.trim() ?? '')
            .join(' ')
            .trim();
        const typeIntoFrom = (text: string): void => {
          from.value = text;
          from.dispatchEvent(new Event('input'));
          from.dispatchEvent(new Event('blur'));
          harness.detectChanges();
        };
        const fromDate = from.value;
        expect(describedBy(from)).withContext('From, holding a date').toBe('');
        typeIntoFrom('next tuesday');
        await waitForDom('the reason From is refused', () => describedBy(from) === 'datepicker.dateInvalid');
        await expectNoAxeViolationsInView('/transactions', '.filter-grid');
        const withDateFormat = (dateFormat: string): void => {
          mockAuth.setMockUser({ ...user, preferences: { ...user.preferences, dateFormat } });
          harness.detectChanges();
        };
        const fromMarkedRefused = (): boolean =>
          !!from.closest('mat-form-field')?.classList.contains('mat-form-field-invalid');
        withDateFormat('DD/MM/YYYY');
        await waitForDom(
          'From, its refused text cleared by a change of date format, neither marked as refused nor described by why',
          () => from.value === '' && !fromMarkedRefused() && describedBy(from) === ''
        );
        withDateFormat('YYYY-MM-DD');
        typeIntoFrom(fromDate);
        await waitForDom('From described by nothing once it reads as a date', () => describedBy(from) === '');
        // The description sort is not walked here: at the harness's width the
        // list is cards, which have no header to sort by. Its collation is
        // held by the list's own spec and by journey 120.

        await expectPage('/budgets', 'budget.title', 'Groceries Budget');
        await expectNoAxeViolationsInView('/budgets', 'app-budget-overview');
        // #446: a link to a tab is followed while the page is open, from a
        // tab the reader chose, and the parameter leaves the URL once read,
        // so the same link taps through a second time.
        /**
         * The budgets page's tabs, walked twice (#446): a link to a tab is
         * followed while the page is open, from a tab the reader chose, and its
         * parameter leaves the URL once read, so the same link taps through a
         * second time. The link is opened at once, with no turn between, so it
         * cannot lean on the strip having reported the reader's choice back.
         */
        const budgetTabs = (): HTMLElement[] =>
          Array.from(harness.routeNativeElement?.querySelectorAll<HTMLElement>('.mdc-tab') ?? []);
        const activeBudgetTab = (): number =>
          budgetTabs().findIndex(tab => tab.classList.contains('mdc-tab--active'));
        const goalsTab = BUDGET_TABS.indexOf('goals');
        for (const visit of ['first', 'second']) {
          budgetTabs()[goalsTab].click();
          harness.detectChanges();
          await waitForDom(`the Goals tab chosen, ${visit} visit`, () => activeBudgetTab() === goalsTab);
          // At once, with no turn between: the link must not depend on the
          // strip having reported the reader's own choice back to the page.
          await harness.navigateByUrl('/budgets?tab=budgets');
          await waitForDom(`the Budgets tab its link names, ${visit} visit`, () => activeBudgetTab() === 0);
          await waitForDom(
            `the tab parameter off the URL, ${visit} visit`,
            () => !TestBed.inject(Router).url.includes('tab=')
          );
        }
        // BUDGET_TABS and REPORT_TABS are what the data hub's ?tab= links are
        // checked against, and this is the only place the real strips render.
        // A tab added to a template without a name added to the list would
        // otherwise leave the hub silently linking at the wrong section.
        expect(
          harness.routeNativeElement?.ownerDocument.querySelectorAll('.mdc-tab').length
        ).withContext('budget tabs').toBe(BUDGET_TABS.length);

        // The title renders above the page's loading gate, so the landmark
        // alone would audit the spinner; a tab label exists only past it.
        await expectPage('/reports', 'reports.title', 'reports.spendingAnalysis');
        await waitForDom(
          'reports chart canvas',
          () => !!harness.routeNativeElement?.ownerDocument.querySelector('canvas')
        );
        // After the canvas, not before: the reports tab strip sits behind the
        // page's loading gate, so it does not exist at the moment the landmark
        // resolves.
        expect(
          harness.routeNativeElement?.ownerDocument.querySelectorAll('.mdc-tab').length
        ).withContext("report tabs, counted once the chart's canvas is drawn, since the strip sits behind the page's loading gate").toBe(REPORT_TABS.length);
        expect(headingOutline(harness.routeNativeElement!))
          .withContext("/reports' first tab: the page's h1, then each card's title an h2 under it, the key here as no catalog is served")
          .toEqual(['h1 reports.title', 'h2 reports.incomeVsExpensesTrend', 'h2 reports.topSpendingCategories']);
        const reportTabBodies: Record<(typeof REPORT_TABS)[number], string> = {
          analysis: 'app-spending-analysis',
          categories: 'app-category-breakdown',
          monthly: 'app-monthly-comparison',
          insights: 'app-insights-tab',
          forecast: 'app-forecast'
        };
        const reportTabs = (): HTMLElement[] =>
          Array.from(harness.routeNativeElement?.querySelectorAll<HTMLElement>('.mdc-tab') ?? []);
        const reportTabShownAlone = (index: number): boolean => {
          const route = harness.routeNativeElement;
          return !!reportTabs()[index]?.classList.contains('mdc-tab--active')
            && REPORT_TABS.every((tab, at) => !!route?.querySelector(reportTabBodies[tab]) === (at === index))
            && !route?.querySelector('app-loading-spinner');
        };
        const reportTabRun: Record<'categories' | 'monthly' | 'insights', string> = {
          categories: '/reports categories',
          monthly: '/reports monthly',
          insights: "/reports insights, a young account's getting-started state, no insight card or narrative drawn"
        };
        for (const tab of ['categories', 'monthly', 'insights'] as const) {
          const index = REPORT_TABS.indexOf(tab);
          reportTabs()[index].click();
          harness.detectChanges();
          await waitForDom(`/reports ${tab}: its tab chosen, its body alone, past its spinner`, () =>
            reportTabShownAlone(index)
          );
          await expectPageHeadingsInOrder(harness.routeNativeElement!, reportTabRun[tab]);
        }
        expect(headingOutline(harness.routeNativeElement!))
          .withContext(
            "/reports insights, the loop's last tab: two expenses dated today meet no detector's data gate and no provider is set up, " +
            "so the getting-started state is all it draws, and no insight card's or narrative's title meets a page run here"
          )
          .toEqual(['h1 reports.title', 'h2 insights.gettingStartedTitle']);
        const pickReportPeriod = (option: 'thisMonth' | 'lastMonth'): void => {
          const toggle = harness.routeNativeElement?.querySelector<HTMLElement>(
            `app-period-selector mat-button-toggle[value="${option}"] .mat-button-toggle-button`
          );
          if (!toggle) {
            throw new Error(`/reports: no period toggle for ${option}`);
          }
          toggle.click();
          harness.detectChanges();
        };
        const monthlyIndex = REPORT_TABS.indexOf('monthly');
        const monthlyShows = (selector: string): boolean =>
          reportTabShownAlone(monthlyIndex)
          && !!harness.routeNativeElement?.querySelector(`app-monthly-comparison ${selector}`);
        reportTabs()[monthlyIndex].click();
        harness.detectChanges();
        await waitForDom('/reports monthly, chosen again: its cards drawn, its body alone, past its spinner', () =>
          monthlyShows('.monthly-comparison')
        );
        pickReportPeriod('lastMonth');
        await waitForDom(
          '/reports monthly on last month: every seeded row is dated today, so it holds none and the tab draws its empty state',
          () => monthlyShows('app-empty-state')
        );
        await expectPageHeadingsInOrder(harness.routeNativeElement!, '/reports monthly on last month, which holds no row');
        expect(headingOutline(harness.routeNativeElement!))
          .withContext("/reports monthly on last month: the page's h1, then the empty state's title an h2 under it, the key here as no catalog is served")
          .toEqual(['h1 reports.title', 'h2 reports.noDataAvailable']);
        pickReportPeriod('thisMonth');
        await waitForDom(
          '/reports monthly back on this month, the period every later read of the walkthrough expects: its cards drawn again',
          () => monthlyShows('.monthly-comparison')
        );

        // Drive the lazily created Forecast tab: its recurring listener only
        // opens on selection, and with no seeded rules it must land on the
        // empty state rather than a broken chart.
        /**
         * The reports tabs, whose last, Forecast, is built on selection: its
         * recurring listener opens only then, and with no rule seeded it has to
         * land on its empty state rather than a broken chart.
         */
        const tabHeaders =
          harness.routeNativeElement?.ownerDocument.querySelectorAll<HTMLElement>('.mdc-tab');
        tabHeaders?.[tabHeaders.length - 1]?.click();
        await waitForDom(
          'forecast empty state',
          () => pageText().includes('reports.forecastNoRulesTitle')
        );
        await waitForDom('/reports forecast, before its first rule: its tab chosen, its body alone', () =>
          reportTabShownAlone(REPORT_TABS.indexOf('forecast'))
        );
        await expectPageHeadingsInOrder(harness.routeNativeElement!, '/reports forecast, before its first rule');

        // Seeded live, after the empty state is proven rather than instead of
        // it: the tab's listener is already open, so a new rule has to reach
        // it without a reload. This is the only place the forecast chart is
        // actually built — the empty state above never constructs a series, so
        // nothing else here exercises the bucketing (issue #268).
        /**
         * When the rules seeded live fall due. The first is seeded once the
         * empty state is proven, so it has to reach the tab's open listener with
         * no reload, and it is the only place the forecast chart is built (#268).
         */
        const inThreeDays = Timestamp.fromDate(addDays(new Date(), 3));
        await addDoc(collection(firestore, `users/${uid}/recurring`), {
          userId: uid,
          name: 'Gym',
          type: 'expense',
          amount: 30,
          currency: 'USD',
          categoryId: groceriesId,
          description: 'Gym membership',
          frequency: { type: 'monthly', interval: 1 },
          startDate: inThreeDays,
          nextOccurrence: inThreeDays,
          isActive: true,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        });
        await waitForDom(
          'forecast chart once a rule arrives',
          () => pageText().includes('reports.forecastProjectedNet')
        );
        // The report period is the current month, comfortably inside the point
        // ceiling, so the chart stays at one point per day and says nothing
        // about bucket width.
        expect(pageText())
          .withContext('bucket caption at one point per day')
          .not.toContain('reports.forecastBucketNote');
        // The forecast's words, each part scrolled into the band axe can
        // score: the header's note and horizon toggles, and the summary's
        // projected net and rate caption.
        await expectNoAxeViolationsInView('/reports', 'app-forecast .forecast-header');
        await expectNoAxeViolationsInView('/reports', 'app-forecast .forecast-summary');
        await waitForDom('/reports forecast, its chart drawn: its tab chosen, its body alone', () =>
          reportTabShownAlone(REPORT_TABS.indexOf('forecast'))
        );
        await expectPageHeadingsInOrder(harness.routeNativeElement!, '/reports forecast, its chart drawn');
        const forecastTab = REPORT_TABS.indexOf('forecast');
        const insightsTab = REPORT_TABS.indexOf('insights');
        for (const visit of ['first', 'second']) {
          reportTabs()[forecastTab].click();
          harness.detectChanges();
          await waitForDom(`/reports forecast chosen by the reader, ${visit} visit`, () =>
            reportTabShownAlone(forecastTab)
          );
          await harness.navigateByUrl('/reports?tab=insights');
          await waitForDom(`/reports insights, the tab its link names, ${visit} visit`, () =>
            reportTabShownAlone(insightsTab)
          );
          await waitForDom(
            `/reports: the tab parameter off the URL, ${visit} visit, so the same link is followed again`,
            () => !TestBed.inject(Router).url.includes('tab=')
          );
        }

        // A paused rule beside the active one, in the same orange category:
        // the Recurring tab draws each rule's glyph on a tile of that colour,
        // and a paused card has to hold its glyph at 4.5:1 too, not fade it.
        await addDoc(collection(firestore, `users/${uid}/recurring`), {
          userId: uid,
          name: 'Magazine',
          type: 'expense',
          amount: 12,
          currency: 'USD',
          categoryId: groceriesId,
          description: 'Magazine subscription',
          frequency: { type: 'monthly', interval: 1 },
          startDate: inThreeDays,
          nextOccurrence: inThreeDays,
          isActive: false,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        });
        await expectPage('/budgets?tab=recurring', 'budget.title', 'Gym');
        await waitForDom('the paused rule, marked paused', () => {
          const text = pageText();
          return text.includes('Magazine') && text.includes('settings.paused');
        });
        await expectNoAxeViolationsInView('/budgets?tab=recurring', 'app-recurring-transactions .recurring-grid');

        // Upcoming lists the active rule, on its tile, once a rule exists; the
        // dashboard's first visit had none.
        await expectPage('/dashboard', 'dashboard.title', 'Gym', 'app-dashboard');
        await waitForDom(
          'Upcoming with the active rule',
          () => !!harness.routeNativeElement?.querySelector('app-upcoming-bills .bill-row')
        );
        await expectNoAxeViolationsInView('/dashboard', 'app-upcoming-bills');

        // A goal with every part its card draws, written through the client so
        // the rules check its shape: a target date, linked money beside the
        // manual contributions, two items with one done, and a note. The
        // linked money puts View transactions beside Contribute in the card's
        // actions. Each part of the card, its actions too, is swept in view.
        // Opened from the dashboard rather than from the Recurring tab: the
        // budgets page reads its ?tab= once, as it is built, so a second visit
        // that reuses it stays on the tab it was on. Deleted once swept, so the
        // pages after this one read what they read before it.
        /**
         * A goal with every part its card draws, written through the client so
         * the rules check its shape; its linked money puts View transactions
         * beside Contribute. Deleted once swept, so the pages after it read what
         * they read before it.
         */
        const goalRef = await addDoc(collection(firestore, `users/${uid}/goals`), {
          userId: uid,
          kind: 'project',
          name: 'Walkthrough trip',
          targetAmount: 800,
          contributedAmount: 120,
          linkedAmount: 80,
          currency: 'USD',
          targetDate: Timestamp.fromDate(addDays(new Date(), 90)),
          items: [
            { name: 'Train tickets', amount: 300, done: true },
            { name: 'Hotel', amount: 500, done: false }
          ],
          note: 'Booked once the dates are fixed',
          isActive: true,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        });
        try {
          await expectPage('/budgets?tab=goals', 'budget.title', 'Walkthrough trip');
          await waitForDom('the goal card with its linked money, its items, its note and its two actions', () => {
            const card = harness.routeNativeElement?.querySelector('app-goal-progress-card');
            return !!card?.querySelector('.goal-progress .linked-breakdown')
              && card.querySelectorAll('.goal-items mat-checkbox').length === 2
              && !!card.querySelector('.goal-note')
              && card.querySelectorAll('mat-card-actions button').length === 2;
          });
          for (const part of ['.goal-header', '.goal-progress', '.goal-items', '.goal-note', 'mat-card-actions']) {
            await expectNoAxeViolationsInView('/budgets?tab=goals', `app-goal-progress-card ${part}`);
          }
        } finally {
          await deleteDoc(goalRef);
        }

        await expectPage('/settings', 'settings.title', 'Test User');
        // The Preferences panel opens expanded, so its four switches were in
        // the pass above, which runs `button-name` without the check that let
        // a switch nobody named pass (axeOptions). Each is named by the words
        // it shows, the key here as no catalog is served, and the section's
        // label names the group around it, not the switch.
        const switchNames = Array.from(
          harness.routeNativeElement?.querySelectorAll(
            'app-security-settings, app-reminder-settings, app-weekly-recap-settings, app-analytics-settings'
          ) ?? [],
          section => {
            const toggle = section.querySelector('button[role="switch"]');
            return toggle ? accessibleName(toggle) : null;
          }
        );
        expect(switchNames)
          .withContext('the app lock, reminders, weekly recap and usage statistics switches, by name')
          .toEqual(['appLock.enable', 'settings.reminderNotificationsEnable', 'settings.weeklyRecapEnable', 'analytics.enable']);
        const accessibilitySwitchNames = Array.from(
          harness.routeNativeElement?.querySelectorAll('app-accessibility-settings button[role="switch"]') ?? [],
          toggle => accessibleName(toggle)
        );
        expect(accessibilitySwitchNames)
          .withContext(
            'the high contrast, reduced motion and single-key shortcuts switches, each named by the words its own label shows and not by its hint, the key here as no catalog is served'
          )
          .toEqual(['settings.highContrast', 'settings.reducedMotion', 'settings.characterShortcuts']);
        expect(headingOutline(harness.routeNativeElement!).filter(line => line.startsWith('h2 ')))
          .withContext("/settings' h2s: each section of the Preferences panel, in the order it shows them, the key here as no catalog is served")
          .toEqual([
            'h2 settings.theme',
            'h2 settings.accessibility',
            'h2 appLock.settingsTitle',
            'h2 settings.reminderNotifications',
            'h2 settings.weeklyRecap',
            'h2 analytics.settingsTitle',
            'h2 settings.securityActivity'
          ]);
        // The hub counts each stored kind through a server-side aggregate. The
        // seeded categories prove the counts land as numbers rather than as the
        // dash a failed aggregate would leave behind.
        await expectPage('/data', 'data.title', undefined, 'app-data-hub');
        await waitForDom(
          'a stored-kind count',
          () =>
            Array.from(
              harness.routeNativeElement?.ownerDocument.querySelectorAll<HTMLElement>(
                '.kind-count'
              ) ?? []
            ).some(cell => /^\d+$/.test(cell.textContent?.trim() ?? ''))
        );
        // The upload step at rest, nothing picked: the route has no guard. The
        // upload area starts below the frame's fold, so its contents are swept
        // in view as well as by the page's pass. The zone around them is
        // taller than the band axe can score, by its padding.
        await expectPage('/import/file', 'import.title', undefined, 'app-import-wizard');
        await expectNoAxeViolationsInView('/import/file', 'app-file-dropzone .dropzone-content');
        const importBack = harness.routeNativeElement?.querySelector('.wizard-header .back-button');
        expect(importBack ? accessibleName(importBack) : null)
          .withContext("the import header's Back, named by the key that says where it goes, as no catalog is served there")
          .toBe('import.backToTransactions');
        // A signed-in account with no household lands on the setup. The
        // household listeners the page opens close when it is left, and it is
        // left here, well before the app is deleted below: a listener still
        // streaming into deleteApp surfaces as an unhandled error.
        await expectPage('/household', 'household.title', 'household.setup.createTitle', 'app-household');

        // The member view, swept too: it holds most of the page's markup. The
        // account forms two households through the service's own commits,
        // which the rules check, so the header's switcher lists two
        // memberships; the page shows the one formed last. One invite written
        // the way the callable writes it puts the mail-status copy on the
        // page. One seeded row is shared into the household shown the way the
        // app shares one, so the view has a shared row to show; the other
        // stays private and must not show.
        await setDoc(doc(firestore, `users/${uid}`), {
          email: 'test@example.com',
          displayName: 'Test User',
          createdAt: Timestamp.now(),
          lastLoginAt: Timestamp.now(),
          preferences: { baseCurrency: 'USD', language: 'en' }
        });
        const householdService = TestBed.inject(HouseholdService);
        await householdService.create('Away');
        const householdId = await householdService.create('Home');
        // share() resolves once the row names the household, whether or not
        // its copy was written (a refused copy is left to the sweep), so the
        // row showing below is what proves the rules took the copy.
        await TestBed.inject(LedgerShareService).share([blueBottleId], householdId);
        const stored = await getDocumentAsOwner(`households/${householdId}`);
        await setDocumentAsOwner(`householdInvites/${householdId}_walkthrough-invitee`, {
          householdId: stringField(householdId),
          householdCreatedAt: { timestampValue: String(stored?.['createdAt']?.['timestampValue']) },
          householdName: stringField('Home'),
          inviterUid: stringField(uid),
          inviterName: stringField('Test User'),
          inviterEmail: stringField('test@example.com'),
          inviteeUid: stringField('walkthrough-invitee'),
          inviteeEmail: stringField('robin@example.test'),
          locale: stringField('en'),
          createdAt: timestampField(),
          expiresAt: timestampField(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
          mail: stringField('held')
        });
        // Still on /household: the page swaps to the member view as the
        // listeners hear the household, with no navigation to wait on.
        await waitForDom('the member view, with its shared row, its plans section, its members and its pending invite', () => {
          const text = pageText();
          return ['Blue Bottle Coffee', 'household.plans.empty', 'household.members.dissolveHeading',
            'household.members.mailHeld'].every(shown => text.includes(shown));
        });
        expect(pageText()).withContext('a row not shared stays private').not.toContain('Tokyo Dinner');
        await expectNoAxeViolations('/household');
        // The household's own budget and goal, with a contribution, made
        // through the plans service the page provides and feeds, so the
        // section's cards are swept as well as its empty state.
        const plans = harness.fixture.debugElement.query(By.css('app-household')).injector.get(HouseholdPlansService);
        const today = new Date();
        await plans.createBudget({
          name: 'Walkthrough budget',
          categoryIds: ['food'],
          amount: 200,
          currency: 'USD',
          period: 'monthly',
          startDate: startOfMonth(today)
        });
        const goalId = await plans.createGoal({ name: 'Walkthrough goal', targetAmount: 500, currency: 'USD' });
        await plans.addContribution(goalId, 25, today);
        // Counted, not counting: a card still waiting on a feed replaces its
        // figures, progress bar and contributions list with one line.
        await waitForDom('the plans section with its budget, its goal and its contribution', () => {
          const text = pageText();
          const section = harness.routeNativeElement?.querySelector('app-household-plans');
          return ['Walkthrough budget', 'Walkthrough goal'].every(shown => text.includes(shown))
            && !text.includes('household.plans.empty')
            && !text.includes('household.plans.counting')
            && section?.querySelectorAll('mat-progress-bar').length === 2
            && !!section.querySelector('li.contribution .contribution-delete');
        });
        const householdNameOf = (selector: string): string | null => {
          const control = harness.routeNativeElement?.querySelector(selector);
          return control ? accessibleName(control) : null;
        };
        expect(householdNameOf('app-household-members button.invite-revoke'))
          .withContext("the held invite's Revoke, named by the key that slots its invitee in, as no catalog is served")
          .toBe('household.members.revokeNamed');
        expect(householdNameOf('app-household-plans button.plan-contribute'))
          .withContext("the Walkthrough goal's Add contribution, named by the key that slots its goal in")
          .toBe('household.plans.addContributionTo');
        // The switcher's panel renders in the overlay container, outside the
        // routed element the page-level pass audits, so it is swept on its own
        // and closed before that pass.
        const page = harness.routeNativeElement?.ownerDocument;
        harness.routeNativeElement
          ?.querySelector<HTMLElement>('.household-switcher-select .mat-mdc-select-trigger')
          ?.click();
        await waitForDom(
          'the switcher panel over two memberships and the setup choice',
          () => page?.querySelectorAll('.mat-mdc-select-panel .switcher-choice').length === 3
        );
        /**
         * The switcher's open panel, which renders in the overlay container,
         * outside the routed element the page pass audits, so it is swept on
         * its own and closed before that pass.
         */
        const switcherPanel = page?.querySelector('.mat-mdc-select-panel');
        if (!switcherPanel) throw new Error('No switcher panel to audit on /household');
        for (const scheme of AUDIT_SCHEMES) {
          await withScheme(requireThemeService(), scheme, async () => {
            harness.detectChanges();
            const results = await runAxe(switcherPanel);
            expect(unexpectedViolations(results, '/household (switcher panel)'))
              .withContext(
                `axe-core (wcag2a, wcag2aa) violations on the /household switcher panel in the ${scheme} scheme`
              )
              .toEqual([]);
            const choices = Array.from(switcherPanel.querySelectorAll<HTMLElement>('.switcher-choice'));
            expect(choices.length).withContext('the two households and the setup, painted').toBe(3);
            for (const choice of choices) {
              const words = choice.querySelector<HTMLElement>(':scope > .mdc-list-item__primary-text');
              const name = words?.querySelector<HTMLElement>(':scope > span:not(.switcher-role)');
              const chosenFill =
                choice.classList.contains('mdc-list-item--selected') && !choice.classList.contains('mat-mdc-option-active');
              const where = `the /household switcher's ${name?.textContent?.trim() ?? 'setup'} choice in the ${scheme} scheme, axe leaving its words undecided on the panel's layers`;
              if (choice.classList.contains('switcher-setup')) {
                expectPainted(words, chosenFill ? '--mat-sys-on-secondary-container' : '--color-primary-text', where);
                continue;
              }
              expectPainted(name ?? null, chosenFill ? '--mat-sys-on-secondary-container' : '--mat-sys-on-surface', `${where}: its name`);
              expectPainted(choice.querySelector('.switcher-role'), '--text-secondary', `${where}: the role of a household the account formed`);
            }
          });
        }
        harness.fixture.debugElement.query(By.css('mat-select.household-switcher-select')).injector.get(MatSelect).close();
        await waitForDom('the switcher panel closed', () => !page?.querySelector('.mat-mdc-select-panel'));
        expectScreenName('/household', 'app-household');
        expectCurrentRouteMarked('/household');
        await expectNoAxeViolations('/household');
        // The household's own address reaches the same page through a child
        // with no component of its own: named by its template, never the id,
        // and classed as the page.
        await harness.navigateByUrl(`/household/${householdId}`);
        expectScreenName(`/household/${householdId}`, 'app-household', 'household/:hid');
        // The about page has no seeded data of its own, so the landmark is the
        // whole assertion: what it proves is that the route resolves its
        // component at all, which is the part that changed when the layout's
        // children stopped being imported eagerly.
        await expectPage('/about', 'about.title', undefined, 'app-about');
        expect(TestBed.inject(Router).url).toBe('/about');

        // The household page is closed, and its listeners with it; the
        // erasure path dissolves with one-shot reads and needs none.
        await householdService.deleteAll();

        // Drain in-flight async work before shutting Firebase down, so nothing
        // races the teardown into the afterAll window: the exchange-rate
        // initialization chain (Firestore cache read + external fetch) is the
        // long pole, plus a grace tick for fire-and-forget emulator writes.
        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        await new Promise(resolve => setTimeout(resolve, 500));

        // Destroy the routed components first (teardown is disabled, so nothing
        // else will): their ngOnDestroy hooks close the Firestore listeners,
        // which must not still be streaming when the app is deleted below —
        // terminated streams reject asynchronously and would surface as
        // unhandled errors in afterAll.
        harness.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));

        // Stop all remaining Firestore streams/timers while this spec's
        // injector is still alive (see header comment).
        await deleteApp(app);
        await new Promise(resolve => setTimeout(resolve, 300));
      } finally {
        restoreTheme();
      }
    },
    WALKTHROUGH_TIMEOUT
  );
});
