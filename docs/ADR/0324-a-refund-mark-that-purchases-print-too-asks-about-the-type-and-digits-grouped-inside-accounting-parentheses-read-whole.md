# 324. A refund mark that purchases print too asks about the type, and a total grouped inside accounting parentheses reads whole where no other money is printed

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #700, #464, #695

Reference documentation lives in [../receipt-import.md](../receipt-import.md)
and [../testing.md](../testing.md).

#700 lists the refund prints the device's text parser still filed as spending,
at a confident amount, with nothing asked about the type. It is answered in
part, in two ways. Where the mark was one the parser already took for a credit
and only the grouping stood in its way, the refund is filed as income, graded
under the review bar as every credit is: digits grouped with a plain space
inside accounting parentheses, where the receipt prints no other money, or only
that figure again. Where purchases print the same mark, the row stays an expense
and its type is asked about: a minus glued to a Thai, Devanagari, Hebrew or
Arabic label, the receipt's own currency code inside the parentheses, a space
against either parenthesis, and a round refund total that loses to an item.

**#700 stays open.** A refund whose grouped total stands under its items,
`REFUND / Coat 734,56 € / Boots 500,00 € / Total (1 234,56 €)`, is read as main
reads it: 734.56, a purchase, with nothing asked.

The rules reached that form in four passes. Each of the first three passed the
harness, or all but passed it, and each was then found to turn right readings
silently wrong on receipts the harness did not print. *How the rules were
measured* below holds what happened and the lesson taken from it.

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

That last sentence is where the rules went wrong three times. A class is written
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
- **Third pass.** The rules were narrowed again and none was given up. A run
  read one receipt newly silent, which had been wrong before, and the same
  400,000 receipts held none that was right on main and silently wrong here.
  Two new generators were then written, one of ordinary receipts in fifteen
  languages and one that builds its figures from sums: a total and its saving,
  an old balance and a new one, a count and its price. Of 500,000 ordinary
  receipts, 10 that main read right were silently wrong in amount or type and
  1,290 in date; of 400,000 built on sums, 898. With eleven classes that print
  what they found, a run read 44,723 newly silent, 43,425 of which had read
  right.
- **Fourth pass.** Rules were taken out as well as narrowed. The grouping lost
  every clause that weighed one figure against another, the counted price of
  [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md) lost its sums, and the marks that set a text's direction are read
  as printed again. A run reads none newly silent.

The lesson is the method of this record: **a class must print a rule's
plausible victims, and not only the receipt the rule is for.** The victims are
written first, from the question *what else is printed like this*, and a count
of zero is worth what the classes print.

**So the zero is no proof.** It was reached, or nearly, three times before and
was wrong each time. It is reached now with a hundred and one classes, and
receipts from outside them still hold three whose amount main reads right and
that are silently wrong here, one in its amount and two in their type (*The
sweeps*, below). What can be said is that no print known to turn silently wrong
is left out of the classes, the cases or this record.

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

### Digits grouped with a plain space read whole, where no other money is printed

`(1 234,56 €)` reads 1,234.56 and files the credit. Where a code or a space
stands inside as well, the figure is read whole and the type is asked. A plain
space groups digits nowhere else: outside parentheses it parts a count from a
price, `2 150`, and [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md) read it so. Digits with neither a sign, a code nor
cents stay apart inside them too: `(2 500)` is a count and a price, or two
counts.

The parentheses part a count from a price as well, `Tea (2 150 JPY) 300`, and
hold figures larger than the total that are no total: a balance, a regular
price, a subtotal, another currency's amount. So the figure is read whole only
where nothing else on the receipt says otherwise:

- **every other figure of money repeats it.** Money is what a sign or the code
  touches, what is written like money, what a clear mark prints negative, and
  any other figure grouped in the same print. A total printed alone passes, and
  so does one its card line repeats, `Summe (1 234,56 €) / VISA -1.234,56 €`;
