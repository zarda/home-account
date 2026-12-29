# 271. View says the dates were widened when only dates were set

**Status:** Accepted, implemented · **Date:** 2026-12-22 · **Issues:** #678

Reference documentation lives in [../routes.md](../routes.md),
[../accessibility.md](../accessibility.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

*View* on a saved transaction's notice, pressed on `/transactions` for a
row dated outside the month the filters panel opens on, said *Filters
cleared to show …* to a reader who had set no filter. Now, when dates are
all that is set, the page says *Showing all dates to show …*; with any
other filter set it says *Filters cleared to show …*, as before. What the
page does is unchanged. The finding is a row of tracker #622, from its
follow-up bundle #678.

Amends
[0258](0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md)
on what the landing says when it clears: one sentence became two. It
closes a gap of 0258 that #678 lists and that record's own list did not
carry: the words naming a filter the reader never set.

Keeps 0258's clear, its decision that the opening *this month* counts as
a filter and is dropped to reach the row, its one notice, and its silence
over a waiting Undo.

## Context

The filters panel writes this month's window into its dates as it is
built, and the page's first set of filters carries it. 0258 decided that
pair of dates counts as a filter like any other: a *View* on a row dated
outside it clears the filters, and the page says so with
`transactions.filtersClearedToShow`.

To the reader who had only opened the page, that sentence named something
they had not done. They chose no filter; the page chose a window. The
clear is right, since the row cannot be listed under that window, and the
words were wrong.

## Decision

### The landing reads what was set before it clears

`openLinkedTransaction` in `transactions.component.ts` reads
`onlyDatesSet(this.currentFilters())` before it calls
`applyExternalFilters({})`, and says:

| What was set | Says |
|---|---|
| a start date, an end date or both, and nothing else | `transactions.datesWidenedToShow` |
| anything else: a type, a category, a search, a tag, an amount, a currency, a goal, a country, with or without dates | `transactions.filtersClearedToShow`, as before |

The description goes through `quotedTransactionName` in both.

`onlyDatesSet` is a pure function in
`core/utils/transaction-query.utils.ts`. Its notion of *set* is the
page's own, `hasFilterSet`'s: a key holding null, an empty search or an
empty tag list is not set, and a zero amount is.

### Dates only, not *equal to this month*

Two things rule out a comparison with the month the panel opens on.

- **The panel writes `monthWindow(new Date())` once, as it is built.** A
  page left open over the 1st still holds last month's window, and a
  comparison with today's month would bring *Filters cleared…* back for a
  reader who still set nothing.
- **Nothing says who set a date.** `emitFilters` writes only the keys
  that hold something, with no word of where each came from, so the page
  cannot tell the panel's window from one the reader picked.

So a range the reader chose themselves, with nothing else set, gets the
new words too. They are true for it: the dates were what stood between
the reader and the row, and all dates are now shown.

### The words

| Key | en | ja | tc |
|---|---|---|---|
| `transactions.datesWidenedToShow` | *Showing all dates to show {{description}}* | *{{description}}を表示するため、日付の絞り込みを解除しました。* | *已取消日期範圍，以顯示{{description}}。* |

The Japanese and Traditional Chinese sentences were reworded after the
fix (`cfdf36ed`): the first Japanese wording repeated its verb, and the
first Chinese one read as a change of setting.

### Nothing else moves

The clear, the parked landing that waits for the cleared set, the one
notice, and the form that opens are 0258's. With a delete waiting on its
Undo neither sentence is said, as before: the dates are still widened and
the row still opened.

### Where it is held

- **The pure test.** `transaction-query.utils.spec.ts`, *onlyDatesSet*,
  seventeen table cases, *is true for a start and an end*, *is false for
  dates and a type* and their like: a start alone and an end alone true;
  nothing false; each other key beside dates false, a zero amount floor
  among them; dates beside an empty search, an empty tag list or amount
  boxes emptied to null true; dates that are null and nothing else false.
- **The landing.** `transactions.component.spec.ts`, under *a tx whose
  row the filters hide*, *says which it was, the dates widened or the
  filters cleared*: seven table cases, *clears the filters and says "…"
  with only a month set, the row dated outside it*, with a start date
  alone, an end date alone, *last month's window alone, the page left
  open over the 1st*, and a month with emptied boxes beside it, each
  saying the dates were widened; with a month and a type, and a month and
  a search, each saying the filters were cleared; and *names an untitled
  row by the words for one when the dates were widened*.
- **The Undo.** The same file, *while a delete's Undo waits*: *widens the
  dates and raises neither notice in the place of the Undo*.
- **The catalogs.** The same file, *reads "…" in en when only the dates
  were set*, and in ja and tc, against the catalogs' own words.
  `npm run i18n:check` resolves the key in all three.
- **The panel.** The same file, *a View whose row a filter hides*, with
  the real filters panel: *clears the month the panel opens on when the
  row is dated outside it, and says the dates were widened*, which was
  *clears the month the panel opens on when the row is dated outside it*;
  and *says the filters were cleared when the reader set a type beside
  the opening month*.
- **On the emulators.** `transaction-overflow.smoke.spec.ts`: *shows a
  row dated two months back when View moves to it under the month the
  page opens on: the row listed, one notice that says all dates are
  shown, not that filters were cleared, and one edit form*. The notice is
  read by its catalog key, no catalog being served.

## What was rejected

- **Leaving the opening month in place.** The row is dated outside it,
  and 0258 decided the month is dropped to reach the row.
- **Comparing the dates with this month.** A page left open over the 1st
  holds last month's, as above.
- **Carrying who set each date through the panel's emission.** A second
  channel beside `filtersChanged`, for one sentence.
- **One sentence for both**, such as *Showing …*. A reader who had set a
  type and a search would not be told they were dropped.

## Consequences

- A reader who set no filter is told the dates were widened, not that
  filters they never chose were cleared.
- A reader who set a date range and nothing else reads the same sentence.
- A reader who set any other filter reads *Filters cleared to show …*,
  dates or no dates.
- The catalogs carry one more key in each language.

## Departures from the issue and the plan

- **The title's condition is *only dates*, not *the opening month*.** The
  plan's task named the opening month and its decision named dates only;
  the code follows the decision, for the two reasons above.
- **An end date alone counts.** The plan's pure test named a start alone.
- **The ja and tc sentences are not the first ones written.** A later
  commit reworded both.

## What the browser runs found

Journey 205 of [e2e.md](../e2e.md), read on 2026-12-22 at 1024 by 768
on the tree at `5c16c018`, with the browser pane out of view; the
notices were read from the calls that raised them.

On `/transactions` opened from the dashboard, the panel on *This month*
and nothing else set, a row added through the real form and dated two
months back, *Journey old lunch*, was saved by a real Enter and *View*
pressed by a real Enter: the page said *Showing all dates to show
Journey old lunch*, the filters were empty, the panel showed no date
range, the row was listed and in view and *Edit Transaction* was open on
it once. With *Income* chosen in *Type* beside the month, the same door
for *Journey old dinner* said *Filters cleared to show Journey old
dinner*, and *Type* read *All* after.

In Japanese and Traditional Chinese, the row opened by the page's own
`openEditDialog`, diagnostic-grade, since the month hides it:
「Journey old lunchを表示するため、日付の絞り込みを解除しました。」
and
「已取消日期範圍，以顯示「Journey old lunch」。」
each the catalog's own sentence.

`history.length` did not move across either *View*, and one Back after
each landed on `/dashboard` with no document load, the reading
[0258](0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md)'s
journey 190 left unread.

Not read: a start or an end date alone, a page left open over the 1st,
a waiting Undo, and a screen reader.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms at 1024 by 768, the notices read on the screen and
each *View* pressed by a real click: *Showing all dates to show Journey
old lunch* stood 63ms after the press, the list went from 21 rows to 50
and the form opened on the row at 286ms, the filters empty and the panel
with no date range; with *Income* chosen beside the month, *Filters
cleared to show Journey old dinner* and *Type* reading *All*. The Japanese
and Traditional Chinese sentences read as above, the language set through
the account's preference. Each *View* stayed in its history entry, read by
the entry's key since `history.length` stood at the browser's cap of 50,
and one Back after each landed on `/dashboard` with no document load. Not
read: what the paragraph above lists.

## Known gaps

- **The other edges of *View* that 0258 lists stand**: a transaction gone
  while an Undo waits, a row past the window's edge on a tied day, a
  typo-only search match, a *View* inside the save's own refresh. *The first
  is closed by [0284](0284-five-small-holds.md). The other three are
  closed by
  [0310](0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md).*
- **A date range the reader chose is cleared with the same words as the
  page's own window.** Nothing tells the two apart, by decision.
- **With an Undo waiting, the dates are widened with no notice**, as the
  filters are cleared with none in 0258.
  *Closed by
  [0284](0284-five-small-holds.md):
  there is still no notice, and the live region says it.*
- **Not heard on a screen reader.**
