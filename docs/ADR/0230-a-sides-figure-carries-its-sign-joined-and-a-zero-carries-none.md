# 230. A side's figure carries its sign joined, and a zero carries none

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #614

Reference documentation lives in
[../locale-formatting.md](../locale-formatting.md),
[../import-fields.md](../import-fields.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A figure that stands for one side of a batch, income or expenses, is signed
in one place, `signedFigure(sign, amount, figure)` in
`core/utils/money-display.utils.ts`: the sign, a WORD JOINER (U+2060), then
the figure as the currency formatter wrote it. A zero carries no sign. The
import's summary step, Import History's totals and the duplicate warning's
rows go through it, so no figure breaks after its sign and no side with
nothing on it reads *+US$0.00* or *-US$0.00*. A figure that can no longer
break after its sign is fitted to its box: the summary's figures and Import
History's totals carry `appFitText`, as the stat cards' amounts do. The finding is draft F51 of the
whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

It builds on two records: the word joiner that
[0061](0061-a-period-total-is-swept-exact-or-shown-absent.md) moved into
`pinLeadingMinus`, and the fitted figure of
[0010](0010-nothing-truncates.md), which scales to a 12px floor before it
wraps.

## Context

Read on 2026-11-28 in journey 125's second run, against the emulators as the
seeded user Alex, on `/import/file`'s summary step at 1024px, light, text
size 1, with US$52.50 of expenses selected and no income. In tc the expense
card's *-US$52.50* lay in two line boxes, the minus alone on the first, and
the income figure *+US$0.00* ran 17px past its card's content edge. In ja
the expense read *-$52.50* on one line and the income *+$0.00*.

The template wrote the sign by hand, `+{{ line }}` in the income card and
`-{{ line }}` in the expense card, so the sign was no part of the figure and
a line could break after it. `ImportWizardComponent.moneyLines` fell back to
`formatCurrency(0, base)` for a side with nothing on it, and the template
signed that zero too. `.card-content` was a flex column with no
`min-width: 0`, so it could not shrink below its widest figure.

`pinLeadingMinus` already joined a formatter's own leading minus to its
figure, for the household overview's balance, the transaction page's period
totals and `StatCardComponent`; the summary step did not use it. Import History's `totalLines` had left an empty
side unsigned since 65478e20, but wrote its sign before the figure with no
joiner. The duplicate warning wrote `{{ type === 'income' ? '+' : '-' }}`
and the figure as two interpolations, which rendered *- USD 12.50* with a
space after the sign.

#614 asked for one helper beside `pinLeadingMinus` that writes a side's
figure, its sign joined and no sign on a zero, used by the summary step and
Import History's card, and for the summary cards' content to shrink to its
column.

## Decision

### One helper

`signedFigure(sign: '+' | '-', amount, figure)` returns `figure` alone when
`amount` is zero, `-0` included, and otherwise `sign`, U+2060 and `figure`
unchanged. Only the zero-ness of `amount` is read; the figure is the caller's
formatted string. The module now names the joiner once, `WORD_JOINER`, and
`pinLeadingMinus` uses the same constant, with no change to what it returns.

A figure that already starts with a minus, ASCII or U+2212, keeps that minus
and is not given a second sign: it comes back through `pinLeadingMinus`, its
own minus joined. Every caller hands in a side's magnitude, so this is
reached only by a legacy Import History record whose stored total is
negative.

### The callers

| Where | Now |
|---|---|
| The summary step's income and expense cards (`import-wizard.component.ts`, `moneyLines`) | each line through `signedFigure`, `'+'` for `incomeLines` and `'-'` for `expenseLines`; the empty side's `formatCurrency(0, base)` unsigned; the template's literal `+` and `-` gone |
| Import History's totals (`import-history.component.ts`, `totalLines`) | both paths, the per-currency lines and the legacy or zero line, through `signedFigure` |
| The duplicate warning's rows (`duplicate-warning.component.{ts,html}`) | `signedAmount(transaction, figure)`, where `figure` is the `localeCurrency` pipe's output and the zero test is `snapDisplayZero(amount, currency)`, so the sign follows the figure the reader sees |

### The fitted figure

A figure joined to its sign cannot break there, so a long one must fit its
box, on the summary step and on Import History alike:

| Where | The figure | Its box |
|---|---|---|
| The summary's two money cards (`import-wizard.component.{html,scss}`) | each money line's `.card-value` carries `appFitText`, and every `.card-value` takes the `white-space: nowrap` the directive asks of its host | `.card-content` takes `min-width: 0`, so the column shrinks with its card |
| Import History's income and expense totals (`import-history.component.{html,scss,ts}`) | each money line, `.stat .value`, carries `appFitText` and takes `white-space: nowrap` | `.stat` takes `min-width: 0`, so the box shrinks with its grid's track |

The directive then scales each line down as its box narrows. A side in more
than one currency has a line per currency, and each line is fitted on its
own, so two lines in one box can read at different sizes. At the
directive's 12px floor it sets `overflow-wrap: anywhere` and lets the
figure wrap, so a figure too long for its box even at 12px can still break
(*Known gaps*). Import History's fit came from the browser run (*What the
browser runs found*).

