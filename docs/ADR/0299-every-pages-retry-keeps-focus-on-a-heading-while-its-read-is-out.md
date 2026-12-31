# 299. Every page's Retry keeps focus on a heading while its read is out

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #708

Reference documentation lives in
[../page-states.md](../page-states.md),
[../accessibility.md](../accessibility.md),
[../household.md](../household.md),
[../forecast.md](../forecast.md),
[../recurring.md](../recurring.md),
[../goals.md](../goals.md) and
[../testing.md](../testing.md).

A reader who pressed *Retry* on the dashboard kept a place in the page
while the read was out. On every other page the button left as the read
opened and focus fell to the document until the read landed. Now focus
stands on a heading for that time on all of them: Budgets, Goals,
Recurring, the category manager, Reports and its comparison with last
year, Forecast, Import history, the saved answers, the household, and the
first load of the transaction list. Then it goes on to where it always
went. Five of those surfaces draw no heading of their own, so the one
focus helper now takes an element outside its host, and a small lookup
finds the heading of the page a surface is drawn in. This is the first
line of #708, which stays open for the rest of what it lists, and a row of
tracker #622.

Closes a gap of
[0294](0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md):
the *Retry* of the other pages still dropped focus to the document while
the read was out.

Extends that record's two landings, the heading armed before the read is
opened and the landing after it made `from:` the heading, from the
dashboard to every page with a *Retry*.

Extends
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)'s
one focus helper: `focusWhenRendered` takes an element, or a function that
answers one, where it took selectors alone.

Keeps the landings of
[0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md),
[0253](0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md)
and
[0297](0297-five-landings-0201-and-0253-left.md)
as they were: where focus goes once the read has landed does not change,
and an edge row's *Retry* in the transaction list still keeps the row
beside it. Keeps the household's rule that a change of household leaves
focus on the switcher.

## Context

0294 read the fault on the dashboard and mended it there. Its *Known gaps*
named ten more places with the same press and the same loss, and said the
same two landings would close it.

Five of the ten own the page's heading. Budgets, Reports, Import history,
the saved answers and the household each draw `app-page-header`, whose
`h1.page-title` already carries `tabindex="-1"`. For them the dashboard's
shape fits as it stands.

The other five do not. Goals and Recurring are tabs of the Budgets page,
Forecast is a tab of Reports, the category manager sits in a panel of
Settings, and the transaction list is drawn inside the `/transactions`
page. `focusWhenRendered` looked for its
target under the host it was given, and none of the five holds a heading
under its own host.

The household differs in another way. It does not hand focus on from a
`focusAfterRetry` of its own. Its `retry()` arms a swap (`afterSwapTo`),
and `land()` moves focus when the view the swap waits for comes in. The
same `land()` serves a leave, a dissolve, a create, a loss and a change of
household, none of which pressed a *Retry*.

## Decision

### The helper takes an element

`focusWhenRendered`, in `src/app/shared/utils/focus-when-rendered.ts`,
takes a `FocusTarget`:

| The target is | What is focused once the render has settled |
|---|---|
| a selector, or a list of them | the first found under the host, as before |
| an element | that element, wherever it stands, while it is on the page |
| a function | what it answers when the render has settled, while that is on the page |

An element that is missing, or that has left the page by then
(`isConnected`), moves nothing and stands no held-key guard.
`onlyIfDropped`, `from`, `preventScroll` and `scroll` act on an element as
they do on a selector.

### `pageHeadingOf` finds the heading of the page a surface is drawn in

`pageHeadingOf(host)`, beside the helper, walks up from the host, the host
included, and answers the `h1.page-title` of the first element that holds
one. A page is mounted under the router's outlet with its header inside
it, and a tab's body, a card or a list is drawn somewhere under that, so
the first ancestor that holds a page title is the page.

- The walk ends at `.content-wrapper`, the element `MainLayoutComponent`
  draws the outlet in. Past it nothing is the page, and a title standing
  outside it is not answered.
