# 320. The window's cap counts the rows the list shows, the Date header never reads none, and a row's maps link is a 24px target

**Status:** Accepted · **Date:** 2026-12-29

Reference documentation lives in [../smart-search.md](../smart-search.md),
[../period-totals.md](../period-totals.md),
[../accessibility.md](../accessibility.md) and [../e2e.md](../e2e.md).

Three things the browser run of 2026-12-29 met on `/transactions`
(journeys 250 and 253 in [../e2e.md](../e2e.md)), each fixed after its
reading with a spec that failed first. None came from the branch that met
them: the window's trim and the list's fetch loop are as
`ce548596` wrote them, the sort cycle is Material's default, and the link
never had a height of its own.

Restates the cap
[0061](0061-a-period-total-is-swept-exact-or-shown-absent.md)'s
*Context* describes: it is 100 rows shown, not 100 rows fetched. 0061's
decision stands, and a sum over the rows on screen is as wrong as it was.

Extends
[0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
a strip that holds a maps link holds a control too. 0273's strip that
scrolls keeps its 24px and its 3px.

Keeps
[0276](0276-a-transaction-row-is-the-pointers-target-and-p3-reads-its-button-by-the-row.md):
a tap on the link is the link's, and the row's button is as it was.

## Context

- **The window dropped rows the list still needed.**
  `TransactionWindowService` held 100 fetched rows and dropped a batch from
  the far end once a page took it to 125. A keyword search, an amount range
  and a tag filter run on the device, over the fetched rows. On an account
  of 147 rows, a search with no dates that matched six left the list
  shorter than its scroller, so both edges stood inside the list's 600px
  prefetch margin. Each page read at the bottom dropped the head; the list
  then read the head again, which dropped the tail; and the two went on
  until the list's cap of ten fetches for one trigger stopped them where
  they stood, on rows 25 to 146. The three newest matches were gone, the
  header read *(3+)*, and three rows gave nothing to scroll for the rest.
- **The Date header said none over rows in date order.** Material's sort
  cycles ascending, descending, cleared. The Date header opens at
  descending, so its first press cleared it: `aria-sort` went to `none`,
  the handler kept the rows newest first, and a second press was needed
  for ascending. A Description or Amount sort cleared by its third press
  left that column the table's active one, so no header said the rows
  were back in date order.
- **The maps link was its one line.** 18px tall in a phone's row and 20px
  in the table, under the 24px WCAG 2.5.8 asks of a target, which the
  audit's P3 probe holds.

## Decision

### The cap counts the rows the list shows

`dropPast` in `TransactionWindowService` runs the client-only filters
over the fetched rows and trims only once 125 of them are shown, back to
100, cutting beside the last shown row it keeps. Every fetched row
between two shown rows stays, so the cursors still stand on the window's
own first and last rows. A refresh from a window not at its start keeps
the same cap. With no client-only filter the two counts are one, and the
window trims as it did.

A refresh from a window not at its start asks for a batch more than the
window held. Where the rows shown stay under the cap nothing cut that
batch off again, and each refresh left the window 25 rows longer. A full
page that the cap does not cut is now cut back to the rows held before
the read, with a page owed below; a short page, the end reached, keeps
what it read, so a row added inside such a window stays. With no
client-only filter a window of 75 rows after a jump used to grow to 100
on its first refresh and now stays at 75 until the reader scrolls.

A list too short to scroll therefore drops nothing: it shows fewer than
the cap. The list's fetch loop is unchanged, bottom first, ten fetches
for one trigger, once a row is listed. A page waits for its render only
where a row is there to anchor on, and the check each page schedules
lands inside the loop then. With no row listed the tenth page's check
lands after the loop and starts it again, so a search that lists nothing
reads on to the end of the account. That is as it was before this
record, and it is what lets the empty state say a search matched
nothing: a list with no row and a page still owed shows neither a row
nor the empty state.

Held by `transaction-window.service.spec.ts` (*the cap under a
client-only filter, counted in the rows the list shows*, four cases) and
by `transaction-list.component.spec.ts` (*a search over an account longer
than the window (real window)*): the list drawn in a 600px box over the
real window and 147 rows lists all six matches, owes no page at either
edge and reads each page once, five in all. Before the change that case
read pages without end. The service's spec also holds five refreshes of
a window below its start to the length it had, and a row added inside
one that has reached the end; the list's holds, on 400 rows, that a
search listing nothing reads all sixteen pages and shows the empty
state, and that a match in the oldest rows is found.

### The Date header turns between descending and ascending

The Date header carries `disableClear`. A column whose third press clears
its sort hands the order back through the table's own sort,
`MatSort.sort` with the Date column starting at descending, which raises
the date order the page is asked for; the Date header then reads
`descending` and the cleared column `none`. Description and Amount keep
their three presses, and a key on a header does what a click does, as
before.

The table is told the sort the rows have, `[matSortActive]` and
`[matSortDirection]` bound to the list's own state: the date order the
page gives it, or the column and direction it sorts by itself. It was
told a fixed date, descending, and the table is built again whenever the
list empties, fails its first load or crosses 768px; the new one read
date descending over rows oldest first or in amount order, and its first
Date press asked for the order already shown.

Held by `transaction-list.component.spec.ts` (*what a header says of the
order the rows are in*, with two cases *after the table was taken down
and built again*).

### The maps link stands 24px, and its row no taller

`.location-link` has `min-block-size: 24px` in both stylesheets.

- **In the table** it takes back what it gained, `margin-block: min(0px,
  calc((1lh - 24px) / 2))`, so its line is no taller.
- **In a row** it sits in the category strip, which clips up and down.
  The strip grows to hold it and takes the growth back with the same
  margin, 1.5px into the 2px gap above it and 1.5px into the row's 8px
  padding below, where it has no `tabindex`. A strip that scrolls is
  0273's and keeps its height and its row's.
- **Its focus indicator in a row** is drawn inside its box,
  `outline-offset: -2px`: the strip would clip one drawn round a box as
  tall as itself. Before, by its box, the indicator's top and bottom
  lines stood 2px to 4px outside an 18px link in a 21px strip, past what
  the strip shows; that was not read in a browser.

Held by `transaction-row.component.spec.ts` (*the maps link, a control of
its own inside the strip*: 24px at 343px and 1200px and at text sizes 1
and 1.3, the row as tall and the place where it stood as on a row whose
place links nowhere) and by `transaction-list.component.spec.ts` (*the
maps link after a description, at 1440px*).

## What was rejected

- **Paying the top edge inside the fetch loop while the list is short.**
  The loop would still trim one end for the other on any account past
  the cap, and end where its ten fetches left it.
- **A flag from the list telling the window not to trim.** The window
  already knows which rows it shows; a caller that forgot the flag would
  bring the defect back.
- **`matSortDisableClear` on the whole table.** Description and Amount
  would lose the press that gives the order back to the date.
- **Re-declaring date descending when the Date header itself clears.**
  The press would still change nothing: descending to descending.
- **An `::after` on the link to carry the 24px.** P3 does not count a
  static pseudo-element as a pressable area (0273), and the strip clips
  it.
- **Letting the row grow 3px, as 0273's scrolling strip does.** A place
  with coordinates would stand its row taller than a place without.

## Departures

None from a recorded decision. 0061's *Context* calls the window's cap
100 loaded rows; under a client-only filter it now holds more than that,
which this record states.

## Consequences

- Under a keyword search, an amount range or a tag filter the window
  holds every fetched row between the first and the last row it shows,
  however many: a search that matches one row in fifty holds fifty rows
  for each row shown. A refresh re-reads that many and a batch more,
  and keeps no more than it held.
- The Date header answers its first press.
- A row with a maps link is as tall as it was.

## Known gaps

- **A search that lists a row but few still stops after ten fetches.**
  On an account whose newest 300 rows hold at least one match and fewer
  than fill the scroller, the list reads those 300 and stops with a page
  owed below, its header ending in `+`, and nothing on screen asks for
  more: older matches are reached by setting dates. The cap on fetches
  is the list's own bound on what one search may read, and is as it was.
  *Closed by
  [0330](0330-a-search-stops-after-ten-pages-and-says-how-far-it-read-reads-on-when-asked-and-holds-1050-rows-at-the-most.md):
  the line at the foot says how far the search read, and its button reads ten
  pages more.*
- **A search that lists no row is not stopped by that cap.** It reads
  every page to the end of the account, sixteen on 400 rows, and the
  same search stops at 300 rows the moment one match is listed. Holding
  the cap with nothing listed would leave a blank list, so it wants a
  line that says how far the search read and offers to read on. For a
  follow-up.
  *Closed by
  [0330](0330-a-search-stops-after-ten-pages-and-says-how-far-it-read-reads-on-when-asked-and-holds-1050-rows-at-the-most.md):
  it stops at the same ten pages, under the same line, and the empty state
  waits for a whole read.*
- **The rows held under a client-only filter have no bound of their
  own.** The window holds every fetched row between the first and the
  last it shows, and under a search that lists nothing, every row of the
  account, each page filtered again with all before it. A refresh no
  longer adds to them. A ceiling on raw rows held, with the line above
  for what lies past it, is the same follow-up.
  *Closed by
  [0330](0330-a-search-stops-after-ten-pages-and-says-how-far-it-read-reads-on-when-asked-and-holds-1050-rows-at-the-most.md):
  a search holds 1,050 rows at the most, and drops none of them.*
- **A browser without the `lh` unit or without `:has()`** drops the
  margin that takes the growth back: the link is still 24px, and its row
  3px taller in a phone's list, its line up to 4px taller in the table.
  Safari has `:has()` from 15.4 and `lh` from 16.4; the iOS app's
  deployment target is 15.0.
- **Read in a browser after the change, with no frames.** A run of 2026-12-29
  on the tree at `131095cc` read the three in a hidden pane: the search
  keeping its six matches on 147 rows, a window of 75 rows staying 75 through
  four refreshes with the list's fetch loop held, the Date header and a
  rebuilt table's headers by real keys in light and dark, and the link 24px
  high at 375 and 1440 with its row no taller (docs/e2e.md, *The runs on
  record*). P3 no longer lists the link under 24px; it lists it under the
  house's 40px floor, and at 375 its right-hand point is still under the
  strip's tag indicator, which is 0273's. Nothing was read in view, and no
  screen reader has said the headers.
  *Narrowed by
  [0331](0331-the-more-tags-chip-stands-beside-its-strip-a-search-box-is-a-24px-target-a-fitted-figure-counts-the-icon-beside-it-and-the-recurring-forms-pair-tightens-at-large-text.md):
  the tag indicator stands beside the strip and covers nothing in it.*
- **The link's inset focus indicator was not measured for contrast**
  against the row's hover fill.

*2026-12-31:* the list's fetch loop is no longer as this record left it
([0330](0330-a-search-stops-after-ten-pages-and-says-how-far-it-read-reads-on-when-asked-and-holds-1050-rows-at-the-most.md)).
A search under a client-only filter stops after ten pages past its first fifty
rows, with a row listed or with none, and says so at the list's foot with a
button that reads on. So a search that lists nothing does not read on to the
end by itself, the case over 400 rows that held that it did is replaced, and
*however many* under *Consequences* is now 1,050 at the most. The cap on rows
shown and what a refresh keeps stand.
