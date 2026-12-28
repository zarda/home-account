# 253. A card, a tab and a comparison say what they could not read

**Status:** Accepted, implemented · **Date:** 2026-12-18 · **Issues:** #637, #639, #640

Reference documentation lives in [../dashboard.md](../dashboard.md),
[../forecast.md](../forecast.md), [../page-states.md](../page-states.md),
[../weekly-recap.md](../weekly-recap.md), [../widget.md](../widget.md),
[../goals.md](../goals.md), [../accessibility.md](../accessibility.md),
[../i18n.md](../i18n.md), [../testing.md](../testing.md) and
[../e2e.md](../e2e.md).

Five readers still took a read that failed before it answered for an empty
one. On the dashboard, Upcoming Bills said *Nothing scheduled*, Budget
Progress left the page, and AI Insights wrote as though the account had no
goals. On Reports, Forecast showed its empty state or an old projection
while its read was out, and Monthly's comparison with last year went
without a word. Now each says what it could not read, with a *Retry*, and
Forecast names what it is loading. Three readers behind the dashboard's
cards, the weekly recap, the iOS widget and the AI summary's cache, claim
nothing they did not read either. The findings are rows of tracker #622.

Closes two gaps of
[0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md):
Upcoming Bills, Budget Progress and the goals AI Insights reads had no
failed state, and Forecast had no loading state.

## Context

0214 gave a failed first read a state of its own on ten surfaces and
listed what it left.

- **Upcoming Bills** drew its empty state whenever its window was empty.
  A reader whose rules did not load was told *Nothing scheduled* and
  offered *Add recurring*.
- **Budget Progress** is arranged only while a budget exists, whatever
  emptied the list.
- **AI Insights** took the goals and the budgets as they stood, so a
  summary written over a failed read was grounded on none and read as
  complete.
- **Forecast** branched on failed, then on no rules, then the chart.
  Between opening the tab, or pressing *Retry*, and the answer, an account
  with rules was told it had none. A horizon change redrew the chart at
  once over the new window with the old occurrences, a figure for neither
  horizon.
- **Monthly's comparison** set the prior year's rows to none on a failure,
  which is also what an account with no history a year ago holds.

Three more readers stand behind the same two signals and were not in the
issues. The **weekly recap** reads the budget alerts and the upcoming
window, and over two failed reads would say every budget is on track and
no bill is due. The **iOS widget** is published from the dashboard's
budgets and window, and would be told there are no budgets and nothing
scheduled. The **summary's cache key** carried the goals and not the
budgets, so a summary written before the budgets arrived was served after
they had.

## Decision

### Two facts for each read: *failed* and *not read*

The dashboard keeps, for the bills, the budgets and the goals:

- **failed** (`billsReadFailed`, `budgetsReadFailed`, `goalsReadFailed`):
  the read stopped, before it answered, on a failure. Lowered as each
  opening of the read starts, a *Retry*'s included.
- **not read** (`billsNotRead`, `budgetsNotRead`, `goalsNotRead`): the
  read failed before it answered and nothing has answered since. It stays
  up while a *Retry* is out. An answer lowers it, and so does the read no
  longer being wanted.

With one flag, pressing *Retry* would bring back *Nothing scheduled* and
publish an empty widget for as long as the retried read was out. A card
draws its failed state while both are up and a small spinner while only
*not read* is; the recap, the widget, the AI note and Budget Progress's
place in the grid follow *not read*.
*Amended by
[0282](0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md):
Upcoming Bills draws its spinner from the opening of its first read too.*

`BudgetService` and `GoalService` keep shared lists that another page may
have filled. For those two, *not read* also needs the list to be empty:
any budget in the service's list, or any goal, is shown and described as
it is, whatever became of this page's own read.

A refusal or an `aborted` on a first load sets neither fact and leaves the
card as it stood.

### Upcoming Bills and Budget Progress

Each card takes `loadFailed` and `loading` inputs and a `retry` output.

- **Upcoming Bills** draws `dashboard.upcomingLoadFailed`, *Couldn't load
  upcoming bills*, in `app-load-failed`, in place of its rows, its empty
  state and its note of older occurrences.
