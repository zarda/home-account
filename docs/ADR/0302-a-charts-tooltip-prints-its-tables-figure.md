# 302. A chart's tooltip prints its table's figure

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #673

Reference documentation lives in
[../forecast.md](../forecast.md),
[../locale-formatting.md](../locale-formatting.md),
[../accessibility.md](../accessibility.md) and
[../testing.md](../testing.md).

Forecast and Spending Analysis each draw a line chart with a table of the
same points under it. A point's tooltip and its table cell printed two
different figures. Forecast's tooltip was a bare grouped number with no
currency, and Spending Analysis's a symbol and two decimals whatever the
currency, while both tables print the app's currency format. For a
currency with no decimals, the yen, the two disagreed on the figure
itself. Both tooltips now go through `CurrencyService.formatCurrency`, the
call their tables make. That call built an `Intl.NumberFormat` each time
it was asked, and a second to learn the currency's decimal places; it now
keeps the format it builds. This is one line of #673, which stays open for
the rest of what it lists, and a row of tracker #622.

Closes a gap of
[0249](0249-a-chart-has-a-name-a-table-of-its-points-and-a-second-cue-for-each-series.md):
the table and the tooltip formatted amounts differently.

Keeps that record's table as the chart's second form, and its axes. A tick
on a currency axis is still the short form, the symbol and a grouped
number.

## Context

0249 gave each chart a table of its points and compared the two in a
browser. They agreed by figure in dollars. It recorded that Forecast's
tooltip printed *4,584.01* where the table printed *$4,584.01*, that
Spending Analysis's tooltip fixed two decimals, and that amounts in yen
were not read.

The tables' cells come from `CurrencyService.formatCurrency(amount, code)`:
the reader's language, the currency's own sign and its own decimal places.
The tooltips did not. Forecast set no label callback, so Chart.js printed
the dataset's name and the number in its own grouping. Spending Analysis
built its label from the currency's symbol and
`LocaleFormatService.formatNumber(value, '1.2-2')`.

`formatCurrency` itself called `currencyDecimalPlaces`, which builds an
`Intl.NumberFormat` to read the currency's fraction digits where the
currency has no override, and then built the format it used. A table
writes one figure a cell, and a tooltip now writes one a hover.

## Decision

### Both tooltips call the table's formatter

| Chart | A money point's tooltip line | Other lines |
|---|---|---|
| Forecast | the series' name, a colon, `formatCurrency(value, currency)` | none |
| Spending Analysis | the series' name, a colon, `formatCurrency(value, currency)` | the savings rate, on its own axis: one decimal and a percent sign, as before and as its table cell is |

The currency is the one the chart was given, read once as the options are
computed. Sign, grouping and decimal places are the formatter's, so a
negative projection reads *-$4,584.01* in both places and a yen figure
reads *¥4,584* in both.

### A gap prints no line

Forecast's label callback answers an empty string for a point whose value
is not a finite number: a null, an undefined, a `NaN` or an infinity. The
table leaves that cell empty, and a zero in the tooltip would be a figure
the series never held.

### The axes keep their short form

The tick callbacks are not changed. An axis has room for the symbol and a
grouped number, and a full currency figure at every tick would crowd a
phone's chart.

### The format is built once for a language and a currency

`CurrencyService` keeps a `Map` of the formats `formatCurrency` has built,
keyed by the language tag and the currency code together.

- A call for a pair already built formats with the kept one.
  `currencyDecimalPlaces` is asked only when a format is built, so its own
  formatter is no longer built per call either.
- A change of language is a new key. The formats of the language before
  stay, and are used again if the reader goes back.
- A code `Intl` refuses is never kept. It is written with its symbol and a
  fixed figure each time it is asked, as before.

It is the cache `LocaleFormatService` already keeps for its number
formats.

### Where it is held

- **The cache.** `currency.service.spec.ts`, under *formatCurrency*, *its
  number format, built once for a language and a currency*: *builds one
  format across calls for the same language and currency*; *builds another
  for another currency, and keeps both*; *builds a new one after the
  language changes, and none on the way back*; *falls back to the symbol
  and a fixed figure for a code Intl refuses, each time it is asked*.
