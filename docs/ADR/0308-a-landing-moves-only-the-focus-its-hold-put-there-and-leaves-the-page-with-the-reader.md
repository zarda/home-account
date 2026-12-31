# 308. A landing moves only the focus its hold put there, and leaves the page with the reader

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #708, #710, #680

Reference documentation lives in
[../page-states.md](../page-states.md),
[../accessibility.md](../accessibility.md),
[../household.md](../household.md), [../dashboard.md](../dashboard.md),
[../routes.md](../routes.md) and [../testing.md](../testing.md).

Six things about where focus goes after a *Retry*, and one about a page
that opens at its top. A *Retry* stands focus on a heading while its read is
out, and the landing after the read moved focus on from that heading
whoever had put it there; it now moves on only focus the hold itself put
there. A landing that stood a screen away took the page with it; it is now
focused where it stands while the reader can still see where they pressed.
A household *Retry* that ended on *not loaded on this device* had no
landing; it lands on that notice. A retried read on Reports that a period
change replaced lost its landing; the read that answers in its place runs
it. The test for *focus is on or inside this* was written out in four
components; it is one function. And the second reset of a new page's scroll
undid a scroll the reader had made by a key; it now hears the keys that
scroll. With them, cases the earlier records said nobody had staged. These
are lines of #708, #710 and #680, all of which stay open for the rest of
what they list, and rows of tracker #622.

Closes three gaps of
[0294](0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md):
focus the reader put on the heading themselves was moved on, the landing
after the period's read scrolled the page to its top, and the indicator was
not measured on every heading.

Closes four gaps of
[0299](0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md):
focus the reader put on the heading was moved on, a household retry that
ended on *not loaded on this device* had no landing, a landing out of view
still scrolled, and the indicator was not measured on these headings in a
spec. It narrows a fifth: a retried read that is replaced before it answers
keeps its landing on Reports, and not on Forecast or the dashboard.

Closes three gaps of
[0297](0297-five-landings-0201-and-0253-left.md): the comparison's case was
not at a width the app gives, no case changed the width during a sweep that
then fails, and the list's cases ran over a stand-in for the window's
service alone.

Closes a gap of
[0263](0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md):
a scroll by a key in the one render after a navigation was undone.

Closes a gap of
[0296](0296-a-control-that-leaves-by-itself-hands-its-focus-on.md): no case
failed a first household load with focus inside the page.

Keeps every landing 0294, 0297 and 0299 chose: no target moved. Keeps
[0303](0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md)'s
scroll padding, which is what *in view* is measured against. Applies
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)'s
one focus helper: the hold and the landing are both made by it.

## Context

**Whose focus is on the heading.** 0294 and 0299 stand focus on a heading
when *Retry* leaves the page, and hand it on `from:` that heading when the
read lands. `from:` asks only whether focus is on the element. A reader who
clicked the heading, or took a screen reader's cursor to it, while the read
was out was moved on with the rest, and so was one who had held focus
somewhere else at the press, where the hold had moved nothing at all. Both
records listed it. The category manager alone watched its panel header for
`focusout` and let go, in code of its own.

**A landing a screen away.** Three landings stand far from their *Retry*.
The dashboard's period lands on the selector's chosen button, at the top of
a page whose failed state can be a screen below. Monthly Comparison's lands
on the tab's label where its table does not scroll, above the table the
reader pressed in. Reports' period lands on *Show as table*, the first
control of the body, which stood below the fold in the browser run 0299
records: 498px and 474px of scroll, neither asked for. The hold has passed
`preventScroll` since 0294; the landing never did.

**The household's notice.** A *Retry* on the household page reopens the
connection and waits for a swap. A connection that answers that the
household is not loaded on this device draws a notice which is no landing
of a swap, so focus stayed on the heading and the swap waited on.

**A read that replaces a retried one.** On Reports a period change opens a
read no *Retry* asked for and lets the retried one go. `retried` belonged
to the read that was dropped, so the one that answered ran no landing, and
focus stayed on the heading the hold had put it on.

