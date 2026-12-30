# 325. A discount under several items and cash between two unmarked figures leave the total, and a price beside a count or a code is no sure date

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #701

Reference documentation lives in [../receipt-import.md](../receipt-import.md),
[../dates.md](../dates.md) and [../testing.md](../testing.md).

#701 lists the purchase receipts the device's text parser still read wrong
with nothing flagged: an item for the total under a discount, the cash for the
total where neither the total nor the change prints a currency mark, a loyalty
number for the total beside a tax, and a price or a code read as part of a
date. Five rules take them up. Measured together against main, on the receipts
the harness prints, none makes a receipt that read right read wrong in
silence.

Three of the five were narrowed after they had first passed that measure. The
bare number after an aside, the four-digit code and the counted price each
read a print wrong that no class of the harness held. [0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md) tells how that was
found, twice, and what the classes must print for a count of zero to mean
something.

A sixth shape is measured and left. A total printed as a bare whole number
over its tax reads as the tax, with nothing flagged. The flag that would catch
it also flags the store number over a total that reads right. Whether that
trade is wanted is the owner's to decide, and stays open on #701.

Closes a gap of [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md): the bare figure on a line whose only money is a labelled
aside. Closes a gap of [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md): the costs around the colon that no case held are
pinned.

Narrows a gap of [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md), the four-digit code before a price, which is still read
as a date and is now a doubtful one; three gaps of [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md), the discount whose
larger item is not the first, the cash with both sides unmarked, and the
marked discounts the harness still reads silently; one of [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md), the run that
holds a whole price before its sign; and the same three shapes where [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)
restates them.

Amends [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) and [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md): the discount rule, the cash rule and the rule for a run
that holds a price each take in one more print. Applies [0008](0008-universal-receipt-language-support.md).

## Context

The parser reads no word. It takes the largest figure of the best-marked kind
and then asks whether the figures around it say that the largest is something
else: the cash, the price before a discount, a count ([0013](0013-the-printed-total-is-the-amount-not-the-item-sum.md), [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)). Each shape
of #701 is a receipt where that second question was not asked, because a
condition of the rule was narrower than the print.

- `Bread $1.10 / Milk $4.80 / Coupon -$1.50 / Total $4.40` read 4.80 at 0.8.
  The rule took the discount off the largest figure alone, and 4.80 less 1.50
  is not the total. It works where the first item is the largest, or a
  subtotal is printed.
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
as long as they print as the same kind of money. A subtotal needs no such sum,
and a receipt that prints one reads as before. The total is read at 0.6 with
the reason `discount`. An item in one of the doubtful prints of [0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md) is an
item here, and so is a total.

A saving that prints no mark of its own is still no discount, and a saving
larger than every item is still read as the total.

A gift card taken off after the total is printed as a discount is. `Total
$5.90 / Gift card -$1.50 / Card $4.40` reads 4.40, flagged, as it did before
(C224). One cost is new: a tax printed above the total is added as an item is,
so `Tax $1.00 / Total $21.00 / Points -$2.00 / Points left $20.00` reads
20.00, flagged, where it read 21.00.

Held by `receipt-text-parser.spec.ts`: *adds the items printed above the
larger one before the discount leaves the total, graded under the bar*, and
*reads the item where the saving prints no mark of its own, the known gap*.
The cost is held by *reads the points left under a taxed total that a
redemption and the tax come to, and a tip over a bare total whose items are
not printed, graded under the bar, the cost*. Battery rows C223 and C224.

### Two unmarked figures pair across the cash

Where no pair with a mark sums to the cash, two that print no mark may: one
printed before the cash and one after it. The cash must be printed once as
money. `Tea $20.00 / Total $20.00` is a price and its total, not cash,
whatever is numbered around it. The total is read at 0.6 with the reason
`tender`.

The cost is a receipt whose bare numbers happen to sum to its round total, one
on each side: `Table 12 / Total $20.00 / Guests 8` reads 12, flagged, where it
read 20. A refund pays it too. `Reg 4 / Total -$20.00 / Store 16` reads 4,
flagged, its type asked, where it read a credit of 20.

Held by `receipt-text-parser.spec.ts`: *pairs a total and a change that both
print no currency mark with the cash that stands between them*, *reads a bare
number above a round total as the total where another below completes the sum,
graded under the bar, the cost*, and *reads a register number over a round
total that it and the store number under it come to, a refund or a purchase,
graded under the bar, the cost*. Battery rows C225 to C227, and C249.

