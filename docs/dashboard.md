# The dashboard

The landing page: this period's totals, and five cards the account can move,
hide and reset — Recent Transactions, Upcoming Bills, Spending by Category,
AI Insights, Budget Progress. Every change can be made in the Settings
editor, and a card can also be hidden or moved from its own menu on the
page.

Why an arrangement is an account preference rather than a device flag, why
one DOM order drives both breakpoints, and why a hidden card composes
nothing is in
[ADR 0132](ADR/0132-the-dashboard-is-arranged-by-the-account-and-a-hidden-card-composes-nothing.md).
Why the stored layout keeps only what the account changed, why one service
saves it, which listeners a hidden card closes, and why each card carries a
menu is in
[ADR 0166](ADR/0166-a-hidden-card-closes-what-nothing-else-reads-the-layout-stores-only-what-changed-and-each-card-has-a-menu.md),
which amends it. This document is the part you need when reading a card's
data source, working out why the grid looks the way it does, or changing
the arrangement.

## The page's fixed parts, and the arranged five

Three pieces of the page are not part of the arrangement and never move:

| Part | Component | Why it stays fixed |
|---|---|---|
| The period selector and financial summary | `app-financial-summary` | The headline the period selector answers; there is no reading of "hide your own totals" |
| The weekly recap | `app-weekly-recap` | Its window is always last week, never the selected period — a peer of the period-following cards it is not ([weekly-recap.md](weekly-recap.md)) |
| The budget alert banner | `app-budget-alert-banner` | A threshold notice, dismissible on its own terms; folding it into the arrangement would let an account hide the one card that exists to interrupt it |

**Where focus goes when a fixed part is put away.** The recap's dismiss
takes its card, and the button with it, so once the card has gone, and only if
focus fell to the page, focus goes to the first Tab stop after the recap,
read from beside its host, which stays in the page empty; with nothing after
it, to the page's heading. The budget alert's close lands the same way, on the
first Tab stop after the banner, and when the recap shows that is the recap's
own dismiss: left that way by choice (#576,
[accessibility.md](accessibility.md)). The browser run of 2026-12-07 found
the recap's dismiss landing on *View All Recent Transactions*, and the alert's
close on *Dismiss last week's recap* with the recap showing.

**A first transaction from the empty state.** Recent Transactions' empty
state does not open the add form in place: it goes to
`/transactions?action=add`, which opens the form there. Once the form has
saved and closed, `/transactions` hands focus to the new row's menu button
([accessibility.md](accessibility.md)); read in the browser on 2026-12-07 on
the demo account that holds nothing.

Below those, `arrangedCards()` renders the account's own order over exactly
five ids — `DashboardCardId = 'recent' | 'upcoming' | 'chart' | 'insights' |
'budgets'` — as one `@for` loop, one DOM tree for every breakpoint.

### The period selector and its chip

`app-period-selector` stands in the page header's actions; Reports and the
household overview carry the same one. Its quick ranges are one
single-choice group, named *Period* (`dashboard.period`), as every such
group of the app is named. A month or a year picked from its calendars
shows as a chip whose button clears it and returns to *This Month*. The
button closes nothing, so it is named for what it clears, the chip's own
words whole inside the name: `dashboard.clearPeriod`, *Clear Oct 2026*, ja
*2026年10月をクリア*, tc *清除 2026年10月*. It read *Close* before.

The chip and its button leave with the period. A clear that held focus
hands it, through the app's one `focusWhenRendered` once the render that
removes the chip has run, to the quick range the period returns to, *This
Month*, and the repeats of an Enter or Space held through the clear press
nothing there until the key comes up; a clear made while focus is elsewhere
leaves focus there
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
[ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).
The clear is a `1.5rem` box, 24px at the default text size, and Material's
48px touch span round it takes a
tap 20px from its centre each way, in a phone page's 16px gutter. The span
also reaches over the label's last 10px, where a tap clears the period; that
is accepted, since the label stands 2px from the box and a span that
stopped short of it would be 28px at most. A month or year picked from the
calendar button's menu hands focus back to the calendar button as the
picker closes, by Escape or by a pick, and each picker opens under the
button, from its left edge.

**Where a picker opens is one rule, and the transactions filters use it
too.** Material hangs a calendar from its picker's input, and no field
shows what these pickers pick: an input is there only because a datepicker
cannot open without one. Left out of the page with `display: none` it has
no box, and the calendar opened at the window's top-left corner, at 0, 0.
So the calendar button stands in a `span.picker-anchor`, and the month's
and the year's inputs, `input.picker-origin`, lie over the anchor's box,
unseen. The rules are a partial of two mixins,
`src/theme/_picker-anchor.scss`, which a stylesheet reaches as
`@use 'picker-anchor' as pa`:

| Mixin | On | What it sets |
|---|---|---|
| `pa.anchor` | the element that wraps the control and its inputs | `position: relative` and `display: flex`, so the anchor's box is the control's |
| `pa.origin` | each picker's input | `position: absolute` and `inset: 0` at the anchor's whole width and height, with no margin, padding or border, under `visibility: hidden`, which keeps the box and leaves the input out of sight, taking no focus and no press |

