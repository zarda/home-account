# 324. A refund mark that purchases print too asks about the type, and digits grouped inside accounting parentheses read whole

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #700, #464, #695

Reference documentation lives in [../receipt-import.md](../receipt-import.md)
and [../testing.md](../testing.md).

#700 lists the refund prints the device's text parser still filed as
spending, at a confident amount, with nothing asked about the type. They are
read now, in two ways. Where the mark was one the parser already took for a
credit and something else stood in its way, the refund is filed as income,
graded under the review bar as every credit is: digits grouped with a plain
space inside accounting parentheses, and a minus beside the invisible marks
of right-to-left text. Where purchases print the same mark, the row stays an
expense and its type is asked about: a minus glued to a Thai, Devanagari,
Hebrew or Arabic label, the receipt's own currency code inside the
parentheses, a space against either parenthesis, and a round refund total that
loses to an item.

The second group was first written as credits, and each rule passed the
harness that way. The harness then held no purchase that prints the same
marks. With those purchases added as classes, the same rules turned 88,180
right readings into silent misreadings over the four runs. The rules were
narrowed until none did.

Supersedes, on measurement, a rejection of
[0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md). It turned down
"**Anything wider than one character.** A space against either parenthesis,
two spaces, the receipt's currency code in place of a sign", and gave the
reason: "None was measured; each is pinned as it reads." The space and the
code are measured here, and each asks about the type. Two spaces were not
measured, and still read as 0286 left them.

Closes a gap of [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md): the two readings it left held by no case, a
sign wrapped onto the next line and a split `(ALL$ 15.00)`, have their pins.
Both still read as they did.

Narrows two more gaps of [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md), the prints around the parentheses and
the refund whose round total loses to an item, and the second of them in
[0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md). That refund's amount is still the item's and still flagged; its
type, graded 0 before, is asked about now. Narrows a gap of
[0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md), the minus glued to an uncased label, by four scripts.

Amends [0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md): a mark on the figure may now be a doubtful one, which
asks and files nothing. Its rule that a credit is read off the figure and off
no word stands.

Applies [0008](0008-universal-receipt-language-support.md).

## Context

A credit is read off the figure itself
([0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)): a minus or a triangle before it, or accounting parentheses
around it. The regex lane files a credit as income at 0.5, under the review
bar of 0.7, so the card asks. A debit has no type grade, and the card asks
nothing. A refund whose print the parser does not know is therefore an expense
that nobody is asked about, which is #464's title.

Two halves of the parser decide it, both in
`src/app/core/services/receipt-text-parser.ts`: what stands before a minus,
and what may stand inside the parentheses.

- **What stands before a minus.** A minus counts after a space, a colon, an
  equals sign, an opening parenthesis, and a Han or Hangul character
  ([0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)). Any other letter before it makes it a hyphen.
  `รวม-฿500.00` is a total in Thai, and read as a purchase.
- **What stands inside the parentheses.** A sign, glued or one space off, and
  the figure ([0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)). `(16.04 EUR)`, `( 16,04 € )` and
  `(1 234,56 €)` read as purchases, the last of them as 234.56.