### Where it is held

- **The helper.** `money-display.utils.spec.ts`, describe *signedFigure*:
  *joins a minus to the figure with a word joiner*, *joins a plus the same
  way*, *signs nothing at zero, either side*, *signs nothing at a negative
  zero*, *leaves the figure itself as it was formatted, after the sign and
  the joiner*, and *puts no second sign before a figure that starts with its
  own minus, and pins that minus instead*.
- **The summary's lines.** `import-wizard.component.spec.ts`, under *the
  confirm step's totals*: *signs an expense-only batch's expense with a
  joiner after its minus, and leaves its income a bare zero*, the mirror for
  an income-only batch, and *signs every line of a side that is in more than
  one currency*.
- **The summary's card as it narrows.** The same spec, *the summary's
  signed figure, as its card narrows*, on the real template with the fonts
  pinned and each language's catalog words: *keeps the figure on one line
  inside its card, its sign beside its first character, at every width above
  the floor*, in en, ja and tc. The expense card narrows from 420px in 8px
  steps; at each step above the 12px floor the figure is one line, inside
  `.card-content` on both edges, with no overflow, and starts with `-` and
  U+2060. The case also requires that the figure scaled before the floor and
  that the floor was reached. No pixel width is asserted.
- **Import History.** `import-history.component.spec.ts`, *the sign before
  each side's money*: a failed attempt reads a bare zero on both sides, a
  zero side beside a signed one is unsigned, every side that holds money
  reads `+` or `-` and U+2060 before each currency's line, and a legacy
  record is signed by its own totals.
- **Import History's totals as the card narrows.** The same spec, *a
  record's signed totals as the card narrows at the largest text size (real
  template)*, at text size 1.3 with the fonts pinned and each language's
  catalog words: *keeps each signed total on one line inside its box, its
  sign beside its first digit, at every width above the directive's 12px
  floor*, in en, ja and tc. The card narrows from 1400px in 8px steps; at
  each step above the floor each total is one line, inside its `.stat` box
  on both edges, starts with its sign and U+2060, and the card does not
  scroll sideways. The case also requires that each figure stood at the
  stylesheet's own size at the widest step and scaled down before the
  floor. No pixel width is asserted.
- **The duplicate warning.** `duplicate-warning.component.spec.ts`, *joins
  its amount's sign to the figure, with no break opportunity between them,
  and signs no zero*.
- **On the emulators.** `import-wizard.smoke.spec.ts`, *reads an
  expense-only receipt's summary as a signed expense joined to its figure and
  a bare zero for income*.

## What was rejected

No helper other than the issue's was weighed. What was not taken is half
of it:

- **The joiner without the fit.** A figure that cannot break after its sign
  must fit its box. Without `appFitText` and `min-width: 0`, a long one
  runs past it, as the summary's income figure did in tc, and as Import
  History's totals did until the browser run found them.

