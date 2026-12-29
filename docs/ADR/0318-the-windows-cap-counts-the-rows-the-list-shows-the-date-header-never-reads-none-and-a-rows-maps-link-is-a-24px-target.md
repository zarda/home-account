# 318. The window's cap counts the rows the list shows, the Date header never reads none, and a row's maps link is a 24px target

**Status:** Accepted · **Date:** 2026-12-29

Reference documentation lives in [../smart-search.md](../smart-search.md),
[../period-totals.md](../period-totals.md),
[../accessibility.md](../accessibility.md) and [../e2e.md](../e2e.md).

Three things the browser run of 2026-12-29 met on `/transactions`
(journeys 247 and 250 in [../e2e.md](../e2e.md)), each fixed after its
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

A list too short to scroll therefore drops nothing: it shows fewer than
the cap. The list's fetch loop is unchanged, bottom first, ten fetches
for one trigger.

Held by `transaction-window.service.spec.ts` (*the cap under a
client-only filter, counted in the rows the list shows*, four cases) and
by `transaction-list.component.spec.ts` (*a search over an account longer
than the window (real window)*): the list drawn in a 600px box over the
real window and 147 rows lists all six matches, owes no page at either
edge and reads each page once, five in all. Before the change that case
read pages without end.

### The Date header turns between descending and ascending

The Date header carries `disableClear`. A column whose third press clears
its sort hands the order back through the table's own sort,
`MatSort.sort` with the Date column starting at descending, which raises
the date order the page is asked for; the Date header then reads
`descending` and the cleared column `none`. Description and Amount keep
their three presses, and a key on a header does what a click does, as
before.

Held by `transaction-list.component.spec.ts` (*what a header says of the
order the rows are in*).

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
  for each row shown. A refresh re-reads that many.
- The Date header answers its first press.
- A row with a maps link is as tall as it was.

## Known gaps

- **A search that matches little still stops after ten fetches.** On an
  account whose newest 300 rows hold fewer matches than fill the
  scroller, the list reads those 300 and stops with a page owed below,
  its header ending in `+`, and nothing on screen asks for more: older
  matches are reached by setting dates. The cap on fetches is the list's
  own bound on what one search may read, and is as it was.
- **The rows held under a client-only filter have no bound of their
  own** but the pages the reader scrolls for.
- **A browser without the `lh` unit or without `:has()`** drops the
  margin that takes the growth back: the link is still 24px, and its row
  3px taller in a phone's list, its line up to 4px taller in the table.
  Safari has `:has()` from 15.4 and `lh` from 16.4; the iOS app's
  deployment target is 15.0.
- **Not read in a browser since the change.** Journeys 247 and 250 read
  the three before it; none has been driven after. P3 has not read the
  link again, and no screen reader has said the headers.
- **The link's inset focus indicator was not measured for contrast**
  against the row's hover fill.
