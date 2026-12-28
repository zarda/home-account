# 282. Upcoming Bills waits for its first answer, and a card's spinner says what is loading

**Status:** Accepted · **Date:** 2026-12-25 · **Issues:** #675

Reference documentation lives in
[../dashboard.md](../dashboard.md),
[../weekly-recap.md](../weekly-recap.md),
[../page-states.md](../page-states.md) and [../e2e.md](../e2e.md).

Upcoming Bills said *Nothing scheduled* until its first read answered, and
said it again when the card was hidden and shown. The weekly recap above it
counted *0 bills due in the next 7 days* for as long. Now the card draws
its spinner from the opening of that read to its first answer, and the
recap leaves its bills line out for the same time. The card's spinner and
Budget Progress's, both named *Loading…*, say what they wait for, in words
drawn under them. The findings are rows of #675, itself a row of tracker
#622.

Closes two gaps of
[0253](0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md):
the card's empty state while its first read was out, and the two spinners
named generically.

Amends 0253's spinner on Upcoming Bills, which was a *Retry*'s alone, and
its recap, which left the bills line out only after a failure.

Keeps 0253's two facts for each read, *failed* and *not read*, and what
raises them, and follows the named loading lines of
[0216](0216-an-empty-state-is-a-sentence-case-title-one-sentence-and-a-button-and-a-new-account-is-not-told-to-adjust-filters-or-welcomed-back.md).

## Context

0253 gave the card a failed state and a small spinner. The spinner was
drawn while the bills were *not read* and a *Retry* was out, and only a
failure raises *not read*. A first read that had simply not answered yet
raised nothing. The card then held no occurrence, no failure and no
spinner, which is what it holds for an account with no rule, so it drew
*Nothing scheduled* and a button to add one. The recap was handed the same
*not read*, so it counted none.

Hiding the card stops its read, unless the recap wants it, and lets go of
what it held. Showing it opens the read again, with the same wrong words
until the answer.

The spinners passed no `message` to the shared
`LoadingSpinnerComponent`, whose name is then `common.loading`.

## Decision

### One signal, from the read's opening to its first answer

`DashboardComponent` keeps `billsFirstReadOut`, a private signal: a rules
read is out that nothing has answered yet. `loadUpcomingSchedule` raises it
and three things lower it.

| When | `billsFirstReadOut` |
|---|---|
| a read opens and none has answered before it | raised |
| a read is opened again over an answer (`confirmBillAbsent`) | left down |
| the read answers, with rows or with none | lowered |
| the read ends without an answer, for any reason | lowered |
| the card and the recap both stop wanting the read | lowered |

It is raised **before** the read is subscribed to. The service answers as
it is subscribed to for a reader who is signed out, and a signal raised
after that answer would never come down.

It stays down when a read is opened again over drawn rows, as it is for a
linked bill the card does not hold. Those rows were read and stay on the
card.

The end of the read lowers it before anything asks why the read ended, so
no kind of ending leaves a spinner standing.

### What reads it

- `billsLoading`, which draws the card's spinner, is true for a first read
  that is out as well as for a *Retry*'s.
- `recapBillsNotRead`, a new computed, is what the recap is handed as
  `billsNotRead`: the first read is out, or the read failed and nothing has
  answered since.

`billsNotRead` itself keeps its meaning, raised by a failure alone.
Widening it was considered. The card's failed state is drawn from it, and a
read that ends unanswered asks it whether it was a *Retry* of a failed one,
which then stands failed (0253). Raised for a first read too, it would have
shown a refused first read as a failure.

### The spinners say what is loading

Each card passes the shared spinner's `message`, which names the spinner
and is drawn under it, as the AI summary's card does.

| Card | Key | en | ja | tc |
|---|---|---|---|---|
| Upcoming Bills | `dashboard.loadingUpcomingBills`, new | *Loading upcoming bills…* | 「今後の予定を読み込み中…」 | 「載入近期排程中…」 |
| Budget Progress | `budget.loading`, as the Budgets page has it | *Loading budgets…* | 「予算を読み込み中…」 | 「載入預算中…」 |

A name with no drawn words was the other choice. The words tell a reader
who sees the card what a reader who hears it is told.
*Extended by
[0294](0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md):
Recent Transactions draws such a spinner too, *Loading recent transactions…*,
from the opening of its read to its first answer.*

### A first read that is refused ends in the empty state

A first read that ends `permission-denied` or `aborted` is, by 0253's rule,
no failure. The card goes from its spinner to *Nothing scheduled*, and the
recap's bills line comes back. That is as it was, but for the spinner
before it. Only a read that fails, `unavailable` for one, ends in *Couldn't
load upcoming bills* with *Retry*.

### Where it is held

