# 294. Focus stands on a card's heading while its retried read is out, and Recent Transactions waits for its first answer

**Status:** Accepted · **Date:** 2026-12-27 · **Issues:** #693

Reference documentation lives in
[../dashboard.md](../dashboard.md),
[../page-states.md](../page-states.md),
[../accessibility.md](../accessibility.md) and
[../testing.md](../testing.md).

A reader who pressed *Retry* on a dashboard card, or on the period's
figures, lost their place. The button left the page as the read opened, and
focus fell to the document until the read landed. Now focus stands on the
card's heading for that time, or on the page's for the period, and then
goes on to where it always went. Recent Transactions, whose read is its
own, said *No transactions yet* while that read was out, on arrival and
after *Retry* alike. It now draws a spinner that says *Loading recent
transactions…* until the first answer. Two lines of #693 are taken here,
the focus after *Retry* and the cards' repeated spinner cases. The issue
stays open.

Closes two gaps of
[0282](0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md):
focus on the body while a retried read is out, which it read on Budget
Progress, and the two cards' spinner cases that were near copies of each
other, which a shared helper now holds.

Extends 0282 to a third card: Recent Transactions waits for its first
answer as Upcoming Bills does, behind a spinner named and captioned for
what it loads.

Keeps the landings of
[0253](0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md)
for Upcoming Bills, Budget Progress and AI Insights' note, and its rule
that focus follows the period's read when the period's *Retry* reopens
several.

Keeps the landings of
[0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)
for the period and for Recent Transactions, and its pass-over of a refusal
and an abort. 0214 describes focus dropping to the document as *Retry*
leaves. That is still so on the other pages, and no longer on the
dashboard.

Applies
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md),
under which every hand-off goes through `focusWhenRendered`, with the
`onlyIfDropped` and `from` that
[0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)
gave it.

## Context

**Focus.** Five presses on the dashboard reopen a failed read: *Retry* on
the period's figures, on Recent Transactions, on Upcoming Bills, on Budget
Progress, and in the note AI Insights heads its summary with. Each takes
its own button off the page at once. The failed state gives way to a
spinner or, in the note, the sentence stays without its button. The
hand-off ran only once the read had landed, with `onlyIfDropped`. Until
then nothing on the page held focus. For a reader who uses the keyboard or
a screen reader, a slow read was a page with no place in it. 0282 read it
in the browser on Budget Progress and left it.

AI Insights already had the piece the others lacked. Its title carries
`tabindex="-1"`, and takes focus when the card's refresh button is
disabled over a summary being written again.

**Recent Transactions.** The card reads the five latest rows on a listener
of its own, whatever the period. 0214 gave it a failed state, and nothing
gave it a loading one. It knew two things, a failure and a list, so a read
that had not answered was an empty list. Once the page's first spinner had
gone, *No transactions yet* and *Add transaction* stood until the rows
came, for an account that holds any number of them. They came back when
*Retry* cleared the failure, and when the card was hidden and shown. It is
what 0282 mended on Upcoming Bills.

## Decision

### Focus stands on the heading while the read is out

`RETRY_HEADINGS`, in
`src/app/features/dashboard/dashboard.component.ts`, names the heading for
each read, and `holdFocusOn` arms a landing on it before the read is
opened.

| *Retry* on | Focus stands on, while the read is out |
|---|---|
| the period's figures | the page's `h1.page-title` |
| Recent Transactions | the card's `h2` |
| Upcoming Bills | the card's `h2` |
| Budget Progress | the card's `h2` |
| AI Insights' note | the card's title, armed by the card's own `retryLeftOutReads()` |

The three `h2` take `tabindex="-1"`, as the page's `h1` and AI Insights'
title already had. They take focus from code and are no tab stop.

The heading is chosen because it outlives the swap. It is drawn over the
failed state, the spinner and the rows alike, and it says which card the
reader is in. The period's *Retry* has no card, and the page's first
spinner takes the place of everything under the weekly recap, the cards
included, so its landing is the page's own heading.

