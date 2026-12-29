# 310. View waits for the window, jumps with no filter, looks again after its jump, and a parked landing outlives the panel's timers

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #678

Reference documentation lives in [../routes.md](../routes.md),
[../accessibility.md](../accessibility.md),
[../smart-search.md](../smart-search.md),
[../page-states.md](../page-states.md),
[../ui-overflow.md](../ui-overflow.md) and [../testing.md](../testing.md).

Six things about *View*, the action on a saved transaction's notice, and
the window of rows it lands in. Pressed inside the save's own refresh it
decided on the rows from before the save; it now waits for the window to
settle. A row past the window's edge on a day the window holds part of was
jumped to only with a filter set; it is jumped to with none. A row that
answered the search by its typo pass alone could end unlisted with nothing
cleared; the landing looks again after its jump. A landing parked for the
cleared filters was let go when the panel's own timer sent the old filters
first; it stays parked for the cleared set. A jump or a refresh that
overtook the first read left the first-load state up; the newest read
lowers it. And the emulator case that went Back made *View*'s move itself;
it presses the form's own *View*, and the cases read where the list
scrolled to. Reading that scroll found a seventh: a page fetched while the
list scrolled took the scroll back. These are lines of #678, which stays
open for the rest of what it lists, and rows of tracker #622.

Closes four gaps of
[0258](0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md):
a row past the window's edge on a tied day with no filter set was not
jumped to, a typo-only search match could end unlisted with nothing
cleared, a *View* inside the save's own refresh could decide on a stale
window, and `jumpTo` and `refresh` never lowered `isInitialLoading`.

Closes a gap of
[0271](0271-view-says-the-dates-were-widened-when-only-dates-were-set.md),
which listed the first three of those as standing.

Amends 0258 in one rule. That record's parked landing was let go by *any
other set that reaches the page first*. It is now let go only when another
set was handed to the panel in the cleared one's place. Keeps 0258's
rejection of *landing on whatever set the panel sends next*: a parked id
still lands only on a set with no filter in it, and the pass that set
starts opens nothing if a filter is set when its reads are over. Keeps
0258's one clear,
its one notice, its yield to a newer *View* and its open form left alone;
keeps 0271's two sentences and
[0284](0284-five-small-holds.md)'s announcement beside a waiting *Undo*;
keeps the failed *View*'s notice of
[0298](0298-three-small-holds.md).

## Context

**A window from before the save.** A save refreshes the window as it
lands, and its notice, with *View* on it, is raised in the same turn. The
landing read the window at once: `isInLoadedRange`, then whether the row
was listed. Inside the save's refresh both answered for the rows from
before the save. A row renamed out of the search in force was still
listed, so nothing was cleared, and the refresh then took it out from
under its own form. The landing's refresh could also be replaced,
unanswered, by a newer read, and it decided on whatever stood then.

**A tied day with no filter.** The window pages by date, and its edge can
fall inside a day with more rows than a page holds. `isInLoadedRange` says
the date is held; the row is not. 0258's second jump, to the row's own
date, stood inside the branch a set filter opens, so with no filter the
form opened over a list that did not hold the row.

**A typo-only match.** The search hides rows on the device, with a typo
pass that runs only when no row answers exactly, read over the whole
window. Asked of the row alone, `filtersHide` said the search let it
through, so the landing jumped. The jump brought the row in beside rows
that answer exactly, the typo pass no longer ran, and the row was left out
with nothing cleared.

**The panel's timers.** The landing clears through the panel
(`applyExternalFilters({})`), and the panel sends the empty set at the
next render. The search box and the amount boxes commit 250 ms after the
last key, on timers of the panel's own. One that fired between the clear
and the render sent the old filters with the typed value, the page read
that as a change the reader had made since, and let the id go: filters
cleared, the notice raised, no form.

**The first-load state.** Only `reset` lowered `isInitialLoading`, and
only for the newest read. A `?tx=` followed on arrival jumps while the
first reset is out; the jump replaced it, and the spinner stood over the
rows the jump drew, or over its error.