- **no plain number is its last group, or the count times it.** `Latte (1 118
  KRW) 118 / Total 118` is one coffee and `Latte (6 118 KRW) 708 / Total 708`
  is six.

Any other money leaves it two numbers, whatever its size. Beside a smaller
figure it may be the regular price or the balance over a total: 900.00 and a
saving of 150.00 come to `Regulär (1 050,00 €)` just as a refund's items come to
its total, and no typography tells the two apart. Beside a larger one it may be
a count of one and an item's price, `Cake 1.891,44 € / Tea (1 410,00 €) / Coupon
-575,36 € / Total 1.726,08 €`. The cost is every refund slip that prints its
items, its tax or a balance beside such a total. It reads as it did on main.

Held by `receipt-text-parser.spec.ts`:

- *reads a figure grouped with plain spaces whole, as a credit, where
  accounting parentheses hold it and no other money is printed*;
- *keeps digits and spaces apart in parentheses that hold a mark, a word, or
  neither a sign nor cents*;
- *keeps a count and a price of three digits apart where only a space parts
  them in parentheses and the total is smaller*;
- *keeps a count and a price of three digits apart where the receipt prints
  its other money with no mark, the item's line or a dearer one*;
- *reads the total beside a larger figure grouped with plain spaces in
  parentheses: a balance, a regular price, another currency, or a count and
  its price*;
- *reads the total beside a larger figure grouped with plain spaces in
  parentheses where the total stands in a print a refund shares, and asks
  about its type*;
- *reads a refund total printed negative over a larger balance grouped with
  plain spaces in parentheses, as a credit*;
- *reads a bare total printed negative beside a larger figure grouped with
  plain spaces in parentheses on its line, a balance or another currency*;
- *reads a bare total beside a count and a unit price of three digits in
  parentheses where the total is that price or the count times it*;
- *takes a count of one and a price of three digits in parentheses for two
  numbers under a dearer item, and reads the total a discount leaves of both*;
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
layouts, with the rows left silent named: C213, a refund's grouped total under
its items, C215, a discount grouped the same way, and C219 and C220, the two
kana labels. Rows C234 to C260 are the prints a figure stands beside the total
in, for this record and for [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md); those of this one are C234 to C242,
C247, C248, C253 to C256, C259 and C260. None of the twenty-seven is silent
joined.

## The score tables

Every count is from `scripts/measure-receipt-parser.mjs`, seed 20261114, 3,000
receipts a class, read joined and split. Each pair was run four times, in New
York and in Tokyo, month first and day first, and the class tables of the four
are the same. So the four are one measurement repeated, and every count here
is of one run.

**The whole branch against main**, 165bc7d7 the base each time, with six mixed
sets and the fixed set. It holds the rules of [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md) and [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md) too:

| Parser | Classes | Newly silent | Of them right before |
|---|---|---|---|
| after the second pass | 90 | 39,677 | 39,060 |
| after the third | 90 | 1 | 0 |
| after the third, one run, New York and month first | 101 | 44,723 | 43,425 |
| as it stands | 101 | 0 | 0 |

The last row's runs were made at 96cdb7cb3; what follows it in the parser's
files is specs alone. The six sets draw from every class, so the counts of a set
taken with ninety classes do not compare with those taken with a hundred and
one.

**The victims**, receipts read silently of 3,000, joined:

| Class | Main | After the second pass | After the third and now |
|---|---|---|---|
| a regular price or a balance a dash joins to its word, in parentheses | 0 | 1,465 | 0 |
| a purchase in a doubtful print, its card line negative | 0 | 1,968 | 0 |
| a purchase in a doubtful print, a discount over it | 475 | 2,014 | 147 |
| a refund in a doubtful print, a discount over it | 2,584 | 1,949 | 380 |
| items that come to a grouped regular price, a smaller total under it | 1,054 | 2,843 | 880 |
| a count of one before its price, the card line negative | 0 | 3,000 | 0 |
| a purchase in a doubtful print, a grouped balance or regular price beside it | 2,165 | 2,745 | 2,165 |

And the victims the third pass had missed, joined:

| Class | Main | After the third pass | As it stands |
|---|---|---|---|
| a saving or an old balance under the total, and what they come to, grouped | 0 | 2,769 | 0 |
| a refund's total over a grouped balance | 1,500 | 1,999 | 1,500 |
| a refund's bare total beside a larger grouped figure on its line | 363 | 2,760 | 363 |
| a count and a unit price in parentheses, the total bare | 498 | 3,000 | 498 |
| a count of one and its price under a dearer item, a discount below | 670 | 1,023 | 5 |
| cash whose change stands after a direction mark, in Hebrew and Arabic | 119 | 1,866 | 119 |

The other five of the eleven are [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)'s.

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
| a refund, plain-space grouping | 2,514 / 2,514 | 1,044 / 1,396 |
| a refund, its round total losing to an item | 3,000 / 3,000 | 0 / 0 |
| a refund whose total is a labelled aside | 16 / 16 | 0 / 0 |
| a purchase, a discount glued to its label | 548 / 548 | 59 / 59 |
| a purchase, a code in the parentheses | 945 / 945 | 654 / 654 |
| a purchase, a space against the parentheses | 334 / 334 | 44 / 92 |
| a purchase, plain-space grouping | 493 / 493 | 490 / 490 |
| a purchase whose cash is printed negative | 1,034 / 1,034 | 48 / 48 |
| a purchase whose total a dash joins to its label | 90 / 90 | 34 / 34 |

What is left split of the refunds with a code or a space is a sign or a code
parted from its figure by the layout. What is left of the grouped refunds, in
either layout, is the total that prints other money beside it. The third pass
had read all but 0 and 596 of those refunds, and all but 12 and 123 of the
purchases under them: **the grouping gave back 1,044 and 800 receipts of the
first class, and 478 and 367 of the second**, each silently wrong on main too.

**What it costs**, in the same run:

- **Right before, wrong now, and flagged.** Of 3,000 each, joined and split:
  another figure of a purchase in parentheses with a code or a space, its
  cash, its tax or its regular price, 698 and 415. The two larger classes of
  the branch are [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)'s, 1,483 and 799. In each mixed set of 40,000, 342 to
  389 joined and 322 to 354 split. None is silent.
- **Right before and still right, newly flagged.** The code and a space in the
  parentheses 507 and 462, a space 393 and 317, the code 390 and 390. They are
  totals a discount leaves. In each mixed set, 150 to 196 and 128 to 169.
- **Newly asked about the type.** All 3,000 of a lone item a dash joins to its
  price, in each of the four scripts, and of a total or a cash joined the same
  way. A purchase whose total stands in parentheses, 3,000 joined and 1,919
  split; one under a discount in a doubtful print, 2,215 and 1,797; another
  figure in parentheses, 1,952 and 1,618; the code and a space, 1,516 and
  1,364. In each mixed set, 3,958 to 4,087 and 3,720 to 3,853. In the fixed
  set, which prints none of these shapes, two.

Against that, each mixed set holds 8,556 to 8,808 silent receipts joined on
main and 4,214 to 4,423 now, and 9,711 to 10,009 split and 5,768 to 6,110 now.

**The rules as first written**, each of the marks a credit, 165bc7d7 against
16619fab, with the purchases added after that pass: 90,780 newly silent,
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

**The sweeps.** Generators outside the harness write receipts and look for one
thing: a receipt main reads right, or whose type it asks about, and which is
silently wrong here where it was not there. *Right* is the amount.

| Sweep | Receipts | Amount right on main | Silently wrong at an earlier pass | As it stands |
|---|---|---|---|---|
| dense in the marks, one seed | 400,000 | 316,367 | 10,462, second pass | not run; 0 after the third |
| the same with more bare lines and labels, three seeds | 900,000 | 572,337 | not run | not run; 0 after the third |
| ordinary receipts, fifteen languages, five seeds, two of them day first | 500,000 | 318,212 | 10, and 1,290 in the date, third pass | 0, the date included |
| figures built from sums, the same five seeds as the third pass | 400,000 | 158,525 | 898, third pass | 0 |
| the same, two more seeds | 160,000 | 63,466 | not run | 1 |
| a bare number after a labelled aside, six seeds | 480,000 | 245,850 | not run | 2, in the type alone |

The three left are these:

- `Shop / Total (2) / Tip 2481,- / With tip (¥2 483)`, a total of 2 that main
  read at 0.6, reads 2,483 at 0.8 as a credit. The generator drew a total of two
  yen; it has no pin;
- two refunds whose bare total follows a tax in parentheses, with the cash
  printed twice under it. The reading moves to the cash, flagged on both sides,
  and the type main asked about is not asked. They are the first of
  [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)'s Known gaps, and pinned there.

A sweep is no corpus. Its receipts are generated, as the harness's are, and the
seeds that found a fault are the ones the rules were then narrowed on. It says
nothing of how often a shop prints one of these, and nothing of a print no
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
- **Taking a grouped figure because the items come to it.** It was the rule of
  the second pass whatever followed the figure, and of the third where nothing
  did. A total and its saving come to the regular price, and an old balance and
  the bill to the new one, by the same sum: 2,769 of 3,000 such purchases became
  a silent credit. The sum cannot be narrowed, since the prints are the same.
  Giving it up is what leaves #700 open.
- **Taking a grouped figure because another figure is as large.** It fails on a
  count of one under a dearer item, the `Cake` above: 1,726.08, read and
  flagged on main, became 1,891.44 at 0.8.
- **Taking a grouped figure because every other one is negative.** The refund's
  own total is negative over a balance: `Storno / Summe -150,00 € / Guthaben
  (1 050,00 €)` became 1,050.00.
- **Taking the marks that set a text's direction out of it.** Right-to-left text
  can carry characters that print nothing and set its direction, and one between
  a label and its minus hides the minus. They were removed before anything was
  read, in the third pass. That gave refunds their mark and gave the change of a
  cash receipt one as well: `סה"כ ₪45.00 / מזומן ₪50.00` and a change of `-5.00`
  after such a mark reads 45.00, flagged, and read the cash, 50.00, at 0.8. In
  the class that prints it 1,747 of 3,000 right readings went silent. No device
  has been seen to return one of these marks. The text is read as printed.
