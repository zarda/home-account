# 329. A Retry and the shell's Refresh open the same reads, the failed and the stale alike, and focus follows the one that was pressed

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #675

Reference documentation lives in [../page-states.md](../page-states.md),
[../dashboard.md](../dashboard.md), [../household.md](../household.md) and
[../insights.md](../insights.md).

A read that failed before it answered is said by its page, beside a *Retry*.
One that answered and then stopped keeps its rows, and the shell says they may
be old, beside *Refresh*. Each control opened its own kind, so a page with one
of each needed both presses. Now a press of either opens both. The controls
keep their two names, their two places and their two sentences, and focus
follows the read whose own *Retry* was pressed. The transaction list's own
*Retry* does the same. One read is not opened by the others: a page of that
list that failed at an edge, which is written under *Known gaps*.

Closes a gap of
[0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
#675's one control for both, which it recorded as not taken, is taken.

Keeps the rejection of one button with two names in
[0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md)
and [0296](0296-a-control-that-leaves-by-itself-hands-its-focus-on.md). Keeps
the mark of
[0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md):
only a read that had answered raises it. Keeps every landing of
[0294](0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md),
0296,
[0299](0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)
and
[0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md).

## Context

- **Two controls, two halves of one trouble.** A connection that dropped takes
  some reads before their first answer and some after it. Goals that failed
  beside budgets held stale is one page with both. The reader who pressed
  *Retry* got the goals and kept the line above the page.
- **Why it was not taken before.** The landings after a *Retry* had been
  worked out one page at a time, for a press that opens one read. A press that
  opens six could land six times, or on the wrong one. It was taken up on the
  condition that the cases of 0294, 0296, 0299 and 0308 stand as they were.

## Decision

### Failed reads are a set of their own

`StaleReadsService.registerFailed({ stands, reopen })` keeps a page's read for
as long as the page lives. `stands` says whether the read stands failed now.
`reopen(retried)` opens it. The set is apart from the marks: a read that
failed before it answered has brought no rows, so it never draws the line that
says rows are old.

Nineteen reads are registered: six on the dashboard, two on Reports, two on
`/transactions`, and one each for budgets, goals, recurring rules, categories,
the household, the import history, the search answers, Forecast and Spending
Patterns.

### One call behind both controls

`reopenStopped(pressed?)` opens the pressed read first, with `retried` true;
then every other registered read that stands failed, with `retried` false; then
the marked reads, through `refresh()`. *Refresh* names no read, and neither
does the *Retry* in the AI card's note, which speaks for two.

The transaction list's *Retry* makes the same call, whether it stands in place
of the rows or in a row at either edge, and names the list's own failed page,
which it hands in without registering it. That page is opened once, and focus
follows its landing alone; the totals and the marked reads open beside it and
move nothing.

A read that another opens along with itself no longer stands failed by its
turn: the dashboard's period opens the period before, Reports' the year
before. The list of reads is taken before any is opened, so one that fails
again at once is not opened twice.

`refresh()` alone still opens only the marked reads. The household calls it
after a create or a join, which is no press for the page's failed reads.

### Focus follows the press

`retried` is true for one read at most. That read lands as its page's records
say, and a read opened beside it moves nothing.

A period opened by another control is opened aside: its failed state stays
drawn, where its own *Retry* draws the page's spinner, since the spinner would
take away the control or the heading that holds focus. The *Retry* in that
failed state is then a tab stop while its read is out. If the reader is on it
when the read answers, `handOnFromPeriodRetry` sends focus where that *Retry*
would have; if the read fails again the button stays, and focus with it. The
dashboard and Reports both do this.

### The list stands only for its first page

`/transactions` registers the list's read while `loadError()` is *initial*. A
page that failed at an edge is left to its own *Retry*, which holds the rows
in place as it fetches. Opened by *Refresh* from the top of the list, its rows
would trim the other end and take away the ones being read.

### Where it is held

- `stale-reads.service.spec.ts`, *one press for every read that stopped*, ten
  cases: nothing marked for a failed read, each opened once, the pressed one
  first and alone told so, one the pressed read reopened left alone, and a
  read forgotten with its page.
- `failed-reads.spec.ts`: every surface it mounts opens the stale reads on its
  *Retry* and its own failed read on *Refresh*, with one listener and no focus
  moved. *With several of its reads stopped at once* has the dashboard's
  cases; Reports has the period's *Retry* handed on or kept, and the year
  before read once whichever was registered first.
- *With a read held stale opened again by the same press*, in the same file,
  runs the landings again with a second read opened beside the first. The
  household's and the totals' specs do the same.
- `transactions.component.spec.ts`: the list's failed first page opened by the
  totals' *Retry* and by *Refresh*, and a failed page at either edge left.
- `transaction-list.component.spec.ts`: *opens every read that stopped on its
  Retry in place of the rows*, *above the rows* and *below the rows*, the
  list's own once, another's failed one with no focus of its own, and the ones
  held stale.
- `failed-reads.smoke.spec.ts`, on the emulators: a goals tab that failed
  beside a budgets read held stale, cleared by one *Retry* and by one
  *Refresh*.

## What was rejected

- **One button with two names.** 0251 and 0296 turned it down for the two
  words a button may read, and it is no better here: *Retry* belongs beside
  what failed and *Refresh* beside what is old.
- **Marking a failed read stale**, which would have put both kinds in one set
  for nothing. The line would say that rows are old over a page with none.
- **Every reopened read landing by its own rule.** The last to answer would
  take focus from the reader.
- **Drawing the spinner for a period another control opened.** It takes the
  pressed card off the page while focus stands on it.
- **Registering the list's edge pages**, for the rows it would move.

## Consequences

- One press opens again everything the app failed to read or stopped hearing.
  A read that is live is left alone.
- The marked reads are the app's and not the page's, so a *Retry* reaches
  reads another page holds, as *Refresh* already did.
- A *Retry* that opens a marked read starts that read's 15 s bound, so against
  a server that never answers the shell's line can read its failed sentence
  after a press made on the page.
- Reads that come back can lead to requests for the summary, the advice or the
  narrative, which follow new data and are cached. A press of *Refresh* can
  now do that where it brings a failed read back.

## Known gaps

- **A failed page at an edge of the list is opened by its own *Retry* only.**
- **A reopened read that fails again says nothing new.** Its failed state is
  already drawn. On Reports nothing shows that a period opened by another
  control is out; the dashboard draws its thin bar.
- **A period opened aside and then refused clears its failed state** and draws
  the totals from the rows already shared, as the period's own *Retry* does.
- **Totals recounted by *Refresh*, or by another *Retry*, are not announced
  by themselves.** Where that press also opened the list's failed first load,
  the page's one announcement of the result waits for the recount, and speaks
  the totals with the count of rows.
- **Only a page on screen has failed reads to open.** The set empties with
  each page that leaves.
- **Read in a browser in part, with no screen reader.**
  [Journey 262](../e2e.md#262-one-control-for-the-reads-that-stopped) reads
  both controls and where focus lands on the dashboard, Reports, Forecast and
  the transaction list, in a window that stayed out of view. Reports and the
  list in dark or at a phone's width, a failed page at an edge of the list,
  and the other pages' controls are unread there.
