# Cash-flow forecast

The Forecast tab on Reports projects the recurring rules forward: scheduled
occurrences over the next 30, 60, or 90 days, blended with the selected
period's actuals, as one running-net line chart. It is a *live projection
from declared rules* — unlike the Insights tab, which runs detectors over
history and persists snapshots, the forecast stores nothing and recomputes
on every look
(see [ADR 0022](ADR/0022-the-forecast-baselines-at-zero-today.md)).

## What is plotted

- **Actuals to date** (solid): the selected period's transactions as a
  cumulative net, from the period start up to today.
- **Projected change** (dashed): the cumulative net of scheduled
  occurrences, **starting at zero on today's tick**. The dataset split at
  today is deliberate — the solid line ending where the dashed one begins
  is the today marker.

Each plotted point is the running total on the **last day it stands for**.
That is one day per point for an ordinary period; see
[Granularity](#granularity) for the wider ones.

**Why zero at today:** the app has no account-balance concept — periods
have income and expense, nothing global carries an opening balance. A line
that pretended to be a balance would be an invented number. What the
schedule honestly knows is the *direction and size of upcoming change*, so
that is what the chart shows, and the on-page note says so.

## The chart as text

The canvas is an image named by the tab's own words: `role="img"` and
`aria-label` from `reports.forecast` (*Cash-flow Forecast*), since its card
has no heading and none was added. Under it stands the shared
`app-chart-data-table`: a text button, *Show as table*, closed at first,
that opens the chart's points as a real table and turns to *Hide table*.
The words alone say whether it is open; the button carries no
`aria-expanded`
([ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md);
[ADR 0249](ADR/0249-a-chart-has-a-name-a-table-of-its-points-and-a-second-cue-for-each-series.md); [accessibility.md](accessibility.md#a-chart-reads-as-text)).

- **The caption** is the canvas's name, *Cash-flow Forecast*.
- **The columns** are *Date* (`common.date`), *Actuals to date* and
  *Projected change*, the series' own names.
- **The rows** are the chart's points, one per bucket, up to the 200 of
  [Granularity](#granularity), each headed by the axis's own date (the day
  a bucket ends on) and holding the two running totals in the reader's
  currency. A point a series has no value for is an empty cell: the actuals
  after today, the projection before it.
- **A long table scrolls inside its region.** The table stands in a box at
  most `20rem` tall that scrolls both ways; once it overflows, the box is a
  scroll region and a tab stop the arrow keys scroll, so 200 rows never
  lengthen the page. The region has a name of its own, *Cash-flow Forecast,
  scrollable table* (`common.tableScrollArea`), apart from the table's
  caption, and the column heads stay at the top of the box while the rows
  scroll under them
  ([ADR 0313](ADR/0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md)).
- **It follows the chart.** The rows are built from the same series and
  labels the chart reads (`tableRows` beside `chartData`), so a horizon
  change from 30 to 90 days, or a new period, rebuilds both.
- **Its rows are built only while it is open.** The table writes its state
  to the component's `tableOpen`, and the component hands it `tableRows`
  while that is true and one empty list while it is not
  (`shownTableRows`), so a closed table formats none of up to 200 points
  on each change of the chart.
- **A tooltip prints the cell's figure.** A point's tooltip line is its
  series' name and the amount through `CurrencyService.formatCurrency`,
  the call the table's cell makes, so the two agree on the symbol, the
  grouping and the currency's decimal places. A point with no finite value
  prints no line, as its cell is empty. The axis keeps the short form, the
  symbol and a grouped number
  ([ADR 0302](ADR/0302-a-charts-tooltip-prints-its-tables-figure.md);
  [locale-formatting.md](locale-formatting.md)).
- **A point with no value has no tooltip line to print.** The chart reads
  its points by index (`interaction: { mode: 'index', intersect: false }`),
  and Chart.js leaves an element it skipped out of what a pointer makes
  active. Each series holds such points, the actuals after today and the
  projection before it, so a past day's tooltip is the actuals' line alone
  and a future day's the projection's. The empty label the callback would
  return for one is never asked for; it stays as the answer should a point
  ever be made active by hand
  ([ADR 0313](ADR/0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md)).

`forecast.component.spec.ts`, *its points as a table*, holds the disclosure
under the chart and closed, the caption and the column heads, one row per
point against the chart's labels and series with the empty cells, and the
rows rebuilt on a horizon change; *names its canvas an image by the
Forecast's own words, the card having no heading* holds the name.
`chart-data-table.component.spec.ts` holds the 200-row table as a named tab
stop, its region's own name in three languages and its heads at the top of
the scrolled box. *builds its rows only while the table is open* holds
that no point is formatted for a closed table, *grounds the table's sticky
column heads in the card's own colour* the heads' ground, and *a point with
no value, under a pointer* what Chart.js makes active on a past and on a
future day.

## The seam rules

- Occurrences **on or before today are dropped** from the projection. The
  catch-up engine posts those as real transactions
  (see [recurring.md](recurring.md)); counting them in the projection as
  well would double them at the seam.
- Occurrences past the horizon are dropped; the horizon toggle (30/60/90
  days) swaps the underlying listener rather than stacking subscriptions.
- Days are walked as local calendar days, never raw millisecond
  arithmetic, so DST transitions neither skip nor duplicate a tick. The
  series builder (`forecast-series.utils.ts`) is covered in both
  zone-shifted `test:dates` runs. Bucketing happens *after* the walk and
  only selects from it, so it cannot reintroduce millisecond drift —
  which is why the bucket rungs are counted in whole days rather than
  calendar months.
- The occurrence query closes on the **last millisecond of the final day
  the chart draws** — `endOfDay(addDays(startOfDay(now), horizonDays))`,
  the ADR 0026 rule — so the supplier and the builder agree on where the
  horizon ends. While the query closed `N × 24h` from the current instant
  instead, the two disagreed from the current time of day to the end of
  that final day: an occurrence stamped later in the day than "now" was
  absent, the final tick rendered flat, and `projectedNet` was short by
  that rule's amount until the page was reloaded later in the day. Across
  a DST fall-back the whole final day dropped (#267).

## Granularity

The chart draws **at most 200 points**, whatever period is selected
(see [ADR 0054](ADR/0054-a-forecast-tick-spans-a-fixed-duration.md)). The
builder walks whole days as it always has, then folds the finished arrays
into buckets of a fixed width, picking the first rung of **1, 7, 30, 365
days** that fits under the ceiling.

| Period (90-day horizon) | Rung |
|---|---|
| This Month | 1 day |
| This Year, seen early in the year | 1 day |
| This Year, seen in December | 7 days |
| A past year, e.g. 2015 | 30 days |
| A period opening more than ~15 years back | 365 days |

Three things the fold does not disturb, by construction:

- **It selects, never recomputes.** A bucket's value is the running
  cumulative on its last day — a figure the daily walk actually reached.
  Averaging a cumulative series would produce a number in no day's ledger.
- **Boundaries are walked outward from today**, so one lands exactly on it
  and the two datasets still meet there (ADR 0022).
- **The first and last points are always emitted**, so the chart still
  opens on the period start and still closes on today plus the horizon.

At rung 1 the fold selects every index, so a period inside the ceiling
plots exactly as it did before bucketing existed — this is not a special
case in the code, just the ladder's first rung.

When a point spans more than a day the chart says so beneath it.

**The pickers are bounded.** The period selector's month and year pickers
run from the month of the account's oldest row, never later than the
current month, to 31 December next year
([ADR 0165](ADR/0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md)).
The chart opens on the period's start, so it now spans at most the
account's own history and the horizon, well inside the top rung's reach of
roughly two centuries. There are two exceptions. A row dated centuries back
by mistake takes the floor with it: the transaction form takes any year,
and the floor follows the oldest row wherever it is. And offline, or when
the read of the oldest row fails, the pickers keep the cap but have no
floor, so the year picker pages back to any year and a period past the top
rung's reach can be picked again.

**What this does not fix.** One granularity is used on both sides of
today, so the projection's share of the width is `horizon / span`
whichever rung is picked — a period that closed years ago still spends
most of its width on history. That is the accepted cost of every tick
meaning the same duration; the readable number for that case is the
projected-net line beneath the chart. ADR 0054 records the alternatives.

## Multi-currency

Occurrence amounts convert to the display currency at current rates;
actuals use their write-time base-currency snapshot (`amountInBase`), the
same split the rest of the app uses.

## Lifecycle

The tab body sits behind `matTabContent`, like Insights and for the same
reason: `getNextOccurrences` opens a live Firestore listener (and
republishes the shared recurring signal), so it must only exist while the
tab does. The subscription closes on horizon change and on destroy.

## The tab's states

The tab's template tests four states in this order
([page-states.md](page-states.md)):

| State | Shows when | Draws |
|---|---|---|
| Failed | the rules read for the horizon chosen stopped, before it answered, on a failure (`loadFailed`) | `app-load-failed` with `reports.forecastLoadFailed`, *Couldn't load the forecast*, and *Retry* |
| Loading | the tab's first read, or one a *Retry* opened, is still out (`isLoading`) | `app-loading-spinner` with `reports.loadingForecast`, *Loading forecast…* |
| Empty | the read answered and no rule is active | the empty state, *Nothing scheduled to project*, with its button |
| The chart | otherwise | the chart, its table and the projected net |

While the period's own read stands failed, Reports draws the period's
failed state in place of the whole tab
([page-states.md](page-states.md#the-dashboard-and-reports)).

- **Loading is raised by the first read and by Retry,** and lowered by the
  answer or by any stop, a refusal included, so no stop leaves the spinner
  behind. Before it existed, an account with rules was told for a moment
  that it had none.
- **A horizon change raises no spinner.** One would take the place of the
  toggle just pressed and drop focus. The chart, its table and the
  projected net are drawn over `drawnHorizon`, the horizon the occurrences
  held were read for, which follows the horizon chosen only once that
  horizon's read answers. Until then the old horizon's figures stay whole;
  the old occurrences spread over the new window would be a figure for
  neither.
- **A horizon change that fails** shows the failed state, with the toggle
  on the horizon chosen; *Retry* reads that horizon again. The failed
  state stands in place of the chart and its toggle group, so the toggle
  just pressed leaves the page; focus dropped there is handed to *Retry*
  (`.load-failed-landing`), as after a retried read that fails again.
  `setHorizon` opens its read with `changed` set, and
  `subscribeOccurrences` calls `focusAfterRetry(false)` when such a read
  stops on a failure before it answers: no *Retry* stood focus anywhere for
  it, so it moves focus from the document alone. Focus the reader has put
  anywhere else stays there, the page's heading included.
- **The first read's failure moves no focus.** It follows no press of
  the reader's, so the failed state is drawn and focus stays where it
  was.
- **A horizon change that is refused,** or aborted, before it answers
  draws no failed state, so the toggle goes back to the horizon that is
  drawn. The read of that horizon is then opened again, once, so the figures
  kept follow a later change to the rules: the old listener was closed as
  the new horizon was pressed. A refusal of the reopened read opens nothing
  more, so a refusal that repeats, as under an account signing out, cannot
  loop; a failure of it draws the failed state with its *Retry*, focus
  going to the *Retry* as after a horizon change that failed. The refused
  *Retry* of a horizon change that failed is reopened the same way: its
  refusal lowers the failed state over the old horizon's figures, which
  are as unlistened to. What decides is that some read has answered since
  the tab opened, not which press opened the refused one ([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)).
- **While a retried read is out,** focus stands on the heading of the page
  the forecast is drawn in, Reports' `h1.page-title`, found by
  `pageHeadingOf` at the press and taken without a scroll: the forecast
  has no heading of its own. The *Retry* of a horizon change that failed
  is the same *Retry* and holds the same way.
- **After Retry,** focus goes on from that heading to the chosen horizon,
  else the empty state's button, else back to the failed state. Focus the
  reader moved meanwhile stays
  ([ADR 0299](ADR/0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)).
- **A failure after the read answered** changes nothing here: the rules
  read is held, the chart keeps its figures, and the shell's line says
  they may be out of date ([page-states.md](page-states.md#stale)).
- **On a client that shut down** the failed state offers *Reload page*.

`forecast.component.spec.ts`, *its states, in the order a read moves
through them*, holds the named spinner in en, ja and tc with no empty
state and no canvas, the chart, the empty state, the failed state, *Retry*
held and failing again, a refusal leaving no spinner, and six horizon
cases: the old figures kept until the new horizon answers, the toggle put
back on a refusal and kept on a failure, and, for focus, *hands focus,
dropped as the horizon pressed left with the chart, to Retry when the new
horizon's read fails*, *leaves focus where the reader put it when the new
horizon's read fails* and *takes no focus for Retry when the first read
fails, a failure no press of the reader led to*.
`failed-reads.smoke.spec.ts` holds, on the emulators, *says
the forecast is loading, then that it could not be loaded when its first
read fails, and draws it after a Retry*
([ADR 0253](ADR/0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md)).
The focus after a failed horizon change was found in a browser, journey
183 in [e2e.md](e2e.md), where a real Space on a real toggle lost the
button the reader was on.

## Known gaps

- After a horizon change is refused, or the *Retry* of a failed one is,
  and the read reopened for the horizon drawn is refused too, the tab holds
  no live read. It keeps its last figures, which follow no later change to
  the rules until a horizon is pressed. The reopen is bounded at one.
- A refused first read, or the refused *Retry* of a first read that failed,
  opens nothing again: no read has answered, so there are no figures to
  keep live.
- Amounts are taken as scheduled; variable-amount rules (a fluctuating
  utility bill) project at their configured amount.
- Only *declared* rules project. A detected-but-unconverted subscription
  is invisible here — converting it from the Patterns tab
  (see [recurring.md](recurring.md), "From detection to a rule") brings it
  into the forecast.
- No persistence: there is no history of what past forecasts predicted.
- A period that has already closed still pairs stale actuals with a
  projection that starts today. Bucketing makes that readable rather than
  resolving it.