- **Refusing a discount that leaves nothing.** A total in a doubtful print is
  taken as a discount of the whole item, so an even split of the bill is read as
  what is left: `Menu 52,00 EUR / Total (52,00 EUR) / CB 26,00 EUR / CB 26,00
  EUR` reads 26.00 at 0.6 where main read 52.00. Refusing it was tried over
  360,000 swept receipts: none newly silent, 101 read worse than without it and
  54 better. The reading is flagged, and has no pin.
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
  and only where no other money is printed. The rest ask, for the purchases that
  print them, and the grouped total under its items is read as before.
- **The harness's rule was not enough to keep a rule by.** [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) keeps a rule
  that no class shows to silence a right reading. Three sets of rules met that,
  or missed it by one receipt, and were wrong. The bar is unchanged; what must
  be in the classes before it is read is not, and [../testing.md](../testing.md) says so.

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

- **A total grouped with plain spaces under its items.** `REFUND / Coat 734,56 €
  / Boots 500,00 € / Total (1 234,56 €)` reads 734.56 at 0.8, a silent purchase,
  as on main. It is the plainest of #700's grouped slips, and the reason that
  issue stays open. With the items negative it reads the larger of them as a
  credit; with no sign on them, the last groups, 234.56, flagged. C213. Pin:
  *reads an item, or the last groups, in place of a refund total grouped with
  plain spaces that the items printed before it come to, the known gap*.
