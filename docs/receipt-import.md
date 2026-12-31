# Receipt import

Photograph a receipt, get a transaction. This document covers what the feature
does and what actually bounds it. The decision behind it — and the alternatives
that were rejected — is [ADR 0008](ADR/0008-universal-receipt-language-support.md);
where the resulting transaction's amount comes from is
[ADR 0013](ADR/0013-the-printed-total-is-the-amount-not-the-item-sum.md).

The short version: **the app does not decide what language or currency a receipt
may be in.** The engine does. Nothing in `src/` lists the scripts you may
photograph or the currencies you may be charged in, and `npm run prompts:check`
fails if someone adds one back.

## Two ways in, one routing layer

| Entry point | Where | What you get |
|---|---|---|
| **Scan Receipt** | inside the add/edit transaction dialog | the form filled in from one photo, no separate review step |
| **Camera capture** | the bottom-nav `+`, the transactions FAB, or "Long receipt" in the form | several photos at once, then the import wizard's review and confirm |

Both go through `AIStrategyService`. That is worth stating because it was not
always true: the in-form button used to call `GeminiService` directly, so the
provider you had configured was not necessarily the one that ran, and with no
Gemini key the receipt UI did not appear at all — even on iOS, where the
on-device pipeline needs no key.

The in-form path has no review step, so a value the reader was unsure of goes
straight into a field you are about to submit. Where the total or the date is
graded low — by a cloud model's own confidence, or by the device's policy
(see *Where the amount comes from*) — that field is flagged in place, on the
same 0.7 bar the import wizard's preview table uses. The flag quotes a
percentage only where a cloud model reported one. A grade the app stamped
itself says why instead (an amount added up from the lines read, a printed
total far from that sum, a date nothing could read, so today's is filled in),
and a device reading's flag says the scan could not read the figure for
certain ([ADR 0190](ADR/0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md)). The form
also flags a scanned date that reads as **any day but today**, however sure
the reader was of it — the flag clears once you move the date to a different
**day**, since re-entering the day that was scanned is not an answer to it.
Where the reader was also unsure, its doubt is the first sentence of the
tooltip and the not-today note follows. A scan read as a refund — on the
device or by the cloud — switches the form to Income and flags the type in
the checked segment, where the flag takes the trend icon's place, until you
change the type or discard the photo; an expense reading never moves a type
you picked (see *Where the amount comes from*). A category the new type
cannot hold is cleared, and the form says which; turning the type back gives
it back, and says that too (see *Categories*).

The form's date is only ever flagged, never replaced or blocked: the wizard's
review step re-dates a date it cannot vouch for and **lets you change it
there** (see *Failure surfacing*), and a field you are looking at and about to
submit is the one place either of those would be the wrong thing to do.

## Where the amount comes from

Whichever way in you took, one number lands on the transaction, and the rule
behind it is the same on every path: **the amount is the total the receipt
printed.** What differs is how much work a path has to do to get there, because
each of them is handed something different.

**The in-form scan** asks for it outright. `receiptParse` returns `amount` as
the total paid at the bottom of the receipt — on a refund, the total given
back, always as a positive figure — along with `type`, `amountConfidence` and
`dateConfidence`. One photo, one figure, nothing to reconcile.

**The item pipeline** — `multiImageReceipts` and `receiptItems`, behind Camera
capture — is the awkward one. Its rows are the purchased items and deliberately
nothing else: no tax line, no service charge, no receipt-level discount, because
a row that is not an item breaks the deduplication that grouping several photos
of one long receipt depends on. Adding those rows up therefore misses everything
the receipt charges below the item list. So the prompts ask for `receiptTotal`
as its own field, once per `receiptId` group on the group's last item — the
convention `receiptDetails` already uses — and `consolidateReceiptItems` prefers
it:

| What the model reported | Amount on the row | Flagged |
|---|---|---|
| A total | the total | no |
| A total more than 50% of the larger figure away from the item sum | the total | yes |
| No total | the item sum | yes |

*Flagged* means `fieldConfidence.amount` is set to 0.5, under the 0.7 threshold,
so the review table marks the amount for a second look before the row is
imported. A wildly deviating total is kept rather than replaced: one of the two
figures was misread and the printed one is the likelier to be right, but the
reviewer should see the disagreement either way. And what consolidation
decided about *how many* purchases the photos hold is not final either: a
receipt read as two rows, or two receipts folded into one, is put right on the
review card before anything is written — see *Splitting and merging on the
card*.

The row's own `confidence` is untouched on purpose. That number averages into
the score the strategy layer compares against 0.4 when deciding whether the
other engine should be tried, and the duplicate detector compares it to decide
which of two overlapping rows survives. It is also what colours the wizard's
category chip — but only where the row resolved a category at all; where
nothing resolved one, the chip is graded on what was actually attempted
instead ([ADR 0051](ADR/0051-an-uncategorized-row-is-graded-where-it-is-coerced.md)).
None of those questions is "was the amount read correctly".

**The regex parser** — the last resort when no model can read the receipt, and
the second witness to the total the on-device model reads — has no field to ask
for. It takes the largest figure in the strongest evidence tier it found, which
is the total on all but the odd receipt, with six corrections. Five of them
move or keep the reading on something other than its own print — the
cash-tendered sum's arithmetic, the total a discount leaves, a labelled aside, a
larger count that might have been the total, a larger figure printed with no
currency mark — and each lands it at 0.75× the
tier's confidence, under the threshold in every tier, so it is flagged. The
sixth, which figures on a line are money, moves it at the tier's own grade,
because the figure it then reads is printed as money, unless a larger count
stands beside it. Two of them read where a figure is printed as well as what it
adds up to: every figure keeps its place in reading order, and a rule that reads
a figure for its place moves the reading only on a receipt that prints the
largest figure unmarked every time, so a refund's figures are never read apart
on their order
([ADR 0188](ADR/0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)).

Where the receipt was paid in cash, the largest figure is the note handed over
rather than the bill, so a winning figure that is a whole number divisible by
five, with two other figures that add up to it, is read as cash tendered and one
of that pair becomes the amount, flagged. A whole number printed bare can
stand in that pair, as the total or as the change, where it is printed on the
cash's own line (`合計 538 ¥1,000 ¥462`) or where a total stands
(`Total 12 Tax $0.96`, or `Tax $0.96 Total 12`, over `Cash $20.00` and
`Change $8.00`; `Cash $20.00 Change 8`); a count of what a price buys, on another
line, does not (`Item 3 $2.00` over `Total $5.00` reads 5.00).

The arithmetic does not say which of the pair is the total, nor whether a round
pair is a total with its change or a subtotal with its tax: 450 + 50 = 500 is
both. Where the pair is printed says it. Change is printed after the cash it
was given for and the total before it, so where the cash stands between the
two, the one printed before it is the total, whichever is larger
(`Total $4.00` over `Cash $20.00` and `Change $16.00` reads 4.00). A subtotal
and its tax are printed together, so where the larger of the pair is itself
round and the pair sits wholly on one side of the largest figure — before it
(`Subtotal $15.00`, `Tax $5.00`, `Total $20.00`) or after it
(`合計 ¥500`, `小計 ¥450`, `消費税 ¥50`) — the rule stands down and the largest
figure holds; only a round pair the largest figure stands between reads as
cash (`Total $15.00`, `Cash $20.00`, `Change $5.00` reads 15.00).

Where no pair beside a currency mark adds up at all, the total or the change may
be printed with no mark (`Total 9` over `Cash $10` and `Change $1`;
`CASH $20.00` over `CHANGE DUE 0.82`). Then a figure the receipt does not mark
as money, a count on another line included, pairs with one it does, where they
add up to the cash and the cash stands between them, and the one printed before
the cash is read, flagged as cash tendered. A count and the price it counts
stand on one side, so they never pair. Where that finds no pair either, two
figures that both print no mark pair the same way, across the cash
(`Total 12 $0.96` over `Cash $20.00` and `Change 8` reads 12, flagged), unless
the cash is printed twice as money, which makes it a price and its total. A bare
total after a labelled aside, the only money of its line, pairs all the same
(`Total (Tax $3.68) 46` over `Paid $50.00`, `Cash $50.00` and `Change 4` reads
46, flagged).
Reading arithmetic and position rather than words is what keeps this workable
on a receipt in any language
([ADR 0325](ADR/0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)).

One print puts the total after the change with no mark at all: a price column
that text recognition returns after every label, with a middle dot where each
currency sign was printed (`·538` under `現金 ¥1,000` and `お釣り ¥462`). A dot is a
bullet or a leader as often as it is a sign, so it makes no figure money. The
largest figure that exactly one dot touches is read as the total only where it
and a marked change printed after the cash come to the cash, flagged as cash
tendered
([ADR 0326](ADR/0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md)).

Cash printed negative gives way to the total as any cash does, the total round
or not (`Total $43.10`, `Cash -$50.00`, `Change $6.90` reads 43.10, flagged).
Where the rule for cash reads past a figure printed negative, that figure may
as well have been a refund's round total, so the type is asked about too
([ADR 0324](ADR/0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md)).

Where no cash was tendered, the largest figure may be what a discount was taken
from: an item or a subtotal printed above a coupon, a gift card, a deposit or
points. A discount is a figure printed negative — a minus, a triangle or
accounting parentheses, a doubtful mark (below) among them — after the largest
figure, and what it leaves is printed after it: the largest figure less the
discount is another figure printed unmarked below (`Item $3.00`,
`Coupon -$1.00`, `Total $2.00`;
`小計 ¥749`, `値引 -¥100`, `合計 ¥649`), or is that figure once one more is added
back, a tax under the discount or a second item (`Subtotal $5.30`,
`Coupon -$1.00`, `Tax $0.34`, `Total $4.64`). Where the largest figure less the
discount leaves nothing the receipt prints, the items printed above it are
added to it first, so the dearest need not stand first (`Bread $1.10`,
`Milk $4.80`, `Coupon -$1.50`, `Total $4.40` reads 4.40). What is left may be a
bare total after a labelled aside as well (`Subtotal $53.00`, `Coupon -$7.00`,
`Total (Tax $3.68) 46` reads 46;
[ADR 0325](ADR/0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)).
The figure left is the amount,
flagged. No label is read, so a saving printed with no mark of its own
(`You saved $1.00`) is one more priced line, and the limits below list it.

Where neither cash nor a discount moved the reading, the figures the receipt
marks as money may not include its total at all: a total line that prints no
currency mark, beside lines that do (`Eggs $10.86`, `Tax $0.87`,
`Total 11.73`). The marked figures outrank it by their tier, so the largest of
them would be read, an item, the subtotal or the tax. A figure written like
money on a line with no mark, larger than every marked figure, puts the reading
under the bar instead. Where one of the marked figures and one more figure of
money add up to it, as a subtotal and its tax or two items do, it is the
amount; where nothing does (`Bagel $4.50 x2` over `Total 45.00`), the marked
figure is kept. Either way it is flagged, because nothing in the print tells a
total printed bare from a points balance (`Total $12.50` over
`Points balance 1,847` keeps 12.50, flagged). Three such figures are no total:
one that carries another mark than the figure read (a balance in accounting
parentheses), one with a short group in its middle (`Lot 13.01.31`, a date or a
code), and a round figure standing between a marked total and its change, which
is the cash (`Total $49.03`, `Cash 50.00`, `Change $0.97`). A whole number
printed bare is not seen, and the limits below list it
([ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)).

Which figures on a line are money is read figure by figure. A figure is money
where a currency sign or the receipt's code touches it, or where it is written
with cents or grouping. Digits grouped with a plain space are two figures,
since a space also parts a count from its price, except inside accounting
parentheses (below). A sign printed between two figures belongs to the one it
is printed against, else to the one written like money; where nothing on the
line tells the two apart, the one the receipt prints again as money on another
line owns it (`Item 24 $ 5` over `Total $ 5` reads 5), and where neither is
printed again, or both are (`Summe 12 € 3 Artikel`, `Total 2 $ 8`), both are
money. A whole
number printed bare beside such a figure is a count, a size or a code
(`Pack of 24 $5.00`, `SKU 1234 $1.45`, `緑茶 500ml ¥151`), not the line's money,
even where it repeats that money's value (`TOTAL 14 Card -$14`), and it falls to
the plain numbers. So is one printed after a labelled aside that holds the only
money on its line (`(IVA 5% €9,24) Points 1847`), where the receipt prints money
elsewhere, unless the rest of the receipt says it is the total: another figure
of money on any line, whatever its mark, equals it, or those above it, less a
discount among them, add up to it, with the aside's money added or not
(`Tea $23.00` and `Bread $23.00` over `Total (incl. tax $3.68) 46` reads 46;
[ADR 0325](ADR/0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)). The parts of a time printed with plain colons (`14:32`,
`10:15:26`) are neither money nor a count, though on a receipt with no
currency mark they stand among the plain numbers, and the limits below say
what that costs.

A count larger than the figure read might have been the total where the figure
is printed nowhere else in its tier, or where the count stands where a total
does: followed by a word of its own, past a space, a run of marks, a percent
figure or the letters of its currency (`Total 1280 Tax ¥116`,
`Total 9, Tax $1.00`, `Total 120 8% Tax $9.60`, `合計 980円 内税 ¥72`), or printed
after its line's money (`内税 ¥72 合計 980`), or where the figure read and
another figure of its tier, of another value, add up to the count, as a
subtotal and its tax make a total (`Item $11.04` and `Subtotal $11.04` over
`Total 12 $0.96`). Then the reading is flagged, and the
receipt's marks are not read as a refund's where that count shares a line with a
copy of the total or stands where a total does (`Total 12 Tax -$0.96`;
`Coupon -$3.00` over `Tax $1.00 Total 12`). A total printed bare before a
smaller figure with nothing, or only marks or a percent figure, between them
(`Total 12 $0.96`, `Total 12 = $0.96`) looks exactly like a count before a
price; over its tax alone, where the smaller figure is printed again, it is read
with no flag, and the limits below list it. With the cash and the change under
it, it pairs with the change and is read as the total, flagged.

A figure inside parentheses that hold a word as well — `(Reg $15.00)`,
`($15.00 reg)`, `（定価 ¥1,580）` — is a labelled aside: a regular price, a balance
or a saving printed beside the total. It is never the total while its tier holds
a figure printed on its own, so `Total $12.50 / (Reg $15.00)` reads 12.50,
flagged; only the cash-tendered sum, which still counts asides, may pick one
(`Cash $50.00 / (Total $43.10) / Change $6.90` reads 43.10, flagged). Any
letter makes a word, and no word is read for what it says; the capitals of a
sign (`US$`) and the code the receipt's currency was read from (`USD`) are the
figure's money, and a figure printed negative with a sure mark is never an aside
(`(Refund -$64.79)`). The capitals of a sign are the ones a currency is written
with — those the platform prints in a sign (`NT$`, `HK$`), a currency code, or
the letters one begins with (`US$`, `S$`) — so a label glued to its sign is a
label, and `(REG$15.00)` is an aside. A parenthesis OCR never closed ends with
its line, so `(Reg $15.00` is one too, and so is the second half of
`(Reg` over `$15.00`. An aside kept only because its tier holds nothing else,
while a weaker tier holds a figure printed on its own, is flagged as well:
`Total 12.50 / (Reg $15.00)` reads 15.00. The cost is a total printed inside
labelled parentheses beside smaller figures (`合計 ¥1,180 / (税込¥1,298)`), which
reads the largest other figure, flagged, and a total printed after a
parenthesis that never closes (`Total (incl. tax $12.50`), which reads past it
the same way. Labelled parentheses around a refund's total and around a regular
price are the same print, so where the figure read is an aside, or the reading
passed one, a purchase with no mark on it is graded 0.3 and the review asks
which way the money moved: a refund slip that prints `(Total $64.79)` is still
read as a purchase, and asked about
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md),
[ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)).

Two limits are worth knowing about the parser. Anything it read outside the
strongest tier is flagged whatever it picked, because a figure not printed
beside a currency mark is a guess. And it grades the date as well as the amount:
0.9 for an unambiguous match, scaled down for an ambiguous day/month order or a
two-digit year, 0 when nothing matched at all. That puts every ambiguous reading
and every two-digit year under the 0.7 bar — `03/04` is genuinely two dates and
the receipt does not say which — so such a row is re-dated and marked rather
than filed on a guess, and only an unambiguous four-digit-year reading is kept.
A date is read only from figures printed together on one line, never through a
currency sign or a colon, and, with its year last, it never starts inside a
figure, nor at a figure its sign is glued to: a priced line whose sign stands
before its price (`Item 1 $10.00`) is money rather than a date in 2000, the
cents of `$145.01` are not the day of `Total $145.01 01 01 24` (145.01 on 1
January 2024), and a total's cents are never read together with the date printed
under it (`Total $5.15` over `01/15/2026` is 5.15 on 15 January 2026) or with
one printed beside it (`Total $5.15 01/15/26`, `Total $ 5.15 01/15/26`). A price
is no part of a date at all: the date reader is told which figures a sign or the
receipt's code touches, glued or one space away, and turns down a run that would
cut one or hold one whole behind its sign (`2 x 5,10 10,20 €` is no date in
2010). A run that holds a whole price before its sign is no date either where it
also holds a parenthesis, which marks a count, and nothing else on the receipt
may be the total: `Summe (2) 12,10 €` is 12.10. Every other figure must be money
printed after it that repeats it, the halves of a time left out. Otherwise the
price may be a balance, an item or a regular price (`Total 5,00 €` over
`Saldo (3) 11,20 €` reads 5.00), and the run stays a date, asked about
([ADR 0325](ADR/0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)). Where a run is turned down, or makes a date without being written whole,
the search starts again just after its first number, so the date printed after a
price is the one read (`Milch 2 € 13 24.07.24` is 26.00 on 24 July 2024), and a
date written whole, two short numbers and a year on one mark printed twice, is
preferred to a run of spaced numbers that starts before it. Four more shapes are
read
([ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)):

