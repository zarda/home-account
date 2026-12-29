# 258. View reaches its row through the filters, in one history entry and one form

**Status:** Accepted, implemented · **Date:** 2026-12-19 · **Issues:** #657, #658

Reference documentation lives in [../routes.md](../routes.md),
[../accessibility.md](../accessibility.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

*View* on a saved transaction's notice, pressed on `/transactions` while
the list's filters hid that transaction, opened its form over a list that
did not hold its row. Now the page clears the filters when they are what
hides the row, says *Filters cleared to show …*, and lands on the row. On
that page *View* also added a history entry, and could open a second form
over one already open. Now it replaces the entry, and an open transaction
form is left alone. The findings are rows of tracker #622.

Amends
[0222](0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md),
whose landing for a `?tx=` that arrives while the page is up opened the
form where the page stood. It keeps 0222's notice in an Undo's place and
the rule of
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)
that makes the delete final when that happens, by raising no notice of its
own over a waiting Undo.

## Context

A `?tx=` the page is built with turns `showAll` on before the list is
read, so an arrival from another page shows its row. A `?tx=` that arrives
while the page is up went straight to `openLinkedTransaction`, which
jumped the window to the transaction's date, asked for a scroll to its row
and opened its form, with the filters as they were. Under a category
filter, a search or the panel's opening *this month*, the row was not in
the list: nothing was scrolled to, and once the form closed nothing showed
where the transaction had gone. A row just saved was not in the window
either until its refresh landed.

`saySaved` in `transaction-form.component.ts` navigated to
`/transactions?tx=<id>` with no `replaceUrl`. The page strips `tx` with
`replaceUrl: true`, which replaces the entry the navigation has just
pushed, so two entries for `/transactions` stood where one did and Back
needed a second press. And `openLinkedTransaction` called `openEditDialog`
without asking whether a form was already open. The transaction form does
not close on Escape, so each of two stacked forms had to be closed by its
own button.

All three were found in the review of PR #653 and none was reproduced in a
browser.

## Decision

### The landing looks for the row before it opens it

`openLinkedTransaction` reads the transaction, then:

1. jumps the window to its date when the window does not hold that date;
   when it does and the row is not listed, refreshes the window, since a
   row just saved is not in it yet;
2. if the row is still not listed, a filter is set, and the refresh or
   jump did not fail, asks whether the filters are what hide the row;
3. if they are, clears them through the filters panel
   (`applyExternalFilters({})`), raises one info notice, and stops. The
   landing runs again after the reset the panel's own emission causes;
4. if they are not, the row is missing for another reason, such as a day
   with more rows than the window holds: its date is jumped to, and
   nothing is cleared or said;
5. asks for the scroll to the row and opens its form.

A row already listed changes no filter and says nothing. With no filter
set nothing is cleared. The arrival's own `?tx=` is unchanged: it is shown
under all dates, with nothing cleared and nothing said.

### Whether the filters hide it is read from the row

`filtersHide` decides from the row itself with the window's own helpers,
not from the list's being short. A row that fails the query's clauses
(`matchesTransactionWhere`) is hidden by them. A row the window holds and
does not list is hidden by the client's filters whatever it would answer
alone, since the search's typo pass is read over the whole window.
Otherwise the row is put alone through `applyClientTransactionFilters`,
with the category names the list shows.

The panel opens on *this month*, a pair of dates like any other, so it
counts as a filter: a row dated outside the month clears it, and a row
dated inside it that the window lacks leaves it alone.

### It says what it cleared, once

| | en | ja | tc |
|---|---|---|---|
| `transactions.filtersClearedToShow` | *Filters cleared to show {{description}}* | *{{description}}を表示するため、フィルターをクリアしました。* | *已清除篩選條件，以顯示{{description}}。* |

The description goes through `quotedTransactionName`, as the saved notice's
does, so an untitled row is named by the catalog's words for one.

*Amended by
[0271](0271-view-says-the-dates-were-widened-when-only-dates-were-set.md):
when dates are all that is set, the opening month among them, the notice
says `transactions.datesWidenedToShow`, that all dates are shown, and not
that filters were cleared. The clear itself is as it was.*

The landing that cleared parks its id for the reset, marked as having
cleared, and:

