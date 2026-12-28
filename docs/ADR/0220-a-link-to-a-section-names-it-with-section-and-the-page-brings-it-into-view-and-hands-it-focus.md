# 220. A link to a section names it with `?section=`, and the page brings it into view and hands it focus

**Status:** Accepted, implemented · **Date:** 2026-12-07 · **Issues:** #585

Reference documentation lives in [../routes.md](../routes.md),
[../data.md](../data.md), [../accessibility.md](../accessibility.md),
[../testing.md](../testing.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

A link to one section of a page now names it with one parameter,
`?section=`, and the page brings that section to the top of the view under
the fixed header and hands it focus. Six rows of the data hub use it:
*Security activity*, *Category memory*, *Tag memory*, *API keys*, *Saved
searches* and *Feedback*, each of which opened its page at the top. *Saved
searches* lands on the transaction filters' search field, with its
suggestions open when the account has any. The parameter is read once on
arrival and left in the address, and a value a page does not list opens the
page in its usual shape. The finding is draft F22 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
read as row A39.

The landing claims the page's arrival
([0219](0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md)),
so the page's name is said and its heading does not take focus from the
section. It goes through the focus helper of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md).

## Context

Read on 2026-11-21 at 1024px, light, English, by pressing Enter on each row
of `/data`:

- *Security activity* opened `/settings` with Preferences open and focus on
  `<body>`; the section stood 1729px down the page.
- *Category memory*, *Tag memory* and *API keys* each opened `/ai` at its
  top.
- *Saved searches* opened `/transactions`, where saved searches show only
  among the search field's suggestions.
- *Feedback* linked `/about` bare as well, its card below About's
  information, privacy and welcome cards.

*Categories* and the three budget rows already landed, on Settings'
`?panel=categories` and on Budgets' `?tab=`, and *Monthly snapshots* on
Reports' `?tab=insights`. The rows' links are `STORED_DATA_KINDS` in
`stored-data.service.ts`, and the five that fell short carried a route
alone.

## Decision

### One parameter, read once and left in place

`?section=` names a section a page can land on. Each page that follows it
exports its list, as Budgets exports `BUDGET_TABS`, and resolves the value
through `sectionFromParam` (`core/utils/tab-query-param.utils.ts`), which
answers the section, or null for a value the list does not hold:

| Page | Its list | Value | Data hub row | Lands on |
|---|---|---|---|---|
| `/settings` | `SETTINGS_SECTIONS` | `security-activity` | *Security activity* | the *Recent Sign-In Activity* heading, `#security-activity-label` |
| `/ai` | `AI_SECTIONS` | `category-memory` | *Category memory* | the *Remembered categories* heading, `#category-memory-title` |
| `/ai` | `AI_SECTIONS` | `tag-memory` | *Tag memory* | the *Remembered tags* heading, `#tag-memory-title` |
| `/ai` | `AI_SECTIONS` | `api-keys` | *API keys* | the *Cloud AI Providers* heading, `#cloud-ai-providers-title` |
| `/about` | `ABOUT_SECTIONS` | `feedback` | *Feedback* | the feedback card's *Send feedback* button |
| `/transactions` | `TRANSACTIONS_SECTIONS` | `saved-searches` | *Saved searches* | the filters' search field, its suggestions open |

The page reads the value from the route's snapshot as it is built, once,
and leaves it in the address, as Settings leaves `?panel=`. A strip would
be a second navigation, and the header's `NavigationEnd` handler scrolls the
content to the top on every one, so it would undo the landing. Left in
place, the link is one history entry: Back returns to `/data`.

The four headings take `tabindex="-1"`, so they can hold focus and stay out
of the Tab order.

### Into view under the header

`landOnSection` (`shared/utils/land-on-section.ts`) brings the section to
the top of the view and focuses it once the next render has settled,
through `focusWhenRendered`. It scrolls with `block: 'start'`, smoothly
unless the reader asks for reduced motion, as Upcoming Bills' landing does,
and then focuses with no second scroll. A section the page does not have is
left alone.

The header is fixed over `.main-container`, and nothing set a scroll margin,
so `block: 'start'` would have put the section under it.
`main-layout.component.scss` gives the container
`scroll-padding-top: calc(64px + var(--safe-top))`.
*Kept by
[0303](0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md):
the padding stands while the phone header is scrolled away too, since any
upward scroll brings the header back over a landing.*

### Each page

- **Settings.** Security activity stands inside the profile settings in the
  Preferences panel, so `security-activity` opens Preferences whatever
  `?panel=` asks for; with `?panel=categories` beside it both panels are
  open. The page claims the arrival and lands from its constructor.
- **`/ai`.** The page claims the arrival at once, in `ngOnInit`, and lands
  only once its keys have loaded, or failed to: the key fields filling in
  above the memory cards would push a section landed on earlier out of
  view.
  *Amended by
  [0255](0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md):
  the landing moves focus only from the document or the page's `h1`. When
  the reader has placed focus elsewhere during the read, the scroll and
  the focus are dropped together.*
- **About.** `feedback` claims the arrival and lands on `.feedback-button`.
- **Transactions.** `saved-searches` claims the arrival and, after the
  page's first render, calls `TransactionFiltersComponent.openSearch()`
  through a `viewChild`. That one public method opens the filters panel and
  focuses `.search-input`; the field's own focus handler then shows the
  saved and recent searches under it when the account has any. The field
  stands above the list, so it does not move while the rows load. The page
  still takes `tx` and `action` off the address when it consumes them, and
  leaves `section` there.