- **Budget Progress** keeps its place in the grid while the budgets are
  not read and draws `budget.loadFailed`, *Couldn't load budgets*, under
  its heading and beside *Manage*.

Each *Retry* opens one new listener. Once it lands, focus that was dropped
goes on: in Upcoming Bills to the first row, else the empty state's
button; in Budget Progress to *Manage*. A read that fails again draws
*Retry* again and focus returns to it. A budgets *Retry* that answers with
no budget takes the card off the page, and focus goes where it goes from a
card that was hidden: the next card's menu in page order, else
*Customize*. A bill link that waited on the failed read lands once its
*Retry* is answered.

### A Retry that ends without an answer stands failed

A reopened read that stops unanswered stands failed again, whatever
stopped it. After a failure that is the same state as before. After a
**refusal** it keeps the failed state and its *Retry*: letting the read go
would draw *Nothing scheduled*, or take Budget Progress off the page, with
no way back, since the period's *Retry* reopens only reads that stand
failed. After a **shutdown** the failed state offers *Reload page*
([0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md)).

### The period's Retry mends everything

`retryPeriod()` opens again each of the recent rows', the bills', the
budgets' and the goals' reads that stands failed, beside the period's own.
A read that answered is left alone. Focus follows the period's read.

### The weekly recap leaves out a line it cannot vouch for

`app-weekly-recap` takes `budgetsNotRead` and `billsNotRead`. While one is
up its line is not drawn, a held *Retry* included, and it is back once the
read answers.
*Amended by
[0282](0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md):
the bills line is left out while the first bills read is out as well.*

### The widget is told only what was read

The widget is held, and nothing is published, until each read whose card
is shown has **answered**: the bills read, and the budgets read unless a
budget is already held. The hold stands from the page's opening, not from
a failure. The period's read can answer first on a cold open, and a
snapshot published then would say *no budgets* and *nothing scheduled* of
lists nobody had read; a failure after it would leave that on the home
screen. So the widget keeps its last figures through a pending read, a
failure, a held *Retry* and a refusal alike, and an account with no rule
and no budget is published once both reads have answered empty.

A hidden card is left out of the snapshot whatever its read did, so it
holds nothing back and leaves the home screen at once. Hiding Budget
Progress does not stop the budgets read, which the banner, the recap and
AI Insights still use.

### AI Insights still answers, and says what it left out

The card writes its summary over what was read and heads it with a note:
`ai.goalsLeftOut`, *Goals couldn't be loaded, so these insights leave them
out.*, or `ai.budgetsLeftOut`, or `ai.goalsAndBudgetsLeftOut`. The note is
an `app-load-failed` with the class `left-out-note`, so it is an alert and
its *Retry* is described by it. Its *Retry* opens again only the goals and
budgets reads that stand failed; while they are out the sentence stays and
the button does not. Nothing is said for an account that simply has no
goals, where another page had filled the list, or under three rows, where
there are no insights.

Focus after the note's *Retry*: back to it if a read failed again; else to
the card's refresh button, or to its heading while refresh is disabled
over a summary being written again.

### The summary's cache key

The key is now

```
ai-summary-<period>-<locale>-<grounding>-<provider>-leaves-<what>-<goals>-<budgets>-<transactions>
```

- **`leaves-<what>`** is `nothing`, `goals`, `budgets` or
  `goalsAndBudgets`. A partial summary is kept under a key of its own and
  is never served once the missing read has answered, even with nothing.
- **`<budgets>`** is a fingerprint of what the prompt reads of each
  budget: its id, category, limit, currency and name. A summary written
  before the budgets arrived is not served once they have.

The format changed, so a summary cached under the old key is simply not
found.

**A stuck *Generating insights…* was fixed on the way.** A cache hit supersedes a
generation still in flight, and the superseded run no longer lowers the
generating state when it returns. The cache hit now lowers it.

### Forecast names what it is loading

`isLoading` is raised as the tab's first read opens and as a *Retry*
opens one, and lowered by the answer or by any stop, a refusal included.
While it is up the tab draws `app-loading-spinner` with
`reports.loadingForecast`, *Loading forecast…*, after the failed state and
before the empty one.