- a date written whole whose year OCR wrapped onto the next line, where the
  second mark stands beside the break (`13.01.` over `24`, `15/01` over
  `/2026`); a number on the next line that runs on as a figure (`24.50`) is no
  year;
- a date written whole that a number is glued to by another mark
  (`Bon 4711.13/01/25`), and the number leaves the amount hunt with it;
- a two-digit-year date printed year first (`23.01.27`, `26.10.30`), where
  read day first it would lie ahead: nothing is dated ahead, so it is read
  year first, at 0.3;
- a date both of whose numbers could be a month, which lies ahead in this
  device's order: it is read in the other order.

Every other date the receipt writes whole comes out of the amount hunt as well
as the one read, so the day a card was charged or a return-by date leaves no
count beside the money and no year among the plain numbers. A date glued after
a currency sign (`€15.01.26`) is still not read, and the limits below list it.

A colon, plain or fullwidth, parts no date: it joins the parts of a time. So
the date printed after a time with seconds is the one read
(`10:15:26 01/15/2026`), and a date printed before a time takes no hour or
minute for its own (`01/15/2026 10:15`): both are 15 January 2026, at 0.9. A
time printed alone is no date, and the row's date is asked about as on any
receipt that prints none. The rule has two costs. A date whose own marks are
colons (`2026:01:15`) is not read, and a time with seconds stays in the amount
hunt, since only what reads as a date leaves it
([ADR 0286](ADR/0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)).

Any other mark or space may still part a date's numbers, so a count and a price
with no sign between them (`Milk 1 3.25`, `Brot 1 2,10 €`) still read as a date,
graded 0.3 or 0.5, and drop out of the amount hunt: under a total line the
amount is right, and alone the receipt reads no amount, flagged. So does a
four-digit number before a figure with two decimals (`Ref 2025 1.10`). It may be
a code and its price or a year apart from its month and day, as `2026 1.15` is,
so it is graded 0.3 and asked about. After a word on its line it gives way to a
date the receipt prints whole, and that date is graded 0.3 too, since the one
that gave way may be the receipt's own (`Datum 2026 1.15` over
`EC-Karte (1234) 11,24 €`, whose digits and amount read as a date). At the
start of its line it is the receipt's date, and keeps its place before a later
one (`2026 1.15` over `会員登録 13.04.2019`): only a year-first date printed above
it is read instead
([ADR 0325](ADR/0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)).

The parser also says **which way the money moved**, and reads that from
typography as well. A minus, an East Asian accounting triangle (`▲`, `△`) or
accounting parentheses printed on the winning total's own figure —
`TOTAL -$14.03`, `合計▲1,280`, `($12.50)` — make it a credit. The parentheses
count around the figure and its currency sign alone, the sign on either side of
the figure, glued to it or one white-space character from it (`(16,04 €)`,
`(€ 16,04)`, `(US$ 16.04)`); with no sign inside, only around a figure written
like money. The one character may be a plain, no-break, thin or ideographic
space, or any other but a line feed. It is how a euro slip can print a refund,
and Vision, read on the simulator over a picture of one, kept that one space
([ADR 0286](ADR/0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)).
Inside them digits grouped with a plain space can be one figure, where it carries
a sign, the receipt's code or cents: `(1 234,56 €)` is a credit of 1,234.56. They
may as well be a count and a price (`Tea (2 150,00 €)` over `Total 300,00 €`
reads 300), or a balance or a regular price larger than the total, so they are
one figure only where the receipt prints no other money, or prints that figure
again and nothing else (`VISA -1.234,56 €` under it), and where no plain number is
their last group or the count times it (`Latte (1 118 KRW) 118` over `Total 118`
reads 118). Under its items, over its tax or beside a balance a refund's total
grouped this way is read by its last groups, or loses to another figure
([ADR 0324](ADR/0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md)).
Two spaces between the sign and the figure make no mark.

**Some marks are doubtful**: a refund and a purchase print them alike, so they
file nothing and ask. The row stays a purchase and its type is graded 0.3. There
are three:

- a minus glued to a Thai, Devanagari, Hebrew or Arabic label (`รวม-฿500.00`),
  which is also a dash between an item and its price (`กาแฟ-฿45.00`). It counts
  where a sign touches the figure or the figure has two decimals, and in Hebrew
  only after two letters or a quotation mark, since a prefix of one letter is
  joined to a figure by a hyphen (`ב-₪45.00`). Inside parentheses that hold the
  word as well (`(ปกติ-฿150.00)`) it is no mark, and the figure is an aside;
- the receipt's own currency code inside the parentheses (`(16.04 EUR)`,
  `($16.04 USD)`), which a purchase prints as well (`Total (USD 64.79)`). Another
  currency's code marks nothing;
- one space against either parenthesis where a sign or that code stands inside
  (`( 16,04 € )`, `( 16.04 EUR )`). With neither inside there is no mark.

Where the receipt prints the same figure again with a sure mark, the type is
still asked: a purchase's card line prints its total negative
(`Total (USD 64.79)` over `VISA -64.79 USD`). The figure can be the total, an
item or a discount all the same, so `Coupon -2.00 EUR` under `Tea 18.00 EUR`
leaves `Total (16.00 EUR)`, flagged. A larger total with such a dash and no
currency sign, passed over for a signed figure (`ภาษี ฿5.67` over `รวม-56.72`),
has the type asked too. The cost is that a shopper whose receipts print this way
is asked about the type of a plain purchase; read as credits, the same marks
filed those purchases as income
([ADR 0324](ADR/0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md)).
A minus counts after the start of a line, a space, a colon or an equals sign, an
opening parenthesis, or a Han or Hangul label printed in one run with its figure
(`=-12.50`, `(-12.50)`, `合計-1,280`, `합계-5,900`); not glued to kana, whose
long-vowel mark OCR hands back as a hyphen (`コーヒ-480`), nor, but as a doubtful
mark, to one of the four scripts above, nor to a Latin letter or
a digit (`SKU-1234`), nor after a closing parenthesis (`TEL (03)-3461`)
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).
The invisible characters that set the direction of a right-to-left text are read
as printed, so one between a label, its minus and its sign hides the mark.
A word such as *REFUND* is never read, in any language; nor is a mark on any
other figure, a coupon or the change; nor a dash that is not a minus — the
closing dash of `¥10,000-`, the gap in `Latte - $4.50`, the hyphens of a phone
number. The amount stays a positive figure either way. A refund slip can print
its total again, unmarked, on the card line, so every copy of the total printed
as money is read (every figure of its value, for a total read from the plain
numbers): a size or a count on a priced line counts among them (`10m -$10.00`),
and so does one part of a time, with seconds or without, on the total's own
line, or on another line that prints money (the 14 of `14:32 TOTAL -$14.00` and
of `10:14:26 TOTAL -$14.00`), though not a time on a line of its own. All of
them marked is a credit, graded 0.5; marked and unmarked both is still a
purchase, graded 0.3, and so is a marked total where a larger bare figure might
have been the total (`Total 12 Tax -$0.96`; `Coupon -$3.00` over
`Tax $1.00 Total 12`), and an unmarked one that is a labelled aside or was read
past one; nothing marked is a purchase graded 0, which the row carries as no
grade at all. Neither grade reaches the 0.7 bar, and neither moves the parser's
combined confidence, so routing is untouched
([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)).

**Apple's foundation model**, where it is available, structures the OCR text
instead of the parser and reports no grade of any kind. So the on-device path
grades it against the parser: the same OCR text goes through the regex reader
as well, and the two totals are compared at the minor unit of whichever
currency was read — the model's first, then the parser's.

| What the two readers say | Amount grade |
|---|---|
| The model read nothing, or nothing above zero | 0 |
| Both read the same total | the parser's grade or 0.8, whichever is higher — the parser's own 0.6 where a rule (an aside, a count or a discount), not the cash-tendered sum, picked that total from the figures it read beside a currency mark, or holds of the cash-tendered sum's pick as well |
| They differ, and the parser read its figure beside a currency mark, graded 0.7 or more, or moved there by a rule or by the cash-tendered sum | 0.5 — flagged |
| They differ, on a receipt that prints a currency code and no currency sign, and the parser read any total | 0.5 |
| They differ, and the parser's own reading is weaker than that | 0.8 |

A total the parser picked by a rule rather than off the print — past a labelled
aside, under a count that might have been the total, or as what a discount
leaves — is a guess a model
reading the same text can share, so agreeing with it backs nothing, and
disagreeing with it is a disagreement with a figure the receipt printed as
money. Agreeing with a cash-tendered pick still lifts it to 0.8, because the
tendered sum is arithmetic on the print, unless a rule holds of the pick too:
one that is an aside while a weaker tier holds a figure printed on its own
(`Cash $50.00 / (Total $43.10) / Change $6.90 / Store 72`), or that stands
under a larger count, is labelled by that rule and keeps 0.6. Disagreeing with
a cash-tendered pick is flagged, because a model that reads the cash handed over
or the change is as wrong as one that reads a count. The costs fall on right
answers: a receipt whose one priced line holds a count larger than its price
(`Item 12 $4.99`), where a model that reads the price is flagged at 0.6, and a
cash receipt whose change is larger than its total, where the parser reads the
change and a model that reads the total is flagged at 0.5. Two agreements are
lifted although both readers are wrong: with any figure the parser reads wrongly
at 0.8 — a subtotal over a total that prints no currency mark, the cash over a
change that prints none, an item a discount took the total under — and with the
wrong member of a cash-tendered pair. And a disagreement is lifted, right or
wrong, where the parser reads the receipt under the bar: on a receipt that
prints no currency sign, only a code beside its date or time, the parser now
reads the receipt's own figures there, where it used to read a figure of the
date or the time at 0.8 and dispute every model total
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).

Those grades live in a module of their own,
`src/app/core/utils/receipt-amount-grade.utils.ts`. It exports
`readTheSameTotal`, the comparison at the minor unit; `agreedAmountGrade` and
`disputedAmountGrade`, the two grades that follow from it; `modelAmountGrade`,
which chooses between nothing read, an agreement and a dispute; and
`MODEL_READ_GRADE`, the 0.8. `NativeReceiptService` imports what it grades with
from there, and the parser's harness, `scripts/measure-receipt-parser.mjs`,
reads the same file from source and grades with the lane's own function
([testing.md](testing.md)). For that the module imports three files and no
other: the parser, and two model files that take nothing but types from what
they import. The 0.5 of a dispute is `REVIEW_AMOUNT_CONFIDENCE`, which stands
beside the review bar in `src/app/models/import-history.model.ts`, the one
file that exports it; `receipt-consolidation.ts`, which stamps the same 0.5 on
a guessed amount, reads it from there. The type's verdict, below, stays in the
service
([ADR 0285](ADR/0285-the-parsers-harness-grades-with-the-device-lanes-own-module-and-one-mixed-set-is-pinned.md),
[ADR 0327](ADR/0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md)).

A date the model could not read is graded 0; one it read is graded 0.8 and
never lower, because anything under the 0.7 bar would have the read date
replaced with today
([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)).

None of these grades, nor the parser's own on the regex lane, is a confidence
any model reported: they are the device's policy, set by the evidence tier, a
demotion and whether the two readers agree. So a device row's doubted amount
quotes no percentage, on the review card or in the form, as the type's flag
does not. Where the text parser's own reading is the one shown, the regex lane,
the flag says what made the parser demote it. The reason is `amountDemotion`,
carried on the row as `fieldDoubt.amount`, and each sentence follows
*Double-check this amount —*:

| Reason | What the parser met | The flag says |
|---|---|---|
| `tender` | a larger figure set aside as the cash handed over | *a larger figure was read as the cash handed over, not the total* |
| `aside` | a figure in parentheses, passed over or read | *the scan could not tell whether a figure printed in parentheses is the total* |
| `count` | a larger whole number taken for a count or a code | *a larger whole number was read as a count or a code, not the total* |
| `discount` | a discount beside two figures, of which either may be read | *the scan could not tell whether the figure before a discount or the one after it is the total* |
| `unmarked` | a figure with no currency mark, passed over or read | *the scan could not tell whether a figure printed with no currency mark is the total* |

A demotion has one reason, the first that applies. A device amount with none
says *Double-check this amount — the scan could not read it for certain*. So
does every total the model lane doubts, whether the two readers disagree or
share a total the parser demoted
([ADR 0323](ADR/0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md)). The
form says the same of a doubted date. On the card a doubted device date keeps
the assumed-date wording instead, because the import dates every grade under
the bar today (see *Failure surfacing*). A cloud reader's flag quotes a
percentage only where its model reported one. Two grades on a cloud row are
the app's own, and each travels with its reason in `fieldDoubt`: consolidation
grades an amount 0.5 where it is the sum of the lines read, no printed total
having been reported (`amount: 'itemSum'`), or where the printed total is more
than half the larger figure away from that sum (`'totalDisagrees'`); and every
reader grades 0 a date the answer did not give or gave in a form nothing
parses (`date: 'unread'`). Their flags say *no printed total was read, so it
is added up from the lines that were*, *the printed total is far from the sum
of the lines read* and *no date could be read, so today's is filled in*, where
they read *only 50% sure* and *only 0% sure*. A cloud grade nobody reported
and nothing explains reads the scan's sentence, with no figure
([ADR 0190](ADR/0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md)).
A reason leaves with its grade: when the amount or the date is answered on
the card, or a split or a merge drops the amount's grade, that field's
`fieldDoubt` reason goes too (`withoutFieldDoubt`), and the other field's
stays
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).
In the form, an amount other than the scan's drops the amount's grade and
reason, whichever reader scanned it, and the date keeps its own; the same
figure written another way, `12.00` over 12, keeps them
([ADR 0323](ADR/0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md)). The converter marks a row the device read, `readOnDevice`, from its
`source`, and the form reads the scan's own `source`
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).

**Whether it was a purchase or a refund** is one verdict for both device
lanes. The model's schema has a `kind`, *purchase* or *refund*, read from the
receipt's words; the verdict weighs it against the parser's marks on the same
total. The marks count as the row's own only when the two readers agree on
the total — when they differ, the marks belong to some other figure — and the
regex lane, having no model, goes on the marks alone. A negative the parser
read on a total the model did not read still argues with a purchase, though
it backs no refund: where the model read a total at all, the row is an
expense, flagged.

| The model says | The total prints | Type | Type grade |
|---|---|---|---|
| refund | marked | income | 0.6 |
| refund | both ways, or unmarked, or marked where a larger bare figure might have been the total | income | 0.5 |
| purchase | marked, or both ways | expense | 0.3 |
| nothing (always, on the regex lane) | marked, and no larger bare figure might have been the total | income | 0.5 |
| nothing (always, on the regex lane) | both ways, or marked where a larger bare figure might have been the total (`Total 12 Tax -$0.96`) | expense | 0.3 |
| purchase, or nothing | a negative on another total than the model's | expense | 0.3 |
| purchase, or nothing | unmarked | expense | — |