- A title inside `.cdk-overlay-container` is a dialog's. It is answered
  only to a host that is in the overlay with it, and a host in an overlay
  is never given the heading of the page behind it.
- A host drawn outside the shell, as in a spec, is walked from to the
  document's root.
- With no title found it answers null, and the surface then holds nothing
  and hands on from the document alone, as it did before.

### Where focus stands, surface by surface

| *Retry* on | Focus stands on, while the read is out | How it is found |
|---|---|---|
| Budgets | the page's `h1.page-title` | a selector under the page's own host |
| Reports, the period's | the page's `h1.page-title` | the same |
| Reports, the comparison with last year | *Monthly Details*' `h2#monthly-details-title`, which takes `tabindex="-1"` | the same |
| Import history, the saved answers | the page's `h1.page-title` | the same |
| the household | the page's `h1.page-title` | the same, in `retry()` |
| Goals, Recurring | the Budgets page's `h1.page-title` | `pageHeadingOf`, read at the press |
| Forecast | the Reports page's `h1.page-title` | `pageHeadingOf`, read at the press |
| the transaction list's first load | the heading of the page the list is drawn in | `pageHeadingOf`, read at the press |
| the category manager | the header of the Settings panel it sits in; the page's heading where it is drawn in no panel | `closest('mat-expansion-panel')`, then `pageHeadingOf` |

The period's *Retry* on Reports holds on the page's heading because the
spinner takes the place of the tab strip and every body. The comparison's
own *Retry* reopens one read under *Monthly Details*, whose heading stands
right above the sentence that left.

The category manager holds on its panel's header because the page's
heading is a screen or more above it on Settings, and the header names the
manager and stands right over it. The header is a tab stop of its own, the
one hold here that is.

So a reader can tab away from it while the read is out and tab back, and
focus found on it at the landing would be taken for the hold and moved.
The manager therefore lets the header go the first time focus leaves it:
a `focusout` listener is put on the header as the hold is made, and on the
first one whose target is the header it clears `heldOn` and ends itself.
Whoever is on the header after that chose it, and the landing leaves them
there, on a read that answers and on one that fails again. Standing focus
on the header leaves nothing, so the hold does not end itself. A window
that loses focus fires `focusout` with the header still the document's
active element, and that is not taken for the reader leaving. The listener
is also ended as the landing is queued, at the next *Retry* and with the
component.

Every hold passes `onlyIfDropped` and `preventScroll`. A press that did
not hold focus on *Retry* moves nothing, and the page is not scrolled to a
heading that may stand a screen above what the read draws, as 0294 has it
for the dashboard's period.

Every hold is asked for before the read is opened, for the reason 0294
gives: a read that answers as it is subscribed to queues both landings for
one render, and they run in the order they were queued.

### A nested surface keeps what it held, and lets it go

Goals, Recurring, Forecast, the category manager and the transaction list
each keep the element read at the press in a field, `heldOn`. The landing
after the read passes it as `from:` and clears it as the landing is
queued. So only the landing of the read that *Retry* opened moves focus on
from the heading, and no later landing does.

The heading is read at the press, not when the surface is built. A tab's
body is attached to the page only while its tab is the one shown, so at
construction Goals and Recurring may stand under no page at all.

The pages that own their heading read it from their own host as the
landing is queued, and keep no field.

### What takes no `from:`

A landing that no *Retry* armed moves focus from the document alone, and a
reader who stands on the page's heading, by arrival say, stays there:

- **A horizon change on Forecast whose read fails.** `focusAfterRetry`
  takes `retried`, and passes `from:` only for a read a *Retry* opened.
  The *Retry* that failed state then draws is the same *Retry*, and its
  press holds and hands on like any other.
- **A first load of the transaction list that fails.**
  `focusRetryInPlaceOfRows` takes no `from:`.
