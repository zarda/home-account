# 214. A read that fails before it answers says so, with a retry, and a client that shut down sends the reader to a reload

**Status:** Accepted, implemented · **Date:** 2026-12-06 · **Issues:** #564, #594

Reference documentation lives in [../page-states.md](../page-states.md),
[../dashboard.md](../dashboard.md), [../insights.md](../insights.md),
[../one-shot-reads.md](../one-shot-reads.md),
[../accessibility.md](../accessibility.md), [../testing.md](../testing.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

A page whose read fails before its first answer now says that the read
failed, in an alert, with a *Retry* that opens the read again, where it used
to show what an account with nothing in it shows. A Firestore client that has
shut down under the page fails every new live read at once, so no page waits
behind a spinner for an answer that cannot come, and the Spending Patterns
tab then offers *Reload page* in place of *Try again*. The findings are rows
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and of tracker #622, where #564 is the one row rated high.

Closes two gaps of
[0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
a read that stops before it answered looking like an empty account, and a
new load after a shutdown spinning for good.

It keeps 0204's rule for the stops that are not failures: a refusal and an
`aborted` still pass without a word and leave the page as it stood.

## Context

**A failed read read as an empty account, or as zero (#564).** Read in a
browser against the emulators on 2026-11-21 and 2026-11-25, each read made
to fail in the page; the unfixed tree read the same on 2026-12-06 wherever
no shared list already held rows:

- Budgets showed *No budgets set* over *Create your first budget…*,
  Recurring *No Recurring Transactions*, Goals *No goals yet*,
  `/import/history` *No import history yet* with *Start Import*, and
  `/search-history` *No saved answers yet*.
- Reports showed *No Data Available — Add some transactions to see your
  spending analysis.* with *Export* enabled, and Forecast *Scheduled items
  add up to $0.00 over this horizon*.
- The dashboard showed Total Income, Total Expenses and Net Balance at
  *USD $0.00*, each *-100.0% vs previous period* in the first reading, and
  *No transactions found* in Recent Transactions.

Two shapes in the code led there. Budgets, Reports, the dashboard and
`/import/history` each had an `error` callback that only lowered the
spinner. The category, goal, recurring-rule and saved-answer reads end in
their services since 0204: a stopped listener is caught, passed to
`listenerStopped` and answered with `EMPTY`, so the category manager, Goals,
Recurring, Forecast and `/search-history` received a bare completion, which
tells a page nothing.

**A new load after a shutdown never ended (#594).** Clearing the site's
storage under an open page shuts the Firestore client down, and every open
listener then errors `aborted`. Since 0204 the Spending Patterns tab keeps
what it showed through that. A period change, the banner's refresh or the
failed state's *Try again* afterwards opened a new listener on the shut
client, which neither answered nor failed, so the tab read *Looking for
patterns…* until the page was reloaded.

**Why no gate saw it.** No spec made a page's read fail at its listener and
read what the page then showed. Recurring's spec pinned the empty state on a
stopped read, and no spec opened a listener after a shutdown.

## Decision

### One failed state, `app-load-failed`

`LoadFailedComponent` (`shared/components/load-failed`) is the transaction
list's failed row made shared: a sentence in a `role="alert"` span, and a
stroked button described by that sentence through `aria-describedby`, so
the button's name stays one word and a screen reader still hears what would
be retried. The caller passes the sentence already translated, as
`app-empty-state` takes its title. The button reads `common.retry` under a
`refresh` icon unless the caller passes `actionLabel`; `showAction` set
false draws the sentence alone. The host carries `load-failed` and the
button `load-failed-retry`, which the pages' focus hand-offs and the specs
use.

Each surface has a sentence of its own, so a reader is told which read
failed: `budget.loadFailed`, `settings.recurringLoadFailed`,
`goal.loadFailed`, `settings.categoriesLoadFailed`, `reports.loadFailed`,
`reports.forecastLoadFailed`, `dashboard.loadFailed`,
`dashboard.recentLoadFailed`, `import.historyLoadFailed` and
`aiSearch.historyLoadFailed`, ten keys a catalog.
[page-states.md](../page-states.md#every-surface-and-its-failed-sentence)
lists them with their surfaces.

The transaction list and the household page keep the failed states they
had. The Spending Patterns tab's moves onto the component with its own
words, `insights.errorTitle` and *Try again* (`insights.retry`), and so
gains the alert role; `insights.errorBody` is removed.

### What counts as a failure

`readFailed(error)` in `core/utils/firebase-error.utils.ts` is the one test:
true unless the error is a refusal (`permission-denied`) or `aborted`. A
refusal is what an open listener hears when the account signs out under it,
and an abort is the client shutting down; over both a page stays as it last
stood, as 0204 decided. `listenerStopped` now reads the same test for its
console warning.

A page shows the failed state only when **its own read never answered** and
the failure passes that test:

- a failure after the read's first answer keeps the rows it showed and
  shows nothing new;
- a refusal or an `aborted`, before or after an answer, shows no failed
  state;
- every load clears the state before it opens its read.

### A page latches its own failure

The four services that end a stopped read quietly, `CategoryService`,
`GoalService`, `RecurringService` and `SearchAnswerHistoryService`, are
provided in root and opened by many pages and dialogs at once, each on a
listener of its own. Each now records, in the `catchError` that ends the
read, whether that stop was a failure, and offers it as the getter
`lastStopFailed`. It is one fact for every caller and holds for an instant:
a page reads it inside its own subscription's `complete` callback, which
RxJS runs synchronously after the catch that set it, and only when that
subscription never received a `next`. The services still answer `EMPTY`. The
getter is no signal and is never cleared; no template reads it.

Budgets, Reports, the dashboard and `/import/history` hold reads whose
errors still reach them, and set their state in the `error` callback
instead.

### A shared list that already holds rows is shown

`BudgetService.budgets` and `SearchAnswerHistoryService.answers` are lists
other doors fill: the dashboard reads budgets, and the search dialog reads
saved answers. Budgets and `/search-history` therefore draw the failed state
only while the list is empty. The rows another door read are shown, without
a mark.

### The dashboard and Reports are the exception

Their period rows are `TransactionService`'s one shared list, written only
by an answer. A period's read that fails without answering, a period change
included, would leave the last period's rows, or another page's, under the
new label. So each page keeps `periodReadFailed` and shows the failed state
whatever that list holds:

- **Reports** draws `reports.loadFailed` in the bodies of the tabs fed by
  the period's rows: Trends, Categories with its two breakdowns, Monthly,
  and Forecast, whose actual line is drawn from them beside the occurrences
  it reads for itself. The tab strip stays, and Patterns, a read of its
  own, is drawn as it is. *Export* is held with its reason
  ([0217](0217-an-action-with-nothing-to-act-on-is-disabled-with-its-reason-and-delete-all-stays-for-a-household-member.md)).
- **The dashboard** draws `dashboard.loadFailed` where the three totals
  stand and leaves the spending chart and the insights card out of the
  grid, since both draw from the same rows. A failed read also lowers
  `hasLoadedOnce`, so the load after it shows the page's spinner and no
  figure stands under a refetch bar. Budget Progress, Recent Transactions
  and Upcoming Bills read for themselves and are drawn.
- **Forecast** latches per horizon: a horizon change whose rules read fails
  shows `reports.forecastLoadFailed`, not the horizon left's projection.
  While the period's read stands failed the tab draws no forecast at all,
  only the period's failed state, so this one shows once the period has
  answered.

### Recent Transactions has a failed state of its own

The dashboard's Recent Transactions card reads the latest five rows on its
own listener. `recentReadFailed` is latched as the period's is, and the card
then says `dashboard.recentLoadFailed` with a *Retry* of its own where its
rows or its empty state would stand: with nothing read, *No transactions
yet* is not something the page knows. The period's *Retry* opens the recent
read again too when it stands failed, so one press mends everything the
page failed to read.

### Focus after Retry

*Retry* leaves the page as the read opens, and focus drops to the document.
Once the read a *Retry* opened has landed, the page hands focus on through
`focusWhenRendered` with `onlyIfDropped`
([0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)),
so focus the reader has put elsewhere stays there:

| Surface | First choice | Then |
|---|---|---|
| Budgets, Recurring, the category manager | the first row's menu button | the empty state's button, then *Retry* |
| Goals, `/import/history` | the first card's first button | the empty state's button, then *Retry* |
| `/search-history` | the first answer's own button | the empty state's button, the empty state, then *Retry* |
| Reports | the first control in the body of the tab shown | the tab's own label, then *Retry* |
| Forecast | the chosen horizon | the empty state's button, then *Retry* |
| The dashboard's period | a control among the totals, should they hold one | *Retry*, the chosen period, the period picker |
| Recent Transactions | the first row | the empty state's button, then its own *Retry* |

A read that fails again draws *Retry* again, and focus returns to it.

### A client that shut down fails every new read at once

`FirestoreService` keeps `clientGone`, a read-only signal that turns true
on either sign the SDK gives of a shutdown and never turns false: an open
listener ending `aborted`, and a listener refused as it opens with
`failed-precondition`, the SDK's word for a terminated client. The four
`subscribeTo*` methods open through one private `listener()` helper that
sets it before the stream errors.

The SDK gives the second sign only for a client that was terminated. On a
client whose storage was cleared, a listener opened afterwards neither
answers nor fails. So once `clientGone` is true, `listener()` no longer asks
the SDK: the stream ends at once, before the subscribe returns, with a
`failed-precondition` of the helper's own. That code passes `readFailed`,
so every page that opens a read on a gone client shows its own failed state,
never a spinner. One-shot reads and writes are not guarded.

`InsightsService` reads the signal as well. With the client gone, `load`
and `refresh` open no listener, clear the tab's state, lower the spinner
and fail the tab; `needsReload` is true while the tab has failed and the
client is gone. A tab that loaded before the shutdown and is asked for
nothing new keeps its cards.

### Reload page, through `PAGE_RELOAD`

With `needsReload` true the Patterns tab draws `insights.clientGoneTitle`,
*This page lost its connection to your data. Reload to carry on.*, with
*Reload page* (`insights.reload`), which calls the app's `PAGE_RELOAD` seam.
On a device that seam is null, the app having no page to reload: the tab
then draws `insights.clientGoneReopen`, which says to close the app and
open it again, with no action.

### Where it is held

- **The component.** `load-failed.component.spec.ts`: the alert, the
  description, the emitted `retry`, `showAction`, another label and icon,
  the three catalogs, and the layout in a 280px host.
- **The services.** The *a listener that stops* describes of the four
  service specs read `lastStopFailed` inside the subscriber's own
  `complete` for `unavailable`, `aborted` and `permission-denied`, and hold
  two callers each to its own stop.
- **Every page.** `failed-reads.spec.ts` mounts each surface over its real
  service and a `MockFirestoreService` whose `subscribeToCollection` is the
  shared failing listener
  (`core/services/testing/failing-listener.ts`), not a swapped service
  method. For the Budgets, Recurring and Goals tabs, the category manager,
  import history and the saved answers it holds the failed state with no
  empty state and no spinner, silence over `aborted` and
  `permission-denied`, rows kept after an answer, *Retry* opening a second
  listener with focus handed on, and focus back on *Retry* when it fails
  again; for the two shared lists, another door's rows shown. For Reports,
  Forecast, the dashboard and its Recent Transactions card it holds the
  same, with no zero drawn, the failed state on a period or horizon change,
  and the two *Retry* buttons of the dashboard.
- **The gone client.** `firestore.service.spec.ts`, *clientGone*, on the
  real SDK over a client of its own that reaches no server: each of the
  four reads turns the signal on `aborted` and on a terminated client, ends
  at once on a client known gone and asks the SDK for nothing there. `insights.service.spec.ts`, *a load after the
  client shut down*, and `insights-tab.component.spec.ts`, *when the window
  could not be read*, hold the tab's two states, the device's sentence and
  the three catalogs.
- **On the emulators.** `failed-reads.smoke.spec.ts` terminates the real
  client and opens Budgets, Goals and the dashboard: each shows its failed
  state, the dashboard with no summary, chart or insights card and with the
  recent card's own failed state, and `clientGone` is read on both signs. A
  fourth case has the rules refuse a read and finds the page on its empty
  state with no failed state.
- **In a browser.** Journeys 142 and 143 in [../e2e.md](../e2e.md).

## What was rejected

- **A service-wide failed flag a template reads.** The four services are
  shared by pages and dialogs open at once, so a signal on the service
  would paint one page with a dialog's failure, and keep painting it after
  that page's own read had answered.
- **One generic sentence.** *Couldn't load this page* names nothing; a
  dashboard with two reads of its own would say it twice.
- **Fixing #594 in `InsightsService` alone.** That was the first build: the
  service noticed the shutdown and every other page's new read was left
  behind its spinner. The first browser run read exactly that on Reports, a
  period change hanging behind *Loading report data…* with the tab strip
  hidden and Patterns out of reach, so the refusal moved to the seam every
  live read passes through.
- **Asking the SDK and waiting.** A listener opened on a client whose
  storage was cleared never answers, so no timeout short of a guess would
  end it.
- **Erroring the four quiet services' streams** to their pages. 0204 ended
  those reads as completions because their other subscribers have no error
  path; a completion with a fact beside it changes none of them.
- **Moving the transaction list's and the household page's failed states
  onto the component.** Both already pass the criteria; nothing was read
  failing there.

## Consequences

- A failed first read is told apart from an empty account on ten surfaces,
  in three languages, and is announced.
- A page opened after a shutdown ends in a state with words, on every live
  read.
- A new page with a live read needs a `loadFailed` signal, a template
  branch before its empty state, a `retry()` and a focus hand-off;
  [page-states.md](../page-states.md#how-to-add-a-page) is the checklist.
- The Patterns tab's failed state is no longer an empty state, so it has no
  heading of its own.

## Departures from the issues and the plan

- **Every page fails fast on a gone client, not Patterns alone.** The plan
  left the other pages' new reads hanging and drafted a shell-level line as
  a follow-up. The first browser run met the hang on Reports, and the fix
  is in `FirestoreService.listener()`.
- **Recent Transactions has its own failed state.** The plan left cards
  with reads of their own as they were. The first browser run read *No
  transactions yet* over the card's own failed read, and the period's
  *Retry* did not reopen it.
- **The services' fact is a getter named `lastStopFailed`,** not a signal:
  nothing renders it, and it is true only inside one callback.
- **Ten sentences, not nine:** the recent card's is the tenth.
- **#564 asked for the services to publish that the read failed.** They
  record it for the caller whose read stopped, and the page publishes.

## What the browser runs found

Two runs on 2026-12-06 against the emulators (journeys 142 and 143 in
[../e2e.md](../e2e.md)). An emulator listener could not be made to fail
with a code that is no refusal, so journey 142 fails reads at
`FirestoreService.subscribeToCollection` in the page and is
diagnostic-grade; journey 143 is a real shutdown, the origin's Firestore
IndexedDB deleted.

- **The first run** read the failed state with its alert and described
  *Retry* on Budgets, Recurring, Goals, Reports, Forecast, the dashboard,
  import history and search history, focus landing after each *Retry*, and
  no failed state over `permission-denied`. It met two defects on this
  record's surfaces: Recent Transactions read *No transactions yet* over
  its own failed read, and after a real shutdown a period change on Reports
  hung behind its spinner.
- **The second run** read both fixed: the recent card's own sentence and
  *Retry*, the period's *Retry* mending both, and after a shutdown a period
  change drawing all five tabs with no spinner, Patterns offering *Reload
  page* and *Export* held.

## Known gaps

- **A page that goes stale carries no mark.** A listener that stops after
  it answered keeps its rows with one console warning and no notice, and a
  shared list filled by another door is shown as it is. The shell's offline
  line
  ([0215](0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md))
  covers the common cause and nothing covers the rest.
  *Closed by
  [0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md):
  a read that fails after it answered is held open under a mark, and the
  shell says once that what is shown may be out of date, with a Refresh. A
  shared list filled by another door is still shown as it is.*
- **Retry, not Reload, outside Patterns.** On a gone client every other
  page's failed state offers *Retry*, which fails again at once. Only the
  Patterns tab knows to offer *Reload page*, and nothing in the shell says
  that a reload is needed.
  *Closed by
  [0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md):
  every failed state reads whether the client is gone, and offers *Reload
  page*, or on a device says to open the app again.*
- **Upcoming Bills, Budget Progress and the goals AI Insights reads** have
  no failed state. Over a rules read that failed before it answered,
  Upcoming Bills shows its empty state; over a budgets read, Budget
  Progress is not drawn; over a goals read, AI Insights is grounded on no
  goals. The dashboard has no goal card of its own. None is in #564.
  *Closed by
  [0253](0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md):
  the two cards say their read failed, with a Retry, and AI Insights
  says which of the goals and the budgets its summary leaves out.*
- **Forecast has no loading state.** Between *Retry* and the answer it
  shows its empty state or the projection it had.
  *Closed by
  [0253](0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md):
  the tab names what it is loading on its first read and after a Retry,
  and a horizon change keeps the old horizon's figures until the answer.*
- **A refusal or an abort on a period change** leaves the period left's
  rows under the new label on Reports and the dashboard, as 0204 decided
  for a stop that is no failure.
- **A projection fault on `/search-history` no longer lowers its spinner.**
  The page dropped its `finalize`; an error out of the service's own
  projection, which is a defect and reaches the global handler, leaves the
  spinner up.
- **A load on a gone client clears the Patterns tab's cards.** Only a tab
  that is asked for nothing new keeps them.
- **One-shot reads and writes on a gone client are not guarded.**
  *Narrowed by
  [0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md):
  `getPage` and `countDocuments` refuse at once there; the other one-shot
  reads and every write are still not guarded.*
  *Closed by
  [0328](0328-a-client-known-gone-refuses-every-read-and-write-a-save-it-refused-says-to-reload-and-the-shells-line-offers-the-reload-where-no-failed-state-does.md):
  all of them refuse there.*
- **The pass-over is still written twice.** The dashboard's
  `keepsWhatItShowed` tests a refusal or `aborted` in its own words beside
  `readFailed`.
  *Closed by
  [0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md):
  a late failure is held before it reaches the page, so the dashboard's
  two reads keep what they showed on any stop after an answer, and
  `keepsWhatItShowed` is gone.*
- **Not driven in a browser:** the category manager's failed state, whose
  categories the shell has already loaded; a real listener failing with a
  code that is no refusal; the device's sentence; and what a screen reader
  hears. They are the unit specs' and the smoke's.
