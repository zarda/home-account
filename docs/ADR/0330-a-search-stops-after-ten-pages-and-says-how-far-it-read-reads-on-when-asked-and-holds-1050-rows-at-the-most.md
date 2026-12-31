# 330. A search stops after ten pages and says how far it read, reads on when asked, and holds 1,050 rows at the most

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #716

Reference documentation lives in [../smart-search.md](../smart-search.md) and
[../i18n.md](../i18n.md).

Three filters of the transaction list, an amount, a tag and a text search,
are judged on the device: the server hands over pages of rows and the list
keeps those that match. A search that matched a few rows stopped after ten
pages with nothing on screen that asked for more, and one that matched none
read the whole account, page after page, before it said so. Both now stop at
the same place, a line at the list's foot says how far back the search read,
and its button reads on.

Closes three gaps of
[0320](0320-the-windows-cap-counts-the-rows-the-list-shows-the-date-header-never-reads-none-and-a-rows-maps-link-is-a-24px-target.md):
a search that lists a few rows stopped with nothing that asked for more, a
search that lists none was not stopped at all, and the rows held under such a
filter had no bound.

Amends 0320, which left the list's fetch loop unchanged and had a search that
lists nothing read on to the end. Its cap on the rows shown is as it was, and
so is what a refresh may trim. What
[0061](0061-a-period-total-is-swept-exact-or-shown-absent.md)
says stands: no sum is taken over the rows on screen, however far they reach.

## Context

- **A few matches, then nothing (#716).** On an account whose newest 300 rows
  hold a match or two, the list read those and stopped, its header ending in
  `+`. Older matches were reached only by setting dates, which nothing said.
- **No match, then everything (#716).** With no row listed the cap did not
  hold: sixteen pages on 400 rows, and as many as the account has on a larger
  one.
- **No ceiling on what was held (#716).** Every page read under such a filter
  stays, since a row dropped might be one the search found, and each new page
  is filtered with all before it.

0320 wrote down why the first two waited: holding the cap over an empty list
leaves a blank list unless something says how far the search read.

## Decision

### Ten pages, then a press

Under a client-only filter (`hasClientOnlyFilter`) the list reads the first
fifty rows and up to ten pages after them, 300 rows in all, whether or not
one is listed. It then stops. Each press of the button reads up to ten more.
The count belongs to the search: a page published by a refresh does not
restart it, and a changed filter or a jump to a row outside the window does. A
list with no such filter scrolls as it did, uncapped.

Only rows new to the search count. A page trimmed off one end and read back
does not, so scrolling up and down a long result spends nothing. Once the end
has been seen, a refresh gives one free page to look for rows past it, and if
that page comes back full, those rows are new ones and count.

### 1,050 rows at the most

A search holds the first fifty and four times ten pages, `MAX_HELD`, 1,050
rows. At the ceiling it reads nothing new and drops nothing. The line then
says so and has no button: *One search reads no further. Set dates to narrow
it.*

### The line at the foot

| Where the search stands | The line | The button |
|---|---|---|
| Newest first, stopped | *Searched back to {date}.* | *Search older* |
| Oldest first, or round a jump, stopped | *Searched {range}.* | *Search more* |
| At the ceiling | the same sentence, then *One search reads no further. Set dates to narrow it.* | none |

Round a jump a press reads up first, to the account's first row, then down.
While it reads, the button is disabled in a way that keeps its focus. It is
held the same way while any other read of the list is out: a page a failed
edge's *Retry* opened, a refresh, or a jump. The list does one read at a time,
so a press then would read nothing and be answered at once with the reach as
it stood. The empty state shows only once the whole account, or the whole of
the dates asked for, has been read, so it never stands with the line. A page
that failed has its row with *Retry* in the line's place.

On a client known to have shut down, a press asks for one page, which is
refused and counts toward none of the ten. The failed page's row then offers
*Reload page* and no *Retry*, with focus on it, and no reach is announced.

### What is announced, and where focus goes

When a search stops, and after each press, the count of rows listed and the
line are announced as one message. A refresh that leaves the line as it was
says nothing.

When a press leaves the button gone, focus goes to the first of these there
is: the failed page's *Retry*, the sentence itself at the ceiling, the first
row the press found, the last row listed, the empty state's button. The
landings that follow *Retry*, a deleted row and an added row know the line
too.

### Where it is held

- `transaction-window.service.spec.ts`, *how far a search reads by itself,
  and how much it holds*: the ten pages with and without a row listed, the
  count through a refresh and a published page, a jump, the trimmed rows read
  back, and *holds 1,050 rows at the most, three times told to read on, and
  drops none of them*.
- `transaction-list.component.spec.ts`, *on an account longer than ten pages
  reach* and *the line at the foot*: the sentences, the button, the empty
  state, the announcements and every landing. They replace 0320's case that
  read 400 rows to the end for a search that lists nothing. Among them, *holds
  the button while the page a failed edge's Retry opened is out, where a press
  asks for nothing and says nothing*, the same while *a refresh* and *a jump*
  is out, each read on by a press after it, and *offers the reload, with focus
  on it, for a press on a client that has shut down, its page asked for once
  and left out of the ten*.
- `transaction-search-reach.smoke.spec.ts`: 400 rows on the emulators with
  the one match at row 340, found by a press, and the line in Traditional
  Chinese.

## What was rejected

- **Dropping the oldest rows held to make room for new ones.** A dropped row
  could be a match the reader has just been shown.
- **A cap on scrolling with no such filter.** There every page adds rows to
  the list, and the reader asks for each by reaching the end.
- **Restarting the count at each page a refresh publishes.** It was so at
  first, and a review found a search that ran past both limits after a
  refresh, because the end it had seen was taken as still standing.
- **The empty state for a search that stopped.** It says there is nothing,
  and there may be.
- **Saying *older* wherever the search stopped.** Oldest first, or round a
  jump, what is left to read may be newer.

## Consequences

- A search never reads a whole account by itself. One that matches nothing
  says so after 300 rows only where the account ends there.
- An account whose last row is the last of the ten pages shows the line until
  one press finds that there is nothing more.
- What 0320 said of such a search, that its list would gather however many
  rows it takes, no longer holds.

## Known gaps

- **A window can hold more than its ceiling for a while.** Trimmed rows read
  back count against neither limit, and the free page after a refresh can
  take it 25 rows past.
- **A broad search meets the ceiling early.** Between 101 and 124 listed rows
  nothing is trimmed, and they stand in the 1,050 like the rest.
- **At the ceiling only dates reach further.** The line says so, and offers
  no control that opens them.
- **Heard through no screen reader.** What the line says is read in the DOM
  and in what is handed to the announcer.
  [Journey 260](../e2e.md#260-a-search-that-says-how-far-it-read) reads the
  line in a browser whose window stayed out of view, one search round a jump
  among its readings, and no finger's tap.
- **The Japanese and Chinese sentences** have not been read by a native
  reader.
