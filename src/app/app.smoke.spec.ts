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
 *
 * A second describe opens the welcome a new account meets on arrival
 * (ADR 0250): an account whose stored preferences carry no
 * `onboardingCompleted` opens it over the dashboard, through the shell's own
 * effect, and its last step holds one filled button, Add a transaction, with
 * Done beside it stroked. Its case brings a client of its own online and
 * deletes it in afterEach (docs/testing.md, *Six connections to the
 * emulator*); no module is torn down after it, and afterEach destroys the
 * routed page by hand.
 *
 * A third describe reads three states the walkthrough passes over, each case
 * on a client of its own in the same way: the transaction form's dialog
 * while its save is out, swept by axe in both schemes; the dashboard's
 * Upcoming Bills and weekly recap before the recurring rules have answered;
 * and the end of the quick filters' row on a phone.
 *
 * A fourth describe opens Reports' Insights tab over an account old enough
 * for a detector to answer, with a provider set up, so the insight cards and
 * the written narrative the walkthrough's young account never draws meet a
 * page's outline and axe. The months it seeds are its own account's and move
 * no count read above.
 */
import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MediaMatcher } from '@angular/cdk/layout';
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
import { BehaviorSubject, Subject, switchMap, take } from 'rxjs';
import { routes } from './app.routes';
import { addDays, addMonths, startOfMonth } from './core/utils/transaction-date.utils';
import { currentScreenView } from './core/services/analytics-screen-view';
import { pageFields } from './core/config/analytics.config';
import { AIStrategyService } from './core/services/ai-strategy.service';
import { AuthService } from './core/services/auth.service';
import { CurrencyService } from './core/services/currency.service';
import { HouseholdService } from './core/services/household.service';
import { HouseholdPlansService } from './core/services/household-plans.service';
import { LedgerShareService } from './core/services/ledger-share.service';
import { BudgetService } from './core/services/budget.service';
import { RecurringService } from './core/services/recurring.service';
import { ThemeService } from './core/services/theme.service';
import { TransactionService } from './core/services/transaction.service';
import { TranslationService } from './core/services/translation.service';
import { recapWindow } from './core/utils/weekly-recap.utils';
import {
  getDocumentAsOwner,
  setDocumentAsOwner,
  stringField,
  timestampField
} from './core/services/testing/emulator-admin';
import {
  AUDIT_SCHEMES,
  BUSY_CONTROL_TIMEOUT_MS,
  CATALOGS,
  FakeMediaMatcher,
  MockAuthService,
  accessibleName,
  auditInView,
  catalogTranslator,
  bringEmulatorPageOnline,
  createMockUser,
  echoTranslation,
  expectBusyControl,
  expectNoNestedInteractive,
  expectPageHeadingsInOrder,
  expectPainted,
  headingOutline,
  inPalette,
  keepRatesCached,
  keepTheThemeWhereFound,
  leaveEmulatorPage,
  PALETTES,
  pinToggleFace,
  pressKey,
  rulesUnder,
  runAxe,
  styleRules,
  tokenValue,
  underRule,
  unexpectedViolations,
  withScheme,
  waitOnPage,
  withTheme,
  provideNoMotion,
  provideProviderStandIn,
  storeStandInKey,
  type EmulatorPage
} from './core/services/testing';
import { BUDGET_TABS } from './features/budgets/budgets.component';
import { REPORT_TABS } from './features/reports/reports.component';
import { silenceFirebaseWarnings } from './core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from './core/services/testing/provider-keys';

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();
stripProviderKeys();

/** Where a page's title row starts, and how its h1 is set: what every page is held to the dashboard's. */
interface TitleFrame {
  start: number;
  fontSize: string;
  fontWeight: string;
  color: string;
}

/**
 * The routes whose first block under the header is not held to the content
 * wrapper's edge: the import wizard, whose first card Material's stepper pads
 * 24px a side at Karma's 756px, by design. Its title is held all the same.
 */
const FIRST_BLOCK_EXEMPT: ReadonlySet<string> = new Set(['/import/file']);

/** A header's Back button, an icon button, and the title row's gap after it, px. */
const BACK_PX = 40;
const BACK_GAP_PX = 8;

