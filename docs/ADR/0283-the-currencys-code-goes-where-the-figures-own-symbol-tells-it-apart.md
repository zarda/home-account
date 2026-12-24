# 283. The currency's code goes where the figure's own symbol tells it apart

**Status:** Accepted · **Date:** 2026-12-25 · **Issues:** #664

Reference documentation lives in
[../locale-formatting.md](../locale-formatting.md),
[../dashboard.md](../dashboard.md),
[../ui-overflow.md](../ui-overflow.md) and [../e2e.md](../e2e.md).

The three totals and the insight cards wrote the currency's code beside
their label whatever the figure said. A dollar account read in Traditional
Chinese showed *USD* beside *US$1,234*, and a franc account showed *CHF*
beside *CHF 1,234*. Now one rule decides: the code goes where the figure's
own symbol already tells the currency apart, and stays everywhere else, a
bare *$* first of all. The finding is a row of #664, itself a row of
tracker #622. The browser run found a second thing, a fitted figure that
was not fitted again when the text size changed under an open page, and
that is fixed here too.

Amends
[0010](0010-nothing-truncates.md): a fitted figure is measured again when
the root font size changes, and not only when its parent's width does.

Keeps `formatCurrency` as it was: no figure is written any differently.

## Context

`app-stat-card` draws a `labelSuffix` beside its label. Two of the card's four
users pass one, `FinancialSummaryComponent`, for the three totals, and
`InsightCardComponent`, for the headline figure, and both passed the base
currency's code.

The code is needed where the figure says *$* and nothing more, since
several currencies are written so. But `Intl` writes a currency's
symbol for the reader's locale, and widens it where a bare sign would be
taken for another: *US$* for a reader in Taiwan, *NT$* for one in the
United States. There the code said it a second time. Some currencies have
no sign at all in a locale, and the symbol is the code itself.

It was read in the browser run of
[0226](0226-a-share-of-a-total-is-written-one-way-and-a-share-above-nothing-never-reads-0.md)
to 0232 and filed in #664. No record listed it.

## Decision

### One rule, on the service that writes the figure

`CurrencyService.showsCodeBesideFigure(currencyCode)` answers for the
reader's language now, beside `formatCurrency`. It asks `Intl` for the
currency's symbol twice, as `symbol`, which is what the figure carries, and
as `narrowSymbol`, the shortest sign there is.

| What `Intl` writes | The code |
|---|---|
| the two differ: the symbol was widened to tell it apart (*US$* against *$*) | not shown |
| the symbol is the code itself (*CHF*) | not shown |
| the two are the same sign (*$*, *€*, *£*, *¥*) | shown |
| `Intl` refuses `narrowSymbol`, or the code | shown |

The code is compared upper-cased, since `Intl` writes it in capitals
however it was stored. A refusal shows the code: a currency named twice is
better than a *$* that names none.

Each of the two components keeps a computed, `codeBesideFigure`, the code
or an empty string, and binds it to `labelSuffix`. An empty suffix draws
nothing. The computed follows the reader's language, so a switch changes
the figure and the code together. The stat card did not change.

### What the rule gives

Read in Chrome 159 on a Mac, as symbol / narrow symbol:

| | en | ja | tc |
|---|---|---|---|
| USD | $ / $, shown | $ / $, shown | US$ / $, not shown |
| TWD | NT$ / $, not shown | NT$ / $, not shown | $ / $, shown |
| HKD | HK$ / $, not shown | HK$ / $, not shown | HK$ / $, not shown |
| CHF | CHF / CHF, not shown | CHF / CHF, not shown | CHF / CHF, not shown |
| SGD | SGD / $, not shown | SGD / $, not shown | SGD / $, not shown |
| EUR | € / €, shown | € / €, shown | € / €, shown |
| GBP | £ / £, shown | £ / £, shown | £ / £, shown |
| KRW | ₩ / ₩, shown | ₩ / ₩, shown | ￦ / ₩, not shown |
| JPY | ¥ / ¥, shown | ￥ / ￥, shown | ¥ / ¥, shown |
| CNY | CN¥ / ¥, not shown | 元 / ￥, not shown | CN¥ / ¥, not shown |
| AUD | A$ / $, not shown | A$ / $, not shown | AU$ / $, not shown |
| PHP | ₱ / ₱, shown | PHP / ₱, not shown | PHP / ₱, not shown |

