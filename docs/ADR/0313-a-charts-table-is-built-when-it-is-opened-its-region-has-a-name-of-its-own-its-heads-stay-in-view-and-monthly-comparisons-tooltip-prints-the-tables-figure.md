# 313. A chart's table is built when it is opened, its region has a name of its own, its heads stay in view, and Monthly Comparison's tooltip prints the table's figure

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #673, #671, #710

Reference documentation lives in [../forecast.md](../forecast.md),
[../locale-formatting.md](../locale-formatting.md),
[../accessibility.md](../accessibility.md) and
[../testing.md](../testing.md).

The lines three follow-up lists left on Reports' charts and the tables
under them. Monthly Comparison's tooltip printed a symbol and two decimals
whatever the currency, beside a table that prints the app's currency
format. A chart's table rows were built, and each figure formatted, while
the table was closed. The hatch was one tile of CSS pixels with butt caps,
a hollow bar had three sides, a long table's region and the table shared
one name, the column heads scrolled away, and four components each kept an
id counter of their own. No case changed the language under an open table,
none read Monthly Details with its change rounded, and no currency of three
decimals had gone through the formatter. These are lines of #673, #671 and
#710, which stay open for the rest of what they list, and rows of tracker
#622.

Closes six gaps of
[0249](0249-a-chart-has-a-name-a-table-of-its-points-and-a-second-cue-for-each-series.md):
the hatch tile drawn at one device pixel ratio, the tile's corners, the
hollow bar with no bottom edge, the box and the table named by one caption,
the header row that was not sticky, and no case changing the language while
a table is open.

Narrows one more of that record's: the id counter is written once, in a
helper; Monthly Comparison's description still uses the fixed
`monthly-details-title`, which that record's departures keep.

Closes two gaps of
[0302](0302-a-charts-tooltip-prints-its-tables-figure.md): no other chart's
tooltip had been looked at, and whether a series can hand its tooltip a
point with no value had not been read.

Narrows one more of that record's: a currency of three decimals is read
through the formatter in three languages and through each chart's label
callback; no tooltip was read as painted in Japanese or Traditional
Chinese.

Narrows a line of
[0248](0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md): the
timeline's template asks once a chip whether its month is the chosen one.
Narrows a line of
[0244](0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md), and
corrects it: a case reads Monthly Details with its change rounded, and the
table then needs more than the 500px that record gave it.

Keeps what 0249 rejected: no table is in the tree while it is closed, the
legend draws no point styles, and the years are told apart by a shape and
not by opacity. Keeps 0302's rejections: no formatter of a chart's own, and
the axes keep their short ticks.

## Context

- **Monthly Comparison's tooltip.** Its label callback wrote the currency's
  symbol and `formatNumber(value, '1.2-2')`. *Monthly Details*, the table
  under the chart, prints each month through `localeCurrency`, which is
  `CurrencyService.formatCurrency`. A yen account read *¥251,200.00* over
  a bar whose row reads *¥251,200*. 0302 moved Forecast's and Spending
  Analysis's tooltips to the table's call and looked at no other chart.
- **Rows nobody reads.** Forecast and Spending Analysis bound
  `[rows]="tableRows()"`, so each change of the chart's data, its currency
  or the language computed the rows, up to 200 for Forecast with two
  figures formatted in each, for a table that is closed until its button
  is pressed.
- **The hatch.** `diagonalHatch` drew a 6px or 12px tile on a canvas of as
  many pixels. Chart.js scales its context by the window's ratio, so on a
  screen of ratio 2 the tile was stretched to twice its size, soft. The
  lines ended in butt caps: a corner's line stops square to its own
  direction at the corner, which paints half of the corner's pixel (an
  alpha of 103 to 107 of 255, read in a spec) where the stripe's middle is
  solid.
- **A hollow bar.** Chart.js leaves a bar's side on the axis undrawn
  (`borderSkipped: 'start'`). A filled bar hides that; last year's hollow
  bars showed three sides.
- **The table's region.** The scroller was a region named by the table's
  caption, and the table is named by the same caption. In a 200-row table
  the column heads scrolled away with the first rows.
