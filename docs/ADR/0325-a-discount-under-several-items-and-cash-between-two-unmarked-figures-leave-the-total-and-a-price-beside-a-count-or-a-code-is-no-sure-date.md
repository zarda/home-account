# 325. A discount under several items and cash between two unmarked figures leave the total, and a price beside a count or a code is no sure date

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #701

Reference documentation lives in [../receipt-import.md](../receipt-import.md),
[../dates.md](../dates.md) and [../testing.md](../testing.md).

#701 lists the purchase receipts the device's text parser still read wrong
with nothing flagged: an item for the total under a discount, the cash for the
total where neither the total nor the change prints a currency mark, a loyalty
number for the total beside a tax, and a price or a code read as part of a
date. Five rules take them up. Each was measured alone on the harness, against
the commit before it, and none makes a receipt that read right read wrong in
silence.

A sixth shape is measured and left. A total printed as a bare whole number over
its tax reads as the tax, with nothing flagged. The flag that would catch it
also flags the store number over a total that reads right. Whether that trade
is wanted is the owner's to decide, and stays open on #701.

Closes a gap of [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md): the bare figure on a line whose only money is a
labelled aside. Closes a gap of [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md): the costs around the colon that
no case held are pinned.

Narrows a gap of [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md), the four-digit code before a price, which is
still read as a date and is now a doubtful one; three gaps of
[0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md), the discount whose larger item is not the first, the cash with
both sides unmarked, and the marked discounts the harness still reads
silently; one of [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md), the run that holds a whole price before its
sign; and the same three shapes where [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md) restates them.

Amends [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) and [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md): the discount rule, the cash rule and
the rule for a run that holds a price each take in one more print. Applies
[0008](0008-universal-receipt-language-support.md).

## Context

The parser reads no word. It takes the largest figure of the best-marked kind
and then asks whether the figures around it say that the largest is something
else: the cash, the price before a discount, a count
([0013](0013-the-printed-total-is-the-amount-not-the-item-sum.md), [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)). Each shape of #701 is a receipt where that
second question was not asked, because a condition of the rule was narrower
than the print.

- `Bread $1.10 / Milk $4.80 / Coupon -$1.50 / Total $4.40` read 4.80 at 0.8.
  The rule took the discount off the largest figure alone, and 4.80 less 1.50
  is not the total. It works where the first item is the largest, or a subtotal
  is printed.
- `Total 12 $0.96 / Cash $20.00 / Change 8` read 20 at 0.8. A total and a
  change are paired across the cash where one of them carries a currency mark.
  Here neither does.
- `Summe 184,73 EUR / (IVA 5% €9,24) Points 1847` read 1,847 at 0.8. A bare
  number is a count where a price stands on its line, and a labelled aside
  prices nothing.
- `Ref 2025 1.10` read as 10 January 2025 at 0.9.
- `Summe (2) 12,10 €` read as a date in 2010, and its price was lost to it.

## Decision

### A discount comes off everything printed above it

Where the discounts taken off the largest figure alone leave no figure of the
receipt, the unlabelled figures printed above that one are added to it first,
as long as they print as the same kind of money. A subtotal needs no such
sum, and a receipt that prints one reads as before. The total is read at 0.6
with the reason `discount`.

A saving that prints no mark of its own is still no discount, and a saving
larger than every item is still read as the total.

A gift card taken off after the total is printed as a discount is. `Total $5.90
/ Gift card -$1.50 / Card $4.40` reads 4.40, flagged, as it did before (C224).

Held by `receipt-text-parser.spec.ts`: *adds the items printed above the larger
one before the discount leaves the total, graded under the bar*, and *reads the
item where the saving prints no mark of its own, the known gap*. Battery rows
C223 and C224.

### Two unmarked figures pair across the cash

Where no pair with a mark sums to the cash, two that print no mark may: one
printed before the cash and one after it. The cash must be printed once as
money. `Tea $20.00 / Total
$20.00` is a price and its total, not cash, whatever is numbered around it.
The total is read at 0.6 with the reason `tender`.

The cost is a receipt whose bare numbers happen to sum to its round total, one
on each side: `Table 12 / Total $20.00 / Guests 8` reads 12, flagged, where it
read 20.

Held by `receipt-text-parser.spec.ts`: *pairs a total and a change that both
print no currency mark with the cash that stands between them*, and *reads a
bare number above a round total as the total where another below completes the
sum, graded under the bar, the cost*. Battery rows C225 to C227.

### A bare number after a labelled aside is a count