- **An edge row's *Retry* in the list.** It keeps the row beside it
  (0297), and the page's heading is not asked for.

### The household keeps the heading with the swap its *Retry* armed

`HouseholdComponent.retry()` asks for the hold, reconnects, arms the swap,
and then records the heading together with that swap (`heldOn`, the
heading and `pageFocus.awaited()`). `land()` passes `from:` the heading
only when the swap it is landing is the one recorded, and drops the record
when it lands or when another swap has taken its place. A swap armed by a
loss, a leave or a create is another swap, and moves no focus from the
heading.

`SWAP_LANDINGS` gains no entry for the wait. One there would end the swap
at the wait, and would take focus from the switcher on a change of
household, whose wait is the same view.

### Where it is held

- **The helper.** `focus-when-rendered.spec.ts`, under *an element for a
  target*: *focuses an element outside its host*; *reads a function at the
  render, not when the hand-off is asked for*; *moves nothing, and stands
  no guard, when the function answers no element*; *moves nothing, and
  stands no guard, when the element has left the page*; *keeps to
  only-if-dropped, from and prevent-scroll as a selector does*.
- **The lookup.** The same file, under *pageHeadingOf*: *answers the
  heading of the page a nested host sits in*; *answers the heading a host
  draws itself*; *answers null outside a page*; *answers null for a host
  that is on no page at all*; *does not reach from an overlay to the page
  behind it*; *does not answer an overlay's page title to a host on the
  page beside it*; *stops at the shell's wrapper of the routed page, and
  answers no page title standing outside it*.
- **Every surface, over its real service.** `holdsFocusOnItsHeading` now
  stands at the top of `src/app/failed-reads.spec.ts` and takes the mount,
  the held read, the hold and the landing. It declares *stands focus on
  its heading, no tab stop, while the retried read is out, and hands it on
  once the read answers* (for the category manager's panel header the
  title reads without *no tab stop*, and the `tabindex` is not read);
  *hands focus from its heading back to Retry when the retried read fails
  again*; *leaves focus the reader moved off its heading while the retried
  read is out*; *moves no focus from a Retry pressed while the reader
  holds focus elsewhere*; and, for a caller that passes
  `withoutScroll: true`, *stands focus on its heading without scrolling
  the page to it*, which reads the option the heading's `focus()` was
  called with. Every surface of this record passes it; the dashboard's
  five calls do not, and keep their four. For a hold that is a tab stop,
  the category manager's alone, it declares three more: *leaves a reader
  who went elsewhere and came back to its heading, a tab stop, on it once
  the read answers*; *leaves that reader on its heading when the retried
  read fails again*; and *still hands focus on from a second Retry after a
  reader came back to its heading on the first*. It runs for the Budgets tab, the Recurring
  tab, the Goals tab, the category manager, the import history and the
  saved answers under *on its Retry*; for Reports under *on the period's
  Retry* and, in its comparison with last year, *on its own Retry*; and
  for Forecast under *on its Retry, drawn under the Reports header*. The
  dashboard's five calls of it pass as they did.
- **Forecast's horizon.** The same describe: *stands focus on the page's
  heading while the retried read of a horizon change is out, and hands it
  on to the horizon chosen*; *leaves focus the reader put on the page's
  heading when, after a Retry that landed, a horizon change's read fails*.
- **The household.** `household.component.spec.ts`, under *where focus
  goes when an action swaps what the page shows*, *while a retry is out*:
  *stands focus on the page's heading, no tab stop, and hands it on to the
  household that comes in*; *hands focus from the page's heading to the
  setup when the retry finds no household*; *hands focus from the page's
  heading back to Retry when the retry fails again*; *stands focus on the
  page's heading without scrolling the page to it*; *leaves focus the
  reader moved off the page's heading meanwhile*; *moves no focus from a
  Retry pressed while the reader holds focus elsewhere*. Beside them:
  *leaves focus on the page's heading when access is lost with nobody
  having pressed Retry* and *keeps focus on the switcher, not on the
  page's heading, while the household switched to loads*.