- **Ids.** Spending Analysis, Monthly Comparison, the dashboard's donut and
  the chart table each declared a counter at the top of their file to
  number an id. Reports' page, its export dialog and the period selector
  did the same for a hint or a label.
- **A point with no value** (#710). Forecast's label callback returns an
  empty string for one, and Spending Analysis's prints a zero. 0302 left
  unread whether either series can hand a tooltip such a point.

## Decision

### Monthly Comparison's tooltip prints Monthly Details' figure

The label callback returns the series' name and
`CurrencyService.formatCurrency(value, currency)`, the call the table's
cells make. Only this year's bars have a cell to match: *Monthly Details*
gives last year only as a percent of change, so last year's bars go
through the same format with no cell beside them. The axis keeps its short
tick, the symbol and a grouped number, as 0302 kept the other two charts'.

With it, every chart's tooltip has been read. The dashboard's donut prints
a share through `formatShare`, the call its legend rows make, and needs no
change; the other three print money through the one formatter.

### A table's rows are built while it is open

`ChartDataTableComponent.open` is a model. Forecast and Spending Analysis
bind it both ways to a `tableOpen` signal and hand the table
`shownTableRows()`: `tableRows()` while the table is open, and
`NO_CHART_ROWS`, one empty list, while it is closed. `tableRows` is a
computed nothing reads until then, so it does not run and no figure is
formatted.

### The hatch is drawn in the device's pixels, with square caps

The tile is `ceil(size × ratio)` pixels a side, the window's
`devicePixelRatio` when the tile is made and never less than 1, drawn
through a context scaled to it. The pattern is scaled back by the same
factor (`setTransform`), so it repeats every 6 or 12 CSS pixels at any
ratio, a whole one or not. Each line ends in a square cap, which carries
the stripe through the corner's pixel.

### A hollow bar is edged on every side

Last year's two datasets set `borderSkipped: false`. This year's keep
Chart.js's default; their fill hides the side on the axis.

### The region has a name of its own, and the heads stay in view

The scroller is named by a `hidden` element beside it that reads
`common.tableScrollArea`: *Cash-flow Forecast, scrollable table*,
*…、スクロールできる表*, *…，可捲動的表格*. The table keeps its caption.
A hidden element still names what points at it and is not read on the way
past.

`thead th` is `position: sticky` at the scroller's top, above the rows, on
the elevated card's ground. The table's borders are separate ones with no
spacing: a collapsed border belongs to the table's grid and would scroll
away from a cell held in place.

### One helper makes an instance's id

`uniqueElementId(prefix)` (`core/utils/element-id.utils.ts`) returns the
prefix, a hyphen and a number from one counter. Seven components take
their ids from it: Spending Analysis, Monthly Comparison, the dashboard's
donut, the chart table (its caption, its scroller and the scroller's name),
Reports' page, its export dialog and the period selector. The ids keep
their prefixes; their numbers no longer run in a row for each prefix.

### A point with no value is never handed to a tooltip

Recorded, with no change to either callback. Both line charts read their
points with `interaction: { mode: 'index', intersect: false }`. In that
mode Chart.js builds the active elements from each dataset's element at the
index and leaves out an element it skipped, which is what a `null` point
is. Both series can hold one: Forecast's actuals after today and its
projection before it, and Spending Analysis's savings rate for a month with
no income. So a pointer over a past day makes a tooltip of the actuals'
line alone. Forecast's empty string and Spending Analysis's zero are
answers to a question Chart.js does not ask; each stays as it is, for a
point made active by hand.

### The timeline asks once

`snapshot-timeline.component.html` declares
`@let chosen = selectedMonth() === snapshot.monthKey` inside its loop and
reads it for the class, `aria-pressed` and the tick.

### Where it is held

| Line | Spec | Case |
|---|---|---|
| The tooltip | `monthly-comparison.component.spec.ts`, *chart number formatting* | the label through the currency service; a month's bars in USD, JPY and KWD |
| | `chart-figures.smoke.spec.ts` | a yen account on `/reports?tab=monthly`: the drawn chart's tooltip lines against *Monthly Details*' cells for the same month |
| Rows while open | `forecast.component.spec.ts`, *builds its rows only while the table is open* | the table's `rows` and the formatter's call count, closed, open, closed again after a change of currency, and open again |
| | `spending-analysis.component.spec.ts`, *hands its table rows only while the table is open* | |
| The ratio | `chart-pattern.utils.spec.ts`, *against the device pixel ratio* | the tile's side at 1, 2, 1.5, 2.625 and 0.5; the period on a canvas scaled by 2 and on one that is not; fewer part-strength pixels than the one-ratio tile stretched |
| The caps | `chart-pattern.utils.spec.ts` | the pixel in each corner a stripe crosses, dense and sparse |
| The bottom edge | `monthly-comparison.component.spec.ts` | `borderSkipped` on the four datasets; the drawn canvas's pixels at the bar's top, at its foot and inside it |
| The region's name | `chart-data-table.component.spec.ts` | in en, ja and tc: the name, the caption, the hidden element outside the scroller |
| The heads | `chart-data-table.component.spec.ts` | 200 rows scrolled to the last: each head at the scroller's top, opaque, with its line, in front of the row under it |
| | `forecast.component.spec.ts` | each head's ground is its card's computed ground |
| The helper | `element-id.utils.spec.ts` | three cases |
| No value | `forecast.component.spec.ts`, *a point with no value, under a pointer* | Chart.js's own `index` mode over a past and a future day of the drawn chart |
| A language change | `spending-analysis.component.spec.ts` | en, ja and tc in turn under one open table: the button, the caption, the region's name, the heads, the months' labels, and the same figures |
| The rounded change | `monthly-comparison.component.spec.ts`, *in a narrowed host (#671)* | in Verdana, Arial and DejaVu Sans, pending where a face is not installed |
| Three decimals | `currency.service.spec.ts` | KWD rounded and BHD padded to the third decimal, in en-US, ja-JP and zh-TW |
| | the three charts' specs | a dinar point's label beside its table's cell |

The rounded-change case pins its face on the host and on four of
Material's font tokens, `--mat-sys-title-small-font` among them, which a
table's header cells read and which the other width cases of that spec do
not pin; it checks the computed face of every cell. It writes no width a
face must meet: it sets the container to the table's least width, 500px,
reads what the table needs there, and reads the table again in a container
one pixel wider than that and in one eight narrower.

## What was rejected

- **Gating the rows inside `tableRows`.** The computed stays the chart's
  points as rows, which the tooltip cases read beside a label without
  opening anything. The gate is a second computed over it.
- **Rows as a function the table calls.** A function input would be called
  on every change detection while the table is open, with no memo.
- **A tile for each chart's own ratio**, read from the chart
  (`currentDevicePixelRatio`). The data is computed before a chart exists,
  and the legend draws from the same fill.
- **Rounding the ratio to a whole number.** At 1.5 a tile of 9 pixels is
  exact; at 2.625 the tile is 16 pixels over 15.75, resampled by a sixtieth,
  which is closer than a tile of 18 over the same span.
- **`borderSkipped: false` on this year's bars too.** A 1px edge on the
  axis under a filled bar changes nothing a reader sees and thickens the
  axis line by the edge's colour.
- **Naming the region by `aria-label`.** The directive names its host by
  `aria-labelledby` and takes that attribute off again with the other two
  when the host stops overflowing; a second attribute would outlive the
  region.
- **A region with no name.** A named region is what axe's
  `scrollable-region-focusable` and 0244 ask of a scroller that takes
  focus.
- **The words *table* or *scrollable* alone.** Two tables on one page would
  be two regions of one name in a screen reader's list.
- **A shadow in place of the heads' line.** Forced colours drop a
  `box-shadow`; a border on a separate-borders table stays.
- **A per-instance id for the *Monthly Details* heading.** See Departures.
- **Changing Forecast's empty label or Spending Analysis's zero.** Neither
  is drawn. Making them agree would be a change with nothing to read it.

## Departures

- **Monthly Comparison's description keeps its fixed id** (#673's line asks
  for one of its own). 0249's departures keep `monthly-details-title`, and
  since then Reports' page selects that heading by it for the hold 0299
  made, as do three cases of `failed-reads.spec.ts` and journeys in
  `e2e.md`. The component is drawn once on a page. The line is left as it
  stands, narrowed to the counter.
- **Seven counters, not four.** The line counts four. Reports' page, its
  export dialog and the period selector kept the same three lines and
  stand in the same feature, so they take the helper too. Eleven other
  module-level counters across the app are left as they are.
- **The timeline's `@let` has no case of its own.** It changes nothing a
  reader or a spec can see; the chip cases that held the three expressions
  hold the one.
- **The rounded-change case fits the host to the table, not the table to a
  host.** The line asks for a narrowed host. The app's table with real
  words and figures needs 600px in Verdana and 537px in Arial, not the
  500px 0244 wrote, so at 500px it is a scroll region by design. The case
  reads it there, and at the width its face needs.
- **`perf:` for the rows.** The commit is not a `fix:`, and a reader sees
  one difference. The open state moved from the table to its chart's
  component (`tableOpen`), which outlives the table, so a table left open
  comes back open, with its rows, when its chart leaves and returns: on
  Forecast, after a refused horizon change whose reopened read failed and
  a *Retry*. It used to come back closed. The behaviour is kept, and a case
  in `forecast.component.spec.ts` holds it.

## Known gaps

- **A ratio that changes later is met late.** A window moved to a screen
  of another ratio, or zoomed, keeps the tile it had until the chart's
  data is next computed: the right spacing, a little soft or a little
  finer than it needs.
- **The tile was not looked at on a dense screen.** Karma runs at a ratio
  of 1; the cases stub the ratio and read pixels on a canvas scaled as
  Chart.js scales its own. No screenshot at a ratio of 2 or 3 was read
  after the change. *2026-12-29:* journey 251's step 3 read the hollow
  bars at a ratio of 2, from the canvas's pixels and a capture: 2px on
  four sides and the stripes unbroken into the corners. No second ratio
  was had to compare them across.
- **The heads' ground is the elevated card's.** Both tables stand in one.
  A table placed on another ground would show the card's colour behind its
  heads.
- **A sticky head covers a row focus scrolls to.** The table holds nothing
  focusable today. A row scrolled into view by a find-in-page can stand
  under the heads.
- **The region's name repeats the chart's name.** It is the caption's
  words and three more; a screen reader that reads the region and then the
  table still hears the chart's name twice, no longer as the same name.
  Nobody has listened to it.
- **Monthly Comparison's description still uses a fixed id.** Two on one
  page would collide.
- **Eleven module-level id counters remain** outside Reports and the
  charts.
  *Closed by
  [0334](0334-nameless-members-go-by-one-number-in-the-members-list-the-overviews-member-lines-and-the-plans-a-new-row-is-written-to-the-account-that-started-it-and-the-setup-choice-clears-its-contrast-with-room.md):
  each takes its ids from `uniqueElementId`.*
- **Monthly Comparison's tooltip was read in two currencies on the
  emulators' chart, and no tooltip in Japanese or Traditional Chinese.**
  The three-decimal figure is read through the callback and the formatter,
  not off a drawn tooltip.
- **The language case runs over a stand-in service** whose `t` reads a
  signal, as the real one does. No case loads a real catalog under an open
  table.
- **DejaVu Sans's case is pending on the Mac that ran it.** The runner
  draws it.
- **No tooltip, hatch or sticky head was read in a browser** for this
  record. *2026-12-29:* journey 251 read all three that day on the
  emulators, in a hidden pane that draws no frames: the tooltip in yen,
  in dollars in three languages and in a three-decimal currency against
  the table's cells, the hatch at a ratio of 2, and the heads at the
  region's top after a scroll, with the table open through a change to
  Japanese and to Traditional Chinese over the real catalogs. Not read: a
  tooltip under a real pointer, the dark theme at 1440, a second ratio,
  and anything in view.