**A horizon change draws no spinner.** One would take the place of the
toggle just pressed and drop focus. The chart, its table and the projected
net are drawn over `drawnHorizon`, which follows the chosen horizon only
once that horizon's read answers, so the old figures stay whole until
then.

**A refused horizon change puts the toggle back.** A stop before the
answer that is no failure draws no failed state, so the toggle returns to
the horizon that is drawn; it would otherwise name a window the chart is
not of. A horizon change that **fails** keeps the toggle on the horizon
chosen, over its failed state (0214).

**A horizon change that fails hands focus to *Retry*.** The failed state
stands in place of the chart and its toggle group, so the toggle just
pressed leaves the page with focus on it. `subscribeOccurrences` takes
`changed` for a read that `setHorizon` opened, and when such a read stops
on a failure before it answers it calls `focusAfterRetry()`, as a retried
read that fails again does: focus that was dropped lands on
`.load-failed-landing`, and focus the reader had put anywhere else stays
there. The tab's **first** read passes no `changed`: its failure follows
no press, and moves no focus. A refused change moves none either, the
toggle group staying on the page.

### Monthly says when last year could not be read

Reports keeps `priorYearFailed`, set when the read of the same window a
year back fails before it answers, and cleared as each load starts, a
period change included. The Monthly tab then draws
`reports.priorYearLoadFailed`, *Couldn't load last year's figures to
compare with*, in `app-load-failed` under *Monthly Details*' heading and
over the table. It stands there on a phone too, where the column is never
drawn but the chart's bars for last year are missing all the same.

Its *Retry* opens that read alone: the period's *Retry* is not on screen
when the period itself loaded. Focus then goes to *Retry* again if the
read failed again, else to the table's container where that is a scroll
region, else to the Monthly tab's label. The period's *Retry* still opens
both reads.

An account with no rows a year ago reads as it did. So does a refusal or
an `aborted`.

### Where it is held