- **A pick that is not the refund's.** `REFUND / Tea -¥3,587 / Latte ¥4,638 /
  (¥8,225)` reads 4,638: the cash-tendered rule takes the round total for cash.
  The amount was flagged and the type was not.

The rule every change to this parser is held to is that no receipt may newly
read silently ([0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)). The harness judges that against the receipts it
prints, so a rule passes when its refund is generated and its purchase is not.

## Decision

A mark is now *clear* or *doubtful*. A clear mark on the figure that was read
makes a credit at 0.5, as before. A doubtful one leaves the row a debit and
grades the type 0.3, the grade a card line that repeats a refund already had.
Where the same figure is printed twice, one copy with a clear mark is enough
for the credit.

A doubtful mark still says that the figure is printed negative where that
matters to the amount. A discount printed `ส่วนลด-฿10.00` comes off the total
it leaves.

### A minus glued to a label asks, in four scripts

A minus glued to a Thai, Devanagari or Arabic letter, or to a Hebrew one, is a
doubtful mark. It counts only where the figure shows it is money: a currency
sign touches the figure, or it has two decimals. A digit of those scripts is
no label.

`รวม-฿500.00` is a refund's total and `กาแฟ-฿45.00` is a coffee, and nothing
but the word tells them apart, which the parser never reads
([0008](0008-universal-receipt-language-support.md)). The Han and Hangul rule of 0185 has the same purchase and
files it as a credit. It is left as it was and is listed under Known gaps.

A Hebrew letter counts only after another Hebrew letter or a quotation mark.
A prefix of one letter is written with a hyphen before a figure, as in
`ב-₪45.00`, *for ₪45.00*, so a minus after one is no mark at all.

Held by `receipt-text-parser.spec.ts`:

- *reads a minus glued to a Thai, Devanagari, Hebrew or Arabic label as a
  mark that asks about the type*;
- *asks about a lone price a dash joins to a Thai, Devanagari, Hebrew or
  Arabic item where no total is printed*;
- *asks about the type where a dash joins an item to a price its total
  repeats, in Thai as in Han*;
- *leaves a whole number glued to a word a count beside the price on its
  line: a size, the digits of a card, a queue number*;
- *reads no refund and asks no question where a Hebrew prefix of one letter
  is joined to a figure by a hyphen*;
- *takes no digit of a Thai, Devanagari or Persian number for the word a
  minus is glued to*;
- *takes a discount printed with a minus glued to a Thai label off the total
  it leaves*;
- *reads a total a dash joins to its label with no sign under signed items,
  graded and asked about*.

### The receipt's own code in parentheses asks

`(16.04 EUR)`, `(EUR 16.04)`, `(16.04EUR)` and `($16.04 USD)` are doubtful
marks where the code is the currency the receipt is read in. Another
currency's code is a conversion printed beside the total, and a word that is
no code is a label. Neither is a mark.

The purchase that prints this is one whose own total stands in parentheses,
`Total (USD 64.79)`, or whose card line repeats its total that way. No
position tells either from a refund.

Held by `receipt-text-parser.spec.ts`:

- *reads parentheses around a figure and the receipt's own currency code as a
  mark that asks about the type*;
- *keeps a purchase a purchase beside another currency's code in parentheses,
  or a word that is no code*;
- *asks about the type of a purchase whose card line repeats its total in
  parentheses with the receipt's code*;
- *asks about the type of a purchase whose own total stands in parentheses
  with the receipt's code or with a space inside, which a refund prints the
  same*;
- *grades a second currency in parentheses under a total whose own mark is no
  sign, and asks about the type*.

### A space against a parenthesis asks, where a sign is inside

One white space against either parenthesis, or both, is a doubtful mark where
a currency sign stands inside: `( 16,04 € )`, `(16,04 € )`, `( $16.04 )`. With
no sign inside there is no mark: `( 2 )` is a count and `( 16.04 )` a figure
set apart. A sign glued to the figure or one space from it, with nothing
against the parentheses, stays the clear mark of 0286.

Held by `receipt-text-parser.spec.ts`: *reads accounting parentheses with a
space against either of them as a mark that asks about the type where a sign
is inside*, and *reads no credit from a figure set apart by spaces in
parentheses with no sign inside*.

### Digits grouped with a plain space read whole inside accounting parentheses

`(1 234,56 €)` reads 1,234.56 and files the credit. Where a code or a space
stands inside as well, the figure is read whole and the type is asked. A plain
space groups digits nowhere else: outside parentheses it parts a count from a
price, `2 150`, and [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md) read it so.

The parentheses part a count from a price too, `Tea (2 150 JPY) 300`, and hold
figures larger than the total that are no total. So the whole reading is taken
only where the figures printed outside the parentheses allow it. The reading
was narrowed four times, each time by a print the last one got wrong:

- **Digits with neither a sign, a code nor cents stay apart.** `(2 500)` is a
  count and a price, or two counts.
- **A larger figure of money printed with no minus outside the parentheses
  keeps them apart**, as the whole figure is then no total: `(2 150 JPY)` under
  a total of 300 is a count and a price.
- **The outside figures need no currency mark to be compared**, since an
  item's line often prints none.
- **Items that come to the figure make it the total**, wherever they stand. A
  refund whose items share its line lost its total to the rule before.
- **A figure larger than a printed total its items come to is not the total.**
  A balance, `Balance (1 234,56 €)`, a regular price, another currency's
  amount and a count with its price all stand beside a total that accounts for
  the receipt without them.

Held by `receipt-text-parser.spec.ts`:

- *reads a figure grouped with plain spaces whole, as a credit, where
  accounting parentheses hold it*;
- *keeps digits and spaces apart in parentheses that hold a mark, a word, or
  neither a sign nor cents*;
- *keeps a count and a price of three digits apart where only a space parts
  them in parentheses and the total is smaller*;
- *keeps a count and a price of three digits apart where the receipt prints
  its other money with no mark, the item's line or a dearer one*;
- *reads a figure grouped with plain spaces whole where the items printed
  before it, marked or not, come to it*;
- *reads the total beside a larger figure grouped with plain spaces in
  parentheses: a balance, a regular price, another currency, or a count and
  its price*.

### A round refund total that loses to an item asks

Where the cash-tendered rule reads past a figure printed negative, the type is
graded 0.3 if nothing else asks. The amount is still the item's, at 0.6: which
of the two is the refund has no typography to read. Before, the row was an
expense of the wrong amount whose type nobody doubted.

A purchase prints its cash negative too, `Total $43.10 / Cash -$50.00 /
Change $6.90`. It reads 43.10 as before and is asked about its type, the cost.
Reading that receipt found another: with a round total the cash itself was
read, at 0.8 and as a refund. The cash now gives way there as well, unless the
receipt prints it negative a second time.

Held by `receipt-text-parser.spec.ts`:

- *asks about the type where the cash-tendered rule reads an item in place of
  a refund's round total, the amount still wrong and flagged*;
- *asks about the type of a purchase whose cash is printed negative, the
  cost*;
- *reads the total before a round cash printed negative and its change after
  it, the total round or not, and asks about the type*;
- *reads the total before a round cash a dash joins to its label, and asks
  about the type*;
- *reads an item in place of a round refund total printed between two items
  that come to it, graded and asked about, the cost*.

### The marks that set the direction of a text are no print

Right-to-left text can carry characters that set its direction and print
nothing. One between a label and its minus, or between a minus and its sign,
hid the mark: `סה"כ -₪500.00`, with a space before the minus, read as a
purchase where such a character stood between. They are taken out of the text
before anything is read, so the total reads as it does without them.

