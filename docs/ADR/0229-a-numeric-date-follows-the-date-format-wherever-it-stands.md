# 229. A numeric date follows the Date format wherever it stands

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #579

Reference documentation lives in
[../locale-formatting.md](../locale-formatting.md),
[../period-totals.md](../period-totals.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A date written in figures is written by `DateFormatService`, which reads the
account's *Date format* and, on *Automatic*, the language, wherever it
stands: alone, as one end of a range, or beside a time. A range is its two
dates, each as `formatDate` writes it, joined by the language's own pattern,
`common.dateRange`; a date with its time is the date, a space and
`LocaleFormatService.formatTime`. The phone's range caption on the
transaction list, Export's range, Import History's days, the answer card's
and the search dialog's periods, Patterns' window, the household budget's
window, the duplicate warning's date and the exported PDF's dates now read
as the filters' From and To read. This record holds the dates of #579; its
lists and names are
[0228](0228-a-list-and-a-rows-name-take-their-separators-from-the-catalog-and-a-notice-names-a-section-by-its-label.md).
The finding is draft F16 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

Amends
[0058](0058-a-formatted-date-follows-the-chosen-language.md), beside
[0171](0171-second-copies-fold-into-one-copy-of-each-helper.md),
[0182](0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)
and
[0191](0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md),
which amended it before: a figure-only date is no longer formatted by a
named `Intl` style where the account stored a pattern.

## Context

0058 made `LocaleFormatService` the one place a date is formatted, by a
named style that follows the language, and kept the `dateFormat` preference
for `DateFormatService.formatDate`, whose three stored patterns an account
keeps. Single dates beside a control went through `formatDate`; ranges and
dates with a time did not.

Read on an account whose *Date format* is *MM/DD/YYYY*, in ja, tc and en:
the filters' From and To, the household budget's period and goal date,
About's feedback date and Settings' rate line read *11/01/2026* and
*11/30/2026*. The transaction list's phone caption (`periodCaption`, through
`LocaleFormatService.formatRange(…, 'medium')`) read *2026/11/01～2026/11/30*
in ja, *2026/11/1至2026/11/30* in tc and *Nov 1 – 30, 2026* in en. Export's
range (`ExportDialogComponent.dateRangeLabel`, `toLocaleDateString`) read
*2026/11/1 - 2026/11/30* in ja and tc and *11/1/2026 - 11/30/2026* in en.
`/import/history` (`formatDay`, through `LocaleFormatService.formatDate(…,
'short')`) read *2026/11/19 11:23* in ja. So in ja one month took three
shapes between the list's caption, its filters and Export, and at 1024px in
en the filters and Export still read it two ways.

#579 asked that every date on screen go through `DateFormatService`, which
gains a range and a date with its time, so one month reads in one shape in
the caption, the filters and Export, in each language and each *Date
format*, and that `/import/history`'s dates follow the *Date format*.

## Decision

### A range is two dates and one pattern

`DateFormatService.formatRange(start, end)` writes each end through its own
`formatDate` and joins them by `common.dateRange`: `{{start}} – {{end}}` in
en, `{{start}}〜{{end}}` in ja and `{{start}} 至 {{end}}` in tc. Ends that
arrive swapped are put in order; two instants on one local day read as that
one date; a missing or invalid end reads empty, and an open-ended range is
the caller's to word.

`formatDateTime(date)` is `formatDate`, one space and
`LocaleFormatService.formatTime`, the join Import History made by hand.

### The sites moved

| Where | Now |
|---|---|
| The transaction list's phone caption (`transactions.component.ts`) | `formatRange` |
| Export's range (`export-dialog.component.ts`, `dateRangeLabel`) | `formatRange` |
| Import History's day on a record's header, and the day and time in its buttons' names | `formatDate`, and `formatDateTime` |
| The answer card's and the search dialog's period (`nl-answer-card.component.ts`, `ai-search-dialog.component.ts`) | `formatRange` for a closed period; an open end is `…` inside `common.dateRange`, the other end by `formatDate` |
| Patterns' window (`insights-tab.component.ts`) | its two month names, still worded, joined by `common.dateRange` instead of an en dash in every language |
| The household budget's window (`household-plans.component.ts`) | `formatRange`; `household.plans.window`, the same pattern under its own key, is retired, so there is one key |
| The duplicate warning's date (`duplicate-warning.component.html`) | `formatDate`, where it bound `localeDate:'short'` |
| The exported PDF's row dates and both footers (`export.service.ts`) | `formatDate` |

### The PDF's period keeps an ASCII hyphen

The PDF's period line follows the dialog's dates, so its rows and footer
do too. `ExportService.pdfPeriod(start, end)` writes the two local days by
`formatDate` around ` - `, not the language's pattern: offline, the face a
PDF falls back to cannot draw 〜 or 至. One local day reads as that one
date, as the dialog's range does.

### What stays worded