The landing passes `onlyIfDropped`. A press that did not hold focus on
*Retry*, made while the reader's focus was elsewhere, moves nothing.
`retryBills()` arms nothing when the bills are not wanted, since it opens
nothing. `retryPeriod()`, which may reopen four more reads, arms the page's
heading alone.

The focused heading shows the app's one indicator, the global
`:focus-visible` outline of `src/styles.scss`. No style was added.

For the period alone the landing passes `preventScroll`. A card's heading
stands right above what its *Retry* reads again, and the browser scrolls to
it as to any focus. The page's heading can stand a screen or more above the
period's failed state, and a scroll to it takes the spinner out of view
while the read is out (below, what the browser runs found). So the period's
press leaves the page where it was read.

### Then it goes on, from the heading

Where focus goes once the read has landed does not change:

| After | The landings, the first one found |
|---|---|
| the period | a control among the totals; *Retry*; the chosen period; its picker |
| Recent Transactions | the first row's button; *Add transaction*; *Retry* |
| Upcoming Bills | *Retry*; the first row; the empty state's button |
| Budget Progress | *Retry*; *Manage*; with no budget and the card gone, the next card's menu, else *Customize* |
| AI Insights' note | *Retry*; refresh; the title, while refresh is disabled |

What changes is where it may leave from. Each landing passes `from:` the
heading beside `onlyIfDropped`, through `handFocusOnFrom` on the page and
in the insights card's own effect. `onlyIfDropped` alone moves focus only
off the document. With the heading holding it, that would have left focus
on the heading for good. With `from`, focus on the heading or on the
document moves, and focus the reader has put anywhere else stays. The
document still counts because a budgets read that answers with no budget
takes the card off the page, its heading too.

### The heading's landing is armed first

The services behind these reads can answer as they are subscribed to. Both
landings are then queued for one render, and `afterNextRender` runs them in
the order they were queued. The heading's is armed before the read is
opened, so the two run in the order a slow read gives them: the heading,
then the landing, which `from:` lets leave it. The reader ends where they
always did.

A bill link that waited on the failed read is as it was. The page hands
nothing on, and the row the link names takes focus itself.

### The limit: focus the reader puts on that heading is moved on too

Focus that *Retry* left on a heading cannot be told from focus the reader
put on it. So a reader who moves away while the read is out and then
clicks that same heading is moved on when the read lands. It holds for all
five headings, each for its own read. Any other place, another card's
heading included, is left alone.
[0255](0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md)
takes the same bargain on `/ai`, whose late landing moves focus from the
page's `h1`.

### Recent Transactions waits for its first answer

`RecentTransactionsComponent` takes a `loading` input. It draws, in this
order, the failed state, the spinner, the empty state and the rows, so a
failure is never hidden by a spinner and rows are not drawn under one.

`DashboardComponent` binds it to `recentFirstReadOut`, a signal that says a
read of the rows is out that nothing has answered.

| When | `recentFirstReadOut` |
|---|---|
| the read opens: on arrival or as the card is shown again, by its own *Retry*, by the period's | raised |
| the read answers, with rows or with none | lowered |
| the read ends in an error, whatever its code | lowered |
| the card is hidden | lowered |

All three openings go through `loadRecentTransactions`, which raises it
before it subscribes, for the reason 0282 gives: a read that answers as it
is opened would otherwise leave the spinner up.

It is simpler than the bills' signal, which stays down when a read is
opened again over rows already drawn. The recent read is only opened again
after a failure before any answer, or after a hide that cleared the rows,
so there are never rows to keep. A period change does not reopen it. And
no recap or widget counts the recent rows, so the card needs no *not read*
beside its *failed*.

The spinner is the small one the other cards draw, with one new key for its
name and the words under it:

