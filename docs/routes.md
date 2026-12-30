# Routes: the table, the guards, titles, arrival and page parameters

The app's addresses are one table, `src/app/app.routes.ts`. Two routes stand
outside the signed-in shell, `/login` and `/lock`, and twelve inside it, as
children of the `''` route whose component is `MainLayoutComponent`. This
document lists every route with its title and its guard, says what the
guards do with a reader who is signed out or locked, how a page is titled and
announced when the reader arrives, and every query parameter a page follows.

Why each rule is the rule, and what was turned down, is in four records:
[ADR 0218](ADR/0218-the-sign-in-guard-runs-on-every-page-change-inside-the-shell.md)
(the guard on every page change),
[ADR 0219](ADR/0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md)
(titles and arrival),
[ADR 0220](ADR/0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md)
(`?section=`) and
[ADR 0221](ADR/0221-the-sign-in-page-names-no-document-the-app-does-not-show.md)
(the sign-in page's notice). The session and what ends it are
[auth.md](auth.md), the lock is [app-lock.md](app-lock.md), what a screen
reader hears and where focus goes is [accessibility.md](accessibility.md),
what analytics reports for a screen is
[analytics.md](analytics.md#automatic-screen-views), and the data hub's
links are [data.md](data.md#links-land-on-the-section-not-the-page).

## The route table

| Path | Title key | English title | Guard | Loaded |
|---|---|---|---|---|
| `/login` | `auth.pageTitle` | Sign in | `publicGuard` | eagerly |
| `/lock` | `appLock.title` | App Locked | `lockGuard` | lazily |
| `/dashboard` | `dashboard.title` | Dashboard | the shell's `authGuard` | lazily |
| `/transactions` | `transactions.title` | Transactions | the shell's `authGuard` | lazily |
| `/budgets` | `budget.title` | Budgets | the shell's `authGuard` | lazily |
| `/reports` | `reports.title` | Reports | the shell's `authGuard` | lazily |
| `/settings` | `settings.title` | Settings | the shell's `authGuard` | lazily |
| `/ai` | `aiPage.title` | AI Processing | the shell's `authGuard` | lazily |
| `/about` | `about.title` | About | the shell's `authGuard` | lazily |
| `/data` | `data.title` | Your Data | the shell's `authGuard` | lazily |
| `/household` | `household.title` | Household | the shell's `authGuard` | lazily |
| `/search-history` | `aiSearch.historyPageTitle` | Smart Search history | the shell's `authGuard` | lazily |
| `/import/file` | `import.title` | Smart Import | the shell's `authGuard` | lazily |
| `/import/history` | `import.history` | Import History | the shell's `authGuard` | lazily |

A title key is the key of the page's own `h1`, not of its nav link, so the
tab, the announcement and the heading say one name. `/login` is the
exception: its `h1` is the app's name, `app.title`, and `auth.pageTitle` names
the page. `app.routes.spec.ts` holds every key to all three catalogs.

`/household/:hid` is a child of `/household` with nothing of its own: no
component, no title and no guard. The router keeps the household page when
the address moves between `/household` and one of its households, so the
page's listeners stay open and focus stays where it is; the page reads the id
from the child.

### Redirects and the wildcard

| From | To | Note |
|---|---|---|
| `/` (the shell's empty child) | `/dashboard` | `pathMatch: 'full'` |
| `/settings/import` | `/import/file` | the import wizard's old address |
| `/settings/import/history` | `/import/history` | the import history's old address |
| any other path (`**`) | `/` | and on to `/dashboard`, through the shell's guard |

### The introduction

`/welcome/`, `/welcome/ja/` and `/welcome/zh-hant/` are not routes: they
are static pages Hosting serves before the rewrite that sends every other
address to the app ([landing.md](landing.md)). The router never sees them,
and an address under `/welcome/` that is no page falls to the wildcard
like any other.

One arrival leaves the app before the router starts. `main.ts` sends a
browser at exactly `/` to the introduction when the build is hosted, the
page is a browser tab and no sign-in is stored
([landing.md](landing.md#who-is-sent-there)). Every other arrival is
routed as the tables above say: a signed-in browser at `/` goes to
`/dashboard`, and a signed-out one at any deeper address goes to `/login`.
`landing-entry.utils.spec.ts` holds the decision.

The two old import addresses stand inside the shell, so a reader who follows
one is guarded on the page it ends on.

## The guards

`core/guards/auth.guard.ts` holds three guards. Each waits while
`AuthService.isLoading()` is true, polling every 50 ms, and answers once the
session has settled, or after 10 s with whatever the session then says
(`waitForAuthLoading`). Each refuses by calling the router and returning
`false`.

| Guard | Where | Signed out | Signed in, locked | Signed in, unlocked |
|---|---|---|---|---|
| `authGuard` | the shell's `canActivate` and `canActivateChild` | to `/login` | the asked-for URL remembered, then to `/lock` | lets the page open |
| `lockGuard` | `/lock`'s `canActivate` | to `/login` | lets the lock screen open | to the remembered URL, or `/dashboard` |
| `publicGuard` | `/login`'s `canActivate` | lets the sign-in page open | to `/` | to `/` |

`authGuard` stands on the shell route twice. As `canActivate` it runs when
the shell is entered; as `canActivateChild` it runs on every move from one
shell page to another, so a reader whose session ended, or whose app locked,
while a page was open is moved by their next page change. A change of the
query alone reuses the route and runs no guard, which is the router's
default.

### The lock's target

`authGuard` hands the URL the reader asked for, query included, to
`AppLockService.rememberRedirect` before it sends them to `/lock`. After the
unlock, `lockGuard` reads it back with `consumeRedirect`, which clears it and
answers `/dashboard` when nothing was remembered or the remembered URL was
`/lock` itself. A relock while the app is open moves to `/lock` by itself and
remembers the page it left. [app-lock.md](app-lock.md) has the rest.

### When a session ends under an open page

On the web the page reloads at once, the reload on an account change the
page did not start
([auth.md](auth.md#an-account-change-this-page-did-not-start)), and the
reloaded page enters the shell through `canActivate` and lands on `/login`.
In the iOS app nothing reloads: the reader stays on the page they are on
until their next page change, which the child guard sends to `/login`. The
app's own sign-outs, in Settings, the header menu and the lock screen,
navigate to `/login` themselves.

## Titles

The browser tab reads `<page> · <app's name>` in the reader's language:
*Budgets · Home Account*, *予算 · 家計簿*, *預算 · 家庭記帳*. A route with no
title reads the app's name alone.

`AppTitleStrategy` (`core/services/app-title.strategy.ts`) is the router's
`TitleStrategy`. The router hands it the route's key, and an effect writes
the tab through the `Title` service from the key, `app.title`, the current
locale and the catalog version. So the tab follows a language switch, and a
catalog that lands after the page, with no navigation.

Until both the app's name and the page's name translate, the strategy writes
nothing, since the catalog answers a key it does not hold with the key
itself. On a full load the tab therefore keeps `src/index.html`'s
*HomeAccount*, which is also what it shows before the app boots, until the
catalog has loaded.

`provideAppRouting()` in the same file provides the strategy and starts
`PageArrivalService` with the app. `app.config.ts` and the smoke specs use
it beside `provideRouter(routes)`.

Analytics does not read the tab. Its `page_title` is the route's English name
from `PAGE_TITLES` in `core/config/analytics.config.ts`, the same for every
language, `HomeAccount` for a path the table does not list, and sent on the
web only ([analytics.md](analytics.md#automatic-screen-views)). A new route
needs a row there; `analytics.config.spec.ts` holds the table to the route
table and to `en.json`.

## Arrival

`PageArrivalService` (`core/services/page-arrival.service.ts`) acts on each
`NavigationEnd`. An arrival is a navigation that ends on a different titled
route from the one before. The titled route is the leaf's, or its nearest
ancestor's that carries a `title`, so `/household/:hid` is `/household`.

| Navigation | Arrival? |
|---|---|
| the app's first page, on a full load or a launch | no |
| a change of the query alone, a page's own strip included | no |
| `/household` to `/household/:hid`, or between households | no |
| a navigation a guard refuses, or one that fails | no; it never ends |
| any other move to another route | yes |

On an arrival the service:

1. says the route's title, in the reader's language, through
   `AnnouncerService`, `'polite'` and `'queue'`, so a page that says its own
   state on arrival with `'replace'`, as `/transactions` says its count,
   neither drops the name nor is dropped by it;
2. once the page has rendered, focuses `h1.page-title`, the heading
   `app-page-header` draws with `tabindex="-1"`, through `focusWhenRendered`.

Focus stays where it is, and the name is still said, when:

- the page has no `h1.page-title`: `/login` and `/lock`, which place focus
  themselves (the lock on its PIN field);
- a dialog is open and staying, or focus is inside the CDK overlay
  container;
- another arrival has ended since, before this one rendered;
- the page has claimed the arrival.

A dialog that is closing as the page renders is not one that stays. A
control inside it closed it and started the move, as Smart Search's *See
all* and *apply filters* do, and the camera's and the transaction form's
hand-offs to `/import/file`; with motion on, its exit is still playing, and
Material gives focus back to the dialog's opener when the exit ends. When
every open dialog is closing (`MatDialogRef.getState()`), the service waits
for `MatDialog.afterAllClosed` and then focuses the heading on the next
render, after that return of focus. The wait is given up when a dialog
opens meanwhile, and the heading is left alone when by then another
arrival has taken over, the page has claimed this one, a dialog is open,
or focus rests in the overlay container
([ADR 0255](ADR/0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md)).

When the first-run welcome dialog closes with no opener to give focus back
to, focus goes to the page's `h1` once every dialog has closed, the add form
or the camera its *Add* and *Scan* exits open included.

### A page that claims its arrival

A page that lands focus on one of its own sections calls
`PageArrivalService.claim()` from its constructor or `ngOnInit`. The claim is
keyed to the titled route the router holds at the call, read inside the
service's render callback and spent there, so the next arrival focuses its
heading as usual. The pages that claim:

- `/settings`, `/ai`, `/about` and `/transactions`, on a `?section=` they
  list;
- `/dashboard`, on a `?bill=` it follows.

A page that places focus later, after its own data has loaded, does not
claim: it takes focus from the heading. The dashboard's `?recap=` works that
way. Followed on a dashboard already open, it takes focus from the control
focus stood on as the link was followed, or from the heading when focus stood
on nothing there. Once the reader has moved focus it takes none
([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

### An arrived page opens at its top

The header (`shared/layout/header`) puts `.main-container` and the
document's own scroller at their tops on each `NavigationEnd`, and once
more after the next render, so a page that draws late does not open at the
offset the page before it was left at. The second reset is skipped when
the page lands the reader itself, which `PageArrivalService.landsItself()`
answers for as long as a page that claimed its arrival is shown, the claim
itself being spent as the arrival is handled; and when the reader has
scrolled since the navigation ended, by a `wheel` or a `touchmove` on the
document or by a key that scrolls a page: an arrow up or down, Page Up,
Page Down, Home, End or Space. A key pressed in a field, on a button, or
on a combobox, a listbox, a menu or a tab, which keep those keys for
themselves, or with Ctrl or Alt held, is not a scroll, and neither is Enter;
Page Up and Page Down pressed on a button or a tab are one, since neither
keeps them
([ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)). A hand-off to the wizard already open at `/import/file` is a
navigation too (`onSameUrlNavigation: 'reload'`), and the wizard puts the
scroller at its top itself once the review step has opened. The wizard
takes a result only from a navigation whose trigger is `'imperative'`,
as both doors' are: a Back, a Forward or a change of the hash that ends
on the page carries its entry's state and hands nothing over
([ADR 0263](ADR/0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md),
[ADR 0262](ADR/0262-a-result-handed-to-a-wizard-already-open-joins-its-review.md),
[ADR 0272](ADR/0272-the-wizards-own-run-ends-a-hand-off-and-only-an-imperative-navigation-hands-one-over.md)).
`header.component.spec.ts` holds it under *the scroll reset of a
navigation that ended (#602)*, and `routes-arrival.smoke.spec.ts` on the
emulators.

## Query parameters a page follows

Every parameter a page reads, with its values, whether the page takes it off
the address once read, and where focus lands. "Stripped" means the page
navigates again with the parameter set to null, `queryParamsHandling:
'merge'` and `replaceUrl: true`, so a reload or Back does not replay it
([ADR 0082](ADR/0082-one-shot-query-params-leave-the-url-once-consumed.md)).
That strip is a change of the query alone: no guard runs and no arrival is
made. A parameter left in place is read once, as the page is built, unless
the table says otherwise.

| Parameter | Page | Values | Stripped | Focus lands |
|---|---|---|---|---|
| `tab` | `/budgets` | `budgets`, `recurring`, `goals` (`BUDGET_TABS`) | yes | see below |
| `tab` | `/reports` | `analysis`, `categories`, `monthly`, `insights`, `forecast` (`REPORT_TABS`) | yes | see below |
| `panel` | `/settings` | `categories`, `dashboard`; followed while the page is open | no | the page's `h1`; see [below](#panel) for a change under the open page |
| `section` | `/settings`, `/ai`, `/about`, `/transactions` | see [below](#section) | no | the section |
| `bill` | `/dashboard` | a recurring rule's id | yes, with `recap` | the rule's row on Upcoming Bills |
| `recap` | `/dashboard` | a week key | yes, with `bill` | the page's `h1`, then the weekly recap |
| `tx` | `/transactions` | a transaction's id; followed while the page is open | yes, with `action` | the transaction's edit dialog, or nowhere new when a transaction form is already open |
| `action` | `/transactions` | `add` | yes, with `tx` | the add dialog |
| `date` | `/transactions` | a day key, `YYYY-MM-DD` | no | the page's `h1` |
| `showAll` | `/transactions` | `true` | no | the page's `h1` |
| `source` | `/import/file` | `share` | yes, with `error` | the page's `h1` |
| `error` | `/import/file` | `1`, beside `source=share` | yes, with `source` | the page's `h1` |
| `code`, `state` | `/ai` | OpenRouter's answer to a sign-in this tab started | yes | none moved: the app's first page |

### `tab`

Budgets and Reports resolve the value through `tabIndexFromParam`
(`core/utils/tab-query-param.utils.ts`); a value the list does not hold opens
the first tab, since a tab group handed -1 shows no tab at all. Both follow
the parameter while open, not only as they are built: a budget alert's link,
`/budgets?tab=budgets`, may be tapped on Budgets itself. Each opens the tab,
moves the strip as well as its field, and strips `tab`.

On arrival the page's `h1` takes focus. While the page is open, focus on one
of the strip's tabs, or inside the tab body the link takes away, goes to the
tab the link opens; focus anywhere else stays.

The links come from the data hub (*Budgets*, *Recurring rules*, *Goals*,
*Monthly snapshots*), a budget alert, Upcoming Bills and Forecast (to
`?tab=recurring`), and the dashboard when a bill link cannot be shown there.

### `panel`

Settings' accordion opens the named panel and closes Preferences, which is
long enough to push it out of view. Any other value leaves the default shape,
Preferences open. The value stays in the address, and focus is the arrival's,
on the `h1`. The data hub's *Categories* row links `?panel=categories`, and
the dashboard's *Customize dashboard* `?panel=dashboard`.

The page follows the value while it is open
([ADR 0298](ADR/0298-three-small-holds.md)). A change to a listed panel, as
Back and Forward make one, opens that panel and closes Preferences, unless the
address moved to also holds `?section=security-activity`, which stands in
Preferences. The other listed panel is left as the reader has it, and an
address that names no panel, or one the page does not list, moves nothing. The
three panels' open states are signals bound both ways, so a panel the reader
closed by hand is known to be closed and a later change opens it again. Focus
inside the body of a Preferences that closes goes to the header of the panel
that opened; focus anywhere else, Preferences' own header included, stays.

Only a change of the value is followed, and the value is not stripped. So a
second link to the panel already in the address opens nothing, even where the
reader has closed that panel by hand. No link on Settings or in the shell
names a panel, so none is met today.

### `section`

Each page exports the sections it lists and resolves the value through
`sectionFromParam`, which answers null for a value it does not hold. On a
listed value the page claims its arrival and brings the section to the top
of the view under the fixed header, through `landOnSection`: a smooth scroll
unless the reader asks for reduced motion, then focus.
`.main-container`'s `scroll-padding-top: calc(64px + var(--safe-top))` keeps
the header off it. The padding is the header's height at all times, on a
phone too while a downward scroll has taken the header away: any upward
scroll brings the header back, so a landing above the view, placed with a
smaller padding, would end under it. The cost is that focus on a control in
the top 64px of the window scrolls the page further than an absent header
needs. `main-layout.component.spec.ts` holds the rule, *keeps the page's
scroll padding at the header's height while the phone header is away, since
any upward scroll brings it back over a landing*
([ADR 0303](ADR/0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md)).

| Link | List | Lands on |
|---|---|---|
| `/settings?section=security-activity` | `SETTINGS_SECTIONS` | `#security-activity-label`, *Recent Sign-In Activity*, with Preferences opened whatever `?panel=` says |
| `/ai?section=category-memory` | `AI_SECTIONS` | `#category-memory-title`, *Remembered categories* |
| `/ai?section=tag-memory` | `AI_SECTIONS` | `#tag-memory-title`, *Remembered tags* |
| `/ai?section=api-keys` | `AI_SECTIONS` | `#cloud-ai-providers-title`, *Cloud AI Providers* |
| `/about?section=feedback` | `ABOUT_SECTIONS` | the feedback card's *Send feedback* button |
| `/transactions?section=saved-searches` | `TRANSACTIONS_SECTIONS` | the filters' search field, with the saved and recent searches under it when the account has any |

`/ai` lands only once its keys have loaded, or failed to, so the cards above
the memory cards do not push the section away after it lands. A slow read
leaves the reader time to start using the page, so that landing yields to
them: it passes `onlyIfDropped` and the page's `h1` as `from`, moves focus
only from the document or that heading, where the arrival left it, and
scrolls only when it moves focus. Focus placed on a control stays there,
with the page where it was read
([ADR 0255](ADR/0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md)). Transactions
calls `TransactionFiltersComponent.openSearch()` after its first render,
which opens the panel and focuses the field; the field's focus handler opens
the suggestions.

The value stays in the address, so the link is one history entry and Back
returns to where it was followed. A value the page does not list, or
`?section=` on a page that follows none, opens the page in its usual shape
with its `h1` focused. The links are the data hub's rows;
`stored-data.service.spec.ts` holds each to its page's list.

### `bill` and `recap`

A reminder's tap opens `/dashboard?bill=<rule id>` or
`/dashboard?recap=<week key>` (`core/utils/notification-route.utils.ts`). The
dashboard follows either while open and strips both.

- **`bill`** claims the arrival and brings the rule's row on Upcoming Bills
  into view and focus. When the card is hidden, or the server confirms the
  rule has no row in the fortnight, the dashboard moves to
  `/budgets?tab=recurring`, replacing the entry, and says why once it has
  landed. That move is an arrival at Budgets.
- **`recap`** makes no claim. The `h1` takes focus on arrival; once the
  recap has loaded, and when it shows the week the link names, focus moves to
  the recap, unless the reader has moved it since the link was followed.
  Otherwise the heading keeps it
  ([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

### `tx`, `action`, `date` and `showAll`

- **`tx`** names a transaction, from the import history's link and from
  **View** on the notice a saved transaction raises. The page widens its
  filters to all dates, strips the parameter, and once the list has loaded
  the window that holds the row, scrolls to it and opens its edit dialog. A
  transaction since deleted is said in a notice instead
  (`import.linkedTransactionGone`). When `tx` is present `date` is not read.
  It is followed while the page is open as well: View pressed on
  `/transactions` itself changes the query alone, so the page's
  `queryParams` subscription strips a `tx` that arrives after the page was
  built and opens it where the page stands, the window being seeded by
  then. The `tx` the page was built with is
  still opened once, after the first window seed, on the first set of
  filters the panel sends
  ([ADR 0222](ADR/0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md)).
  A row whose read fails, for either, is said in an error notice,
  `transactions.viewFailed`, *Couldn't open that transaction. Try again.*, up
  for 7 s, being two sentences
  ([ADR 0298](ADR/0298-three-small-holds.md)).

  A `tx` followed in place may name a row the list does not show
  ([ADR 0258](ADR/0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md)).
  The window is first waited for: a save refreshes it as it lands, View
  can be pressed inside that refresh, and a window read then is the one
  from before the save. `TransactionWindowService.settled()` answers once
  no reset, refresh or jump is out, and the landing waits on it before its
  first look and again after each read of its own, which a newer read may
  have replaced unanswered. A transaction that is gone is said so before
  any of that.
  A date the window does not hold is jumped to; one it holds is refreshed
  first, since a row just saved is not in the window until its refresh
  lands. If the row is still not listed, a filter is set, and the filters
  are what hide it, they are cleared through the filters panel, one notice
  names the row they were cleared for (`transactions.filtersClearedToShow`,
  *Filters cleared to show {description}*), and the row is landed on after
  the reset the panel's emission causes, with no second clear. The notice
  has a second sentence for a set that holds dates and nothing else, a
  start, an end or both: `transactions.datesWidenedToShow`, *Showing all
  dates to show {description}*. The panel opens on this month, which it
  wrote and no reader chose, and nothing in the set says who wrote a date,
  so the test is dates alone (`onlyDatesSet`), read before the clear, and
  a range the reader picked with nothing beside it reads the same words
  ([ADR 0271](ADR/0271-view-says-the-dates-were-widened-when-only-dates-were-set.md)).
  A row the
  filters let through, or one missing with no filter set, is missing for
  another reason, such as a day with more rows than the window holds, the
  window's edge falling inside it: its date is jumped to, and nothing is
  cleared or said. That jump is made with a filter set and with none, and
  on the pass after a clear; a date already jumped to is not jumped to
  twice, unless that jump was replaced before it landed, the date sort
  flipped, and the window that settled does not hold the date. After it the row is looked for once more, and the filters are
  cleared if it came in unlisted: a row that answers the search by its typo
  pass alone is let through while the window lacks it, and left out once
  the jump brings it in beside a row that answers exactly, since the typo
  pass is read over the whole window. Nothing is cleared, jumped to or
  said while the refresh or the jump has failed, or for a row already
  listed.

  The landing parked for the cleared filters waits for a set with no
  filter in it, and never lands on a set that holds one. The panel takes
  the cleared set at the next render, and one of its own timers can fire
  first: the search box and the amount boxes commit what was typed 250 ms
  after the last key, and send the old filters with it. The landing stays
  parked through such a set, for the cleared one the panel sends next. It
  is let go when another set is handed to the panel in the cleared one's
  place, an insight chip or filters from another page, which the page
  knows by no longer holding the cleared set it parked with: no empty set
  follows then, and no form opens later under filters the reader chose.
  The cleared set lets the id go as the second pass begins; a search the
  reader commits while that pass still reads the window is applied, and
  the pass, finding a filter set when its reads are over, scrolls to
  nothing and opens nothing
  ([ADR 0310](ADR/0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md)).
  None of those notices, `import.linkedTransactionGone` and
  `transactions.viewFailed` among them, is raised while a delete waits on its
  Undo, since a notice in the Undo's place makes the delete real: the sentence
  is announced in the live region instead, the failure's assertively, as an
  error notice is. A row whose own confirmed delete is waiting or done counts
  as gone, so no filter is cleared for it and no form opens. And once the page
  has been left, nothing is said and no form opens
  ([ADR 0284](ADR/0284-five-small-holds.md),
  [ADR 0298](ADR/0298-three-small-holds.md)).

  View reads where the router stands when it is pressed. On
  `/transactions` its navigation replaces the entry and merges the query
  (`replaceUrl`, `queryParamsHandling: 'merge'`), so the strip of `tx`
  leaves the one entry there was, with its `showAll` and `date`, and one
  Back leaves the page. From any other page it adds an entry, as any link
  there does.

  A transaction form that is already open is left alone, since it has no
  check for unsaved typing and a second form would stack on it: the row is
  scrolled to and highlighted and nothing is opened. That holds for a View
  pressed on the page and for one that arrives from another page with a
  form still open, as a navigation closes no dialog. A form that is
  closing, or a dialog of another kind, does not stand in the way.
- **`action=add`** opens the add form, from the empty state of the
  dashboard's Recent Transactions, and is followed while the page is open. Focus
  returns to the `h1` as the form closes, and once a transaction is added
  to the new row's menu button ([accessibility.md](accessibility.md)).
- **`date`** sets the filters to that day, from a day on the dashboard's
  Recent Transactions. A value that is not a day key is ignored.
- **`showAll=true`** starts the filters on all dates, from the import
  wizard once it has written its rows.

`date` and `showAll` describe what the page shows and stay in the address;
`tx` and `action` name something to do once and are stripped together.

### `source` and `error`

The web share target redirects to `/import/file?source=share`, adding
`error=1` when it could not keep the shared files. The wizard strips both,
drains the shared files, and says the share was lost when `error=1`
(`import.shareLost`). A plain visit drains too, so a share that was left
there needs no flag. [share-import.md](share-import.md) has the flow.

`ShareIntakeService` makes the same address for a session that finds a share
waiting. It pushes an entry, except where the wizard is already the page
shown, or where the arrival it replaces or the page it leaves says
`error=1`: there it replaces the entry.

An arrival with both parameters that `authGuard` turns away is noted in
`sessionStorage`, and said on the first page the reader lands on. Until it
has been said, `/login` and `/lock` replace the history entry they cover
where they otherwise push one, so Back does not reach `error=1`
([ADR 0321](ADR/0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md)).

### `code` and `state`

OpenRouter returns a sign-in the AI page started to `/ai?code=…&state=…`. It
is a full load, so the page is the app's first and no arrival is made. The
page strips both before it finishes the connection, so neither stays in
history or reaches a reload
([ADR 0208](ADR/0208-a-fourth-provider-reaches-the-app-through-openrouter-and-every-provider-is-named-in-one-list.md)).

## Adding a route or a parameter

- **A route:** a `title` that is the key of its page's `h1`, in all three
  catalogs; a row in `PAGE_TITLES`; and a child of the shell if it needs a
  session, which guards it with no line of its own. The page draws
  `app-page-header` outside any `@if`, so its heading is there on arrival.
- **A section link:** an entry in the page's exported list, a target that
  can hold focus (`tabindex="-1"` on a heading), a `claim()` and a
  `landOnSection` call, and the link's row in `STORED_DATA_KINDS` when the
  data hub carries it.
- **A one-shot parameter:** strip it once consumed, with `replaceUrl`, as
  the table's stripped rows do.
- **Never** put what a user typed in a route or a parameter: analytics reads
  the path ([analytics.md](analytics.md)).

## Where it is held

- `app.routes.spec.ts`: the fourteen titles in three catalogs, the guard on
  entering the shell and on every move inside it, no guard on a query-only
  change, and `/household/:hid`.
- `auth.guard.spec.ts`: the three guards' answers, the lock's remembered
  target, a lost share noted as it is turned away, and `authGuard` as a child
  guard.
- `app-title.strategy.spec.ts` and `page-arrival.service.spec.ts`: the
  title in three languages and before the catalog, and every arrival and
  non-arrival above.
- `tab-query-param.utils.spec.ts`, `land-on-section.spec.ts`,
  `stored-data.service.spec.ts` and each page's spec: the parameters.
- `routes-arrival.smoke.spec.ts`, on the emulators: the guard after a real
  sign-out, the twelve arrivals in English, in Japanese and in Traditional
  Chinese, one case a language, each signing in on `/login`, *See all*
  pressed with motion on, and the six section links with Back.
  `transaction-overflow.smoke.spec.ts` makes View's move on `/transactions`
  under a filter that hides the row and under the month the page opens on,
  reading that the row stands in view afterwards; it saves a row's own
  form, presses View on the notice that raises and goes Back once, reading
  the options the router was given; and it renames a row out of the search
  in force and presses View inside that save's refresh. `app.smoke.spec.ts` walks the routes and checks
  `page_title` on each.
- Journeys 148 to 151 in [e2e.md](e2e.md).
