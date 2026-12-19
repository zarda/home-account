# 219. Every route has a title in the reader's language, and arrival says the page's name and focuses its heading

**Status:** Accepted, implemented · **Date:** 2026-12-07 · **Issues:** #573

Reference documentation lives in [../routes.md](../routes.md),
[../accessibility.md](../accessibility.md),
[../analytics.md](../analytics.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

Each of the fourteen routes now carries a `title`, the catalog key of its
page's `h1`, and the browser tab reads `<page> · <app's name>` in the
reader's language, *Budgets · Home Account*, *予算 · 家計簿*, following a
language switch with no navigation. A move to another page says the new
page's name once, politely, and puts focus on the page's heading once it has
rendered, so a screen reader hears where it now is and reads on from the
top. Analytics' `page_title` is the route's English name from a fixed table,
so one screen reports as one row whatever the reader's language. The finding
is draft F10 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
read as row A50.

It builds on
[0055](0055-the-active-route-is-announced-not-only-coloured.md), which marks
the current page's link with `aria-current`, and on
[0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md),
under which every page opens at one `h1`. It moves focus through the one
helper of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md).

## Context

Read in a browser against the emulators at 375px, dark, English:
`document.title` read *HomeAccount* on every route. Enter on the bottom
bar's *Budgets* opened Budgets and left focus on that link, while the live
announcer still held the last page's line, *1 transaction shown…*. Enter on
a dashboard row opened `/transactions?date=…` with focus on `<body>`. A
second reading at 1024px, light, moved through all twelve shell routes and
read *HomeAccount* each time.

`src/index.html`'s `<title>HomeAccount</title>` was the only title: no route
had a `title`, nothing called the `Title` service and there was no
`TitleStrategy`. `pageFields` sent `page_title: 'HomeAccount'` on every
event on purpose, so gtag never read a document title of its own. Nothing
announced a route change or moved focus on one; the header's `NavigationEnd`
handler shows the header and scrolls the content to the top, and no more.

A screen-reader user heard no page name on arrival, every tab and history
entry read the same, and analytics reported every screen under one title.

## Decision

### A route's title is its page's heading

Each route's `title` is the catalog key its page's `h1` shows, not its nav
link's key, so the tab, the announcement and the focused heading say one
name: `/ai` is *AI Processing*, `/import/file` is *Smart Import*. The two
pages outside the shell take a key each: `/login` a new `auth.pageTitle`,
*Sign in*, since its `h1` is the app's name, and `/lock` `appLock.title`,
*App Locked*. [../routes.md](../routes.md#the-route-table) lists all
fourteen. `/household/:hid` has no title of its own and is named by
`/household`'s.

### `<page> · <app's name>`, in the reader's language

`AppTitleStrategy` (`core/services/app-title.strategy.ts`) is the router's
`TitleStrategy`. The router hands it the route's key; it keeps the key in a
signal and writes the tab through `Title` from an effect that reads
`TranslationService`'s locale and catalog version, so the tab follows a
language switch, and a catalog that lands after the page, with no
navigation. The app's name is `app.title`: *Home Account*, *家計簿*,
*家庭記帳*. A route with no title reads the app's name alone.

Until both the app's name and the page's name translate, the strategy writes
nothing. The catalog answers a key it does not hold with the key itself, so
on a full load the tab would read `app.title` until the catalog arrived;
it keeps `index.html`'s *HomeAccount* instead, which is also what a tab shows
before the app boots.

`provideAppRouting()`, beside the strategy, returns the provider for it and
an initializer that starts `PageArrivalService`, so the arrival sees every
navigation from the first. `app.config.ts` and the smoke specs both use it.

### Arrival: the name, then the heading

`PageArrivalService` (`core/services/page-arrival.service.ts`), a root
service, acts on each `NavigationEnd`. An arrival is a navigation that ends
on a different titled route from the one before, the titled route being the
leaf's own, or its nearest ancestor's that has a `title`. So none of these
is an arrival, and each says nothing and moves nothing:

- the app's first page, on a full load or a launch;
- a change of the query alone, including a page's own strip of a parameter;
- `/household` to `/household/:hid`, or one household to another;
- a navigation a guard refuses or that fails, which never ends.

On an arrival the service:

1. announces the route's title in the reader's language through
   `AnnouncerService`, `'polite'` and `'queue'`. `/transactions` says its
   count with `'replace'` as it arrives, and a `'replace'` would drop a name
   still waiting, or be dropped by it.
2. focuses `h1.page-title` once the page has rendered, through
   `focusWhenRendered` with a root context. ESLint's render-hook guard
   refuses a bare `.focus()` in `afterNextRender`, and the helper waits for
   the page's own render.

When a second arrival ends before the first has rendered, the first moves
nothing: the check runs inside the render callback and finds another route
shown.

### Focus moves only to the shell's heading, and never under a dialog

`app-page-header` draws the `h1.page-title` every shell page opens with, now
with `tabindex="-1"`: focusable by the arrival, out of the Tab order, and
marked by the app's ordinary `:focus-visible` ring. The twelve shell pages
draw the header first, outside any `@if`, so the heading is there on
arrival.

The service focuses that heading and no other, so:

- `/login` and `/lock` are announced and keep the focus they place
  themselves. `/lock` hands focus to its PIN field, which a focused heading
  would take on every relock, and `/login`'s `h1` is the app's name, not
  *Sign in*.
- While a dialog is open, or focus is inside the CDK overlay container,
  focus stays where it is; the name is still said. After a first sign-in the
  welcome dialog opens in the same turn as the dashboard's arrival.
  *Amended by
  [0255](0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md):
  a dialog that is closing as the page renders, because a control inside
  it closed it and started the move, is waited for, and the heading takes
  focus once it has closed.*
- When the welcome dialog closes with no opener to give focus back to, focus
  goes to the page's `h1` rather than to `<body>`, once every dialog has
  closed: its *Add* and *Scan* exits open the add form or the camera from
  the same close, and the heading is not focused under either.

### A page that lands on a section claims the arrival

A page that follows a link to one of its own sections calls
`PageArrivalService.claim()` from its constructor or `ngOnInit`. The claim
is keyed to the titled route the router holds at the call, which is the
arriving one whether the page is built before the navigation ends or, on
entry to the shell from `/login` or `/lock`, after it. The service reads
the claim inside its render callback, not at `NavigationEnd`, and spends it
there: the page's name is said, and focus is left to the page. A claim made
on the app's first page, with no arrival to hand it to, does not outlive
that page.

The pages that claim are the four that follow `?section=`
([0220](0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md)),
and the dashboard when it follows a reminder's `?bill=`, whose landing is
the rule's row on Upcoming Bills. A `?recap=` link makes no claim: the
heading takes focus first, and the recap takes it from the heading once it
has loaded and shows; when it does not show, the heading keeps it.

### Analytics names the screen in English

`PAGE_TITLES` in `core/config/analytics.config.ts` maps each route path to
its English name, `/household/:hid` included, which `pageFields` already
writes in place of a household's id. `pageFields` looks the path up and
sends that name as `page_title`; a path the table does not list, the root
included, still sends `HomeAccount`. The names are fixed text, never what a
user typed, and the same in every language, so one screen is one row in the
reports. The document's own title, which follows the reader's language, is
not read. It is a web-only field: the native transport sends no page fields.

### Where it is held

- **The titles.** `app.routes.spec.ts`: each of the fourteen routes has a
  title whose key is in en, ja and tc. `app-title.strategy.spec.ts`: it is
  the router's strategy; it reads `<page> · <app's name>` on every titled
  route in each of the three languages; it follows a switch with no
  navigation; a route with no title reads the app's name; and, *before the
  catalog has arrived*, it leaves the title as it was while the words are
  keys and writes it once the catalog lands.
- **The arrival.** `page-arrival.service.spec.ts`: started by the routing
  providers; the name said once, polite and queued, in the reader's
  language, and the heading focused after the render; nothing on the first
  page, a change of query, `/household` to a household or a refused
  navigation; the claim kept when the page is built inside the shell, after
  the navigation from sign-in and through a strip the page starts first,
  and gone with its arrival; focus left under a dialog, inside the overlay
  container and on a page without the shell's heading, the name said.
  `page-header.component.spec.ts`: the `h1` is focusable and out of the
  Tab order.
- **Analytics.** `analytics.config.spec.ts`, *PAGE_TITLES against the route
  table and the English catalog*, and `analytics-transport.spec.ts`, which
  sets the templated page fields before a household page's `screen_view`.
  `app.smoke.spec.ts` checks `page_title` against the English words of the
  route's key on every address it walks.
- **On the emulators.** `routes-arrival.smoke.spec.ts`, one case a
  language, each starting signed out on `/login`, where the sign-in page is
  titled and nothing is announced, and signing in through the page's own
  button, so the dashboard it opens is an arrival. *Titles, announces and
  focuses the heading of each of the twelve shell pages on arrival in
  English, the first reached by signing in on /login* walks the twelve in
  English. *Titles, announces and focuses the heading of each of the twelve
  shell pages on arrival in Japanese, after a switch on the dashboard
  reached by signing in on /login retitles it with no navigation* switches
  on the dashboard and walks the twelve in Japanese, the dashboard last.
  Every arrival has one `h1`, focused, the tab reading its words and the
  app's name, and the name announced once, polite and queued.
- **In a browser.** Journey 149 in [../e2e.md](../e2e.md).

## What was rejected

- **The nav link's key as the title.** The tab and the announcement would
  then say *AI* where the heading the reader lands on says *AI Processing*.
- **Only the announcement, or only the focus.** #573 asked for one; the
  owner chose both. Focus alone is silent on a screen reader that does not
  read a focused heading's name, and the name alone leaves focus on the
  link the reader pressed, or on `<body>`.
- **Announcing with `'replace'`.** `/transactions`' count line, said with
  `'replace'` as it arrives, would drop the page's name.
- **Moving focus at `NavigationEnd`.** On entry to the shell the page is
  built after that event, and a page claiming its arrival would not yet
  have claimed it.
- **Clearing a claim on `NavigationStart`.** The dashboard strips its own
  `?bill=` with a second navigation before it renders, which would clear the
  claim it had just made.
- **Analytics reading the document's title.** It changes with the reader's
  language, so one screen would report as three rows.

## Consequences

- Every tab and history entry names its page, in the reader's language.
- A page change from the sidebar, the bottom bar, a row or a link says where
  the reader is and starts them at the top of the new page.
- A new route needs a `title`, the key of its page's `h1`, and a row in
  `PAGE_TITLES`; the specs fail without either.
- A page that lands focus on one of its own sections must call `claim()`,
  or the heading takes focus from it.

## Departures from the issue and the plan

- **`/login` and `/lock` are announced, and their focus is their own.** The
  owner chose both a name and a focused heading on every arrival; on these
  two pages the heading is not the shell's, and focusing it would take
  focus from the lock's PIN field.
- **A `?recap=` link does not claim.** The plan had the dashboard's two
  links claim alike; the recap places focus only once it has loaded, so
  the heading holds focus until then.
- **The title strategy waits for the catalog.** The plan wrote the title on
  every change; the browser run read the raw key on a full load.

## What the browser runs found

One run on 2026-12-07 against the emulators (journey 149 in
[../e2e.md](../e2e.md)), at 1024px and at 375px, in light, dark and high
contrast, in three languages:

- A full load of `/dashboard` was titled *Dashboard · Home Account*, said
  nothing and left focus on the welcome dialog.
- Through the sidebar with a real Enter, and through the history for the
  three pages the sidebar does not link, each page was titled with its
  heading's words and the app's name, said its name once and took focus on
  its heading, with a 2px ring. On `/transactions` the name came before the
  count line, and on `/dashboard` before the budget alert. At 375px the
  bottom bar and the dashboard's *View budgets* link did the same.
- In ja and tc each of the twelve pages read `<name> · 家計簿` and
  `<name> · 家庭記帳`, and a switch in Settings retitled the tab with no
  navigation.
- A relock landed on `/lock` titled *App Locked · Home Account*, said its
  name and left focus on the PIN field; the unlock said *Budgets* and
  focused its heading.
- It met two defects, both fixed in this branch: on a full load the tab
  read the raw key `app.title` until the catalog arrived, and the welcome
  dialog closed with Escape left focus on `<body>`.

## Known gaps

- **Some screen readers say the name twice,** once from the announcement and
  once from the focused heading. That is the cost of both, which the owner
  chose.
- **`/login` and `/lock` are announced and not focused.** A reader arriving
  there starts from wherever the page puts focus, or from the top.
- **No skip link and no `main` landmark.** Focus on the heading does the
  skip link's work on arrival; a reader who moves back to the top of the
  page still Tabs through the header and the sidebar.
- **`page_title` is web only.** The native transport sends no page fields,
  so the app's own screen views carry none.
- **The smoke reads no page in Traditional Chinese;** the unit spec reads
  every title in all three languages.
  *Closed by
  [0255](0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md):
  the arrival smoke walks the twelve shell pages in English, Japanese and
  Traditional Chinese.*
- **Not heard on a screen reader.** The run read the live region and the
  focused element, not what VoiceOver or NVDA said.