| Key | en | ja | tc |
|---|---|---|---|
| `dashboard.loadingRecentTransactions` | *Loading recent transactions…* | 「最近の取引を読み込み中…」 | 「載入最近交易中…」 |

### A refused read ends in the empty state

Only a failure draws *Couldn't load recent transactions*. A read that ends
`aborted` or `permission-denied` before it answers lowers the spinner and
the card says *No transactions yet*, by 0214's rule that neither is a
failure, and as 0282 has it for a first read of the bills.

### One helper for the three cards' spinner cases

`describeSpinnerWhileOut`, in
`src/app/core/services/testing/spinner-while-out.ts`, holds the block the
specs of Upcoming Bills and Budget Progress each had a copy of. A card
hands it what the spinner waits for, the words in the three catalogs, its
host and how to draw it loading. The helper sets the 280px width and
declares eight cases. The two older specs lost their copies and kept every
title and assertion.

### Where it is held

- **Focus, over the real services.** `src/app/failed-reads.spec.ts` runs
  four cases for each of the five *Retry* buttons: *stands focus on its
  heading, no tab stop, while the retried read is out, and hands it on once
  the read answers*; *hands focus from its heading back to Retry when the
  retried read fails again*; *leaves focus the reader moved off its heading
  while the retried read is out*; *moves no focus from a Retry pressed
  while the reader holds focus elsewhere*.
- **A read that answers at once.** The same file, for Upcoming Bills:
  *ends on its first row when the retried read answers as it is opened*.
- **The period's scroll.** The same file: *stands focus on the page's
  heading without scrolling to it while the period's retried read is out*,
  and for a card *leaves the browser to scroll to a card's heading as focus
  stands on it while the card's retried read is out*. Each reads the option
  the heading's `focus()` was called with. Neither measures a scroll.
- **The indicator.** The same file, for the three cards whose heading newly
  takes focus: *draws the app's one focus indicator whole on the heading of
  ${card} while its retried read is out*. It reads the outline's style,
  width, offset and colour, and that its left, top and right edges fall
  inside the card.
- **The insights card alone.** `ai-summary.component.spec.ts`: *hands focus
  back to its Retry when the retried read fails again* now expects the
  title, where it expected the body, while the read is out.
- **The spinner on the page.** `dashboard.component.spec.ts`, under *Recent
  Transactions until its first answer (real card)*: *draws the spinner,
  never the empty state, from the opening of the read to its first answer*;
  *says there are no transactions yet once the first answer is empty*;
  *leaves no spinner up when the read answers as it is opened*; *draws the
  failed state, not the spinner, when the read is unavailable before it
  answers, and the spinner again once the card's Retry is pressed*; *leaves
  no spinner up when the read ends ${code} before it answers*, for
  `aborted` and `permission-denied`; *draws the spinner again when the
  period's Retry reopens the read that failed*; *keeps the spinner through
  a period change while the read is out, and raises none for one after its
  answer*; *draws the spinner until the reopened read answers when the card
  is hidden and shown again*; *lowers the spinner when the card is hidden
  while its first read is still out*.
- **The spinner in the card.** `recent-transactions.component.spec.ts`,
  under *while its read is out*: *draws no spinner unless it is told the
  read is out*; *draws a small named spinner, and neither the empty state
  nor the failed one, while loading*; *draws no list, though it was also
  given rows*; *says the read failed, not that it is out, when told both*.
- **The words, in the three cards' specs**, through
  `describeSpinnerWhileOut`, under *its spinner, while the read is out*:
  *is named for ${given.waitsFor} it waits for, in the words drawn under
  it, in ${locale}* and *draws its words whole inside a 280px card at the
  largest text size, in ${locale}*, each in en, ja and tc; and *gives axe
  nothing to report over the loading card, in the ${theme} theme*, in
  light and dark.