- **The same total beside a tax or a unit price.** `Summe (1 190,00 €) / MwSt
  190,00 €` reads 190.00, `TVA 20% 200,00 € / Total TTC (1 200,00 €)` 200.00, `2
  x 617,28 € / Summe (1 234,56 €)` 617.28, and a slip with its items over the
  total and its tax under it the dearest item. Each at 0.8, a silent purchase,
  as on main. Pin: *reads the tax, the unit price or an item over a refund total
  grouped with plain spaces that prints its tax or its count beside it, the
  known gap*.
- **A refund's total over a grouped balance whose last group is larger.**
  `Storno / Summe -50,00 € / Guthaben (1 250,00 €)` reads 250.00 as a purchase,
  as on main; where the last group is the smaller the refund is read. 1,500 of
  3,000 of the class. It has no pin.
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
- **An invisible direction mark between a label, its minus and its sign**, in
  Hebrew and Arabic. `סה"כ` over a minus and ₪500.00 with one between them reads
  as a purchase and asks nothing. The one mark of the Arabic script is taken for
  a letter, and asks. Pin: *reads no refund past the invisible marks that set
  the direction of a right-to-left text, the known gap, and asks past the one of
  the Arabic script*.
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

- **A count of one and its price, with nothing else printed as money.** `Hotel
  (1 250,00 €)` reads 1,250.00 as a credit, its type asked and its amount not
  flagged, where main read 250.00. It is, character for character, the refund
  total this rule is for. Pin: *reads a count of one and its price of three
  digits as one figure, a credit, where nothing else is printed, the cost of the
  refund total that prints alike*.