describe('App routes (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const STORAGE_HOST = '127.0.0.1';
  const STORAGE_PORT = 9199;
  const AUTH_URL = 'http://127.0.0.1:9099';
  const WALKTHROUGH_TIMEOUT = 300000;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  let blueBottleId: string;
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
  /** The dashboard's title, read on the walk's first page, which every later page is held to. */
  let dashboardTitle: TitleFrame | undefined;
  /** The pages the walk found leading their title row with a Back button. */
  const backButtonPages = new Set<string>();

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
    await waitForDom(
      `${url} loaded`,
      () => !harness.routeNativeElement?.querySelector('app-loading-spinner')
    );
    expectScreenName(url, screenClass);
    expectCurrentRouteMarked(url);
    expectPageFrame(url);
    expectOfflineLineSilent(url);
    expectStaleLineSilent(url);
    await expectNoAxeViolations(url);
  }

  /**
   * The shell's offline line on the page just opened (#588): its host is the
   * first element in the page's scroller, ahead of the routed page, it holds
   * one paragraph, a status region, and online that paragraph is empty, so a
   * screen reader that already knows the region hears the words arrive when
   * the connection goes. The host carries no shown class and takes no room.
   */
  function expectOfflineLineSilent(url: string): void {
    const container = harness.routeNativeElement?.querySelector<HTMLElement>('.main-container');
    if (!container) {
      throw new Error(`No .main-container on ${url}`);
    }
    const host = container.firstElementChild;
    expect(host?.tagName.toLowerCase()).withContext(`${url}: the first element in the page's scroller`).toBe('app-offline-line');
    const lines = Array.from(container.querySelectorAll('p.offline-line[role="status"]'));
    expect(lines.length).withContext(`${url}: the offline line's status regions`).toBe(1);
    expect(lines[0]?.parentElement === host && host?.firstElementChild === lines[0])
      .withContext(`${url}: the status region is the offline line's first element`)
      .toBeTrue();
    expect(lines[0]?.childElementCount).withContext(`${url}: the elements the status region holds while online`).toBe(0);
    expect(lines[0]?.textContent).withContext(`${url}: the words the status region holds while online`).toBe('');
    expect(host?.classList.contains('offline-line-shown')).withContext(`${url}: the line shown while online`).toBeFalse();
    expect(host?.getBoundingClientRect().height).withContext(`${url}: the room the line takes while online, px`).toBe(0);
  }

  /**
   * The shell's stale line on the page just opened (#642): its host stands
   * straight after the offline line's, ahead of the routed page, it holds
   * one paragraph, a status region, and with no read marked that paragraph
   * is empty and no button stands beside it, so a screen reader that already
   * knows the region hears the words arrive when a read stops. The host
   * carries no shown class and takes no room.
   */
  function expectStaleLineSilent(url: string): void {
    const container = harness.routeNativeElement?.querySelector<HTMLElement>('.main-container');
    if (!container) {
      throw new Error(`No .main-container on ${url}`);
    }
    const host = container.firstElementChild?.nextElementSibling;
    expect(host?.tagName.toLowerCase()).withContext(`${url}: the element after the offline line`).toBe('app-stale-line');
    expect(host?.nextElementSibling?.classList.contains('content-wrapper')).withContext(`${url}: the routed page follows the stale line`).toBeTrue();
    const lines = Array.from(container.querySelectorAll('p.stale-line[role="status"]'));
    expect(lines.length).withContext(`${url}: the stale line's status regions`).toBe(1);
    expect(lines[0]?.parentElement?.parentElement === host && host?.firstElementChild?.firstElementChild === lines[0])
      .withContext(`${url}: the status region is the first element of the stale line's box`)
      .toBeTrue();
    expect(lines[0]?.childElementCount).withContext(`${url}: the elements the status region holds with nothing marked`).toBe(0);
    expect(lines[0]?.textContent).withContext(`${url}: the words the status region holds with nothing marked`).toBe('');
    expect(host?.querySelector('button')).withContext(`${url}: the stale line's button with nothing marked`).toBeNull();
    expect(host?.classList.contains('stale-line-shown')).withContext(`${url}: the line shown with nothing marked`).toBeFalse();
    expect(host?.getBoundingClientRect().height).withContext(`${url}: the room the line takes with nothing marked, px`).toBe(0);
  }

  /**
   * The page just opened stands in the shell's frame (#566), as the dashboard
   * does: its title row starts where the dashboard's does, its one h1 has the
   * dashboard's size, weight and colour, and the first block drawn under its
   * header starts at the content wrapper's inner edge, so the page pads
   * nothing of its own. A page whose header leads with a Back button starts
   * its row with that button, so the row's first drawn item is what is held
   * to the dashboard's edge, not the h1 behind it, and the h1 is held 48px
   * after it: the 40px button and the row's 8px gap. The first block is the
   * first element drawn after the header in the page's order, wherever the
   * page nests its header, not the header's next sibling (#645). The dashboard's own title
   * is read on its first visit, the walk's first page; the walk renders one
   * scheme between its passes, so a colour read on one page is comparable
   * with the next.
   */
  function expectPageFrame(url: string): void {
    const wrapper = harness.routeNativeElement?.querySelector<HTMLElement>('.content-wrapper');
    const header = wrapper?.querySelector<HTMLElement>('app-page-header');
    const title = header?.querySelector<HTMLElement>('h1.page-title');
    const row = header?.querySelector<HTMLElement>('.page-header-main');
    if (!wrapper || !header || !title || !row) {
      throw new Error(`No content wrapper, page header, title row or h1 on ${url}`);
    }
    const drawn = (el: Element): boolean => el.getBoundingClientRect().width > 0;
    const rowStart = Array.from(row.children).find(drawn)?.getBoundingClientRect().left ?? Number.NaN;
    const style = getComputedStyle(title);
    const frame: TitleFrame = { start: rowStart, fontSize: style.fontSize, fontWeight: style.fontWeight, color: style.color };
    if (url === '/dashboard') {
      dashboardTitle ??= frame;
    }
    if (!dashboardTitle) {
      throw new Error(`No dashboard title to hold ${url}'s to: the walk opens /dashboard first`);
    }

    expect(wrapper.querySelectorAll('h1').length).withContext(`${url}: the page's h1s`).toBe(1);
    expect(frame.start).withContext(`${url}: where the title row starts, px, against the dashboard's`).toBeCloseTo(dashboardTitle.start, 1);
    expect(frame.fontSize).withContext(`${url}: the h1's size, against the dashboard's`).toBe(dashboardTitle.fontSize);
    expect(frame.fontWeight).withContext(`${url}: the h1's weight, against the dashboard's`).toBe(dashboardTitle.fontWeight);
    expect(frame.color).withContext(`${url}: the h1's colour, against the dashboard's`).toBe(dashboardTitle.color);

    const leading = Array.from(row.children).find(drawn);
    if (leading && !leading.classList.contains('page-header-text')) {
      expect(leading.matches('button, a'))
        .withContext(`${url}: what leads the title row, a ${leading.tagName.toLowerCase()}, is the Back control`)
        .toBeTrue();
      expect(title.getBoundingClientRect().left - frame.start)
        .withContext(`${url}: the h1's start past the row's, px, behind a ${BACK_PX}px Back button and the row's ${BACK_GAP_PX}px gap`)
        .toBeCloseTo(BACK_PX + BACK_GAP_PX, 1);
      backButtonPages.add(url);
    } else {
      expect(title.getBoundingClientRect().left - frame.start).withContext(`${url}: the h1's start past the row's, px`).toBeCloseTo(0, 1);
    }

    if (FIRST_BLOCK_EXEMPT.has(url)) return;
    const edge = wrapper.getBoundingClientRect().left + parseFloat(getComputedStyle(wrapper).paddingLeft);
    const block = Array.from(wrapper.querySelectorAll('*')).find(
      el => !header.contains(el) && !el.contains(header) && !!(header.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && drawn(el)
    );
    expect(block).withContext(`${url}: a block drawn under the page header`).toBeDefined();
    if (!block) return;
    expect(block.getBoundingClientRect().left)
      .withContext(`${url}: where ${block.tagName.toLowerCase()}, the first block under the header, starts, px, against the content wrapper's inner edge`)
      .toBeCloseTo(edge, 1);
  }

  /**
   * The Danger Zone on /data, in each of the four palettes (#571): its two
   * stroked warn buttons, Delete all transactions and Delete account, paint
   * their words in the error role at 4.5:1 or better on what they sit on,
   * and the page's filled primary action, Start smart import, still paints
   * its container in the primary role and its words in on-primary. The
   * palette classes are stamped through `inPalette`, never left to the
   * machine's scheme.
   */
  function expectDangerZonePainted(): void {
    const page = harness.routeNativeElement;
    const danger = Array.from(page?.querySelectorAll<HTMLElement>('.danger-zone .danger-item button') ?? []);
    const primary = page?.querySelector<HTMLElement>('.smart-import-actions button[color="primary"]') ?? null;
    expect(danger.length).withContext("the Danger Zone's two buttons").toBe(2);
    expect(primary).withContext('the smart import action').not.toBeNull();
    for (const palette of PALETTES) {
      inPalette(palette.classes, () => {
        for (const button of danger) {
          expect(button.classList.contains('mat-mdc-outlined-button'))
            .withContext(`${palette.name}: ${button.textContent?.trim()} is a stroked button`)
            .toBeTrue();
          expectPainted(button, '--mat-sys-error', `${palette.name}: the Danger Zone's ${button.textContent?.trim()}`);
        }
        if (!primary) return;
        expect(getComputedStyle(primary).backgroundColor)
          .withContext(`${palette.name}: the smart import action's container`)
          .toBe(tokenValue('--mat-sys-primary', 'background-color'));
        expectPainted(primary, '--mat-sys-on-primary', `${palette.name}: the smart import action's words`);
      });
    }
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
   * area's contents scrolled into view), /import/history and /search-history
   * (each in its empty state), /ai (with no provider set up), /household (its
   * setup state, then its member view before and after the household's own
   * budget and goal are made, and the switcher's open panel over two
   * memberships, once the walkthrough's account forms its households) and
   * /about. /lock is swept in app-lock.smoke.spec.ts, where a locked
   * session reaches it; every other route is **unswept** — see
   * docs/emulator-blind-spots.md.
   */
  async function expectNoAxeViolations(url: string): Promise<void> {
    const element = harness.routeNativeElement;
    if (!element) {
      throw new Error(`No routed element to audit for ${url}`);
    }

    for (const scheme of AUDIT_SCHEMES) {
      await withScheme(requireThemeService(), scheme, async () => {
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
   *
   * The page title every event carries is read for the router's path, since
   * the router does not move `window.location` under TestBed: it is the
   * English words of the title key on the route the page stands on, so a
   * route added or renamed without its analytics name reports the app's
   * name instead and fails here.
   */
  function expectScreenName(
    url: string,
    screenClass?: string,
    expected = url.replace(/^\//, '').split('?')[0]
  ): void {
    const router = TestBed.inject(Router);
    const screen = currentScreenView(router);

    expect(screen?.screenName).withContext(`screen_name for ${url}`).toBe(expected);
    if (screenClass) {
      expect(screen?.screenClass).withContext(`screen_class for ${url}`).toBe(screenClass);
    }
    const pathname = router.url.split(/[?#]/)[0];
    expect(pageFields({ origin: window.location.origin, pathname } as Location).page_title)
      .withContext(`page_title for ${url}`)
      .toBe(englishRouteName(router));
  }

  /** The English words of the title key on the route the router stands on, the leaf's or its nearest ancestor's. */
  function englishRouteName(router: Router): string {
    let leaf = router.routerState.snapshot.root;
    while (leaf.firstChild) leaf = leaf.firstChild;
    let key: string | undefined;
    for (let snapshot: typeof leaf | null = leaf; snapshot && !key; snapshot = snapshot.parent) {
      const title = snapshot.routeConfig?.title;
      if (typeof title === 'string') key = title;
    }
    if (!key) throw new Error(`No titled route at ${router.url}`);
    const words = key.split('.').reduce<unknown>(
      (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
      CATALOGS.en
    );
    if (typeof words !== 'string') throw new Error(`No English words for ${key}`);
    return words;
  }

  /**
   * The goal card's checklist rows stand flush in a column, each checkbox
   * wrapped by Material in a touch span (#609): every span is the 40px box
   * of its checkbox and ends where the next row's begins, and a press 2px
   * inside a row's top and bottom edge, at the checkbox's centre and 2px
   * inside its left and right edges, lands on that row's own input.
   */
  function expectChecklistSpansApart(): void {
    const box = (node: Element): DOMRect => node.getBoundingClientRect();
    const rows = Array.from(
      harness.routeNativeElement?.querySelectorAll<HTMLElement>('app-goal-progress-card .goal-items mat-checkbox') ?? []
    );
    expect(rows.length).withContext("the seeded goal's checklist rows").toBe(2);
    const nameOf = (row: Element | null | undefined): string => row?.querySelector('.item-label')?.textContent?.trim() ?? 'no row';
    const span = (row: HTMLElement): DOMRect => box(row.querySelector('.mat-mdc-checkbox-touch-target')!);
    const input = (row: HTMLElement): HTMLInputElement => row.querySelector('input')!;

    for (const row of rows) {
      expect([span(row).width, span(row).height]).withContext(`${nameOf(row)}: its touch span, px`).toEqual([40, 40]);
    }
    rows.slice(1).forEach((after, i) => {
      const before = rows[i];
      expect(span(before).bottom)
        .withContext(`${nameOf(before)}: its touch span ends where ${nameOf(after)}'s begins, or before`)
        .toBeLessThanOrEqual(span(after).top + 0.5);
    });
    for (const row of rows) {
      row.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const own = box(row);
      const check = box(input(row));
      for (const [edge, y] of [['top', own.top + 2], ['bottom', own.bottom - 2]] as const) {
        for (const [column, x] of [
          ["2px inside its checkbox's left edge", check.left + 2],
          ["at its checkbox's centre", check.left + check.width / 2],
          ["2px inside its checkbox's right edge", check.right - 2]
        ] as const) {
          const hit = document.elementFromPoint(x, y);
          expect(hit === input(row))
            .withContext(
              `${nameOf(row)}: a press 2px inside the row's ${edge} edge, ${column}, lands on its own input, and it landed on ${hit?.tagName.toLowerCase()}.${hit?.className} in ${nameOf(hit?.closest('mat-checkbox'))}`
            )
            .toBeTrue();
        }
      }
    }
  }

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
      teardown: { destroyAfterEach: false }
    });
    harness = await RouterTestingHarness.create();
  });

  it('redirects unauthenticated visitors to the login page', async () => {
    await harness.navigateByUrl('/dashboard');
    expect(TestBed.inject(Router).url).toBe('/login');
    await waitForDom('login landmark', () => pageText().includes('app.title'));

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
    "stands every quick range's button 40px wide or more and a recent row's scrolling strip 24px tall or more on the dashboard held to a 375px window's 343px column, its phone rules laid on and its words English",
    async () => {
      /**
       * Karma's window is 756px and does not narrow, and no catalog is served,
       * so a phone's dashboard is stood up by hand: the page held to the 343px
       * column a 375px window leaves it, the selector's phone rules laid on its
       * own nodes, its short labels shown, and the words English, a key being
       * longer than any label. What a 375px window itself draws is the browser
       * journey's to read.
       */
      const PHONE = 'max-width: 599.98px';
      const PHONE_COLUMN_PX = 343;
      const MIN_TOGGLE_PX = 40;
      const MIN_TARGET_PX = 24;
      const ROW = 'Smoke row with a strip that scrolls';

      mockAuth.setMockUser(createMockUser(uid));
      const now = Timestamp.now();
      const rowRef = await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: groceriesId,
        date: now,
        createdAt: now,
        updatedAt: now,
        isRecurring: false,
        amount: 12,
        currency: 'USD',
        amountInBaseCurrency: 12,
        exchangeRate: 1,
        description: ROW,
        location: { name: 'Ferry Building Marketplace, One Ferry Building, San Francisco' },
        tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'travel', 'reimbursable']
      });
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en'));

      try {
        await harness.navigateByUrl('/dashboard');
        await waitForDom(
          'the dashboard with the seeded row in its recent list',
          () =>
            !!harness.routeNativeElement?.querySelector('app-recent-transactions app-transaction-row')
            && pageText().includes(ROW)
            && !harness.routeNativeElement?.querySelector('app-loading-spinner')
        );
        const dashboard = harness.routeNativeElement?.querySelector<HTMLElement>('app-dashboard');
        if (!dashboard) throw new Error('No app-dashboard on /dashboard');
        dashboard.style.display = 'block';
        dashboard.style.width = `${PHONE_COLUMN_PX}px`;
        harness.detectChanges();
        expect(dashboard.getBoundingClientRect().width).withContext("the dashboard's column, px").toBe(PHONE_COLUMN_PX);

        const selector = dashboard.querySelector<HTMLElement>('app-period-selector');
        if (!selector) throw new Error('No period selector on the dashboard');
        selector.querySelectorAll<HTMLElement>('.desktop-label').forEach(label => (label.style.display = 'none'));
        selector.querySelectorAll<HTMLElement>('.mobile-label').forEach(label => (label.style.display = 'inline'));
        const rules = rulesUnder(PHONE, text => text.includes('.period-toggle'));
        expect(rules.length).withContext("the phone rules for the selector's strip").toBeGreaterThan(0);
        const underThePhoneRules = (index: number, fn: () => void): unknown =>
          index === rules.length
            ? fn()
            : underRule(
                rules[index],
                Array.from(selector.querySelectorAll<HTMLElement>(rules[index].selectorText)),
                `the phone rule ${rules[index].selectorText}`,
                () => underThePhoneRules(index + 1, fn)
              );
        await underThePhoneRules(0, () => {
          const buttons = Array.from(
            selector.querySelectorAll<HTMLElement>('mat-button-toggle button.mat-button-toggle-button')
          );
          expect(buttons.map(button => button.querySelector('.mobile-label')?.textContent?.trim()))
            .withContext("the quick ranges, by the English catalog's short words")
            .toEqual(['Month', 'Last', '3M', 'Year']);
          const bordered = Array.from(selector.querySelectorAll<HTMLElement>('mat-button-toggle')).filter(
            segment => parseFloat(getComputedStyle(segment).borderInlineStartWidth) > 0
          );
          expect(bordered.length).withContext('the segments that draw a border beside their button').toBeGreaterThan(0);
          for (const button of buttons) {
            expect(button.getBoundingClientRect().width)
              .withContext(`"${button.querySelector('.mobile-label')?.textContent?.trim()}": its button's width, px`)
              .toBeGreaterThanOrEqual(MIN_TOGGLE_PX);
          }
        });

        const seededRow = (): HTMLElement | undefined =>
          Array.from(dashboard.querySelectorAll<HTMLElement>('app-recent-transactions app-transaction-row')).find(
            row => row.textContent?.includes(ROW)
          );
        await waitForDom("the seeded row's strip, a Tab stop once it scrolls", () => !!seededRow()?.querySelector('.row-category[tabindex]'));
        const strip = seededRow()!.querySelector<HTMLElement>('.row-category[tabindex]')!;
        expect(strip.getAttribute('tabindex')).withContext("the strip's tabindex").toBe('0');
        expect(strip.scrollWidth).withContext("the strip's content, px, past its width").toBeGreaterThan(strip.clientWidth);
        expect(strip.getBoundingClientRect().height)
          .withContext("the scrolling strip's height, px")
          .toBeGreaterThanOrEqual(MIN_TARGET_PX);
      } finally {
        await deleteDoc(rowRef);
        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        await new Promise(resolve => setTimeout(resolve, 500));
        harness.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    },
    60000
  );

  it(
    "opens a recent row from a tap at each corner of the 40px square round its 24px button, on the dashboard held to a 375px window's 343px column",
    async () => {
      const PHONE_COLUMN_PX = 343;
      const TAP_SQUARE_PX = 40;
      const ROW = 'Smoke row a tap opens';

      mockAuth.setMockUser(createMockUser(uid));
      const now = Timestamp.now();
      const rowRef = await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: groceriesId,
        date: now,
        createdAt: now,
        updatedAt: now,
        isRecurring: false,
        amount: 12,
        currency: 'USD',
        amountInBaseCurrency: 12,
        exchangeRate: 1,
        description: ROW,
        location: { name: 'Ferry Building Marketplace, One Ferry Building, San Francisco' },
        tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'travel', 'reimbursable']
      });

      try {
        await harness.navigateByUrl('/dashboard');
        await waitForDom(
          'the dashboard with the seeded row in its recent list',
          () =>
            !!harness.routeNativeElement?.querySelector('app-recent-transactions app-transaction-row')
            && pageText().includes(ROW)
            && !harness.routeNativeElement?.querySelector('app-loading-spinner')
        );
        const dashboard = harness.routeNativeElement?.querySelector<HTMLElement>('app-dashboard');
        if (!dashboard) throw new Error('No app-dashboard on /dashboard');
        dashboard.style.display = 'block';
        dashboard.style.width = `${PHONE_COLUMN_PX}px`;
        harness.detectChanges();

        const seededRow = (): HTMLElement | undefined =>
          Array.from(dashboard.querySelectorAll<HTMLElement>('app-recent-transactions app-transaction-row')).find(
            row => row.textContent?.includes(ROW)
          );
        await waitForDom("the seeded row's button", () => !!seededRow()?.querySelector('.row-activate'));
        const activator = seededRow()!.querySelector<HTMLElement>('.row-activate')!;
        activator.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const box = activator.getBoundingClientRect();
        expect(box.height).withContext("the row button's own box, px, under the square").toBeLessThan(TAP_SQUARE_PX);
        const centreX = box.left + box.width / 2;
        const centreY = box.top + box.height / 2;
        const half = TAP_SQUARE_PX / 2;
        const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
        const corners: readonly (readonly [string, number, number])[] = [
          ['top left, 1px inside the row', centreX - half, centreY - half + 1],
          ['top right, 1px inside the row', centreX + half, centreY - half + 1],
          ['bottom left', centreX - half, centreY + half],
          ['bottom right', centreX + half, centreY + half],
        ];
        for (const [where, x, y] of corners) {
          const before = navigate.calls.count();
          const hit = document.elementFromPoint(x, y);
          expect(!!hit && seededRow()!.contains(hit))
            .withContext(`the square's corner, ${where}, lies on the seeded row`)
            .toBeTrue();
          hit?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
          expect(navigate.calls.count() - before).withContext(`one opening from a tap at the corner, ${where}`).toBe(1);
          expect(navigate.calls.mostRecent().args[0])
            .withContext("where a recent row's tap goes: its day on the transactions page")
            .toEqual(['/transactions']);
        }
      } finally {
        await deleteDoc(rowRef);
        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        await new Promise(resolve => setTimeout(resolve, 500));
        harness.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    },
    60000
  );

  it(
    'renders every main page with its landmark and seeded data',
    async () => {
      /**
       * The emulator's own uid, so the services' `users/{uid}/…` reads pass
       * the isOwner rules, with the ISO date format stored, which a picker
       * shows only through the app's adapter.
       */
      const user = createMockUser(uid);
      mockAuth.setMockUser({ ...user, preferences: { ...user.preferences, dateFormat: 'YYYY-MM-DD' } });

      takeThemeService().setTheme(AUDIT_SCHEMES[0]);

      try {
        await expectPage('/dashboard', 'dashboard.title', 'Blue Bottle Coffee', 'app-dashboard');
        await expectLandmarksNamed();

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

        await waitForDom(
          'the spending legend and the budget widget, each with its item',
          () =>
            !!harness.routeNativeElement?.querySelector('app-spending-chart .legend-list .legend-item')
            && !!harness.routeNativeElement?.querySelector('app-budget-progress .budget-item')
        );
        await expectNoAxeViolationsInView('/dashboard', 'app-spending-chart .legend-list');
        await expectNoAxeViolationsInView('/dashboard', 'app-budget-progress');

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
        await new Promise(resolve => setTimeout(resolve));
        harness.detectChanges();
        expect(filterTriggers())
          .withContext(
            'the filter selects, Type, Category, Currency and Country (no goal is seeded, so no goal select), each showing its All, the key here: ' +
              'an All bound to undefined is a reset Material shows as nothing unless the select can select it (#497)'
          )
          .toEqual(Array<string>(4).fill('transactions.all'));
        const fromInput = harness.fixture.debugElement.query(By.css('.filter-grid input.mat-datepicker-input'));
        expect(fromInput).withContext('the From input').not.toBeNull();
        expect(fromInput.injector.get(DateAdapter) === TestBed.inject(DateAdapter))
          .withContext("the From input's adapter is the root's, not one the routed page's own imports brought (#500)")
          .toBeTrue();
        expect((fromInput.nativeElement as HTMLInputElement).value)
          .withContext("the From date, in the account's YYYY-MM-DD")
          .toMatch(/^\d{4}-\d{2}-\d{2}$/);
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
        const fromToggle = harness.fixture.debugElement.query(By.css('.filter-grid mat-datepicker-toggle'));
        expect(fromToggle).withContext('the From toggle').not.toBeNull();
        const toggleIntl = fromToggle.injector.get(MatDatepickerIntl);
        expect(toggleIntl === TestBed.inject(MatDatepickerIntl))
          .withContext("the From toggle's labels are the root's")
          .toBeTrue();
        expect(toggleIntl.openCalendarLabel).withContext("the root's label, the key here").toBe('datepicker.openCalendar');
        await expectNoAxeViolationsInView('/transactions', '.filter-grid');
        /**
         * The Tags filter's chip grid, audited in the two states the pass
         * above cannot reach (#608): with a tag set, where the grid takes
         * role="grid" and may hold rows alone, so the text input stands after
         * it; and with text typed and no tag, where the grid is empty.
         */
        const tagGrid = (): HTMLElement | null =>
          harness.routeNativeElement?.querySelector<HTMLElement>('.filter-grid .tags-field mat-chip-grid') ?? null;
        const tagInput = (): HTMLInputElement | null =>
          harness.routeNativeElement?.querySelector<HTMLInputElement>('.filter-grid .tags-field input') ?? null;
        const tagRows = (): string[] =>
          Array.from(tagGrid()?.querySelectorAll('mat-chip-row') ?? []).map(
            row => row.querySelector('.mdc-evolution-chip__text-label')?.textContent?.trim() ?? ''
          );
        const typeTag = (text: string): void => {
          const input = tagInput();
          if (!input) throw new Error('No Tags input in the filter grid');
          input.value = text;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          harness.detectChanges();
        };
        expect(tagRows()).withContext('tags set as the filters open').toEqual([]);
        typeTag('smoke');
        expect(tagRows()).withContext('tags set while text is only typed').toEqual([]);
        expect(tagInput()?.value).withContext('the text typed in the Tags input').toBe('smoke');
        await expectNoAxeViolationsInView('/transactions', '.filter-grid');
        pressKey(tagInput()!, 'Enter', { legacyKeyCode: true });
        await waitForDom('the typed tag, set as a row of the grid', () => tagRows().join() === 'smoke');
        expect(tagGrid()?.getAttribute('role')).withContext("the chip grid's role with a tag set").toBe('grid');
        expect(Array.from(tagGrid()?.querySelectorAll('input') ?? []).length)
          .withContext('text inputs inside the grid, which may hold rows alone')
          .toBe(0);
        expect(
          Array.from(tagGrid()?.querySelectorAll('[role]:not([role="presentation"]):not([role="none"])') ?? [])
            .filter(node => node.closest('[role="row"]') === null)
            .map(node => `${node.tagName.toLowerCase()}[role="${node.getAttribute('role')}"]`)
        )
          .withContext('nodes with a role of their own inside the grid and outside its rows')
          .toEqual([]);
        expect(tagInput()?.value).withContext('the Tags input, cleared once its text became a tag').toBe('');
        await expectNoAxeViolationsInView('/transactions', '.filter-grid');
        tagGrid()?.querySelector<HTMLElement>('mat-chip-row [matChipRemove]')?.click();
        await waitForDom('the tag removed, the grid empty again', () => tagRows().length === 0);
        await waitForDom('the list unfiltered again', () => pageText().includes('Blue Bottle Coffee'));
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
        const fromMarkedRefused = (): boolean =>
          !!from.closest('mat-form-field')?.classList.contains('mat-form-field-invalid');
        expect(from.getAttribute('aria-invalid')).withContext("From's aria-invalid once its first entry is refused").toBe('true');
        from.value = 'next wednesday';
        from.dispatchEvent(new Event('input'));
        await waitForDom(
          'From, typed into a second time and not yet left, described by nothing and not marked invalid though its text is still no date (#615)',
          () => describedBy(from) === '' && from.getAttribute('aria-invalid') === 'false' && !fromMarkedRefused()
        );
        expect(from.value).withContext("From's second entry, still no date").toBe('next wednesday');
        from.dispatchEvent(new Event('blur'));
        await waitForDom(
          "From's second entry refused once it is left",
          () => describedBy(from) === 'datepicker.dateInvalid' && from.getAttribute('aria-invalid') === 'true' && fromMarkedRefused()
        );
        const withDateFormat = (dateFormat: string): void => {
          mockAuth.setMockUser({ ...user, preferences: { ...user.preferences, dateFormat } });
          harness.detectChanges();
        };
        withDateFormat('DD/MM/YYYY');
        await waitForDom(
          'From, its refused text cleared by a change of date format, neither marked as refused nor described by why',
          () => from.value === '' && !fromMarkedRefused() && describedBy(from) === ''
        );
        withDateFormat('YYYY-MM-DD');
        typeIntoFrom(fromDate);
        await waitForDom('From described by nothing once it reads as a date', () => describedBy(from) === '');

        await expectPage('/budgets', 'budget.title', 'Groceries Budget');
        await expectNoAxeViolationsInView('/budgets', 'app-budget-overview');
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
          await harness.navigateByUrl('/budgets?tab=budgets');
          await waitForDom(`the Budgets tab its link names, ${visit} visit`, () => activeBudgetTab() === 0);
          await waitForDom(
            `the tab parameter off the URL, ${visit} visit`,
            () => !TestBed.inject(Router).url.includes('tab=')
          );
        }
        expect(
          harness.routeNativeElement?.ownerDocument.querySelectorAll('.mdc-tab').length
        ).withContext('budget tabs').toBe(BUDGET_TABS.length);

        await expectPage('/reports', 'reports.title', 'reports.spendingAnalysis');
        await waitForDom(
          'reports chart canvas',
          () => !!harness.routeNativeElement?.ownerDocument.querySelector('canvas')
        );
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
        expect(pageText())
          .withContext('bucket caption at one point per day')
          .not.toContain('reports.forecastBucketNote');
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

        await expectPage('/dashboard', 'dashboard.title', 'Gym', 'app-dashboard');
        await waitForDom(
          'Upcoming with the active rule',
          () => !!harness.routeNativeElement?.querySelector('app-upcoming-bills .bill-row')
        );
        await expectNoAxeViolationsInView('/dashboard', 'app-upcoming-bills');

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
          expectChecklistSpansApart();
        } finally {
          await deleteDoc(goalRef);
        }

        await expectPage('/settings', 'settings.title', 'Test User');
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
        expectDangerZonePainted();
        await expectPage('/import/file', 'import.title', undefined, 'app-import-wizard');
        await expectNoAxeViolationsInView('/import/file', 'app-file-dropzone .dropzone-content');
        const importBack = harness.routeNativeElement?.querySelector('app-page-header button[header-leading]');
        expect(importBack ? accessibleName(importBack) : null)
          .withContext("the import header's Back, named by the key that says where it goes, as no catalog is served there")
          .toBe('import.backToTransactions');
        await expectPage('/import/history', 'import.history', 'import.noHistory', 'app-import-history');
        await expectPage('/search-history', 'aiSearch.historyPageTitle', 'aiSearch.historyEmpty', 'app-search-answer-history');
        await expectPage('/ai', 'aiPage.title', undefined, 'app-ai-settings-page');
        await expectPage('/household', 'household.title', 'household.setup.createTitle', 'app-household');
        expect([...backButtonPages].sort())
          .withContext('the pages whose title row was found to lead with a Back button, each held 48px before its h1')
          .toEqual(['/ai', '/import/file', '/import/history']);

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
        await waitForDom('the member view, with its shared row, its plans section, its members and its pending invite', () => {
          const text = pageText();
          return ['Blue Bottle Coffee', 'household.plans.empty', 'household.members.dissolveHeading',
            'household.members.mailHeld'].every(shown => text.includes(shown));
        });
        expect(pageText()).withContext('a row not shared stays private').not.toContain('Tokyo Dinner');
        await expectNoAxeViolations('/household');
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
                expectPainted(words, chosenFill ? '--mat-sys-on-secondary-container' : '--mat-sys-on-primary-container', where);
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
        await harness.navigateByUrl(`/household/${householdId}`);
        expectScreenName(`/household/${householdId}`, 'app-household', 'household/:hid');
        await expectPage('/about', 'about.title', undefined, 'app-about');
        expect(TestBed.inject(Router).url).toBe('/about');

        await householdService.deleteAll();

        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        await new Promise(resolve => setTimeout(resolve, 500));

        harness.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));

        await deleteApp(app);
        await new Promise(resolve => setTimeout(resolve, 300));
      } finally {
        restoreTheme();
      }
    },
    WALKTHROUGH_TIMEOUT
  );
});