Nothing on the emulators holds this, and no case there was changed for it. No
emulator case presses a *Retry* on the dashboard or holds the read of Recent
Transactions open. The nearest, in `failed-reads.smoke.spec.ts`, reads that
card's failed state on a client that has shut down, as it did before. The
landings and the spinner are held by the unit cases above.

## What was rejected

- **Focus on the loading words.** #693 offered the heading or the words.
  The spinner leaves when the read lands, so focus on it would drop a
  second time, and AI Insights draws no such words for the reads its note
  reopens.
- **The landings as they were, with no `from`.** Focus would have stood on
  the heading for good. With `from:` taken off the page's landings, 23
  cases of `failed-reads.spec.ts` fail.
- **Landings that move focus wherever it is.** Without `onlyIfDropped` no
  `from` is needed, and a reader who had gone on to something else would be
  pulled back when the read landed.
- **A failed state for a recent read that ends on any code.** It would have
  drawn *Couldn't load recent transactions* over a refusal or an abort,
  which 0214 passes over.
- **Leaving Recent Transactions as it was.** Its focus could be mended
  without the spinner. But the heading would then have stood over *No
  transactions yet*, said of a read still out.
- **A third copy of the spinner cases.** It would have been the same block
  again, with its own width setup.

## Consequences

- A reader who presses *Retry* on the dashboard keeps a place in it from
  the press to the answer. Tab goes on from the heading.
- Focus moves twice for one *Retry*, to the heading and then on.
- *No transactions yet* is said only of an account whose rows were read, or
  of a read that was refused.
- The three headings can be clicked into focus, as anything with a
  `tabindex` can.
- A new card with a *Retry* of its own needs a heading with
  `tabindex="-1"`, an entry in `RETRY_HEADINGS`, `holdFocusOn` before its
  read opens, and its landings through `handFocusOnFrom`.
- A new card with a loading state gets its eight spinner cases from one
  call.

## What the browser runs found

Journey 229, read on 2026-12-27 on the emulators as the seeded account, on
`/dashboard` at 1024 by 768 in English. The app's window was off screen for
the run, so nothing was read in view: what is read is
`document.activeElement`, each heading's `tabindex`, whether it matches
`:focus-visible`, its computed outline, and each card's text.

The failed and held reads are diagnostic-grade: the stand-in of journeys
181 to 187 on `FirestoreService.subscribeToCollection`, laid on a full load
of another page, refused a card's read on arrival and then held the read
its *Retry* opened until the run let it through or failed it. For the AI
card Claude was marked available, as in journey 96, and the provider
service's two calls were replaced by ones that answered from the page and
logged what they were given; no request left for a vendor. Each *Retry* was pressed with a
real Enter.

| *Retry* on | While its read is out | Failed again | Let through |
|---|---|---|---|
| Upcoming Bills | the card's `h2`, over the spinner *Loading upcoming bills…* | *Retry* | the first row, *Netflix* |
| Budget Progress | the card's `h2`, over *Loading budgets…* | *Retry* | *Manage*, where a Tab had already put it, so this row does not show the hand-off |
| Recent Transactions | the card's `h2`, over *Loading recent transactions…* | *Retry* | the first row's button |
| the AI card's note that goals were left out | the card's `h2`; the sentence stays and its button is gone | *Retry* | the heading still, while the note leaves and a second summary is asked for, with the goals |
| the period | the page's `h1`, over *Loading dashboard data…* | *Retry* | the period selector's chosen button, *This Month* |

Each heading carried `tabindex="-1"`, matched `:focus-visible` and had the
app's outline, solid 2px. A real Tab from the bills heading while its read
was out reached *View All Upcoming Bills*; when the read was let through,
focus stayed on that link and did not go to the first row.

**Recent Transactions' first answer.** With its first read held and the
period answered, the card drew the spinner named *Loading recent
transactions…* with the words under it, and neither *No transactions yet*
nor *Add transaction*. It drew the same after *Retry*.