### A bare number after a labelled aside is a count

Where the only money on a line is a labelled aside, a bare whole number after
the aside is a count, if the receipt prints money elsewhere. It is flagged
with the reason `count`.

It stays money where the rest of the receipt says it is the total:

- where **any line prints that number as an amount**, outside a labelled
  aside: beside a sign or written like money, above or below, negative or not.
  `(内税 ¥14) 合計 275` over `カード -¥275` is the total and its card line;
- where **the figures above it come to it**, a discount among them taken off.

Either may be short of it by the aside's own money, as where a tax is added on
top. `Tea $23.00 / Bread $23.00 / Total (incl. tax $3.68) 46` reads 46 at 0.8.

The cost is a bare total whose items are not all printed: `Tip $4.00 / Total
(Tax $3.68) 46` reads 4, flagged.

Held by `receipt-text-parser.spec.ts`:

- *reads a bare number after a tax in labelled parentheses as no money where
  the receipt prints money elsewhere, flagged*;
- *keeps a bare total after its tax in labelled parentheses where the figures
  above come to it, or no other money is printed*;
- *keeps such a bare number the total where a line above or below prints it
  again as money, whatever its mark*;
- *takes a coupon off the figures above that such a bare number is held
  against*;
- *reads a bare total whose line prints no money but a labelled aside before
  it as what the cash was change for, or flags what is read past it*.

Battery rows C169, C228 and C250.

### A four-digit number beside what may be a price is a doubtful date

A four-digit number, a space and a figure with two decimals is graded 0.3 as a
date, under the bar, so the date is asked. It is `Ref 2025 1.10`, a code and
its price, or `2026 1.15`, a date that parts its year.

Where the receipt prints another date, what stands before the run on its line
tells the two apart:

- **after a word**, it gives way to any date printed whole, and to a
  year-first date with its marks;
- **at the start of its line**, it is the receipt's date as much as a
  year-first one with its marks is, and the first printed of those is read. It
  does not give way to a date printed after it, nor to one printed day or
  month first above it: `会員登録 13.04.2019`, a lot number and a *best before*
  are such dates, and none is the day of the purchase.

**It is not dropped.** All 3,000 receipts of the class that prints the date
that way read their date before the rule and after it. Graded, the date they
mean is offered and asked about. Dropped, it would be gone. The run also stays
out of the amount, as before: as money, the code would be the largest figure
on the receipt.

Held by `receipt-text-parser.spec.ts`:

- *grades a four-digit number a space parts from a figure with two decimals as
  a doubtful date: a code and its price, or a year apart from its month and
  day*;
- *reads the date printed whole elsewhere before a four-digit code and its
  price, and keeps both out of the amount hunt as before*;
- *keeps a date that opens its line with its year apart, graded as doubtful,
  where another date is printed after it or day first, and gives way to one
  printed year first above it*.

Battery rows C229, and C246, where a second date moves no amount.

### A price after a count in parentheses is money, where the rest leaves it the total

A run of numbers that holds a whole price before its sign **and a
parenthesis** may be a count and the total it stands for. `Summe (2) 12,10 €`
reads 12.10 at 0.8, and no date. It may as well be a count and something else,
`Saldo (3) 11,20 €`, or an item over the total. So the run is money only where
the rest of the receipt leaves that price the total:

- **all the money printed after it repeats it**, as a card line does. Any
  other figure there may be the total, and this one an item or half of the
  cash;
- **the money printed before it repeats it, or adds up to it**, as items do.
  Any other figure there may be the total, and this one a balance or a regular
  price under it;
- **where no money is printed before it, no plain whole number is printed
  anywhere**, the halves of a time aside, since a bare number may be the total
  too (`Total 5` over `Saldo (3) 11,20 €`).

Money here is a figure a sign or the code touches, or one written like money.
Where one of these fails, the run reads as it did: a date at 0.3, asked about,
with its price left out of the amount.

[0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md) turned down the broad form, barring every run that holds a price, since
52 receipts newly read silently. The parenthesis alone is not enough either,
nor is it with one look at what follows. That form read a counted price wrong
in silence in 126 of 3,000 receipts that print a counted balance, and in 689
that had read right of 3,000 whose total prints no sign.