- **Forecast.** `forecast.component.spec.ts`, under *its tooltip, against
  the table's cell for the same point*: *prints the figure its table
  prints, behind the series' name, in ${currency}*, for USD and JPY;
  *prints the actual series the same way*; *prints no line, as the table
  leaves the cell empty, for a point that holds ${what}*, for the four
  values above.
- **Spending Analysis.** `spending-analysis.component.spec.ts`: *formats
  the currency datasets as the table's cells are, through the currency
  service*, which had read *formats the currency datasets through the
  locale formatter, to two places*; *prints the figure its table prints
  for the same point, in ${currency}*, for USD and JPY; *leaves the
  savings-rate line to one decimal and a percent sign, as its table cell
  is*.
- **On the emulators.** `chart-figures.smoke.spec.ts`, one case on the
  Reports page through the real routes, for an account whose base currency
  is the yen: *prints in the chart's own tooltip, behind the series' name,
  the figure the table's cell prints for the same point, on Spending
  Analysis and on Forecast*. It asks the tooltip of the chart the page
  drew, made active on a point.

## What was rejected

- **A formatter of the chart's own that copies the table's rules.** Two
  sets of rules are what drifted apart.
- **The full currency format on the axes too.** As above, for room.

## Consequences

- A point reads the same in its tooltip and in its table, since both are
  one call.
- Forecast's tooltip gains a currency sign and, for a negative projection,
  the sign in the formatter's place.
- Spending Analysis's tooltip loses the two decimals of a currency that
  has none.
- `SpendingAnalysisComponent`'s symbol is now for its axis alone.
- A chart added later sets a label callback that calls `formatCurrency`,
  or its tooltip will be Chart.js's bare number again.
- The map grows by one entry for each language and currency met in a
  session, and is never emptied. The app lists three languages.

## Known gaps

- **Spending Analysis prints a zero for a point with no value.** Its
  callback reads `context.parsed.y ?? 0`, as it did before this record,
  where Forecast's now prints no line. Whether its series can hold such a
  point was not read.
  *Closed by
  [0313](0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  both charts read their points by index, and Chart.js leaves a skipped
  point out of the tooltip, so neither answer is drawn.*
- **The unit cases call the label callback.** They hand it a point and
  read the string beside the table's cell. The emulator case and the
  browser run below make a point of a drawn chart active and read the
  tooltip's body lines. The title line and the box are Chart.js's own and
  unread, and no tooltip was read as painted.
- **Two currencies were read**, the dollar and the yen, in English. A
  currency with three decimals, and the figure in Japanese and Traditional
  Chinese, were not.
  *Narrowed by
  [0313](0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  a currency of three decimals is read through the formatter in three
  languages and through each chart's label callback.*
- **No other chart's tooltip was looked at.**
  *Closed by
  [0313](0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  Monthly Comparison's prints its table's figure, and the dashboard's
  donut prints the share its rows print.*
- **A tooltip is a pointer's.** The table is what a keyboard or a screen
  reader gets, as 0249 has it.
- **No device was used.**

## Browser run

[Journey 239](../e2e.md#239-a-tooltips-figure-and-its-tables), read on
2026-12-28 on the tree at `ee31da47`, against the emulators as Alex in
English on `/reports` at 1024 by 768. The window was reported off screen,
so nothing was read in view. The tooltip was the chart's own, made active
from the console on the last two points that hold a figure, and its body
lines were read beside the table's rows.

In dollars, Spending Analysis read *Income: $6,777,218.50* and *Total
Expenses: $850,456.60* with the same two figures in its cells, and
Forecast *Projected change: $4,549.01* with the cell the same; *Actuals to
date* held no figure there, its cell empty and its line empty. With the
base currency set to the yen and the page loaded again, Spending Analysis
read *Income: ¥988,755,379* and *Total Expenses: ¥124,130,394*, and
Forecast *Projected change: ¥736,577*, each as its cell. The seed's
hostile rows make the large figures.

Not read: the tooltip as painted under a pointer, the rate line, Japanese
and Traditional Chinese, and a currency `Intl` refuses.