**Found and fixed: the period's *Retry* took a short page to its top.**
Read at 375 by 560 with the weekly recap drawn, the failed state stood
828px down the page. The press put focus on the page's heading, the page
went to its top with it, and the spinner in the figures' place was out of
view while the read was out. The period's landing on the heading now passes
`preventScroll`; the cards' do not, their headings standing right above
them. Read again on the fixed page, the same way: with the read held, focus
was on the heading and the page stood 455px down, at the end of a page the
spinner had made shorter, with the spinner in view. Released, focus was on
*This Month* and the page at its top, the gap named below.

Not read: the indicator as painted; 375 wide, but for the period's *Retry*
above; the dark theme; Japanese and Traditional Chinese; and the bills read
that answers as it is subscribed to, which `failed-reads.spec.ts` holds.

## Things that only became apparent while building

- **Two of each four focus cases could not fail before the change.** Focus
  moved elsewhere, and a press made with focus elsewhere, were already left
  alone, since nothing moved focus while the read was out. So was the bills
  read that answers at once, which had one landing. They guard what the
  heading's landing could have broken. The bills case is among the 23 that
  fail without `from:`. The insights card's own `from:` was not taken off
  to see its cases fail.
- **The insights card's answered case ends where it began.** While the
  summary is written again refresh is disabled, so the landing is the
  title that focus already stood on. It is the case of the read that fails
  again that shows focus leaving it.
- **A period change never reopens the recent read.** The spinner after a
  period change was to be a case of its own. There is no such read, so the
  case holds the two halves of that: a spinner already up stays, and one
  that has gone does not come back.
- **The limit is wider than the period.** It was first seen for the page's
  heading, which could already take focus. Once the cards' headings can
  too, a click on one while its read is out meets the same limit.

## Known gaps

- **Focus the reader puts on the heading themselves is moved on** when that
  heading's read lands, as above. Nothing on the page marks whose focus it
  is.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  the hold knows whether the focus on its heading is its own, and the
  landing moves on only that.*
- **A card's heading takes focus with the browser's own scroll.** A heading
  out of view is scrolled into view. A card's stands right above its failed
  state, so the move is small where the card fits the screen. No card was
  read on a screen shorter than itself.
  *Narrowed by
  [0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md):
  three cards are read in a scroll port shorter than each, the heading and the
  landing in view. The port is the spec's own.*
- **The landing after the period's read still scrolls.** While the read is
  out the page stays where it was read. When it lands, focus goes to the
  period selector's chosen button, at the top of the page, and the page
  goes there with it, as it did before this record. A second failure lands
  on *Retry*, which is where the page already stood.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  a landing out of view is focused where it stands while the *Retry* that
  was pressed is still in view.*
- **The *Retry* of the other pages still drops focus to the document while
  the read is out**: Budgets, Goals, Recurring, the category manager,
  Reports, Forecast, Import history and Search history, the household, and
  the first load of the transaction list. The same two landings would close
  it. It goes to a follow-up issue.
  *Closed by
  [0299](0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md):
  each of them stands focus on the page's heading while its retried read is
  out, the category manager on its panel's header and Monthly's comparison on
  *Monthly Details*' own, and then hands it on from there.*
- **A refused read of the recent rows still reads as an account with no
  transaction**, by 0214's rule. That holds after a *Retry* too: 0253 has a
  reopened read of the bills, the budgets or the goals stand failed again
  on a refusal, and the recent read has no such rule. It is read in the
  code. The cases end a first read, not a retried one.
- **The indicator is not measured on every heading.** The cases cover the
  three that newly take focus, and neither the insights card's title nor
  the page's `h1`. The outline's bottom edge is not read.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  the shared helper reads the outline, and what clips it, on every
  surface's heading.*
- **The spinner's words are its name and drawn text both**, as 0282 lists
  for every loading line the shared spinner draws.
- **No screen reader was run and no device was used.** How the heading, the
  spinner and the landing after it are read out, one after the other, was
  not heard.