- **lands only on the cleared set.** `onFiltersChanged` opens a parked id
  only on an emission with no filter in it. Any other set that reaches the
  page first, a search committed meanwhile, an insight chip, filters
  handed over from another page, means the reader has changed the filters
  since: the id is let go, and no form opens later under filters the
  reader chose. *Amended by
  [0310](0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md):
  a set the panel sends before it has taken the cleared one, a search or
  an amount its own timer commits, leaves the landing parked for the
  cleared set. A parked id lands on no set that holds a filter, and the
  pass the cleared set starts opens no form if a filter is set when its
  reads are over, a search the reader committed meanwhile.*;
- **never clears twice.** The second pass is told the filters were
  cleared. A row still not listed is scrolled to and opened with no second
  clear and no second notice;
- **yields to a newer View.** A second *View* before the cleared set takes
  the place of the first, and only its row is opened.

### No notice over a waiting Undo

A notice that takes an Undo notice's place makes that delete final (0203),
and the reads above leave time to delete a row after *View* was pressed.
So while a delete this page confirmed has yet to end, neither
`transactions.filtersClearedToShow` nor `import.linkedTransactionGone` is
raised. The filters are still cleared and the row still opened, which the
reader sees.

### One history entry

*View* reads the router's path when it is pressed, not when the save was
said. On `/transactions` it navigates with `replaceUrl: true` and
`queryParamsHandling: 'merge'`, so the entry keeps its `showAll` and
`date`, and the page's own strip of `tx` leaves the one entry there was.
From any other page it adds one entry, as before, and Back returns to that
page.

### One form

`openLinkedTransaction` opens no form while a transaction form is open and
staying: it scrolls to the row, highlights it and stops. The transaction
form has no check for unsaved typing, so closing it for the reader could
lose what they typed. A form that is closing, or a dialog of another kind,
does not stand in the way; a transaction form open behind another dialog
does. The rule is in the landing, so it holds for *View* pressed on the
page and for one that arrives from another page with a form still open,
since a navigation closes no dialog.

### Where it is held

- **The reach.** `transactions.component.spec.ts`, *a tx whose row the
  filters hide*: the filters cleared, one notice with the name, and the
  landing after the reset; an untitled row's name; no change for a row
  already shown; nothing cleared with no filter set; the refresh before
  the row is looked for; the jump, and the clear when the filters' dates
  leave the row out; a row the filters let through and the window lacks
  jumped to with nothing cleared; nothing cleared when the refresh or the
  jump fails; a row the window holds and its search leaves out; a search
  read against the category name the row shows; one clear only; the
  landing let go when another set arrives before the cleared one; a second
  *View* taking the first's place; the arrival's own `tx` as it was; and
  the notice's words in en, ja and tc. Under it, *while a delete's Undo
  waits*: the filters cleared and the row landed on with no notice, the
  notice said once the delete has been undone or carried out, and nothing
  opened or said for a transaction that is gone.
- **The panel.** The same file, *a View whose row a filter hides*, with
  the real filters panel: the panel's filters emptied and its own emission
  resetting the window before the row is opened; the opening month cleared
  for a row dated outside it and left alone for one inside it; and the
  cleared panel shown, the search box empty and no quick filter pressed.
- **One form.** The same file, under *the tx query param*, *with a dialog
  already open*: a `tx` that arrives in place, and an arrival from another
  page, each ask for the scroll and open no second form; a closing form
  and another kind of dialog do not stand in the way; a form behind
  another dialog still counts.
- **One entry.** `transaction-form.component.spec.ts`, *saying what was
  saved*: *View* pressed on `/transactions`, with and without a query or a
  fragment, replaces the entry and keeps its query; from another page it
  adds an entry and merges nothing; and where the router stands is read
  when *View* is pressed.
- **The catalogs.** `npm run i18n:check` resolves the key in en, ja and tc.
- **On the emulators.**
  `src/app/features/transactions/transaction-overflow.smoke.spec.ts`: a
  routed `?tx=` with a filter hiding the row ends with the row in the list
  and the filters empty, and one `Location.back()` leaves `/transactions`
  for the page before it. The smoke's location is a mock, so
  `history.length` itself is read in a browser.
- **In a browser.** Journey 190 in [../e2e.md](../e2e.md).

## What was rejected