**What the smoke held.** The Back case navigated with the options it
believed the form passes, so it held the router and the page's strip and
not the form. No case read where the list had scrolled.

## Decision

### The window says when it has settled

`TransactionWindowService` tracks the newest of its three whole-window
reads, `reset`, `refresh` and `jumpTo`, and `settled()` answers once none
is out, waiting on for a read that replaced the one it began on and
passing over a failure. Page fetches at the edges are not waited for: they
add rows and replace none.

`openLinkedTransaction` waits on it before its first look at the window,
and after each read of its own (`landed`). A transaction that is gone is
still said at once, before any wait. A page left while it waited ends the
landing with nothing said and nothing opened.

### The row is jumped to with a filter set or with none

After the first jump or refresh the landing asks one question,
`stillToFind`: the row is not listed, is not being deleted, and the
window's read has not failed. If so, and the filters are what hide it,
they are cleared as before. Otherwise, when the first step was a refresh,
the row's date is jumped to, whether a filter is set or not and on the
pass after a clear too. A date the first step already jumped to is not
jumped to again while the window that settled holds it, and nothing
follows a read that failed, which would take the list's error down.

A jump of the landing's own can be replaced before it lands: the reader
flips the date sort, the window is reset under the new order, and the
jump ends unanswered. The row is then still to find and the settled
window does not hold its date. The landing asks `isInLoadedRange` again
there and jumps once more; it used to open the form over a window that
never went to the row.

### It looks again after that jump

After the jump `stillToFind` is asked once more, and `clearedFiltersFor`
with it: with the row now in the window, `filtersHide` reads the typo pass
as the list does, and a search that leaves the row out is cleared, with
its notice, the landing parked as for any clear. On the pass after a clear
nothing is cleared a second time.

### A parked landing waits through the panel's own timers

`clearedFiltersFor` keeps the cleared set it handed the panel
(`pendingOpenClear`, the object `externalFilters` holds). A set with a
filter in it that reaches `onFiltersChanged` while the page still holds
that object came from the panel before it took the clear: the landing
stays parked, and the empty set the panel sends next opens the row. When
the page no longer holds it, an insight chip or another page's filters
having been handed over in its place, no empty set follows, and the id is
let go as 0258 decided. In neither case does a parked id land on a set
that holds a filter.

### The pass after a clear opens nothing under a filter

The cleared set lets the parked id go as the second pass begins, and that
pass still has the transaction and the window to read. A search the
reader commits meanwhile reaches `onFiltersChanged` with nothing parked,
so nothing there stops the pass, and it used to open the form over a
list the reader had just filtered, the row not in it. The pass now looks
once its last wait is over: told the filters were cleared, and with
`hasFilterSet()` true, it scrolls to nothing and opens nothing. Nothing
more is said; the clear already was. So no form is opened by a landing
that cleared the filters while a filter is set. A form already open when
a filter is set afterwards stays open, and an arrival's first landing
opens under whatever set it arrived on, as before.

### The newest whole-window read lowers the first-load state

`refresh` and `jumpTo` lower `isInitialLoading` as they end, landed or
failed, when they are still the newest read, as `reset` does.

### A page fetch measures its anchor in the list's content

`runAnchored` keeps the rows on screen in place across an edge fetch by
measuring the first row in view before and after. It measured on screen,
so a scroll made while the page was out was read as drift and undone.
*View*'s smooth scroll to a row near the window's edge crossed the fetch
that scroll itself set off, and the list was pulled back short of the row.
Both measurements now add the paging root's `scrollTop`, so only what a
page pushed the rows by is made up for, and an appended page that trims
nothing writes no scroll position.

An appended page that trims the head of the window does move the rows, and
when it takes more above the anchor than it adds the content gets shorter.
Near the bottom the browser then pulls the root up at layout to fit. Read
after the render, that pull was taken for the reader's own scroll and the
trim was made up for twice: the list jumped up. Where the root stood is
read once the page is in and before it renders, and the drift is added to
that; a drift under one pixel writes nothing.