describe('the welcome, opened on arrival (emulator smoke test)', () => {
  keepTheThemeWhereFound();
  keepRatesCached();

  let casePage: EmulatorPage | undefined;
  let welcomeHarness: RouterTestingHarness | undefined;

  const waitFor = (label: string, predicate: () => boolean): Promise<void> =>
    waitOnPage(label, predicate, () => welcomeHarness?.detectChanges());

  afterEach(async () => {
    const page = casePage;
    const harness = welcomeHarness;
    casePage = undefined;
    welcomeHarness = undefined;
    await leaveEmulatorPage(page, harness);
  }, 20000);

  it(
    "opens the welcome over the dashboard for an account that has not finished it, and its last step holds one filled button, Add a transaction, with Done stroked",
    async () => {
      casePage = await bringEmulatorPageOnline('app-welcome', [], { onboardingCompleted: undefined });
      const newcomer = TestBed.inject(AuthService) as unknown as MockAuthService;
      expect(newcomer.currentUser()?.preferences?.onboardingCompleted).withContext("the account's stored flag").toBeUndefined();
      welcomeHarness = await RouterTestingHarness.create();
      await welcomeHarness.navigateByUrl('/dashboard');

      const welcome = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-onboarding-dialog');
      await waitFor('the welcome, opened on arrival', () => !!welcome()?.querySelector('.next-action'));
      for (let step = 0; step < 5 && welcome()?.querySelector('.next-action'); step++) {
        welcome()!.querySelector<HTMLElement>('.next-action')!.click();
        TestBed.tick();
        welcomeHarness.detectChanges();
      }
      await waitFor("the welcome's last step", () => !!welcome()?.querySelector('.done-action'));

      const dialog = welcome()!;
      const filled = Array.from(dialog.querySelectorAll<HTMLElement>('.mat-mdc-unelevated-button'));
      expect(filled.map(button => button.className.split(' ').find(name => name.startsWith('start-') || name.endsWith('-action'))))
        .withContext("the last step's filled buttons, by class")
        .toEqual(['start-add']);
      expect(filled[0]?.textContent).withContext('the one filled button, Add a transaction').toContain('onboarding.addFirst');
      const done = dialog.querySelector<HTMLElement>('mat-dialog-actions .done-action')!;
      expect(done.classList.contains('mat-mdc-outlined-button')).withContext('Done, stroked').toBeTrue();
      expect(dialog.querySelector('.next-action')).withContext('no Next on the last step').toBeNull();

      done.click();
      await waitFor('the welcome, closed by Done', () => !welcome());
      expect(newcomer.updateUserPreferencesSpy)
        .withContext('the welcome, recorded as done as it closes')
        .toHaveBeenCalledWith({ onboardingCompleted: true });
    },
    60000
  );
});