**Four copies of one test.** `host.contains(document.activeElement)`, or
its equal, was written out in the shared failed state, the household page,
the insights tab and the transactions page.

**A key that scrolls.** 0263 resets a new page's scroll at `NavigationEnd`
and once more after the next render, and skips the second when the reader
has scrolled in between, hearing `wheel` and `touchmove`. A Page Down or a
Space in that one render was undone.

## Decision

### The hold knows what it did

`holdFocusWhenRendered(context, target, previous?, { scrollTo })`, beside
`focusWhenRendered` in `shared/utils/focus-when-rendered.ts`, makes the
hold every surface made by hand, and answers a `FocusHold`:

| | Answers |
|---|---|
| `standing()` | the heading, while the focus on it is the hold's own |
| `pressInView()` | whether the place *Retry* was pressed from is in view |
| `release()` | ends the hold and its watch |

`standing()` is null until the hold's render has moved focus, and stays
null where it moved none: where the reader held focus elsewhere at the
press. A press that left focus on the document, as a tap does in a browser
that focuses no tapped button, is one the hold stands for, and a press made
with focus already on the heading stands at once. From then the hold
watches the heading for `focusout`, and lets go the first time focus really
leaves it, and for `pointerdown`, since a click on a heading that already
holds focus moves none and fires no `focusout`; a window that loses focus leaves the heading the active element
and ends nothing, and neither does focus leaving something inside the
heading. It is released by the next hold on the surface, by the landing,
and when the component goes.

A landing passes the hold as `held:`. `focusWhenRendered`, with
`onlyIfDropped`, moves focus when focus has dropped to the document, or is
inside `from`, or is on what `held.standing()` answers. So focus the hold
put on the heading moves on, and focus the reader put there, or came back
to it with, stays. The hold is released as the landing runs, whether or not
focus moved, so no later landing moves focus from the heading either.

Every surface that held by hand now holds through it: Budgets, Goals,
Recurring, Forecast, Reports' period and its comparison, Import history,
the saved answers, the household, the transaction list's first load, the
category manager, and the dashboard's period, its three cards and its
insights. The category manager's own `focusout` watch is gone, and its
panel header, the one hold that is a tab stop, is held as the others are.

### A landing out of view is focused where it stands

The hold records the control that held focus at the press. `pressInView()`
asks, as the landing runs, whether that control is in view. Once it has
left the page, as a *Retry* has by then, the question is about the spot it
stood on: its box as the press found it, moved by however far each element
around it has scrolled since, and clipped as the nearest element still
standing clips its content. The nearest element still standing is not asked
about itself. On the dashboard it is the page's container and on Reports the
page's too, and some of a page is in view wherever its reader has scrolled
to, which would call every such press in view. The scroll is counted from
the press's own render and not from the press: a page that is shorter while
its read is out pulls its container up as the *Retry* leaves, and that is
the page moving under a reader who is still looking at the same part of the
screen. A press that held no focus under the host is placed on the host.

`inView(element)` is true where the element's box meets the window and
every ancestor that clips it, each less its `scroll-padding-top`. That is
the band 0303 keeps for the phone header, so a landing under the header
counts as out of view. An element that draws no box is not in view.

The landing is focused with `preventScroll` when the press is in view and
the landing is not. Otherwise it is focused as before: a landing in view
moves nothing, and a reader who has scrolled away from where they pressed
is taken to the landing by the browser's own scroll, which the scroll
padding clears the header by. No target changed. The dashboard's cards and
its insights ask the hold itself for `scrollTo`, as a card's heading was
always taken with the browser's scroll (0294).

### The household's *Retry* lands on the notice

The page keeps the hold with the swap its *Retry* armed. When the view
turns to *not loaded on this device* and the swap awaited is that one,
focus lands on the notice: its `app-empty-state`, given `tabindex="-1"`,
`role="region"` and the notice's title as its name. The swap is left
awaited, so the household's own view takes focus when the connection brings
it. A switch that ends on the same notice is another swap, and keeps focus
on the switcher.

