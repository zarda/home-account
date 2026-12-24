# 226. A share of a total is written one way, and a share above nothing never reads 0%

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #584

Reference documentation lives in
[../locale-formatting.md](../locale-formatting.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A category's share of a period's spending is written by one formatter,
`LocaleFormatService.formatShare`, on every screen that shows it: a whole
percent in the reader's digits and a `%`, and, for a share above zero that
rounds to nothing, the catalog's under-one words, *<1%*, *1%未満* or
*不到 1%*. Only a category with nothing spent reads *0%*. Reports' Spending
Analysis, Category Breakdown's row and its *% of Total*, the dashboard's
list, each list row's spoken name and the donut's tooltip read the same
figure, and so do Reports' By Country rows and the Recurring breakdown's two
shares. The finding is draft F21 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

## Context

Read on 2026-11-21 against the emulators, at 1024px in English, on the
seeded demo month: Bills & Utilities, $2,200.00, read *0.3%* in Spending
Analysis' top categories and *0%* on its row in Category Breakdown and in the
dashboard's *Spending by Category* list. Groceries read *99.5%* in Spending
Analysis, *100%* on its Category Breakdown row and *99.5%* under *% of
Total* once that row was opened. Six categories with money spent read *0%*
in Category Breakdown.

Each surface wrote the share itself. Spending Analysis and the opened
panel's *% of Total* bound `localeNumber:'1.1-1'` and a literal `%`; the
row's header bound `localeNumber:'1.0-0'`; the dashboard's list wrote
`getPercentage(item.total).toFixed(0)`, outside the locale formatter, and
`legendAriaLabel` put the same figure into each row's name. The donut's
tooltip wrote one decimal over the sum of the six slices it draws, not over
all the spending. By Country and Recurring bound `localeNumber:'1.0-0'`, so
they could read *0%* too. None of them had a case for a share above zero
that rounds to zero.

#584 asked for one formatter beside `localeNumber`, with one rounding, that
writes *<1%* or its locale's form for such a share, and left the rounding to
the owner: a whole percent everywhere, or one decimal everywhere.

## Decision

### One formatter, a whole percent

On 2026-12-11 the owner chose a whole percent on every surface.
`formatShare(percent)` takes a share already multiplied by 100 and:

| The share | Reads |
|---|---|
| exactly 0 | *0%* |
| above 0, rounding to 0 (0.3, 0.2) | `common.shareUnderOne`: *<1%*, *1%未満*, *不到 1%* |
| 0.5 | *1%* |
| 99.5 | *100%* |
| a negative | its rounded value, with no under-one words; -0.2 reads *0%*, not *-0%* |
| `null`, `undefined`, `NaN`, an infinity | the empty string, as `formatNumber` writes it |

It rounds with `Math.round` and writes the whole number through
`formatNumber(whole, '1.0-0')` and a `%`, as every other percentage in the
app is written.

A template reaches it through `localeShare`
(`shared/pipes/locale-share.pipe.ts`), impure and memoized as
`LocaleNumberPipe` is, keyed on the value, the language and
`translationsVersion`: the under-one words are a catalog value, so a view
drawn before its catalog landed draws again when it does.

### Which figures take it

- **Spending Analysis**, its top categories
  (`spending-analysis.component.html`).
- **Category Breakdown**, the row's header and the opened panel's *% of
  Total* (`category-breakdown.component.html`).
- **The dashboard's list** (`SpendingChartComponent`), which now injects
  `LocaleFormatService` and writes the row, its spoken name and the donut's
  tooltip through one method, `formatShare(total)`. The tooltip's share is
  now the slice's share of all the spending, as the row's is, where it was
  its share of the top six slices.
- **By Country** (`country-breakdown.component.html`) and **Recurring**'s
  two rows (`recurring-breakdown.component.html`), the same figure under
  another heading.

The bars beside them keep the unrounded number for their widths.

### Where it is held

- **The formatter.** `locale-format.service.spec.ts`, describe *shares*:
  *writes nothing spent as 0%*, *reads the under-one words for a share above
  zero that rounds to nothing*, *rounds half up to 1%, and whole numbers to
  themselves*, the negative and the missing value, and *reads the under-one
  words from the real catalog of each language*. `locale-share.pipe.spec.ts`
  holds the pipe and *re-renders after a catalog lands under an unchanged
  language*.
- **The screens**, through their real templates in en, ja and tc:
  `spending-analysis.component.spec.ts`, `category-breakdown.component.spec.ts`
  and `spending-chart.component.spec.ts` read *100%* for 99.5, the under-one
  words for 0.3 and 0.2, and *0%* for nothing, in the row, the opened panel,
  the list row's spoken name and the tooltip; the tooltip case reads 50 of
  100 as *50%* whether or not the slice is among the top six.
  `country-breakdown.component.spec.ts` reads the under-one words in three
  languages, `recurring-breakdown.component.spec.ts` in en.
- **Its width.** In ja and tc the under-one chip of the dashboard's list and
  of a Category Breakdown row holds one line inside its row as the box
  narrows from 360px to 280px. No stylesheet changed.
- **On the emulators.** `reports-categories.smoke.spec.ts` writes 700, 296 and
  4 of 1,000 and reads *<1%* and *70%* on the row, under *% of Total* and in
  the list, and in the list row's spoken name.

## What was rejected

- **`Intl.NumberFormat`'s percent style.** It has no form for *under one*,
  and the app writes its own `%` on every other percentage, so a share would
  be the one figure written another way.
- **One decimal everywhere.** The issue's other choice. The owner chose the
  whole percent, which is what the rows and the list already showed; a
  decimal still rounds a small enough share to *0.0%* and needs the same
  under-one words.

## Consequences

- A category's share reads the same on every screen for the same period,
  and money spent never reads *0%*.
- The under-one words are a catalog value. A spec that renders a share
  through a stand-in needs `formatShare` on it: `createLocaleFormatStub`
  carries one, which writes en's words.
- A new screen that shows a share takes `localeShare` or `formatShare`; a
  `localeNumber` and a literal `%` would bring back the second rounding.
- [Journey 158](../e2e.md#158-one-share) reads the figures in a browser.

## Departures from the issue and the plan

- **Three figures beyond the issue's four.** The tooltip, By Country and
  Recurring write the same share, so they take the same formatter. The
  tooltip also changes its denominator, from the six slices to all the
  spending.

## What the browser runs found

Two readings on 2026-12-11 against the emulators
([journey 158](../e2e.md#158-one-share)), over the audit seed, whose
hostile rows leave every category but Groceries under one percent of
December's spending. At 1024px in en: Spending Analysis' Groceries *100%*
and four *<1%*; Category Breakdown's Groceries row *100%* and eight rows
*<1%*, an opened row's *% of Total* the same as its row; the chart's list
and its rows' spoken names (*View Subscriptions transactions, $1,499.99,
<1%*); the donut's tooltip, read by calling its own callback, *Groceries:
100%* and *<1%* for the other five slices; and the dashboard's list. In ja
and tc *1%未満* and *不到 1%* on the same surfaces, the names joined in
each language's way, and on the Recurring breakdown (*定期 (3) $2,250.99
1%未満* beside *単発 (11) … 100%*). At 320px and text size 1.3 every
share chip of the dashboard's list stood on one line inside its row: en
*100%* 38px and *<1%* 32px, ja *1%未満* 52px and tc *不到 1%* 56px, the
chip's right edge at 268 of the row's 280, with no sideways scroll. No
defect was met. By Country was not read: the seed holds one country.

## Known gaps

- **The exported files keep one decimal.** The PDF and the category
  summary's tables (`export.service.ts`) still write `toFixed(1)` and a
  `%`: a document, read apart from the screens.
- **An insight's sentence keeps its own number.** The share inside
  `insights.trendRisingBody`, `trendFallingBody`, `trendStartedBody` and
  `smallDripBody` is a rounded whole number in running text, and a share
  under one reads *0%* there.
  *Closed by
  [0284](0284-five-small-holds.md),
  with no change: the detectors hand over no share under 2%, so none can
  read 0%.*
- **The rows do not sum to 100.** A 99.5 reads *100%* beside a *<1%*.
- **Recurring's under-one case is held in en only.** Its spec renders
  through the stand-in's en words, not the three catalogs.
- **No gate holds a new share to the formatter.** A `localeNumber` binding
  followed by a literal `%` passes every check.