Every grade there is under the 0.7 bar on purpose. No reader measures a
direction, so the grade is policy: a device reading of income is always asked
about — the review card flags the type toggle, the form flags its checked type
segment — and so is a purchase the paper argued with, while a plain purchase
carries no type grade and asks nothing. The flag's sentence names no
percentage, because there is no reading for one to report, and neither do the
amount's and the date's on a device row (above)
([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md),
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

**The cloud readers say it too.** Every receipt prompt asks for `type` in the
same words — *"income" for credits/refunds — money given back to the
customer — "expense" for purchases/debits, whatever the payment method is
called* — because a receipt prints its payment method as *CREDIT* or
*クレジット*, and the bare word would file a card purchase as income. The
answer is read strictly by `readTransactionType`: exactly `income` is a
refund, and anything else, another casing, a synonym or no answer, a
purchase. A model's income reading carries the same 0.5 the device gives
one (`MODEL_INCOME_GRADE`), decided where each lane already decides its
type: the single-photo read for `receiptParse`, consolidation for the item
prompts, whose verdict is the receipt's net rather than any one line's, and
Gemini's summary reader for `receiptSummary`. A purchase carries no type
grade on the cloud either, and a statement's lines are typed the same strict
way and never graded, since a flag on every deposit would be noise. The
cloud has no second witness: no parser reads the paper behind a cloud answer,
so a refund the model calls a purchase is an unflagged expense. The amount
stays a positive figure, and its sign is never read for the direction
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

Whichever of those produced it, the figure is **rounded to the currency's
minor unit twice**: once where the review row is built, so the card, the
duplicate check, the split floor and the confirm totals all read the number
the ledger will hold, and again in the shared mapper where the transaction is
written, which is what covers the offline drain — it reaches the write with no
builder in front of it. A yen amount read as 179.33 is 179 from the card
onwards, and changing a row's currency on the card re-rounds it to the new
one. Rounding an already-rounded figure returns it, so the second pass costs
nothing
([ADR 0117](ADR/0117-every-doors-figure-is-whole-in-its-currency.md)).
Those confirm totals are one line per currency the batch is in — never one
figure across two, which is money nobody spent under a symbol the account may
never have used — and the record stores them the same way, through the same
fold ([ADR 0119](ADR/0119-a-batchs-totals-are-per-currency.md)).

The decision and its rejected alternatives are recorded in
[ADR 0013](ADR/0013-the-printed-total-is-the-amount-not-the-item-sum.md).

## Which engine runs

`AIStrategyService` picks between two pipelines:

- **On-device** (iOS only): Vision OCR reads the text, then Apple's foundation
  model structures it. No API key, no network.
- **Cloud**: Gemini, OpenAI or Claude — whichever you configured, resolved per
  feature by `CloudLLMProviderService`.

On iPhone and iPad the on-device pipeline is preferred where Apple Intelligence
is available. On a Mac without it, the newer cloud models beat the fallback
parser. On the web there is no on-device option at all. Either side falls back to
the other when it cannot produce a usable result.

Two signals gate the UI, and the distinction matters:

- `hasAnyEngine()` — some engine is configured. Gates whether the receipt UI
  appears, deliberately ignoring connectivity, because attaching and previewing
  images is worth having on a train.
- `canProcessNow()` — an engine can run *right now*. Gates issuing a scan. With
  no connection the image is still attached; you are told the scan needs one
  rather than being made to wait for a timeout.

## Language

Nothing in the app enumerates languages.

On the **cloud** path, the model reads what it reads. The prompts ask for the
receipt's own script to be reproduced verbatim, and the worked examples use
placeholders rather than a receipt in any one language — few-shot examples are a
prior, and a prior for one country is a bias against every other.

On the **on-device** path, Vision is told to detect the script itself and is
asked at runtime which languages this device supports, rather than being handed a
list compiled when the app was written. Coverage there is genuinely narrower than
the cloud's — Vision supports no Thai at any revision, for instance — so routing
takes engine capability into account rather than assuming the on-device engine
can read anything it is given.

The regex parser — the last resort when no model can read the receipt, and
the on-device model's second witness to the total — is deliberately **not**
language-aware. It reads script-neutral signals and reports low confidence
where it has none, so a receipt it cannot really read is visibly uncertain
rather than confidently wrong. Adding per-language patterns to it is the wrong
direction; see the ADR.

## Country and currency

The prompts ask for an ISO 4217 currency code and, beside it, the ISO 3166-1
alpha-2 code of the country the receipt was *issued in* — concluded from the
printed address, the tax or registration number, the phone number format, the
currency symbol and the receipt's own language. Both explicitly permit "I
cannot tell" (`""`), and neither lists the values it expects. The currency is
checked against `Intl.supportedValuesOf('currency')`, the country against the
runtime's region table through `Intl.DisplayNames`, so `KRW` and `KR` are
accepted and `Won`, `₩`, `Korea` and `KOR` are not.

| Question | Helper | Behaviour |
|---|---|---|
| Can the app represent this currency? | `isCurrencyCode` | Permissive — anything ISO-shaped. The rates endpoint carries 160+ currencies. |
| Did the model read a real currency code? | `readCurrencyCode` | Strict — must be in the ISO table, because a plausible invention is the failure mode here. |
| Did the model read a real country code? | `readCountryCode` | Strict — two letters the region table names; anything else (and `ZZ`, "Unknown Region") is `''`. |

When the model could not read a currency, the fallback is **your account's
base currency**, not a constant, and the row is marked `currencyFellBack` so
the review card and the form know the figure is a stand-in. A currency the
model *did* read is never overridden by anything below.

**For a fallen-back row the app offers a currency and says why.** One ladder
(`suggestCurrency`, `core/utils/currency-suggestion.utils.ts`) is consulted,
top rung first, and the first rung that can answer wins:

| Rung | Evidence | When it speaks |
|---|---|---|
| `receipt` | the country read off the paper | whenever the model reported one the app's country table covers |
| `position` | the phone's current country | only for a receipt dated today — the form does not fetch a position otherwise; a location already attached to the receipt counts on any date |
| `session` | the last currency you chose for a fallen-back row this session | after you have accepted a chip or edited such a row's currency |
| `locale` | the region of the device locale | when nothing above answered |

A rung whose country the table does not cover stays silent and the next one
is asked; a rung that does answer ends the ladder right there, even when its
currency equals the row's current one — that answer offers nothing rather
than letting a weaker rung underneath get a turn at breaking the tie. The
form renders the chip as "Looks like {country} — use {currency}?" with the
country named in the active language and a line naming the rung (the session
rung names no country, so its chip just reads "Use {currency}?"). The
wizard's review card carries the same chip per row; its ladder has no
position rung, and the bulk currency action applies only what you chose
([ADR 0062](ADR/0062-the-review-step-can-correct-every-field-the-import-writes.md)).
A bulk switch that rounds any selected figure away to nothing says how many —
a count and the currency, once, after the switch; the per-row chip stays
silent, as it always has
([ADR 0121](ADR/0121-a-bulk-currency-switch-says-how-many-rows-it-blanked.md)).

**What is never overridden or written.** A read currency is never replaced by
a suggestion. The country the model read is review-step state: it is stored
only inside `location.country`, and only when the receipt also printed an
address that became `location.name` — except when a coordinate is attached to
the transaction, which writes the bundled table's country for that
coordinate instead, discarding the printed one; a coordinate lands there only
by the user's own deliberate action, so it outranks the receipt's paper.
Accepting a chip changes the row's currency and nothing else; the session
memory is in-memory and cleared on sign-out. The ladder, its order and what
it rejected are in
[ADR 0064](ADR/0064-the-country-comes-off-the-paper-before-the-phone.md).

**A country reaches the document whether or not an address was printed.** 0064
kept it as a review-step mark, because a country with no place name rendered as
nothing anywhere;
[ADR 0068](ADR/0068-a-country-is-stored-on-the-evidence-that-produced-it.md)
gives it a reader and lets it through. A receipt that reveals where it was
issued through a tax number, a phone format or its own script now stores
`location.country` with no `location.name` beside it, and that location renders
as the country's own name in the active language.

**A country is written by the evidence that produced it.** Accepting a
suggested *currency* never writes a country. For the `receipt` rung the
question does not arise — the country is stored because the receipt said so.
For the `position` and `locale` rungs the answer is no: writing `TW` onto a
Korean receipt because the phone is in Taiwan is the failure 0064 exists to
prevent, and "dated today" licenses a suggestion, not a fact in the ledger. The
same rule is why removing a location in the review card also forgets the
country the receipt claimed — otherwise the mapper would rebuild it from the
mark the user just dismissed.

**Nothing was backfilled.** A country is read forward only, so the country
rollup in Reports starts empty on every existing account and says so.

**Representable is not the same as offered.** The currency *picker* lists a
curated nineteen, because a 160-entry dropdown helps nobody. Extraction is not
limited to those: a receipt in a currency outside the list is stored and
converted under its own code, showing that code where there is no translated
name. Sub-unit digits come from `Intl` rather than a maintained list, so JPY and
KRW render as whole numbers without anyone remembering to add them.

**A code the list does not carry can be typed.** The review card's currency
menu and its **Currency for selected** menu both end with *Other currency…*,
and so does the transaction form's currency select. It opens a dialog that
takes a three-letter code and refuses two things: a code the runtime's own ISO
table does not know (*Not a currency code — use its three letters, such as
ISK*), and a real code no loaded rate table can convert (*No exchange rate for
ISK yet, so it cannot be converted*) — such a code would otherwise convert
one-to-one against the base currency. On the card the answer is applied the
way a listed pick is, rounding and the blanking notice included; in the form it
joins the select's options, and on a closed select an arrow key that lands on
the last option opens nothing. A receipt the model read as the wrong real code
can now be put right on the card or afterwards
([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)).

## Categories

Extraction resolves to a catalog id rather than a display name wherever it can,
so the result does not depend on which language the model happened to answer in.
Where a display name still has to be matched, every shipped locale's names are
considered rather than only the active one, and a name that matched nothing is
distinguishable from a deliberate "Other" instead of silently becoming it: an
unrecognized answer leaves the row's category unset, so the import grades it
for review instead of trusting it
([ADR 0046](ADR/0046-an-unrecognized-category-name-is-not-a-category.md)).

**Recognized means recognized here, now.** Every pass of the resolver — the
id, the display names, the keyword fallback — answers with an entry
that is in this account's catalog and still active, or does not answer. That
is not the same as the prompt only offering active entries, and the difference
is where a bug lived: the model can name a category from its own knowledge
rather than from the list it was given, and a category the user deleted stays
in the merged catalog as an inactive entry so the management screen can offer
to restore it. An answer naming one used to resolve onto it and file the
receipt there, rendering under its real name as though nothing were wrong
([ADR 0053](ADR/0053-a-resolver-answers-with-a-category-that-still-exists.md)).

The keyword fallback is the last pass, for a free-text answer that names no
category at all — *gas station*, *スターバックス コーヒー*, *全聯 超市*. Its table,
`CATEGORY_KEYWORDS`, is keyed by category id and holds English, Japanese and
Traditional Chinese words; a word identical to the category's own shipped name
is left out, because the name passes already catch any answer containing it.

**A row is offered its own side of the catalogue.** A row that knows whether
it is income or an expense carries that as an explicit `type` — never read
from the amount's sign, which a zero-amount expense gets wrong.

**Which receipt paths can file an income row** depends on the reader each
path reaches, door by door:

| Path | Can it file income? |
|---|---|
| The camera dialog, read on the device (Apple Intelligence or the regex lane) | yes, flagged for review — when the model says refund, or on the regex lane when the total prints as a negative (*Where the amount comes from*, above) |
| The camera dialog, read by the cloud — the strategy service's multi-image read, and the wizard read it falls back to | yes, flagged for review: `multiImageReceipts`, or Gemini's `receiptItems` for a single photo, types each line, and a receipt's net sets the row's type |
| The wizard's receipt photos | yes, through the same cloud read; the wizard never reads a photo on the device |
| The form's Scan Receipt, read on the device | yes, flagged in the checked type segment: an income reading switches the form to Income |
| The form's Scan Receipt, read by the cloud | yes, the same way — `receiptParse` asks for `type`, and `convertParsedReceipt` files it |
| The form's *Review separately*, for one photo holding several receipts | as the wizard's receipt photos |
| The offline drain, read on the device | yes, but written with no review step |
| The offline drain, read by the cloud | yes, through `receiptParse`, but written with no review step |
| `importFromImage`'s single-shot fallback | yes: on OpenAI and Claude, which read the photo as a statement, a credit line unflagged; on Gemini, whose `receiptSummary` asks for `type`, flagged. No door reaches it today |

The on-device model is shown the expense side only, even for a refund: a
refund slip lists the goods going back, which only expense entries name, and
the row's type is decided apart from its category. The cloud receipt prompts
offer expense names only (*Groceries*, *Restaurants*, …), so a cloud refund
arrives naming one of the goods as well. The camera's import and the drain
then move an expense category off an income row onto
`other_income`, and the form leaves it blank for the user to fill
([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)).

**A receipt read before the account's categories load resolves against the
shipped catalogue.** `CategoryService.categoriesOrDefaults()` answers the
account's catalogue once it has loaded and the built-ins until then, and
`loadCategories` always merges the built-ins in, so an empty cache is one that
has not loaded. The cloud single-photo read resolves its model's category
name through it, and the drain files a queued row through it. Before, an empty
list matched nothing, and `receiptParse` filed every receipt read in that
window on `other_expense`: a wrong-side id on a refund, which the drain then
wrote, and a lost category on a purchase. Now *Groceries* resolves to
`food_groceries`, and on a refund the drain moves it to `other_income`
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).
The batch categorizer sends one catalogue per request, so it narrows the list
only when every row it was handed points the same way, as a multi-image batch
of purchases does; a CSV batch mixes both sides and keeps the full list, and
so does a receipt batch that sends it a refund beside a purchase. Either way
the answer is checked: a typed row whose answer lands on the other side is
refused and graded for review. A category an extraction
named on the other side is no answer either — receipt photos send such a row
to the categorizer, and a statement, a PDF or the camera's cloud read grades
it for review. And a row nobody could place is filed under its own side's
catch-all — `other_income` for income, `other_expense` for an expense
([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md),
closing [ADR 0049](ADR/0049-the-model-never-sees-an-i18n-key.md)'s income
gap).