- **A regular price the items come to, over a total that is a bare whole
  number.** `Tee 700,00 € / Kuchen 500,00 € / Regulär (1 200,00 €) / Summe
  960` reads 700.00 at 0.8, silently, as on main. Pin: *reads the dearest item
  over a regular price grouped with plain spaces that the items come to where
  the smaller total is a bare whole number, the known gap*.
- **A discount grouped with plain spaces.** `Jacke 2.500,00 € / Rabatt (1
  000,00 €) / Summe 1.500,00 €` reads 2,500.00 at 0.8, as on main (C215). Pin:
  *reads the item over a discount grouped with plain spaces in accounting
  parentheses, which a count of one and an item under a dearer one print alike,
  the known gap*.
- **A second currency grouped under a total whose own mark is no sign.** `Totalt
  5 636:- / (€63 687.00)` reads 63,687 as a credit; main read 687. It has no
  pin.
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
### The measurement

- The harness's receipts are generated and its labels few: a class says what a
  rule does to a print, and not how often a shop prints it.
- **The sweeps are not kept.** Their generators and their seeds stand in no
  file of the repository, so the counts above cannot be taken again from it.
  The shapes they found are classes and cases, which can. The first two were not
  run on the parser as it stands.
- The kana counts and the space with no sign rest on one run each, and the
  kana ones on the classes alone.

### The device

**No device read any of these prints.** Every reading above is of a text a
spec or the script writes. Whether text recognition returns a Thai, Hebrew or
Arabic total with its minus where the paper has it is not known. The case on
the emulators that #700 asks for stands in two, in
`import-wizard.smoke.spec.ts`. Each hands such a text to the lane in place of
the recogniser's and reads the review card:

- *an on-device scan of a refund slip whose total alone is printed and groups
  its digits with a plain space in accounting parentheses reaches the review
  card as income for the whole figure, with its type flagged and its amount
  not*. The slip prints no item lines, and the case says nothing of one that
  does: that slip is the first of the refunds above;
- *an on-device scan of a refund slip whose total stands in parentheses with
  the receipt's own currency code reaches the review card as an expense, with
  its type flagged and asked about*.