- `dashboard.component.spec.ts`, under *Upcoming Bills until its first
  answer (real card and recap)*: *draws the spinner, never the empty state,
  from the opening of the read to its first answer, with the bills line
  left out of the recap*; *says nothing is scheduled once the first answer
  is empty*; *shows the failed state with Retry when the read fails before
  any answer, and the spinner again once Retry is pressed*; *draws the
  spinner until the reopened read answers when the card is hidden and shown
  again with the recap off*; *lowers the spinner when the card is hidden
  while its first read is still out*; *lowers the spinner when the read
  ends, not failed, without an answer*; *leaves no spinner up when the read
  answers as it is opened*; *keeps the rows it drew, with no spinner, while
  a read reopened for a linked bill is out*.
- `upcoming-bills.component.spec.ts` and `budget-progress.component.spec.ts`,
  each under *its spinner, while the read is out*: the name and the drawn
  words in three languages, *draws its words whole inside a 280px card at
  the largest text size, in ${locale}*, and *gives axe nothing to report
  over the loading card, in the ${theme} theme*.
- `failed-reads.spec.ts`, over the real services: *draws its spinner from
  the opening of its first read, and its failed state, not a standing
  spinner, when the rules listener is unavailable before it answers*; *says
  nothing is scheduled only once its first read has answered with no rule*;
  and *says nothing is scheduled, and nothing of a failure, when the rules
  listener ends ${code} before it answers*, a case whose title said the
  card was left as it stood, which is no longer so.
- On the emulators, `app.smoke.spec.ts`: *shows the named spinner on
  Upcoming Bills and no bills line in the weekly recap until the recurring
  rules answer, then the rule's row and the line*.
- Journey 218 of [e2e.md](../e2e.md).

Two of the dashboard's cases, the rows kept and the answer as the read
opens, were green before the change. Each was checked by breaking it:
raising the signal over an answer fails the first, and raising it after
subscribing fails the second.

## Consequences

- *Nothing scheduled* is said only of a schedule that was read, or of a
  read that was refused.
- The recap gains its bills line when the first answer lands, so it can
  grow by a line after it is drawn.
- A new reader of the bills on the dashboard takes `recapBillsNotRead`
  where it must not count an unanswered read as none.

## What the browser runs found

Journey 218, read on 2026-12-25 on the emulators as the seeded account, on
`/dashboard` at 1024 by 768 and at 320 by 800. The app's window was off
screen for the run, so nothing was read in view: what is read is the DOM,
the model, boxes and screenshots. The held and the failed reads are
stand-ins set on the running services, so the readings are
diagnostic-grade.

**The first read held.** The card drew its spinner, named *Loading upcoming
bills…*, with the words under it, and never *Nothing scheduled*. The recap
was drawn with its budgets line and no line on bills. Released, the card
listed *Netflix*, *Rent*, *Salary* and *Gym*, and the recap gained *0 bills
due in the next 7 days*, true of this seed.

**Hidden and shown**, with the recap off: hiding opened no read, showing
opened one, and the spinner and its words stood until it was released.

**At 320**, with the card from 16 to 296 across, the words were on one line
inside it, and the page did not scroll sideways:

| Language, text size | The words' box |
|---|---|
| en, 1 | 81 to 231 |
| en, 1.3 | 59 to 253 |
| ja, 1 | 49 to 263 |
| tc, 1 | 85 to 227 |

**Budget Progress.** Its read failed on arrival, and *Couldn't load
budgets* stood with *Retry*. After a real click on it, with the read held,
the card drew a spinner named *Loading budgets…* over the same words.
Released, the six budgets were drawn and focus was on *Manage*.

Not read: a first bills read that fails, Budget Progress's words in
Japanese and Traditional Chinese and at 320, which cases hold, and the
spinner turning.

A second reading the same day, on the tree at `6c8a5fd9`, held the
bills read again at 1024: *Loading upcoming bills…* on the spinner and
under it, never *Nothing scheduled*, no bills line in the recap; the
list on release; and the spinner again after the card was hidden and
shown under a held read. Not in view either.

## Known gaps

- **After *Retry*, focus falls to the body while the read is out.** The
  button leaves with the failed state, and focus is handed on when the read
  lands (0253). It was read on Budget Progress and is older than this
  record. It goes to a follow-up issue.
  *Closed by
  [0294](0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md):
  focus stands on the card's heading while the read is out, or on the page's
  for the period, and then goes on to where it always went. The other pages'
  *Retry* still drops focus while the read is out.*
- **The recap's budgets line does not wait for a first answer.**
  `budgetsNotRead` is still raised by a failure alone, so while the first
  budgets read is out the recap can say that every budget is on track. Read
  in the code, not run; #675 names the bills alone.
  *Closed by
  [0307](0307-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  the recap leaves its budgets line out from the opening of the first
  budgets read to its end.*
- **A refused first read still reads as an empty schedule**, by 0253's
  rule.
- **The spinner's words are its name and drawn text both**, so a screen
  reader moving through the card can meet them twice, as on every loading
  line the shared spinner draws
  ([0281](0281-a-busy-buttons-spinner-takes-no-focus.md)). It was not
  heard.
- **The two cards' spinner cases are near copies of each other**, each with
  its own width setup. A shared helper would hold both.
  *Closed by
  [0294](0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md):
  `describeSpinnerWhileOut` holds the cases of both, and of Recent
  Transactions' spinner.*