A write of the scroll position also ends a smooth scroll that is under
way, so a prepended page, or an appended one that trims the head of the
window, still left the list short of the row: on a full load of
`/transactions?tx=` at 1440 by 900, journey 248 of [../e2e.md](../e2e.md)
read the row 743px below the window's foot. Since 2026-12-29 the list holds
the row it is scrolling to (`holdLanding` in
`transaction-list.component.ts`) from the scroll's start until the reader
moves the paging root themselves, by a wheel, a touch, a press or a key
there, until another row is named, or until ten seconds have passed. An
anchor's write inside that hold asks for the same scroll again
(`resumeLanding`). The anchor is not turned off and the glide's end is not
asked for: a scroll asked for again to a row already in the middle moves
nothing.

### Where it is held

- **The window.** `transaction-window.service.spec.ts`: *the first-load
  state under a read that overtakes the first reset*, lowered by a jump
  and by a refresh, landed and failed, and left up by a jump a newer reset
  replaced; and *settled, which a caller waits on before it reads the
  window*, at once with no read out, after each kind of read, through a
  read that replaced the one it began on, and after a failure.
- **The landing.** `transactions.component.spec.ts`: *with another read of
  the window out*, the wait before the first look, the wait again when a
  newer read replaced its own jump or refresh, the page left meanwhile and
  a gone transaction said without waiting; *a row on a day the window
  holds only part of, with no filter set*, the jump, no jump when the
  refresh brought the row or failed, no second jump, the jump after a
  clear, and the page left during it; *a row that answers the search by
  its typo pass alone and that the window lacks*, cleared after the jump
  when it came in unlisted, nothing cleared when it came in listed, after
  a failed jump, or a second time, the search typed again during the
  second pass's jump; *jumps again when its own jump was replaced*, the
  sort flipped before it landed; *opens no form when the reader's own
  search is committed while the pass after the clear still reads the
  window*; and, among the parked landing's cases,
  *keeps the landing when … arrives before the panel has taken the cleared
  set*, for a search, an amount and a type, *lets go of the landing when …
  is handed to the panel in the place of the cleared set*, and two over
  the real panel, a search and an amount typed just before *View* and
  committed by the panel's timer.
- **The list.** `transaction-list.component.spec.ts`, *the scroll anchor
  of a page fetch while the list scrolls under it*, in a scrolling box of
  its own: a scroll during an appended page is left alone, a prepended
  page still moves the box by what it pushed, both together add up, and
  an appended page that trims more above the anchor than it adds, the box
  near its bottom, keeps the anchor row in its place. Under it, *with a
  scroll to a row View named still out*: the row ends in the box's middle
  when a prepended page lands under the scroll, which failed with
  `the row's middle from the box's middle, px: Expected 891.5 to be less than 2.`
  before the hold, and the box stays where the anchor wrote it once the
  reader has turned the wheel.
- **On the emulators.** `transaction-overflow.smoke.spec.ts`: the type
  filter's case seeds its row a day down the list and reads that the row
  stands inside the scroller once *View* has landed; *shows a row its own
  save renamed out of the search in force when View is pressed on that
  save's notice*, the real form saved and the notice's *View* pressed
  inside the save's refresh, ending with the search box empty, the row
  listed and in view, one notice and one form; and *leaves the
  transactions page for the dashboard before it on one Back after the
  form's own View, pressed on the notice of its save, opened its one
  form*, which reads the one navigation the router was given, `tx` merged
  with `replaceUrl`.

### What the smoke does and does not show

The type filter's case failed on the list as it was, the row 891px down a
413px scroller when the scroll ended, and passes with the anchor measured
in content. The save case's row needs a category whose name does not
answer the search, since the search reads the category too; with the
seed's default name the row stayed listed after its rename and nothing was
to clear. The case does not hold the stale window by itself: on the
emulator the save's refresh can land before the press. The unit cases
stage that order. TestBed's location is a mock, so the browser's history
length is still not read.