Where the only money on a line is a labelled aside, a bare whole number after
the aside is a count, if the receipt prints money elsewhere. It is flagged with
the reason `count`. It stays money where the figures above it say it is the
total: where one of them, or their sum, equals it, with the aside's own money
added or not. `Tea $23.00 / Bread $23.00 / Total (incl. tax $3.68) 46` reads 46
at 0.8.

Held by `receipt-text-parser.spec.ts`: *reads a bare number after a tax in
labelled parentheses as no money where the receipt prints money elsewhere,
flagged*, and *keeps a bare total after its tax in labelled parentheses where
the figures above come to it, or no other money is printed*. Battery rows C169
and C228.

### A four-digit number beside what may be a price is a doubtful date

A four-digit number, a space and a figure with two decimals is graded 0.3 as a
date, under the bar, so the date is asked. It also gives way to any date the
receipt prints whole, and to a year-first date with its marks.

**It is not dropped.** `2026 1.15` is how some receipts print 15 January, and
nothing tells it from `2025 1.10`, a code and its price. All 3,000 receipts of
the class that prints the date that way read their date before the rule and
after it. Graded, the date they mean is offered and asked about. Dropped, it
would be gone. The run also stays out of the amount, as before: as money, the
code would be the largest figure on the receipt.

Held by `receipt-text-parser.spec.ts`: *grades a four-digit number a space parts
from a figure with two decimals as a doubtful date: a code and its price, or a
year apart from its month and day*, and *reads the date printed whole elsewhere
before a four-digit code and its price, and keeps both out of the amount hunt
as before*. Battery row C229.

### A price after a count in parentheses is money

A run of numbers that holds a whole price before its sign **and a
parenthesis** is no date, where no smaller figure of money is printed after it.
`Summe (2) 12,10 €` reads 12.10 at 0.8, and no date.

[0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md) turned down the broad form, barring every run that holds a price,
since 52 receipts newly read silently. This one is narrower twice. The
parenthesis says that the first number is a count, which a date's day never
is. And the condition on what follows keeps the rule off an item's line: in
`Kaffee (2) 12,10 € / You saved 2,10 € / Total 10,00 €` the item is larger than
the total, and the wrong date had been hiding it. Without that condition 25
receipts whose items print a count read silently that had read right. That
count is from the task's notes; no output of the run was kept.

Held by `receipt-text-parser.spec.ts`: *reads a price after a count in
parentheses as money and no date where no smaller figure is printed as money
after it*, and *leaves the price of an item after a count in parentheses to the
date, flagged, where a saving with no mark and the total follow it*. Battery
rows C168, C230 and C231.

### The two costs of the colon are pinned

[0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md) made a colon part no date, and named two times it splits on a
refund's total line with no case to hold them: `10: 15: 26`, with a space after
each colon, and the same time with fullwidth colons. The refund reads its
amount at 0.6 and its type is asked. No rule changes. Held by
`receipt-text-parser.spec.ts`: *asks a refund as a purchase, its amount
flagged, where the time on its total's line is written with a space after each
colon or with fullwidth colons, the cost*.

## The score tables

Every count is from `scripts/measure-receipt-parser.mjs`, seed 20261114, 3,000
receipts a class, read joined and split. Each pair was run four times, in New
York and in Tokyo, month first and day first, and the rows of the four are the
same. The commits a run prints are of the branch the rules were written on.
Receipts read silently, joined and then split:

| Rule | Commits | Class | Before | After | Cost |
|---|---|---|---|---|---|
| discount | 91191d36 to bf4aa8a2 | the larger item not first | 1,681 / 1,681 | 816 / 816 | 11 asked about their type |
| | | marked discounts | 281 / 281 | 134 / 134 | |
| cash | 4d050bde to e684ad98 | both sides unmarked | 2,396 / 2,852 | 16 / 16 | |
| | | a table and guests around a round total | 0 / 0 | 0 / 0 | 799 right turned wrong, flagged |
| aside | e684ad98 to 14bc2e1f | a bare number after an aside | 2,016 / 0 | 64 / 0 | 10 asked about their type |
| code | 14bc2e1f to 853f2d2c | a year-like code: dates read right | 411 / 1,459 | 1,459 / 1,459 | |
| count | 853f2d2c to 4311a377 | a count before the total | 1,249 / 1,249 | 414 / 414 | |
| | | a count before each item | 687 / 687 | 526 / 526 | 13 right newly flagged |

The first four rules make no receipt newly silent. The fifth makes 14 in each
run, none of which had read right: ten receipts with a count before each item,
five a layout, and four of the sixth mixed set. Each was wrong and flagged, and
is wrong and not flagged.