The filters' *Custom* on `/transactions` is the second user. *Custom* and
the inputs of its day, month and year pickers stand in the same anchor, the
fourth item of the quick row, which like the row's buttons does not shrink
(`flex-shrink: 0`), so each calendar opens with its top on *Custom*'s foot
and its left edge on *Custom*'s, with no offset. Nothing in the quick row
moved, at the default text size or at Extra large: the inputs add nothing
to its scroll width. The filters have no page of their own here;
[accessibility.md](accessibility.md#a-dialog-is-named-by-its-title-alone)
holds the hand-back of focus and what is tested. A third picker opened from
a menu wraps its control and its input and includes the two mixins
([ADR 0242](ADR/0242-a-picker-opens-against-the-control-its-menu-hangs-from-on-the-filters-too.md)).

That is where the window has the room. A calendar's pane is 296 by 354px,
and the datepicker asks for 8px between it and the window's edge. On this
selector at 320px the audit read each picker opened from 8, 193, under a
button that stood from 153 to 193 (its row A32). On the filters at 320px a
pane has no room from *Custom*'s left edge either, and by the CDK's code it
is pushed to rest at left 8px and right 304px with its top on *Custom*'s
foot; that was read from the code, not measured. A window too short for the
button's foot and the calendar has it pushed up over the button, or opened
above it, as for every anchored picker in the app.

The calendar button is named for what it opens, in every state:
`dashboard.choosePeriod`, *Choose a month or year*, ja *月または年を選択*,
tc *選擇月份或年份*. It read *Select Month*, its menu's first entry, with a
period chosen or not, so a reader handed back to it after a pick heard
nothing of the pick. While a month or a year is chosen the button is
described by the chip's label, through `aria-describedby` to the label's
span (`period-selector-chosen-N`, numbered per selector, so two on one
page never share an id); with none chosen it has no description.
The menu's entries keep *Select Month* and *Select Year*
([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).

`period-selector.component.spec.ts` pins the
names, the button's description before and after a pick and after the
clear, both hand-offs and the held key (*keeps a held Enter's repeats,
as Chrome sends them, from This Month's toggle once the clear has handed it
focus*), the tap (*the chip's clear, a 24px box, takes a tap 20px from its
centre each way, in a phone page's 16px gutter*), the picker's hand-back
and where it opens (*where each picker opens, against the calendar button
its menu hangs from (real template)*). The filters' three are held in
`transaction-filters.component.spec.ts`, *where each Custom picker opens,
against Custom (real template)*: each calendar under *Custom* from its left
edge, in the 712px card a 1024px window leaves and in the 280px card a
320px window leaves, and the anchor and the three inputs held to *Custom*'s
own box, the inputs out of sight. Those two anchor cases are the only unit
hold on the mixin's `visibility: hidden`, for both components.

## What each card reads

| Card | Component | Reads |
|---|---|---|
| Recent Transactions | `app-recent-transactions` | The five most recent transactions (`getRecentTransactions(5)`), independent of the selected period |
| Upcoming Bills | `app-upcoming-bills` | The 14-day window's occurrences and the count of those behind its floor (`getUpcomingSchedule`), live-converted to the base currency |
| Spending by Category | `app-spending-chart` | `categoryTotals` — the selected period's expenses folded by category through the shared `groupExpensesByCategoryWithCounts`, in base currency: largest first, each total rounded to the cent, and an exact tie ordered by category id rather than by which row the listener delivered first ([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md)). The Reports page's Categories tab ranks its selected side by the same rule, so a tie reads the same on both pages ([ADR 0176](ADR/0176-every-category-list-breaks-a-tie-by-id-over-cent-rounded-totals.md)) |
| AI Insights | `app-ai-summary` | The selected period's transactions, the previous period's totals and per-category breakdown, a trailing historical window sized by the account's RAG tier, active budgets and goals |
| Budget Progress | `app-budget-progress` | `activeBudgets()` — and only while at least one exists, or while the budgets are [not read](#failed-and-not-read); an account with no active budget never sees this card, arranged or not |

Each stream is open only while something on the page reads it:

| Stream | Opened | Closed |
|---|---|---|
| The recent rows (`getRecentTransactions(5)`) | Once, by a constructor effect, while Recent Transactions is not hidden | When the card is hidden; its rows are cleared |
| The upcoming window (`getUpcomingSchedule`) | Once, by a constructor effect, while Upcoming Bills is not hidden or the weekly recap is on | When neither holds; the schedule is cleared |
| Budgets (`getBudgets()`) | In `ngOnInit()`, and again by a *Retry* while the read stands failed | Never, while the page is open; a *Retry* closes the listener it replaces |
| Goals (`getGoals()`) | The same | The same |
| AI Insights' trailing window (`getExpensesInRange`) | For each period, while the card is shown on a RAG tier with a window | See [What a hidden card skips](#what-a-hidden-card-skips) |

Neither the recent rows nor the upcoming window follows the selected
period, so a period change reopens neither. Their gates are `computed`
booleans, `recentWanted` and `upcomingWanted`, so a change to another card
or another preference never reopens a listener. The upcoming window's other
reader is the recap's bills line. The widget holds no listener open: its
*Next scheduled* reads the window only while Upcoming Bills is shown, since
the widget leaves out a card the account hid ([widget.md](widget.md)).
Budgets stays open whatever is hidden: the budget alert banner, which cannot be
hidden, the recap's alerts, AI Insights and the reminder sweep all read the
list, and the widget does while Budget Progress is shown.
Spending by Category has no listener of its own; it reads the transactions
the period query already loaded.

## When a read fails

The page keeps five live reads open: budgets, goals and the categories,
subscribed once in `ngOnInit()`, and the recent rows and the upcoming
window, opened by their constructor effects. Every one of them ends the same
way when it stops, through `listenerStopped(owner, read)` in
`core/utils/firebase-error.utils.ts`:

- **Quiet** on `aborted`, which is Firestore shutting down, and on a refusal
  (`isRefused`, `permission-denied`), which is what an open listener hears
  when the account signs out under it.
- **One warning** for anything else, through `console.warn`, with the
  error: `[<owner>] The <read> read stopped; the page keeps what it last
  showed:`.
- **Nothing else is touched.** Every card keeps what it last showed, and no
  new copy is shown. `upcomingArrived` stays as it was, so a waiting
  [`?bill` link](#links-from-a-notification-bill-and-recap) is not answered
  "absent" from a window that never emitted, and one followed after the
  window had painted and then failed is asked of the window the card shows.

Where the stream is a service's that many pages hold, the service ends it:
`CategoryService.loadCategories()`, `GoalService.getGoals()` and
`RecurringService`'s rules, which the upcoming window pipes from, catch the
stop straight after their listener, call `listenerStopped` (*Categories*,
*Goals*, *Recurring*) and answer an empty stream, so the read ends for every
page as a completion and the dashboard subscribes the three with no error
path of its own. The budgets and the recent rows are the page's alone:
each callback calls `listenerStopped('Dashboard', …)` and then latches a
failure that came before the read's first answer
([below](#a-read-that-fails-before-it-answers-says-so))
([ADR 0204](ADR/0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md)).

Without that, RxJS rethrew the failure from a timer in the Angular zone,
where AngularFire runs every listener callback, and it reached the global
error handler: a console error per read and the Error snackbar. A stopped
read is closed. The categories are not opened again while the page is
open; the budgets, the goals, the recent rows and the upcoming window are
opened again by a *Retry* while they stand failed
([below](#a-read-that-fails-before-it-answers-says-so)). The recent rows
also open again once `recentWanted` has closed and opened again, and the
upcoming window once `upcomingWanted` has, or when a `?bill` link's server
read lists a rule the shown window lacks
([step 4](#links-from-a-notification-bill-and-recap))
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

**A failure after an answer no longer stops the read.** All of that is
what happens to a stop before the first answer, a refusal or an abort.
Every one of the page's reads is held by its service
(`StaleReadsService.hold`): a failure after the read answered keeps the
subscription open, marks the read, and is said once by the shell's line,
*Some of what's shown may be out of date.*, with **Refresh**, which opens
the listener again and brings the cards up to date on the same
subscription. The same press opens each read of the page that stands
failed, and any *Retry* on the page opens the marked reads in its turn
([page-states.md](page-states.md#retry-and-refresh-open-the-same-reads)).
The one console line for it names the service that holds the
read, `[Budgets]`, `[Transactions]`, `[Goals]`, `[Recurring]` or
`[Categories]`, not `[Dashboard]`
([page-states.md](page-states.md#stale),
[ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)).

**The period reads keep what they showed once they have answered.** The
previous period's read and the AI baseline's read each keep an `answered`
flag, and one that answered keeps what it published whatever stops it
later: a refusal or an abort arrives and is let go, and any other failure
is held under the stale mark and never arrives. So the summary keeps its
*vs previous period* figures and AI Insights the baseline it was grounded
on. One that stops before its first answer clears them, since a period
change opens a new read without clearing them and until it answers they
belong to the period left.

**A comparison that could not be read says so.** When the previous
period's read stops on a failure before its first answer,
`previousPeriodFailed` rises and a line stands under the totals, an
`app-load-failed` with the class `previous-period-failed`:
`dashboard.previousPeriodLoadFailed`, *Couldn't load the period before to
compare with*, and a *Retry*. The totals stay, drawn without their *vs
previous period* figures. A refusal or an abort of a first read sets
nothing, as for every other read here, and neither does a stop after an
answer. *Retry* (`retryPreviousPeriod()`) opens that read, and with it
every other read that stopped, as each *Retry* here does (below); the
period's own *Retry* opens it with the period's. A read reopened over a failure
that stops unanswered, a refusal included, stands failed again
(`stoppedFailed`). Each opening clears the flag, a period change's
included, so the line never outlives the period it was of. The line is
drawn with the totals, so it is absent while the period's own failed state
stands in their place. Where the comparison fails first and the period's own
read fails after it, focus on the line's *Retry* goes to the period's *Retry*
as the line leaves (`handOnFromPreviousRetry`), without a scroll away from
where the reader is, and focus anywhere else stays ([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)). The period's own window read touches no figure
when it fails and lowers the spinner whatever the code; a failure before
its first answer is owned up to, as the next section says. The insight
chips above the transactions list and Spending Patterns' window read take
the same rule ([insights.md](insights.md#when-the-tabs-read-stops)), and
Monthly Comparison's prior-year read says when it failed before it
answered ([page-states.md](page-states.md#every-surface-and-its-failed-sentence)).

### A read that fails before it answers says so

Keeping what was shown is right only for a read that had shown something.
Five of the page's reads own up to a failure that comes before their first
answer, the period's, the recent rows', the bills', the budgets' and the
goals', each with the shared failed state `app-load-failed`, a sentence in
an alert and a *Retry* ([page-states.md](page-states.md#failed),
[ADR 0214](ADR/0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md),
[ADR 0253](ADR/0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md)).
A failure is anything `readFailed` passes: every code but a refusal and
`aborted`.

**The period's read (`periodReadFailed`).** The rows the totals, Spending
by Category and AI Insights draw are `TransactionService`'s one shared
list, written only by an answer. After a period's read fails without
answering, on the first load or on a period change, that list holds another
period's rows, another page's, or nothing, and used to read as *USD $0.00*
and *-100.0% vs previous period*. The page then:

- draws `dashboard.loadFailed`, *Couldn't load this period's figures*,
  with *Retry*, where `app-financial-summary` stands, and no total;
- leaves `chart` and `insights` out of `arrangedCards()`, so neither card
  is drawn and the grid's areas are worked out without them;
- lowers `hasLoadedOnce`, so the load after it, a *Retry* or another
  period, shows the page's spinner and no figure stands under the refetch
  bar;
- draws Recent Transactions, Upcoming Bills and Budget Progress as they
  are, since each reads for itself and has a failed state of its own.

A refusal or an `aborted` never sets it, nor does a stop after the period's
own answer, and each load starts by clearing it.

**The recent rows' read (`recentReadFailed`).** The card takes a
`loadFailed` input and a `retry` output. Failed, it draws
`dashboard.recentLoadFailed`, *Couldn't load recent transactions*, with a
*Retry* of its own where its rows or its empty state would stand: with
nothing read, *No transactions yet* is not something the page knows.
Hiding the card clears the state with its rows.

**The recent rows' first answer (`recentFirstReadOut`).** The card takes a
`loading` input too, and while it is up draws a small spinner named
*Loading recent transactions…* (`dashboard.loadingRecentTransactions`),
with those words under it, never the empty state. A failure is drawn over
it, and no rows are. The signal goes up as each read opens, on arrival, as
the card is shown again, and on its own *Retry* or the period's, and comes
down on an answer, on any error, and as the card is hidden. A read that
ends `aborted` or `permission-denied` before it answers is no failure, so
it lowers the spinner and the card says *No transactions yet*. A period
change never reopens this read: a spinner already up stays, and one that
has gone does not come back
([ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md)).

#### Failed and not read

The bills, the budgets and the goals each feed more than a card: the
weekly recap counts budgets on track and bills due, the iOS widget is
published from the budgets and the window, and AI Insights is grounded on
budgets and goals. An empty list that nobody read must not be counted as
none by any of them, so the page keeps two facts for each read:

| Fact | Signals | Up | Down |
|---|---|---|---|
| *failed* | `billsReadFailed`, `budgetsReadFailed`, `goalsReadFailed` | the read stopped, before it answered, on a failure | as each opening of the read starts, a *Retry*'s included |
| *not read* | `billsNotRead`, `budgetsNotRead`, `goalsNotRead` | the read failed before it answered and nothing has answered since | on an answer; for the bills, also once the read is no longer wanted (the card hidden and the recap off) |

The bills have a third fact, `billsFirstReadOut`: up from the opening of a
read with nothing answered yet, a hide and show included, until it answers,
ends without an answer, or is no longer wanted. The card's spinner stands on
it, and the recap reads it beside *not read*
([ADR 0282](ADR/0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md)).

The budgets have the same third fact, `budgetsFirstReadOut`: up from the
opening of the read until it answers or ends without an answer, on a
failure, a refusal or an abort alike, and down for a read reopened over an
answer or over a failure: a *Retry* of a failed read is no first read, so a
summary already written stays on the card while it is out and is not asked
for again when it fails. Budget Progress draws nothing on it, since the card is off the grid
until a budget is held. The recap and AI Insights read it, below (ADR
0309).

*Not read* stays up while a *Retry* is out. With one flag, pressing
*Retry* would bring back *Nothing scheduled* and publish an empty widget
until the read answered.

`BudgetService.budgets` and `GoalService.goals` are shared lists another
page may have filled. For those two, *not read* also needs the list to be
empty: any budget in the service's list, or any goal, is shown and
described as it is, whatever became of this page's own read.

A refusal or an `aborted` on a first load sets neither fact. **A read
reopened over *not read* that stops unanswered stands failed again,
whatever stopped it** (`stoppedFailed`): after a refusal the card keeps
its failed state and its *Retry*, where letting the read go would draw
*Nothing scheduled*, or take Budget Progress off the page, with no way
back; after a shutdown the failed state offers *Reload page*.

**Upcoming Bills** takes `loadFailed`, `loading` and `(retry)`. Failed
(`billsNotRead` and `billsReadFailed`), it draws
`dashboard.upcomingLoadFailed`, *Couldn't load upcoming bills*, with
*Retry*, in place of its rows, its empty state and its note of older
occurrences. While its first read is out, or a *Retry*, it draws a small
spinner named *Loading upcoming bills…*, with those words under it, never
the empty state. *Nothing scheduled* is drawn once a read has answered with
nothing due in the window, or a first read has ended on a refusal or an
`aborted`. A read reopened over rows already drawn keeps the rows and draws no
spinner. A `?bill` link that waited on the failed read lands once the *Retry*
is answered. Hiding the card, with the recap off, clears all three facts with
the window.

**Budget Progress** takes the same three. While the budgets are not read
the card keeps its place in `arrangedCards()`, where an empty list would
take it off the page, and draws `budget.loadFailed`, *Couldn't load
budgets*, with *Retry*, under its heading and beside *Manage*, or a small
spinner named *Loading budgets…* while a *Retry* is out. Hiding the card
does not stop the budgets read: the banner, the recap and AI Insights still
use it.

**AI Insights** takes `goalsNotRead`, `budgetsNotRead`, `canRetryLeftOut`
and `(retryLeftOut)`. It still writes its summary, over what was read, and
heads it with a note, an `app-load-failed` with the class `left-out-note`:
`ai.goalsLeftOut`, *Goals couldn't be loaded, so these insights leave them
out.*, `ai.budgetsLeftOut` or `ai.goalsAndBudgetsLeftOut`. The note's
*Retry* (`retryInsights()`) opens again every read that stopped, the goals
and the budgets the summary leaves out among them; while those are out the
sentence stays and the button does not. Nothing is said for an account that
simply has no goals, where another page had filled the list, or under three
rows. The page has no goal card, so the note is where a failed goals read
shows.

The summary's cache key carries what it leaves out (`leaves-nothing`,
`leaves-goals`, `leaves-budgets`, `leaves-goalsAndBudgets`) and a
fingerprint of each budget the prompt reads (id, category, limit, currency
and name) beside the goals' and the transactions'. A partial summary is
kept under a key of its own and never served once the missing read has
answered, even with nothing, and one written before the budgets arrived is
not served once they have.

**The summary waits for the budgets' first read to end, and is asked for
once.** The card takes `budgetsFirstReadOut` and asks for nothing while it
is up, drawing *Generating insights…* where there are rows enough for a
summary. However the read ends, the page lowers it in the same handler that
sets `budgetsNotRead`, so the one request that follows is made with the
budgets, or, after a failure, without them and under the note. It is a wait
for a read to end, never for budgets to exist: a refused read, and an
account with no budget, are summarised as before. The refresh button is not
held by it. The goals' read is not waited for ([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)). A cache hit that arrives while a generation is
in flight lowers *Generating insights…*, which the superseded run no longer does.

**The weekly recap** takes `budgetsNotRead` and `billsNotRead` and leaves
that line out while it is up, a held *Retry* included. The page binds the
second to `recapBillsNotRead`, which is up through the bills' first read
too, and the first to `recapBudgetsNotRead`, which is up through the
budgets' first read unless a budget is held from another page: until then
the recap would say that every budget is on track of budgets nobody had
read ([weekly-recap.md](weekly-recap.md), [ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)).

**The widget is told only what was read.** The publishing effect returns
early while `widgetHeld()` is true: the bills read has not answered, or
the budgets read has not and no budget is held, and that read's card is
not hidden. The hold stands from the page's opening, not from a failure:
on a cold open the period's read can answer first, and a snapshot
published then would say *no budgets* and *nothing scheduled* of lists
nobody had read. The widget keeps its last figures through a pending read,
a failure, a held *Retry* and a refusal alike. A hidden card is left out
of the snapshot whatever its read did, so it holds nothing back and leaves
the home screen at once ([widget.md](widget.md#when-it-is-written-and-deduplicated)).

**The Retry buttons.** Whichever is pressed, the period's
(`retryPeriod()`), the comparison's (`retryPreviousPeriod()`), a card's
(`retryRecent()`, `retryBills()`, `retryBudgets()`) or the AI note's
(`retryInsights()`), it opens, on new listeners, every one of the page's
reads that stands failed, the pressed button's own first; the AI note's
names no read as its own. Those reads are the period's, the period before's
with it, the recent rows', the bills', the budgets' and the goals'. Reads held stale, on this page or another, are
opened by the same press. One press so mends everything the app failed to
read, a read that is live is left alone, and the shell's *Refresh* does the
same
([page-states.md](page-states.md#retry-and-refresh-open-the-same-reads)).
Focus follows the pressed button's own read. A period reopened by another
control keeps its failed state until it lands, and a reader who is on its
*Retry* by then is handed to the chosen period: the page stays where it is
while that *Retry* is in view, and scrolls to the period where the reader had
scrolled away from it. A period change made while the period's or the
comparison's retried read is out takes that landing over.

**Focus.** *Retry* leaves the page as its read opens. While the read is
out, focus stands on the heading of what is read again; once it lands,
focus goes on, and always back to `.load-failed-landing` when the read
failed again
([ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md)):

| After | While the read is out | First choice, once it lands | Then |
|---|---|---|---|
| the period's *Retry* | the page's `h1.page-title` | a control among the totals, should they hold one | the chosen period in the selector, its picker button |
| the comparison's, under the totals | the page's `h1.page-title` | a control among the totals, should they hold one | the chosen period in the selector, its picker button |
| Recent Transactions' | the card's `h2` | the first row | the empty state's button |
| Upcoming Bills' | the card's `h2` | the first row, unless a waiting bill link is about to take focus to its own row | the empty state's button |
| Budget Progress's | the card's `h2` | *Manage* | with no budget, the card gone: the next card's menu in page order, else *Customize* |
| the AI note's | the card's title | the card's refresh button | the card's heading, while refresh is disabled over a summary being written again |

Each heading carries `tabindex="-1"`, so it takes focus from code and is no
tab stop. Both moves go through `focusWhenRendered` with `onlyIfDropped`,
so a press made where the reader held focus elsewhere moves none, and the second is made
with `held:` the hold the first one made (`holdFocusWhenRendered`).
`RETRY_HEADINGS` names a heading for each of the page's five retried
reads, four headings in all, since the comparison's read stands on the
page's `h1` as the period's does. `holdFocusOn`
arms the first move before the read opens, since a service can answer as it
is subscribed to, and `handFocusOnFrom` makes the second; the insights card
does the same for its note in `retryLeftOutReads()`. Focus the reader puts
anywhere else meanwhile stays there, another card's heading included. Focus
the reader puts on that same heading stays too, for all six holds, which
share five headings: the hold lets
go the first time focus leaves its heading, so a reader who comes back is
not moved on. The period's landing and the comparison's, the selector's
chosen button at the top of the page, is focused where it stands while the *Retry* the reader
pressed is still in view, and the page stays with them
([ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)).

The period's heading takes that focus without a scroll (`preventScroll`),
for the period's *Retry* and for the comparison's alike.
On a phone with the weekly recap drawn the page's heading stands a screen
or more above the failed state, and a scroll to it would take the spinner
out of view while the read is out. A card's heading is right above its
card and is scrolled to as any focus is. The landing after the period's
read or the comparison's, the chosen period at the top of the page, is
scrolled to as before once the *Retry* pressed is out of view.

**On a client that shut down** every new live read ends at once with
`failed-precondition` (`FirestoreService.clientGone`), which `readFailed`
passes. A period changed after a shutdown therefore shows the failed state,
not a spinner, and every failed state on the page, the note included,
offers *Reload page* in place of *Retry*; in the native app it says to
close the app and open it again, and focus that stood on the *Retry* it
takes away goes to that sentence
([page-states.md](page-states.md#a-client-that-shut-down),
[ADR 0251](ADR/0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md),
[ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md)).

The categories read has no failed state on this page.

## The Upcoming window's floor

The window is symmetric. `getUpcomingSchedule(14)` walks each active rule
from 14 whole local days behind today to the end of the fourteenth day
ahead ([recurring.md](recurring.md)). Days already past are grouped and
listed like any other — a rule a few days overdue is the failed-catch-up
case this card exists to surface — but a rule dormant since long before
that floor no longer arrives as one row per day from then to the horizon,
burying everything genuinely upcoming underneath it.

What the floor left behind is counted rather than collected, by the same
walk that builds the list, and named in a single line underneath it:
*"3 older occurrences are overdue and not shown"*
(`dashboard.upcomingOlderHidden`). The line also stands beside the empty
state, since a rule can be entirely behind the floor. The count is exact,
not capped — stopping the walk at some number would leave that rule's
pointer short of the floor, and its in-window occurrences would be the
price.

The card's net folds only the occurrences it shows.

## The preference, the resolver and the service

### What is stored

`preferences.dashboardLayout?: StoredDashboardLayout` — `{ order?:
string[]; hidden?: string[] }` — on the user document. The ids are raw
strings, because a card a later build adds must survive a write from this
one. Either field may be absent: no `order` is the default order
(`DASHBOARD_CARD_IDS`), no `hidden` hides nothing, and no key at all is
both.

### What renders: the resolver

`effectiveDashboardLayout(prefs)` turns the stored value into a
`DashboardLayout` — `{ order: DashboardCardId[]; hidden: DashboardCardId[] }`
— and is tolerant on every read:

- an id it does not recognize, or a repeat, is dropped;
- a known id missing from the stored order is appended after the stored
  ones, in default order (`resolveDashboardOrder`), so an account that
  saved before a card existed still sees it the day it ships;
- a value that is not an array reads as absent.

It filters for rendering only. Its result is never written back as it
stands, because it has already dropped every id this build does not know.

### What is written: `layoutWrite`

`layoutWrite(raw, next, touched)` (`dashboard-layout.utils.ts`, pure) is
the smallest write that stores a change. `raw` is the stored value as this
session last read it, `next` the resolved layout to store, and `touched`
the fields the change touched. It returns, per field, `{ set: string[] }`,
`{ delete: true }` or nothing — or, over a stored value that is not a map,
the whole key.

| Case | What is sent |
|---|---|
| A field the change did not touch | Nothing, unless a row below deletes it; it is judged from `raw` alone, never from `next` |
| `hidden`, touched | The stored ids that are unknown or still hidden, then the newly hidden ids |
| `order`, touched | `next.order`, with each stored unknown id put back after the id stored before it (one stored first stays first) |
| An empty `hidden` (or one that is not an array), touched or not | A delete |
| An `order` with no unknown id that resolves to the default (the default itself, a prefix of it, or not an array), touched or not | A delete |
| A touched field that ends where it started | Nothing |
| A stored value that is not a map (null, a string, an array, a class instance) | The whole key, leaving out a default order and an empty `hidden` |

A field written is cleaned of anything that is not a string id, and of
repeats. An absent `dashboardLayout` takes the field path, because the
Firestore SDK creates the parent map for a nested path.

The per-field writes go through `AuthService.updatePreferenceFields(key,
fields)`: one `updateDoc` with `preferences.dashboardLayout.<field>` set,
or `deleteField()` for a delete. The whole-key fallback goes through
`updateUserPreferences({ dashboardLayout })`. No rule changed for either:
`firestore.rules` checks only that `preferences` is a map.

### Who writes: `DashboardLayoutService`

`DashboardLayoutService` (`features/dashboard/dashboard-layout.service.ts`,
root) is the only thing that changes the arrangement. The editor and the
card menus both call it.

- **`layout`** is what both render: a `linkedSignal` over the account's
  resolved layout, compared by structure, and held while a save is out, so
  a change shows at once and an unrelated preference write cannot roll it
  back on screen.
- **`hide`, `show`, `moveVisible`, `setOrder`, `reset`.** Each shows its
  change at once and returns the promise of the save run it joined. A call
  that changes nothing gets the current run's promise, or a resolved one.
- **One save at a time.** A change made while a write is out adds its field
  to a queue, and the next write sends every queued field together, judged
  against the stored value as the run's earlier writes left it.
- **A failure** ends the run. The changes queued behind the failed write are
  dropped, the layout falls back to the account's once, one snackbar says so
  (*Couldn't save the dashboard layout*, `settings.dashboardLayoutSaveFailed`),
  and every caller's promise rejects. A caller that ignores the rejection
  reaches neither the unhandled-rejection report nor the global error
  handler.
- **A change of account.** The service is root, and signing out and in
  again on the page does not reload it. A write still out when the account
  changes settles only once its own account is signed in again, so the hold
  and the run belong to the account they were made for. A generation that
  moves on with each change of account, read whenever the layout is,
  decides it:
  - the next account's layout shows at once;
  - its first change drops whatever the previous account had queued, unsent,
    and starts a run of its own;
  - a write of the previous account's that settles late sends nothing more,
    and leaves the next account's run alone.

Every profile and preference writer (the five that go through
`writeAndMerge`), `updatePreferenceFields` among them, merges its change
into the `currentUser` signal as it stands once its write lands, and leaves
the signal alone when the session ended or moved to another account
meanwhile. So a theme switch sent while a hide is out cannot put the hidden
card back when it lands.

### Reset

**Reset deletes the key** (`clearUserPreferences(['dashboardLayout'])`)
rather than writing today's default back over it, so a reset account
follows whatever a later build defaults five cards to. A queued field
change is superseded by it, and a change made after it is written on top.
The editor's **Reset** is enabled while either field is stored.

## The desktop areas rule, with a worked example

`dashboardGridAreas(cards)` (`dashboard-layout.utils.ts`) turns the account's
order into `grid-template-areas`, bound as the `--dashboard-areas` custom
property and read by the desktop breakpoint's stylesheet only — mobile has
no named areas at all and simply stacks the DOM order in one column.

`DASHBOARD_MAIN_COLUMN = ['chart', 'insights']` decides the split: main
column cards keep their relative order from the arrangement, everything else
falls into the rail, and each main row pairs with the rail row at the same
index. **The shorter column repeats its last card down the rows it does not
have of its own**, so the longer column is never asked to span an area the
DOM has no element for.

**Default order** (`recent, upcoming, chart, insights, budgets`, nothing
hidden) — main is `[chart, insights]`, rail is `[recent, upcoming,
budgets]`:

```
'chart    recent'
'insights upcoming'
'insights budgets'
```

This is the layout the page has always had, reproduced exactly — hand-verified
against a running build (journey 24 in [e2e.md](e2e.md)).

**A shorter rail** — order `chart, recent, insights`, `upcoming` and
`budgets` hidden — main is `[chart, insights]`, rail is `[recent]` alone:

```
'chart    recent'
'insights recent'
```

Row count is `max(2, 1) = 2`; the rail has no second card of its own, so its
one card (`recent`) is repeated into the row the main column still has,
which is what visually stretches a lone rail card down beside two stacked
main-column ones rather than leaving that cell blank.

## The editor, and its keyboard path

`DashboardLayoutSettingsComponent`, a third `mat-expansion` panel on the
Settings page beside Profile/Preferences and Categories, opened by the same
`?panel=` convention Categories already used: `?panel=dashboard` opens it on
arrival, and Settings follows the parameter while it is open. A change to
`dashboard` or `categories`, as Back and Forward make one, opens that panel
and closes Preferences, unless `?section=security-activity` holds
Preferences open. The panel's open state, `dashboardExpanded`, is a signal
bound both ways, so a panel closed by hand is known, and the parameter stays
in the address ([ADR 0298](ADR/0298-three-small-holds.md)). The dashboard's own
**Customize dashboard** link is exactly that URL; a dialog was considered
and rejected — see ADR 0132. The dashboard reads two query parameters of its
own, `?bill` and `?recap`, which a notification's tap opens; see
[Links from a notification](#links-from-a-notification-bill-and-recap).

Every change writes immediately; there is no Save. The rows are the
service's held layout, so a slower write settling after a faster one cannot
roll the visible rows back to what it was asked to change. A failed save
reverts the rows once, to the account's layout, and — for a toggle
specifically — the editor walks the switch's own
`MatSlideToggleChange['source']` back to the correct `checked` state by
hand, because a rejection can land before change detection paints the
optimistic value and the toggle's binding then has nothing to move. Every
card is a row here, so the editor's moves step over the whole order.

**Pointer**: a drag handle (`cdkDragHandle`) reorders the whole list.

**Keyboard**: **Move up** / **Move down** per row — "the keyboard path the
drag handle does not offer," in the component's own words. Each move:

- disables at either end of the list (first row's **Move up**, last row's
  **Move down**);
- announces through `AnnouncerService`: *{card} moved to position {position}
  of {total}* — in `'replace'` mode, since a position is current state and the
  next press makes it stale, so a run of presses is not heard as a backlog of
  positions already passed;
- moves focus to the row's *other* button once the pressed one becomes
  disabled by the move — a disabled button drops focus, and the row's
  surviving control is what takes it, through the shared
  `focusWhenRendered` (`shared/utils/focus-when-rendered.ts`), which waits
  for the render, stands down once the component has gone, and drops the
  repeats of an Enter or Space held through the hand-off, so a held Enter on
  **Move down** moves the card one row
  ([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).

That first announcement is optimistic — it names the position the move
asked for, before the write behind it has settled. **A write that fails
announces a second time**, once the rows fall back to the account's
last-known order: *"Couldn't save. {card} is back at position {position} of
{total}"*, read right after the existing error notification. It leads with
the failed save, an event, so it queues rather than replacing. Without it, a
screen-reader user had already been told where the card landed and had no
way to learn that it had not.

Each `mat-slide-toggle` shows no words of its own, so it is named by
`aria-labelledby` pointing at the row's own visible title span, never a
bound `aria-label`: the inner `button[role=switch]` takes its name from the
referenced element, and `[attr.aria-label]` would stay on the host instead.
A switch that shows words beside it is named by those words, as the
Settings page's four are, each in a group its section names
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md));
an `aria-labelledby` there would hand the switch the section's title in
place of its words.

## Links from a notification: `?bill` and `?recap`

A reminder's tap opens `/dashboard?bill={rule id}`, and the recap's Monday
nudge `/dashboard?recap={week key}` ([reminders.md](reminders.md#where-a-tap-lands)).
Why each notification carries a route is in
[ADR 0167](ADR/0167-a-notification-carries-its-route-and-a-tap-lands-on-it-and-the-recap-nudge-needs-a-week-with-news.md).

The page subscribes to `queryParamMap` rather than reading the snapshot, so a
second tap while it is open is seen. Each parameter names something to do
once, so the page takes both off the URL as it reads them, with
`replaceUrl`, in the shape
[ADR 0082](ADR/0082-one-shot-query-params-leave-the-url-once-consumed.md)
gave the transactions page. The stripped URL comes back through the same
subscription and does nothing.

**The arrival.** A move to the dashboard says its name and focuses its
heading, as a move to any page does ([accessibility.md](accessibility.md)).
A followed `?bill` link claims that arrival (`PageArrivalService.claim()`),
so the heading does not take focus from the bill row; the claim is made only
when the dashboard keeps the link, not when it sends the reader to
`/budgets?tab=recurring` for a hidden Upcoming Bills. A `?recap` link makes
no claim: the heading takes focus first, and the recap takes it from the
heading once it has loaded and shows, unless the reader has moved focus by
then ([below](#links-from-a-notification-bill-and-recap)); when it does not
show (another week, the recap switched off, a failed load), the heading
keeps it. Pinned in
`dashboard.component.spec.ts`, *the page's arrival*.

**`?bill`**

1. **Upcoming Bills hidden.** The page goes to `/budgets?tab=recurring` and,
   once that page is open, announces `dashboard.billLinkCardHidden`
   (*Upcoming Bills is hidden on the dashboard, so here are your recurring
   transactions instead.*).
2. **Otherwise it waits for the upcoming listener's first emission**, since
   the signal's initial empty schedule would answer "absent" for every rule,
   and then binds the rule to `app-upcoming-bills`' `focusRuleId`. A
   listener that fails before it emits leaves the link waiting: nothing is
   focused, nothing is asked of the server and the page goes nowhere
   ([When a read fails](#when-a-read-fails)).
3. **The card answers.** Every bill row carries `data-rule-id`, `data-day`
   and `tabindex="-1"`, so it can be focused by script and never by Tab. The
   card picks the rule's day nearest today, a tie going to the later day,
   scrolls that row to the middle of the view (smoothly, or at once under
   reduced motion), focuses it, and marks it for two seconds with a 3 px
   `--color-primary` edge at its inline start. It answers `focused`, or
   `absent` when no row names the rule.
4. **An "absent" is asked of the server before the page acts on it.** The
   card answers from whatever the listener holds, and its first emission can
   be this device's cache from before the rule was made or moved into the
   fortnight. `RecurringService.getUpcomingScheduleFromServer` walks the
   rules the server holds over the fortnight from the moment it is asked
   ([one-shot-reads.md](one-shot-reads.md)). The listener walks its own
   fortnight only when it emits, and it emits only when a rule changes, so on
   a page open since an earlier day the two windows differ. When the server
   lists the rule, the page asks the card again at once if the listener
   already has it. Otherwise it re-opens the listener, whose first emission
   walks the fortnight from today over the cache the read has just
   refreshed, and asks the card then. A second "absent" for that rule is
   final. An answer that comes back after a later link (a bill or a recap)
   has been followed is dropped, so it neither sends the user away from that
   link nor moves focus off it.
5. **No row, then.** A rule due past the fortnight, already posted or
   deleted, an unanswered read (offline, say), or a second "absent" goes to
   `/budgets?tab=recurring`, which lists every rule that still exists, and
   once that page is open announces `dashboard.billLinkNotUpcoming` (*That
   bill isn't in Upcoming Bills right now, so here are your recurring
   transactions instead.*).

Both redirects replace the history entry, so Back from the rules goes to
wherever the user was before the link, not to the link and straight back. A
focused row is not announced: moving focus to it is what has a screen reader
read it.

Both sentences are said once the rules page is open, never before the
navigation lands. `AnnouncerService` places messages in the order it gets them,
and on a cold start the budgets chunk is fetched while the navigation is
pending: the recap's composition lands in that window and queues its own
sentence. Said first, the reason would be placed ahead of it and the live
region would end on the recap's stale sentence. After the landing the
dashboard and its cards are gone, so nothing on them can follow the reason.
A navigation that did not land (a newer one superseded it, or a guard
refused it) resolves `false` and says nothing, since the reason would
describe a page the user is not on; one a guard redirected resolves with the
redirect's outcome.

**`?recap`**

The page awaits `WeeklyRecapService.load()`, the same single-flight load the
recap card makes. When the card's `weekKey()` is the linked week and the
recap is `visible()`, the page focuses `app-weekly-recap`'s region after the
next render; the region carries `tabindex="-1"` for it. A link to another
week, or to a week with nothing to say, is only taken off the URL
([weekly-recap.md](weekly-recap.md#the-monday-nudge)).

The recap takes focus only if the reader has not moved it since the link was
followed. `followLink` reads where focus stands before the load
(`heldOnPage()`), and the landing takes it from that control, or from the
page's heading where focus stood nowhere on the page, or from the document.
Anywhere else the reader has put it during the load, it stays. Pinned in
`dashboard.component.spec.ts`, *from where focus stood when the link was
followed*
([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

## The card menu

`DashboardCardMenuComponent` (`features/dashboard/dashboard-card-menu/`) is
each card's own menu: **Hide**, **Move up** and **Move down**
(`dashboard.cardMenuHide`, `dashboard.cardMenuMoveUp`,
`dashboard.cardMenuMoveDown`). Showing a hidden card again stays in the
editor, since a hidden card has nowhere to carry a menu.

**Where it sits.** The dashboard projects one menu into each card's header
through a `[card-actions]` content slot, last in the header, so
`.dashboard-grid > *` stay the five card hosts the desktop areas place. The
trigger is a `more_vert` icon button, `.card-menu-trigger`.

**Its name.** *More actions for Recent Transactions*: `common.moreActionsFor`
with the card's title from `CARD_TITLE_KEYS`, the keys the editor's rows
use, so a list of buttons tells the five menus apart. Material adds
`aria-haspopup="menu"`.

**Its target.** 40 × 40 px, whatever density the theme moves to
(`--mat-icon-button-state-layer-size: 40px`). The host is pulled 8 px into
the header's padding, so the glyph rather than the box lines up with the
card's content edge.

**What a move counts over.** Every menu takes `[visible]`, the dashboard's
`menuCardsFor(card)`. That starts from `menuCards()`: the rendered cards
(`arrangedCards()`) minus an AI Insights card with no provider, which
renders nothing and carries no menu. From 1024 px, where the grid draws two
columns, it keeps only the card's own column: Spending by Category and AI
Insights in the main one (`DASHBOARD_MAIN_COLUMN`), the other three in the
rail. Below that width it is the whole list. A move steps the card past the
next one in that list (`moveVisible`), over any card between them that
renders nothing — a hidden card, Budget Progress with no active budget, AI
Insights with no provider, or on desktop a card of the other column — so
every press changes what is seen, and only the moved card changes place in
the stored order. **Move up** is disabled on the first card of the list and
**Move down** on the last. The position is announced over the same list,
in `'replace'` mode, with the editor's sentence: *"{card} moved to position
{position} of {total}"* (`settings.dashboardCardMoved`).

**A hide** is announced, queued: *"{card} hidden. Show it again from
Customize dashboard."* (`dashboard.cardHidden`).

**Focus.**

- After a move, focus stays on the moved card's trigger. The grid reorders
  its cards by moving their hosts, and a moved element loses focus, so the
  menu hands focus back to its trigger through the app's one
  `focusWhenRendered` once the move has rendered.
- After a hide, the menu has gone with its card, so the dashboard decides:
  `focusAfterHide(card)` hands focus, through `focusWhenRendered` with the
  landings listed at the call, to the trigger of the next card with a menu in
  page order, the focus order at every width, even where that card is drawn
  in the other column. Past the last, it focuses **Customize dashboard**:
  the link under the grid, or the empty state's once no card is left.
- Either way, the repeats of an Enter held through the hand-off press nothing
  where focus lands until the key comes up, so a held key cannot reopen the
  menu and press its first entry again; nor can it press the weekly recap a
  `?recap` link focuses
  ([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).
  `dashboard.component.spec.ts` holds each: *cancels a held Enter's repeats
  on the moved card's trigger*, *… on the next card's trigger after a hide*,
  *… on the customize link after hiding the last card* and *… on the recap
  it focused*.

**A failed save** falls back once and the service's snackbar says so. Both
of the menu's announcements were made before the save settled, so the menu
corrects them, queued after the snackbar. The save fails as a whole, though
an earlier write of it may have landed, so each correction says only what
the fallback undid:

- **A move** gets the editor's *"Couldn't save. {card} is back at position
  {position} of {total}"* (`settings.dashboardCardMoveReverted`). It waits
  for the fallback to render, so it counts over the cards back on the page,
  including one a hide in the same save had taken away. It is said once
  however many presses joined the save, and not at all when the card stands
  where it was said to be.
- **A hide** gets *"Couldn't save. {card} is back on the dashboard."*
  (`dashboard.cardHideReverted`), but only when the fallback shows the card.
  The hide's menu has gone with its card by then; the announcer outlives
  it.

**In the rail.** At 1024 px the desktop rail is about 229 px wide, and
there a rail card's actions take a row below its title.

- Recent Transactions and Upcoming Bills group **View All** and the trigger
  in one unbreakable `.header-actions` row. The title's flex basis is its
  whole width (`flex: 1 1 auto`), so when title and actions do not fit on
  one line, the actions drop to the row below rather than the title
  breaking to keep them beside it. The title wraps only when it alone is
  wider than the card.
- Budget Progress does the same with **Manage**, through Material's card
  header.
- Spending by Category, in the desktop main column, keeps the trigger at
  the end of the title's row and wraps the title beside it.
- AI Insights groups the trigger with its refresh button.

A header row with the 40 px trigger is about 13 px taller than one without.
The Recent Transactions and Upcoming Bills specs sweep 200–420 px in
Verdana: "never breaks the title to keep the actions beside it, at any rail
width".

## Card titles and View All

**Every card's title is an `h2`**, one level under the page's `h1`, so a
reader who moves by headings finds each card: Recent Transactions, Upcoming
Bills, Spending by Category and the weekly recap (whose `id` its region's
`aria-labelledby` still reads) moved up from `h3`, AI Insights' title is an
`h2` where it was a `span`, and Budget Progress's is `<h2 mat-card-title>`.
Upcoming Bills' day headers are `h3`, and an empty state inside a card stays
an `h3`, under its card's title. The smoke walkthrough runs axe's
`heading-order` once per page, and fails a page whose headings skip a level
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).
The model's own headings sit under AI Insights' title: `formatMarkdown`
holds them under the `h2` through `holdHeadingsUnder(html, 2)`, on both of
its render paths, so the summary's sections read as `h3`s, each keeping the
look of the level it was written at
([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)).

**The dashboard has one card-title look**: `--text-lg`, weight 600, a line
one and a half times its size, normal tracking, no capitals, in
`--text-primary`. Budget Progress's title wears it from its own stylesheet's
`.mat-mdc-card-title` rule; it read 16px / 400 in the app before, beside the
others' 18px / 600. The rule names Material's class, not the element, so it
holds whichever tag carries the title, and with the component's attribute it
outranks Material's. AI Insights' title, the summary's `.title`, gave up its
eyebrow (`--text-sm`, upper case and spaced, in `--color-primary-text`) and
takes the same look; so does the Insights tab's narrative, its
`.mat-mdc-card-title`. Their glyphs keep their colours, and the
`auto_awesome` glyph, the gradient and the 1px border still mark both cards
as a model's (ADR 0202).

**Every card is padded and rounded alike.** Budget Progress's sheet pads its
header 16px 16px 12px (14px 14px 10px at 480px and under) and its content
Material's 0 16px 16px (14px sides at 480px and under). Its corner is
`--radius-card`, 16px, which every `mat-card` takes from Material's
container-shape tokens with no rule of its own
([ADR 0264](ADR/0264-every-card-draws-one-corner-carried-by-one-token.md));
`!rounded-xl` once gave it 12px. The rules are in the sheet, not utilities, since
`material:check` fails a card part whose utility Material's card sheet
overrides ([performance.md](performance.md#what-a-component-declares)).

**A total names its currency where its own symbol does not.** The code
stands beside the label only where the figure carries a bare sign, *$* or
*¥* say, and not where the figure reads *US$* or *CHF*
([locale-formatting.md](locale-formatting.md#in-templates),
[ADR 0283](ADR/0283-the-currencys-code-goes-where-the-figures-own-symbol-tells-it-apart.md)).

**The three totals are cards like the rest.** The stat card's root is a
`mat-card` (`<mat-card class="stat-card">`), laid out as a row, with the
16px corner of `--radius-card` that every card draws, and Material's fill,
border and shadow: no border, and Material's
level-1 shadow to tell it from the page. Every stat card takes it, through
the stat card's eleven uses in the templates: the dashboard's three totals,
which the household overview renders as well, and eight on Reports, one of
them inside each insight card. That one is a card inside a card, and draws
the tighter 12px of `--radius-md`, by
`:host-context(.mat-mdc-card) .stat-card` in the stat card's stylesheet. The totals used to draw
their own `--surface-card` fill and a 12px corner, and the shared
`.elevation-card` class gave them a 1px border, beside content cards in
Material's fill with a 16px corner and no border; that class is gone from
`src/styles.scss` and from every template ([ADR 0245](ADR/0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md)). Under high
contrast every elevated card, the totals among them, draws a 1px edge in
`--border-primary` through Material's own `::after` border, at least 3:1 on
its fill and on the page, and no box moves; AI Insights draws its own
border and opts out of that edge, so it shows one ([ADR 0246](ADR/0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md),
[accessibility.md](accessibility.md#high-contrast-is-not-a-second-theme)).
`stat-card.component.spec.ts`, *StatCardComponent as a card among the
content cards*, holds the root to a `mat-card` and its fill, border, shadow
and radius to a bare card's beside it, in the four palettes and in both
sheet orders.

**A figure that did not move says *No change*.** The chip beside a total
draws an arrow and the change's size, in the good colour or the bad. For a
change of 0.0%, to the tenth the chip states, it draws neither the arrow nor
the figure and takes no side: it reads `common.noChange` (*No change*,
ja *変化なし*, tc *沒有變化*) in `--text-secondary`, over the same *vs
previous period*, and a screen reader hears the same words. It was drawn as
a rise, *↑ 0.0%*, green for income and red for expenses. Every stat card with
a chip takes it; `stat-card.component.spec.ts` holds it. Reports' *Monthly
Details* takes the same rule, from the same `roundsToNoChange`
(`percent-change.utils.ts`): the change beside a month's income and its
expenses, the *Trend* cell and the change on the year before each read *No
change* in `--text-secondary`, with no arrow, no percent and no side taken.
A month that matched the one before drew a rise beside both figures and a
trend going up, the expenses' and the trend in red.
`monthly-comparison.component.spec.ts`, *a month that did not change*, holds
it.

**The two View All links name their card.** Each shows *View All* and is
named `dashboard.viewAllNamed` with the card's title: *View All Recent
Transactions* and *View All Upcoming Bills*, ja *{{name}}をすべて表示*, tc
*查看全部{{name}}*, so a list of links tells them apart and the shown words
stay whole inside each name
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
Each is a 40 px target (`min-height: 40px` on `.view-all-link`), its words
centred where they were; the link was 68 × 21 before, and the header row was
already that tall for the card's menu
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
Each card's spec holds both, in its cases *names View All by the card's
title in* en, ja and tc, and *gives View All a 40px target, clear of the
menu beside it, its focus outline inside the card*.

**Manage looks like View All.** `src/theme/_card-link.scss` holds one mixin,
`view-all-link`, which Budget Progress, Recent Transactions and Upcoming
Bills include. Budget Progress's **Manage** is `a.view-all-link` with a
`chevron_right`, no longer a Material text button: `--color-accent`, 14px at
500, a 40px row as its target, since its words are a 21px line and the link
was no taller, and an 18px chevron sized by `font-size: var(--text-lg)` in a
box of `1em`, since a type utility would also bring a line height taller than
the font size and drop the glyph low. Hovered, the link moves a quarter of
the way toward the text colour (`color-mix`), darker in light and lighter in
dark, so the hover reads stronger in either theme; `--color-accent-light`,
the lighter step, is under 3:1 on the light card. `MatButtonModule` left
Budget Progress with it (ADR 0202). Budget Progress's spec holds *gives
Manage the look of the other cards' View All*, and the other two cards'
*draws View All in the dashboard's page-link look: --text-sm at 500, a 40px
row, a --text-lg chevron*.

## What a hidden card skips

Hiding a card removes its component; nothing is hidden with CSS. The
dashboard reads the service's held layout, so a hidden card leaves the page,
and its listener closes, before the write behind it lands. What else each
card skips:

- **Recent Transactions**: its listener, which closes, and its rows,
  which are cleared. Shown again, it opens a new listener and shows its
  empty state until the first snapshot arrives.
- **Upcoming Bills**: the same, unless the weekly recap is on, since its
  bills line reads the same window. The widget leaves *Next scheduled* out
  ([widget.md](widget.md)).
- **Budget Progress**: nothing. The budgets stream stays open for the
  banner, the recap, AI Insights and the reminder sweep. The widget leaves
  *Top budget* out.
- **Spending by Category**: nothing to skip; it has no listener of its own.
- **AI Insights**: the trailing-window `getExpensesInRange` query that
  grounds its anomaly baseline, but only on a RAG tier that runs one at all
  (`standard` or `deep`, whose `baselineWindowMonths` is non-zero); `off`
  and `light` skip that query whether or not the card is shown.

## Verifying it

Journeys 24–26 in [e2e.md](e2e.md):

- **24** — the account's arrangement: one DOM order painting as the computed
  desktop grid areas above and as a single phone column, with no divergence.
- **25** — the editor: hiding a card and confirming it composed nothing,
  a keyboard move with its announcement and focus landing, a real reload
  holding the write, and Reset deleting the preference rather than freezing
  a default.
- **26** — the editor at phone width and in both themes.

Journey 25 carries this feature's one authorised write —
`preferences.dashboardLayout` — restored before the run ends; see
[e2e.md's permitted-writes table](e2e.md#what-a-run-may-touch).

Against the emulators, `dashboard-layout.smoke.spec.ts` follows a bill link
to its focused row ("focuses the rule on the Upcoming card, and takes the
link off the URL"), to the recurring rules with Upcoming hidden ("opens the
recurring rules while Upcoming is hidden"), and to them for a rule the
server does not list ("opens the recurring rules for a rule the server does
not list in the fortnight"). It stores an editor toggle as the `hidden`
field alone ("saves an editor toggle as the hidden field alone"), counts
the listeners with Recent Transactions, Upcoming Bills and Budget Progress
hidden ("opens no recent or upcoming listener for hidden cards, and one
budgets listener for the banner"), and hides a card from its menu and finds
it hidden in the editor ("hides a card from the dashboard's own menu, and
the editor shows it hidden").
`auth.service.smoke.spec.ts` covers the nested writes themselves, including
the parent map the SDK creates and a nested write over a stored value that
is not a map.

A failing read has an emulator case of its own:
`dashboard-shutdown.smoke.spec.ts`, *keeps every card and says nothing to
the global handler when its Firestore shuts down*, opens the real route on a
client the case owns, with focus on a row of Recent Transactions, terminates
the client and waits until a listener of its own hears `aborted`. Budget
Progress, the chart's legend, the summary's deltas, Recent Transactions,
Upcoming and the insights card read the same before and after, nothing is
announced, focus stays where it was, and nothing reaches the
`ErrorHandler`, `NgZone.onError` or `console.error` beyond the SDK's own
transport lines. Its `afterEach` deletes the client, since a terminated
client takes no further call and the emulators hold six connections per
origin (ADR 0204). `dashboard.component.spec.ts`'s describe *a live read that
fails* holds the page's own two reads, budgets and the recent rows, with
`unavailable`, `aborted` and `permission-denied`, delivered inside the
Angular zone as AngularFire delivers them: nothing reaches `NgZone.onError`,
the `ErrorHandler` double or `console.error`, and the card's last value is
still shown; the services' specs hold their own quiet end. Its bill cases
hold a waiting `?bill` link unanswered after the upcoming read ends before
its first emission, and answered from the window shown after one that
painted first, and its period cases hold the comparison and the baseline
kept or cleared as [When a read fails](#when-a-read-fails) says. In the
browser, journey 123 in [e2e.md](e2e.md) ends by deleting the app's
IndexedDB under `/dashboard`; run on 2026-11-19, it printed no
`[GlobalErrorHandler]` line and showed no error notice, and the cards kept
what they showed. Journey 130 drove the same shutdown on 2026-11-25, after
the period reads learnt to keep what they showed.

A read that fails before it answers is held by `failed-reads.spec.ts`,
*under the dashboard*: the failed state where the totals stood with no
zero, silence over `aborted` and `permission-denied`, the totals kept
after an answer, the next period's failure not drawn over the period
left, and each *Retry* with where focus stands while its read is out and
where it goes after, the Recent Transactions card's own among them (*stands
focus on its heading, no tab stop, while the retried read is out, and hands
it on once the read answers*). Seven describes under it hold the
rest: *in its Upcoming Bills card (#637)* and *in its Budget Progress
card (#637)*, each in en, ja and tc with the spinner under a held
*Retry*, the refused and the shut-down *Retry* and a hidden card; *on the
period's Retry (#637)*; *in what it tells the weekly recap (#637)*; *in
what it publishes to the widget (#637)*, from a cold open to a mend; *in
its AI Insights card (#637)*; and *in what it tells of the goals read
(#637)*
([testing.md](testing.md#a-read-that-fails-at-its-listener)).
`dashboard.component.spec.ts` holds the bills' first read, under *Upcoming
Bills until its first answer (real card and recap)*, and `app.smoke.spec.ts`
on the emulators, the rules held back by hand. The recent rows' first read
is held in the first of the two, under *Recent Transactions until its first
answer (real card)*. The cards'
own specs hold the inputs: `recent-transactions.component.spec.ts`'s *while
its read is out*, *a read of the rules that failed*, *a read of
the budgets that failed*, and `ai-summary.component.spec.ts`'s *what the
summary leaves out (#637)* and *cacheKey, over what the summary leaves
out (#637)*. `dashboard.component.spec.ts` holds *keeps the comparison of
a read that answered whatever error then reaches it, a late failure being
held under the stale mark*. On the emulators `failed-reads.smoke.spec.ts`
reads the page on a terminated client, with no summary of zeros, chart or
insights, and with *Reload page* where *Retry* stood. In the browser,
journey 142 in [e2e.md](e2e.md) read the period's and the recent card's
failed states and both *Retry* buttons on 2026-12-06; journeys 181, 182
and 186 are this page's for the cards, a client that shut down and rows
that went stale.

## Known gaps

- **Offline, an unsaved change is held in memory rather than by Firestore.**
  The layout service saves one write at a time, waiting for each before
  sending the next. Offline that first write never settles (the local cache
  neither resolves nor rejects it), so the page and the editor keep showing
  what you chose, later changes from either wait in memory for one next
  write, and nothing reports an error — Reset even stays enabled after an
  offline reset. Reconnecting sorts it out; closing the app while still
  offline loses those changes. See
  [ADR 0132](ADR/0132-the-dashboard-is-arranged-by-the-account-and-a-hidden-card-composes-nothing.md).
- **AI Insights with no provider has no menu.** The card renders nothing
  without a provider, so there is no header to carry one. It can be hidden
  or moved only from the editor, and a move from another card's menu steps
  over it.
- **A card moved and then hidden in one failed save is not placed again in
  words.** Its menu has gone with it, so only the hide's correction says
  that it is back, not where.
- **A needless field is deleted from this session's view.** Nothing listens
  on the user document, so a session's copy of the account is the profile
  read when the session began, plus its own writes. A change that finds that
  copy's `order` resolving to the default deletes `order`, even when the
  change never touched it, and a custom order another device has stored
  since goes with it. An empty `hidden`, which builds before this one
  stored, is deleted the same way, along with any card another device has
  hidden since. Pinned by `dashboard-layout.utils.spec.ts` "is deleted from
  this session's view, whatever the server now holds"; see
  [ADR 0166](ADR/0166-a-hidden-card-closes-what-nothing-else-reads-the-layout-stores-only-what-changed-and-each-card-has-a-menu.md).
- **A field this session changes is written whole from its copy.** Another
  device's change to that same field since this session began is
  overwritten. The other field is left alone.
- **A build from before this one still writes the whole layout.** A device
  still running one writes the whole key on its next change, from its
  resolved layout: it pins the order again and drops any id it does not
  know.
- **The older-occurrence count is per window, not per rule.** One figure
  covers everything behind the floor, so the card cannot say which rule
  stalled — and the walk producing it re-runs on every emission of the
  schedule listener, not only when the window itself moves.
- **A read that stops after it answered is said in the shell, not on the
  card.** The cards keep what they last showed, and one line above the
  page says some of it may be out of date; it does not say which card. A
  refusal or an abort still says nothing
  ([page-states.md](page-states.md#stale)).
- **The goals fingerprint can still cost one AI generation on a cold
  load,** when the period's rows and the budgets arrive before the goals: a
  summary is written, and written again once they arrive. The budgets' read
  is waited for and the goals' is not.
- **A refused first budgets read puts the recap's line back,** saying every
  budget is on track of budgets that were not read, by the rule that a
  refusal on a first load is no failure.
- **Nothing is drawn while the comparison's *Retry* is out.** The line
  leaves and the totals stand without a comparison until the read lands;
  focus is on the page's heading meanwhile.
- **A refused read of the recent rows reads as an account with no
  transaction,** after a *Retry* too: the bills, the budgets and the goals
  stand failed again there, and the recent read has no such rule
  ([ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md)).
- **A previous period's read that is refused before it answers still
  leaves the comparison out without a word,** as does one that never
  answers at all. Only a failure draws the line.
- **After Firestore has shut down, only a reload mends the page.** Every
  failed state offers one. Cards that still show what they had offer
  nothing until a read of theirs is asked for again (ADR 0251).
- **A refusal under the open page is driven for a sign-out only.**
  `dashboard-shutdown.smoke.spec.ts` shuts Firestore down, and in a second
  case ends the session on the SDK under the page: every listener is
  refused `permission-denied`, every card keeps what it showed, its rows
  among them, and no notice, stale line or failed state is drawn
  ([ADR 0312](ADR/0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md)).
  Every code other than those two is held over fakes in the unit specs
  (ADR 0204).