### A value a page does not know

An unknown value, or `?section=` on a page that follows none, opens the page
in its usual shape. The page claims nothing, so its arrival focuses its
`h1` as on any other page: a stale link lands somewhere, not nowhere.

### The hub's rows are held to the pages' lists

The six rows carry `queryParams: { section: … }` in `STORED_DATA_KINDS`.
`stored-data.service.spec.ts` imports the four exported lists and fails
when a row names a section its page does not list, as it already did for
`?tab=`.

### Where it is held

- **The resolver and the landing.** `tab-query-param.utils.spec.ts`,
  *sectionFromParam*: a section the page has, and null for a value that
  names none, matching exactly. `land-on-section.spec.ts`: a smooth scroll
  to the top once the page has rendered, focus with no second scroll, a
  jump under reduced motion, a section drawn with data that arrived after
  the page, and nothing for a section the page does not have.
- **Each page, on its real template.** `settings.component.spec.ts`,
  *?section=*: the heading at the top of the view and focused, the claim,
  Preferences opened beside `?panel=categories`, and the default shape for
  an unknown value. `ai-settings-page.component.spec.ts`, *a link that
  names one of its sections*: for each of the three, the claim before the
  keys load, no landing while they load, and the heading at the top and
  focused once they have; a landing when the keys cannot be read; and the
  usual shape for an unknown value. `about.component.spec.ts`: *Send
  feedback* at the top and focused, and the usual shape for an unknown
  value. `transactions.component.spec.ts`: the claim and focus in the search
  field, nothing for an unknown value, and `section` left in the address
  when a consumed action is stripped. `transaction-filters.component.spec.ts`,
  *openSearch()*: the panel opened and the field focused, the saved searches
  shown under it, and no list for an account with none.
- **The rows.** `stored-data.service.spec.ts`: every row's section is in its
  page's list, and the section each Settings, About, AI and Transactions row
  names. `data-hub.component.spec.ts`: each row links its section.
- **On the emulators.** `routes-arrival.smoke.spec.ts`, one case a row:
  from `/data`, a click on the row's link reaches the address with
  `?section=`, its target takes focus and stands inside the visible part of
  the content below the header, and Back returns to `/data` with the hub
  drawn.
- **In a browser.** Journey 150 in [../e2e.md](../e2e.md).

## What was rejected

- **A value of `?panel=` or `?tab=`.** Both open a panel or a tab, not a
  place on the page, and Budgets and Reports strip their `?tab=`; a section
  is a landing, and stays.
- **Stripping `?section=` once read.** The strip's own `NavigationEnd`
  scrolls the content back to the top, and the address would no longer say
  where the link led.
- **An anchor fragment.** The app does not turn on the router's anchor
  scrolling, and a fragment would neither claim the arrival, nor hand focus
  to the section, nor wait for the data a section stands below.
- **A section of its own for saved searches.** The owner chose the search
  field with its suggestions open, where the saved searches are used.

## Consequences

- Each of the hub's rows now lands where it says, in view and in focus.
- A new section link needs an entry in the page's exported list, a target
  that can hold focus, a `claim()` and a `landOnSection` call; the hub's
  spec fails for a row whose value is not listed.
- The content now keeps 64px plus the safe area clear under the header for
  any `scrollIntoView` with `block: 'start'`, not only for these landings.

## Departures from the issue and the plan

- **The work landed as two pairs of commits,** the first for Settings and
  About with the helper, the second for the AI page and saved searches.
- **The smoke's Back is `Location.back()`** with the router's location
  listener set up by hand in the spec. TestBed has no real browser history;
  the browser run pressed the browser's Back.

## What the browser runs found

One run on 2026-12-07 against the emulators (journey 150 in
[../e2e.md](../e2e.md)), at 1024px and 320px:

- At 1024px each of the six rows landed: the Security activity heading 161px
  from the top with the header's bottom at 64px, the two memory headings at
  206px and 474px, the providers heading flush under the header, *Send
  feedback* at 129px, and as Alex the search field focused with *Coffee
  runs* under *Saved* and a recent search under it. The page's name was said
  each time, and Back returned to `/data`.
- At 320px all six landed with no horizontal overflow. Settings' smooth
  scroll ended with its heading under the header about four seconds after
  the arrival.
- As Robin, who has no saved search, the field took focus with no list.
- `?section=nope` on each of the four pages opened the usual shape with the
  `h1` focused and the name said; `?panel=categories&section=security-activity`
  opened both panels and focused the heading.

## Known gaps

- **`?tab=` and `?panel=` keep their own behaviour.** Budgets and Reports
  strip `?tab=` and follow it while open; Settings reads `?panel=` once and
  opens a panel without moving focus there. A link to a tab or a panel
  lands on the page's heading, not on the tab or the panel.
  *Settings' half closed by
  [0298](0298-three-small-holds.md):
  Settings follows `?panel=` while it is open. The rest stands: a panel's link
  is no landing, and on arrival focus is the page heading's.*
- **Saved searches have no section of their own.** They are reached only
  through the search field's suggestions.
- **A section further than one screen down a long page scrolls for a
  while.** Settings' smooth scroll at 320px took about four seconds to end;
  reduced motion makes it a jump.
- **The smoke's geometry holds the two targets that start in view only to
  be in view.** The providers heading and the search field sit near the top
  of their pages, so the check passes whether or not anything scrolled.