One of these is an accident of the rule. The won loses its code in
Traditional Chinese only because Chrome writes a full-width sign there,
which differs from the narrow one. The reader still sees a won sign, so it
is left.

### *€*, *£*, *₩* and *¥* are not judged

*€* names one currency, and the code beside it adds little. *¥* names two.
Deciding sign by sign which of them tells enough would be a list of this
app's own, to be kept by hand beside the one `Intl` keeps. They stay as
they were.

### What was not chosen

- **The code always, and the figure with the narrow symbol.** *USD* beside
  *$1,234* in every language names the currency once as well. It would
  write these figures unlike every other one on the page, where the reader
  sees *US$*.
- **Leaving the code out everywhere.** A bare *$* would then name nothing.

### It reaches the household page

The plan named the dashboard and the insight cards. The household overview
draws the same `app-financial-summary`, so its totals follow the rule as
well.

### A fitted figure follows the text size

`appFitText` shrinks a figure to its column. 0010 has it measure again when
its parent's width moves, and the directive watches its own text. The
account's text size sets the root font size, which can change under what is
drawn: a choice in Settings is applied at once, with the shell's own fitted
labels, the header's title and the bottom bar's, standing through it. The
text grows, a column sized in px stays as wide as it was, and neither of
the two saw it.

`FitTextRegistry` now watches `<html>`'s inline style as well
(`watchRootFontSize`), which is where the text size is written. The watch
is set up when the first figure registers, and reads nothing then. The
root's computed font size is first taken by the first measuring pass
(`flush`). From then on it is read on each write, and every registered
figure is marked only when that size has moved. A write before the first
pass marks nothing, since every figure still waits for that pass, which
fits it at the size of the moment. Other code writes custom properties on
the same element with every viewport event, so a write that leaves the size
alone measures nothing.

At first the size was read at registration, and the whole unit lane found
what that cost. *changes between the desktop row and the phone card at once,
with no part of the card sliding*
(`transaction-preview-table.overflow.spec.ts`) failed in some run orders on
a machine whose system scheme is dark, with ten colour transitions in
flight. A figure registers inside the page's first change detection. The
read forced a style pass over the whole document while it still stood
without its theme class; `ThemeService` added `dark-theme` right after, and
every element with a colour transition started one. So registration now
reads no computed style.

The registry lets go of both its observers when it is destroyed, since the
root element outlives it. It also remembers the parent each figure was
registered under, so a figure whose host had already left that parent is
still let go.

### Where it is held

- `currency.service.spec.ts`, under *showsCodeBesideFigure*: *shows ${code}
  in ${locale}, where the figure carries a bare sign*; *leaves ${code} out
  in ${locale}, where the figure's sign already names the country*; *leaves
  ${code} out in ${locale}, where the figure is written with the code
  itself*; *answers for ${code} in ${locale} by the signs this browser
  writes*, for the currencies whose signs a browser's data may move; *leaves
  a code stored in lower case out in ${locale}, where the figure is written
  with that code*; *shows a malformed code, which the browser refuses to
  format*; *shows the code where the browser refuses a narrow symbol*.
- `financial-summary.component.spec.ts`, under *FinancialSummaryComponent,
  with the real currency service*: *names the currency beside each label
  where the figure carries a bare sign*; *leaves the code out of all three
  cards where the figure's own sign names the currency*; *follows a language
  switch with the figure, both ways*; *keeps each label and figure inside
  its card in a 280px strip at text size 1.3, ${currency} in ${locale}*.
- `insight-card.component.spec.ts`, under *InsightCardComponent, with the
  real currency service*: *names the currency beside the headline's label
  where the figure carries a bare sign*; *leaves the code out where the
  headline's own sign names the currency*; the language switch again; *keeps
  the headline's label and figure inside its card in a 280px strip at text
  size 1.3, ${currency} in ${locale}*.
- `fit-text.directive.spec.ts`, under *under a root font size that
  changes*: *fits a value again when the root font size grows under it*;
  *gives a shrunk value its room back when the root font size goes back*;
  *does not re-measure on a root style write that leaves the font size
  alone*; *lets go of a value whose host left its parent before it was
  destroyed*; *measures nothing more once its registry is destroyed: no
  pass is left waiting, and a root font size that changes asks for none*.
  Under *appFitText, before its registry has measured anything*: *reads no
  computed style while its page is first rendered, and still follows a text
  size that changes after*; *fits a value to the text size set before its
  first pass, and asks for no other pass on its account*.