- **The transaction list.** `transaction-list.component.spec.ts`, under
  *drawn in a page, under the page's heading*: *stands focus on the page's
  heading, no tab stop, while the load its Retry started is out, and hands
  it on to the first row*; *stands focus on the page's heading without
  scrolling the page to it*; *hands focus from the page's heading back to
  Retry when the load fails again*; *hands focus from the page's heading
  to the empty state's button when the load lands with no row*; *leaves
  focus the reader moved off the page's heading while the load was out*;
  *moves no focus from a Retry pressed while the reader holds focus
  elsewhere*; *leaves focus an arrival stood on the page's heading there
  when the first load fails*; and *stands focus on the ${place} row, not
  on the page's heading, while the ${edge} page its Retry asked for is
  out*, for the edge above and the edge below.
- **On the emulators.** `failed-reads.smoke.spec.ts` gains three cases,
  eighteen in all. Each of the three holds the read its *Retry* reopened
  and then lets the emulator answer it: *keeps focus on the budgets page's
  heading while the read its Retry reopened is out, and hands it to the
  first budget's menu button once the emulator answers*; *keeps focus on
  the household page's heading while the memberships read its Retry
  reopened is out, and hands it to the household's first heading once the
  emulator answers*; and *keeps focus on the transactions page's heading
  while the first page its Retry asked for again is out, held by a
  stand-in on getPage that failed it before, and hands it to the first
  row's menu button once the emulator answers*. The first two hold the
  read with `tapReads` in its `wait` mode and let it through with
  `answerWaiting()`; the list's first page is no listener, so a stand-in
  on `getPage` holds it.

## What was rejected

- **A heading of its own for each nested surface.** Goals, Recurring and
  Forecast stand under a tab whose label already names them, and a second
  heading there would be read out as a level the page does not have.
- **The tab's label as the hold.** It is a tab stop that Material moves
  among with the arrow keys, and focus on it invites a change of tab while
  the read is out.
- **A selector that reaches out of the host**, such as a query on the
  document for `h1.page-title`. A dialog over the page, or two pages in
  one document as a spec mounts them, would answer the wrong title.
- **Reading the heading when the surface is built.** A tab's body is
  detached until its tab is shown, and the lookup would answer null.
- **`from:` the heading on every landing.** A horizon change that fails,
  a first load that fails and every swap of the household that no *Retry*
  armed would then move a reader who had come to the heading by
  themselves.
- **An entry for the wait in the household's `SWAP_LANDINGS`.** It would
  end the swap there and pull focus from the switcher on a change of
  household.

## Consequences

- A reader who presses *Retry* anywhere in the app keeps a place in the
  page from the press to the answer. Tab goes on from the heading, or from
  the panel's header.
- Focus moves twice for one *Retry*, as on the dashboard.
- *Monthly Details*' heading can be clicked into focus, as anything with a
  `tabindex` can.
- `focusWhenRendered` can stand focus outside its host. A caller that
  hands it an element answers for where that element is.
- A surface with a *Retry* and no heading of its own reads
  `pageHeadingOf` at the press, keeps what it answers, passes it as
  `from:` on the landing of that read and clears it there.
- A spec for a new *Retry* gets four cases from one call of
  `holdsFocusOnItsHeading`, and the fifth, the hold without a scroll,
  with `withoutScroll: true`.

## Known gaps

- **Focus the reader puts on the heading themselves is moved on** when the
  read that *Retry* opened lands, as 0294 records for the dashboard.
  Nothing on the page marks whose focus it is. It holds for each surface
  here while its own retried read is out, on a heading that is no tab stop
  and that a reader reaches only by a click or a screen reader's own
  cursor. The category manager's panel header, which a reader can reach by
  Tab, is let go when focus first leaves it, so one who comes back to it
  stays; one who held focus elsewhere at the press and then moves to the
  header for the first time is still moved on.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  every hold is let go when focus leaves it, and stands only where it
  moved focus itself.*