describe('a dialog at work, a card before its first answer and a phone\'s row of filters (emulator smoke test)', () => {
  keepTheThemeWhereFound();
  keepRatesCached();

  const CASE_TIMEOUT = 60000;
  let casePage: EmulatorPage | undefined;
  let harness: RouterTestingHarness | undefined;

  const waitFor = (label: string, predicate: () => boolean): Promise<void> =>
    waitOnPage(label, predicate, () => harness?.detectChanges());

  /**
   * Brings the case's client online over an account with one expense in the
   * week the recap speaks about, its welcome finished and its recap on, and
   * sets the TestBed up over it in a window `windowWidth` px wide, for the
   * breakpoints the pages ask the CDK for.
   */
  async function bringOnline(name: string, windowWidth = window.innerWidth): Promise<void> {
    const page = await bringEmulatorPageOnline(
      `app-states-${name}`,
      [{ provide: MediaMatcher, useValue: new FakeMediaMatcher(new BehaviorSubject<number>(windowWidth)) }],
      { enableWeeklyRecap: true }
    );
    casePage = page;

    const lastWeek = Timestamp.fromDate(addDays(recapWindow(new Date()).start, 2));
    await addDoc(collection(page.firestore, `users/${page.uid}/transactions`), {
      userId: page.uid,
      type: 'expense',
      categoryId: 'food',
      amount: 18,
      currency: 'USD',
      amountInBaseCurrency: 18,
      exchangeRate: 1,
      description: 'Smoke row of last week',
      date: lastWeek,
      createdAt: lastWeek,
      updatedAt: lastWeek,
      isRecurring: false
    });
    harness = await RouterTestingHarness.create();
  }

  /** Renders the English catalog's words from here on, as a reader sees them, and hands back the lookup. */
  function inEnglishWords(): ReturnType<typeof catalogTranslator> {
    const en = catalogTranslator('en');
    spyOn(TestBed.inject(TranslationService), 't').and.callFake(en);
    return en;
  }

  afterEach(async () => {
    const page = casePage;
    const routed = harness;
    casePage = undefined;
    harness = undefined;
    await leaveEmulatorPage(page, routed);
  }, 20000);

  it(
    'keeps the transaction form clean under axe in both schemes while its save is out, its submit button busy with a spinner that takes no focus',
    async () => {
      await bringOnline('busy-form');
      const en = inEnglishWords();
      const transactions = TestBed.inject(TransactionService);
      const save = transactions.addTransaction.bind(transactions);
      let release!: () => void;
      const held = new Promise<void>(resolve => (release = resolve));
      const write = spyOn(transactions, 'addTransaction').and.callFake(async (...args) => {
        await held;
        return save(...args);
      });

      const form = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-transaction-form');
      const submit = (): HTMLButtonElement | null => form()?.querySelector<HTMLButtonElement>('button.submit-button') ?? null;
      const type = (field: string, text: string): void => {
        const input = form()?.querySelector<HTMLInputElement>(`input[formcontrolname="${field}"]`);
        if (!input) throw new Error(`No ${field} input in the transaction form`);
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('blur'));
      };

      try {
        await harness!.navigateByUrl('/transactions?showAll=true');
        await waitFor('the seeded row', () => !!document.querySelector('app-transaction-list [data-tx-id]'));
        document.querySelector<HTMLElement>('app-transactions .add-fab')!.click();
        await waitFor('the add menu', () => !!document.querySelector('.mat-mdc-menu-panel button.mat-mdc-menu-item'));
        document.querySelector<HTMLElement>('.mat-mdc-menu-panel button.mat-mdc-menu-item')!.click();
        await waitFor('the add form', () => !!submit());
        type('amount', '6.4');
        type('description', 'Smoke row saved late');
        form()!.querySelector<HTMLElement>('mat-select[formcontrolname="categoryId"] .mat-mdc-select-trigger')!.click();
        await waitFor('the category options', () => !!document.querySelector('.mat-mdc-select-panel mat-option'));
        document.querySelector<HTMLElement>('.mat-mdc-select-panel mat-option')!.click();
        await waitFor(
          'the form valid, its category panel gone',
          () => submit()?.disabled === false && !document.querySelector('.mat-mdc-select-panel')
        );
        expect(submit()!.getAttribute('aria-busy')).withContext('the submit button at rest').not.toBe('true');

        submit()!.click();
        await waitFor('the submit button, busy', () => submit()?.getAttribute('aria-busy') === 'true');
        expect(write).withContext('the write, held').toHaveBeenCalledTimes(1);

        await expectBusyControl(submit(), en('common.saving'), "the form's submit button");
        const dialog = document.querySelector<HTMLElement>('mat-dialog-container')!;
        for (const scheme of AUDIT_SCHEMES) {
          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            harness!.detectChanges();
            expect(unexpectedViolations(await runAxe(dialog), '/transactions (the add form, saving)'))
              .withContext(`axe-core (wcag2a, wcag2aa) violations on the form while it saves, in the ${scheme} scheme`)
              .toEqual([]);
            await expectNoNestedInteractive(submit()!, `the form's submit button in the ${scheme} scheme`);
          });
        }
        expect(submit()?.getAttribute('aria-busy')).withContext('the submit button, busy to the end of the sweep').toBe('true');

        release();
        await waitFor('the dialog, closed by the save', () => !document.querySelector('mat-dialog-container'));
        await waitFor('the saved row, listed', () =>
          !!document.querySelector('app-transaction-list')?.textContent?.includes('Smoke row saved late')
        );
      } finally {
        release();
        TestBed.inject(ThemeService).setTheme('system');
        TestBed.inject(NgZone).run(() => TestBed.tick());
      }
    },
    CASE_TIMEOUT + BUSY_CONTROL_TIMEOUT_MS
  );

  it(
    "shows the named spinner on Upcoming Bills and no bills line in the weekly recap until the recurring rules answer, then the rule's row and the line",
    async () => {
      await bringOnline('bills-first-read');
      const en = inEnglishWords();
      const recurring = TestBed.inject(RecurringService);
      await recurring.createRecurring({
        name: 'Smoke rent',
        type: 'expense',
        amount: 30,
        currency: 'USD',
        categoryId: 'food',
        description: 'Smoke rent',
        frequency: { type: 'weekly', interval: 1 },
        startDate: addDays(new Date(), 3)
      });
      const answer = new Subject<void>();
      const read = recurring.getUpcomingSchedule.bind(recurring);
      const opened = spyOn(recurring, 'getUpcomingSchedule').and.callFake(days =>
        answer.pipe(take(1), switchMap(() => read(days)))
      );

      await harness!.navigateByUrl('/dashboard');
      const card = (): HTMLElement | null => document.querySelector<HTMLElement>('app-dashboard app-upcoming-bills');
      const recap = (): HTMLElement | null => document.querySelector<HTMLElement>('app-weekly-recap .recap-card');
      await waitFor('the recap and the recent row, read while the rules are not', () => {
        if (card()?.textContent?.includes(en('dashboard.noUpcomingBills'))) {
          throw new Error("Upcoming Bills showed the empty state's words before the rules had answered");
        }
        return !!card() && !!recap() && !!document.querySelector('app-recent-transactions app-transaction-row');
      });

      expect(opened).withContext('the read of the rules, opened once and held').toHaveBeenCalledTimes(1);
      const spinner = card()!.querySelector('[role="progressbar"]');
      expect(spinner).withContext("the card's spinner").not.toBeNull();
      expect(spinner ? accessibleName(spinner) : null).withContext("the spinner's name").toBe(en('dashboard.loadingUpcomingBills'));
      expect(card()!.querySelector('app-loading-spinner .spinner-message')?.textContent?.trim())
        .withContext('the words under the spinner')
        .toBe(en('dashboard.loadingUpcomingBills'));
      expect(card()!.querySelector('.bill-row')).withContext('a row before the answer').toBeNull();
      expect(recap()!.querySelector('.recap-bills')).withContext("the recap's bills line before the answer").toBeNull();

      answer.next();
      await waitFor("the rule's row", () => !!card()?.querySelector('.bill-row'));
      expect(card()!.querySelector('.bill-row .bill-name')?.textContent?.trim()).withContext('the first row').toBe('Smoke rent');
      expect(card()!.querySelector('[role="progressbar"]')).withContext('the spinner, once answered').toBeNull();
      expect(recap()?.querySelector('.recap-bills')).withContext("the recap's bills line, once answered").toBeTruthy();
    },
    CASE_TIMEOUT
  );

  it(
    "draws no budgets line in the weekly recap until the budgets' first read answers, so nothing says every budget is on track before one was read",
    async () => {
      await bringOnline('budgets-first-read');
      const en = inEnglishWords();
      const budgets = TestBed.inject(BudgetService);
      const answer = new Subject<void>();
      const read = budgets.getBudgets.bind(budgets);
      const opened = spyOn(budgets, 'getBudgets').and.callFake(() => answer.pipe(take(1), switchMap(() => read())));

      await harness!.navigateByUrl('/dashboard');
      const recap = (): HTMLElement | null => document.querySelector<HTMLElement>('app-weekly-recap .recap-card');
      await waitFor('the recap and the recent row, read while the budgets are not', () => {
        if (recap()?.textContent?.includes(en('recap.budgetsOnTrack'))) {
          throw new Error('the recap said every budget is on track before the budgets had answered');
        }
        return !!recap() && !!document.querySelector('app-recent-transactions app-transaction-row');
      });

      expect(opened).withContext('the read of the budgets, opened once and held').toHaveBeenCalledTimes(1);
      expect(recap()!.querySelector('.recap-budgets')).withContext("the recap's budgets line before the answer").toBeNull();

      answer.next();
      await waitFor("the recap's budgets line", () => !!recap()?.querySelector('.recap-budgets'));
      expect(recap()!.querySelector('.recap-budgets')?.textContent?.trim())
        .withContext('the line, once the account was read to hold no budget over its limit')
        .toBe(en('recap.budgetsOnTrack'));
    },
    CASE_TIMEOUT
  );

  it(
    "ends the scroll of the transactions page's quick filters at Custom, in the 343px column a 375px window leaves",
    async () => {
      const PHONE_COLUMN_PX = 343;
      await bringOnline('quick-filters', 375);
      const en = inEnglishWords();
      await harness!.navigateByUrl('/transactions?showAll=true');
      await waitFor('the seeded row', () => !!document.querySelector('app-transaction-list [data-tx-id]'));
      const page = document.querySelector<HTMLElement>('app-transactions')!;
      page.style.display = 'block';
      page.style.width = `${PHONE_COLUMN_PX}px`;
      pinToggleFace(page);
      harness!.detectChanges();
      expect(page.getBoundingClientRect().width).withContext("the page's column, px").toBe(PHONE_COLUMN_PX);

      const row = page.querySelector<HTMLElement>('.quick-filters')!;
      const custom = row.querySelector<HTMLElement>('.custom-btn')!;
      expect(accessibleName(custom)).withContext('the last quick filter').toBe(en('transactions.custom'));
      expect(row.scrollWidth).withContext('the row, wider than its column leaves it').toBeGreaterThan(row.clientWidth);

      row.scrollLeft = row.scrollWidth;

      expect(row.scrollLeft).withContext('the row, scrolled to its end').toBeGreaterThan(0);
      const insideEnd = row.getBoundingClientRect().left + row.clientLeft + row.clientWidth;
      const past = insideEnd - custom.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingInlineEnd);
      expect(Math.abs(past)).withContext("the row's inside past Custom and the row's own end padding, px").toBeLessThanOrEqual(1);
    },
    CASE_TIMEOUT
  );
});

