# 249. A chart has a name, a table of its points, and a second cue for each series

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #565

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../forecast.md](../forecast.md), [../i18n.md](../i18n.md),
[../page-states.md](../page-states.md), [../testing.md](../testing.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

The app draws four charts on a canvas, and none of the four had a role, a
name or anything a screen reader could read. Two of them, Forecast's line
and Spending Analysis's *Income vs Expenses Trend*, had no text beside
them that gave their points. And two told their series apart by colour
alone: Spending Analysis drew income and total expenses as two lines alike
but for green against red, and Monthly Comparison drew its bars the same
way and told this year from last by fill opacity. Each canvas is now an
image with a name: Forecast's by the words *Cash-flow Forecast*, the other
three by their card's heading. Under Forecast's chart and under Spending Analysis's
stands a text button, *Show as table*, that opens a real table of the
chart's points, one row a point, in the reader's language and currency,
inside a scroll region. One shared component, `ChartDataTableComponent`,
draws it for both. And each series carries a second cue: Spending
Analysis's income is a solid line with round points, total expenses a
dotted line with square points, the savings rate its own dashes; Monthly
Comparison's year is told by fill, this year's bars filled and last
year's hollow, and its kind by hatch, income plain and expenses hatched.
The donut and Monthly Comparison gain a name and keep the text they
already had, their legend rows and the *Monthly Details* table. The
finding is draft
[F2](../ui-audit/ledger-2026-11.md#f2-the-forecast-and-analysis-charts-say-nothing-to-a-screen-reader-and-two-charts-tell-their-series-apart-by-colour-alone)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
and a row of tracker #622.

Applies
[0244](0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md):
the table stands in a box that takes `appScrollRegion`, the directive that
record wrote, so a table longer or wider than its box is a tab stop and a
region named by the table's caption while it overflows, and neither once
it fits. The directive is not changed. The box scrolls both ways, so a
long table overflows downward, and there 0244's Home and End, which the
directive handles only on a host that overflows sideways and not
downward, are left to the browser, which spends them on the box.

Keeps the order of
[0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md),
*Focus after Retry*: on Reports, focus goes to the first control in the
body of the tab shown and, where the body has none, to the tab's own
label. Spending Analysis's body used to hold no control, so after a failed
read's *Retry* on the Analysis tab focus took the tab's label. The body
now holds the table's button, its first control, and focus lands there.
The order is 0214's as it was; what moved is what the Analysis body holds
(*Consequences*).

Keeps the point ceiling of
[0054](0054-a-forecast-tick-spans-a-fixed-duration.md): Forecast's series
draws at most 200 points, `MAX_FORECAST_POINTS`, and its table has a row a
point, so at most 200 rows.

Closes a gap of
[0164](0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md),
in part. Its *Known gaps* records that a chart bar's fill is held to
nothing, and that the two years are told apart by fill alpha, position
and the legend. The two years are now told apart by a hollow bar and a
2px edge, and the two kinds by a hatch. The fills are still held to no
contrast: the edges, in the palette's `-text` steps, carry the 3:1 as
0164 set them, and the hatch's lines are drawn in the same edge colour.

Follows 0207, whose walk read the canvases in row A12 and the series'
colours in row A95, and drafted both as F2.

## Context

### What the issue read

#565 was read in a browser against the emulators on 2026-11-21, on
`/reports`, signed in as the seeded demo account: the canvases at 1024px,
light, English, text size 1; the series' colours at 375px in light high
contrast and dark high contrast.

- **No canvas had a name.** The audit's accessible-name probe,
  `docs/ui-audit/tools/probes/p5-names.js`, which reads each canvas's
  role, name and fallback as axe computes them, found none on any chart.
  `forecast.component.html`, `spending-analysis.component.html`,
  `monthly-comparison.component.html` and `spending-chart.component.html`
  each drew a bare `<canvas baseChart>`.
- **Two charts had no text for their points.** The donut, which the
  dashboard and Category Breakdown share through `SpendingChartComponent`,
  has its category rows beside it, and Monthly Comparison has its
  *Monthly Details* table. Forecast had one sentence, the scheduled items'
  sum over the horizon. Spending Analysis had three totals and a top-five
  list, and nothing of the trend's days or months.
- **Income and expenses were green and red, and nothing else.**
  `SpendingAnalysisComponent.chartData()` drew income in the palette's
  income edge and total expenses in its expense edge, both solid lines
  with the same point radius. The edges read the `-text` tokens (0164):
  `#15803d` and `#b91c1c` in light and light high contrast, 1.29:1 apart
  in luminance, and `#86efac` and `#fca5a5` in dark and dark high
  contrast, 1.35:1. Green against red is the pair the commonest colour
  blindness confuses.
- **The two years were one colour at two opacities.**
  `MonthlyComparisonComponent.chartData()` drew income and expenses the
  same way, and last year's bars as this year's at 0.35 in place of 0.8,
  with the same 1px edge.
- **Forecast alone gave a series a second cue**: its projection is dashed,
  `borderDash: [6, 4]`.

The issue's acceptance criteria, each answered under *Where it is held*:

1. Forecast's and Spending Analysis's canvases each have an accessible
   name and a text alternative, as the accessible-name probe or axe reads
   them.
2. Each point the two charts draw is reachable as text by keys, in en, ja
   and tc.
3. Income and expenses differ by line or point style in Spending
   Analysis, and Monthly Comparison's two years by more than opacity.
4. A spec reads each dataset's style, not only its colour.

### Why no case saw it

The four components' specs read `chartData()` for its labels, its values
and its colours, and Monthly Comparison's case *mutes last year in the
fill alone, so its bars keep the opaque series edge* held the opacity as
the intended look. No case read a canvas's role or name, and the axe
passes over Reports and the dashboard ran green over the bare canvases:
axe asks no name of a canvas that has no role.

## Decision

### One shared table behind a text button

`src/app/shared/components/chart-data-table/chart-data-table.component.{ts,html,scss}`
(`b41c8ecc`), selector `app-chart-data-table`, standalone and `OnPush`.

- **A disclosure, closed at first.** A `mat-button` of `type="button"`,
  `.chart-data-table-toggle`, says *Show as table* (`common.showAsTable`)
  while the table is closed and *Hide table* (`common.hideTable`) while it
  is open. It carries `aria-expanded` always, `false` or `true`, and
  `aria-controls`, naming the table's box, only while that box exists. The
  closed state has no table in the tree at all: the box stands inside an
  `@if (open())`. So `aria-controls` never points at nothing. Opening
  leaves focus on the button, and so does closing.
  *Amended by
  [0268](0268-four-small-holds-and-what-two-width-cases-assumed.md):
  the button carries no `aria-expanded`; its words alone say the state.*
- **A real table.** A `<caption>` with the chart's own name, a header row
  of `<th scope="col">`, the row headers' column first, and in each body
  row a `<th scope="row">` and a `<td>` per value. A value the chart does
  not have is an empty cell, with no child: never a dash and never a zero,
  either of which a reader would take for a figure.
- **In a scroll region.** The table stands in
  `div.chart-data-table-scroller`, which takes `[appScrollRegion]` with
  the caption's id. Its stylesheet caps its block size at `20rem` and
  gives it `overflow: auto` both ways, so a long table and a wide one each
  scroll inside it and never the page. While it overflows, the directive
  makes it a tab stop and a region named by the caption; a short table
  that fits is neither.
- **Plain data in, nothing formatted inside.** Three required inputs:
  `caption` (a string), `columns` (the heads, the row headers' column
  first) and `rows`, each a `ChartTableRow`, `{ header: string; cells:
  readonly (string | null)[] }`. The caller formats every value; the
  component formats nothing and knows no chart.
- **Its own ids.** A module counter gives each instance
  `chart-data-table-caption-N` and `chart-data-table-region-N`, so two
  tables in one document never share an id.
- **Its look.** Cells padded 8px by 12px with a 1px `--border-primary`
  line under each; column heads in `--text-muted` at weight 600 and
  `--text-sm`, as *Monthly Details*' heads are; numbers at the end with
  tabular figures, row headers at the start, every cell `white-space:
  nowrap`. Logical properties only.

Why a disclosure and not a table that is always there: Forecast's table is
up to 200 rows, and on a phone either table would push the card's summary
and the rest of the tab a long way down for every reader, to serve the
readers who want the figures. Closed, it costs one button. Why a real
table and not a list: a screen reader reads each cell with its column's
head and its row's head, so *Projection* and the date come with each
figure; a list would have to spell them out in every item.

### Forecast's rows are its points

`ForecastComponent` (`b41c8ecc`) gains two computeds beside `chartData`:

- `tableColumns`: `common.date`, then the two series by their legend's
  words, `reports.forecastActualSeries` and
  `reports.forecastProjectedSeries`, read through `TranslationService.t`
  as the datasets' labels are.
- `tableRows`: from the same `series()` and `bucketLabels()` the chart
  reads, one row per bucket, headed by the axis's own label, with the
  actuals to date and the projection through
  `currencyService.formatCurrency` in the reader's currency, the formatter
  the card's summary uses. The series marks the actuals after today and
  the projection before today as `null`, and those cells are empty.

The table stands directly under `.chart-container`, before the bucket
note and the summary, captioned with `reports.forecast`'s words. A horizon
change recomputes `series()`, so the rows follow it: at 30 days the table
has the 30-day buckets, at 90 the 90-day ones. A period that opened long
ago is bucketed by 0054 to at most 200 points, so the table's longest form
is 200 rows, and that table runs past its 20rem box and is a region.

### Spending Analysis's rows are its days or its months

`SpendingAnalysisComponent` (`1647205f`) gains the same two computeds:

- `tableColumns`: the axis's own unit first, `common.date` at day
  granularity and `common.month` at month granularity (the chart plots
  days over a range of 45 days or fewer and months over a longer one),
  then `common.income` and `common.totalExpenses`, and
  `reports.savingsRate` only when `showSavingsSeries()` is true, that is,
  only when the chart draws that line: at month granularity with at least
  one month that had income.
- `tableRows`: one row per point of `trendData()`, the series the chart
  plots, headed by the point's axis label, with income and total expenses
  through `formatCurrency` and, where the savings rate stands, the month's
  rate to one decimal with a percent sign, as the chart's tooltip shows
  it. A month with no income has no rate, the chart leaves a gap there,
  and the table an empty cell.

The table stands under the chart inside the card's `mat-card-content`, so
it shows only in the state that draws the chart, captioned with
`reports.incomeVsExpensesTrend`'s words.

### Three new catalog keys

`common.showAsTable` (*Show as table*, *表で表示*, *以表格顯示*),
`common.hideTable` (*Hide table*, *表を隠す*, *隱藏表格*) and
`common.month` (*Month*, *月*, *月份*), in `en.json`, `ja.json` and
`tc.json`. The existing `transactions.month` could not serve as the
month column's head: it reads *Month* in English and *月* in Japanese,
but *本月*, *this month*, in Traditional Chinese, which would head every
row of the column with a word that names one month. The other heads reuse
the charts' own keys.

### Every canvas is an image with a name

All four canvases take `role="img"` and a name (`b41c8ecc`):

- **Forecast**: `[attr.aria-label]` from `reports.forecast`. Its card has
  no heading to name it by, and none was added: the tab's label already
  says *Cash-flow Forecast* (*Forecast* where the strip shows its short
  labels), and the card's header row holds the horizon group,
  whose 216px row
  [0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)
  and
  [0245](0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md)
  hold.
- **Spending Analysis**, **Monthly Comparison** and the **donut**:
  `[attr.aria-labelledby]` their card's heading. Each heading gained an id
  from a per-instance counter in its component:
  `spending-analysis-chart-title-N`, `monthly-comparison-chart-title-N`
  and `spending-chart-title-N`. The donut stands on the dashboard and on
  Category Breakdown, and the counter gives each its own.
- **Monthly Comparison's canvas is also described** by its *Monthly
  Details* heading, `aria-describedby="monthly-details-title"`, the fixed
  id that heading already had and that 0244's region is named by. The
  canvas and that heading stand in the same `@else` branch with no further
  condition, so the description never points at nothing.

The donut's and Monthly Comparison's text alternatives are the ones they
had: the legend's category rows, and the *Monthly Details* table. They
gain a name, not a second table.

### A second cue for each series

`bceb5c85` changes the two `chartData` computeds.

**Spending Analysis's lines**:

| Series | Line | Point |
|---|---|---|
| Income | solid, `borderDash: []` | `pointStyle: 'circle'` |
| Total expenses | dotted, `borderDash: [2, 3]` | `pointStyle: 'rect'` |
| Savings rate (by month only) | dashed, `borderDash: [6, 4]`, as it was | Chart.js's default circle |

The points have a radius of 3 by month and 0 by day, as before, so by day
the dash alone tells the lines apart. The colours are unchanged.

**Monthly Comparison's bars**, two cues for four series, the year by fill
and the kind by hatch:

| Series | Fill | Edge |
|---|---|---|
| Income, this year | the income fill at 0.8, plain, as it was | income edge, 1px |
| Expenses, this year | a dense hatch in the expense edge over the expense fill at 0.35 | expense edge, 1px |
| Income, last year | `'transparent'`: hollow | income edge, 2px |
| Expenses, last year | a sparse hatch in the expense edge over nothing | expense edge, 2px |

So a bar filled is this year's and a bar hollow or open is last year's,
and a bar hatched is expenses and a bar plain is income, in any palette
and without colour. The 2px edge is last year's alone. The hatch's lines
are drawn in the expense edge, the `-text` step, which clears 3:1 against
the card, so the stripes read against the tint and against the card
behind a hollow bar. `'transparent'` is a keyword the colour gate exempts,
and `npm run opacity:check` reads stylesheets and templates only, so
neither gate moved.

**The hatch** is `diagonalHatch(colour, { density, tint? })` in
`src/app/core/utils/chart-pattern.utils.ts`. It draws one square tile on
an offscreen canvas, 6px for `dense` and 12px for `sparse`, crossed by a
2px line rising left to right at 45 degrees. The line is stroked three
times, through the tile and through its two corners, so each piece meets
the next tile's and the stripes run on unbroken. A `tint` is filled under
the lines; with none, the gaps stay clear and a bar shows what lies
behind it. The tile is returned as `createPattern(tile, 'repeat')`, and
where no 2D context or pattern can be had, the tint, or with no tint the
line colour, comes back as a plain colour so the chart still draws.

**A theme change redraws the patterns.** `chartData` reads
`ChartThemeService.palette()`, which is read again when the theme or high
contrast changes (0164), so the computed runs again and draws new tiles
in the new colours.

**The legends follow without an option.** Neither chart sets
`usePointStyle`, so Chart.js 4.5.1 draws each legend swatch as a box
filled with the dataset's `backgroundColor` and stroked with its
`borderColor`, `borderWidth` and `borderDash`. Spending Analysis's
swatches show a solid, a dotted and a dashed edge; Monthly Comparison's a
plain fill, a dense hatch over the tint, a hollow box with a 2px edge and
a sparse hatch with a 2px edge.

### The button grows when its words wrap

The table's button sets `max-inline-size: 100%` and `white-space:
normal`, which the label inherits. A review found that the 240px case
never saw a wrap: at 240px the words fit one line in all three languages,
so nothing held the button growing with wrapped words. No stylesheet
change was needed: the global rule `a.mdc-button, button.mdc-button {
min-height: fit-content; padding-block: 4px; line-height: 1.5; }` in
`src/styles.scss` already lets a Material button grow past its 40px. A
case now holds it: in each language it narrows the host in 4px steps from
240px at text size 1.3 until the label takes two lines, and fails if
nothing down to 40px makes it wrap (`07af0463`).

### Where it is held

**The shared component, 21 cases**, in
`src/app/shared/components/chart-data-table/chart-data-table.component.spec.ts`,
describe *ChartDataTableComponent* (`f9fd5994`, `07af0463`):

1. *is closed at first: the button is not expanded, controls nothing and
   there is no table*
2. *opens on a click in en, its words turning from "Show as table" to
   "Hide table", and closes again*, and the same for Enter and Space, and
   for ja and tc in their catalogs' words, nine cases in all. Each holds
   `aria-expanded`, `aria-controls` resolving to the box only while it is
   open, and focus on the button after each press.
   *Amended by
   [0268](0268-four-small-holds-and-what-two-width-cases-assumed.md):
   the first case is now titled without *is not expanded*, and each case
   holds that no `aria-expanded` stands on the button.*
3. *opens a real table: the caption, a scope="col" header per column, a
   scope="row" header per row and an empty cell for a missing value*
4. *makes a table taller than its box a tab stop and a region named by
   the caption*: 200 rows, `tabindex="0"`, `role="region"`,
   `aria-labelledby` the caption's id, and the box's accessible name the
   caption's words.
5. *leaves a short table that fits its box out of the tab order and
   unnamed*: 2 rows in a 600px host.
6. *gives axe nothing to report, closed or open, in the light scheme*,
   and the same in the dark scheme.
7. *in a 240px host at text size 1.3 in en, fits or wraps the button's
   words without cutting them, and scrolls a wide table inside its
   region, not the page*, and the same in ja and tc.
8. *at text size 1.3 in en, grows the button with its words once a
   narrowing host makes them wrap, cutting none*, and the same in ja and
   tc. The label's box lies inside the button's on all four sides, the
   button scrolls neither way, and it is at least 40px tall and taller
   than on one line. In English it also holds that no word is split
   across lines; Japanese and Chinese break between characters by design,
   and no width or line count is asserted for them.

**Forecast**, `src/app/features/reports/forecast/forecast.component.spec.ts`
(`f9fd5994`):

- *names its canvas an image by the Forecast's own words, the card having
  no heading*
- under *its points as a table*: *sits under the chart, closed, before the
  bucket note and the summary*; *captions the table with the Forecast's
  words and heads its columns with the date and the two series*; *reads
  one row per point, headed by the axis's own date, with each series in
  the reader's currency and an empty cell where a series has no point*,
  over a period opened five days back, so a past point has no projection
  and a future one no actual; *rebuilds its rows when the horizon changes
  from 30 to 90 days*.

**Spending Analysis**,
`src/app/features/reports/spending-analysis/spending-analysis.component.spec.ts`:

- under *each series by line and point, not by colour alone*
  (`cd9a2bf3`): *draws income as a solid line with round points and total
  expenses dotted with square points, by month*; *keeps the savings rate
  on dashes of its own, so all three lines differ pairwise by month*;
  *draws no points by day, where the dash alone tells income from total
  expenses*.
- under *rendering a real chart*: *draws each legend swatch in its line's
  own dash: income solid, total expenses dotted, the savings rate dashed*,
  read off Chart.js's legend items.
- under *its canvas, named (real template)* (`f9fd5994`): *is an image
  named by its card's heading, in the catalog's words*.
- under *its trend as a table (real template)* (`80a683cd`): *has a row
  for each day the chart plots at day granularity, headed Date, with no
  savings-rate column*; *has a row for each month at month granularity,
  headed Month, with the savings-rate column the chart draws*; *leaves the
  savings-rate column out when the chart draws no such series*; *shows
  the chart's own figures: each series' value at its index, formatted,
  and a gap as an empty cell*; *draws a month with no income as an empty
  cell, not a figure*; *captions the table with the chart's own name, the
  canvas's accessible name*; *heads its columns in en's words, from the
  catalog*, and in ja's and tc's; *heads the month column 月份 in tc*;
  *rebuilds its rows and swaps the first head when the range widens past
  45 days*.

**Monthly Comparison**,
`src/app/features/reports/monthly-comparison/monthly-comparison.component.spec.ts`:

- under *chartData*: *fills income plain from the chart palette, hatches
  expenses, and edges each bar in its series edge* (`bceb5c85`, which
  retitled the palette case).
- under *year-over-year comparison*: *adds last year's income and
  expenses to the chart* and *draws last year hollow and this year
  filled, each edged in its series edge* (both retitled in `bceb5c85`;
  the second was *mutes last year in the fill alone*); *keeps this year's
  bars on their 1px edge, so the 2px edge is last year's alone*, a guard
  that passed before and after; *hatches this year's expenses densely
  over a tint and last year's sparsely over nothing*, read off the
  patterns' pixels; *draws new hatches in the new colours when
  ThemeService flips the theme*.
- under *MonthlyComparisonComponent, through its own template*: *names
  its canvas an image by its card's heading, and describes it by the
  Monthly Details table shown with it* (`f9fd5994`); *draws each legend
  swatch from its series' own fill and edge: plain, hatched, hollow and
  hatched over nothing* and *draws the bars in the palette of the theme
  on screen, and redraws them when it flips*, on a real canvas.

**The donut**,
`src/app/features/dashboard/spending-chart/spending-chart.component.spec.ts`,
under *legend (real template)*: *names its canvas an image by the card's
heading*.

**The hatch**, `src/app/core/utils/chart-pattern.utils.spec.ts`, describe
*diagonalHatch*, seven cases (`cd9a2bf3`): *is a CanvasPattern, dense or
sparse, over a tint or over nothing*; *paints some of the pixels it fills
in the line colour, and not all of them*; *lays the tint under every gap:
no pixel is clear, and every one the lines miss is the tint*; *leaves the
gaps clear over nothing: every pixel the lines miss is fully
transparent*; *paints a clearly larger share in a dense tile than in a
sparse one*; *joins its lines across the tile edges: every row of a wide
fill paints the same share*; *paints in the colour it is given, so two
colours give two patterns that paint differently*. They read a pattern by
filling a canvas with it, through `paintedPixels`, `countNear` and
`isNear` in `src/app/core/services/testing/pattern-pixels.ts`, a helper
the Monthly Comparison cases share.

**Focus after Retry**, `src/app/failed-reads.spec.ts`, under *A period's
read that fails at its listener (#564)*, *under Reports*: *hands focus to
the analysis's table toggle on Retry, the first control the body it loaded
has* (retitled in `1647205f`); the fallback to the tab's label is still
held by *hands focus to the Monthly tab's label on Retry in a page the
table fits, where its container is no tab stop and the body has no
control*.

**Gates.** `npm run i18n:check` holds the three keys in all three
catalogs; `npm run icon-labels:check`, `npm run truncation:check`,
`npm run direction:check`, `npm run colors:check` and
`npm run opacity:check` pass unchanged.

**The criteria, one by one.**

1. **A name and a text alternative.** Forecast's canvas is named
   *Cash-flow Forecast* and Spending Analysis's by its heading, each through
   `accessibleName`, the helper that computes a name as axe does; their
   text alternative is the table. The audit's probe reads them in journey
   178.
2. **Each point reachable as text by keys.** The button is a tab stop
   that opens the table, by a click, Enter or Space, in en, ja and tc; the
   rows are the series' own points, one a point; a long table's box is a
   tab stop a key scrolls. The keys in the cases are modelled
   (*Known gaps*); journey 178 presses them.
3. **Line or point style, and more than opacity.** Held by the line and
   bar cases above.
4. **A spec reads each dataset's style.** The cases read `borderDash`,
   `pointStyle`, `pointRadius`, `borderWidth` and the patterns' pixels,
   and the legend items Chart.js draws from them.

### What was read

In Karma, in Chrome Headless on one Mac, with Verdana pinned where a width
is read, since Karma serves no fonts
([../testing.md](../testing.md#karma-serves-no-fonts)).

**Where the table's button first wraps**, at text size 1.3, narrowing the
host in 4px steps from 240px:

| Language | Host width at first wrap | Lines | One line | Wrapped |
|---|---|---|---|---|
| en | 152px | 2 | 40px | 62.59px |
| ja | 96px | 2 | 40px | 62.59px |
| tc | 112px | 2 | 40px | 62.59px |

Two lines of 1.5 times 18.2px, with 4px of block padding a side; the
button's `scrollHeight` equals its `clientHeight`, 63 in 63, in each.

**The one-line button's overhang.** On a one-line button 40px tall,
Material's absolutely placed 48px touch target reaches 4px below the box,
so a plain read gives a `scrollHeight` of 44 in a `clientHeight` of 40
with no word cut. The 240px case takes `.mat-mdc-button-touch-target` out
of the layout for that read; the wrap case, where the button is 62.6px
tall, reads it plainly.

**The axe case's scheme.** On this Mac, whose window is dark, Material
answered `prefers-color-scheme` with its dark primary, `#bac3ff`, over
the light page's fill, and axe scored the button's label at 1.56:1. The
case sets each scheme through the real `ThemeService`, and its page fill
follows, so both schemes are scored as the app paints them.

**Red before the change.** Before the templates changed, the four
components' new cases failed eight of 219 (*Expected null to be 'img'*;
the Forecast table's cases on a missing button). Before the datasets
changed, the line and bar cases failed ten of 118 (*Expected $.length =
0 to equal 2*; *Expected instance of String to be an instance of
CanvasPattern*). Before Spending Analysis's table, its eleven new cases
failed on the missing button.

## What was rejected

- **A table that is always open under the chart.** Up to 200 rows under
  Forecast, and a month or a day a row under Spending Analysis, on every
  visit, for every reader; on a phone the tab's summary would stand far
  below them.
- **A table hidden from the eye and given to screen readers alone.** The
  issue asks that each point be reachable by keys, and a sighted reader
  who uses the keyboard, or who cannot read a chart's colours, is owed the
  figures as much as a screen reader is.
- **A table always in the tree and hidden while closed**, so that
  `aria-controls` would always resolve. Every visit to Reports would
  build up to 200 rows nobody asked for. The closed state builds none,
  and the attribute is set only while there is something to control.
- **A heading added to Forecast's card**, to name its canvas by
  `aria-labelledby` as the others are. The card has no heading, the tab's
  label already says *Forecast*, and its header row is the 216px row two
  records hold. An `aria-label` from the same key names the canvas
  without changing the card.
- **Chart.js's point styles in the legend**, `usePointStyle`. The swatch
  would show the point and drop the dash, and by day, where there are no
  points, the dash is the cue the chart carries.
- **A second opacity step for the years**, or a lighter tint. Opacity is
  the cue the issue found too weak; a hollow bar and a wider edge are a
  shape.
- **Reusing `transactions.month`** for the month column, for the reason
  under *Three new catalog keys*.

## Consequences

- **Forecast's and Spending Analysis's cards are taller by a button**,
  *Show as table*, under each chart. Forecast's stands before its bucket
  note and summary.
- **Each of the two tabs has one more tab stop**, the button, and while a
  long table is open, its box is a second.
- **After a failed read's *Retry* on the Analysis tab, focus lands on the
  table's button**, where it used to land on the tab's label. 0214's
  order is unchanged: the body now has a first control. On the Monthly
  tab, whose body has no control where the table fits, focus still takes
  the tab's label. `docs/page-states.md`, `docs/accessibility.md` and
  `docs/testing.md` said that the Analysis body had no control and that
  focus went to its label there, until the reference pages were brought
  up to date (`71071be2`); all three now name the *Show as table*
  button. Where the page scrolls to after that *Retry* was
  not read in journey 178.
- **A screen reader meets four images with names.** Monthly Comparison's
  is described by the words of its *Monthly Details* heading, which says
  where its figures are; the description is the heading, not the table.
- **Monthly Comparison's bars look different in every palette**: last
  year's are hollow or open, and expenses are hatched. Its legend shows
  the same.
- **Spending Analysis's total expenses line is dotted**, and by month its
  points are squares.
- **A language switch rebuilds the heads** with the series: the column
  heads are read through `TranslationService.t`, which reads the
  translations signal, as the datasets' labels are.

## Departures from the issues and the plan

- **`aria-controls` is set only while the table is open.** The plan
  named `aria-controls` with `aria-expanded`; since the closed
  state has no table in the tree, the attribute is dropped while closed,
  so it never names an id that does not exist. axe is clean in both
  states.
- **The 200-row case stands in the shared component's spec**, over 200
  rows it is given, not in Forecast's. Forecast's series is capped at 200
  points by 0054, and no Forecast case builds a period long enough to
  reach the cap; the region at 200 rows is the component's.
- **The 240px case saw no wrap**, though the plan's case says the words
  wrap there. It was retitled to *fits or wraps*, and a second case finds
  each language's first wrap by narrowing. No stylesheet change came of
  it, since the global button rule already let the button grow.
- **The Spending Analysis cases the plan expected to move did not.** None
  of their assertions, on labels, dataset counts, colours, axes and fill,
  is touched by a dash or a point style; the new cases read the style
  beside them.
- **`src/app/failed-reads.spec.ts` moved**, outside the plan's file list:
  its Analysis case had used the Analysis body as a body with no control,
  and was retitled for the button, in the same commit as the table.
- **Choices the plan left open.** The hatch's lines are drawn in the
  expense edge colour, the step that clears 3:1, and this year's tint
  under them is the expense fill at 0.35. The ids are per-instance
  counters, the idiom a component that makes ids already uses; the
  *Monthly Details* heading keeps its fixed id.
- **The plan names a `forecast.overflow` spec**, which does not exist.
  Forecast's overflow cases are in `reports.overflow.spec.ts`, which runs
  green with the table under the chart.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 178](../e2e.md#178-charts-read-as-text)), the second
of the code tree at `c34843e2`. The four canvases each carried
`role="img"` and a name, in English, Japanese and Traditional Chinese,
and the audit's names probe read no failure. Spending Analysis's and
Forecast's tables opened by their button, 31 and 44 rows, each in a
named region that scrolled inside itself at 320px; real keys on Forecast
reached the button and the region, and ArrowDown and End scrolled it
while the page stood still. Rows read against the charts' tooltips agreed
at three points each, by day and by month, and at a 60-day horizon the
table stayed open with 74 rows. The series' dashes, point shapes, hollow
and hatched bars and the legends followed. Monthly Details' month column
read *本月*, *this month*, in Traditional Chinese, since its header took
`transactions.month`; it now takes `common.month`, *月份* (`7c60ac59`),
and the second reading read *月份*.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 25
frames in 400 ms ([journey 178](../e2e.md#178-charts-read-as-text)): the
four names in the three languages; the two tables opened by a real click
or a real Enter, Forecast's 53 rows on that day; real Tab, ArrowDown and
End on Forecast's region, the page standing still under the arrows and
End; the rows the tooltips' figures, one tooltip drawn by a real pointer;
and the series' dashes, points, fills and edges, seen in light and in dark
high contrast. The button carries no `aria-expanded` on this tree
(`1da52bc7`).

## Known gaps

- **By day, Spending Analysis's lines differ by dash alone.** The chart
  draws no points there, as it did not before, so income's solid line and
  total expenses' dotted one are told apart by the dash and the legend.
- **The donut and Monthly Comparison gain a name, not a table.** Their
  text alternatives are the legend's rows and the *Monthly Details*
  table they already had.
- **The hatch tile is drawn at one device pixel ratio.** It is drawn in
  CSS pixels and Chart.js scales its context on a denser screen, so on a
  phone the stripes are the same tile scaled up, a little soft, not drawn
  at the device's resolution. Karma runs at a ratio of 1. Journey 178's
  screenshots, at a ratio of 2, showed the bars and the legend's swatches
  hatched, densely and sparsely, in light and dark high contrast; the
  tile against the ratio was not read beyond them, so it is drawn as it
  was.
  *Closed by
  [0311](0311-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  the tile is drawn in the device's pixels and scaled back to its CSS
  size.*
- **The tile's corners.** The lines end in butt caps, which can leave a
  half-pixel notch where a tile's corner meets the next; square caps
  would close it. The seam case reads each row's share of painted pixels
  and would not catch a notch that small.
  *Closed by
  [0311](0311-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  the lines end in square caps, and a case reads each corner's pixel.*
- **The fallback with no 2D context** returns, for the sparse hatch with
  no tint, the opaque line colour, where clear would be closer to the
  hollow look.
- **A hollow bar has no bottom edge.** Chart.js's default
  `borderSkipped: 'start'` leaves the side on the axis undrawn, so last
  year's income is three sides. A bar shorter than 4px has its edge
  clamped by Chart.js to half its height and shows as a solid sliver of
  the edge colour; a zero draws nothing, as before.
  *Closed by
  [0311](0311-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  last year's bars set `borderSkipped: false`. The sliver of a bar under
  4px stands.*
- **A line's legend swatch shows its dash and not its point shape.**
  Without `usePointStyle` the legend has no point; with it, it would lose
  the dash.
- **The table and the tooltip format amounts differently.** The table
  prints them through the app's currency formatter, as the Forecast
  summary and the stat cards do; Spending Analysis's tooltip prints the
  symbol and the number to two decimals. A currency without decimals,
  such as the yen, reads differently in the two. Journey 178 compared
  three points of each chart with its tooltips, and they agreed by
  figure, but Forecast's tooltip prints *4,584.01* where the table prints
  *$4,584.01*: a tooltip with no currency sign, older than this wave and
  left to a follow-up issue. Amounts in yen were not read. The figures
  case holds the formatter's call over the chart's own values, not the
  formatter's output.
  *Closed by
  [0302](0302-a-charts-tooltip-prints-its-tables-figure.md):
  both tooltips print through `CurrencyService.formatCurrency`, the table's
  own call, and cases read the two side by side in dollars and in yen.*
- **The box and the table are both named by the caption**, so a screen
  reader that enters a long table's region may hear the name twice.
  *Closed by
  [0311](0311-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  the region is named by its own sentence, the caption's words and that
  it is a table that scrolls.*
- **The header row is not sticky.** In a 200-row table the column heads
  scroll away with the rows; a screen reader still reads each cell with
  its heads.
  *Closed by
  [0311](0311-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md).*
- **The id counter is written four times**, once in each component that
  makes an id, and Monthly Comparison's description uses the fixed
  `monthly-details-title` beside a per-instance name id.
  *Narrowed by
  [0311](0311-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  one helper numbers the ids; the fixed `monthly-details-title` stays.*
- **The keys are modelled.** The Enter and Space cases go through
  `pressKey`, which dispatches the keydown and, as the browser does,
  presses a button the key was not cancelled on. Real keys, and a real
  Tab onto a long table's region and its arrows, are journey 178's, which
  read them on Forecast.
- **No case changes the language while a table is open** on Spending
  Analysis; the heads are held in each language from a fresh render.
  *Closed by
  [0311](0311-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md).*
- **The emulator lane reads the tables, not the cues.**
  `phone-rows.smoke.spec.ts` (`61707616`) opens Spending Analysis's and
  the Forecast's tables by their buttons on `/reports`, each with a row
  for each point the chart draws from the emulator's rows. No emulator
  case reads the canvases' names, the series' dashes, points and fills,
  the legends, or a real key; journey 178 read those, the cues from
  screenshots in light and dark high contrast, not in the other two
  palettes.