Held by `receipt-text-parser.spec.ts`:

- *reads a price after a count in parentheses as money and no date where no
  smaller figure is printed as money after it*;
- *reads a price after a count in parentheses as money where the money before
  it repeats it or comes to it, and that after it repeats it*;
- *reads the total beside a price after a count in parentheses that is a
  balance, a regular price, an item over a total with no sign, or a total paid
  with cash of twice as much*;
- *leaves the price of an item after a count in parentheses to the date,
  flagged, where a saving with no mark and the total follow it*.

Battery rows C168, C230, C231 and C243 to C245.

### The two costs of the colon are pinned

[0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md) made a colon part no date, and named two times it splits on a refund's
total line with no case to hold them: `10: 15: 26`, with a space after each
colon, and the same time with fullwidth colons. The refund reads its amount at
0.6 and its type is asked. No rule changes. Held by
`receipt-text-parser.spec.ts`: *asks a refund as a purchase, its amount
flagged, where the time on its total's line is written with a space after each
colon or with fullwidth colons, the cost*.

## The score tables

Every count is from `scripts/measure-receipt-parser.mjs`, seed 20261114, 3,000
receipts a class, read joined and split. Each pair was run four times, in New
York and in Tokyo, month first and day first, and the class tables of the four
are the same, so each count is of one run. The commits a run prints are of the
branch the rules were written on.

165bc7d7, main, against 4a6af6d8b, the parser as it stands with the rules of
[0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md) and [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md) in it. Receipts read silently, joined and then split:

| Rule | Class | Before | After | Cost |
|---|---|---|---|---|
| discount | the larger item not first | 1,681 / 1,681 | 816 / 816 | 11 asked about their type |
| | marked discounts | 281 / 281 | 134 / 134 | |
| cash | both sides unmarked | 2,396 / 2,852 | 16 / 16 | |
| | a table and guests around a round total | 0 / 0 | 0 / 0 | 799 right turned wrong, flagged |
| | a refund's total between a register and a store | 0 / 0 | 0 / 0 | 1,483 right turned wrong, flagged |
| aside | a bare number after an aside | 2,016 / 0 | 64 / 0 | 10 asked about their type |
| | a bare total after an aside | 0 / 1,586 | 0 / 1,586 | |
| count | a count before the total | 1,249 / 1,249 | 414 / 414 | |
| | a count before each item | 687 / 687 | 687 / 687 | |
| | a counted balance or regular price after the total | 0 / 0 | 0 / 0 | |
| | a counted price over a total with no sign, or cash of twice the total | 1,029 / 1,029 | 1,029 / 1,029 | |

And the dates read right, of 3,000:

| Class | Before | After |
|---|---|---|
| a year-like code, and a date or none | 411 / 1,459 | 1,459 / 1,459 |
| a date with its year apart | 3,000 / 0 | 3,000 / 0 |
| the same, and another date elsewhere | 2,766 / 0 | 2,766 / 0 |

**The branch as a whole** makes one receipt newly silent, by 0324's grouping,
and none that had read right. The same count was 39,677, of which 39,060
right, with the rules in their second form and the classes of the third
([0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md)). Of these rules' share, the class of counted balances read 126 newly
silent and that of totals with no sign 815, joined; and the class with a
second date read none of its 3,000 dates right, 1,329 of them wrong at or over
the bar.

In a mixed set of 40,000, between 389 and 413 receipts read joined that had
read right read wrong, and 356 to 385 read split. Every one is flagged. Of a
set's receipts read joined, 9,050 to 9,297 were silent before and 3,962 to
4,075 are after. The fixed set, whose receipts are the ones 0286 counted,
reads 2,619 silently joined and 4,327 split, where main reads 2,695 and 4,403,
and one of its split receipts turns wrong under a flag.

Two things are not in these counts. The narrowing of the count rule gave back
gains: a count before each item had fallen to 526 of 3,000 silent, and is at
main's 687 again. Each receipt given back is one main misreads silently as
well. And the sweeps of [0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md), 1,300,000 receipts in all, none of them right on
main and silently wrong here, judge no date.

## Not taken: a total printed as a bare whole number