- **A retried read that is replaced before it answers leaves focus on the
  heading.** A period change on Reports, for one, opens a read that no
  *Retry* asked for, the retried one is let go, and no landing runs. Focus stays where the hold put it, on a heading that is still on
  the page. Read in the code; no case stages it.
  *Narrowed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  Reports keeps the landing for the read that answers, and four cases
  stage it. Forecast and the dashboard do not.*
  *Closed by
  [0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md):
  Forecast and the dashboard keep it too, the comparison's taken over by the
  period's.*
- **A household retry that ends on *not loaded on this device* has no
  landing.** That view announces itself and is no landing of a swap, so
  focus stays on the page's heading and the swap goes on waiting for the
  household's own view.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  the retry's own swap lands on the notice, and goes on waiting.*
- **The nested surfaces were read in hosts built for the spec.** Goals,
  Recurring and Forecast are mounted under a page header in a wrapper of
  the spec's own, the category manager inside an expansion panel of the
  spec's own, and the transaction list under a heading of the spec's own.
  No spec reads one from inside the Budgets, Reports, Settings or
  transactions page as the app mounts it; the emulator case mounts the
  transaction list in its page, and the browser run below read all five
  in theirs.
  *Closed by
  [0315](0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md):
  four emulator cases read Goals, Recurring, Forecast and the category
  manager in their pages.*
- **The landing after the read still scrolls** where it stands out of
  view, as 0294 lists for the dashboard's period. Only the hold passes
  `preventScroll`. The browser run below met two such scrolls, both older
  than this record. Monthly Comparison's landing on its tab label, 0297's
  landing for a table that does not scroll, took the page from 498px down
  to its top. Reports' period landing on *Show as table* took the page
  474px down. Neither is changed here.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  both are focused where they stand while the press is in view.*
- **The category manager's hold is a control.** Enter or Space on the
  panel's header while the read is out closes the panel over the spinner.
- **The indicator was not measured on these headings in a spec.** They
  draw the app's one `:focus-visible` outline, which 0294's cases read on
  the dashboard's cards. The browser run below read it as computed on
  Budgets' heading alone, and as painted nowhere.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  the shared helper reads it, as computed, on every surface's heading.*
- **No screen reader was run and no device was used.** How the heading and
  the landing after it are read out, one after the other, was not heard.

## Browser run

[Journey 236](../e2e.md#236-retry-keeps-focus-on-every-page), read on
2026-12-28 on the tree at `ee31da47`, against the emulators as Alex in
English at 1024 by 768. The window was reported off screen, so nothing was
read in view: what was read is the DOM and where focus stood. Every
refused and held read was a stand-in in the page, and every *Retry* was
pressed with a real Enter.

On eleven surfaces focus stood where the table above says while the read
was out, matching `:focus-visible`, and went on to the usual landing once
the read was released: Budgets, Goals, Recurring, Import history, the
saved answers, the category manager, Reports' period, its comparison with
last year, Forecast, the household and the transaction list. Goals and
Recurring held on the Budgets page's `h1` and Forecast on Reports', each
inside the page the app mounts it in. The category manager held on its
panel's header, the panel still open and the page 12px down before and
after. *Monthly Details*' `h2` carried `tabindex="-1"`. On Budgets'
heading the computed outline was solid, 2px, `rgb(63, 81, 181)`. On
Budgets a second failure put focus back on *Retry*, and a real Tab made
while the read was out reached the tab label *Budgets* and stayed there
once six budgets were drawn.

The two scrolls after a landing are in *Known gaps*. Not read: any surface
at 375 wide or on a screen shorter than its page; the dark theme; Japanese
and Traditional Chinese; the outline as painted; a horizon change on
Forecast; the household's switcher under a swap; and a retried read that
is replaced before it answers.