Held by `receipt-text-parser.spec.ts`: *reads a mark past the invisible marks
that set the direction of a right-to-left text*.

### Where the lane is held

`native-receipt.service.spec.ts` reads the prints through the regex lane, as
the row a reader gets:

- *keeps a refund slip whose total prints ${print}, as a purchase prints its
  own, an expense whose type is asked about*, for the glued minus, the code
  and the space;
- *files a refund slip whose total prints ${print} as income, graded for
  review*, for digits grouped with a plain space in accounting parentheses;
- *keeps a refund whose round total loses to an item an expense whose type is
  asked about*.

`receipt-text-parser.battery.spec.ts` holds rows C197 to C222, each in both
layouts, with the rows left silent named: C219 and C220, the two kana labels.

## The score tables

Every count is from `scripts/measure-receipt-parser.mjs`, seed 20261114, 3,000
receipts a class, read joined and split. Each pair was run four times, in New
York and in Tokyo, month first and day first. The class rows are the same in
all four, so a total of the four runs counts each receipt four times, and once
a layout. The commits a run
prints are of the branch the rules were written on; this branch holds the same
parser and the same script under other commit numbers.

**Before these rules and after them all**, 165bc7d7 against 347e7fa6. The
second commit also holds the rules of [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md) and [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md).
Receipts read silently, joined and then split:

| Class | Before | After |
|---|---|---|
| a refund, its minus glued to a label in one of the four scripts | 2,660 / 2,660 | 0 / 0 |
| the same, glued on every line | 3,000 / 3,000 | 0 / 0 |
| a refund, the code in the parentheses | 2,463 / 2,468 | 0 / 745 |
| a refund, a space against the parentheses | 2,449 / 2,449 | 0 / 491 |
| a refund, plain-space grouping | 2,514 / 2,514 | 0 / 596 |
| a refund, its round total losing to an item | 3,000 / 3,000 | 0 / 0 |
| a refund whose total is a labelled aside | 16 / 16 | 0 / 0 |
| a purchase, a discount glued to its label | 548 / 548 | 217 / 217 |
| a purchase, a code in the parentheses | 945 / 945 | 654 / 654 |
| a purchase, a space against the parentheses | 334 / 334 | 44 / 92 |
| a purchase, plain-space grouping | 493 / 493 | 12 / 123 |
| a purchase whose cash is printed negative | 1,034 / 1,034 | 48 / 48 |
| a purchase whose total a dash joins to its label | 90 / 90 | 34 / 34 |

What is left split is a sign or a code parted from its figure by the layout.
In all four runs 21 receipts newly read silently, and none of them had read
right.