### Reports keeps a landing it owes

`landingOwed` is set as a *Retry*'s read opens, `'period'` or
`'priorYear'`, and cleared as a landing is queued. `loadData` runs the
landing when its own read was retried or one is owed, so a period change
that replaces a retried read hands focus on when its read draws or fails. A
reader who pressed the period control themselves holds focus on it, and
`onlyIfDropped` leaves it there. The comparison's own *Retry* is taken over
the same way: a period change opens the year before's read anew and draws
the spinner over *Monthly Details*, and what is owed then is the period's
landing.

### One test for focus inside a region

`holdsFocus(region)` is exported from the same file: whether focus is on or
inside the region, false for none. The shared failed state, the household
page, the insights tab and the transactions page call it, and so do Reports
and Budgets, which each asked the same of their tab group when a `?tab=`
link changes the tab.

### The second reset hears the keys that scroll

The header listens for `keydown` beside `wheel` and `touchmove` between a
navigation's two resets. A key counts when it is an arrow up or down, Page
Up, Page Down, Home, End or Space, with neither Ctrl nor Alt held, and
pressed outside an `input`, a `textarea`, a `select` and editable content,
where the same keys move a caret or a choice, and outside a `button` and
anything with the role of a combobox, a listbox, a menu or one of its
items, or a tab, where Space presses and the arrows, Home and End move a
choice the widget keeps. Page Up and Page Down are heard on a `button` and
on a tab all the same: neither takes them, and the browser scrolls the page
for them there. Enter does not count: it is the key that followed
the link, and often still down.

### Cases

`focus-when-rendered.spec.ts` holds the hold, the landing that ends it, a
landing out of view and in view, `inView` and `holdsFocus`, in a host of
its own that scrolls under a band of scroll padding. A second host draws
its *Retry* as a direct child of a page-sized container, as the dashboard
does, and holds both arms there: the spot in view, and the spot two screens
behind a reader whose page still meets the port.

`failed-reads.spec.ts` runs its shared helper on every surface. Beside what
0299 listed it now holds: focus the reader held elsewhere at the press and
then took to the heading stays; focus that left the heading and came back
stays; a second failure leaves that reader; and the heading, focused as the
hold focuses it, matches `:focus-visible` and draws a solid 2px outline 2px
off in the primary colour that no ancestor clips. For the dashboard's
period, Reports' period and the comparison it stages the landing out of
view and reads that it took focus with `preventScroll` and the page did not
move. Four cases stage a period change over a retried read on Reports. The
comparison's landing on its table is read again at a width the app gives:
the table's 500px minimum kept, in a container the column alone takes it
past, Verdana pinned.

`household.component.spec.ts` holds the notice as a landing, the view that
follows it, the reader who came back to the heading, a press made with
focus elsewhere, a switch that ends on the notice, and a first load that
fails with focus on the page's heading, which moves nothing.

`transactions.component.spec.ts` changes the width during a totals sweep
that then fails, for both asks and both placements, and finds focus on the
other placement's *Retry*. `transaction-window.service.spec.ts` reads on
the real service that `retry()` clears the error and marks the edge as
loading within the press, and that a retried first page counts its reset
only once it has landed, which is what the list's follow rests on.

`header.component.spec.ts` holds each scrolling key, the keys that are no
scroll, and the same keys pressed in a field, in editable content, on a
button and on each widget role, with a heading and a link as the places
where the key is still heard, and Page Up and Page Down heard on a button
and on a tab.

`failed-reads.smoke.spec.ts` reads two landings over the emulators: a
reader who leaves the budgets page's heading and comes back is still on it
once the read answers, and Reports' *Show as table*, below the shell's
scroll container, takes focus there with the page not taken down to it.

## What was rejected

- **Moving the three far landings nearer the press.** The targets are
  0294's, 0297's and 0299's, chosen for what a reader does next, and the
  defect was the scroll, not the place.