- Journey 220 of [e2e.md](../e2e.md).

## Consequences

- A label is shorter by its code wherever the figure names the currency.
- A spec's stand-in for `CurrencyService` needs `showsCodeBesideFigure`
  wherever it renders either component, the household overview's included.
- The rule follows the browser's own currency data. A browser that comes to
  widen a sign drops the code beside it with no change here.
- Every figure that carries `appFitText`, and not these cards alone, is
  fitted again when the account's text size changes.

## What the browser runs found

Journey 220, read on 2026-12-25 on the emulators as the seeded account, on
`/dashboard`'s three totals and the two cards of `/reports?tab=insights`
that carry a figure. The app's window was off screen for the run, so
nothing was read in view: what is read is the DOM, boxes and screenshots.
The currency was changed through the Settings select's own handler, called
from the page, and the language and text size through the account's
preferences, so the readings are diagnostic-grade.

**The rule.** 96 readings, four currencies in three languages at two text
sizes, two widths and two surfaces. Every card agreed with it:

| | en | ja | tc |
|---|---|---|---|
| USD | *USD*, *$6,777,218.50* | *USD*, *$6,777,218.50* | *US$6,777,218.50* |
| TWD | *NT$202,245,644* | *NT$202,245,644* | *TWD*, *$202,245,644* |
| CHF | *CHF 5,290,744.83* | *CHF 5,290,744.83* | *CHF 5,290,744.83* |
| JPY | *JPY*, *¥988,754,662* | *JPY*, *￥988,754,662* | *JPY*, *¥988,754,662* |

Every label and figure stayed in its card, and no page scrolled sideways,
at 1024 and at 320.

**Found and fixed: a fitted figure and a text size that changes.** With the
dashboard open, the preference was written to 1.3 from the page. No control
on the dashboard does that, so the step is a stand-in. *Total Expenses* then stood at 31.2px, 175px of text in a
143px column, drawn to the card's edge. Frames ran and it stayed so, where
a fresh arrival fits it. *fix(layout): a fitted figure is fitted again when
the text size changes under it* is the change described above, with *a
fitted figure follows a text size that changes under it* as its cases. The
page was then read again, after the seeds were run again. The three totals
in turn, each inside its 143px column:

| The text size | Font sizes |
|---|---|
| 1 | 22.27px, 24px, 21.84px |
| 1.3, the page left open | 22.19px, 24.985px, 21.86px |
| 1 again | 22.27px, 24px, 21.84px |

At 1.3 they are the sizes a fresh arrival had given, and the 24px is the
stylesheet's own, with no size written on the figure.

Not read: the household overview's totals; HKD, SGD, EUR, GBP, KRW and the
rest of the table above, which is `Intl`'s answer and not a page's; the
currency chosen in the select by hand; and the change of text size on the
insight cards.

A second reading the same day, on the tree at `6c8a5fd9`, read USD at
1024: the code beside *$6,777,218.50* in English and Japanese and
*US$6,777,218.50* bare in Traditional Chinese, on the summary cards and
the insight cards. The text size was written 1, 1.3 and 1 under the open
dashboard and the three figures were fitted each time, each 143 of 143;
and *Extra large* chosen in Settings by a real click at 375 left the
header's title and the bottom navigation's words inside their boxes. Not
in view either.

## Known gaps

- **The table is one browser's.** Safari and Firefox carry their own
  currency data, and the iOS app's web view is WebKit. The rule asks the
  browser that writes the figure, so it should hold in each; none but
  Chrome was read.
- **The won in Traditional Chinese loses its code by its sign's width**, as
  said above.
- **The widths in the cases do not turn on this change.** Each case reads
  which code its labels carry, but the label and the figure fit with it or
  without it.
- **A change of the browser's own default font size is not seen.** It
  writes no style on `<html>`, so a figure is fitted to it at the next
  arrival, or when its column or its text changes.
- **The shell's labels were not read through a change made in Settings.**
  The run read the dashboard's totals, and the cases a probe.