What is asked is the price. Of 3,000 each: a lone item a dash joins to its
price, all of them in each of the four scripts; a total or a cash joined the
same way, 2,888 and 3,000; a purchase whose total stands in parentheses, 3,000
joined and 1,919 split; another figure in parentheses, 1,952 and 1,618, of
which 698 and 415 that had read the right amount now read a wrong one under a
flag. In the six mixed sets of 40,000, between 4,548 and 4,666 joined and
4,261 and 4,370 split are newly asked about their type. In the fixed set,
which prints none of these shapes, two are.

**The rules as first written**, each of the marks a credit, 165bc7d7 against
6c6fe449, over the same classes: 90,780 receipts newly silent in the four
runs, 88,180 of which had read right. By class, joined:

| A purchase that prints the mark | Silent before | Silent after | Of them right before |
|---|---|---|---|
| a lone item a dash joins to its price, each of four scripts | 0 | 3,000 | 3,000 |
| each line joined to its price by a dash, and numbered | 0 | 2,974 | 2,973 |
| a total a dash joins to its label | 90 | 2,517 | 2,181 |
| a total in parentheses, with a code or a space | 2 | 2,389 | 1,993 |
| a price after a Hebrew prefix of one letter | 0 | 1,746 | 1,745 |
| cash a dash joins to its label | 105 | 1,612 | 1,507 |
| a balance or a price grouped beside the total | 688 | 1,384 | 681 |
| another figure in parentheses | 988 | 1,534 | 546 |

**One rule at a time**, before those classes stood in the script. Newly silent
receipts over four runs, none of them right before: the glued minus 428, the
code 56, the space 40, the grouping 66, the round total 0. These are the
counts that passed the rules as credits, and they are why a passing count is
not quoted here without the purchases that print the same.

## What was rejected

- **Filing the glued minus, the code and the space as credits.** The second
  table. A refund filed as spending with nobody asked and a purchase filed as
  income are the same fault, and the second was the larger.
- **Leaving those prints unread, now that they only ask.** A refund slip in
  one of them read silently in 2,449 to 3,000 of 3,000. The question is
  put on the review card, where the reader answers it.
- **Taking a minus after a kana label.** Text recognition hands the katakana
  long-vowel mark back as a hyphen, so `コーヒー¥480` comes back as
  `コーヒ-¥480`. Tried in the working tree and discarded, four runs over the
  classes alone: with katakana 1,722 receipts newly silent, 1,482 right
  before; with hiragana 640, 566 right before. A refund with a kana label
  would have gone from 2,436 of 3,000 silent to none, in either script.
- **Taking a space against the parentheses with no sign inside.** Measured
  over the classes alone: 2 newly silent, neither right before, and the fixed
  set's silent receipts down from 2,688 to 2,608 joined and 4,396 to 4,376
  split. It passed and was not taken. `( 2 )` and `( 16.04 )` are figures set
  apart by spaces, and the harness prints no purchase that does it.
- **Reading the word before the dash.** `รวม` is *total* and would settle it.
  [0008](0008-universal-receipt-language-support.md) keeps every word out of the parser.
- **Turning Han and Hangul doubtful as well.** The lone Han item joined to its
  price reads as a credit in all 3,000 of its class, before and after. It is a
  credit at 0.5, so it is asked about already. Changing 0185's rule was not
  part of #700 and was not measured.
- **Reading a plain space as a grouping mark outside parentheses.** `2 150` is
  a count and a price far more often than it is a figure, and nothing beside
  it says which.

## Consequences

- A refund slip in one of these prints brings a question to the review card,
  or arrives as income with one. None is filed as spending in silence, as long
  as its lines come back joined.
- A shopper whose receipts join an item or a total to its price with a dash,
  in one of the four scripts, is asked about the type of every one.
- `Laden / Summe 16,04 EUR / MwSt (2,56 EUR) / Netto 13,48 EUR` reads its net,
  13.48 at 0.6, where it read 16.04 at 0.8: a tax in parentheses with a code
  has the look of a discount. 0286 accepted the same for a tax with a spaced
  sign. Pin: *reads the net under a tax printed in parentheses with a code or a
  space, or joined to its label by a dash, graded under the bar, the cost*.
- A later rule for this parser starts by printing its purchase in the harness.
  Each class of this record is one that would have stopped a rule it already
  had.

## Known gaps

### Refunds still filed as spending with nothing asked

- **A sign wrapped onto the line after its figure, or before it.**
  `Total (16,04` over `€)` reads 16.04 at 0.5, a debit graded 0. Pin: *reads
  no credit from parentheses whose sign wrapped onto the line after or before
  the figure, the known gap*. Split, a sign or a code printed before its
  figure parts the same way (C205, C214).