- **The dashboard, over real services.** `failed-reads.spec.ts`, *under
  the dashboard*: *in its Upcoming Bills card (#637)* and *in its Budget
  Progress card (#637)*, in en, ja and tc, with the refused and the
  shut-down *Retry*; *on the period's Retry (#637)*; *in what it tells the
  weekly recap (#637)*; *in what it publishes to the widget (#637)*, from
  a cold open on; *in its AI Insights card (#637)*; and *in what it tells
  of the goals read (#637)*.
- **The cards.** *a read of the rules that failed* in
  `upcoming-bills.component.spec.ts` and *a read of the budgets that
  failed* in `budget-progress.component.spec.ts`;
  `weekly-recap.component.spec.ts` for each line left out and brought
  back; `ai-summary.component.spec.ts`, *what the summary leaves out
  (#637)* and *cacheKey, over what the summary leaves out (#637)*, the
  generating state among them.
- **Forecast.** `forecast.component.spec.ts`, *its states, in the order a
  read moves through them*: the named spinner in three languages, the
  chart, the empty state, the failed state, *Retry* held, a refusal
  leaving no spinner, and six horizon cases: the old figures kept until
  the new horizon answers, the toggle put back on a refusal and kept on a
  failure, *hands focus, dropped as the horizon pressed left with the
  chart, to Retry when the new horizon's read fails*, *leaves focus where
  the reader put it when the new horizon's read fails*, and *takes no
  focus for Retry when the first read fails, a failure no press of the
  reader led to*.
- **Monthly.** `failed-reads.spec.ts`, *in its comparison with last year
  (#640)*, and `monthly-comparison.component.spec.ts`, *when last year's
  figures could not be loaded (#640)*, with the sentence whole in a 320px
  page at text size 1.3 in three languages.
- **On the emulators.** `failed-reads.smoke.spec.ts`: *says the forecast
  is loading, then that it could not be loaded when its first read fails,
  and draws it after a Retry*, and *says the comparison with last year
  could not be loaded when its first read fails, beside the months it has,
  and compares after a Retry*.
- **In a browser.** Journeys 181, 183 and 184 in [../e2e.md](../e2e.md),
  run on the emulators in the desktop browser pane, out of view, and read
  from the DOM, with a stand-in failing the reads each names.
  - **181, the dashboard's cards:** its nine steps passed. Step 9 is
    diagnostic-grade, a provider answering from the page. Not read: the
    AI note for the budgets and for both, the note in Japanese and
    Traditional Chinese, a *Retry* that is refused, and the period's
    *Retry* opening the cards' reads.
  - **183, Forecast:** steps 1 to 3, 5 and 6 passed. Step 4 did not at
    first: a horizon change that failed left focus on the document. It
    was fixed on this branch (`1a9ed589`, its cases in `4ac2e6ee`) and
    the step read again, with focus on *Retry*. Not read: the loading
    words in Japanese and Traditional Chinese, and a phone's width.
  - **184, last year's figures:** its five steps passed, at 1024 by 768
    and at 320 by 640 with text size 1.3. Not read: the sentence in
    Japanese and Traditional Chinese, and a period other than *This
    Month*.

## What was rejected

- **Holding AI Insights back** while goals or budgets are missing. The
  issue offered it. The period's rows are read, and a summary of them is
  worth having with a sentence that says what it leaves out.
- **One flag for each read.** Above: a held *Retry* would read as an
  empty account.
- **Holding the widget only once a read had failed.** The first build did,
  and a review found the cold open that publishes an empty snapshot before
  the failure arrives.
- **Letting a refused Retry go,** as a refusal on a first load is let go.
  The card would lose its *Retry* with nothing read.
- **A spinner on a horizon change.**

## Consequences

- The dashboard says of each of its reads whether it was made, and
  nothing downstream of a read that was not made speaks for it.
- A reader who presses a card's *Retry* sees a spinner, never the empty
  state, until the read answers.
- A new card with a read of its own needs the two facts, the two inputs
  and a place in `retryPeriod()`.
- A new reader of the budgets or the bills, as the recap and the widget
  are, asks *not read* before it counts none.

## Departures from the issues and the plan

- **Three readers further than #637:** the recap, the widget and the
  cache key.
- **The widget waits for an answer,** not for a failure. The plan held it
  only while a read was missing after a failure.
- **A Retry that ends in a refusal stands failed.** The plan let a
  refusal leave the card as it stood on a retry as on a first load.
- **The empty state's words are *Nothing scheduled*,**
  `dashboard.noUpcomingBills`. The issue and the plan quote it as *No
  upcoming bills*.
- **The refused horizon change,** and the generating state, were found in
  review and are not in the issues.
- **Focus after a horizon change that fails** was found in the browser
  run, journey 183, and is not in the issues or the plan.

## Known gaps

- **Upcoming Bills still shows *Nothing scheduled* while its first read
  is out.** The spinner covers a read reopened after a failure. Before
  the first answer the card has no loading state, as before this record.
  *Closed by
  [0282](0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md):
  the spinner stands from the read's opening to its first answer, and the
  recap leaves its bills line out for as long.*
- **The two cards' spinners are named generically.** Each passes no
  message, so the spinner is named `common.loading` and not by what
  loads.
  *Closed by
  [0282](0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md):
  each is named for what it loads, in words drawn under it.*
- **Focus after the comparison's Retry can land on the tab's label** when
  the returning column is what makes the table scroll: the container is
  made a scroll region by an observer of its size, which can run after the
  render that focus is handed on in.
  *Closed by
  [0297](0297-five-landings-0201-and-0253-left.md):
  the table is measured in the render its column returns in, ahead of the
  hand-off, so focus finds it where it scrolls. The order of landings stands.*
- **The budgets fingerprint can cost one generation on a cold load.**
  When the period's rows arrive before the budgets, a summary is written,
  and written again once the budgets arrive.
  *Closed by
  [0307](0307-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  the summary waits for the budgets' first read to end and asks once.*
- **After a refused horizon change the Forecast holds no live read.** It
  keeps its last figures, and they follow no later change to the rules
  until a horizon is pressed.
  *Closed by
  [0307](0307-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  the read of the horizon drawn is opened again, once.*
- **The dashboard's *vs previous period* line still leaves quietly** if
  that read never answers.
  *Narrowed by
  [0307](0307-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  a read that fails before it answers draws a line with a *Retry*. One
  that never answers, or is refused, still leaves quietly.*
- **Not driven on a device.** The widget's hold is the specs'; no
  simulator run was made.
