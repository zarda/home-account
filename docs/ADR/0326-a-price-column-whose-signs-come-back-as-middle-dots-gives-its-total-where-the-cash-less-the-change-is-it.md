# 326. A price column whose signs come back as middle dots gives its total where the cash less the change is it

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #604, #695

Reference documentation lives in [../receipt-import.md](../receipt-import.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

The iOS app read the Japanese test receipt as -¥1,000, the cash handed over,
where it prints a total of ¥538. [0287](0287-what-the-device-reads-from-the-japanese-receipt.md) recorded why: text recognition
returns the price column apart from its labels, after every other line, with a
middle dot where each yen sign of it is printed. That record named one rule the
text points at and took none, since none had been measured. A narrower one is
measured here and taken. The same text now reads 538 at 0.6, flagged, with the
reason `tender`.

The reading is of the text. **The card has not been read on the simulator
again**, which is the last box of #604. The issue stays open for it.

Two things that no case held are held with it: the dollar refund slips in the
order the device returns them, and the answers the harness itself gives, its
*ruler*, which a table in its self-test now writes out.

Closes three gaps of [0287](0287-what-the-device-reads-from-the-japanese-receipt.md): the middle-dot rule nobody had measured,
the Japanese receipt's device text that no case held, and the dollar slips that
no case held.

Closes a gap of [0285](0285-the-parsers-harness-grades-with-the-device-lanes-own-module-and-one-mixed-set-is-pinned.md): the ruler that nothing held.

Narrows one more gap of [0287](0287-what-the-device-reads-from-the-japanese-receipt.md), the receipt read as its cash: the parser
reads its total, and the card on the device is owed.

Amends [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md): cash gives way to a total printed after the change with
no currency mark, where a middle dot leads it. Applies [0008](0008-universal-receipt-language-support.md).

## Context

The last lines of the device's text of `jp`, whole in 0287:

```
現金 ¥1,000
お釣り ¥462
登録番号 T7011001049267
·168
·151
·180
·499
·39
·538
```

The parser takes the largest marked figure and asks whether two others add up
to it, which makes it the cash ([0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)). Here 538 and 462 do, and they
were not paired. The change has its yen sign and the total has none, and a
marked figure pairs with an unmarked one only where the cash stands between the
two. That condition is what keeps a count and the price it counts from posing
as a total and a change. The total is printed after both, on the change's side
of the cash, so nothing demoted 1,000 and it was read at 0.8.

A middle dot is not a rare character. It is a bullet before an item, a bullet
before a number and the leader between a label and its price. Read as a currency
sign wherever it touches a figure, it makes money of all of those. In the
notes of an earlier reading that form broke 1,095 right receipts of 3,000. No
output of that run was kept, so the count is a lead and no measurement.

## Decision

### A dot is a sign only where the cash says so

A figure is *dotted* where exactly one middle dot touches its front, at the
start of the line or after a space. The largest dotted figure of a receipt is
its total only where it and the change come to the cash: a figure with a
currency mark, printed after the cash, not negative and in no labelled aside.
The total is then read at 0.6 with the reason `tender`.

The rule is asked last, after the pairs of 0188 and of [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md), and it
gives no figure a currency mark. `·499` and `·39` with no `·538` leave the cash
as it was, and so do a larger dotted figure beside the 538, two dots, and a dot
with a space after it.

Held by `receipt-text-parser.spec.ts`:

- *reads the total of the Japanese receipt as the device returns it, its price
  column after its labels and each yen sign of that column a middle dot, graded
  under the bar*, which holds the twenty lines as 0287 recorded them;
- *takes a middle dot before a figure for a currency sign only where the cash
  less the change, printed after it, unmarked and in no label, is the largest
  figure one leads*;
- *reads a bulleted number as the total where it and a figure printed after a
  round total come to it, graded under the bar, the cost*;
- *reads one bulleted number of a warranty or a ride card as the total the same
  way, the cost*.

Battery rows C232 and C233.

### The dollar slips are held in the device's order

0287 recorded that text recognition returned the two dollar refund slips with
their labels first and their price column after. The parser read them right and
still does: 14.03 as a credit at 0.5, and with the card's line as a purchase
whose type is asked at 0.3. Held by `receipt-text-parser.spec.ts`: *reads the
dollar refund slips as the device returns them, their labels first and their
price column after, as with each price beside its label*.

### The harness's ruler is written out

The digest of [0285](0285-the-parsers-harness-grades-with-the-device-lanes-own-module-and-one-mixed-set-is-pinned.md) pins the receipts of the fixed set. It does not
pin what judges them. A change to `judge`, to `sameAmount`, to `count` or to
the review bar moves every count, with the same digest printed above it.

`RULER` in `scripts/measure-receipt-parser.mjs` lists what each of the three
answers, as values: eight pairs of amounts, eighteen readings and what is said
of each, and fifteen pairs of readings and which columns they add to. The
values are written out, not worked out from the bar or from the functions, so
a moved bar fails the table as an edited function does. A commit that means to
change the ruler edits a row and says so.

The self-test is 211 cases, where 0285 left it at 100. Forty-one are the
table's: *the ruler: …*, one a row. The other 70 are one for each class
added since.

## The score tables

From `scripts/measure-receipt-parser.mjs`, seed 20261114, 912d7f70 against
9a7f2210, run four times, in New York and in Tokyo, month first and day first,
with the same rows in all four, so each count is of one run. No receipt newly
reads silently. The four rows read the same on the parser as it stands, with
the rules of [0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md) and [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md) narrowed after this one. 3,000 receipts a class, and
each count is the same joined and split unless two are given:

| Class | Silent before | Silent after | Right turned wrong, flagged |
|---|---|---|---|
| a price column after its labels, each sign a dot | 3,000 | 0 | 0 |
| items after bullets | 28 / 32 | 28 / 32 | 0 |
| a column of bulleted numbers beside a priced total | 3 | 3 | 157 |
| dots as leaders between a label and its price | 5 | 5 | 0 |

The first class turns 3,000 receipts right. The third is the cost: a round
total, a smaller price after it and a bullet's number that happens to be their
difference, `Total $20.00 / Tax $8.00 / ·12`, reads 12. One bullet is enough:
`Total $20.00 / Shipping $8.00 / ·12 months warranty` reads 12 as well. In the
mixed sets of 40,000, 508 to 545 receipts turn right and 24 to 33 turn wrong
under a flag. The fixed set, which prints no dot, does not move.

## What was rejected

- **A middle dot as the receipt's own sign wherever it touches a figure.** It
  is the rule 0287 names. A numbered bullet would become money.
- **Requiring three or more dotted lines** in place of the cash's sum. A column
  of bulleted numbers has them too. An earlier reading found it misreading
  1,512 of 3,000 such receipts, a lead with no output kept.
- **Requiring two dotted figures** beside the cash's sum. It would keep the one
  bullet from being read and still read the Japanese receipt, which has six.
  It was not measured, and the reading it would stop is flagged.
- **Pairing a marked and an unmarked figure on one side of the cash.** It would
  read this receipt with no dot, and give up what 0188 rests on.
- **Checking the items and the tax against the total.** 168, 151 and 180 and 39
  come to 538, a second witness #604 notes. The cash is witness enough here,
  and a sum over items is a rule of its own to measure.
- **Reading 合計**, by [0008](0008-universal-receipt-language-support.md).

## Consequences

- On the regex lane a receipt paid in cash whose price column comes back this
  way files its total, flagged with *a larger figure was read as the cash
  handed over*. Paid by card, with no change, it has no sum to go by, and the
  rule stays out.
- A count quoted from the harness can be set beside an older one while the
  digest and the ruler's table are both unchanged, and a change to either shows
  in its commit.

## Known gaps

- **The card on the device was not read again.** #604 asks for -¥538 on the
  review card in the simulator. The parser reads the text that device returned;
  no build carrying this rule has scanned the picture.
- **One picture, one simulator, one runtime**, as 0287 has it. How often a
  phone's photograph returns a yen sign as a dot is not known, nor whether
  another sign comes back so.
- **The model lane on this receipt is still unread**, and journey 222, which
  would hand the text to a card in a browser, was not run.
- **A receipt in this print with no cash line** reads whatever marked figure it
  has, or its largest bare one.
- **The ruler's table holds the amounts and the type.** What `judge` says of a
  date has no row in it.
- **The bar is one row's distance from being missed**: the table reads 0.69 as
  flagged and 0.7 as not. A bar moved within that hundredth would pass it.