- **Saying only that the filters hide the row.** #657 allowed it. The
  reader would then clear the filters by hand to see what they had just
  saved.
- **Turning on `showAll` alone, as the arrival does.** It widens the dates
  and leaves a category, a tag or a search hiding the row.
- **Clearing whenever a filter is set and the row is not listed.** The
  first cut did. A row past the window's edge under filters that let it
  through lost the reader's filters for nothing.
- **Landing on whatever set the panel sends next.** A search committed
  between the clear and its emission would have its form opened under
  filters the reader had just chosen.
- **Closing the open form first.** It has no unsaved-change check.
- **`replaceUrl` on every *View*.** From another page the entry is the way
  back to that page.
- **Raising the cleared notice over an Undo.** The delete the reader could
  still take back would become final without a word about it.

## Consequences

- *View* pressed on `/transactions` ends with the row in the list, and the
  list says why it changed.
- A reader's filters are cleared by a *View* on a row they hide. The
  notice is the only record of what they were.
- Back after *View* on `/transactions` leaves the page in one press.
- *View* pressed with a transaction form open shows the row behind the
  form and opens nothing.
- With an Undo waiting, the filters can be cleared with no notice.

## Departures from the issue and the plan

- **The filters are cleared only when they are what hides the row.** The
  plan cleared whenever a filter was set and the row was not in the
  visible window. Read against a row the window lacked for another
  reason, that cleared filters that hid nothing; `filtersHide` came in a
  later fix commit.
- **A parked landing waits for the cleared set.** The plan landed after
  the reset. A filter change that reached the page first would have been
  taken for it.
- **No notice over a waiting Undo.** Neither the issue nor the plan named
  it. 0222 decided that a save's notice takes an Undo's place; a notice
  the page raises by itself was not given that cost.
- **`history.length` is not read in the specs.** #658 asked that it stay
  as it was. The spec reads the navigation's options, the smoke reads one
  `Location.back()`, and the number itself is left to the browser run.

## What the browser runs found

Journey 190 of [e2e.md](../e2e.md), run on 2026-12-19 against the emulators. *View*
from the dashboard opened one form on `/transactions` and added one
history entry; pressed on `/transactions` it added none. With a type
filter hiding the row, *View* left the filters empty, said *Filters
cleared to show Journey lunch*, and showed the row with one form open.
With another transaction's form open it opened no second one. Not read:
Back after each, which the smoke holds over the router, and a row hidden
by a search or a date range.

## Known gaps

- **With an Undo waiting, a *View* on a transaction that is gone says
  nothing.** `import.linkedTransactionGone` is withheld with the other
  notice, and nothing opens.
  *Closed by
  [0284](0284-five-small-holds.md):
  the sentence, and the other notice's, is announced and not shown, and the
  Undo stands.*
- **A row past the window's edge on a tied day, with no filter set, is
  still not jumped to.** The second jump stands inside the branch a set
  filter opens.
  *Closed by
  [0310](0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md):
  the jump is made with a filter set or with none.*
- **A typo-only search match on a row the window lacks takes the jump
  path.** Alone, the row answers the search; the typo pass is read over
  the whole window, so after the jump the row can be unlisted with nothing
  cleared.
  *Closed by
  [0310](0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md):
  the landing looks again after its jump, and clears then.*
- **A *View* pressed inside the save's own refresh can decide on a stale
  window.** The landing's refresh and the save's can cross.
  *Closed by
  [0310](0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md):
  the landing waits for the window to settle before it looks, and after
  each read of its own.*
- **The transaction form still has no unsaved-change check and does not
  close on Escape.** That is why an open one is left alone and not closed.
- **`jumpTo` and `refresh` never lower `isInitialLoading`.** Only the
  window's `reset` does, and only for the newest read, so a jump or a
  refresh that overtakes the first read can leave the first-load state
  up. Older than this work, and met while reading the landing.
  *Closed by
  [0310](0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md):
  the newest of the three reads lowers it.*
- **The notice said *Filters cleared…* for the month the panel opens
  on**, which no reader set. Not listed when this record was written;
  #678 lists it.
  *Closed by
  [0271](0271-view-says-the-dates-were-widened-when-only-dates-were-set.md):
  with dates alone set the notice says all dates are shown.*
- **Not heard on a screen reader.**