- **Two equal items over a total grouped with plain spaces.**
  `Tea 600,00 € / Tea 600,00 € / Total (1 200,00 €)` reads 600 at 0.8: an item
  under its own total looks the same. Pin: *reads one of two equal items over
  a refund total grouped with plain spaces, which an item and its total look
  the same as, the known gap*.
- **Items that come to less than such a total.** Where a line was lost, the
  total reads as its last groups. Pin: *reads the last groups of a refund total
  grouped with plain spaces where the items above it come to less, the known
  gap*. A minus or a no-break space inside the parentheses is left as it was:
  `(-1 234,56 €)` reads 234.56 as a purchase, and has no pin.
- **A total after a Hebrew prefix of one letter.** Pin: *keeps a refund whose
  total follows a Hebrew prefix of one letter a purchase, the known gap*.
- **A maqaf, the Hebrew hyphen, in place of the minus, and a minus after an
  Arabic vowel mark.** Pin: *reads no mark from a Hebrew maqaf in place of the
  minus, or a minus after an Arabic vowel mark, the known gap*.
- **A minus before the receipt's code.** `Total -EUR 16.04` reads as a
  purchase; `EUR -16.04` as a refund. Pin: *reads no credit from a minus
  printed before the receipt's currency code, the known gap*.
- **A minus glued to a kana label.** C219 and C220. Pins: *reads no credit from
  a minus glued to a katakana label, the known gap, since a long-vowel mark
  comes back as the same hyphen*, and the hiragana one beside it.
- **Two spaces before the sign, and a space with no sign inside**, a code in
  its place included: `( 16.04 EUR )`. Pin: *reads no credit from two spaces
  before the sign, or a space against a parenthesis with no sign inside, the
  known gap*.
- **A plain space grouping digits outside parentheses.** Pin: *reads a figure
  grouped with a plain space outside parentheses as its last groups, the known
  gap*.

### Purchases still misread

- **A word that is also a currency's code, split with its sign from its
  figure.** `(ALL$ 15.00)` under a total reads the item, flagged. Pin: *reads
  the item, flagged, where a word that is also a currency code is split with
  its sign from its figure, the known gap*.
- **A lone price a dash joins to a Han item**, a credit at 0.5, and **a size
  glued to a Han word on a priced line**: `卓-55 ¥12` reads 55. Pins: *reads a
  lone price a dash joins to a Han item as a credit where no total is printed,
  the known gap*; *reads a size glued to a Han word on a priced line as a
  credit, the known gap*.
- **A regular price in parentheses with the receipt's code**,
  `Summe 12,50 EUR / Statt (15,00 EUR)`, reads 15 at 0.8. The amount carries no
  flag; the type is asked, which it was not before. Pin: *reads a regular price
  in parentheses with the receipt's code that outranks the total as the total,
  its type asked about, the known gap*.
- **A count and a price in parentheses where every other figure is a bare
  whole number.** Pin: *reads a count and a price of three digits as one figure
  where every other figure is a bare whole number, the known gap*.
- **A reference a dash joins to a Hebrew word over a bare total.** It reads as
  the total, at 0.3. Pin: *reads a reference joined by a dash to a Hebrew word
  as the total where the total is bare, the known gap*.

### The measurement

- The harness prints **no mark that sets a text's direction**. That rule is
  held by one case and measured by nothing: the runs before and after it are
  the same.
- Its receipts are generated and its labels few: a class says what a rule does
  to a print, and not how often a shop prints it.
- The kana counts and the space with no sign were read over the classes alone,
  with neither the mixed sets nor the fixed one for kana.
- An early narrowing of the grouping read 12 receipts silently that had read
  right, whose items share the total's line. The task's notes record it, and no
  output of that run was kept. The run after it shows none.

### The device

**No device read any of these prints.** Every reading above is of a text a
spec or the script writes. Whether text recognition returns a Thai, Hebrew or
Arabic total with its minus where the paper has it is not known. The case on
the emulators that #700 asks for stands in two, in
`import-wizard.smoke.spec.ts`. Each hands such a text to the lane in place of
the recogniser's and reads the review card:

- *an on-device scan of a refund slip whose total groups its digits with a
  plain space in accounting parentheses reaches the review card as income for
  the whole figure, with its type flagged and its amount not*;
- *an on-device scan of a refund slip whose total stands in parentheses with
  the receipt's own currency code reaches the review card as an expense, with
  its type flagged and asked about*.