## What was rejected

- **Landing on the panel timer's set,** or on the next set whatever it
  holds. 0258 rejected it and the reason stands: a form opened under
  filters the reader chose.
- **Cancelling the panel's timers from the page.** The page would reach
  into the panel's state, and a value typed and not yet committed would be
  lost without the box being emptied until the render.
- **Counting sets**, parking through exactly one filter-bearing set. Two
  boxes can each have a timer out.
- **Asking `filtersHide` with the typo pass switched off.** A row the
  window lacks would then read as hidden whenever the search needs the
  typo pass, and filters would be cleared that hid nothing once the row
  arrived alone.
- **A refresh in the place of `settled()`,** always reading again before
  the first look. It would replace the save's own refresh, and still
  decide on the wrong rows when a third read replaced it.
- **Lowering `isInitialLoading` in a page fetch.** A page fetch replaces
  no rows and is never the read the first-load state stands for.
- **Turning the anchor off while a scroll to a row is out.** The list
  would have to know the smooth scroll's end, which no event gives where
  motion is reduced or the scroll is cut short; the reader's own wheel
  during a fetch was undone the same way and would stay so.

## Departures

- **A seventh fix, in the list.** Neither the issue nor the plan named the
  scroll anchor. It is what the smoke's new reading of the scroll failed
  on, and the case could not be kept without it.
- **The amended rule is narrower than the issue's sentence.** #678 named
  the debounced search and the amount commit; the hold is on the page
  still holding its cleared set, so it covers any set the panel sends
  before it has taken the clear.
- **`clearedFiltersFor` can now run after a jump.** 0258's order, clear
  before the second jump, stands for a row the filters hide by
  themselves; the clear after the jump is for the typo pass alone.
- **The type filter's and the opening month's emulator cases still make
  *View*'s move themselves.** They hold the page's landing under a filter;
  the form's *View* is pressed in the two cases that save a form.

## Known gaps

- **A reader who types in the search box just after *View* still loses
  the form, or filters the list under it.** A key pressed after the clear
  is committed after the panel took the cleared set, when the id is no
  longer parked. Committed while the pass after the clear still reads the
  window, the search is applied, no form opens and nothing more is said.
  Committed after that pass ended, the form is already open and the list
  behind it is filtered, perhaps without the row.
- **The pass after a clear can still jump the window under a search
  committed during it.** Only its end looks at the filters; a jump it
  makes before that moves a list the reader has just filtered.
- **A jump replaced a second time is not made a third.** The landing then
  opens the form with nothing scrolled to.
- **A set the panel sends before it takes the clear is applied for one
  render.** The window is reset under it and then under the empty set, and
  the typed value is gone from the box, as after any clear.
- **The row can still be missing after the jump** when more rows share
  its instant than a page holds. The form then opens with nothing scrolled
  to, as 0258 left it.
- **`settled()` does not wait for a page fetch,** and a refresh that
  starts after the landing's last look is not seen.
- **The smooth scroll to a row stopped short when a prepended page landed
  under it, or an appended page that trimmed the head of the window.**
  Closed on 2026-12-29 by the held landing (*Decision*). What it leaves: a
  page that lands more than ten seconds after the scroll began, or after
  the reader has moved the list, is anchored and nothing more; a key
  pressed in the form *View* opened is not a key on the list and lets go of
  nothing; and the case reads a prepended page alone, in a box of its own,
  not the appended page that trims. *2026-12-29:* journey 248's second
  reading, on the tree with the held landing in, read its steps 6 and 5
  again at 1440 by 900 and step 6 at 375 by 812: the row ended in view
  under one form. The pane was hidden and drew no frames, so the scroll
  was read by where it stood, not seen.
- **The transaction form still has no unsaved-change check and does not
  close on Escape,** *View* stays on its notice three seconds, and a
  finger tap on it is unread, as #678 lists them.
- **Not read in a browser.** Back after each step of journey 190, a row
  hidden by a search or a date range, and the browser's history length.
- **Not heard on a screen reader.**
