# 324. A refund mark that purchases print too asks about the type, and digits grouped inside accounting parentheses read whole

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #700, #464, #695

Reference documentation lives in [../receipt-import.md](../receipt-import.md)
and [../testing.md](../testing.md).

#700 lists the refund prints the device's text parser still filed as spending,
at a confident amount, with nothing asked about the type. Most of them are
read now, in two ways. Where the mark was one the parser already took for a
credit and something else stood in its way, the refund is filed as income,
graded under the review bar as every credit is: digits grouped with a plain
space inside accounting parentheses, where the rest of the receipt leaves them
one figure, and a minus beside the invisible marks of right-to-left text.
Where purchases print the same mark, the row stays an expense and its type is
asked about: a minus glued to a Thai, Devanagari, Hebrew or Arabic label, the
receipt's own currency code inside the parentheses, a space against either
parenthesis, and a round refund total that loses to an item.

The rules reached that form in three passes. Each of the first two passed the
harness, and each was then found to turn right readings silently wrong on
receipts the harness did not print. *How the rules were measured* below holds
what happened and the lesson taken from it.

Supersedes, on measurement, a rejection of [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md). It turned down "**Anything
wider than one character.** A space against either parenthesis, two spaces,
the receipt's currency code in place of a sign", and gave the reason: "None
was measured; each is pinned as it reads." The space and the code are measured
here, and each asks about the type. Two spaces were not measured, and still
read as 0286 left them.

Closes a gap of [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md): the two readings it left held by no case, a sign wrapped
onto the next line and a split `(ALL$ 15.00)`, have their pins. Both still
read as they did.

Narrows two more gaps of [0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md), the prints around the parentheses and the
refund whose round total loses to an item, and the second of them in [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md).
That refund's amount is still the item's and still flagged; its type, graded 0
before, is asked about now. Narrows a gap of [0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md), the minus glued to an
uncased label, by four scripts.

Amends [0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md): a mark on the figure may now be a doubtful one, which asks and
files nothing. Its rule that a credit is read off the figure and off no word
stands.

Applies [0008](0008-universal-receipt-language-support.md).

## Context

A credit is read off the figure itself ([0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)): a minus or a triangle before
it, or accounting parentheses around it. The regex lane files a credit as
income at 0.5, under the review bar of 0.7, so the card asks. A debit has no
type grade, and the card asks nothing. A refund whose print the parser does
not know is therefore an expense that nobody is asked about, which is #464's
title.

Two halves of the parser decide it, both in
`src/app/core/services/receipt-text-parser.ts`: what stands before a minus,
and what may stand inside the parentheses.