Where that grading happens is the point. The catch-all the row is filed under
and the number the chip is coloured by are one decision, taken at the import
seam by one shared helper, because they used to be taken on adjacent lines
from different inputs — and the second of them borrowed a number that
described something else. There are three answers, not two: a category that
resolved keeps the extraction's own confidence, an answer nothing could place
is graded for review, and a row **no categorizer ever looked at** is graded
lower still, at the floor the categorization ladder already uses for rows
nobody could answer. The last case is not rare — the fallback parser reads
figures and never looks at what was bought, so every scan it handles lands
there ([ADR 0051](ADR/0051-an-uncategorized-row-is-graded-where-it-is-coerced.md)).
On the ladder's model rung `applyCategorizations` marks every answer it
places by where its grade came from: `reported` when the categorizer gave a
number of its own, which the chip quotes in a sentence that names the AI
(*Suggested by the AI, which was 72% sure of it*), and `model` when it gave
none, still graded 0.8, which the chip says as *Suggested by the AI — check
that it fits*. An answer it could not place, a missing entry and the
provider's failure fallback stay unmarked. A number outside 0 to 1, a 72
where the prompt asks for 0.72, is no number: the row is `model` at 0.8
([ADR 0280](ADR/0280-a-confidence-off-the-scale-is-no-number.md))
([import-fields.md](import-fields.md#what-the-chip-says-of-its-grade),
[ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).

The on-device path is no exception. The vocabulary Apple's foundation model
receives is the same catalog rendering the cloud providers use — active
expense entries only, translated `id: Name` lines, never the stored i18n
keys — and its answer resolves through the same matcher, over the same
expense entries, ids first, in every shipped locale
([ADR 0049](ADR/0049-the-model-never-sees-an-i18n-key.md)) — and an
answer that matcher could not place earns the same review grade a cloud
extraction earns for it, rather than the score Vision gave the characters.
The list stays on the expense side for a refund too, so a refund the model
read arrives naming an expense category, and the import refuses it for the
income row like any answer on the other side: `other_income` at the review
grade.

**The review card holds the reviewer to the row's side as well.** The
category menu lists the categories that fit the row's type, and flipping the
type moves a category the new side cannot hold to that side's catch-all, at
no more than the review grade, and says so: *Category for {description}
changed to {category}*. The row remembers what moved (`movedCategory`, never
written), and flipping it back restores that category at the grade it had,
announced the same way, so a purchase on *Groceries* flipped to income and
back is on *Groceries* again. Picking a category forgets it. A merge holds the
survivor's category to whichever side the net lands on, the target's side
included, so a survivor still holding a category of the other side is
re-filed as a flip would file it. A category that fits both sides, or one the
catalogue does not hold, stays where it was
([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md),
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

**A late catalogue holds the rows already on the card.** The wizard reads
the account's catalogue live, and it can land after the rows it judges;
until it does, every category fits either side, so a row a door filed on the
other side's category paints holding it. When the card's catalogue goes from
empty to loaded, every row is held to its side as a flip would hold it, and
no row is marked as edited. If the rows had already painted, the card says
once, with no count, *Rows filed under the other side's category moved to
this side's catch-all now that your categories have loaded*; on its first
binding it simply opens with each row on its side. Only the arrival does
this: a catalogue that changes after it has loaded moves no chip under the
reviewer's hands, and a merge's re-file is the guard there
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

## Location and tags

A scan fills two fields beyond the amount, the date and the category, and they
get there in opposite ways: the location is **read off the paper**, and the
tags come from **what the account already uses**. Neither is ever invented. The decision and what it rejected are in
[ADR 0063](ADR/0063-an-import-suggests-only-what-the-account-already-knows.md).

**A location map has to say something**: at least one of a name or a country.
`locationSlot()` in `import-dto.utils.ts` is the one builder that decides that,
and the Firestore rules refuse the rest — an empty map, a bare coordinate pair
and a blank name are all rejected at the write. `{ name: '' }` in particular
had been legal for as long as the mapper spread the location on truthiness.

**The location is the branch name and/or street address the receipt itself
prints**, asked for exactly as printed and in the receipt's own script — never
translated, never transliterated, and never inferred from the merchant name,
because a merchant name is not a place and a model asked to guess one will. One
shared fragment carries that wording into all five receipt prompts, and the
on-device model's schema has the same field with the same instruction. The two
item prompts ask for it once per receipt group, on the group's last item, the
convention `receiptDetails` and `receiptTotal` already use.

The answer is checked on the way back, the same split the currency uses:

| Question | Helper | Behaviour |
|---|---|---|
| Did the model read a real code? | `readCurrencyCode` | must be in the ISO table |
| Did the model read a printed place? | `readPrintedLocation` | a string, whitespace collapsed, non-empty, at most 120 characters, and not equal to the merchant name |

The length cut is against a model echoing the whole receipt body into the
field; the merchant-name check is against the one thing the prompt forbids. A
value that fails either is dropped entirely rather than stored as an empty
place, so an absent location keeps meaning "nobody looked".

**In the form, a scan fills an empty Location field and never overwrites a
typed one.** The in-form scan also fetches the device's position when the
receipt's currency was unreadable, to guess a currency from the country. That
position is now *offered* as a chip you can attach — but only when the receipt
is dated today and no coordinate is already on the form, because a fix taken at
home says nothing about where last week's receipt was paid.

**Tags are suggested only from the tags this account already uses**: the tags
on the last six months of transactions, plus what tag memory holds. The ladder
is the category ladder applied to tags — memory first (the user's own past
decisions, read locally, so it works with the AI detail level Off), then the
model for the rows memory could not answer, and only when the detail level is
on, the vocabulary is not empty and a cloud provider is configured. At most
three tags per row. Every answer is checked against the vocabulary twice, in
the provider adapter and again in the service, so a tag the model invented,
translated or respelled is dropped rather than created
([ADR 0046](ADR/0046-an-unrecognized-category-name-is-not-a-category.md)).

Both land somewhere they can be taken off before anything is written: the
wizard's review card shows them as removable chips, and the in-form scan puts
the tags in the chip input and the address in the Location field. Removing a
suggested tag is remembered per merchant and it is not offered again for that
merchant until it is kept again; Settings → AI has the count and a **Forget
all**.

**The review card also adds and corrects both.** **Add tag** opens a field
over the account's own vocabulary — the browser's own suggestion list, so a
tag already in use is one keystroke away and a tag that is not can still be
typed, spelled by the same rule everything else that stores a tag uses. A tag
left on the row at confirm is remembered against that merchant exactly as a
kept suggestion is, which is how a tag typed here becomes one the next import
can offer by itself.

The location is one chip carrying two facts, and each is corrected in place:
the place name through an inline editor, and the country through a menu over
the same bundled table the transactions filter offers, with **No country** on
it while there is one to withdraw. A row with neither fact carries **Add
location** instead. A country picked by hand is the evidence from then on — it
is written on the location and clears the country the reader had concluded, so
the mapper's fallback cannot rebuild the answer that was just overruled
([ADR 0102](ADR/0102-the-review-card-adds-a-tag-and-edits-a-location.md),
closing the "cannot be edited by hand" gap of
[ADR 0068](ADR/0068-a-country-is-stored-on-the-evidence-that-produced-it.md)).
Emptying a place name withdraws the name only, keeping a country under it;
withdrawing the country from a location with no name drops the location whole,
because a bare coordinate pair is a shape the write refuses.

Each half of the chip that is unset is a button showing a glyph alone, and
its name says the row it belongs to, as the type toggle's does, since a
list of the page's buttons reads every card's together
([ADR 0259](ADR/0259-every-repeated-control-on-the-review-card-names-its-row.md),
[accessibility.md](accessibility.md#accessible-names-come-from-the-catalog)):

| The control | Its name |
|---|---|
| the type toggle (`typeToggleLabel`) | `import.typeFor`, *Expense for {description}* or *Income for {description}*, after the flag's sentence on a row whose type is doubted |
| the place button with no name set (`placeNameLabel`) | `import.addPlaceNameTo`, *Add a place name to {description}* |
| the country button with no country set (`countryButtonLabel`) | `import.setCountryFor`, *Set country for {description}* |

A place button that shows a name and a country button that shows a country
keep *Edit place name ({name})* and *Country: {country} — change*.

**The chip's remove says whose place it takes away.** Its name was *Remove
the suggested location from {description}* on every chip, a place typed a
moment before through **Add location** included. It now has two names:

| The place | The remove's name |
|---|---|
| one the import proposed, or a receipt country alone | `import.removeLocation`, *Remove the suggested location from {description}* |
| one the reviewer made on the card | `import.removeTypedLocation`, *Remove the location you added from {description}* |

Two review-step marks on the row tell them apart. Neither is written to a
transaction or to the import history
([import-fields.md](import-fields.md)):

- **`placeAddedOnCard`**: the place is the reviewer's. Set when a place name
  is committed on the card, on a row with no place and over a proposed one
  alike, and when a country is picked for a row that had neither a location
  nor a receipt country. A proposed place whose country alone is changed
  stays proposed, and so does one whose name is opened and committed
  unchanged. **Remove** on the chip clears it, and so does a withdrawal or
  an emptied name that takes the location off the row, so a place the
  import proposes on that row later is not read as the reviewer's.
- **`countryPickedOnCard`**: the country is one the reviewer picked for a
  row that had none, in a location or from the receipt. It stays while that
  country is changed for another, and a country picked in place of a
  proposed one is not marked. It is read at one point, when a typed name is
  emptied and a country is left under it: the row stays *added* if the
  country was the reviewer's too, and reads *suggested* again if the
  country is the import's, since the name was all the reviewer had given.

A split carries both marks on both halves. A merge takes them from
whichever row gave the survivor its location, and a survivor with no
location carries neither. Pinned in
`transaction-preview-table.component.spec.ts`, *the chip's remove says
whose place it takes away*, with the two names read apart in en, ja and tc,
and in `import-review.utils.spec.ts`, *a place the reviewer added on the
card*
([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).

**Add tag** and **Add location** are stamped once per card, so each names its
row around the words it shows — *Add tag to {description}* and *Add location
to {description}* in en — and two cards' buttons read apart, while the words
on the button stay whole inside its name for a voice user to say. An untitled
row is named by its stand-in
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).

## Splitting, merging and removing on the card

Consolidation is a one-way door: `consolidateReceiptItems` folds every item
sharing a `receiptId` into one row and the wizard keeps none of the
constituents, so what the reader gets wrong about *how many* purchases a photo
holds is put right on the card, by three controls in a row's extras ahead of
**Add location** and **Add tag**.

**Split** takes an amount off the row into a new row directly beneath it. It
opens an inline field, empty, for the figure the new row takes; Enter or blur
commits, Escape cancels, and an emptied field closes without doing anything.
The figure taken and the remainder left behind are each rounded to the row's
own currency before anything is judged — whole yen on a JPY row, cents on a
USD one, thousandths on a KWD one — so a split can never leave a figure the
row's own formatting would not show
([ADR 0109](ADR/0109-a-hand-typed-amount-is-whole-in-its-currency.md)). A
figure the row cannot spare — nothing, the whole amount, or more, judged on
the rounded remainder — holds the field open, marked invalid and saying why
(*Enter an amount smaller than the row's — at least ¥1*, the floor named in
the row's own currency), rather than closing having done nothing. The trigger
itself is hidden on a row worth less than two minor units: a ¥1 row has no
split that would clear that floor on both halves. The part keeps what
identifies the purchase — description, date and its marks, currency, type,
category, location, tags, and a copy of the photo lineage — and drops what is
singular: the note, the rule link and the duplicate verdict.
Both halves lose the amount's grade, since the reviewer's hand settled
both figures, and both keep the type's, since a split does not touch the
type — and with it the category a flip moved off the row and the type a
flip found flagged, so each half can still be flipped back, and each counts
as flagged. The part opens with its description editor focused, because the
copied description is rarely right for a line taken out on its own, and it
carries `splitFrom`, a review-step mark naming the row it came off: the
attachment planner keys it on its own id so **each part uploads its own copy of
the photo** — one object per transaction id, one quota slot each — and the
duplicate detector never reads rows born of one split as each other's twins. A
bill halved is the first thing Split is for, and an even split is exactly the
shape the within-batch pass looks for.

**Merge…** lists the other rows in the same currency as *description ·
amount · date*; picking one folds this row into it. The target keeps its id and
its identity — description, date and marks, category, currency, rule link — and
the amounts net, an income line cancelling an expense with the type following
the sign; tags and photo lineage union, a location or country the target lacks
is taken from the source, notes join on a new line with a blank note read as
none, and the row that merged away leaves the batch with everything keyed on
its id — its editing state on the card, its overrule, its re-check stamp and
its verdict on the wizard. A row takes part on either side only when it has an
amount, a description and no standing duplicate verdict: a blank target's
placeholder category and copied date would otherwise win over the source's real
ones, and a flagged one's verdict cleared on the way through would answer a
question the reviewer was never shown. A row in another currency is never
listed, because nothing here converts. When the two rows sat on opposite
sides — a refund folded into its purchase — the net decides the type, so the
survivor loses the type's grade, and with it the target's record of what a
flip moved and which type its reader flagged. Whichever side the net lands
on, a category that side cannot hold moves to its catch-all, announced, as a
flip does; on one side, the target's grade and both of those marks ride
through, and the source's never do
([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md),
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

**Remove** takes the row off the batch, and it stands on every row — filled,
blank and flagged alike, unlike the other two. A row exactly as it arrived
leaves in one press: **Deselect** is the reversible answer, on the same card
and one tap away, and a rescan gives the row back. A row carrying work made on
the card asks first — one edited there (any field, the income/expense flip, a
tag, a date answer, a note), a part a split made, or the survivor of a merge —
*Remove this row?*, naming Deselect as the way to leave it out and keep the
changes. A choice that changed nothing — a category or currency picked again,
say — marks nothing, and selecting, overruling a duplicate, dismissing a
currency offer or taking and releasing a rule link are not work either. The
answer applies to the row as the batch holds it when it lands, found by id,
since a re-check can replace the row while the question is open
([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)). What
leaves with the row is everything keyed on its id — the card's editing state
and drafts, the wizard's overrule, re-check stamp and duplicate verdict, and
its entry in the receipt-row set (ADR 0108, amended for #400) — and
a row whose within-batch *twin* was the one removed is re-checked, because a
verdict naming a row that has gone is no verdict at all. Focus lands on the
next row's Remove, the previous row's when this was the last, and the list's
own **Add a row** when nothing is left; an emptied batch shows *No
transactions to import* and holds Continue
([ADR 0108](ADR/0108-the-review-step-removes-a-row.md)).

All three go back through the duplicate check
([ADR 0101](ADR/0101-a-corrected-row-is-checked-for-duplicates-again.md)): the
original for its new amount, the part because it is new — a filled row that
appears beside rows already on the card is checked on arrival, unlike the blank
row **Add a row** appends — the survivor of a merge alone, the gone row owing
no verdict, and after a removal the rows a departed within-batch twin leaves
holding a verdict about it. All three keep the card's own rules: 40px targets,
nothing truncating, and a focus landing named for the control that leaves —
the part's editor after a split, the survivor after a merge, the neighbour's
own Remove after a removal. Each is named for its row in a sentence that
holds the words it shows, so a voice user can still say what the button
shows: *Split {description} into two rows*, *Merge {description} into another
row* and *Remove {description}* in en. On a row with no description, Split and
Remove are named by the words they show, and Merge is not offered. In en
Merge shows *Merge…*, as ja shows *結合…* and tc *合併…*: the name holds
*Merge*, and the ellipsis says only that a menu follows. tc's Split is named
*將「{description}」分割成兩列*, which holds the *分割* it shows, in the
將… order of Merge's *將「{description}」合併到其他列*
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
None of them edits the note, and a merge cannot be undone except by splitting
an amount back off, which makes a new part with the survivor's identity rather
than the row that was folded in. The decisions, the
seams they had to meet and what they rejected are in
[ADR 0106](ADR/0106-the-review-step-splits-a-row-and-merges-two.md) and
[ADR 0108](ADR/0108-the-review-step-removes-a-row.md).

**What counts as merged is the app's to say.** The processing step's banner
and the confirm step's *Items merged* card count the rows whose
`imageMetadata.wasMerged` is set, and two things set it: consolidation, when it
folds two or more items of one receipt group into a row, and **Merge…**, on
the survivor. The model is not asked — the multi-image prompt carries no
such field, and the shared cloud base writes `false` on every row it reads
whatever the answer says — and a receipt group of one is written `false`
too. A split part is written `false`, because a fraction of a merged receipt
is not a second merged item, but it keeps `mergedFromImages`: consolidation
stamps a merged row's `imageIndex` as 0, so that list is the only one that
says which photos the purchase came off, and a part without it would attach
photo 0 whatever it was read from
([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)).

## Failure surfacing

A provider failure is thrown, never flattened into an empty result: all four
cloud providers rethrow after recording the error, so an expired key or a
billing cap renders as the wizard's typed error card (with its retry or
go-to-settings action) instead of "no transactions found", and the strategy
layer can fall back between engines on the throw. A row whose date could not be
read cannot fail the batch either — it is re-dated and marked instead, as
below. A partial save keeps the failed rows on the review step — editable and
re-confirmable, with their duplicate mark and duplicate check cleared —
**and** every row the user had left unticked, exactly as it was: only the saved
rows leave, so a second confirm cannot double-import them and a deselected row
is still there to change one's mind about
([ADR 0120](ADR/0120-a-partial-import-keeps-every-row-it-did-not-write.md)).
**A failed row says why.** Its reason stands under the card — the amount could
not be saved, the connection dropped, or an unknown reason — chosen from the
failed write's own error code, which the import record now keeps beside the
message: a Firestore refusal's message is prose that never contains its code.
**A second failure sets it aside.** A row comes back ticked after its first
failure and unticked after its second, so the same refusal is not resubmitted
on its own; ticking it again is the user's choice. One notice per round counts
the rows set aside, rather than one per row, since a snackbar replaces the one
before it
([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)).
The completion toast carries both counts, and both are counts of the rows
that were submitted — so the step can hold more rows than the sentence
mentions. In a round that sets a row aside, the set-aside count is the second
sentence of that same toast rather than a toast of its own: a second toast
would replace the first on screen before it could be read, though the two
announcements would be placed in the live region in turn — whether a screen
reader finishes the first before it speaks the second is the reader's own
policy ([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)'s known
gaps). The failed rows it offers back are the
ones the record **names by id**, with no row number: a position would count
the submitted subset, which is not what the reviewer is looking at once
anything has been deselected
([ADR 0115](ADR/0115-a-failed-row-is-named-by-its-id.md)). The `row` number
the record once carried beside the id was read by nothing and is no longer
written; a record stored before keeps it, harmlessly
([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)).
While the write runs, the confirm step's bar and the line under it are the
import service's own progress — the row being written out of the total —
rather than figures the wizard keeps
([ADR 0114](ADR/0114-the-confirm-step-reads-the-writes-progress-from-the-service.md)).
The processing step's line is the same arrangement one step earlier: the
service names the step it is on and the wizard renders that name through the
catalogs, so nothing on either step is a sentence a service wrote
([ADR 0118](ADR/0118-the-processing-step-names-its-step-and-the-write-owns-its-signals.md)).
The camera dialog's line works the same way and through the same catalogs,
from a `CaptureStatus` of its own — *analyzing*, *processingImages* carrying
the photo count, *queueing* — a separate type because that door's steps are
its own: it paints a step for queueing, which no wizard door does — the
wizard's doors store the capture before their first step is painted — and it
never converts, categorizes or checks for duplicates. A fourth status it used
to set was deleted rather than translated: the overlay renders under
`isProcessing()`, which is raised in `processImage` and nowhere else, and the
*Optimizing image...* write ran before that, so it could not paint on any path
([ADR 0124](ADR/0124-the-camera-door-names-its-step-and-a-status-nobody-could-see-is-deleted.md)).
When every row saved but the summary read-back fails, the wizard says so and
moves on; the full record, including per-row errors, is on the Import History
page. **A finished import leaves no way back into its review.** Saved whole,
or saved with its read-back failed, the wizard drops the rows it submitted and
replaces itself in the browser's history as it moves to the transactions list
(`replaceUrl`), so Back does not rebuild a review whose rows already landed.
That navigation is not awaited, and one that fails to load is swallowed, so
the round's notice stands over a review with nothing left to import. The
camera and form doors hand their review to the wizard in `history.state`, and
the wizard reads it from there on every construction, so the handoff is taken
out of the wizard's entry once Import is pressed, before the write. A write
that never started wrote nothing, so its refusal puts the handoff back and a
reload offers the review again, unless an earlier round of the wizard reached
the record; the review itself stays in memory, so Import retries it with its
photos. Every other outcome leaves the handoff out: after a partial import the
rows that failed stay on screen, and a reload drops them, even when a later
press is refused before its record opens. A browser that refuses the history
write (WebKit throws a `SecurityError` when the history is written too often)
leaves the handoff where it was, and the import goes on; only on that path can
a reload offer rows already written. The header's back arrow is disabled while
the write runs. A wizard closed while the write ran raises its notice,
navigates nowhere and puts nothing back.

What goes back after a write that never started is not always the review
on the step. The wizard holds, in memory, what a reload may offer
(`keptForReload`): the handed-over results none of whose rows can have
been written. For a review that came through a door that is the review,
whole. Over rows the wizard read itself it is the scans that joined them,
and never those rows: after a CSV, a scan and an *Import* that never
started, the entry holds the scan alone, as it did before the press, and
a reload opens on the scan's rows with no CSV row among them. Once a
round has reached the record nothing is held, so nothing goes back,
unless a scan has joined since, which goes back alone. A putting back the
browser refused is tried again by the next *Import* that never starts
([ADR 0274](ADR/0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md)).

**A result handed to a wizard already open joins its review.** A scan made
from **+** → **Scan Receipt**, or from the form, while the wizard is open
used to close its dialog and show nothing: the router skips a navigation
to the address already shown, and the wizard read `history.state` only as
it was built. Both doors now navigate with
`onSameUrlNavigation: 'reload'`, and the wizard takes a hand-off on each
`NavigationEnd`, once, by the navigation's id. With rows on the review the
arrived rows are added after the held ones (`joinImportResults`,
`import-wizard/join-import-results.ts`): each arrived row's image index
and image id move past the held photos and its receipt group past the held
groups, so each scan's first row keeps its own photo; an id a held row
already carries is given anew, with the duplicate check and the split that
name it; the duplicate verdicts are settled again across both, less the
ones the reviewer overruled; the new rows that are no duplicate are
ticked, and a held row's edits and ticks stay. The review step opens at
its top and one notice says how many rows joined, *Added 1 row from the
new scan to this review* (`import.scanJoined`). The joined review confirms
as one import, under the first scan's door, diagnostics and confidence,
named by the photo count where the held side had photos; a held CSV keeps
its own name. A wizard with no rows takes the result as a first hand-off,
with no notice. A wizard that read its own files joins too, from a result
built out of its own state, under the door `wizard`.

A hand-off that lands while the first review is still on its way to the
step, while a run is reading files, while a confirm is writing, or while a
share is still being drained waits, and is taken when that ends; a confirm
that ends with one waiting stays in the wizard. After a join over a
handed-over review the entry holds the joined result, so a reload opens on
both scans. Once part of the review may have been written, and whenever
the held rows are ones the wizard read itself, which no reload restores,
the entry holds the arrived results alone: a first scan under the door
that handed it over, and each later one joined to those already kept, in
the order they came, under the first one's door, with `multiImage` true
once they count two images. A row that repeats another of the kept batch
is flagged a duplicate and unticked there. So two or more scans over a
CSV, or after a partial import, are all restored by a reload, as one
review and with no notice; they are restored as their doors handed them
over, not as edited on the step, and the wizard's own rows never are.
While a hand-off waits the entry holds the arrived result alone, the
router having written it; only the wait for a first review still on its
way to the step can lose anything by it, the first review, for the one
task until the join writes both
([ADR 0262](ADR/0262-a-result-handed-to-a-wizard-already-open-joins-its-review.md),
[ADR 0274](ADR/0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md)).

**A run of the wizard's own ends a hand-off.** A reviewer who holds a
handed-over scan can go back to the upload step, pick files and press
*Process*. That press takes the handed-over review out of the history
entry, as Import does, and then lets the hand-off go (`endHandOff`): no
held result, no photo count, the door back to its first value, and what
answers for the entry cleared: the flag that a round reached the record,
and the value kept for a reload. The rows the run reads are
the wizard's own. They confirm under the first selected file's name, the
selected files' size, the selected photos, the run's diagnostics and the
door `wizard`; the processed-images card shows no count; and the stepper,
bound `[linear]="!fromCamera"`, is linear again from the render after the
press. The entry keeps `fromCamera`, `door` and `multiImage`, which the
wizard ignores without a result beside them, so a reload after *Process*
opens on no review, whether the run read rows, failed or was queued
offline. A hand-off that arrives during the run waits and joins when it
ends, under the door `wizard`, with the arrived result alone in the
entry. Selecting files ends nothing: it empties the rows on the step, and
until *Process* is pressed the hand-off is held and a reload brings its
review back.

**Only a navigation the app began hands a result over.** The wizard reads
a navigation's state on `NavigationEnd` only when its trigger is
`'imperative'`, which is what both doors' `router.navigate` makes. The
router copies a popped entry's state into the navigation, so a Back or a
Forward onto an `/import/file` entry that holds a hand-off, or a change
of the hash, would otherwise hand over a review already taken; those are
recorded as seen by their id and their state is not read
([ADR 0272](ADR/0272-the-wizards-own-run-ends-a-hand-off-and-only-an-imperative-navigation-hands-one-over.md)).

**A whole import that is refused says what was written.** The confirm splits
on whether the import's history record had opened
([ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md)):

- **Before it opened**, nothing was written: nobody was signed in, or the
  rules turned the record away. The service throws `IMPORT_NOT_STARTED`, with
  the refusal as its `cause`. The wizard stays on Confirm with its rows, its
  selection and its step as they were, so Import retries a write that never
  happened, and says *The import could not start, so nothing was saved.
  Check your connection and try again.* (`import.importFailed`). The sentence
  has no slot for the thrown text in any language.
- **After it opened**, the rows may have landed; in practice this is a
  completion the rules refused. The notice reads the refusal the way Import
  History reads the record, through `wholeImportFailureKey` by its code and
  then its message: the record could not be finished, and its transactions
  may already be in the list. The rows it submitted are dropped first — a
  row left unticked was never submitted and stays — and the wizard then
  leaves for Import History, replacing itself in the browser's history. The
  service writes rows with no id of their own, so a second Import over them
  would land every one again; dropping them before the navigation means even
  a navigation that never arrives leaves nothing to press twice. There the
  record's card reads the same sentence and shows no figures, since the
  refused completion never wrote its counts (see *A record's error lines*
  below).

**No door leaves a bar behind it.** All six extraction doors clear the flag,
the step and the bar together in one `endRun()`, so a run that has ended owns
no bar and nothing can render between the flag going false and the bar going
with it. The head reset stays per door: each sets its own floor — 10, 10, 5,
10, 10 and 20, because the doors have different numbers of steps to spend a
bar on — in the same synchronous block as the flag it raises, which is why a
door's final 100 was invisible until the next run started
([ADR 0125](ADR/0125-a-run-that-has-ended-owns-no-bar.md)). The confirm
step's own bar is zeroed at the head of the write instead, for the flicker
reason ADR 0118 records.

**A step no door could paint has come off the type.** `converting` was set
and overwritten inside one synchronous block on both doors that had it —
Angular renders between tasks, not between statements — so the JSON door's
line now reads reading → duplicates and the CSV door's reading →
categorizing → duplicates, each without the bar position that sat under the
step nobody saw. Giving the step a moment of its own was the other way out,
and it is blocked by the three step indicators below the line: they key on
the percentage rather than on the step's name, so a `converting` step at 30
would announce *Categorizing transactions* underneath a line reading
*Converting rows*
([ADR 0126](ADR/0126-a-step-no-door-can-paint-comes-off-the-type.md)).

**A date the scan cannot vouch for lands on today, and the row says so.** The
date is graded like the amount is, on the same 0.7 bar; what is new is what
happens under it. `resolveImportDate` (`core/utils/import-dto.utils.ts`) is the
one place that decides. A value nothing can parse, one the reader graded below
the bar, or one read clearly that no plausible calendar contains — more than a
day ahead, or more than ten years back, checked only on a graded row — becomes
*now* — the actual instant, so the row sorts above every other row dated
today — and the review card asks about it, in place of the sentence the
verify tooltip would otherwise say: a cloud model's percentage, the app's own
reason where it stamped the grade, or, on a row the device read, that the
scan could not read the date for certain. An
implausible reading gets its own wording in that tooltip, distinct from an
unreadable one, since the two are different doubts
([ADR 0080](ADR/0080-an-impossible-date-lands-on-today-however-well-it-was-read.md)).
A date nobody graded that can be read at all, a CSV cell or a backup row, is
kept untouched: absent confidence means "nobody looked", not "the reader was
unsure" — and the same gate keeps a years-old backup from being redated to
today on re-import. One that cannot be read, or is not there, still lands on
today carrying `dateAssumed`, since there is nothing to keep.

The asymmetry is the reason the value moves rather than only being flagged. A
wrong date on today's row is one tap from being fixed; the same wrong date in
2024 is hundreds of rows down the pager, inside no period anyone is watching, in
a month whose total has already been read and believed. What makes it work is
that the readers no longer invent a date to be doubted: the prompts ask for
`""` where nothing is printed and say never to invent today's date — true of
the multi-image lanes too, now that `multiImageReceipts` and `receiptItems`
carry their own `dateConfidence`
([ADR 0079](ADR/0079-the-multi-photo-lanes-grade-the-dates-they-read.md)) —
and every reader that patches a missing date grades it at zero instead of
passing the model's own claim along. The decision behind the original rule,
and what it rejected, is
[ADR 0074](ADR/0074-a-date-the-scan-cannot-vouch-for-lands-on-today.md).

**On the review step the date is a question, not a notice.** A selected
receipt row dated on any day but today — whether it was read that way or
assumed onto today by the rule above — carries a question chip, *Dated {date}
— keep it?*, with two halves: **Keep** accepts the day, and the calendar
button opens a picker already on the row's own month and day. The date beside
the row is a button that opens the same picker. The picker opens as a dialog,
and both buttons say so before they are pressed (`aria-haspopup="dialog"`,
[ADR 0165](ADR/0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md)).
Answering either way clears `dateAssumed`, `dateImplausible` and the date's
grade together and turns the button green, so the row is asked once and not
again. **Keep all dates** in the card header answers every outstanding row at
once, and is on screen only while a question is.

Until every asked row is answered, **Continue and Import are both disabled**
and a hint counts what is outstanding; the confirm step carries the same count
on a *Dates to check* card, for a reviewer who arrived through the camera
hand-off's non-linear stepper. Only receipt rows are asked, and attention is
tracked per row rather than per drop — one dropped pick can mix a photo with a
CSV, and a CSV of last year's transactions is dated in the past by
construction. Statements, bank PDFs, CSV and JSON rows are never asked. The
reasoning, and the alternatives, are in
[ADR 0100](ADR/0100-a-receipt-dated-before-today-is-a-question-the-reviewer-answers.md);
the editor those answers run through is
[ADR 0099](ADR/0099-the-review-step-edits-what-it-shows.md).

**A corrected row is checked for duplicates again.** Detection used to run once
inside the import doors, before the review step rendered, so its verdict was
decided on a date the reviewer could not reach — two receipts whose dates were
both unreadable collapsed onto today and the second was deselected as a
within-batch twin of the first. An edit to a row's date, amount, type or
description now sends that row back through the check, against both the ledger
and the rest of the batch; a verdict can be overruled per row from the badge's
close button, named and tooltipped *Not a duplicate — import {description}*
for its row
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)),
and Import waits while a re-check is in flight. A check that cannot reach
history keeps the standing verdict and says so once, rather than leaving a
flag standing with no explanation. Currency, notes, category, tags and the
rule link are not detection inputs and change nothing. Every duplicate verdict needs the two rows on the same side: a
purchase and its refund, returned the day it was bought, share a merchant,
an amount and a date, and are two transactions. The exact verdict — same day, same amount,
similar description — once ignored the type, so such a refund was skipped as
a copy of its purchase
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).
See
[ADR 0101](ADR/0101-a-corrected-row-is-checked-for-duplicates-again.md).

**An answer that ran out of room is read as far as it goes.** A model asked
for several photos at once answers with one JSON row per line item, and the
budget it has to do that in follows the photo count
(`multiImageAnswerBudget`, ADR 0066) rather than being the flat 4000 that a
long receipt used to overrun. When the answer stops mid-row anyway,
`parseModelJsonArray` closes the array after the last row that arrived whole
and keeps those: the import proceeds with what the reader finished, and the
review step carries a notice that items after the break are missing. That
group has also lost its printed total — the prompts ask for it on a group's
last item — so its amount falls back to the item sum at review confidence and
the table's verify chip fires on it. When not even one row survived, the
failure is classed `incomplete` and shown as its own error card; the JSON
parser's own wording never reaches a screen. The in-form scan keeps the
salvaged rows too, but has no review table on which to explain them.

**A PDF read only in part says so.** A bank PDF becomes one image per page,
and only the first fifteen are read (`MAX_PDF_PAGES`): each page is a
full-size canvas and another image in the request, and on iOS an over-long
document kills the WebView rather than throwing. `importFromPDF` reports a
longer document as a `pages_truncated` warning carrying the figures, and the
review step says *Only the first {read} of {total} pages of the PDF were
read*, in a `role="status"` notice beside the cut-off one. When a batch holds
more than one such PDF, the first is named by its figures and a second line
counts the rest: *Other PDFs also read only in part: {others}*. A warning
carries no file name, so the others are counted rather than named. The
wizard gathers every result's warnings in a batch and maps them once
(`reviewNoticesFrom`), so a CSV that had nothing to say cannot lower a
notice the photos or a PDF raised. Until this notice existed the cut was
dropped silently: the service wrote an English sentence nothing read
([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)).

That notice used to end "add anything that is not here" with nothing on the
step that could. It now points at **Add a row**, under the whole list rather
than in any card: it appends a blank row taking the day and the currency of
the row above it — the receipts of one trip are dated together and priced in
one currency — with its description editor already open. Continue and Import
then wait until every *selected* row has an amount and a description, which
holds for a row from any door and not only a hand-added one: the write refuses
a non-positive amount anyway, and files an empty description under a name of
its own, so what would otherwise land is a mis-named row past review. Both
unfilled fields show a placeholder on the card, because a count in a hint with
nothing to find it by is a hunt through the batch. See
[ADR 0103](ADR/0103-the-review-step-adds-a-row-and-the-wizard-is-sealed-while-it-writes.md),
which also seals the stepper for the duration of the write — the header could
be clicked back onto Review while rows were being written, onto a card editing
rows the service had already snapshotted.

**The step header Continue focuses takes no fill.** Continue moves focus to
the next step's header through CDK's key manager, whose origin is *program*,
and Material fills a header focused that way with a 12% tint of its text
colour, so the Review header turned grey after a mouse Continue as well as
after Enter. The wizard's `.modern-stepper` sets
`--mat-stepper-header-focus-state-layer-color: transparent`, so it lays no
fill however focus came, and a header focused from the keyboard shows the one
focus indicator every Material control shows, inside the header, whose
`overflow: hidden` cuts none of it ("lays no focus fill on the step header
Continue focuses, in every palette" and "shows the focus indicator of the
step header Continue focuses inside the header, which clips its overflow and
cuts none of it off, in every palette";
[ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).

**A photo never costs its transaction.** A receipt image is compressed to fit
the 2 MB ceiling on its way into Storage — at `uploadReceipt`, the one call
every door passes through, so no door can skip it (ADR 0067). What the model
reads is still the original: a downscale destroys exactly the small print the
reader needs. When a photo cannot be attached even so — an image nothing can
decode, or a failed upload — the row is saved without it and the completion
notice says how many photos that happened to, counted apart from the photos
the account's image quota refused. The photo can be attached again from the
transaction; the amount, date and category are not worth losing to keep them
together.

**Every attempt is recorded where it runs.** `AIStrategyService.runProcessing`
is where the engine, the cross-engine fallback, the cloud provider, the
duration and the error class are known, and it carries them out as
`ProcessingResult.diagnostics` or inside the thrown
`ReceiptProcessingError` when nothing answered. The camera, the in-form
scan and the offline drain all route through it. The wizard's own image
and statement imports call a cloud provider directly instead, so
`AIImportService` fills the same shape for those from what it knows —
which is why the provider there is resolved only once a request is
actually issued, exactly as the strategy layer does it. Each door
opens one `ReceiptAttempt` handle from `ReceiptAttemptService` before it runs
and settles it from exactly one branch:

| Door | `path` | On success | On failure |
|---|---|---|---|
| Camera dialog | `camera` | event | event + failed record |
| Import wizard (receipt kind only) | `wizard` | event | event + failed record |
| In-form **Scan Receipt** | `form` | event; the transaction the user saves is the record | event + failed record |
| In-form multi-receipt review | `form` | event | event + failed record |
| Offline queue drain | — | nothing | failed record only |

The multi-receipt review is a second `form`-door attempt, not a fifth door
value: **Scan Receipt** offers it when one photo turns out to hold several
receipts, and accepting re-extracts that same photo through the wizard's own
pipeline before handing the result to the wizard for review — an extraction
that starts at the form, from an image the user chose there, so it settles
its own handle rather than riding on the scan's. The wizard learns which
door actually ran from the state this hand-off carries, rather than
assuming the camera: the router state's `door` field names it, defaulting to
`camera` only for a producer that leaves it unset.

A handle settles once, so the camera's five terminal branches and a wizard
batch where a CSV throws after the photos succeeded cannot count an attempt
twice. The event is `receipt_import` with `outcome`, `path`, `engine`,
`provider`, `failure` and `duration` — every value enumerated, never the
provider's wording (see [analytics.md](analytics.md)). The failed record is an
Import History entry with `status: failed`, the first file's name, the
batch's size, and the same diagnostics as optional slots (`door`, `engine`,
`fellBackFrom`, `provider`, `errorType`, `durationMs`); a confirmed import
writes the same slots on its record at confirm time. Import History renders
them as chips, with the error class on a failed record, and subscribes to
the newest 200 records. `errorType` is one of a closed list,
`ReceiptFailureClass`, that `firestore.rules` repeats: a class the app writes
but the rules do not list fails the record's write, and the record never
appears, so a new class joins both lists in one change, with a rules smoke
case, as `incomplete` did (#331).

**A completed record counts what the review answered.** Beside its
transaction count and totals, a confirmed import's record carries
`duplicatesSkipped`, `receiptsSkipped` (rows saved without their photos
because the image quota refused them), `receiptsFailed` (rows saved without
their photos because the upload failed), and two counts over the rows the
write took: `typesFlagged`, the rows whose type a reader flagged, whatever
side each ended on, and `typesFlipped`, those the reviewer moved to the other
side and left there. A row flipped and flipped back is flagged and not
flipped; split halves each count; a merge across sides counts as neither.
Each optional count is written only when above zero, and `firestore.rules`
holds the two type counts to whole numbers. Import History draws a tile for
each count a record carries — *Duplicates skipped*, *Photos not attached*,
*Photos not uploaded*, *Type flagged* and *Type changed* — and a spec fails
when an optional count the record can carry has no tile. The same answers
reach GA4 as `receipt_confirm`, sent once per confirm round of a batch
holding a receipt, a round whose every row failed included, which reports
`none` and `none`, after its record is read back, with the type counts
bucketed `none`, `one` or `several`; the transaction form sends it too when
it saves a new transaction its scan filled, counting that one row. A refused
confirm, a failed read-back and the drain send nothing
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

**A record's error lines are in the reader's language**, not the text it
stored. A failed attempt that stored one of the app's own sentences, the
classifier's line for a failure the app raised itself (no provider, cloud AI
out of reach, a queue write refused in whole or in part), is read back to
that sentence's own key, the one the wizard and the camera showed. A drain
that failed online with no provider set is filed as `no_provider` when the
attempt knows it, which needs the device online, its keys read without a
failure, and none of them set. It stores the no-provider sentence, so its
card reads *No AI provider configured* above `import.errorNoProvider`, with
no *Cloud* chip and no duration, as the camera's does. The drain waits for
the account's cloud providers to come up before it opens its attempt, and
their bring-up reads the keys first, so a cold offline start does not stop it
knowing ([below](#offline-capture-and-the-queue)). A drain that could not
know, because the connection dropped after the wait, or the key read failed
and failed again when the wait read it once more, is filed as a connection
failure, and its stored sentence reads back as
`import.errorCloudUnavailable`, which says to check the connection or add
a key ([ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md)).
Any other failed attempt's line is a catalog sentence for its error class:
`errors.network` for a connection failure, `import.errorHintQuota` for a
spent quota, and so on, reusing a sentence the catalogs already had wherever
there was one, with two new ones for `server` and `timeout`. A row the
confirm loop refused is read by its reason through `importFailureKey`, the
wizard's own reading: a refused amount, a connection failure, or a reason it
cannot name. Such a row is recognised by its id, on every record since rows
were matched by id, or by its description, which the loop has always
written, so older records translate too. A whole-import failure, the line
`failImport` writes when the confirm itself is refused, sits on a failed
record with no error class and names no row. It is read by the same family
reader, `importFailureFamily`, into a sentence about the record rather than
the rows: `import.wholeFailedConnection` when the refusal's code, or failing
a code its text, places it as a connection failure, and
`import.wholeFailedUnknown` otherwise. What reaches that catch is a refused
completion after the rows landed, so both sentences say the transactions may
already be in the list and to check before importing again. Such a record
keeps the refusal's Firestore `code` beside its message; one written before
the code was kept is placed by its text alone (see *What still bounds
coverage*). A whole-import failure shows no class label, since it is not a
receipt attempt
([ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md)).
Nor does its card show the figure tiles. Only `completeImport` writes the
transaction count and the totals, and `failImport` stamps the status and the
error, so a record whose completion was refused still holds the zeros it was
opened with, though its rows may have landed: a 0 there would be a count
nothing took. A record left `pending` shows none either, for the same
reason: its completion was refused and the `failImport` after it was refused
too or never answered, or the tab closed mid-write. A failed receipt attempt,
where nothing landed and 0 is true, and a failed import whose errors name its
rows, whose counts were taken, keep their tiles (`isWholeImportFailure` and
`figuresUncounted`,
[ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md)).
The first three lines show, and the rest fold into *+{others} more*
(`import.moreErrors`). A line in no shape the app writes, one naming no row
on a record that did not fail or a row's line with no message, as a restore
may leave, falls back to its stored text.

**A completed import names the transactions it created.** A success record
carries `transactionIds` — the ids of the rows that landed, in selected-row
order, one per success and nothing else. Import History turns that into a way
back into the ledger: a **View transaction** button on a record that created
exactly one, and a menu of positional entries (*Transaction 1*,
*Transaction 2*) on a batch, since the record stores ids and has no description
to label them with. The button, the menu's trigger and the record's **Delete**
each keep the words they show and add the record, by its file and when it
came in, since two photos can share a file name and two records a count:
*View transaction from {name} ({date})*, *View transactions ({count}) from
{name} ({date})* and *Delete {name} ({date}) from import history* in en
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
The button and each menu entry open `/transactions?tx=<id>`, which widens the
page to every date before its first filter is ever applied, jumps the window
to that transaction, highlights it and opens its edit dialog — a target the
default month filter would have missed now arrives the same way a current
one does
([ADR 0081](ADR/0081-the-history-shortcut-clears-the-filters-its-target-must-be-seen-through.md));
a transaction that has since been deleted answers with a notice instead of a
dialog. `tx` itself is stripped from the URL once read, so reloading the link
or pressing Back to it cannot replay the jump
([ADR 0082](ADR/0082-one-shot-query-params-leave-the-url-once-consumed.md)).
Records written before the field existed, records where every row failed,
and the queue and the form's single scan — which write no success record at
all — show no button; the form's multi-receipt review hands its rows to the
wizard, whose record, door `form`, does. See
[ADR 0075](ADR/0075-a-successful-import-remembers-the-transactions-it-created.md).

The classes a failure is filed under: `parseAIError`'s
`rate_limit | auth | network | quota | server | timeout | incomplete |
no_provider | unknown`, plus two the pipeline decides itself —
`nothing_extracted` (an engine answered with no row) and `queue_write` (the
offline queue could not store the image) — which the camera dialog files, with
`no_provider`, as reasons of its own; a wizard refusal is filed as `unknown`.
`no_provider` (nothing configured) is the type `parseAIError` gives the
no-provider sentinel, and the wizard's error card reads it: *No AI Provider
Set Up* over the sentinel's own sentence, a hint that a key from any one
provider is enough, and *Go to Settings*, where a key the provider refused
(`auth`) keeps *API Key Issue* and its hint
([ADR 0209](ADR/0209-a-missing-provider-has-its-own-failure-type-the-provider-marks-hold-3-to-1-in-dark-and-tc-names-the-provider-once.md)). It has one more way in. The cloud sentinel, which `parseAIError` calls `network` because it
stands for no connection and no provider alike, is filed under it when the
attempt knows no provider is set, which in practice is a drain that ran
online with no key. That failure carries no engine, provider or duration
([ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md)).

**The camera dialog says a failure the way the wizard does.** The line
under a failed capture comes from `parseAIError`, the classifier the
wizard's error card reads, and the one `classifyReceiptFailure` files the
record and the event with. A failure the classifier has a catalog key for
is shown as that sentence, in the reader's language: no provider, cloud AI
unreachable, queued offline, a queue write that kept nothing or only part,
a rejected key (`import.errorInvalidKey`) and an answer cut short
(`import.errorAnswerIncomplete`). Anything else is shown in the provider's
own words, which cannot be translated, and an error with no text at all as
*Could not process the image* (`import.errorProcessingFailed`). The dialog
used to keep a table of its own that knew three of those codes, so a
rejected key showed the provider's wording and a failed queue write its bare
code ([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md)).
A rate limit, a network failure, a spent quota, a server error and a timeout
carry no key, so for those the camera's one line still says less than the
wizard's card, which adds a translated title and, for the first three, a
hint.

## Offline capture and the queue

An image captured offline is neither processed nor lost: it is stored in an
IndexedDB queue on the device, with the account that captured it recorded on the
row. Camera capture queues on connectivity alone — an offline iPhone whose
on-device pipeline could have read the photo perfectly well still queues it,
because being offline is decided before the question of which engine could run
is asked.

**The wizard's receipt door is the other producer.** It queues on connectivity
alone, like the camera: the door is cloud-only and the cloud check folds the
connection in, so an offline device has nowhere to send the photo whatever key
is configured. The on-device reader is not credited to it either — crediting a
cloud-only door with it would lose the photo on exactly the device where the
paper cannot be photographed again.
Every image in the batch is attempted, and the processing step says how many
were kept — *{n} images queued for processing when online*, the same counting
message the camera dialog uses — and offers **Done** and **Back** rather than
a retry, which would only store them a second time. The processing card
stands until the wizard's own run has settled: the service raises its
processing flag only once a reader runs, so while photos were still being
written to the queue the step once read *No Transactions Found* with **Try
Again**, and **Process** stays disabled until that run has settled. The kept
images leave the picker — the wizard's selection and the dropzone's own list
both, since the dropzone re-sends its whole list on its next change — so
neither Back nor a second **Process** can queue one capture twice: nothing
keys a queued row to a photo's content, and two rows for one photo are two
transactions when the drain runs. A photo picked while the write runs is not
one of them, and stays picked. A batch that also held a CSV or a JSON
backup still imports those rows, with the same count carried above the review
list. Where the queue refuses the write, the step says the capture could not
be stored — again in the camera dialog's own words — and offers no retry,
since part of the batch may already be there. A capture kept whole is recorded
as queued rather than failed, so nothing lands on the Import History page for
it; a refused write is an ordinary failure and files its record there like any
other. Files shared from other apps (see
[share-import.md](share-import.md)) arrive through that same wizard intake, so
a shared receipt follows this rule rather than adding a third producer.

**The wizard reads the photos as what it was told they are.** With a photo
picked, the upload step asks *What are these images?* over two chips,
*Receipts* and *Statement*, and the batch's photos go to the receipt door or
the statement door by the one picked. The question always has an answer: a
second press on the picked chip keeps it picked. It used to take the pick
away, leaving neither chip shown or announced as picked while the photos were
still read as receipts, or, from *Statement*, falling back to receipts unseen.
Both chips' words are measured as painted in the four palettes, picked and
not, at AA on what each stands on, and the picked chip's checkmark at 3:1
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)).
A focused chip is read too, its label at AA over its state layer at
Material's 0.12, picked or not ("reads a focused receipt-or-statement chip's
label at AA with its state layer over the fill, picked or not, in the four
palettes"), and its focus indicator in its own text colour at 3:1, cut off by
nothing. axe now scores both labels as well, in each scheme, with the chips'
focus-indicator spans hidden for that pass alone, since with the spans shown
axe leaves both labels undecided (`bgOverlap`): `` `scores the
receipt-or-statement chips' labels for contrast with their focus-indicator
spans hidden in the ${scheme} scheme` ``
([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md),
[ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).

**A statement photo is refused rather than queued.** With *Statement* picked
and no connection, the statement door says cloud AI could not be reached
instead of storing the page. The drain reads every queued image as a
receipt — merging the line items of one purchase into a single transaction —
so a statement page through it would land a page of unrelated charges in the
ledger as one lumped row that no review step ever saw. Queueing one could
only be right once a queued image carried its own kind
([ADR 0142](ADR/0142-a-queued-receipt-lands-whole-or-says-what-it-dropped.md)).
The in-form **Scan Receipt** queues nothing either — as above, it keeps the
image on the form and tells you the scan needs a connection — and neither does
the multi-receipt re-read it offers, whose primary receipt the open form is
already holding.

The queue is one store per device rather than per account, so that stamp is
what keeps it honest — an item is only ever drained into the ledger of the
account that took the photo, and a drain that fires while someone else is
signed in leaves it alone rather than filing it in their ledger.
The share stash carries the same stamp for the same reason: a shared file is
surfaced only to the account that was signed in when it arrived, with a bounded
claim window for shares made signed out (see
[share-import.md](share-import.md)).
A share whose files were lost is said once even with an earlier one still
waiting, since the sign-in navigation that replaces its arrival carries its
flag ([share-import.md](share-import.md),
[ADR 0289](ADR/0289-a-lost-shares-flag-outlives-the-sign-in-navigation.md)).

The queue drains when the browser reports the connection back (`online`)
while *Auto-sync when online* is on, when that switch on the AI settings page
is turned on online with something waiting, and when you press **Sync Now**
beside it, and on nothing else. The switch is read as the event fires. With
it off, queued photos wait for **Sync Now**, which always drains, and the
sentences that promise a photo will be processed later add so
(`import.waitsForSyncNow`): *Auto-sync is off: press Sync Now in Settings →
AI Processing to process what is queued.* It follows the camera's offline
line, notice and error, the wizard's queued cards and error, and the AI
page's offline line; a record on Import History keeps its sentence as it was
([ADR 0279](ADR/0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md)).
No worker wakes it: the share-target worker has no `sync` handler, so the
background-sync tag the app once registered, and the `sync-offline-queue`
event it listened for, were never answered and are gone
([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)).
Draining is unattended by definition — a reconnect with no dialog
open and possibly nobody looking — so there is no review step: what the model
read goes straight into the ledger. They are ordinary transactions afterwards,
editable like any other.

**A drained refund is written as income.** The drain writes the type the
reader filed, on the device or through the cloud's `receiptParse`, and files
the category through the grader the camera's review rows pass through, so a
refund named for one of the goods lands on `other_income`. Pages, not the
launch, start the category listener, so a drain can run before the account's
categories have loaded; the grader then reads the shipped catalogue until they
have, rather than an empty list that shows no side for any id. The drain can
ask for a second look only after it has written the row, and does so in its
notice (below). The flag itself has no surface here, the grade is never
written, and the drain writes no success record, so its flags reach neither
Import History's counts nor analytics
([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md),
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
[ADR 0322](ADR/0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md)).

**A drain waits for its account's providers.** Before it opens its attempt
or hands the photo on, the drain asks the strategy whether the cloud providers
are up for the signed-in account (`AIStrategyService.cloudProvidersReady()`).
The providers come up in the strategy once per account and again on each
change of connectivity: the key read, then the provider SDK's import. The
wait joins that bring-up when the reconnect has started it, starts it when it
has not, and answers at once when the providers are already up. When the
account or the connection changes during the wait, it follows the newer
bring-up. A key saved on the AI settings page is a bring-up too: the page
saves through `AIStrategyService.applyProviderKey`, which makes the save the
bring-up a wait joins before its first await, waits for the write and for
the bring-up already in flight, and then brings the providers up on the
stored keys. Pressing **Sync Now** is what blurs a key field, so the drain
that press starts waits for the save its own blur began, rather than
answering off the bring-up before it. A reconnect during the save comes up
behind it, and another account's bring-up never waits on it. A bring-up
that a sign-out or a newer bring-up superseded makes no further arm call, so
the previous account's keys landing late cannot undo the answer the wait
gives for this one
([ADR 0179](ADR/0179-a-provider-arm-applies-only-if-nothing-superseded-it.md)).
Then four things send the entry back to pending with no error, so
no retry is spent: nobody signed in, another account signed in during the
wait, the device offline once it ends, or the page's Firestore client shut
down, which leaves nowhere to write the rows until a reload
([page-states.md](page-states.md#a-client-that-shut-down)). A wait that joined a key save goes
on at a sign-out or another account's sign-in even while the save's write is
still out, which the Firestore SDK keeps until that account is current again.
A pending entry is dispatched again by the queue's next drain, as above. A
bring-up whose own key read failed while the device was
online is read once more: the wait starts one more bring-up for the same
account and connectivity, and answers on it, whatever that read finds. That
is one fresh read per wait, shared by every wait on the same failed bring-up,
and none offline, where the reconnect's bring-up reads the keys. A wait that
moved on to a newer bring-up counts it as its fresh read, even a refused save
or a bring-up that joined the read still out, so those two answer with no
second read (see *Known gaps*). It goes by the bring-up's own outcome, not by
`ProviderKeyService.loadFailed()`, which opening Settings → AI clears without
bringing anything up. When the fresh read fails too, the wait still answers
and the drain goes on
([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)).
Before the drain waited for its providers, it waited for the key read alone,
so a keyed account's first drain after a cold offline start could reach the
cloud path before the providers were up, be filed *Connection problem* and
spend one of its three retries
([ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md)).

**Sync Now** stays enabled while a key is being saved: the press whose
mousedown blurs the key field is the press that has to reach the queue, and
the wait above is what makes it safe. It is disabled while a drain runs, and
the page refuses a second press that lands before that render, so a double
click starts one drain and reports it once. A write to the queue's own log
that the browser refuses costs that log entry alone: the drain goes on, and
**Sync Now** comes back when it ends.

What the page reports is what the press did, not how the receipts fared.
`syncQueue()` answers `{ sent, failed, brokeOff }`: the entries handed to the
reader, none of them read yet; the entries already out of tries, which no
drain sends; and whether a read or a write of the queue threw and ended the
sync part-way, with the two counts holding what it had done by then. Where
some of the entries out of tries have rows in the ledger, it adds `partly`,
how many of `failed` those are. On a page whose Firestore client has shut
down it marks nothing and adds `clientGone`, with `sent` 0; where the client
goes while it marks, the entries marked so far are handed over and come
straight back pending. It never rejects. One notice says it, an error unless *sent* stands alone, and up 2 s
more for each sentence past its first
([ADR 0292](ADR/0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md)).
The sentences are composed in one root service, `QueueSyncNoticeService`,
which has a door for each caller: `afterSyncNow` for the page and
`afterReconnect` for the queue ([ADR 0306](ADR/0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md)):

| The press | The notice | Up for |
|---|---|---|
| sent some | `aiPage.queueSent`, *Reading 3 queued receipts.*, info | 3 s |
| found some out of tries, none of their rows in the ledger | `aiPage.queueOutOfTries`, *2 queued receipts couldn't be imported after 3 tries. Scan them again.*, error | 7 s |
| found some out of tries with rows in the ledger | `aiPage.queuePartlyOutOfTries`, *1 queued receipt was partly imported and couldn't be finished after 3 tries. Check its transactions against the receipt and add what is missing.*, error, after the row above where both kinds were found | 7 s, 11 s after the row above |
| both | the two joined, in that order, error | 9 s |
| broke off with neither | `aiPage.queueSyncFailed`, *Failed to sync queue.*, error | 5 s |
| broke off after either or both | what it did, as above, then *Failed to sync queue.*, error | 7 s after sent, 9 s after out of tries, 11 s after both |
| the page's Firestore client has shut down | *This page lost its connection to your data. Reload to carry on.* (`insights.clientGoneTitle`, on a device `insights.clientGoneReopen`), error, after what it had found out of tries by then | 7 s, 11 s after one of those |
| none of these: a drain already running, no connection, nobody signed in, nothing queued | none | |

Turning *Auto-sync when online* on over a waiting queue runs the same method
and says the same. The receipts are handed over as the method's last act,
after its last write to the queue, those marked before a sync broke off
included, so the page's notice is up before any receipt can answer, and a
receipt's notice takes its place, never the other way about.

The two out-of-tries sentences are told apart by the `landed` count the
queue stores on an entry (below). *Scan them again* is true only of a
receipt of which nothing is in the ledger: a new scan is a new entry whose
rows get ids of their own, so for a receipt that half landed it would write
the landed rows a second time. In the table's last timed row each
out-of-tries sentence present adds its 4 s.

**A reconnect says what is out of tries, and that its sync broke off.** The
queue's `online` handler passes what its sync answered to `afterReconnect`,
which raises the out-of-tries and broke-off rows of the table above and never
the first: nobody asked for the sync, and each receipt it sent speaks for itself
when it is read. Nor does it raise the shut-down client's row, which the
shell's line already says. So a reconnect that only sent receipts says nothing, one
that met receipts out of tries says *1 queued receipt couldn't be imported
after 3 tries. Scan it again.* for 7 s, one that broke off says *Failed to
sync queue.* for 5 s, and one that did both says the two for 9 s, each as an
error. This is how a receipt whose last try the launch's sweep charged is
first heard of without a press. The notice is raised once the receipts are
handed over, on nothing but the sync's own answer, so it waits for no read.
It is not raised where the account signed in changed while the sync ran: the
counts were made for the account that left ([ADR 0306](ADR/0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md)).

A date the reader doubted is resolved on the drain's own rule — the same
`resolveImportDate` the review lanes use, run at the moment the row is written.
So such a row is dated the day the queue drained rather than a day nobody read,
while a date that was read cleanly keeps it. The mark that decision leaves
behind is dropped here: there is no review surface on this door to show it on,
and the notice does not say it either, nor a doubted amount.

A launch does not drain the queue by itself; what it does is sweep. Anything
left marked *processing* — a tab closed mid-receipt, an app swiped away, a
drain interrupted by the OS — is handed back as pending, at the cost of one of
its retries. Without the sweep such a row would stand as *being read* with
nothing reading it, no drain would take it up again, and the receipt would be
lost while its bytes sit in IndexedDB.

**A drain that runs twice over the same image does not import it twice.** Each
row is posted at an id derived from the queued image and the row's position in
what the model read, and a row whose id already holds a transaction is skipped
rather than rewritten. So a reclaimed receipt aims at exactly the documents its
first pass wrote: a replay does not duplicate them and does not discard an edit
you made to them in between. The count in the toast is what the receipt
produced, so a receipt that had already fully landed reports its rows again and
writes nothing. What the id takes from the image is a random seed, drawn when
the image is queued and stored with it, so the id is a digest that names
neither the image nor when it was queued: a shared row's household copy
carries it
([ADR 0173](ADR/0173-a-new-rows-id-is-an-opaque-digest-and-names-neither-its-rule-nor-its-scan.md)).
An image the earlier app queued has no seed, and its rows keep that app's
`{queue id}-{index}`, so a drain it left half done resumes at the documents it
wrote. The drain reads each entry once and takes the owner, the photo and the
seed off that one record, so the three cannot disagree. An entry whose record
is gone fails as *Image not found in queue*, and one another account owns, or
one met on a client that has shut down, goes back to pending without spending
a retry
([ADR 0174](ADR/0174-a-postings-digest-carries-a-salt-only-its-rule-holds-and-the-drain-reads-once.md)).
The owner is checked again after the provider wait above, for the account
that may have signed in while it ran.
One helper names those rows: `queueRowTxId`, in
`offline-queue.service.ts` beside the code that mints the queue id. The
drain's photo plan, its existence check and its write all take the id from
it, so none of them can aim at a different document from the others
([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md)).
The reasoning, and what is still not guaranteed, is
[ADR 0015](ADR/0015-reclaimed-receipts-replay-idempotently.md).

A row the ledger refuses for good no longer fails the image around it. A
figure below its currency's minor unit rounds to nothing and the amount guard
refuses it on every pass, so the drain counts it, steps over it and completes
the image: failing the whole photo for a row that can never land only keeps
the rows beside it out of the ledger too, receipt after receipt, until the
retries run out. Any other failure — the network, a contended write — still
fails the image, which goes back into the queue's retry budget: three
attempts, after which it is no longer dispatched, and a retry writes only the
rows that are missing. An image where nothing landed at all fails whatever
refused it, so a receipt that produced no transaction is never reported as
done. An item that has exhausted its retries stays in the queue, counted on
the AI settings page among those that couldn't be imported, which is what
**Clear Queue** is for.

**The card counts three states apart.** The figure over *pending items* on
the *Offline Queue* card is what waits (`waitingCount`). Under it, each only
while it is not zero, stand what the reader has now (`readingCount`,
`aiPage.queueBeingRead`: *2 being read*) and what failed (`failedCount`,
`aiPage.queueNotImported`: *1 couldn't be imported*). All three are set from
one read of the signed-in account's entries. `pendingCount` is waiting and
failed together, what a drain looks at, so it is what enables **Sync Now**
and the drain on a reconnect: a queue of failed entries alone can still be
sent, until their tries run out. **Clear Queue** is enabled by anything in
the queue, a receipt being read included, so one whose read hangs has a way
out
([ADR 0292](ADR/0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md)).
A button with nothing to do is held, not removed from the keyboard's path:
both carry `disabledInteractive`, so a press that leaves **Sync Now** with
nothing waiting, or **Clear Queue** with an empty queue, keeps focus on the
button, which then says `aria-disabled`. Material lets a press through to a
button held this way, so `syncQueue()` and `clearQueue()` each return first
when their button is held.

**A held button is described by the card.** While held, each names with
`aria-describedby` the card's lines that are drawn, in the order drawn: the
figure and its *pending items* label, two elements and two ids, then the
*being read*, *couldn't be imported* and closed-for-an-upgrade lines where
they stand. **Sync Now** adds the page's offline line while the device is
offline. **Clear Queue** never names that line, since being offline does not
hold it. **Sync Now** held by its own running sync, online, on a queue still
this tab's, names the figure, its label and the *being read* line alone: a
receipt out of tries is not why it waits. A button that can be pressed
carries no description. No sentence was written for a hold, and the ids are
numbered per page built, so two pages in one document do not share them
([ADR 0301](ADR/0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md)).
The counts are taken again whenever the signed-in account changes. The
queue's database usually opens before the session is restored, when the
counts belong to nobody, so after a reload the card read 0 over a failed
scan, with **Sync Now** and **Clear Queue** both disabled until something
else wrote to the queue.

**The drain asks whose receipt it was before it writes.** A read takes its
time, and the ledger writes for whoever is signed in when it is called. So
the owner is compared with the account signed in again once the read has
answered, before each row's check and each row's write (which is also its
photo's upload), before the bare rewrite of a row whose photo was refused,
after the last row before the `completed` mark, and before what the try did
is filed for the notice. Once the owner has gone, by a sign-out or another
account's sign-in, nothing more is asked or written: the entry goes back to `pending` with no notice and no
try spent, and no success or failure is filed for the attempt. Rows that
landed while the owner was still signed in stay in the owner's ledger, and
on the owner's next drain the receipt is read again and each of them is
found by its id and skipped. An owner who leaves after the last row and
before the mark therefore costs one more read. One who leaves while the
mark is being written keeps the mark and is told nothing. A read that throws
after its owner left is handed back as pending like one that answers, with
no try spent, no notice and no failure record. So is a receipt whose read
throws, or whose rows cannot be written, because the client shut down under
it, with the rows that had landed counted on the entry
([ADR 0301](ADR/0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md)).

**One notice says what a drain did.** The receipts one sync hands over are one
pass. Each is counted in as it is handed over, before anything is awaited, and
out as its try settles, and the notice is made when the last of them ends. A
second sync that hands receipts over while a pass is open joins it. The notice
says these parts, in this order, and only the ones there are:

| Part | Key | In en |
|---|---|---|
| the rows imported | `settings.transactionsImported` | *4 transactions imported.* |
| with rows the ledger refused | `settings.transactionsImportedPartial` | *2 transactions imported, 1 skipped.* |
| photos past the image limit | `import.importPhotosSkipped` | *The transactions were saved, but 2 receipt photos were not attached — image storage limit reached.* |
| photos whose upload was refused | `import.importPhotosFailed` | *The transactions were saved, but 1 receipt photo could not be uploaded. You can attach it from the transaction.* |
| photos whose only rows were skipped | `import.drainedPhotosNoRow` | *1 receipt photo was not attached, as its transaction was skipped.* |
| rows the reader doubted | `import.drainedRowsToCheck` | *2 rows need a second look.* |
| receipts that failed with tries left, nothing in | `import.drainedReceiptsStay` | *1 queued receipt couldn't be imported. It stays in the queue for another try.* |
| the same, partly in | `import.drainedReceiptsPartlyStay` | *1 queued receipt was partly imported and couldn't be finished. It stays in the queue for another try.* |
| both of those together | `import.drainedReceiptsUnfinishedStay` | *2 queued receipts couldn't be fully imported. They stay in the queue for another try.* |
| receipts out of tries, nothing in | `aiPage.queueOutOfTries` | *1 queued receipt couldn't be imported after 3 tries. Scan it again.* |
| receipts out of tries, partly in | `aiPage.queuePartlyOutOfTries` | *1 queued receipt was partly imported and couldn't be finished after 3 tries. Check its transactions against the receipt and add what is missing.* |

A receipt that landed counts every row it has in the ledger, an earlier
drain's among them; one that failed counts only the rows this pass wrote. The
skipped figure is rows alone. What is said of a receipt is how its last try in
the pass ended, so one that failed and then landed is said as landed
([ADR 0322](ADR/0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md)).

| What the pass did | Tone | Action |
|---|---|---|
| a receipt that failed is said | error | none |
| no failure said, a row needs a second look | info | **View** |
| no failure said and no row doubted, a row or a photo was left out | info | none |
| otherwise | success | none |

It stays up its tone's length and two seconds for each sentence past the
first: 5 s for an import with rows to check.

**A row needs a second look where the reader doubted it**: its type is flagged,
its amount is graded under the 0.7 bar, or its date could not be trusted and was
set to the moment of the drain. A row doubted in several ways is one row, and a
row the ledger refused is none. Every income row counts, since a reader's income
is always graded under the bar. *View* opens the first on
`/transactions?tx=`, for the account whose receipts they were and no other, and
when the form closes, focus goes to that row
([accessibility.md](accessibility.md)).

**A hung read holds the notice for 30 s at most.** At `DRAIN_NOTICE_CAP_MS`
what is in is said, and the pass takes no more receipts. What the rest come to
is said in a second notice when the last of them ends, or one more cap after
the first late result where one never does. A pass with nothing to say yet
says nothing at its cap.

**A replay asks again, a failing receipt does not.** A doubted row found
already in the ledger is counted again when its receipt lands, since the
failure before it had no *View*. While the receipt keeps failing, each of its
rows is asked about once, until the app is reloaded.

**A receipt that could not be imported says so**, on a reconnect as on a press,
whatever page is open, in the pass's one error notice. *Couldn't be imported*
and not *read*, because one path takes a read that found nothing, a read that
threw, and rows the ledger refused after a good read. It counts as out of tries
on the failure that spends the last of the three (`MAX_RETRY_COUNT`, against
the count the entry held before the try). It is counted only when the failed
mark landed, so not for an entry **Clear Queue** took while it was being read,
nor for one handed back as pending, which has failed at nothing. Where Clear
Queue has emptied the queue by the time the notice is made, nothing is said to
stay in it. And it is said only to the receipt's owner: each account's receipts
are tallied apart, and only the tally of the account signed in when the notice
is made is said. A read that ends after its owner left, with rows, with none or
by throwing, is handed back as pending instead, as above
([ADR 0292](ADR/0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md),
[ADR 0322](ADR/0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md)).

**A receipt that half landed is told apart from one with nothing in.** The
drain keeps the count of the receipt's rows in the ledger as each one lands
or is found there, the rows an earlier try wrote among them. A try counts
only once it reaches the ledger, so the count is also written to the queue
entry, as `landed`, with the `failed` mark and with a hand-back made after
rows landed; the entry keeps the larger of what it held and what it is
handed. A try whose read threw or found nothing counts none itself and
stands on the stored count, so a receipt whose first try landed two rows
and whose last two failed at the read is still said to be partly in. The
larger of the two counts, above zero, chooses the *partly imported* sentence;
the number of its rows is not said. *Couldn't be finished* covers both ways of
getting here: a row the ledger did not take after others landed, and a
`completed` mark that threw after every row landed. Out of tries, that sentence
does not say *Scan it again*, as the plain one does: a new scan is a new queue
entry whose rows get ids of their own, so it would write the landed rows a
second time. The next try of the same entry writes only what is missing, and
its notice then counts every row
([ADR 0306](ADR/0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md)).

**A hand-back that throws spends no try.** Every return of an entry to
`pending` goes through one helper in the drain. Where that write to the
queue throws, the throw is logged and goes no further: the entry is not
marked `failed`, no try is charged, nothing is said, and no rejection is
left unhandled, though the drain is started without being awaited. The
entry then stands as *being read* until the next launch sweeps it back,
which does charge it one. A `failed` mark whose own write throws is logged
the same way, and says nothing, since the entry did not move. A mark that
was written answers true whatever follows it: the recount of the badge
after the write is caught and logged inside `updateImageStatus`, so its
throw is not taken for a mark that was not written and the receipt is still
counted in the notice.

**A failure with no message is charged a try like any other.**
`updateImageStatus` charges a try for every write that is handed a reason,
an empty one included, and stores an empty one as `Unknown error`; the
drain itself names an error whose message is empty before it hands it over.
Only a write with no reason at all, a hand-over or a hand-back, charges
none ([ADR 0306](ADR/0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md)).

**A queued receipt keeps its photo.** The drain plans the attachment the way
the wizard does, over the rows the reader produced and through the same
planner, and the image lands on the row the plan names — uploaded at that
row's own id, so a replay re-uploads the identical bytes into the slot the
first pass opened rather than a second one. A plan belongs to a row by what
the reader said about the photo, but a refusal is only known at the write: if
the row the plan names is the one the ledger refuses, the photo moves to the
next row of the same receipt that was given none. A plan no row consumed is
said in the drain's notice as a photo not attached because its transaction was
skipped, beside the ones a quota or an upload refused.

**A queue closed for an upgrade says so.** When another tab opens a newer
database version this tab closes its handle and cannot reopen at the old one,
and every read and write after that would otherwise no-op in silence. The AI
settings page carries the note *The queue was closed so another tab could
update it. Reload this page to see it again.* beside the queue figures and
holds **Sync Now** and **Clear Queue** while it stands. A status write is no
longer swallowed either: recording an outcome answers whether it was written,
and the queue names the image and the status it dropped, with the drain's
warning beside it.

## What still bounds coverage

- **The configured model.** This is the intended limit and the only one.
- **The answer budget**, for a receipt long enough to outgrow it. The budget
  scales with the number of photos and stops at a ceiling chosen to sit under
  what the configured vision models are assumed to accept, so a receipt long
  enough still comes back short — with the rows it did read, and a notice
  saying so, rather than as a failure.
- **Vision's supported languages**, on the on-device path only. Queried at
  runtime, not assumed.
- **Connectivity**, for the cloud path. Images captured offline are queued
  instead — see *Offline capture and the queue* above.
- **The receipt image quota**, which is a tier limit rather than a technical one.
- **The PDF page cap.** A bank PDF is read to its fifteenth page and no
  further. The review step says how many pages of how many were read, so the
  missing rows are known to be missing, but they are not read.
- **The 2 MB ceiling on a stored image**, which the app now meets by compressing
  rather than by refusing: a photo is redrawn at 2000px on its longest edge and
  re-encoded only as far as it must be. An image the browser cannot decode at
  all is the one case that still cannot be stored.
- **The on-device reader itself suggests no tags.** It reports a printed
  location like the cloud readers do and proposes no tags of its own. That
  bounds coverage only when no cloud provider is configured: the tag ladder
  runs after whichever engine read the receipt, so memory answers either way
  and the model rung asks whatever cloud key is set up — a receipt read
  on-device still gets suggested tags when there is one.
- **A receipt queued across several pages drains as one transaction per
  page.** Each page is stored as its own queue row and the drain reads them
  one at a time, so a long receipt photographed in three parts arrives as
  three transactions to be merged by hand. The camera dialog has always
  worked this way; the wizard, where a multi-page batch is the ordinary case,
  now reaches the same queue.
- **A drained row does not pass back through review.** The same photos
  imported with a connection get the review card — the field corrections, the
  date question, the duplicate verdict — while a capture kept offline is
  written unattended and corrected in the ledger afterwards, like any other
  transaction. Of what the reader doubted, the drain's notice says how many rows
  want a second look and opens the first. It does not say which field was
  doubted, or mark the other rows.
- **A drain can say two notices, and either ends an *Undo*.** A receipt still
  being read after 30 s is said in a notice after the first. A drain's notice
  also takes the place of a waiting delete's *Undo*, which makes that delete
  real
  ([ADR 0292](ADR/0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md)).
  Where a receipt failed the notice has no *View*, so its rows to check are
  only counted until the receipt lands
  ([ADR 0322](ADR/0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md)).
- **The drain's skipped figure is a count, not a list.** The notice says how
  many rows were skipped and how many photos did not attach and why, never
  which, and it is not replay-stable: a later pass cannot see a photo an
  earlier pass dropped, so it says one fewer than the first did.
- **A refund a cloud model calls a purchase lands as a purchase.** Every receipt
  prompt asks which way the money moved, but the cloud has one reader: nothing
  reads the paper behind its answer, and a purchase carries no type grade, so
  nothing flags it. A purchase receipt with a refund line inside nets to a
  purchase the same way. Two keyed runs of the default Gemini vision model read
  the model probe's two dollar refund slips as `income` at the printed magnitude
  (`docs/model-probe/baseline.json`); no OpenAI or Claude model has read them,
  and the specs and the browser runs answer from the page. The reviewer flips
  such a row on the card, or the user in the form or the ledger.
- **The device's reading has its own limits.** Some readings are flagged, wrong
  or not: a priced line that prints no sign, or prints it after the price
  (`Milk 1 3.25`, `Brot 1 2,10 €`), which reads as a date and, alone, as no
  amount; a total printed bare beside a smaller figure with a word between them,
  or after its line's money (`Total 1280 Tax ¥116`, `内税 ¥72 合計 980`), which
  reads the smaller figure, or the largest other one; a total printed inside
  labelled parentheses beside smaller figures (`(税込¥1,298)`), or after a
  parenthesis that never closes (`Total (incl. tax $12.50`), which reads the
  largest other figure and asks about the type as well; a refund slip whose
  total is a labelled aside (`(Total $64.79)`, `(16,04 Euro)`), which reads as a
  purchase with its type asked about; a refund whose round total, printed
  negative inside labelled parentheses or in accounting ones, loses to an item
  printed with no minus (`Latte ¥3,183` and `Bento ¥4,887` over
  `(Refund -¥8,070)`), which reads the item as the total of a cash receipt, its
  amount flagged and its type asked about; a total over its tax in accounting
  parentheses and its net (`Summe 16,04 €`, `MwSt (2,56 €)`, `Netto 13,48 €`),
  which reads the net, the tax taken for a discount, as a tax with the receipt's
  code or a space in its parentheses does (`MwSt (2,56 EUR)`); a gift card taken
  off under a total (`Total $5.90`, `Gift card -$1.50`, `Card $4.40`), which reads
  what the card paid; a discount in accounting
  parentheses that equals the total (`Discount (69,95 €)` over `Total 69,95 €`),
  which reads the total and asks about the type as well; a right total over a
  larger figure written like money with no mark (`Points balance 1,847`), which
  is asked about, and a balance that happens to be the total and an item added
  up, which is read in the total's place; a total printed with no mark that
  nothing adds up to (`Total 45.00` under `Bagel $4.50 x2`), which reads the
  marked figure; a count or a size on a priced line of a refund's own value
  (`Pack of 12 -$12.00`), or a time on the total's own line that repeats it
  (`14:14 TOTAL -$14.00`, `10:14:26 TOTAL -$14.00`), which copies the total and
  leaves the refund a purchase graded 0.3; a time on a receipt that prints no
  currency mark (`10:15:26` over `Total 5`), one part of which reads as the
  amount, 26; a time whose colons are fullwidth (`10：15：26`) or followed by a
  space, which the clock rule does not know, so that on a total's line a part
  larger than the total flags a right one as a count would, and leaves a refund
  a purchase graded 0.3; a date whose own marks are colons (`2026:01:15`), which
  is not read, so the row is dated today and asked about; on the model lane, a
  purchase the model totals right under a larger figure in accounting
  parentheses, its amount flagged and its type asked about; a bare number
  printed above a round total with a later figure that completes the sum
  (`Table 12` over `Total $20.00` and `Tip $8.00`, or over a bare `Guests 8`), or a
  number behind a bullet that does (`·12` after `Total $20.00` and `Tax $8.00`),
  which reads the bare number, on a refund too (`Reg 4`, `Total -$20.00`,
  `Store 16`), its type asked about; a tax above a total whose redeemed points
  leave a balance under it, which reads the balance; a bare total after a tax in
  labelled parentheses whose items are not all printed (`Tip $4.00` over
  `Total (Tax $3.68) 46`), which reads the tip; a bill split over two equal card
  lines whose total stands in parentheses with the receipt's code
  (`Menu 52,00 EUR` over `Total (52,00 EUR)` and `CB 26,00 EUR` twice), which
  reads the half; a regular price or another figure in parentheses with the
  receipt's code (`Statt (15,00 EUR)`), whose type is asked about, though where it
  outranks the total it is read in its place with no flag on the amount;
  and a count that is the total plus a price (`Item 13 $1.00` over
  `Total $12.00`), which reads the total. Others are read silently — a wrong
  amount with no flag on it, a refund filed as a plain purchase, or a purchase
  filed as income with only its type asked about, as every device reading of
  income is: a minus Vision did not read, a minus glued to kana or to a Hebrew
  prefix of one letter, a Hebrew maqaf in the minus's place, a minus after an
  Arabic vowel mark and one before the receipt's code (`Total -EUR 16.04`), which
  leave a refund a plain purchase; a refund in parentheses with two spaces before
  the sign, or with a space against them and neither a sign nor the code inside,
  which is a plain purchase too; a refund total grouped with plain spaces in
  parentheses that prints any other money beside it: its items (`Coat 734,56 €`
  and `Boots 500,00 €` over `Total (1 234,56 €)`), which reads the dearest item,
  its tax or a unit price (`Summe (1 190,00 €)` over `MwSt 190,00 €`), which reads
  that, or items that come to less, which reads its last groups, so #700 stays
  open; a discount grouped the same way (`Rabatt (1 000,00 €)`), which reads the
  item; a count of one and its price printed so with no other money
  (`Hotel (1 250,00 €)`), read as a credit of 1,250; a minus an invisible
  direction mark parts from its label or its sign; a refund whose bare total
  stands after a labelled tax over cash printed twice, under a subtotal in
  parentheses with a space against them, which reads the cash, flagged, with
  its type not asked;
  a refund's bare total with a minus under a signed tax (`Tax $5.67` over
  `Total -56.72`), which reads the tax; a lone price a dash joins to a Han item,
  or a
  size glued to a Han word (`卓-55 ¥12`), read as a credit; one in parentheses
  whose sign OCR put on another line than its figure, which reads as a purchase
  with its amount flagged and its type not, or, over items printed negative, as
  a refund of the largest item; a restated or labelled figure in parentheses, or
  one whose label stands outside them (`Was ($79.99)`, `Statt (15,00 €)`) or is
  a word that is also a currency code glued to its sign (`(ALL$15.00)`,
  `(ALL$ 15.00)`), that outranks the total and reads as a credit, and a saving
  larger than the total, printed negative, which reads as a credit, or with no
  mark, which reads as the total; a saving printed with no mark of its own that
  takes the total under a priced item (`You saved $1.00`), which reads the item;
  a points line on a receipt that prints no currency sign, read as a credit; a
  reference number glued to a Han label (`伝票-1234`) where it wins the amount
  from the plain numbers, read as a credit; an aside whose parentheses OCR
  printed as brackets, or a regular price printed with no parentheses
  (`Reg. Price $15.00`); a total printed bare before a smaller figure with
  nothing, or only marks or a percent figure, between them, over its tax printed
  again (`Total 12 $0.96` or `Total 12 = $0.96` over `Tax $0.96`), which reads
  the smaller figure; any of the bare-total shapes with the total split onto a
  line of its own; a total printed as a bare whole number beside signed lines
  (`合計 3点 980` over `内税 ¥72`), which reads a signed figure; the cash where an
  item equals the change, or where the cash is printed above the total; a
  currency sign spaced from two bare figures on a receipt of
  one priced line, or split from them onto lines of its own, which reads both as
  money (`Item 24 $ 5` reads 24), and, split, a price parted from its sign or
  its code onto a line of its own, which reads the count left beside the sign; a
  date whose year wrapped with no mark beside the break (`28.09` over `26`),
  whose day and month read as money; a date glued after a currency sign
  (`€15.01.26`), which is not read, and which, day first with dots, reads as one
  figure of money (1501.26); a run that only looks like a date and holds a whole
  price before the sign after it, with no parenthesis (`Summe 2 12,10 €`) or with
  its items over it, or a tax or any other price under it (`Summe (2) 12,10 €`
  over `MwSt 1,93 €`), which reads another figure; and a two-digit-year date printed
  year first whose day-first reading is a day that has been (`26.10.15`), which
  is read day first, under the bar. On the model lane, a model that
  reads the same wrong figure as the parser is lifted to 0.8 where the parser
  read it at 0.8, or where the cash-tendered sum picked it; on a receipt that
  prints a currency code and no sign, a model that shares the parser's weak pick
  is lifted the same way, though one that differs from it is now disputed; and
  on a receipt that prints no currency at all a model total is still graded on
  its own.
  [ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md),
  [ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
  [ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md),
  [ADR 0188](ADR/0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md),
  [ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)
  [ADR 0286](ADR/0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md),
  [ADR 0324](ADR/0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md),
  [ADR 0325](ADR/0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)
  and
  [ADR 0326](ADR/0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md)
  list them, with the evidence for keeping each reading. A flag for the bare
  whole-number total was measured and not taken: it also flags the store number
  over a total that reads right, and #701 holds the question.
- **The Japanese test receipt's card has not been read again on the device.** `jp`
  of the [model probe](model-probe/README.md) prints 合計 ¥538 over 現金 ¥1,000 and
  お釣り ¥462, and its card read -¥1,000 on the simulator, with no flag on the
  amount, on 27 November and on 25 and 26 December 2026. Vision
  returns the picture's price column apart from its labels, after every other
  line, with a middle dot where each of the column's six yen signs is printed,
  so the total is `·538`, on the text's last line. From that text the parser now
  reads 538, flagged as cash tendered, where it read 1,000. No build that
  carries the rule has scanned the picture. The
  simulator reports Apple's on-device model available and the model fails to
  generate, so every scan of this picture whose lane was read was structured by
  the regex lane, and how the model lane reads it is not known. The text stands
  in [ADR 0287](ADR/0287-what-the-device-reads-from-the-japanese-receipt.md)
  and in the parser's spec, the rule in
  [ADR 0326](ADR/0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md),
  and #604 stays open for the card.
- **Auto-sync turned in one tab reaches another at that tab's next load,**
  since each tab reads the preferences as it opens
  ([ADR 0279](ADR/0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md)).
- **A connection found by the app's own probe drains nothing.** It fires no
  `online` event ([pwa.md](pwa.md)), so the photos wait for the next event,
  for **Sync Now**, with the switch on or off, or for the switch being turned
  on.
- **Queueing an image while the queue is closed still fails outright.** The
  status writes a drain makes now report whether they landed, but an image
  captured after another tab has taken the database to a newer version is met
  as an ordinary could-not-store failure rather than as the closed-queue state
  the AI settings page names; the page has to be reloaded first.
- **An old record of an import that failed outright says less than it
  could.** Import History reads it in the reader's language, but a record
  written before the refusal's code was kept holds only the message, and a
  rules refusal's text never names its code. So *Missing or insufficient
  permissions.* on such a record reads as the could-not-finish sentence
  rather than the connection one
  ([ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md)).
- **A drain whose key read fails twice still says *Connection problem*.**
  The drain waits for the account's providers, whose bring-up reads the
  keys first, and reads them once more when that read failed online, so it
  is filed as a connection failure only when the fresh read fails too. A
  wait that moved on to a save whose write was refused, or to a bring-up
  started while the account's read was still out, which joins that read,
  counts it as its fresh read and is filed after the one failed read.
  Nothing then says whether a key is set, so the record carries the
  sentence that names both causes, even on a device with no key. It never
  claims no provider on a device that has one. And only the drain's wait
  reads again: a search or a scan finds the providers the failed bring-up
  left down, until the account or the connection changes or a drain's fresh
  read brings them up
  ([ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md),
  [ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)).
- **A key saved offline holds a drain's wait until the device reconnects.**
  The save waits for its write's acknowledgement, which offline waits for
  the server, and a drain whose wait joined the save stays *processing*
  until then, or until the account signs out or another account signs in,
  which ends the save's hold at once. A reload in that window sweeps the
  entry back to pending at the next launch, at the cost of one retry, as the
  next entry says
  ([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)).
- **A drain killed while it waits spends a retry.** The entry is marked
  *processing* while the drain waits for the providers, and the wait has no
  time limit. A tab closed or an app swiped away then is swept back to
  pending at the next launch at the cost of one retry, as any interrupted
  drain is.

If a receipt fails for any other reason, that is a bug rather than a
limitation. Diagnosing one starts on the Import History page: the failed
record says which door, which engine (and whether it fell back), which
provider, how long it took and what class of error it was. The same facts
reach GA4 as `receipt_import` dimensions, so a regression in one provider or
one engine is visible as a rate rather than as a pile of support messages.
Why the facts are produced at the strategy chokepoint and reported through one
handle per attempt, why a failed attempt is an Import History record rather
than a collection of its own, and why the queue's drain writes a record but
sends no event, is in
[ADR 0065](ADR/0065-an-attempt-is-recorded-where-it-runs.md).