In the six mixed sets of 40,000, read joined, the discount rule turns 263 to
336 receipts right, the cash rule 498 to 513, the aside rule 374 to 436 and
the count rule 225 to 252. The cash rule turns 164 to 183 wrong, under a flag.
The fixed set, whose receipts are the ones 0286 counted, reads 2,619 silently
joined and 4,327 split after the discount rule, where it read 2,688 and 4,396,
and does not move after that but for one receipt of the split layout, which
the cash rule turns wrong under a flag.

**All of the wave's parser rules together**, those of [0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md) and
[0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md) with these, 165bc7d7 against 347e7fa6: in a mixed set of 40,000,
between 255 and 293 receipts read joined that had read right read wrong, and
223 to 247 read split. Every one is flagged. Between 4,548 and 4,666 joined,
and 4,261 and 4,370 split, are newly asked about their type, nearly all of them
by 0324's rules. Of a set's receipts read joined, about 8,400 to 8,600 were
silent before and 3,791 to 3,960 are after.

## Not taken: a total printed as a bare whole number

`合計 3点 980` over `内税 ¥72` reads 72 at 0.8 (C92). The parser sees one marked
figure and a bare number above it, which is what `Store 123 / Total $5.00`
prints too.

A flag for it was written, measured and discarded: one marked figure on the
receipt, the bare number printed right before it, and a ratio between them that
a tax could have, 1 to 25 per cent. **It was measured in one run**, in New York
and month first, not in four. All 3,000 receipts of the class with a bare total
over its tax stop reading silently. Of 3,000 receipts with a store number over
their total, 1,177 that read right are flagged. So are 685 to 756 of each mixed
set of 40,000 read joined, and 299 of the fixed set read joined and 267 split.
No receipt newly reads silently.

Under the harness's rule the flag passes: it silences nothing. What it costs is
attention, on receipts that were read right, and #701 holds the counts and the
question. Pin: *reads a total printed as a bare whole number over its tax as
the tax, the known gap*.

## What was rejected

- **Dropping the four-digit code's date.** Above: it loses every date printed
  with its year apart.
- **Barring every run that holds a price.** 0189's count stands, and
  `Summe 2 12,10 €`, with no parenthesis, still reads as a date.
- **Adding the items to the discount's sum whatever the first try says.** The
  sum is tried only where the largest figure alone leaves no total, so a
  receipt that reads today reads the same way.
- **Pairing any two bare figures.** Two on one side of the cash are a table and
  its guests, or two counts. They are paired only across it.
- **Calling every bare number after an aside a count.** `Total (incl. tax
  $3.68) 46` is a total. What the figures above come to tells the two apart.

## Consequences

- A total read under a discount, past the cash or beside a count carries a flag
  that says so on the card, by the sentences of [0323](0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md).
- Some receipts that read right now carry a wrong amount under a flag. The
  classes print them on purpose, so their share there is no measure of how
  often a shop does.
- A receipt with no date but a code and a price asks for its date, where it was
  given one.

## Known gaps

### The parser

- **A tax under a total with a count in parentheses.** `Summe (2) 12,10 € /
  MwSt 1,93 €` reads 1.93 at 0.8 (C231): the smaller figure of money after the
  total keeps the run a date. Pin: *reads the tax, and a date out of the total,
  where a tax follows a total after a count in parentheses, the known gap*.
  414 of 3,000 of the class are still silent.
- **A price in a run with no parenthesis**, `Summe 2 12,10 €`. Pin: *reads a
  run that holds a whole price before its sign, and no parenthesis, as a date,
  and loses that price, the known gap*.
- **A bare whole-number total over its tax**, above.
- **A saving with no mark of its own, and a saving larger than any item.** The
  134 marked discounts and the 816 of the new class that still read silently
  are of the second kind.
- **A bare number after an aside whose tax rate and money read as a date.** The
  64 left of that class.
- **Cash where an item equals the change, and cash printed above its total**,
  as [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) left them. The 16 left of the unmarked class were not read
  one by one.
- **A bare total split from its line** (C228, split), as every bare total of
  0188 is.

### The measurement

- Generated receipts, and shares of classes that were built to print these
  shapes. The mixed sets draw from every class, so their counts cannot be set
  beside those of an earlier record.
- The bare-total flag was run once, and the broad form of the count rule left
  no output.
- **No device read any of these receipts**, and no browser run was made: the
  rules end in an amount, a date and a flag that the review card already draws.