## Consequences

- No figure on the summary step, on Import History's card or in the
  duplicate warning breaks after its sign, and a side with nothing on it
  reads a bare zero in each.
- A long figure on a narrow summary card or in a narrow Import History box
  gets smaller, down to 12px, where it used to wrap or overflow.
- The duplicate warning's expense reads *-USD 12.50*, its sign joined, with
  no space after it.
- `white-space: nowrap` sits on every `.card-value` of the summary, the
  skipped, dates and rows counts included; those are whole numbers and are
  not fitted.
- [Journey 162](../e2e.md#162-the-summarys-figures) reads the summary and
  the same record's card in a browser.

## Departures from the issue and the plan

- **The duplicate warning rides along.** The issue named the summary step
  and Import History; the warning's rows wrote the same hand-written sign
  and take the helper too.
- **The issue's widths are held by a narrowing case, not at 320 and 1024.**
  The spec narrows the card in Karma's window step by step rather than
  setting two viewport widths; the browser reading at 320 and 1024 is the
  journey's.

## What the browser runs found

Two readings on 2026-12-11 against the emulators
([journey 162](../e2e.md#162-the-summarys-figures)). The first read the
summary step with rows handed to the wizard: an expense-only batch's
Income a bare *$0.00* (*US$0.00* in tc) and its Expense *-$52.50* with
U+2060 after the minus, on one line inside its card at 1024 and 320px and
at text size 1.3; a batch in two currencies on each side, a line per
currency, each signed, joined and on one line inside its card, the long
ones fitted (14.2px in en and ja, and in tc 12.4px for
*+US$1,234,567.89* beside 14.5px for the euro line). Import History's
seeded CSV record read *+US$78,000.00* and *-US$25,200.00*, the failed
record a bare *US$0.00* on both sides, and the duplicate warning's amount
*-¥123,456,789*. That reading took Import History's figures' text and
sign, not their boxes.

**F2.** The fit this record gave the summary's figure was missing on Import
History's totals, and the second reading found them past their box: at
320px each `.stat` box is 117px, and tc's *+US$78,000.00* at the default
text size (18px) was 121px, 2px past each side; at text size 1.3 (23.4px)
en and ja ran 7px past each side and tc 20px, past the card's edge too.
`50d77a2d` and `1f1dceb6` fitted them as the summary's figure is (*The
fitted figure*, above). Read again at 320px: en and ja *+$78,000.00* at
16.4px and *-$25,200.00* at 16.9px, tc *+US$78,000.00* at 13.6px and
*-US$25,200.00* at 13.9px, at the default text size and at 1.3 alike, each
on one line inside its box with no sideways scroll; at 1024px each inside
its 218px box. The summary's two-currency batch read the same in the
second reading, tc's *+US$1,234,567.89* at 12.1px in a 211px card, just
above the floor.

## Known gaps

- **The list rows keep an unjoined sign.** `signedAmountText` in
  `transaction.model.ts`, which the transaction list and the review card's
  amount trigger use, writes its sign before the figure with no joiner.
  *Closed by
  [0309](0309-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  it writes the joiner `signedFigure` writes.*
- **At the 12px floor a figure can still break.** The fit directive lets a
  figure wrap anywhere once it reaches 12px, so a figure too long for its
  card or box even then can break after its sign. In the summary's spec
  the floor is reached at a 172px card in en, ja and tc; every width above
  it holds, and Import History's case holds every width above its own
  floor the same way.
- **Two lines in one box can differ in size.** Each currency's line is
  fitted on its own, so a side in two currencies can read its lines at two
  sizes, 12.4px and 14.5px in tc's summary income card in the browser run.
  *Closed by
  [0309](0309-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  a side's lines name one group and are fitted to its longest line.*
- **A figure that starts with its own minus drops the caller's sign.** Only
  a legacy Import History record with a negative stored total reaches it; it
  reads its own minus, joined, on either side.