The weekly recap's range, through `LocaleFormatService.formatRange(…,
'medium')`, which keeps it as its one caller; every date written with a
month's name, which follows the language by design; and Settings'
*Automatic* example, which shows what the language writes.

### Where it is held

- **The service.** `date-format.service.spec.ts`, describe *formatRange and
  formatDateTime*, in en, ja and tc on *Automatic* and each stored pattern:
  *writes both ends as formatDate writes them, joined by the catalog
  pattern*, *reads one day as one date*, *keeps two days ten minutes apart
  across midnight as a range*, *writes the date, one space and the time as
  formatTime writes it*, and Timestamps. It runs in `test:dates`, in New
  York and in Tokyo.
- **The caption.** `transactions.component.spec.ts`, describe *the phone's
  caption, in the account's Date format*: *reads the two dates the filters'
  From and To show on MM/DD/YYYY*, in en, ja and tc; the wrap cases beside
  it read the longer captions.
- **Export.** `export-dialog.component.spec.ts`, *shows the two dates the
  filters show on MM/DD/YYYY*, in each language; `export.service.spec.ts`
  (in `test:dates`), *writes the period as its two local days in the stored
  pattern around an ASCII hyphen*, *writes a period of one local day as that
  one date*, and the report's row dates and both footers' day in the stored
  pattern.
- **Import History.** `import-history.component.spec.ts`, *writes a
  record's day in the stored pattern and its time in the language's*, the
  buttons' names built from the same day and time, and *keeps the time of
  day on one line beside the longer MM/DD/YYYY day, from a 320px phone to a
  430px one, in en*.
- **The other sites.** `nl-answer-card.component.spec.ts` and
  `ai-search-dialog.component.spec.ts`, *reads a closed period as the Date
  format's range* and *keeps an ellipsis for an open end inside the
  language's range pattern*; `insights-tab.component.spec.ts`, *joins the
  window's first and last month by the language's range pattern*;
  `household-plans.component.spec.ts`, *read the window in ${locale} as it
  read under its own key, two dates around the same words*;
  `duplicate-warning.component.spec.ts`, *writes a row's date in the
  account's stored Date format*.
- **On the emulators.** `export-dialog.smoke.spec.ts` writes rows on 3 and
  28 August 2026, reads them back as the dialog's period, and reads
  *03/08/2026* and *28/08/2026* on a *DD/MM/YYYY* account;
  `import-history.component.smoke.spec.ts`, *a stored record's day reads day
  first, as the account's stored Date format writes it, on its header and in
  its buttons' names*.

## What was rejected

- **`Intl.DateTimeFormat`'s `formatRange`.** In ja it zero-pads a range,
  *2026/11/01～2026/11/30*, where the single date on *Automatic* does not,
  so the range and the filters beside it would still differ; and it knows
  nothing of a stored pattern.
- **Keeping `household.plans.window`.** Two keys with the same three values,
  one for the household's window and one for every other range.

## Consequences

- One month reads in one shape in the caption, the filters and Export, in
  each language and each *Date format*.
- **The phone's caption grows in en.** *Nov 1 – 30, 2026* becomes
  *11/01/2026 – 11/30/2026* on *MM/DD/YYYY*, or *11/1/2026 – 11/30/2026* on
  *Automatic*: what the issue's criterion asks, and longer. The caption
  wraps at the spaces round its dash.
- A one-day household window and a one-day PDF period now read as one date.
- A spec stand-in for `DateFormatService` that one of these sites reaches
  needs `formatRange` or `formatDateTime`.
- [Journey 161](../e2e.md#161-one-month-one-shape) reads the shapes in a
  browser, including the caption at 320px and text size 1.3.

## Departures from the issue and the plan

- **More sites than the issue's three.** The answer card's and the search
  dialog's periods and Patterns' window were joined by an en dash in every
  language; the duplicate warning's date bound `localeDate:'short'`; the
  PDF's period line follows the dialog, so its rows and footer had to as
  well. All of them move.
- **The PDF's ASCII hyphen.** The one range not joined by the language's
  pattern, for the reason above.

## What the browser runs found

Two readings on 2026-12-11 against the emulators
([journey 161](../e2e.md#161-one-month-one-shape)), as Alex on
*MM/DD/YYYY*, the period December 2026. The phone's caption at 320px and
text size 1.3 read *12/01/2026 – 12/31/2026*, *12/01/2026〜12/31/2026* and
*12/01/2026 至 12/31/2026*, each on one line with no sideways scroll; the
filters' *From* and *To* read its two dates; Export's range at 1024px read
the caption's three ranges word for word. Import History wrote a record's
day by the stored format and its time in the language's own form,
*12/02/2026 1:52 PM*, *12/02/2026 13:52* and *12/02/2026 下午1:52*, and its
buttons' names carried both. A saved answer's range in tc read
*12/01/2026 至 12/31/2026*, as did its *View matching* button's name. A
duplicate warning's date read *12/11/2026* in each language, on one line
inside the warning at 320px in the second reading. Patterns' month range
kept its month names, by design. On *Automatic* the caption read
*12/1/2026 – 12/31/2026*, *2026/12/1〜2026/12/31* and
*2026/12/1 至 2026/12/31*, each on one line. No defect was met. The
caption was not read at 375px.

## Known gaps

- **No gate bans `toLocaleDateString` in feature code.** A new numeric date
  written that way, or through `localeDate:'short'`, passes every check.
  *Closed by
  [0314](0314-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-spinner-in-a-wider-set-of-controls-and-an-empty-catch.md):
  `dates:check` counts both against a baseline that may only shrink.*
- **`pdfPeriod` does not order reversed ends** as `formatRange` does. Its
  callers always pass them in order.