`合計 3点 980` over `内税 ¥72` reads 72 at 0.8 (C92). The parser sees one marked
figure and a bare number above it, which is what `Store 123 / Total $5.00`
prints too. All 3,000 receipts of the class that prints it read silently on
main and here, in each of the four runs.

A flag for it was written, measured and discarded: one marked figure on the
receipt, the bare number printed right before it, and a ratio between them
that a tax could have, 1 to 25 per cent. **It was measured in one run**, in
New York and month first, not in four, on the parser and the classes as they
were before the narrowing 0324 tells of, and has not been measured since. All
3,000 receipts of the class with a bare total over its tax stop reading
silently. Of 3,000 receipts with a store number over their total, 1,177 that
read right are flagged. So are 685 to 756 of each mixed set of 40,000 read
joined, and 299 of the fixed set read joined and 267 split. No receipt newly
reads silently.

Under the harness's rule the flag passes: it silences nothing. What it costs
is attention, on receipts that were read right, and #701 holds the counts and
the question. Pin: *reads a total printed as a bare whole number over its tax
as the tax, the known gap*.

## What was rejected

- **Dropping the four-digit code's date.** Above: it loses every date printed
  with its year apart.
- **Letting any other date win over it.** It was the rule at first. The day a
  member joined then dated the purchase, at 0.9, with nothing asked.
- **Barring every run that holds a price.** 0189's count stands, and `Summe 2
  12,10 €`, with no parenthesis, still reads as a date.
- **Holding the counted price against the smaller figures after it alone.**
  Above: a balance, a regular price and a total with no sign all pass it.
- **Adding the items to the discount's sum whatever the first try says.** The
  sum is tried only where the largest figure alone leaves no total, so a
  receipt that reads today reads the same way.
- **Pairing any two bare figures.** Two on one side of the cash are a table
  and its guests, or two counts. They are paired only across it.
- **Keeping the pairing off a refund's total.** The cost above would go. It
  was not measured, and the reading is flagged and asked about.
- **Calling every bare number after an aside a count.** `Total (incl. tax
  $3.68) 46` is a total. What the other lines print, and what those above come
  to, tells the two apart.

## Departures

- **Each rule was first measured alone, and that was not enough.** The tables
  of those runs are not repeated here: they were taken on classes that print
  each rule's receipt and few of its victims. The ones above hold both.

## Consequences

- A total read under a discount, past the cash or beside a count carries a
  flag that says so on the card, by the sentences of [0323](0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md).
- Some receipts that read right now carry a wrong amount under a flag. The
  classes print them on purpose, so their share there is no measure of how
  often a shop does.
- A receipt with no date but a code and a price asks for its date, where it
  was given one.

## Known gaps

### The parser

- **A tax under a total with a count in parentheses.** `Summe (2) 12,10 € /
  MwSt 1,93 €` reads 1.93 at 0.8 (C231): other money after the total keeps the
  run a date. Pin: *reads the tax, and a date out of the total, where a tax
  follows a total after a count in parentheses, the known gap*. 414 of 3,000
  of the class are still silent.
- **A count before each item, and a counted item over a total with no sign.**
  The 687 and the 1,029 above are silent as they were on main. They were not
  read one by one.
- **A price in a run with no parenthesis**, `Summe 2 12,10 €`. Pin: *reads a
  run that holds a whole price before its sign, and no parenthesis, as a date,
  and loses that price, the known gap*.
- **A code and its price that open their line** over a day-first date:
  `13.01.2026 / 2025 1.10` is dated 10 January 2025, at 0.3 and so asked
  about, where main read the same day at 0.9. It has no pin.
- **A bare whole-number total over its tax**, above.
- **A saving with no mark of its own, and a saving larger than any item.** The
  134 marked discounts and the 816 of the new class that still read silently
  are of the second kind.
- **A bare number after an aside whose tax rate and money read as a date.**
  The 64 left of that class.
- **Cash where an item equals the change, and cash printed above its total**,
  as [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) left them. The 16 left of the unmarked class were not read one by
  one.
- **A bare total split from its line** (C228 and C250, split), as every bare
  total of 0188 is.

### The measurement

- Generated receipts, and shares of classes that were built to print these
  shapes. The mixed sets draw from every class, so their counts cannot be set
  beside those of an earlier record.
- The bare-total flag was run once.
- **No device read any of these receipts**, and no browser run was made: the
  rules end in an amount, a date and a flag that the review card already
  draws.