- **`preventScroll` on every landing.** A reader who has scrolled away from
  the press while the read was out sees neither the press nor the landing,
  and focus placed off screen with no scroll leaves a keyboard with nothing
  to see. The browser's scroll is kept for them.
- **A flag on the heading**, a data attribute saying the hold put focus
  there. It would outlive the focus it described unless something watched
  for the focus leaving, which is the watch the hold already is.
- **Making the not-loaded notice a landing of every swap.** A switch keeps
  focus on the switcher (0299), and the notice announces itself.
- **A heading in the notice as the target.** The empty state draws its
  title in an element whose level the page does not choose; the block
  takes focus and is named by that title instead.
- **Hearing every `keydown` as a scroll.** The Enter that followed the link
  repeats into the new page, and would skip the reset the record made.
- **Reading `scroll` events instead of keys.** The reset itself, and the
  arrival's focus, scroll the page; neither is the reader.

## Departures

- **Focus can stand out of view.** A landing focused where it stands is not
  on screen until the reader scrolls or presses Tab, which scrolls to the
  next control. Accepted for a reader who is looking at what the read drew.
- **The not-loaded notice is a region.** A page that draws it has one more
  landmark, named *Not loaded on this device* in the catalog's words, while it
  shows.
- **The category manager's header is no longer let go by code of its own.**
  It behaves as before for a reader who tabs away and back; the difference
  is that one who held focus elsewhere at the press and then goes to the
  header is now left there too.
- **A press with Shift held counts.** Shift and Space scrolls a page up.

## Known gaps

- **Forecast and the dashboard owe no landing.** A horizon change on
  Forecast, and a period change on the dashboard, that replace a retried
  read leave focus on the heading, as 0299 listed. Only Reports keeps one.
  *Closed by
  [0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md):
  each keeps the landing for the read that answers in the retried one's place,
  or fails there.*
- **A screen reader's cursor on the heading cannot be seen.** A reader who
  takes a screen reader's own cursor to the heading the hold focused moves
  no focus and presses no pointer, so nothing tells the hold they chose it,
  and the landing moves them on as it moves the hold's own focus.
- **Layout between the press's render and the landing counts as scroll.**
  The spot a *Retry* stood on is moved by scroll alone. Content that grows
  or shrinks above it without a scroll is not followed, and a scroll the
  browser makes itself to keep its anchor is read as the reader's.
- **The place of the press is the control that held focus.** A *Retry*
  pressed by a pointer that focused nothing is placed on the host, which is
  in view whenever any of the surface is.
- **The arm that scrolls is held by the helper's spec alone.** No page's
  case scrolls away from the press and reads the browser take the page to
  the landing.
- **The far landing is staged, not met.** The page's cases make their own
  scroll port 120px tall; the emulator case scrolls the shell's container
  and reads Reports' period alone. Neither the dashboard's nor the
  comparison's was read in a page at a phone's height.
- **An arrow on a plain button is not heard.** A browser scrolls the page
  for an arrow, Home or End pressed with focus on a button that keeps no
  such key. Page Up and Page Down are heard there, and on a tab. Every button is left out, since nothing on a button says whether
  a widget around it takes the key, so that scroll, in the one render after
  a navigation, is undone.
- **Keys that scroll are a list.** A key remapped by the reader's software,
  and a scroll made by a screen reader's own gesture, are not heard. Keys in
  a field and keys with Ctrl or Alt held are never a scroll here, so Ctrl
  and End in the one render after a navigation is undone.
- **The transaction list keeps two guards of its own**, on the edge row's
  *Retry* and on what stands in its place. Each asks about one element by a
  selector, and neither was moved to `holdsFocus`. The camera dialog and
  the upload area keep theirs too.
- **The indicator is read as computed.** The cases read the rule that
  applies and what clips it, not pixels.
- **The comparison's width case is skipped** where the runner's face lays
  the table, with its column, under the 500px floor, which would then take
  the column up.
- **No screen reader was run and no device was used.** How a landing
  focused out of view is read out, and whether a screen reader's cursor
  follows it, was not heard.
