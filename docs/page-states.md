# Page states: loading, empty, failed, stale, offline and nothing to act on

A page that reads data is in one of four states while it has no rows to
show: it is still loading, the read answered with nothing, the read failed,
or the read never mattered because the action it feeds has nothing to act
on. Around all of them the shell says when the app is offline, and when
rows a page does show have stopped updating. Each state has one component
or one pattern, one set of words and one rule for when it shows, so a
failed read never looks like an empty account, an empty account is never
told to adjust its filters, and rows that went stale do not read as live.

Why each rule is the rule, and what was turned down, is in eleven records:
[ADR 0214](ADR/0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)
(failed reads and a client that shut down),
[ADR 0215](ADR/0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md)
(offline and a save that waits),
[ADR 0216](ADR/0216-an-empty-state-is-a-sentence-case-title-one-sentence-and-a-button-and-a-new-account-is-not-told-to-adjust-filters-or-welcomed-back.md)
(empty and loading states) and
[ADR 0217](ADR/0217-an-action-with-nothing-to-act-on-is-disabled-with-its-reason-and-delete-all-stays-for-a-household-member.md)
(actions at zero),
[ADR 0251](ADR/0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md)
(a reload in every failed state once the client has shut down),
[ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)
(the stale mark),
[ADR 0253](ADR/0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md)
(the dashboard's cards, Forecast's loading state and Monthly's comparison),
[ADR 0254](ADR/0254-the-shell-promises-a-saved-change-only-where-one-can-be-saved.md)
(the offline line on a page that saves nothing offline),
[ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md)
(focus while a retried read is out on the dashboard, and Recent
Transactions' loading state),
[ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md)
(focus when a control leaves by itself) and
[ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)
(focus after the comparison's, the totals' and the list's edge rows'
*Retry*). How a live read
ends quietly is
[one-shot-reads.md](one-shot-reads.md) and
[dashboard.md](dashboard.md#when-a-read-fails); the first-run welcome is
[onboarding.md](onboarding.md); the catalog's rules are [i18n.md](i18n.md).
This document is the part you need when adding a page, a card or an action.

## The six states

| State | Shows when | Component or pattern | Role | Words |
|---|---|---|---|---|
| Loading | the page's read is out and it has nothing to show yet | `app-loading-spinner` with a `message` | the spinner is named by the message | a line that names what is loading, ending in `…` |
| Empty | the read answered and holds no row | `app-empty-state` | `status`, polite | a sentence-case title, one sentence, a button where the action exists |
| Failed | the page's own read stopped before its first answer, and the stop is a failure | `app-load-failed` | `alert` on the sentence | a sentence that names the read, and *Retry*; *Reload page* once the client has shut down |
| Stale | a held live read failed after it answered, and the app is online | `app-stale-line`, once, in the shell | `status`, polite | `shell.stale`, and *Refresh* |
| Offline | `PwaService.isOnline()` is false | `app-offline-line`, once, in the shell | `status`, polite | `shell.offline`; `shell.offlineNoSave` on a route that saves nothing offline |
| Nothing to act on | what an action acts on is known to count 0 | `disabled` with `disabledInteractive`, and a reason line | the reason is the control's description | a sentence that says why |

A page's template tests its own states in that order, loading first; the
two shell lines stand above whatever the page draws:

```html
@if (isLoading()) {
  <app-loading-spinner [message]="'budget.loading' | translate" />
} @else if (loadFailed() && budgets().length === 0) {
  <app-load-failed [message]="'budget.loadFailed' | translate" (retry)="retry()" />
} @else if (budgets().length === 0) {
  <app-empty-state ... />
} @else {
  ...
}
```

## Loading

`app-loading-spinner` takes a `message`, shows it under the spinner and
names the spinner with it. With no message the spinner is named
`common.loading` and shows no words, so a page passes one that says what is
loading:

| Page | Key | en |
|---|---|---|
| Dashboard | `dashboard.loadingData` | *Loading dashboard data…* |
| Transactions | `transactions.loading` | *Loading transactions…* |
| Budgets | `budget.loading` | *Loading budgets…* |
| Recurring | `settings.loadingRecurring` | *Loading recurring transactions…* |
| Goals | `goal.loading` | *Loading goals…* |
| Reports | `reports.loadingData` | *Loading report data…* |
| Reports: Forecast | `reports.loadingForecast` | *Loading forecast…* |
| Spending Patterns | `insights.computing` | *Looking for patterns…* |
| The category manager | `settings.loadingCategories` | *Loading categories…* |
| Import history | `import.loadingHistory` | *Loading history…* |
| Household | `household.loading` | *Loading your household…* |

The transaction list's spinner stands on the window's `isInitialLoading`,
up from the page's opening. The newest read of the window lowers it as it
ends, landed or failed, whether that is the first reset or a jump or a
refresh that overtook it, so the spinner is not left over rows a jump drew
or over its error ([ADR 0310](ADR/0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md)).

Every value writes its ellipsis as the one character `…`; `npm run
i18n:check` fails a catalog value that holds three dots
([i18n.md](i18n.md#how-a-string-gets-checked-260)). No spinner stands in a live
region.

Inside a button, a link or a `role="button"` the spinner also takes
`[inControl]="true"`, which hides the arc from a screen reader so the drawn
words name the control once; while its message is empty the arc is named
*Loading…* instead, unless the control names itself
([accessibility.md](accessibility.md#a-progress-indicator-is-named-or-hidden-inside-the-control-that-names-it),
[ADR 0295](ADR/0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md)).

A page that shows a shared list keeps the spinner off while that list
already holds rows: `/search-history` draws it only while
`history.answers()` is empty.

**Forecast** raises its loading state as its first read opens and as a
*Retry* opens one, and lowers it on the answer or on any stop, a refusal
included. A horizon change raises none: a spinner would take the place of
the toggle just pressed and drop focus, so the old horizon's chart stays
until the new answer lands ([forecast.md](forecast.md#the-tabs-states)).

**A card whose read is out** draws a small spinner with its message under
it: the dashboard's Upcoming Bills (`dashboard.loadingUpcomingBills`,
*Loading upcoming bills…*) and Recent Transactions
(`dashboard.loadingRecentTransactions`, *Loading recent transactions…*) from
the opening of their first read, and both and Budget Progress
(`budget.loading`) while a *Retry* they or the period opened has not
answered
([dashboard.md](dashboard.md#failed-and-not-read),
[ADR 0282](ADR/0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md),
[ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md)).

## Empty

`app-empty-state` takes `icon`, `title`, `description`, `headingLevel`,
`size`, and `actionLabel`, `actionIcon` and `(action)` for its button.

- **The title is in sentence case in en**, one capital and a name's own
  (*No recurring transactions*, not *No Recurring Transactions*).
- **The sentence ends with a terminal mark** in en, ja and tc. One that
  opens a list drawn under it ends with a colon.
- **A button stands wherever the action exists**, and reads the word the
  same action carries on the page's header. Budgets' header and empty
  state both read `budget.addBudget`; Recurring's both read
  `settings.addRecurringShort`. The table of buttons is in
  [onboarding.md](onboarding.md#empty-states).
- **An empty state that names no account state needs none.** The states
  left without a button are an offline or a failed read, a period with
  nothing to count, and the insights that need more history.

`empty-state-titles.spec.ts` lists every key a shell template passes as a
title (`EMPTY_TITLE_KEYS`) and as a sentence (`EMPTY_SENTENCE_KEYS`), and
the sentences that open a list (`OPENS_A_LIST`). **A new empty state adds
its keys to those lists**; nothing finds a key that was left out.

### An account with no rows, and a list with none

`/transactions` has two empty states and tells them apart by one fact, the
list's `accountHasRows` input:

| `accountHasRows` | Title | Sentence |
|---|---|---|
| false | `transactions.noneYet`, *No transactions yet* | `transactions.noneYetHint`, *Add your first transaction to get started.* |
| true, the default | `transactions.noTransactions`, *No transactions found* | `transactions.adjustFilters`, *Try adjusting your filters or add a new transaction.* |

No rows at all wins over the filters: an account that holds nothing reads
the first row whatever is set, and an account with rows reads the second
on an empty list, the default month included. The page keeps the fact from
the server's answer to its oldest-row read, an add, a shown row and a
landed delete
([one-shot-reads.md](one-shot-reads.md#the-oldest-row-read-is-also-whether-the-account-holds-a-row)).
While a delete's Undo is offered the row still exists, so the list keeps
the second row's words.

## Failed

`app-load-failed` (`shared/components/load-failed`) takes:

| Input or output | Holds |
|---|---|
| `message` (required) | the sentence, already translated |
| `actionLabel` | the button's words; `common.retry` when left out |
| `actionIcon` | `refresh` by default; null or empty shows none |
| `showAction` | false draws the sentence alone |
| `(retry)` | the button was pressed, on a client that is running |

The sentence is a `role="alert"` span, and the button is described by it,
so its name stays *Retry* and a screen reader hears what would be retried.
The host carries the class `load-failed` and the button
`load-failed-retry`. Where focus lands after a retry that failed again is
marked `load-failed-landing`: the button while there is one, else the
sentence ([A client that shut down](#a-client-that-shut-down)).

### When a page shows it

`readFailed(error)` in `core/utils/firebase-error.utils.ts` is the test of
a failure: true unless the error is a refusal (`permission-denied`) or
`aborted`. A page shows the failed state when all of these hold:

1. **its own read never answered**, in this load;
2. **the stop passes `readFailed`**;
3. **it holds no rows to show**, where its list is a shared one.

So:

| The read | The page |
|---|---|
| fails before its first answer | shows the failed state |
| fails after it answered | keeps its rows; the shell's line says they may be out of date ([Stale](#stale)); one console warning |
| is refused, or ends `aborted`, at any time | stays as it stood; no word |
| fails, while a shared list already holds rows another door read | shows those rows |

Every load clears the state before it opens the read.

### Two ways to learn of the failure

**A read whose error reaches the page** sets the state in the `error`
callback. Budgets, Reports, the dashboard and import history do. Only a
stop before the answer, a refusal or an abort reaches it: a failure after
the answer is held by the service and never arrives ([Stale](#stale)).

```ts
private loadBudgets(retried = false): void {
  let answered = false;
  this.isLoading.set(true);
  this.budgetsSub = this.budgetService.getBudgets().subscribe({
    next: () => {
      const first = !answered;
      answered = true;
      this.isLoading.set(false);
      if (first && retried) this.focusAfterRetry();
    },
    error: (error: unknown) => {
      this.loadFailed.set(!answered && readFailed(error));
      this.isLoading.set(false);
      if (!answered && retried) this.focusAfterRetry();
    }
  });
}
```

**A read its service ends quietly** arrives as a completion.
`CategoryService`, `GoalService`, `RecurringService` and
`SearchAnswerHistoryService` catch a stopped listener and answer `EMPTY`,
and each records in that catch whether the stop was a failure, as the
getter `lastStopFailed`. Many pages and dialogs hold those reads at once,
so the getter is one fact for all of them and is true for one instant.
**Read it only inside your own subscription's `complete`, and only when
that subscription never received a `next`:**

```ts
complete: () => {
  this.loadFailed.set(!answered && !!this.goalService.lastStopFailed);
  this.isLoading.set(false);
  if (!answered && retried) this.focusAfterRetry();
}
```

Do not bind a template to the service, and do not read the getter anywhere
else: it may be another caller's stop.

### The dashboard and Reports

Their period rows are `TransactionService`'s one shared list, written only
by an answer, so rule 3 is turned round: after a period's read fails
without answering, a period change included, that list holds another
period's rows or another page's. Each page keeps `periodReadFailed` and
shows the failed state whatever the list holds. Reports draws it in the
bodies of Trends, Categories, Monthly and Forecast, whose actual line is
drawn from those rows, and keeps the tab strip and Patterns; the dashboard
draws it where the totals stand and leaves the
spending chart and the insights card out
([dashboard.md](dashboard.md#when-a-read-fails)).

### Retry and focus

`retry()` stands focus on a heading and calls
`StaleReadsService.reopenStopped` with the read's registration, which
clears the state, lets go of the old subscription and runs the load again
with `retried` set, and then opens every other read that stopped
([below](#retry-and-refresh-open-the-same-reads)). *Retry* leaves
the page as the read opens, and every page gives focus a place meanwhile
([below](#where-focus-stands-while-a-retried-read-is-out)). Once the read
lands the page hands focus on with `focusWhenRendered`, `onlyIfDropped`
and `held:` the hold that press made: to the first loaded control, else the
empty state's button, else `.load-failed-landing` when the read failed
again: *Retry*, or what stands in its place once the client has shut down.

```ts
private readonly failedBudgets = this.staleReads.registerFailed({
  stands: () => this.loadFailed(),
  reopen: retried => {
    this.loadFailed.set(false);
    this.budgetsSub?.unsubscribe();
    this.loadBudgets(retried);
  },
});

retry(): void {
  this.holdFocusOnHeading();
  this.staleReads.reopenStopped(this.failedBudgets);
}

private hold: FocusHold | null = null;

private holdFocusOnHeading(): void {
  this.hold = holdFocusWhenRendered(this.focus, PAGE_HEADING, this.hold);
}

private focusAfterRetry(): void {
  focusWhenRendered(this.focus, ['.budget-grid .menu-btn', 'app-empty-state button', '.load-failed-landing'], {
    onlyIfDropped: true,
    held: this.hold,
  });
}
```

The hold is asked for before the read is opened. A read that answers as it
is subscribed to queues both landings for one render, and they run in the
order they were queued.

`holdFocusWhenRendered` (`shared/utils/focus-when-rendered.ts`) is the one
hold every surface makes. It stands focus on the heading without a scroll,
only where the press held it, and answers a `FocusHold` that knows three
things the landing asks as its render settles
([ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)):

| The hold | Answers | So the landing |
|---|---|---|
| `standing()` | the heading, while the focus on it is the hold's own: null where the hold never landed, once focus has left the heading, and once released | moves focus on from the heading only while the hold put it there. A reader who went to the heading by a key or a pointer, pressed a pointer on it where the hold had put focus, or left it and came back, stays. A screen reader's cursor taken to it moves no focus and fires nothing, so it is not seen |
| `pressInView()` | whether the control *Retry* was pressed from, or, once it has left the page, the spot it stood on: its box at the press, moved by what everything around it has scrolled since the press's render, is still in view. What is left standing around a control that has gone can be the page's own container, some of which is in view wherever the reader is, so it is not what is asked about | focuses a landing that is out of view with `preventScroll` while the press is in view, and as any other, with the browser's scroll, once the reader has scrolled away from the press or the landing is in view |
| `release()` | nothing | ends the hold as it runs, whether or not focus moved |

*In view* is `inView(element)`: the element's box meets the window and
every ancestor that clips it, each less its `scroll-padding-top`, so a
landing under the phone header's band counts as out of view. The dashboard's
cards and its summary ask for `scrollTo`, which stands the hold itself with
the browser's scroll, as a card's heading always was.

**A surface with no heading of its own** (Goals, Recurring, Forecast, the
transaction list) reads the heading of the page it is drawn in with
`pageHeadingOf(host)` at the press, holds focus on it, passes the hold as
`held:` on the landing of that read and clears it there, so no later
landing moves focus from the heading. The category manager does the same
with the header of the Settings panel it sits in
([ADR 0299](ADR/0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)):

```ts
private hold: FocusHold | null = null;

private holdFocusOnPageHeading(): void {
  const heading = pageHeadingOf(this.focus.host);
  this.hold?.release();
  this.hold = heading && holdFocusWhenRendered(this.focus, heading);
}

private focusAfterRetry(): void {
  const held = this.hold;
  this.hold = null;
  focusWhenRendered(this.focus, ['.goals-grid button', 'app-empty-state button', '.load-failed-landing'], {
    onlyIfDropped: true,
    held,
  });
}
```

`pageHeadingOf` answers the `h1.page-title` of the first element around
the host that holds one. It stops at the shell's `.content-wrapper`, and
never answers a dialog's title to a host on the page, nor the page's to a
host in an overlay.

Reports draws a different body under each tab, so it names no control of
its own. Its `focusAfterRetry` looks for the first control in the body of
the tab shown, then for that tab's own label in the strip, then for
*Retry*:

```ts
private focusAfterRetry(): void {
  this.landingOwed = null;
  const held = this.hold;
  this.hold = null;
  const control = ':is(button, a[href], input, select, textarea, [tabindex="0"]):not([disabled])';
  focusWhenRendered(
    this.focus,
    [`.mat-mdc-tab-body-active ${control}`, '.mat-mdc-tab[aria-selected="true"]', '.load-failed-landing'],
    { onlyIfDropped: true, held }
  );
}
```

**A retried read that is replaced before it answers** keeps its landing.
A period change on Reports opens a read no *Retry* asked for and lets the
retried one go, with the button gone and focus, perhaps, still on the
heading. Reports keeps `landingOwed` from the press until a landing is
queued, and the read that answers in the other's place runs it, drawn or
failed. A reader who pressed the period control themselves holds focus
there, and `onlyIfDropped` leaves it. Once a landing has run nothing is
owed, and a later period change moves no focus.

The dashboard and Forecast keep one the same way. A period change on the
dashboard takes over the period's *Retry* and the comparison's, the hold
either made with it, and lands as the period's *Retry* does. A horizon
change on Forecast takes over a retried read that is still out; a horizon
change that replaces no retried read owes nothing and moves no focus from
the page's heading. Forecast's toggle is off the page while its retried
read is out, so no press reaches that case today.

On the Analysis tab the body's first control is the *Show as table* button
under Spending Analysis's trend, so focus lands there once the read lands;
before that button, the body held no control and focus went to the tab's
label. `failed-reads.spec.ts` holds it, *hands focus to the analysis's table
toggle on Retry, the first control the body it loaded has* ([ADR 0249](ADR/0249-a-chart-has-a-name-a-table-of-its-points-and-a-second-cue-for-each-series.md)).

On the Monthly tab the answer turns on the table's width. The container of
the *Monthly Details* table is a scroll region, with `tabindex="0"`, only
while the table runs past it
([accessibility.md](accessibility.md#a-region-that-scrolls-takes-focus-a-name-and-its-keys)).
Where it does, as on a phone, the container is the body's first control and
takes focus. Where the table fits, the container is no tab stop, the body
has no control, and focus goes to the tab's label, which is the list's own
next choice: the order above is the same at every width.
`failed-reads.spec.ts` holds both, under *A period's read that fails at its
listener (#564)*, *under Reports*: *hands focus to Monthly Details' scroll
region on Retry in a page too narrow for the table, where the region is the
body's first control*, in a page 320px wide, and *hands focus to the Monthly
tab's label on Retry in a page the table fits, where its container is no tab
stop and the body has no control*, in one 1100px wide
([ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)).

Monthly's own *Retry* for last year's figures lands on *Retry* if the read
failed again, else on the table where it scrolls, else on the tab's label.
The column that read brings back can be what makes the table scroll, so
`focusAfterPriorYearRetry` has the table measured in the same render, ahead
of the hand-off (`ScrollRegionDirective.remeasure()`), and focus lands on
the table there too
([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

#### Retry and Refresh open the same reads

A page can have one read that failed before it answered, which it says
itself beside *Retry*, and another that answered and then stopped, which
the shell's line says beside *Refresh*. Each control keeps its name and its
place, and a press of either opens both kinds (#675).

`StaleReadsService` keeps the failed reads in a set of their own, apart
from the marks, so a read that failed before it answered never draws the
stale line. A page adds one with `registerFailed`, in a field, and it goes
with the page. `stands` says whether the read stands failed now, and
`reopen(retried)` opens it. `reopenStopped(pressed?)` opens the pressed
read with `retried` true, then each other registered read that stands
failed with `retried` false, then the marked reads through `refresh()`.
*Refresh* names no read, nor does the *Retry* in AI Insights' note.

- **Focus follows the pressed *Retry* alone.** A read opened with `retried`
  false hands focus nowhere when it lands, and neither does a marked one,
  but for the case below.
- **A read another opens with itself is not opened twice.** The period
  before on the dashboard, and the year before on Reports, stand only while
  the period's own read does not stand failed.
- **A period reopened by another control stays as it is drawn.** The
  dashboard's and Reports' period reads draw the page's spinner when their
  own *Retry* opens them. Opened from a card, from Spending Patterns' *Try
  again* or from *Refresh*, they keep their failed state until they land,
  since the spinner would take away the control or the heading that holds
  focus. The dashboard shows its thin refetch bar meanwhile; Reports shows
  nothing. The period's own *Retry* stays a tab stop under such a read, so
  a reader can be on it as the read answers and takes it away: focus then
  goes where that *Retry* would have landed it, and the page stays where
  the reader is while that *Retry* is in view; focused but scrolled away,
  the page scrolls to the landing (`handOnFromPeriodRetry`). A read that
  fails again leaves the button, and the focus on it.
- **The period totals on `/transactions`** opened by *Refresh* or by
  another *Retry* are not announced by themselves. Where that press also
  opened the list's failed first load, the page announces the result as it
  does for any new one, and waits for the recount to do it: the count of
  rows and the totals are spoken together, once
  ([period-totals.md](period-totals.md#the-announcement-contract)).
- **The transaction list's own *Retry***, in place of the rows or in an
  edge row, opens every other read that stopped with the list's page, and
  focus follows the list's landing alone. The other controls open the
  list's failed first load with theirs, which the page registers. They
  leave an edge row's failed page to that row's *Retry*, which holds the
  rows in place as it fetches: a page added at one end trims the other, and
  a *Refresh* pressed from the top of the list would take away the rows on
  screen.
- **`refresh()`** still opens the marked reads alone, for the household's
  create and join, which are no press for the page's failed reads.

#### Where focus stands while a retried read is out

| *Retry* on | While the read is out | Once it lands |
|---|---|---|
| the dashboard's period, and its cards | the page's heading for the period, taken without a scroll, the card's own for a card | the landings in [dashboard.md](dashboard.md#failed-and-not-read) |
| the period totals on `/transactions` | the totals' group, named *Period totals* | the group, or *Retry* when it failed again ([period-totals.md](period-totals.md#retry)) |
| an edge row of the transaction list | the row beside it, the first for the edge above and the last for the edge below: its menu button, or its checkbox on a phone while rows are being chosen | the same row, or that *Retry* when it failed again |
| Budgets, Reports' period, Import history, the saved answers, the household | the page's heading, taken without a scroll | the page's own hand-off, above; the household's swap ([household.md](household.md#flows)) |
| Reports' comparison with last year | *Monthly Details*' own heading, `h2#monthly-details-title` | the table where it scrolls, else the Monthly tab's label, or *Retry* when it failed again |
| Goals, Recurring, Forecast, the transaction list's first load | the heading of the page each is drawn in, found by `pageHeadingOf` at the press | the surface's own hand-off |
| the category manager | the header of the Settings panel it sits in, a tab stop of its own; the page's heading where it is drawn in no panel | the first row's menu button, the empty state's *Add category*, or *Retry* |

Every row moves focus only when the press held it, and makes the second
move with `held:` the hold, or `onlyIfDropped` would leave it there.
Focus the reader puts elsewhere meanwhile stays. So does focus the reader
puts on that same heading: the hold lets go the first time focus leaves the
heading or a pointer is pressed on it, and it never stood where the reader
held focus elsewhere at the press, so a reader who went to the heading by a
key or a pointer, or came back to it, is not moved on. A press that left
focus on the document, as a tap does in a browser that focuses no tapped
button, is one the hold does stand for. A screen reader's cursor taken to
the heading cannot be seen and is moved on with the hold's own focus. The
category manager's panel header, a tab stop, is held the same way as the
headings that are none.

A landing that stands out of view does not take the page from a reader who
is still looking at where they pressed. Three landings stood a screen away
from their *Retry*: the dashboard's period selector above its cards, the
Monthly tab's label above the comparison, and Reports' *Show as table*
below the fold. Each is focused where it stands. A reader who has scrolled
away from the press, and a landing in view, get the browser's own scroll
as before.

The household's *Retry* has one more landing. A connection that answers
that the household is not loaded on this device draws a notice, and the
button that held focus has gone: focus lands on the notice, a region named
by its title with `tabindex="-1"`, and the swap goes on waiting for the
household's own view, which takes focus when it comes. Only the swap that
*Retry* armed lands there: a switch that ends on the same notice keeps
focus on the switcher.

A landing no *Retry* armed takes no `from:`, and a reader who stands on the
page's heading stays there: a horizon change on Forecast whose read fails, a
first load of the transaction list that fails, and every swap of the
household that a loss, a leave or a create armed. A change of household
still leaves focus on the switcher.

With no row listed, an edge
row's *Retry* hands on as the list's own does: the first row to be listed,
the empty state's button, or *Retry* again
([ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md),
[ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md),
[ADR 0299](ADR/0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)).

### A client that shut down

Clearing the site's storage under an open page shuts the Firestore client
down. `ClientGoneService.gone` (`core/services/client-gone.service.ts`)
turns true and stays true; `FirestoreService` marks it and still offers it
as `clientGone`. From then on every `subscribeTo*` read ends at once with
`failed-precondition`, which passes `readFailed`, and every one-shot read
and every write is refused with the same code, so `/transactions` and its
totals fail where they would spin. A page's failed state shows, never a spinner
([ADR 0214](ADR/0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)).

No read can answer until the page is reloaded, so every failed state
offers that in place of *Retry*
([ADR 0251](ADR/0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md)).
`app-load-failed` reads `ClientGoneService` itself, and a page that uses
it adds nothing:

| | The button | The sentence |
|---|---|---|
| The client is running | *Retry* (`common.retry`, or the page's `actionLabel`); emits `retry` | the page's own |
| Gone, on the web | *Reload page* (`common.reloadPage`), over any `actionLabel`; reloads through `PAGE_RELOAD` and emits nothing | the page's own |
| Gone, in the native app | none: there is no page to reload | the page's own, given the catalog's stop where it carries none, then, on a line of its own inside the alert, `common.reopenApp`, *Close the app and open it again.* |

A state with `showAction` false is the sentence alone either way. A client
that goes while the state is up swaps the button in place.

**The two sentences are joined as `joinSentences` joins them.** Several
pages' sentences carry no stop of their own, *Couldn't load transactions*
among them, so the alert was read out as one run of words. `sentenceLead`
(`core/utils/import-review.utils.ts`) answers the first sentence as
`joinSentences` leaves it, with `common.sentenceSeparator` after it and no
second stop where it ends with one, and the second sentence keeps its own
element and its own line. `app-load-failed`, the transaction list's three
failed rows and the household's notice draw it that way, in all three
languages. The transactions page's totals are no alert, and say *Totals
unavailable* and the reopen sentence as two parts with a dot between them
that a screen reader is not given ([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)).

**`.load-failed-landing`** is where a page's focus hand-off ends. It is on
the button while there is one. In the native app on a gone client it is on
the sentence, with an action or without, which then carries
`tabindex="-1"`: focusable from code and out of the tab order. A state with
`showAction` false has no landing on the web, nor while the client runs.
Name `.load-failed-landing` in a hand-off, never
`.load-failed-retry`.

**A failed row that is not the component** reads `ClientGoneService` and
makes the same swap:

| Surface | Gone, on the web | Gone, in the native app |
|---|---|---|
| The transaction list's first-load row | *Reload page* in place of *Retry* | the alert goes on with the reopen words; no button |
| The list's two edge rows | *Couldn't load transactions · Reload page* | the sentence and the reopen words as an alert; no button |
| The period totals on `/transactions`, desktop and phone | *Reload page* in place of *Retry* | the reopen words as a second note |
| `/household`'s notice | its one button reads *Reload page* and reloads | the alert goes on with the reopen words; no button |
| Spending Patterns' banner, over cards that loaded before the shutdown | its refresh becomes an icon button named *Reload page* | not drawn; the cards stay |

The list emits `reloadPage` and its page calls `ClientGoneService.reload()`.
The household notice is one button whose words and press follow the
client. The list's and the totals' rows and the Spending Patterns banner
draw the two as two buttons, one or the other.

**When the client goes under a focused button,** focus goes to what took the
button's place
([ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md)):

| Surface | On the web | In the native app |
|---|---|---|
| `app-load-failed`, Spending Patterns' failed state included | stays: it is the same button | its sentence |
| The transaction list's first-load row and its edge rows | the row's *Reload page* | the row's sentence |
| The period totals, desktop and phone | their *Reload page* | the totals' group |
| `/household`'s notice | stays: it is the same button | its sentence |
| Spending Patterns' banner | its *Reload page* | the banner's sentence |

Where focus stands is read as the change is first seen, before the render
that takes the button away, and the move is made with `onlyIfDropped`, so
focus anywhere else, or nowhere, is left. A page that uses `app-load-failed`
adds nothing.

**`/household` reaches its notice when the memberships read fails too.**
The notice belongs to `HouseholdService`'s status `unavailable`, which
stood only for a household whose own read failed after the memberships
had answered. A failed read of `users/<uid>/households`, or any ending of
that listener on a client that shut down, now reads `unavailable` as
well, where the service used to write an empty index, read `none`, and
let the page draw its set-up form, *Start a household*, to a member. The
notice then says *Your households couldn't be loaded.*
(`household.membershipsUnavailable`), with the same one button, and
stands over a set-up the viewer had opened. A rules refusal that reaches
an account still signed in reads `unavailable` as well: the rules never
refuse an owner their own index, so it is a fault, and the service asks
the SDK's session to tell it from a sign-out. A refusal once the account
has gone and a sign-out's abort on a client that stands read `none` as
before
([household.md](household.md#flows),
[ADR 0267](ADR/0267-a-failed-memberships-read-is-unavailable-not-none.md),
[ADR 0269](ADR/0269-a-memberships-read-refused-while-signed-in-is-unavailable.md)).
While the memberships read stands failed the page's subtitle is the
general one, `household.subtitle`, however the read failed; it kept the
member's line, with no household named, when the failure followed an
answer
([ADR 0275](ADR/0275-the-household-page-has-one-subtitle-when-its-memberships-failed-to-load.md)).
When that read fails by itself under a control the notice takes away, the
switcher's included, focus goes to the notice's landing
([household.md](household.md#flows),
[ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md)).

The Spending Patterns tab keeps fuller sentences for a tab that failed on
a gone client, `insights.clientGoneTitle` and `insights.clientGoneReopen`
([insights.md](insights.md#when-the-tabs-read-stops)). The shell's stale
line makes the same swap ([Stale](#stale)).

**A spec that can press *Reload page* provides a `PAGE_RELOAD` double.** A
real reload aborts the whole Karma run
([testing.md](testing.md#a-read-that-fails-at-its-listener)).

**A page that still shows its rows is told by the shell.** A shutdown ends
its listeners with an abort, which no page owns up to, so the rows stayed
on screen with nothing said and every press failing. The shell's stale line
now speaks for the shutdown as well as for a marked read, with *Reload page*
or, in the native app, the reopen words ([Stale](#stale)). It stands aside
while a failed state on the page already offers that way out.
`ClientGoneService.wayOutOffered` answers it: `app-load-failed` counts
itself through `offersWayOut` while it has an action, and so do the
`/transactions` page for its list's and its totals' failed rows,
`/household` for its notice, and Spending Patterns for its failed tab,
whose own sentence says the way out and which on a device has no action. A
page that draws a failed row of its own calls `offersWayOut` with what
shows it. Spending Patterns' banner is an icon over cards that stay and
does not count itself.

A failed state counts only while it is drawn. `offersWayOut` takes the
caller's element, and after each render the service asks whether it is in
the document, has a box and is not hidden. The bodies of the tabs on
`/budgets`, and of Reports' first three, are built at once and live on out
of the document while another tab is open, so Goals failed in a tab nobody
sees leaves the line over the budgets that stand on screen, and the line
goes once the reader opens Goals. A page with tabs or panels does nothing
for this.

**Every call is refused, not sent.** `FirestoreService` and `AuthService`
open each read and write with `ClientGoneService.assertRunning()`, which
rejects with `ClientShutDownError`. Its code is the SDK's own
`failed-precondition`, which a missing index shares, so code that has to
tell the two apart asks `isClientShutDown(error)`
(`core/utils/firebase-error.utils.ts`), which also reads the error's
`cause`.

| What was asked | On a gone client |
|---|---|
| A save, a create or a delete from a control | its error notice says what Spending Patterns' failed tab says, `insights.clientGoneTitle` or on a device `insights.clientGoneReopen`, in place of its own words |
| A save that half landed: some households took the rows, an import had begun, a member's rows are not all out | its own words, which say what did land |
| Work of several writes that the client went under: the split after an edit was saved, a restore, *Delete all transactions* | its own words, then the reload sentence |
| The amounts after a change of currency, once the currency is saved | *Your new currency is saved, but not every amount was recalculated, and reloading won't finish it.* (`settings.amountsRecalculateCutOff`), then the reload sentence |
| A transaction's delete, once its Undo has closed | the row stays off the list and the delete stays kept on the device; *Reload the page to finish deleting …* (`transactions.deleteKeptReload`, on a device `transactions.deleteKeptReopen`), as a neutral notice. The next start makes it |
| The same delete where the device kept no record of it | *Couldn't delete …*, and the row comes back |
| A queued receipt | *Sync Now* marks and sends none, and says the reload sentence; a reconnect says nothing. One already handed over goes back `pending`, no try spent, with the rows that had landed counted, and nothing is said of it |
| A write or a one-shot read nothing catches: a text search kept in the history, a paused rule, a pinned answer | the reload sentence, from `GlobalErrorHandler`, in place of *Error* |

`FailedSaveWordsService.words(error, own)`
(`core/services/failed-save-words.service.ts`) is where the first row is
decided. A `catch` that raises a save's notice passes its error and its own
sentence through it. `sayCutOff(error, own, cutOff?)` beside it raises the
notice of work that may have landed in part: `own` alone on any other
failure, and on a gone client both sentences, up 2 s longer for each past
the first.

What is still not told: a client terminated with no listener open to hear
of it is not known gone until one is opened, and a call made before then
gets the SDK's own error and its caller's own words. Pausing a recurring
rule, pinning a saved answer and keeping, applying or removing a search
have no words of their own: any other failure of theirs reads *Error*, and
`GlobalErrorHandler` raises one notice in ten seconds, so a refusal soon
after another uncaught error is only logged. A restore or a CSV import that
the client goes under counts each row it could not write as skipped and
says so, without the reload sentence. Nothing takes up the recalculation of
the amounts after a reload: the rows it had not reached keep the old
currency's figure and are converted as they are read
([money-snapshots.md](money-snapshots.md)), until the currency is changed
again. A failed export and a failed account deletion keep their own
sentences.

### Every surface and its failed sentence

| Surface | Sentence key | en | Latched in | Shown |
|---|---|---|---|---|
| Budgets tab | `budget.loadFailed` | *Couldn't load budgets* | `error` | while the shared list is empty |
| Recurring tab | `settings.recurringLoadFailed` | *Couldn't load recurring transactions* | `complete` | in place of the empty state |
| Goals tab | `goal.loadFailed` | *Couldn't load goals* | `complete` | in place of the empty state |
| The category manager | `settings.categoriesLoadFailed` | *Couldn't load categories* | `complete` | above its list, in place of the empty state |
| Reports: Trends, Categories, Monthly, Forecast | `reports.loadFailed` | *Couldn't load report data* | `error` | whatever the shared rows hold; under Forecast, in place of the whole forecast |
| Reports: Forecast | `reports.forecastLoadFailed` | *Couldn't load the forecast* | `complete`, per horizon | in place of the loading state, the empty state and the projection, once the period's read has answered |
| Reports: Monthly's comparison with last year | `reports.priorYearLoadFailed` | *Couldn't load last year's figures to compare with* | `error`, as `priorYearFailed` | under *Monthly Details*' heading, over the table, on a phone too; with a *Retry* that opens that read, and not the period's |
| Reports: Spending Patterns | `insights.errorTitle`, action `insights.retry` | *Could not load your insights*, *Try again* | `InsightsService.hasFailed` | in place of the cards |
| Spending Patterns, client gone | `insights.clientGoneTitle`, action `common.reloadPage` | *This page lost its connection to your data. Reload to carry on.*, *Reload page* | `InsightsService.needsReload` | in place of the cards |
| Spending Patterns, client gone, on a device | `insights.clientGoneReopen`, no action | *This page lost its connection to your data. Close the app and open it again.* | the same, with `PAGE_RELOAD` null | in place of the cards |
| The dashboard's totals | `dashboard.loadFailed` | *Couldn't load this period's figures* | `error` | where the totals stand; chart and insights not drawn |
| The dashboard's Recent Transactions | `dashboard.recentLoadFailed` | *Couldn't load recent transactions* | `error` | in the card, in place of rows and empty state; a spinner while its first read or a *Retry* is out |
| The dashboard's Upcoming Bills | `dashboard.upcomingLoadFailed` | *Couldn't load upcoming bills* | `complete`, as `billsReadFailed` | in the card, in place of rows, empty state and the note of older ones; a spinner while its first read or a *Retry* is out |
| The dashboard's Budget Progress | `budget.loadFailed` | *Couldn't load budgets* | `error`, as `budgetsReadFailed` | in the card, which keeps its place in the grid, while no budget is held; a spinner while a *Retry* is out |
| The dashboard's AI Insights, as a note | `ai.goalsLeftOut`, `ai.budgetsLeftOut`, `ai.goalsAndBudgetsLeftOut` | *Goals couldn't be loaded, so these insights leave them out.* and its two twins | `goalsNotRead`, `budgetsNotRead` | above the summary, which is still written; `app-load-failed.left-out-note`, its *Retry* drawn while a left-out read stands failed |
| `/import/history` | `import.historyLoadFailed` | *Couldn't load import history* | `error` | in place of the empty state |
| `/search-history` | `aiSearch.historyLoadFailed` | *Couldn't load saved answers* | `complete` | while the shared list is empty |
| The transaction list | `transactions.loadMoreError`, button named `transactions.retryList` | *Couldn't load transactions* | its own, `windowSource.loadError()` | its own row, not the component; in place of the rows, *Retry* or *Reload page* is described by the sentence, and an edge row's button holds it in its own words |
| `/household` | `household.unavailable` | *Your household couldn't be loaded.* | its own | its own row, not the component; once the memberships have answered and the household's own read failed |
| `/household`, the memberships read | `household.membershipsUnavailable` | *Your households couldn't be loaded.* | its own, `HouseholdService.membershipsFailed` | the same row, in place of the set-up form and of a household already shown ([above](#a-client-that-shut-down)) |

On every row that offers *Retry*, it reads *Reload page* once the client
has shut down ([above](#a-client-that-shut-down)). The dashboard's
three card rows, and what its recap and the widget do meanwhile, are in
[dashboard.md](dashboard.md#failed-and-not-read)
([ADR 0253](ADR/0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md)).

## Stale

A live read that fails **after** it answered keeps its rows, and the shell
says so once
([ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)),
until the server answers a reopened read
([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)).

**The hold.** A service wraps its live read in
`StaleReadsService.hold(owner, read, open)`
(`core/services/stale-reads.service.ts`). `open` answers a read of
`HeldAnswer<T>`, each value with `fromServer`, whether the server gave it
or the device's own copy did, and optionally `repeated`, for an answer
whose rows are the ones before it and only their source changed. The
subscriber is handed the values alone, and nothing for a repeat. The
service imports nothing of Firestore:

| The read | What `hold` does |
|---|---|
| stops before its first answer, any way | nothing: the error or completion passes through, and the page's failed state works as above |
| answers, from the server or from the cache | hands the value on; from then on the read is held |
| fails after an answer (`readFailed`) | warns once (`[<owner>] The <read> read stopped; the page keeps what it last showed:`), marks the read, ends nothing; the subscriber hears neither an error nor a completion |
| answers from the server while marked | clears the mark, also when the answer is a repeat |
| answers from the cache while marked | hands the value on and leaves the mark |
| is refused, or ends `aborted`, after an answer | passes it on as an error; no mark |
| is unsubscribed | closes whichever listener is open and clears its mark |

`refresh()` opens every marked read again on the same subscription. A mark
clears on its read's own first answer **from the server**; a read that
fails again keeps its mark and raises `refreshFailed`. A refresh the
server has not answered within `REFRESH_BOUND_MS`, 15 seconds, gives up,
whatever the cache gave meanwhile: the listeners it opened are closed, the
marks stay and `refreshFailed` rises, so the next press can try again. A
server that looks reachable and never answers ends a refresh there, as
failed.

Nothing but a failure raises a mark. Offline every answer is the device's
own copy, and that alone marks nothing.

**The read that can say.** The held collection reads open
`FirestoreService.subscribeToCollectionAnswers`, which listens with
metadata changes. `fromServer` is the snapshot's `fromCache` turned round.
A snapshot after the first in which no document was added, changed or
removed is answered `repeated`, with the rows already given, so the move
from the cache to the server, and a pending write's confirmation, clear a
mark and re-run nothing on the page.

Held: budgets, goals, categories, the recurring rules (and the occurrences
and upcoming window piped from them), saved answers, saved searches,
import history, insight snapshots, `TransactionService`'s
`getTransactions` (so `getByDateRange`), `getTransactionsInRange`,
`getPeriodCategoryTotals`, `getExpensesInRange`, `getRecentTransactions`
and `getTransactionDatesForMonth`, and the household's four: the
memberships, the own member document, the household and its members
([household.md](household.md#when-a-household-read-stops)). Not held:
`getPeriodTotals`, `getTransactionsWithReceipts`, `getBudgetsByCategory`,
`getRecentImportHistory`, the household's invite reads, feedback, the
security log and row sharing.

**The line.** `app-stale-line` (`shared/layout/stale-line`) stands straight
after `app-offline-line` and before the routed page, in the page's column:

- `p.stale-line[role="status"]` is always in the page and empty while
  nothing is marked. Marked, it holds a `sync_problem` icon, hidden from a
  screen reader, and `shell.stale`: *Some of what's shown may be out of
  date.*
- `button.stale-line-action` stands outside the region and is described
  by it. It reads *Refresh* (`common.refresh`) and calls
  `reopenStopped()`, which opens with the marked reads any the page says
  failed ([above](#retry-and-refresh-open-the-same-reads)).
- **While a refresh is out** the button carries `aria-busy` and
  `aria-disabled`, a press asks for nothing, and a 16px spinner stands in
  its icon's slot. It is never `disabled`, so it keeps focus.
- **After a refresh that failed** the sentence is `shell.staleStill`:
  *Couldn't refresh. Some of what's shown may still be out of date.*
- **Offline the line is empty.** The offline line speaks, and a refresh
  could not answer. It is back with the connection if the mark stands.
- **On a client that shut down** the line shows with no read marked, unless
  a failed state in sight offers the way out itself
  ([above](#a-client-that-shut-down)). The button reads *Reload page* and is
  never busy; in the native app there is no button and the sentence goes
  on, on a line of its own, with *Close the app and open it again.*
- **When the button leaves while it holds focus,** focus goes to the
  page's heading (`h1.page-title`, else the first `h1`) without scrolling
  the page to it. Focus the reader put elsewhere stays there.

The host carries `stale-line-shown` only while it speaks; the shell's
padding above it hangs on that class.

**A page adds nothing for a mark.** The mark is the app's, not the page's: a stale
read of a list the page on screen does not show still draws the line. A
service that opens a new live read wraps it in `hold`, with the owner and
the read's words its warning should carry.

What the mark cannot see: a server that cannot be reached raises no error
in the SDK, so only a real stop is marked. Once a read is marked, a server
still out of reach keeps it marked: the reopened listener's answer from the
cache is shown and clears nothing.

## Offline

`app-offline-line` is the first element of the shell's scroller on every
route the shell frames. Its `p.offline-line[role="status"]` is always in
the page, empty and taking no room while online, and holds `shell.offline`
while `PwaService.isOnline()` is false. **A page adds no offline line of
its own.** Two pages say something more specific, in a status region of
their own, and keep it: `/household` (`household.offline`, *Household
changes need a connection.*) and `/ai`'s line about queued images
(`aiPage.offlineWarning`), which adds that they wait for **Sync Now** while
*Auto-sync when online* is off (`import.waitsForSyncNow`,
[ADR 0279](ADR/0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md)).

`shell.offline` ends by saying that changes are saved when the connection
returns. **A route whose changes need a connection carries
`offlineWrites: false` in its data,** and on it, and under it, the line
reads `shell.offlineNoSave`, *You're offline. What's shown may be out of
date.*, with no such promise. `/household` is the one route marked
([ADR 0254](ADR/0254-the-shell-promises-a-saved-change-only-where-one-can-be-saved.md)).
[pwa.md](pwa.md#the-shells-offline-line) has the detail.

### A save that waits

A form that awaits its own write stays open for as long as the device is
offline, since Firestore queues the write and leaves its promise pending.
`pendingSave()` in `core/utils/pending-save.ts` gives it the words. In
short, as the budget form binds it:

```ts
readonly pending = pendingSave({ submitting: this.isSubmitting });
```

```html
<button mat-stroked-button type="button" (click)="onCancel()">
  {{ pending.cancelLabel() }}
</button>
<button mat-flat-button color="primary" type="submit"
        [disabled]="form.invalid && !isSubmitting()"
        [attr.aria-busy]="isSubmitting()">
  {{ pending.buttonLabel('budget.createBudget' | translate) }}
</button>
```

- The submit button is disabled only while the form is invalid and nothing
  is being saved, so focus stays on it during a save; the form's submit
  turns a second press away.
- `buttonLabel` reads the form's own label, *Saving…* online, and *Saving…
  waiting for a connection* while waiting. The waiting words are announced
  once.
- `cancelLabel` reads *Close* while waiting.
- The form's close path calls `pending.closedWhileWaiting(notice)` before
  it closes, with a sentence of its own that says the save will still land
  (`budget.savedWhenOnline`, `transactions.savedWhenOnline`,
  `about.feedback.sentWhenOnline`). A dialog that Escape or the backdrop
  can close calls it from `beforeClosed`.
- A form whose submit does work that is not queued before its write
  (loading rates, uploading a receipt) passes an `issued` signal and sets
  it when the write has been handed to Firestore; until then the form says
  *Saving…* and nothing of a connection.

The budget form, the transaction form and the feedback dialog use it. A
form that closes at once and hands its write to its page (goal, recurring,
category) has nothing pending to say.

**A save that lands says so, once.** The transaction form and the budget
form raise a notice when a save closes them: *Added {description}* or
*Saved {description}* beside **View**, and *Budget {name} created* or
*Budget {name} saved*
([accessibility.md](accessibility.md#announcements)). A save that was
waiting when the form was closed has already been spoken for by
`closedWhileWaiting`, and when it lands the reader may be on any page, so
each form keeps a `closedUnsaved` flag, set by Cancel and the header's
close (and, in the transaction form, by its hand-offs to the long-receipt
capture and to the import page), and a save that finds it set raises no
notice of its own. A failure is still reported, since the save the reader
was told would land did not. A save that lands while the waiting form is
still open closes it and says what was saved, and nothing of waiting
([ADR 0222](ADR/0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md)).

**A save that landed is never said to have failed.** The step after a
transaction's write recalculates its category's budgets, and the step after
a budget's write recalculates its spent amount. When only that step fails
the services reject with `SaveLandedError`, and the form closes as after
any save, since on an add a second press of Save would write a second row.
Its notice says what was saved and then what was not brought up to date:
*Its budgets could not be updated.* (`transactions.budgetsNotUpdated`) or
*Its spent amount could not be updated.* (`budget.spentNotUpdated`), on
screen a sentence longer. An edit whose budget step failed and whose split
then went through says nothing of budgets when the split read them all
again: the row is an expense and the edit left its category alone. An edit
that moved the row out of a category still says so, since no split reads
the old category's budgets. The category it is moved out of is the one
the stored row holds, the form's opening one and then whatever each update
that landed left: a save can land its update and fail its split, and the
next save from the same form is read against that. On an edit, a split that fails after the update
landed says *Couldn't split this purchase* and leaves the form open on the
saved edit, whatever the reason
([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)).

**A save that fails says which.** The transaction form says *Couldn't save
the transaction.* (`transactions.saveFailed`) where it has no nearer
sentence, the split's, the goal link's and the attachment's coming first,
and the budget form *Couldn't save budget {name}.* (`budget.saveFailed`);
a budget's delete says *Couldn't delete budget {name}.*
(`budget.deleteFailed`). The receipt images dialog says *Couldn't load your
receipt images.*, *Couldn't remove the receipt image.* and *Couldn't remove
the {count} receipt images.* (`receiptImages.loadFailed`, `removeFailed`,
`removeAllFailed`), the second also for a stored image removed in the
transaction form, and the AI page's two memory clears say *Couldn't clear
the remembered categories.* and *Couldn't clear the remembered tags.* Each
was *Error* before ([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md); [i18n.md](i18n.md) lists the keys).

### A setting that saves as it is picked

A control in Settings saves each pick as it is made and closes nothing, so
what a refusal leaves is the control itself:

- **The notice names the setting**, *Couldn't save “Date Format” to your
  account.* (`settings.saveFailed`, built by `saveFailedNotice`).
- **A control whose value only the account holds goes back** to what the
  profile holds as the refusal arrives: the app lock's switch and timeout,
  the base currency, the date format, the five provider selects, the
  insights detail and the time to undo a delete. A look this device already
  shows stays as picked: the theme, the language, the text size, high
  contrast and reduced motion ([ADR 0293](ADR/0293-a-failed-save-names-its-setting-and-a-control-only-the-account-holds-goes-back.md)).
  The single-key shortcuts' switch acts on the device as it moves and goes
  back too, the keys with it.
- **Only the newest pick puts a control back.** Two picks on one control
  are two saves out at once, answering in any order. Each of the first ten
  controls above, and the single-key shortcuts' switch, counts its picks (`NewestPick`,
  `core/utils/newest-pick.utils.ts`); an older pick that is refused raises
  its notice and leaves the control to the newer save, which shows already
  if it lands and puts the control back itself if it is refused. Before, the
  older refusal put the control back and nothing moved it when the newer
  save landed.
- **A provider select writes its own field**,
  `preferences.llmProviderPreferences.<feature>`, through
  `AuthService.updatePreferenceFields`, so a pick on one select carries no
  other select's pick to the account with it.
- **A language is saved once its own catalog has arrived, unless a later
  pick followed it**; a catalog that failed saves nothing, and a pick the
  account's sync overtook is saved all the same ([i18n.md](i18n.md)).
- **A new time to undo a delete applies from the pick**:
  `UndoWindowService` holds it over the account's until the save answers,
  for `PendingDeleteService` and for the select itself, which is bound to
  the held length so that a panel opened again while the save is out shows
  what a delete is given; a refusal drops it. The profile is not moved
  before its write, so every other put-back above still reads the stored
  value.

The unit specs of the four panels that take a ticket (profile, security,
AI and accessibility) hold the orders two saves can answer in,
under *two picks on one select, both saves out at once*, *picks made one
after the other, their saves out at once* and *flipped again while a save
is out*.
`profile-settings.component.smoke.spec.ts` has the emulator's own rules
refuse a date format, on a profile the rules no longer accept an update to,
and reads the select and its example back at the account's and the server
unchanged ([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)).

## Nothing to act on

An action whose subject is known to count 0 is disabled, stays reachable,
and carries its reason:

```html
<button
  mat-stroked-button
  [disabled]="noReceiptImages()"
  disabledInteractive
  [attr.aria-describedby]="noReceiptImages() ? imagesReasonId : null"
  (click)="openReceiptImageManager()"
>
  ...
</button>
@if (noReceiptImages()) {
  <p class="action-reason" [id]="imagesReasonId">{{ 'receiptImages.noneYet' | translate }}</p>
}
```

- **`disabledInteractive`** keeps the control in the tab order, so its
  reason can be reached and heard.
- **The reason is a visible line** beside the control, and the control's
  `aria-describedby` names it. Both are present only while held. The id
  is numbered per instance.
- **The handler returns first** when its condition holds: a held control
  still receives a press.
- **Unknown is not zero.** A count still loading, or one the server would
  not give, leaves the action offered. Test `=== 0`, never falsy.
- **A control that is also disabled while it works** (an export running)
  is plainly disabled then: bind `disabledInteractive` to the zero
  condition alone.

| Action | Held when | Reason key |
|---|---|---|
| Reports' *Export* | the period's read is out | `reports.exportLoading` |
| | the period's read failed | `reports.exportLoadFailed` |
| | the period holds no row | `reports.exportNothing` |
| The export dialog's *Export* | it was opened over no transactions | `reports.exportNothing` |
| `/data`'s *Full Backup* | every kind that has a count counts 0 | `settings.nothingToBackUp` |
| `/data`'s *Transactions CSV* | transactions count 0 | `settings.noTransactionsToExport` |
| `/data`'s *Manage receipt images* | the image count is 0 | `receiptImages.noneYet` |
| `/data`'s *Delete All* | transactions count 0 and the index names no household | `settings.noTransactionsToDelete` |

*Delete All* at zero transactions stays enabled for an account whose index
names a household, ended memberships included, or whose index could not be
read, and is then described by `settings.deleteAllHouseholdOnly`
([data.md](data.md#actions-with-nothing-to-act-on)).

`/ai`'s **Sync Now** and **Clear Queue** are held the same way,
`disabledInteractive` with a handler that returns first, and have no
reason line of their own: while held, each names with `aria-describedby`
the queue card's lines that are drawn, and **Sync Now** the page's offline
line as well while the device is offline. A button that can be pressed
carries no description
([ADR 0301](ADR/0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md);
[receipt-import.md](receipt-import.md)). `ai-settings-page.queue.spec.ts`
reads both buttons over the real queue, on the browser's IndexedDB, as one
entry is queued, handed over, marked failed and left offline, while a sync
is still running, and once the queue has closed for another tab's upgrade;
the nine standings of `ai-settings-page.component.spec.ts` set the counts on a
stand-in ([ADR 0306](ADR/0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md)).

The queue's notices are not page states: they are raised by root services,
on whatever page is open. A drained receipt's, a failed one's and a
half-landed one's come from `OfflineQueueProcessorService`, and a sync's,
after **Sync Now** or a reconnect, from `QueueSyncNoticeService`
([receipt-import.md](receipt-import.md#offline-capture-and-the-queue)).

## A notice that stands over a page or a dialog

A notice is transient and no page state; `NotificationService` raises every
one. Where it stands is the same on every page:

- **The page gains room under a notice with an action, at every width.**
  The body is marked `action-notice-shown` while an Undo or a View is up,
  and `styles.scss` pads the end of the shell's scroller by the notice's
  height and 8px, with the bottom bar shown or not. Before, on a page off
  the phone scrolled to its end, the notice covered the last 32px of the
  last row (measured at 768 and 1440 wide). The page settles back as the
  notice goes.
- **A dialog opened under a standing notice does not bury it.** The notice
  is stacked over the dialog and ends 8px above its action row, as one
  raised while the dialog was open does, and goes back to its own place as
  the dialog closes. It is placed from the first by where the row stands
  once the dialog has opened, not by the smaller box an opening dialog is
  drawn in ([layout.md](layout.md)). It is not announced again. A dialog with no
  `mat-dialog-actions` leaves it underneath.
- **Undo can be pressed over the dialog, by a pointer.** Tab stays in the
  dialog, and Ctrl or Cmd+Z stands down while one is open. The row comes back
  in the list behind, which does not scroll, and focus goes back to the
  control in the dialog that held it
  ([accessibility.md](accessibility.md#nothing-focused-stays-under-the-undo-notice)).
- **The dialog's content gains room under it.** An Undo's window stands
  still under a dialog, so its notice stays as long as the dialog does. The
  content box is padded at its end by the notice's height and 16px while the
  notice stands over it: the dialog grows, and past its cap scrolls, so its
  last field can be read clear of the notice, and one that takes focus there
  is scrolled clear.
- **An Undo that comes too late says so.** Where the finish of a kept
  delete made the delete, or found the row already gone, an Undo pressed
  over the row restores nothing and an error notice says *Couldn't restore
  {{description}}: it was already deleted* (`transactions.undoTooLate`);
  the page reads its window again
  ([auth.md](auth.md)).

`notification.service.spec.ts` holds the dialogs, *already up when the
dialog opens*; `main-layout.component.spec.ts` the page's room at the two
widths; `pending-delete-resume.spec.ts` the late Undo.

## How to add a page

- [ ] **Loading.** Pass `app-loading-spinner` a message that names what is
      loading, from a key in all three catalogs, ending in `…`.
- [ ] **Empty.** A sentence-case title, one sentence with its stop, and a
      button where an action exists, named as the header's button is. Add
      both keys to `empty-state-titles.spec.ts`.
- [ ] **Failed.** A `loadFailed` signal; a per-load `answered` flag; the
      state set in `error` with `readFailed(error)`, or in `complete` from
      the service's `lastStopFailed`; cleared as each load starts.
- [ ] **A client that shut down.** Nothing, with `app-load-failed`. A
      failed row of the page's own reads `ClientGoneService`: *Reload
      page* on the web, the reopen words and no button in the native app,
      focus handed from the button that leaves to what took its place, and
      `offersWayOut` called with what shows the row. A save's `catch` passes
      its notice through `FailedSaveWordsService.words`.
- [ ] **Stale.** Nothing in the page. A new live read is wrapped in
      `StaleReadsService.hold` in its service.
- [ ] **The template branch** stands after the spinner and before the
      empty state, with a sentence key of the page's own in three
      catalogs.
- [ ] **A shared list.** If the rows are a service's signal other doors
      fill, show the failed state only while it is empty; if the rows are
      one list reused across periods, show it whatever the list holds.
- [ ] **`retry()`** stands focus on a heading, then calls
      `reopenStopped` with the read's `registerFailed` handle, whose
      `reopen` clears the state, unsubscribes and loads again with the
      `retried` it is given.
- [ ] **Focus while the read is out** on the page's `h1.page-title`,
      through `focusWhenRendered` with `onlyIfDropped` and
      `preventScroll`, asked for before the read is opened. A surface
      with no heading of its own reads `pageHeadingOf(host)` at the press
      and keeps it; a dashboard card uses its own `h2` with
      `tabindex="-1"`, an entry in `RETRY_HEADINGS` and `holdFocusOn`.
- [ ] **Focus after Retry** through `focusWhenRendered` with
      `onlyIfDropped` and `from:` what was held: the first loaded control,
      the empty state's button, then `.load-failed-landing`. A landing no
      *Retry* armed passes no `from:`.
- [ ] **The spec** calls `holdsFocusOnItsHeading` in
      `failed-reads.spec.ts` with the mount, the held read, the hold and
      the landing.
- [ ] **A card that reads for itself,** beside a list other readers count:
      keep *failed* and *not read* apart, so a *Retry* held open draws a
      spinner and nothing reads the empty list as none
      ([dashboard.md](dashboard.md#failed-and-not-read)).
- [ ] **Offline.** Nothing: the shell's line covers the page. Add a line
      of the page's own only for something the shell's sentence does not
      say, in a `role="status"` region, and do not open it with *You're
      offline*. If the page's changes need a connection, mark its route
      `offlineWrites: false`.
- [ ] **A form that awaits its write.** `pendingSave`, the four bindings
      above and a notice key.
- [ ] **An action over a count.** `disabled` with `disabledInteractive`,
      `aria-describedby`, the reason line, the handler's early return, and
      unknown left enabled.
- [ ] **Specs.** A surface in `failed-reads.spec.ts` over the page's real
      service; a *a read held through a late stop* case in the service's
      spec for a new held read; a `PAGE_RELOAD` double wherever *Reload
      page* can be pressed; cases for the empty state's words and button;
      `npm run i18n:check`; `npm run build`, which is what type-checks a
      template.

## Where it is tested

| File | Holds |
|---|---|
| `src/app/failed-reads.spec.ts` | every surface mounted over its real service and a listener that fails: the failed state, silence over a refusal and an abort, rows kept after an answer, Retry and focus, the heading each surface stands focus on while its retried read is out (`holdsFocusOnItsHeading`, for every surface, Reports, its comparison, Forecast and the dashboard's five), the same landings with a read held stale opened by the same press, every failed read opened by *Refresh*, *Reload page* and the device's sentence when a retried read finds the client gone, a shared list's rows, a period or horizon change, one that replaces a retried read included, focus on the period's *Retry* as a read another control opened answers under it, a retried card in a page shorter than the card, Monthly's comparison with last year, and the dashboard's Retry buttons, its three cards, its recap and what it publishes to the widget |
| `src/app/core/services/testing/failing-listener.ts` | `failingListener()`, the stand-in a spec hands to `subscribeToCollection` (`stream`) or `subscribeToCollectionAnswers` (`answers`): it emits rows as it opens if given any, `emit` delivers a later snapshot as the server's, `tell` one from the cache or a repeat, and `fail` an error inside the Angular zone ([testing.md](testing.md#a-read-that-fails-at-its-listener)) |
| `src/app/shared/components/load-failed/load-failed.component.spec.ts` | the component: alert, description, output, labels, layout; *once the client has shut down*, the reload, the device's sentence, the landing, and focus handed from the button to the sentence on a device |
| `transaction-list.component.spec.ts`, `transactions.component.spec.ts`, `household.component.spec.ts`, `insights-tab.component.spec.ts` | their own failed rows: the button that reloads, and focus when the client goes under it; the list's under *an edge row's Retry*, focus while a page is out |
| `src/app/core/services/client-gone.service.spec.ts` | the flag, true for good, the reload on the web and on a device, the refusal, and the failed states that offer the way out, counted only while drawn |
| `src/app/core/services/failed-save-words.service.spec.ts` | a save's notice on a gone client, on the web and on a device, a refusal read under another error, both sentences for work cut off partway, and every other failure's own words |
| `src/app/core/services/global-error-handler.spec.ts` | a refusal nothing caught says to reload, on the web and on a device |
| `src/app/core/services/stale-reads.service.spec.ts` | the hold: what passes through, what is marked, the refresh, its bound; *an answer says where it came from*: a cached value delivered and marking nothing, the mark kept over it and cleared by the server's, a repeat delivering nothing, and the bound over a server that never answers; *one press for every read that stopped*: the failed reads kept apart from the marks, each opened once, and gone with the page that registered them |
| the nine services' specs, *a read held through a late stop*, over `core/services/testing/held-read.ts` | each held read kept open through a late failure, warned of once, marked, given again from the cache with the mark standing, and cleared by the server's answer |
| `src/app/core/services/household.service.spec.ts`, *listeners* | each of the household's four reads held through a late failure with the view and the other listeners kept, a *Refresh* reopening it (the mark outlasting the cache's answer for all but the members read), and the mark dropped with its listener, on a move, a disconnect and an account change; no mark over four reads the cache alone answered; the held reads opened again by a create, a join, a leave and a dissolve that landed; the own-member listener aborted on a gone client reading `unavailable` |
| `src/app/shared/layout/stale-line/stale-line.component.spec.ts`, `main-layout.component.spec.ts` (*the stale line*) | the line's words, button, busy cue, bound, a refresh answered by the cache alone, silence offline, reload, focus and layout, and its place in the shell |
| `src/app/shell-lines.forced-colors.spec.ts` (`npm run test:forced-colors`, local) | in forced colours the stale line and the offline line each stand on the page's colour with a solid edge on four sides, and *Refresh* is outlined |
| the four services' specs, *a listener that stops* | `lastStopFailed` read inside the subscriber's own `complete` |
| `src/app/core/services/firestore.service.spec.ts`, *clientGone* | both signs of a shutdown, a read ended at once on a client known gone, and every one-shot read and write refusing there without setting the flag |
| `src/app/failed-reads.smoke.spec.ts` | on the emulators, twenty-eight cases, among them: a goals tab that failed beside a budgets read held stale, both cleared by one press of *Retry* and by one of *Refresh*; on a terminated client Budgets, Goals, the dashboard and `/transactions` show their failed state with *Reload page* and no *Retry*; a budgets listener failed after it answered keeps its rows under the shell's line and a *Refresh* brings a budget added since; with the client's network off a *Refresh* answered by the cache alone keeps the line, which is empty beside the offline line, reads the failed sentence at the bound and leaves when the server answers; a memberships listener stopped after it answered keeps the household and the reader's focus under the line; Forecast and Monthly's comparison over a failed first read, then *Retry*; a read the rules refuse leaves the budgets page on its empty state; `/household`'s memberships read failed, on a client that shut down, on one that shut down under a household already drawn, and refused by the rules for an account the auth double says is signed in, each showing the notice under the general subtitle |
| `src/app/page-states.smoke.spec.ts` | on the emulators, a new account: none yet on `/transactions` before a row and after its delete is past Undo; `/data`'s actions and Reports' *Export* held at zero and offered above it; a budget saved with the network disabled waits, closes with its notice and is stored once the network returns; offline, the shell's line holds `shell.offline` on `/budgets` and `shell.offlineNoSave` on `/household` |
| `src/app/shared/components/empty-state/empty-state-titles.spec.ts` | sentence-case titles in en, a title in ja and tc, a terminal mark on every sentence in three languages |
| `src/app/shared/layout/offline-line/offline-line.component.spec.ts`, `main-layout.component.spec.ts`, `app.smoke.spec.ts` | the offline line, its words by route, its place in the shell, and both lines' empty regions on every route the walk opens |
| `src/app/core/utils/pending-save.spec.ts` and the three forms' specs | the waiting words, the one announcement, *Close*, the one notice |
| `reports.component.spec.ts`, `export-dialog.component.spec.ts`, `data-management.component.spec.ts` | each action at its zero, while loading and unavailable, and *Delete All* in a household |
| [e2e.md](e2e.md) journeys 142 to 147 and 181 to 186 | the same in a browser against the emulators |