- **What stands before a minus.** A minus counts after a space, a colon, an
  equals sign, an opening parenthesis, and a Han or Hangul character ([0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).
  Any other letter before it makes it a hyphen. `รวม-฿500.00` is a total in
  Thai, and read as a purchase.
- **What stands inside the parentheses.** A sign, glued or one space off, and
  the figure ([0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)). `(16.04 EUR)`, `( 16,04 € )` and `(1 234,56 €)` read as
  purchases, the last of them as 234.56.
- **A pick that is not the refund's.** `REFUND / Tea -¥3,587 / Latte ¥4,638 /
  (¥8,225)` reads 4,638: the cash-tendered rule takes the round total for
  cash. The amount was flagged and the type was not.

The rule every change to this parser is held to is that no receipt may newly
read silently that read right before ([0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)). The harness judges that against
the receipts it prints.

### How the rules were measured

That last sentence is where the rules went wrong twice. A class is written
with its rule in mind, so it prints the shape the rule fixes, and a rule
passes when its refund is generated and its victim is not. The rules of this
record and of [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md) were written that way.

- **First pass.** Every mark below was a credit. Each rule was run alone, four
  times, and none turned a receipt that read right silent. The classes held no
  purchase that prints the same marks. With those purchases written in as
  classes, one run of the same parser read 90,780 receipts newly silent,
  88,180 of which had read right.
- **Second pass.** The marks that purchases share were made to ask, and the
  grouping was narrowed, until a run read 21 newly silent and none that had
  been right. The receipts of the rules were then written out by hand, beside
  the prints they might be mistaken for, and generated in bulk by a script of
  its own that is heavy in those prints. Of 400,000 generated receipts, main
  read the amount of 316,367 right, and 10,462 of those were silently wrong.
  They were regular prices, balances, card lines, discounts and counts that no
  class printed beside the marks. With fifteen classes that print them, a run
  read 39,677 newly silent, 39,060 of which had read right.
- **Third pass.** The rules were narrowed again. A run now reads one receipt
  newly silent, which was wrong before, and the same 400,000 receipts hold
  none that is right on main and silently wrong here.

The lesson is the method of this record: **a class must print a rule's
plausible victims, and not only the receipt the rule is for.** The victims are
written first, from the question *what else is printed like this*, and a count
of zero is worth what the classes print. No rule was given up in the third
pass. The grouping below and the counted price of [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md) gave back receipts they
had turned right, each of them silently wrong on main.

## Decision

A mark is *clear* or *doubtful*. A clear mark on the figure that was read
makes a credit at 0.5, as before. A doubtful one leaves the row a debit and
grades the type 0.3, the grade a card line that repeats a refund already had.

**One doubtful copy keeps the total in doubt.** Where the same figure is
printed twice, every copy must carry a clear mark for a credit. A purchase
prints its card line negative (`Total (USD 64.79)` over `VISA -64.79 USD`), so
the clear copy may be the tender and the doubtful one the purchase's own
total. A refund printed the same way is asked about, as it was before. Held by
`receipt-text-parser.spec.ts`: *asks about the type of a total in a print a
purchase shares whose card line prints it negative, a purchase and a refund
alike*.

**A doubtful mark takes nothing from the figure.** It can still be the total,
the item a discount is taken from, or the total the discount leaves; and where
it stands as a discount does, it is one. `Tea 18.00 EUR / Coupon -2.00 EUR /
Total (16.00 EUR)` reads 16.00 at 0.6 with the reason `discount`, its type
asked, and `ส่วนลด-฿10.00` comes off the total it leaves. Held by *reads the
total a discount leaves where the total or the item stands in a print a
purchase and a refund share, flagged*, and *moves the reading off an item a
dash joins to its price as off one printed plain, to a bare total or to what a
joined discount leaves*.

### A minus glued to a label asks, in four scripts

A minus glued to a Thai, Devanagari or Arabic letter, or to a Hebrew one, is a
doubtful mark. It counts only where the figure shows it is money: a currency
sign touches the figure, or it has two decimals. A digit of those scripts is
no label.

`รวม-฿500.00` is a refund's total and `กาแฟ-฿45.00` is a coffee, and nothing
but the word tells them apart, which the parser never reads ([0008](0008-universal-receipt-language-support.md)). The Han
and Hangul rule of 0185 has the same purchase and files it as a credit. It is
left as it was and is listed under Known gaps.

A Hebrew letter counts only after another Hebrew letter or a quotation mark. A
prefix of one letter is written with a hyphen before a figure, as in
`ב-₪45.00`, *for ₪45.00*, so a minus after one is no mark at all.

**Inside parentheses that hold the word too, the dash is no mark.** `กาแฟ
(ปกติ-฿150.00) ฿120.00` prints a regular price and `(יתרה-₪850.00)` a balance:
each is a labelled aside, as it is with a space in the dash's place, and the
total beside it is read, flagged. Only a clear mark takes a figure out of its
label, `(Refund -$64.79)`.

**A larger total passed over is asked about.** `ภาษี ฿5.67 / รวม-56.72` reads
the tax at 0.6, since the total prints no sign. The dash on the larger figure
may be a refund's, so the type is graded 0.3 beside the flagged amount.

Held by `receipt-text-parser.spec.ts`:

- *reads a minus glued to a Thai, Devanagari, Hebrew or Arabic label as a mark
  that asks about the type*;
- *reads the total beside a regular price or a balance in parentheses that a
  dash joins to its word, in Thai, Hebrew, Devanagari and Arabic, flagged*;
- *asks about the type where a larger total a dash joins to its label is
  passed over for a figure beside a sign, a refund and a purchase alike*;
- *asks about a lone price a dash joins to a Thai, Devanagari, Hebrew or
  Arabic item where no total is printed*;
- *asks about the type where a dash joins an item to a price its total
  repeats, in Thai as in Han*;
- *leaves a whole number glued to a word a count beside the price on its line:
  a size, the digits of a card, a queue number*;
- *reads no refund and asks no question where a Hebrew prefix of one letter is
  joined to a figure by a hyphen*;
- *takes no digit of a Thai, Devanagari or Persian number for the word a minus
  is glued to*;
- *takes a discount printed with a minus glued to a Thai label off the total
  it leaves*;
- *reads a total a dash joins to its label with no sign under signed items,
  graded and asked about*.

### The receipt's own code in parentheses asks

`(16.04 EUR)`, `(EUR 16.04)`, `(16.04EUR)` and `($16.04 USD)` are doubtful
marks where the code is the currency the receipt is read in, and so are the
same prints with one space against either parenthesis, `( 16.04 EUR )`.
Another currency's code is a conversion printed beside the total, and a word
that is no code is a label. Neither is a mark.

The purchase that prints this is one whose own total stands in parentheses,
`Total (USD 64.79)`, or whose card line repeats its total that way. No
position tells either from a refund.

Held by `receipt-text-parser.spec.ts`:

- *reads parentheses around a figure and the receipt's own currency code as a
  mark that asks about the type*;
- *reads parentheses around a figure and the receipt's own currency code with
  a space inside them as the same mark*;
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
a currency sign or the receipt's code stands inside: `( 16,04 € )`, `(16,04 €
)`, `( $16.04 )`. With neither inside there is no mark: `( 2 )` is a count and
`( 16.04 )` a figure set apart. A sign glued to the figure or one space from
it, with nothing against the parentheses, stays the clear mark of 0286.

Held by `receipt-text-parser.spec.ts`: *reads accounting parentheses with a
space against either of them as a mark that asks about the type where a sign
is inside*, and *reads no credit from a figure set apart by spaces in
parentheses with no sign inside*.

### Digits grouped with a plain space read whole, where the receipt leaves them one figure

`(1 234,56 €)` reads 1,234.56 and files the credit. Where a code or a space
stands inside as well, the figure is read whole and the type is asked. A plain
space groups digits nowhere else: outside parentheses it parts a count from a
price, `2 150`, and [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md) read it so. Digits with neither a sign, a code nor
cents stay apart inside them too: `(2 500)` is a count and a price, or two
counts.

The parentheses part a count from a price as well, `Tea (2 150 JPY) 300`, and
hold figures larger than the total that are no total: a balance, a regular
price, a subtotal, another currency's amount. So the whole reading is taken
only on the money printed outside them, which is what a sign or the code
touches and what is written like money. One of three things must hold:

- **another figure is as large**, neither negative nor a labelled aside: the
  whole figure then outranks nothing by its size;
- **the figures printed before it come to exactly it**, as a refund's items
  come to its total. None of those figures may be what the others come to,
  since that one is then the total and this one a balance. And no figure that
  is not negative may be printed after it, since that one may be the total:
  `Tisch 600,00 € / Stuhl 450,00 € / Regulär (1 050,00 €) / Summe 990,00 €`
  reads 990.00;
- **every other figure is negative, or none is printed**, and none of them
  equals the last group of this one. `Hotel (1 250,00 €) / VISA -250,00 €` is
  one night at 250.00, and reads that, its type asked.

One thing refuses it whatever else holds: a larger figure written like money
that no sign touches. That figure stands in a weaker tier, and the one in
parentheses would outrank it by its mark alone (`Tea (2 150 KRW) 300 / Cake
9,200 / Total 9,500`).

A figure in a doubtful print does not count as negative here. `Summe (500,00
EUR) / Guthaben (2 050,00 €)` is a purchase with a balance under it, and reads
500.00 with its type asked.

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
  its price*;
- *reads the total beside a larger figure grouped with plain spaces in
  parentheses where the total stands in a print a refund shares, and asks
  about its type*;
- *keeps two numbers in parentheses apart where a larger figure with no mark
  is printed, which one figure would outrank by its mark alone*;
- *takes no labelled aside for proof that a smaller figure grouped with plain
  spaces in parentheses is one: the total is read, flagged*;
- *reads a count of one and its price of three digits apart in parentheses
  where the card line prints that price negative, and asks about the type*.

### A round refund total that loses to an item asks

Where the cash-tendered rule reads past a figure printed negative, the type is
graded 0.3 if nothing else asks. The amount is still the item's, at 0.6: which
of the two is the refund has no typography to read. Before, the row was an
expense of the wrong amount whose type nobody doubted.

A purchase prints its cash negative too, `Total $43.10 / Cash -$50.00 / Change
$6.90`. It reads 43.10 as before and is asked about its type, the cost.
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
Rows C234 to C250 are the prints a figure stands beside the total in, for this
record and for [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md); those of this one are C234 to C242, C247 and C248. None
of the seventeen is silent joined.

## The score tables

Every count is from `scripts/measure-receipt-parser.mjs`, seed 20261114, 3,000
receipts a class, read joined and split. Each pair was run four times, in New
York and in Tokyo, month first and day first, and the class tables of the four
are the same. So the four are one measurement repeated, and every count here
is of one run. The commits a run prints are of the branch the rules were
written on; this branch holds the same parser and the same script under other
commit numbers.

**The whole branch against main**, 165bc7d7 the base each time, with the same
ninety classes, six mixed sets and the fixed set. It holds the rules of [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)
and [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md) too:

| Parser | Newly silent | Of them right before |
|---|---|---|
| after the second pass, 57d669140, the commit that added the fifteen classes | 39,677 | 39,060 |
| as it stands, 4a6af6d8b | 1 | 0 |

The one is `Shop / Latte (6 118 KRW) 708 / Total 708`, in the third mixed set.
It read 118, flagged, and reads 6,118 at 0.8 with its type asked. It is wrong
either way, and what it lost is the flag on the amount.

**The victims**, receipts read silently of 3,000, joined:

| Class | Main | After the second pass | As it stands |
|---|---|---|---|
| a regular price or a balance a dash joins to its word, in parentheses | 0 | 1,465 | 0 |
| a purchase in a doubtful print, its card line negative | 0 | 1,968 | 0 |
| a purchase in a doubtful print, a discount over it | 475 | 2,014 | 147 |
| a refund in a doubtful print, a discount over it | 2,584 | 1,949 | 380 |
| items that come to a grouped regular price, a smaller total under it | 1,054 | 2,843 | 880 |
| a count of one before its price, the card line negative | 0 | 3,000 | 0 |
| a purchase in a doubtful print, a grouped balance or regular price beside it | 2,165 | 2,745 | 2,165 |

**The prints the rules are for**, main against the parser as it stands, joined
and then split:

| Class | Silent before | Silent after |
|---|---|---|
| a refund, its minus glued to a label in one of the four scripts | 2,660 / 2,660 | 0 / 0 |
| the same, glued on every line | 3,000 / 3,000 | 0 / 0 |
| the same, a signed tax over a bare total | 3,000 / 3,000 | 0 / 0 |
| a refund, the code in the parentheses | 2,463 / 2,468 | 0 / 745 |
| a refund, the code and a space in them | 3,000 / 3,000 | 0 / 322 |
| a refund, a space against the parentheses | 2,449 / 2,449 | 0 / 491 |
| a refund, plain-space grouping | 2,514 / 2,514 | 0 / 596 |
| a refund, its round total losing to an item | 3,000 / 3,000 | 0 / 0 |
| a refund whose total is a labelled aside | 16 / 16 | 0 / 0 |
| a purchase, a discount glued to its label | 548 / 548 | 59 / 59 |
| a purchase, a code in the parentheses | 945 / 945 | 654 / 654 |
| a purchase, a space against the parentheses | 334 / 334 | 44 / 92 |
| a purchase, plain-space grouping | 493 / 493 | 12 / 123 |
| a purchase whose cash is printed negative | 1,034 / 1,034 | 48 / 48 |
| a purchase whose total a dash joins to its label | 90 / 90 | 34 / 34 |

What is left split of the refunds is a sign or a code parted from its figure
by the layout. The class of grouped refunds prints no tax and no unit price,
so its 0 says nothing of the slips that do; they are the first of the Known
gaps.

**What it costs**, in the same run:

- **Right before, wrong now, and flagged.** Of 3,000 each, joined and split:
  another figure of a purchase in parentheses with a code or a space, its
  cash, its tax or its regular price, 698 and 415. The two larger classes of
  the branch are [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)'s, 1,483 and 799. In each mixed set of 40,000, 389 to
  413 joined and 356 to 385 split. None is silent.
- **Right before and still right, newly flagged.** The code and a space in the
  parentheses 507 and 462, a space 393 and 317, the code 390 and 390,
  plain-space grouping 69 and 69. They are totals a discount leaves. In each
  mixed set, 168 to 215 and 151 to 200.
- **Newly asked about the type.** All 3,000 of a lone item a dash joins to its
  price, in each of the four scripts, and of a total or a cash joined the same
  way. A purchase whose total stands in parentheses, 3,000 joined and 1,919
  split; one under a discount in a doubtful print, 2,215 and 1,797; another
  figure in parentheses, 1,952 and 1,618; the code and a space, 1,516 and
  1,364. In each mixed set, 4,390 to 4,617 and 4,071 to 4,315. In the fixed
  set, which prints none of these shapes, two.

Against that, each mixed set holds 9,050 to 9,297 silent receipts joined on
main and 3,962 to 4,075 now, and 9,590 to 9,831 split and 5,080 to 5,180 now.

**The rules as first written**, each of the marks a credit, 165bc7d7 against
6c6fe449, with the purchases added after that pass: 90,780 newly silent,
88,180 right before. By class, joined:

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

Before those classes stood in the script, the same rules had passed one at a
time: newly silent, the glued minus 428, the code 56, the space 40, the
grouping 66, the round total 0, and none of them right before.

**The sweeps.** Two generators outside the harness write receipts dense in
these prints, and look for one thing: a receipt whose amount main reads right,
and which is silently wrong here where it was not there.

| Sweep | Receipts | Amount right on main | Silently wrong after the second pass | As it stands |
|---|---|---|---|---|
| dense in the marks, one seed | 400,000 | 316,367 | 10,462 | 0 |
| the same with more bare lines and labels, three seeds | 900,000 | 572,337 | not run | 0 |

The second sweep is the harder one: it found seven receipts of a rule of [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)
on two of its seeds, that rule was narrowed for them, and the third seed was
run only after. A sweep is no corpus. Its receipts are generated, as the
harness's are, with the rules in mind; it judges the amount and the type and
no date; and 0 says that these shapes, in these mixtures, hold no victim. It
says nothing of how often a shop prints one, and nothing of a print neither
generator writes.

## What was rejected

- **Filing the glued minus, the code and the space as credits.** The last of
  the class tables. A refund filed as spending with nobody asked and a
  purchase filed as income are the same fault, and the second was the larger.
- **Leaving those prints unread, now that they only ask.** A refund slip in
  one of them read silently in 2,449 to 3,000 of 3,000. The question is put on
  the review card, where the reader answers it.
- **Letting one clear copy settle a doubtful total.** It was the rule of the
  second pass. A card line printed negative made 1,968 of 3,000 purchases a
  silent credit.
- **Taking a grouped figure because the items come to it, whatever follows.**
  It was too. A regular price over a reduced total is what the items come to.
  The cost of giving it up is a refund that prints its tax under its total,
  which reads as it did on main.
- **Taking a minus after a kana label.** Text recognition hands the katakana
  long-vowel mark back as a hyphen, so `コーヒー¥480` comes back as `コーヒ-¥480`.
  Tried in the working tree and discarded, one run each over the classes
  alone: with katakana 1,722 receipts newly silent, 1,482 right before; with
  hiragana 640, 566 right before. A refund with a kana label would have gone
  from 2,436 of 3,000 silent to none, in either script.
- **Taking a space against the parentheses with no sign inside.** Measured in
  one run over the classes and the fixed set: 2 newly silent, neither right
  before, and the fixed set's silent receipts down from 2,688 to 2,608 joined
  and 4,396 to 4,376 split. It passed and was not taken. `( 2 )` and `( 16.04
  )` are figures set apart by spaces, and the harness prints no purchase that
  does it.
- **Reading the word before the dash.** `รวม` is *total* and would settle it.
  [0008](0008-universal-receipt-language-support.md) keeps every word out of the parser.
- **Turning Han and Hangul doubtful as well.** The lone Han item joined to its
  price reads as a credit in all 3,000 of its class, before and after. It is a
  credit at 0.5, so it is asked about already. Changing 0185's rule was not
  part of #700 and was not measured.
- **Reading a plain space as a grouping mark outside parentheses.** `2 150` is
  a count and a price far more often than it is a figure, and nothing beside
  it says which.

## Departures

- **#700's prints were to be filed as income.** Only the grouped figure is,
  and only where the receipt leaves it one figure. The rest ask, for the
  purchases that print them.
- **The harness's rule was not enough to keep a rule by.** [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) keeps a rule
  that no class shows to silence a right reading. Two sets of rules met that
  and were wrong. The bar is unchanged; what must be in the classes before it
  is read is not, and [../testing.md](../testing.md) says so.

## Consequences

- A refund slip whose total carries one of these marks brings a question to
  the review card, or arrives as income with one, as long as its lines come
  back joined and the Known gaps do not name it.
- A shopper whose receipts join an item or a total to its price with a dash,
  in one of the four scripts, is asked about the type of every one.
- `Laden / Summe 16,04 EUR / MwSt (2,56 EUR) / Netto 13,48 EUR` reads its net,
  13.48 at 0.6, where it read 16.04 at 0.8: a tax in parentheses with a code
  has the look of a discount. 0286 accepted the same for a tax with a spaced
  sign. Pin: *reads the net under a tax printed in parentheses with a code or
  a space, or joined to its label by a dash, graded under the bar, the cost*.
- A later rule for this parser starts by printing its victims in the harness.
  Each class of this record is one that would have stopped a rule it already
  had.

## Known gaps

### Refunds still filed as spending with nothing asked

- **A total grouped with plain spaces that prints a tax or a unit price beside
  it.** The items' sum is spoilt by the unit price, and a tax under the total
  may be the total: `Summe (1 190,00 €) / MwSt 190,00 €` reads 190.00, `TVA
  20% 200,00 € / Total TTC (1 200,00 €)` 200.00, `2 x 617,28 € / Summe (1
  234,56 €)` 617.28, and a slip with its items over the total and its tax
  under it the dearest item. Each at 0.8, a silent purchase, as on main. Pin:
  *reads the tax, the unit price or an item over a refund total grouped with
  plain spaces that prints its tax or its count beside it, the known gap*.
- **Two equal items over such a total.** `Tea 600,00 € / Tea 600,00 € / Total
  (1 200,00 €)` reads 600 at 0.8: an item under its own total looks the same.
  Pin: *reads one of two equal items over a refund total grouped with plain
  spaces, which an item and its total look the same as, the known gap*.
- **Items that come to less than such a total.** Where a line was lost, the
  total reads as its last groups. Pin: *reads the last groups of a refund
  total grouped with plain spaces where the items above it come to less, the
  known gap*. A minus inside the parentheses is left as it was: `(-1 234,56
  €)` reads 234.56 as a purchase, and has no pin.
- **A bare total with a clear mark, under a smaller signed figure.** `Tax
  $5.67 / Total -56.72` reads 5.67 at 0.8 and asks nothing, as on main. The
  doubtful mark in its place asks; asking here would ask about every balance
  in parentheses under a total. It has no pin.
- **A sign wrapped onto the line after its figure, or before it.** `Total
  (16,04` over `€)` reads 16.04 at 0.5, a debit graded 0. Pin: *reads no
  credit from parentheses whose sign wrapped onto the line after or before the
  figure, the known gap*. Split, a sign or a code printed before its figure
  parts the same way (C205, C214).
- **A total after a Hebrew prefix of one letter.** Pin: *keeps a refund whose
  total follows a Hebrew prefix of one letter a purchase, the known gap*.
- **A maqaf, the Hebrew hyphen, in place of the minus, and a minus after an
  Arabic vowel mark.** Pin: *reads no mark from a Hebrew maqaf in place of the
  minus, or a minus after an Arabic vowel mark, the known gap*.
- **A minus before the receipt's code.** `Total -EUR 16.04` reads as a
  purchase; `EUR -16.04` as a refund. Pin: *reads no credit from a minus
  printed before the receipt's currency code, the known gap*.
- **A minus glued to a kana label.** C219 and C220. Pins: *reads no credit
  from a minus glued to a katakana label, the known gap, since a long-vowel
  mark comes back as the same hyphen*, and the hiragana one beside it.
- **Two spaces**, before the sign or against a parenthesis, the code inside or
  not. Pin: *reads no mark from two spaces before the sign or against a
  parenthesis, the known gap*.
- **A plain space grouping digits outside parentheses.** Pin: *reads a figure
  grouped with a plain space outside parentheses as its last groups, the known
  gap*.

### Purchases still misread

- **A regular price the items come to, over a total that is a bare whole
  number.** `Tee 700,00 € / Kuchen 500,00 € / Regulär (1 200,00 €) / Summe
  960` reads 1,200.00 as a credit: a purchase filed as income, its amount not
  flagged. Main read 700.00 at 0.8, silently wrong as well. A bare whole
  number is not seen as money, so nothing says a total follows. Pin: *reads a
  regular price grouped with plain spaces that the items come to as a credit
  where the smaller total is a bare whole number, the known gap*.
- **A count and a price in parentheses where every other figure is a bare
  whole number.** `Tea (2 150 JPY) 300 / Total 300` reads 2,150, its type
  asked and its amount not flagged. The one receipt newly silent is of this
  shape. Pin: *reads a count and a price of three digits as one figure where
  every other figure is a bare whole number, the known gap*.
- **A count and a price in parentheses with no total, the card paying more
  than the price.** `Hotel (2 150,00 €) / VISA -300,00 €` reads 2,150.00 as a
  credit; main read 300.00 as one. It has no pin.
- **A regular price in parentheses with the receipt's code**, `Summe 12,50 EUR
  / Statt (15,00 EUR)`, reads 15 at 0.8. The amount carries no flag; the type
  is asked, which it was not before. Pin: *reads a regular price in
  parentheses with the receipt's code that outranks the total as the total,
  its type asked about, the known gap*.
- **A word that is also a currency's code, split with its sign from its
  figure.** `(ALL$ 15.00)` under a total reads the item, flagged. Pin: *reads
  the item, flagged, where a word that is also a currency code is split with
  its sign from its figure, the known gap*.
- **A lone price a dash joins to a Han item**, a credit at 0.5, and **a size
  glued to a Han word on a priced line**: `卓-55 ¥12` reads 55. Pins: *reads a
  lone price a dash joins to a Han item as a credit where no total is printed,
  the known gap*; *reads a size glued to a Han word on a priced line as a
  credit, the known gap*.
- **A reference a dash joins to a Hebrew word over a bare total.** It reads as
  the total, at 0.3. Pin: *reads a reference joined by a dash to a Hebrew word
  as the total where the total is bare, the known gap*.
- **Two numbers that an invisible direction mark alone parts.** The marks are
  taken out and leave nothing in their place, so `12.00` and `3` run together
  as 12,003, flagged at 0.5. Pin: *runs two numbers together that an invisible
  direction mark alone parts, graded under the bar, the known gap*.

### The measurement

- The harness prints **no mark that sets a text's direction**. That rule is
  held by its cases and measured by nothing: the runs before and after it are
  the same.
- Its receipts are generated and its labels few: a class says what a rule does
  to a print, and not how often a shop prints it.
- **The sweeps are not kept.** Their generators and their seeds stand in no
  file of the repository, so the counts above cannot be taken again from it.
  The shapes they found are classes and cases, which can.
- The kana counts and the space with no sign rest on one run each, and the
  kana ones on the classes alone.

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