describe("Reports' Insights over months of rows, with a provider set up (emulator smoke test)", () => {
  keepTheThemeWhereFound();
  keepRatesCached();

  let casePage: EmulatorPage | undefined;
  let harness: RouterTestingHarness | undefined;

  const waitFor = (label: string, predicate: () => boolean): Promise<void> =>
    waitOnPage(label, predicate, () => harness?.detectChanges());

  afterEach(async () => {
    const page = casePage;
    const routed = harness;
    casePage = undefined;
    harness = undefined;
    await leaveEmulatorPage(page, routed);
    for (const key of Object.keys(sessionStorage).filter(name => name.startsWith('insights-narrative'))) {
      sessionStorage.removeItem(key);
    }
  }, 20000);

  it(
    "holds the narrative's and every insight card's title at h2 under the page's h1, the narrative's own headings under its title, and passes axe in both schemes",
    async () => {
      const { providers, standIn } = provideProviderStandIn({
        patternNarrative: '# A steady rhythm\n\nOne payment came every month.'
      });
      const page = await bringEmulatorPageOnline('app-insights', providers, { ragInsightsLevel: 'light' });
      casePage = page;
      await storeStandInKey(page.firestore, page.uid);
      const thisMonth = startOfMonth(new Date());
      for (const back of [4, 3, 2, 1]) {
        const day = Timestamp.fromDate(addDays(addMonths(thisMonth, -back), 9));
        await addDoc(collection(page.firestore, `users/${page.uid}/transactions`), {
          userId: page.uid,
          type: 'expense',
          categoryId: 'food',
          amount: 15,
          currency: 'USD',
          amountInBaseCurrency: 15,
          exchangeRate: 1,
          description: 'Tea subscription',
          date: day,
          createdAt: day,
          updatedAt: day,
          isRecurring: false
        });
      }
      expect(await TestBed.inject(AIStrategyService).cloudProvidersReady())
        .withContext('the bring-up, which an initializer in app.config.ts starts in the app')
        .toBeTrue();
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/reports');
      const reports = harness.routeNativeElement!;
      const tabs = (): HTMLElement[] => Array.from(reports.querySelectorAll<HTMLElement>('.mdc-tab'));
      await waitFor("the reports' tabs", () => tabs().length === REPORT_TABS.length);
      tabs()[REPORT_TABS.indexOf('insights')].click();
      await waitFor('the insight cards', () => !!reports.querySelector('app-insight-card'));
      await waitFor('the written narrative', () => !!reports.querySelector('.narrative-body') && !reports.querySelector('app-loading-spinner'));

      const cards = Array.from(reports.querySelectorAll('app-insight-card h2'), title => title.textContent?.trim());
      expect(cards).withContext("the insight cards' titles, the keys here as no catalog is served").toContain('insights.recurringPortfolioTitle');
      expect(headingOutline(reports).slice(0, 3 + cards.length))
        .withContext("/reports insights: the page's h1, the narrative's title and the heading its text opened with, then the cards")
        .toEqual(['h1 reports.title', 'h2 insights.narrativeTitle', 'h3 A steady rhythm', ...cards.map(title => `h2 ${title}`)]);
      await expectPageHeadingsInOrder(reports, '/reports insights, cards and narrative drawn');
      for (const scheme of AUDIT_SCHEMES) {
        await withScheme(TestBed.inject(ThemeService), scheme, async () => {
          await new Promise(resolve => setTimeout(resolve));
          harness!.detectChanges();
          expect(unexpectedViolations(await runAxe(reports), '/reports'))
            .withContext(`axe-core (wcag2a, wcag2aa) violations on /reports insights, cards and narrative drawn, in the ${scheme} scheme`)
            .toEqual([]);
        });
      }
      expect(standIn.sentFor('patternNarrative').length).withContext('the narrative asked for, once').toBe(1);
      expect(standIn.unanswered).withContext('prompts the case staged no answer for').toEqual([]);
    },
    60000
  );
});
