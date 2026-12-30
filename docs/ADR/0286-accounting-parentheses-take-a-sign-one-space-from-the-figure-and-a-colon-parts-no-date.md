# 286. Accounting parentheses take a sign one space from the figure, and a colon parts no date

**Status:** Accepted · **Date:** 2026-12-26 · **Issues:** #552, #464

Reference documentation lives in [../receipt-import.md](../receipt-import.md),
[../dates.md](../dates.md), [../testing.md](../testing.md) and
[../e2e.md](../e2e.md).

[0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) and [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md) each recorded the receipt shapes it left the
device's text parser reading silently, and #552 filed the two lists:
fourteen shapes. This record takes up two of them. A euro refund slip
prints its total in accounting parentheses with the sign one space after
the figure, `(16,04 €)`. The parser took parentheses for a credit only
where the sign was glued to the figure, so the slip read as a 16.04
purchase with no type grade: a refund filed as spending with nobody asked,
which is #464's title, still live for that one print. And a time with
seconds is three short numbers on one mark, so `10:15:26` read as a date,
and won over the date printed after it on its line. Both are read now. No
word is read ([0008](0008-universal-receipt-language-support.md)).

Reading the time found a worse reading that no record lists. A date printed
before a time of hours and minutes, `01/15/2026 10:15`, read as 15 October
2026 at 0.9: a wrong day, graded over the bar. The same rule reads it.

Each rule was measured alone on the harness as [0285](0285-the-parsers-harness-grades-with-the-device-lanes-own-module-and-one-mixed-set-is-pinned.md) left it, and the two
together against `origin/main`. No receipt newly reads silently in any of
the twelve runs. The twelve other shapes of #552 are restated under Known
gaps, each with its pin.

A browser run read the lane and the review card on the emulators. The
simulator read a picture of the slip twice: on `origin/main`'s parser its
card showed -€16.04 as an expense with nothing asked about its type, and
on this record's +€16.04 as income with its type flagged.

Closes a gap of [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md): the time printed before the date on its line,
which was read as the date.

Narrows one more gap of [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md): the refund whose total stands in
parentheses. Accounting parentheses with the sign one space from the figure
are read as a credit, and of the 3,000 receipts of that class the harness
reads 16 silently where it read 233. A labelled aside is still asked about,
not read as a refund.

Amends [0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md) and [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md). Their rules stand. 0162's accounting
parentheses still count around a figure and its sign alone, and the sign
may now stand one space from the figure. 0186's date still stops at a
currency sign and a line break, and now at a colon.

Applies [0008](0008-universal-receipt-language-support.md) and
[0145](0145-a-class-found-by-reading-becomes-a-gate.md).

## Context

`isCreditMarked` in `src/app/core/services/receipt-text-parser.ts` reads a
credit off the figure itself ([0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)): a minus or a triangle before it, or
accounting parentheses around it. Two patterns find the parentheses,
`opensBefore` and `CLOSES_AFTER`, and each took a currency sign only where
the sign was glued to the figure: `($12.50)`, `(16,04€)`. With one space
between them the figure stood in no parentheses the parser knew. It was no
credit, and no labelled aside either, since nothing inside is a word.

- **The refund slip (#464, #552).**
  `REFUND / Milk -7,02 € / Bread -9,02 € / Total (16,04 €)` read 16.04 at
  0.8, a debit graded 0. On the regex lane that is an expense with no type
  grade, so the review card asked nothing about the type.
- **A discount in the same print.**
  `Jacke 59,99 € / Rabatt (10,00 €) / Summe 49,99 €` read 59.99 at 0.8. The
  discount was no figure printed negative, so 0188's discount rule never
  saw it.
- **The harness.** Of its four currencies only the euro prints its sign
  after the figure, one space from it. Three classes print a figure in
  parentheses that way: the refunds, which 0188's table leaves at 186 of
  3,000; the refund asides, of which 0189 names 233 of 3,000; and the
  marked discounts, of which 0188 counts 591 of 3,000.

The date patterns' separator, `DATE_SEPARATOR`, took any one to three
characters that are neither a digit, a cased letter, a currency sign nor a
line break ([0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)). A colon is none of those.

- **A time before the date (#552).** `10:15:26` is two short numbers and a
  two-digit year on one mark. `Shop / 10:15:26 01/15/2026 / Total $5` read
  15 October 2026 at 0.5, and the date printed after the time was never
  read. A time printed alone read the same day.
- **A date before a time.** In `01/15/2026 10:15` the year, the hour and
  the minute are a year-first date, 15 October 2026 at 0.9.
  `15.01.2026 09:05` read 5 September the same way. Two of the classes
  whose date the harness judges print a time of hours and minutes after
  the date, and joined, 45 and 71 of their 3,000 dates were not read right
  for it; no record named the cause.

## Decision

### Accounting parentheses take a sign one space from the figure

`opensBefore` takes an opening parenthesis right before the figure, or
before the figure's sign where the sign is glued to the figure or one
white-space character from it. `CLOSES_AFTER` takes the closing one right
after the figure, or after a sign that is glued to the figure or one
white-space character from it. Before the figure the sign may carry the
capitals a currency is written with (`US$`, `HK$`); after it, it is one
currency sign.

One character, of any kind but a line feed: a space, a tab, a no-break,
thin, narrow or ideographic space. The text is cut into lines on a line
feed, so a sign and a figure on two lines are never read together. It is
the allowance a sign already has after a minus or a triangle
(`negativeBefore`) and where it touches a figure (`MARK_BEFORE_FIGURE`,
`MARK_AFTER_FIGURE`).

`isCreditMarked` is as it was: parentheses are a credit where either
pattern found a sign inside them, or where the figure is written like
money. So `(16,04 €)`, `(€ 16,04)`, `(16.04 $)`, `($ 16.04)`,
`(US$ 16.04)`, `(HK$ 16.04)`, `(¥ 1,280)` and `(1,280 ¥)`, in plain or
fullwidth parentheses, read as a credit at 0.5 (`CREDIT_MARK_GRADE`). A
figure grouped with a narrow or a no-break space is one figure, and reads
whole as a credit.

What follows from it, each reading recorded by running it:

- The slip reads 16.04 as a credit at 0.5: over items printed negative or
  not, with its label or alone on its line, and as
  `Storno / Summe (€ 16,04)`. Its amount keeps the tier's 0.8.
- A discount in the print is a figure printed negative, and 0188's rule
  takes it off the larger figure:
  `Jacke 59,99 € / Rabatt (10,00 €) / Summe 49,99 €` reads 49.99 at 0.6,
  `'discount'`.
- A total printed again in the print is its marked copy. The direction is
  twinned at 0.3 and the type is asked: `Summe 16,04 € / (16,04 €)`.

The device lanes needed no change. On the regex lane a credit at 0.5 files
the row as income with its type graded 0.5, under the bar, so the review
asks. On the model lane, where the model reads the same total, `typeVerdict`
does what it did for the glued print: a model that says refund files income
at 0.6, one that names no kind income at 0.5, and one that says purchase
keeps the row an expense with its type asked at 0.3.

### A colon parts no date

`DATE_SEPARATOR` no longer takes a colon, plain or fullwidth (`:`, `：`).
Both patterns built on it follow, year first (`YEAR_FIRST_DATE`) and year
last (`YEAR_LAST_DATE`). A colon joins the parts of a time and never those
of a date.

- `Shop / 10:15:26 01/15/2026 / Total $5` reads 15 January 2026 at 0.9. So
  do the date on the line under the time's
  (`Time 10:15:26 / Date 15.01.2026`), `1:15:26 PM 1/15/2026`, and the date
  after a time written with fullwidth colons, year last or year first.
- `01/15/2026 10:15`, `01/15/2026 10:15:26` and `15/01/2026 10:15` read
  15 January 2026 at 0.9, `30/10/2026 10:15:26` reads 30 October, and
  `15.01.2026 09:05` reads 15 January.
- A time printed alone reads no date. The row is dated today and its date
  is asked, as on any receipt that prints none.

A date that is read leaves the amount hunt, and a time that read as a date
left with it. A time no longer leaves that way. Where its colons are plain
the clock rule (`CLOCK_BEFORE`, `CLOCK_AFTER`) keeps its parts from being
read as money or counted against a total, as it always did for a time of
hours and minutes. That rule is unchanged, and what it does not cover is
listed under Consequences.

### The battery takes an array of its own, and the harness no class

`src/app/core/services/receipt-text-parser.battery.spec.ts` gains a fourth
array, `ADR_0286`, rows C181 to C196, with its own case for moved readings
and its own two lists. The rows and lists of the sixty, of [0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)'s
thirteen and of C1 to C180 are not touched: no reading of theirs moves
under either rule.

`scripts/measure-receipt-parser.mjs` is not changed by either rule. It
already prints the sign-after form in three classes and a time after a
date in two of the classes whose date it judges. What it does not print is
held by named rows, and listed under Known gaps.

### Where it is held

- **The parentheses.** `receipt-text-parser.spec.ts`, under *which way the
  money moved*: *reads accounting parentheses as a credit where the
  currency sign stands one space from the figure, before or after it*;
  *reads a euro refund slip whose total alone stands in spaced accounting
  parentheses as a credit*; *reads the euro refund slip as the device
  returns it, every figure in spaced accounting parentheses, as a credit*;
  *asks about the type where a total is printed again in spaced accounting
  parentheses*. Under *amount extraction*, *beside a price*: *reads the
  total a discount printed in spaced accounting parentheses leaves, under
  the bar*. One older case moved with the rule and was re-pinned in the
  rule's own commit: in *reads a sign's capitals and the receipt's currency
  code as money, not a word*, `Total (US$ 12.50)` under a 5.00 item went
  from a purchase with no type grade to a credit at 0.5.
- **What the parentheses leave.** The same file: *reads no credit from a
  space against either parenthesis, two spaces before the sign, the
  receipt's currency code, or a figure grouped with a plain space, the
  known gap*; *keeps a currency's letters inside the parentheses a label,
  and asks about the type*.
- **What the parentheses cost.** *reads the net under a total and a tax
  printed in spaced accounting parentheses, flagged, the cost*; *reads a
  regular price in spaced accounting parentheses that outranks the total as
  a credit, the known gap*; and *reads a word that is also a currency code
  as the capitals of the sign it is glued to, the known gap*, which gained
  `(ALL$ 15.00)`.
- **The device lanes.** `native-receipt.service.spec.ts`. On the regex
  lane, under *which way the money moved*: *files a total in accounting
  parentheses with its sign one space after the figure as income, graded
  for review*; *files the euro refund slip as the device printed it, its
  figures after its labels, as income, graded for review*. On the model
  lane, under *when the model says which way*: *keeps a purchase the model
  read an expense when its total prints in spaced accounting parentheses,
  graded for review*; *grades a refund the model read higher when spaced
  accounting parentheses agree, still under review*; *files a total in
  spaced accounting parentheses as income where the model names no kind,
  graded for review*; *asks about the type of a purchase the model totals
  right under a figure in spaced accounting parentheses, the cost*.
- **The colon.** `receipt-text-parser.spec.ts`, under *date extraction*,
  *beside a price*: *reads the date printed after a time with seconds*;
  *reads the date printed before a time of hours and minutes, and of
  seconds*; *reads the date printed after a time written with fullwidth
  colons*; *reads no date out of a time printed alone*; *reads no date
  whose only marks are colons, the known gap*. One older case moved with
  the rule: *reads a date wherever one to three marks or spaces part three
  short numbers, the known gap* keeps `Item 2 5 10`, and lost the half that
  pinned `10:15:26 01/15/2026` as 15 October at 0.5.
- **What the colon costs.** Under *amount extraction*, *beside a price*:
  *reads the largest part of a time with seconds as the amount on a receipt
  with no currency mark, the cost*; *asks a refund as a purchase where a
  part of the time with seconds on its total's line equals a whole-number
  total, the cost*; *keeps no part of a time written with fullwidth colons
  out of the amount hunt, the known gap*.
- **The battery.** `receipt-text-parser.battery.spec.ts`: *reads the rows
  of ADR 0286 as recorded, ${layout}*; *leaves silent only the rows ADR
  0286 records as known gaps*; *leaves silent in the stricter sense only
  the rows ADR 0286 records*.
- **On the emulators.** `native-receipt.service.smoke.spec.ts`, the lane
  over the live catalog, with Vision's text and the model's answer stood
  in for: *files a slip whose total stands in accounting parentheses, a
  space after its sign, on the income side of the live catalog, refusing
  the expense entry the model named*. `import-wizard.smoke.spec.ts`, a scan
  handed to the review as the camera hands one over: *an on-device scan of
  a refund slip whose total stands in accounting parentheses, a space after
  its sign, reaches the review card as income, with its type flagged and
  its amount not*; *an on-device scan whose date is printed before a time
  of hours and minutes reaches the review card on the day printed, 15
  January 2026*.

Every parser reading above was read in `America/New_York` and
`Asia/Tokyo`, month first and day first, and is the same in all four.
Journey 221 of [e2e.md](../e2e.md) read both rules on a review card, and
device journeys D7 and D8 a picture of the slip, before the parentheses
rule and after it. What they found is under What the browser and device
runs found.

## The score

The battery's sixty receipts, 0185's thirteen and 0186's counterexamples,
C1 to C180: no reading moves, in either layout, so their scores and lists
stand as 0189 states them.

The sixteen new rows, C181 to C196, nine refunds and seven purchases, in
0185's columns:

| Parser | Refunds: credit / 0.3 / debit 0 | Purchases: debit 0 / 0.3 / credit | Corrections | Silent rows | Silent, stricter sense |
|---|---|---|---|---|---|
| 26.12.205, joined | 0 / 0 / 9 | 7 / 0 / 0 | 14 | 11 | 12 |
| this record, joined | 5 / 0 / 4 | 4 / 2 / 1 | 10 | 3 | 5 |
| 26.12.205, split | 0 / 0 / 9 | 7 / 0 / 0 | 14 | 9 | 12 |
| this record, split | 3 / 0 / 6 | 4 / 2 / 1 | 12 | 3 | 7 |

Silent as 0185 scored it, in both layouts: C190, C191 and C192, the three
prints the rule leaves. Silent in the stricter sense, joined: those three,
C187 (a regular price in the print, read as a credit) and C193 (below).
Split, C182 and C184 besides: the split layout leaves a sign printed
before its figure on the line above it, so the figure stands beside no
sign and in no parentheses the parser reads. C189 is the one row that read
right with no flag and reads wrong, flagged. C196 reads the same before
and after: what it holds is said under Things that only became apparent
while building.

The harness, 3,000 receipts a class. Each rule was measured while it was
the newest in the tree, against the commit before it: the parentheses at
`87b55bbb` against `7d2c36e1`, the colon at `c2684b2f` against `87b55bbb`,
each side graded by its own lane module. Every row either rule moves,
silent before → after:

| Class | Rule | Joined | Split | Right, newly flagged | Right → wrong | Dates read right, joined |
|---|---|---|---|---|---|---|
| Refunds | parentheses | 186 → 0 | 186 → 0 | 0 | 0 | |
| Discount printed negative | parentheses | 591 → 281 | 591 → 281 | 0 | 0 | |
| Refund total as an aside | parentheses | 233 → 16 | 233 → 16 | 0 | 0 | |
| Date elsewhere | colon | 0 → 0 | 7 → 7 | 0 | 0 | 2,942 → 2,987 |
| Wrapped date | colon | 235 → 234 | 338 → 338 | 0 | 0 | 1,468 → 1,539 |
| The other twenty-six classes | either | unchanged | unchanged | 0 | 0 | unchanged |

- **The parentheses.** 310 of the marked discounts in each layout read a
  wrong amount and read the right one; the refunds and the asides leave the
  silent column on their direction, with the amount as it was. Two
  purchases of the discount class in each layout have their type newly
  asked. On the model lane that class keeps 299 wrong answers at or over
  the bar in each layout where it kept 609. The six sets: 45,279 read
  silently before and 42,153 after, 1,342 wrong readings are right, no
  right reading is newly flagged or turned wrong, and 16 purchases have
  their type newly asked. The fixed set reads 2,695 joined and 4,403 split
  where it read 2,964 and 4,672.
- **The colon.** The split layout does not move: 2,845 and 1,539 dates
  read right before and after. No date read right before is lost, and none
  is newly read wrong at or over the bar, in any class. One wrapped-date
  receipt's amount goes from silently wrong to right. On the model lane one
  right answer of the date-elsewhere class that was flagged no longer is,
  36 → 35 joined. The six sets read 42,153 silently on both sides, and
  three right model answers that were flagged no longer are. The fixed set
  does not move: 2,695 and 4,403.

The record's four runs, `origin/main` (`5f51e8a4`, 26.12.205) against the
tree at `265d122c`, at seed 20261114 in `America/New_York` and
`Asia/Tokyo`, month first and day first. `origin/main` holds no lane
module of its own, so both sides are graded by the tree's, as 0285
describes. The five class rows are as above, both rules together. The six
seeded sets, 480,000 readings over both layouts, and the fixed set:

| Set | Joined | Split |
|---|---|---|
| 1 | 2,941 → 2,691 | 4,692 → 4,442 |
| 2 | 3,029 → 2,754 | 4,687 → 4,412 |
| 3 | 2,906 → 2,656 | 4,610 → 4,360 |
| 4 | 2,916 → 2,635 | 4,646 → 4,365 |
| 5 | 2,890 → 2,654 | 4,599 → 4,363 |
| 6 | 2,853 → 2,582 | 4,510 → 4,239 |
| The fixed set of 0285 | 2,964 → 2,695 | 4,672 → 4,403 |

Summed, the six sets read 45,279 silently before, which is the figure 0189
ended on, and 42,153 after. 1,342 wrong readings are right. No right
reading is newly flagged and none is turned wrong. 16 purchases have their
type newly asked. On the model lane, per figure printed, 201,252 wrong
answers stood at or over the bar before and 199,916 after, and 117,017
right answers were flagged before and 117,014 after.

The fixed set (digest `546a059ed91b`, 31 classes, seed 552, 40,000
receipts) starts from the baseline 0285 holds for `origin/main`, 2,964
joined and 4,672 split. In each layout 101 wrong readings are right and one
purchase has its type newly asked; the model lane keeps 15,861 and 17,685
wrong answers where it kept 15,962 and 17,786, and flags the same 8,088
and 11,304 right ones.

**No receipt newly reads silently**, in any class, set or layout of any of
the twelve runs, so none that read right before does. Each run ends *No
receipt newly reads silently.* and exits 0. Within each group of four the
tables are the same line for line: the two zones and the two day orders
read alike.

Beyond the harness, which prints neither seconds nor a fullwidth colon, the
colon rule was read once on a grid of 43,520 texts written to press on it,
the parser before the rule against the parser with it: times in plain and
fullwidth colons and with a space after each colon, before, after and
apart from a date, on and off the line of a purchase's or a refund's
total. The counts are the same in both zones and both day orders. No text
newly read silently, no date was lost, and none was newly read wrong at or
over the bar. Dates read wrong at or over the bar fell from 4,416 to none,
and 8,208 dates were newly read right. 1,451 right readings turned wrong
and 1,052 right ones were newly flagged, none of them silently, and 504
wrong readings turned right. The grid was written around the costs listed
under Consequences, and the readings it printed of those that turned are
of them: a refund asked as a purchase beside a time one of whose parts
equals its total, and a right total flagged as a count beside a time in
fullwidth colons.

The generated receipts are built from the classes the rules were written
for, so their shares say what a rule does to a class, not how often a real
receipt is one.

## What was rejected

- **Taking the sign only after the figure.** It is all the generated
  receipts print, so it is all the harness counts. `(€ 16,04)` and
  `($ 16.04)` are the same typography with the sign on the other side. The
  sign-before print is held by named rows (C182, C184) and by the first
  case under Where it is held.
- **Anything wider than one character.** A space against either
  parenthesis, two spaces, the receipt's currency code in place of a sign.
  The wider the pattern, the nearer it comes to a count or a note in
  parentheses beside a price. None was measured; each is pinned as it
  reads.
- **A narrower class than any white space.** The allowance also takes a
  carriage return, a vertical tab, a form feed and the two Unicode line
  and paragraph separators where one stands inside a line. It is the
  allowance `negativeBefore` has, no text of the spec, the battery, the
  harness or the device's readings holds one, and a narrower class would
  be a rule of its own to measure.
- **Reading a labelled aside as a refund.** `REFUND / (Total $64.79)` is
  still a purchase whose type is asked. A labelled aside is a refund only
  by its label, and 0185's rejection of the restatement rule stands.

## Consequences

- A euro refund slip reaches the review card as income with its type
  asked: on the regex lane, and on the model lane where the model reads
  the same total and does not call it a purchase. Where it does, the row
  stays an expense and its type is asked.
- A receipt that prints a time with seconds before its date, or a time
  after it, is dated the day it prints, at 0.9.
- **A regular price or a points balance in the print that outranks the
  total reads as a credit at 0.5**, as the glued print already did:
  `Summe 12,50 € / Statt (15,00 €)` reads 15, and `Was ($ 79.99)` and
  `Points (1.250 €)` under a smaller total read the same way. Each read the
  same wrong amount before, as a purchase with nothing asked; the row is
  now filed as income on the regex lane with its type asked. Pin: *reads a
  regular price in spaced accounting parentheses that outranks the total as
  a credit, the known gap*, and C187.
- **A total printed over a tax in the print and its net reads the net.**
  `Summe 16,04 € / MwSt (2,56 €) / Netto 13,48 €` reads 13.48 at 0.6,
  `'discount'`, where it read 16.04 at 0.8: a right reading with no flag
  becomes a wrong one, flagged (C189). The tax is a figure printed
  negative and the discount rule takes it off the total, as it already did
  for the glued `(2,56€)`. With a percent figure on the tax's line the
  total was flagged before, as a count, and is 13.48 at 0.6 now (C188).
  Joined, `Total $ 10.80 / Net $ 10.00 / Tax ($ 0.80)` reads 10 at 0.6
  where it read 10.80 at 0.8. The harness prints no such receipt, so its
  zeros do not cover this. Pin: *reads the net under a total and a tax
  printed in spaced accounting parentheses, flagged, the cost*.
- **`(ALL$ 15.00)` under a total reads as a credit**, as `(ALL$15.00)`
  does. Pin: *reads a word that is also a currency code as the capitals of
  the sign it is glued to, the known gap*.
- **A discount in the print equal to the total asks about the type.**
  `Item 139,90 € / Discount (69,95 €) / Total 69,95 €` reads 69.95 at 0.6
  with its direction at 0.3, where it read 139.90 with no flag (C195), as
  the glued `($69.95)` reads. The harness's marked-discount class holds
  the purchases the harness counts as newly asked, two a layout. Read one
  by one in the class as the harness writes it, both are of this shape: a
  discount or a gift card of half the subtotal, whose figure equals the
  total. Pin: the second half of *reads the total a discount printed in
  spaced accounting parentheses leaves, under the bar*.
- **On the model lane a purchase the model totals right under a figure in
  the print gains a type question.** The parser reads the figure in
  parentheses as a credit on another total than the model's, so the row
  stays an expense with its type at 0.3. Its amount was already flagged
  before the rule, since the parser and the model read different totals.
  Pin: *asks about the type of a purchase the model totals right under a
  figure in spaced accounting parentheses, the cost*.
- **A date whose own marks are colons is not read.** `2026:01:15` and
  `15:01:2026` read 15 January 2026 at 0.9 and now read no date. Pin:
  *reads no date whose only marks are colons, the known gap*.
- **On a receipt with no currency mark a part of a time with seconds can
  be read as the amount.** `Shop / 10:15:26 / Total 5` reads 26 at 0.3
  where it read 5 at 0.3, and `Shop / 10:15:05 / Tea 2 / Total 2` reads 15
  at 0.3 where it read 2. Flagged before and after. This reaches only a
  time that used to read as a date that has been, and so left the amount
  hunt. Any other time already read this way: `Shop / 13:45:50 / Total 5`
  reads 45, flagged, before the rule and after it. Pin: *reads the largest
  part of a time with seconds as the amount on a receipt with no currency
  mark, the cost*.
- **A refund is asked as a purchase where its total's line carries a time
  with seconds and one part of the time equals a whole-number total.**
  `REFUND / 10:14:26 TOTAL -$14.00` reads a debit at 0.3 where it read a
  credit at 0.5, with the time before or after the total and with the total
  in a minus or in parentheses. The part is an unmarked copy of the total,
  as half of a time of hours and minutes already was. Where no part equals
  the total, or the time has a line of its own, the refund stays a credit.
  Pin: *asks a refund as a purchase where a part of the time with seconds
  on its total's line equals a whole-number total, the cost*.
- **A time written with fullwidth colons is not kept out of the amount
  hunt.** The clock rule reads a plain colon touching a digit. Alone,
  `10：15：26` reads as an amount of 26 at 0.3 where it read none. On a
  total's line a part larger than the total flags a right total as a count
  would: `Shop / 10：15：26 Total $5.00` reads 5 at 0.6, `'count'`, where it
  read 5 at 0.8. The plain colon leaves it at 0.8. Pin: *keeps no part of
  a time written with fullwidth colons out of the amount hunt, the known
  gap*.
- **Read, and pinned by no case:** a time OCR returns with a space after
  each colon (`10: 15: 26`) behaves as the fullwidth one does. On a
  refund's total line either of them, with a part larger than the total,
  turns the refund into a purchase asked at 0.3 with its amount flagged at
  0.6 as a count, where it read a credit at 0.5 at 0.8
  (`REFUND / 10：15：26 TOTAL -$14.00`); a fullwidth time of hours and
  minutes already read that way. And
  `REFUND / 10:15:26 01/15/2026 TOTAL -$15.00` goes from a credit at 0.5
  to a debit at 0.3.
- Two gains came unasked. `Shop / 01/15/2026 10:15 Total $5.00` reads 5 at
  0.8 where it read 5 at 0.6 as a count (read, and pinned by no case), and
  `15.01.2026 09:05` over `Total 5,00 €` reads its total at 0.8 where it
  read it at 0.6, `'unmarked'`.
- The web build never runs the parser. Both rules, and the move of the
  amount grades 0285 records, reach iPhones only with a native build.

## What the browser and device runs found

### Journey 221, on 26 December 2026

Emulators only, as Alex, at the pane's 1024 by 768, in English, Japanese
and Traditional Chinese, served from this branch's checkout; the bundle
named `demo-home-account` alone. Journey 221 of [e2e.md](../e2e.md) is
diagnostic-grade, as journeys 110, 117 and 118 are: the page answers for
Vision and for the on-device model, and five of the readings are handed
to a real review card, one card a reload. It was read twice that day, on
the trees at `916c13ee` and `c53d258c`, and neither reading was in view:
the app's window was off screen at the first, and the page drew no frame
at the second. What is read is the lane's result and each card's DOM,
flushed first. The second reading took the lane's ten readings and the
first card, and each was the first reading's, figure for figure.

The lane's readings with no model answering, each text under a merchant's
line and, in the first five, the date line `2026-01-15`:

| The text | The reading | Amount, date, type |
|---|---|---|
| `Milch -7,02 € / Brot -9,02 € / Summe (16,04 €)` | 16.04 EUR, income | 0.8, 0.9, 0.5 |
| the same with `Summe (€ 16,04)` | the same | the same |
| `Shoes $59.99 / Discount ($ 10.00) / Total $49.99` | 49.99 USD, expense | 0.6, 0.9, none |
| `Summe 16,04 € / (16,04 €)` | 16.04 EUR, expense | 0.8, 0.9, 0.3 |
| journey 110's labelled aside | 120.50 USD, expense, unchanged | 0.6, 0.9, 0.3 |
| `10:15:26 01/15/2026 / Total: $12.50` | 12.50 USD, expense, 15 January 2026 | 0.8, 0.9, none |
| `01/15/2026 10:15 / Total: $12.50` | the same | the same |

With the page's model answering 16.04 EUR over the first text, a model
that says purchase kept the row an expense with its type at 0.3, one that
says refund filed income at 0.6, and one that names no kind filed income
at 0.5. The amount and the date stood at 0.8 each, all three times.

The cards:

- **The sign after the figure.** `+€16.04`, EUR, *Income*, the type toggle
  flagged and named *Double-check income or expense — the scan could not
  tell a purchase from a refund for certain. Income for e2e-221 Laden*; in
  Japanese and Traditional Chinese the name read in the reader's language.
  No flag on the amount or the currency. The date chip read *Jan 15, 2026*,
  flagged as any date that is not today is.
- **The discount.** `-$49.99` with the flag *Double-check this amount —
  the scan could not read it for certain*, *Expense*, no type flag.
- **The total printed again.** `-€16.04`, no amount flag, *Expense* with
  the type flag.
- **A time before the date, and a date before a time.** `-$12.50` and the
  date chip *Jan 15, 2026* on both, with no flag on the amount or the type.

The sign before the figure, the labelled aside and the model's three
answers were read at the lane and on no card. Nothing was imported, and
the language was put back on English.

### What the device read of the spaced print

Device journeys D7 and D8 of [e2e.md](../e2e.md#device-journeys). The
iPhone 17 simulator, on iOS 26.2, read a picture of the `refund-euro`
fixture of `docs/model-probe` in the native build, signed in to production
and read-only: once before the rule and once after it.
[0287](0287-what-the-device-reads-from-the-japanese-receipt.md) holds both builds and the
Japanese receipt the same sessions read.

**D7, on 25 December 2026, on `origin/main`'s parser.** The build was of
the tree at `e068aae3`, whose parser and device lane are `origin/main`'s,
with the lines 0287 describes added to print the recognised text and the
lane's reading.

- **The text.** Twelve blocks at the recogniser's confidence 1. Each
  figure came back as `(`, the digits with their comma, exactly one plain
  space (U+0020), `€` and `)`: `(14,99 €)`, `(14,99 €)`, `(1,05 €)`,
  `(16,04 €)`. Vision kept the print's spacing. It also returned the price
  column after every label, so the total stands alone on the last line.
- **The lane.** The device reported the on-device model available and the
  model failed to generate, so the regex lane structured the scan.
- **The reading, on `origin/main`'s code.** 16.04 at 0.8, a debit graded
  0, in EUR, dated 28 September 2026 at 0.9.
- **The card.** *HARBOUR SUPPLIES*, -€16.04, EUR, Expense with no type
  flag and no amount flag, category *Other*, the date chip flagged: the
  refund filed as spending, with nobody asked about its type.

**D8, on 26 December 2026, on this record's parser.** The build was of the
tree at `c53d258c`, with no such line in it. The same picture, and the
regex lane again, the model having failed to generate.

- **The card.** *HARBOUR SUPPLIES*, +€16.04, EUR, Income with the type
  flag and no amount flag, category *Other Income*, the date chip flagged:
  the refund filed as income, and its type asked about.
- **What was not printed.** The recognised text and the lane's grades.
  The card is what D8 read.

Nothing was imported in either session, and each card was left by the
bottom bar's *Dashboard*. The text is pinned as D7's build printed it, a
line a block, three times: the parser's case reads 16.04 in EUR as a
credit at 0.5, battery row C194 the same amount and direction, and the
regex lane's case files it as income, 16.04 in EUR, with its type at 0.5.
D8's card is that reading on the device.

## Departures from the issues

- **The older battery lists are not re-recorded.** #552 asks every shape
  taken up to re-record the battery's pinned lists and score rows. No older
  row moves, so the new rows stand in an array of their own with their own
  lists and their own score.
- **A reading #552 does not name is taken**: the date printed before a
  time.
- **The 233 are 16, not none.** #552 counts the 233 refund asides as the
  spaced print. The 16 left are another shape of that class (C193).
- **The refund print is read on both sides of the figure.** #552 and #464
  name `(16,04 €)` and `(€ 16,04)`; the rule also reads the sign with its
  capitals and any single white-space character.
- **Zero, not "none that read right before".** #552's fourth box asks only
  that no newly silent receipt read right before. No receipt is newly
  silent at all, so nothing is accepted by name as 0189 accepted its nine
  and eleven.
- **No harness class was added for either rule**, and no cash shape was
  taken up. The cash shapes stand as they were.

## Things that only became apparent while building

- The harness's *wrong → right* column counts amounts. The refunds and the
  asides leave the silent column, 186 and 217 of them, with nothing in that
  column: what was fixed is their direction.
- The colon rule's own run has the parentheses rule on both sides, so its
  six sets read 42,153 before and after, not 0189's 45,279.
- The battery row first written for the colon rule could fail on neither
  rule. C196 now puts the time and the date on the total's line. Joined, it
  reads 5 at 0.6 as a count where the clock rule is taken away; split, the
  total's figure has a line of its own and nothing can be counted against
  it. Its recorded reading is the same before the colon rule, when the time
  left the amount hunt as a date. So the row holds the clock rule under the
  colon rule, and the colon rule's own proof is its eight parser cases.
- Running the fullwidth time showed more than reading it had: on a total's
  line it flags a right total, which the plain colon does not.
- The case title says *the largest part* of a time. That is true of its two
  texts and not of every time: `13:45:50` over `Total 5` reads 45.
- The rule's first JSDoc said the one character is never a line break. The
  text is cut on a line feed alone, and the sentence now says so.
- The device handed the slip back with its figures after its labels, which
  no hand-written case had. The slip is pinned in that order.

## Known gaps

### The parser: the fourteen shapes of #552

One is closed here and one narrowed. Twelve stand as they were, pinned and
unchanged by this record. For each: its pin, and whether a rule for it was
measured and turned down, it has no typography to read, or it stands
unmeasured. The harness's counts are of 3,000 receipts a class, joined and
split, and are the same on both sides of this record's runs unless said.
#552's two counts, the 189 and the 591, are restated under 5 and 2.

From 0188:

1. **A saving printed with no mark of its own under a larger item**
   (`Item 1 $3.00 / You saved $1.00 / Total $2.00`, C152), **and a saving
   larger than the total, marked or not** (P44, P45). Pins: *reads the item
   where the saving prints no mark of its own, or the larger item is not
   the first, the known gap*; *reads a saving larger than the total as the
   total, a refund where it is printed negative, the known gap*. Measured
   and turned down by 0188: flagging it closes 886 of the 2,309 discounts
   printed unmarked and flags 1,411, 1,498 and 1,430 of each 3,000 totals
   printed above their parts. The class still reads 2,309 and 2,310
   silently. The larger saving has no typography to read: printed negative
   it is the largest figure with a credit's mark, which is how a refund
   prints its total.
2. **A discount where the larger item is not the first and no subtotal is
   printed** (`Bread $1.10 / Milk $4.80 / Coupon -$1.50 / Total $4.40`).
   Pin: the second text of the first case above. Unmeasured: no rule for
   it has been run. 0188 counted the 591 marked discounts the harness read
   silently among its shapes; the parentheses rule turns 310 of them
   right, and 281 are left.
   *Narrowed by
   [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md):
   the items printed above the largest are added before the discount is taken
   off, and of the 281 marked discounts 134 are left, each a saving larger than
   any item.*
3. **A total printed bare before a smaller figure with nothing, or only
   marks or a percent figure, between them, over its tax** (C120, C178),
   **and any bare total split onto a line of its own** (C121, split). Pin:
   *reads a total printed bare beside a smaller figure with no word between
   them as that figure, unflagged where the smaller or the read one is
   printed again, the known gap*. No typography to read: 0188 kept the pin
   because neither a sum nor an order tells it from `Pack 12 $0.96` over
   `Total $0.96`. The bare-total class reads 1,007 and 1,966 silently.
4. **A sign spaced from two bare figures on a receipt of one priced line,
   or split from its figures** (C66, split). Pin: *reads the larger of two
   bare figures a sign is spaced between where neither is printed again,
   the known gap*. No typography to read: neither figure is printed again.
   The spaced-sign class reads 247 and 2,077 silently.
5. **Cash where an item equals the change, cash printed above its total,
   and cash where neither the total nor the change is beside a currency
   mark** (`Total 12 $0.96 / Cash $20.00 / Change 8`). Pins: *reads the
   cash where an item equals the change, or the cash is printed above the
   total, the known gap*; *reads the cash where neither the total nor the
   change is beside a currency mark of its own, the known gap*. Unmeasured:
   they stand as they were. The cash classes read 7, 189 over a round total
   and 6 with an unmarked change silently, in each layout.
   *Narrowed by
   [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md):
   cash between a total and a change that both print no mark gives way to the
   total, at 0.6. An item that equals the change, and cash printed above its
   total, still read the cash.*

From 0189:

6. **A date glued after a currency sign** (`€15.01.26`), not read, and day
   first with dots read as one figure of money. Pin: *reads no date glued
   after a currency sign, and reads a day-first one as one figure of money,
   the known gap*. Measured and turned down by 0189: 31 and 33 receipts
   newly silent a run, against 9 and 11. The class reads 777 and 780
   silently and none of its dates.
7. **A run that holds a whole price before the sign after it**
   (`Summe (2) 12,10 €`, C168). Pin: *reads a run that holds a whole price
   before its sign as a date, and loses that price, the known gap*.
   Measured and turned down by 0189 in its broad form, barring every run
   that holds a price: 52 receipts newly silent. No narrower rule has been
   measured.
   *Narrowed by
   [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md):
   a run that also holds a parenthesis is no date where every other figure
   printed is money after it that repeats its price, or there is none. C168,
   whose items stand over it, a price in a run with no parenthesis, and one over
   a tax, still read as a date.*
8. **A date whose year wrapped with no mark beside the break** (`28.09`
   over `26`, C149 split). Pin: the third text of *reads no date across a
   line break where the next line starts a price, a negative figure or a
   bare year*. No typography to read: with no mark beside the break, the
   next line's number is a figure. The wrapped-date class reads 234 and
   338 silently, and 1,539 of its 3,000 dates right in each layout.
9. **A two-digit-year date printed year first whose day-first reading is a
   day that has been** (`26.10.15` reads 26 October 2015). Pin: *reads this
   month's date printed year first, and an older one day first as it always
   did*. No typography to read: both orders are days that have been. It is
   graded 0.5, under the bar, so the date is asked.
10. **A time printed before the date on its line**
    (`10:15:26 01/15/2026`). **Closed here**: *reads the date printed after
    a time with seconds*.
11. **A total printed as a bare whole number beside signed lines**
    (`合計 3点 980` over `内税 ¥72`, C92). Pin: *reads a total printed as a
    bare whole number over its tax as the tax, the known gap*. Unmeasured:
    0189 turned it down without a count, since a store or receipt number
    on another line looks the same.
    *Measured by
    [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md):
    a narrow flag catches all 3,000 of its class and newly flags 1,177 of 3,000
    store numbers over a total read right, in one run. It is not taken, and
    #701 holds the question.*
12. **A regular price printed with no parenthesis** (C37), **and a word
    that is also a currency code glued to its sign** (`(ALL$15.00)`). Pins:
    *reads a regular price printed with no parenthesis as the total, the
    known gap*; *reads a word that is also a currency code as the capitals
    of the sign it is glued to, the known gap*. No typography to read: the
    price carries no mark, and `ALL` is a currency's code, told from a
    word only by reading it. No rule for either has been measured.
13. **A refund whose total is a labelled aside.** **Narrowed here.** The
    spaced parentheses are read, and the class reads 16 silently where it
    read 233. The labelled aside is still asked about and not read as a
    refund (`REFUND / (Total $64.79)`, C30, C40): it has no typography to
    read, being a refund only by its label. The 16 print no spaced sign,
    and read the same before the rule. Read one by one in the class as
    the harness writes it, each is a refund whose round total loses to an
    item printed with no minus, which the cash-tendered rule reads in its
    place. Seven print the total negative inside labelled parentheses
    (`REFUND / Latte ¥3,183 / Bento ¥4,887 / (Refund -¥8,070)` reads 4,887
    at 0.6 as a debit graded 0), and nine in accounting parentheses with
    the sign glued (`REFUND / Tea -¥3,587 / Latte ¥4,638 / (¥8,225)` reads
    4,638 the same way). Pin: C193, for the first form; the second has no
    battery row.
    *Narrowed by
    [0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md):
    the 16 are asked about their type, graded 0.3, the amount still the item's
    and still flagged. The labelled aside is still no refund.*
14. **The nine and eleven receipts of the sets 0189 names, and the
    split-layout shapes they belong to.** Measured by 0189 and accepted
    there by name; this record adds none. A sign spaced from two bare
    figures and split from them is pinned by C66, split, and the second
    text of the case under 4. A price split from its code onto a line of
    its own (`Soap 2 JPY` over `982`) has no row of its own.

### The parser: what the two rules leave

- **Around the parentheses**, pinned (C190 to C192 and the case named
  under Where it is held): a space against either parenthesis
  (`( 16,04 € )`), two spaces between the sign and the figure, the
  receipt's currency code in place of a sign (`(16.04 EUR)`), each read as
  a purchase graded 0; and a figure grouped with a plain space,
  `(1 234,56 €)`, which reads 234.56 as a purchase, before and after. A
  currency's letters inside (`(16,04 Euro)`, `(1,280 円)`) stay a label,
  and the type is asked.
  *Narrowed by
  [0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md):
  the receipt's own code, and one space against either parenthesis with a sign
  or that code inside, ask about the type, and a figure grouped with a plain
  space reads whole and as a credit where no other money is printed, or only that
  figure again. Under its items, over its tax or beside a unit price it still
  reads as here. Two spaces, and a space with neither inside, read as before.*
- **Split**, a sign printed before its figure is parted from it, and the
  refund reads as a purchase graded 0 with its amount at 0.5 (C182, C184),
  before and after.
- **Read, and pinned by no case:** a sign wrapped onto the line after its
  figure (`Total (16,04` over `€)`) reads 16.04 at 0.5 as a debit graded
  0, before and after; split, `(ALL$ 15.00)` under `Total $12.50` reads
  12.50 at 0.6, `'unmarked'`, and the receipt's currency is read as ALL in
  both layouts.
  *Closed by
  [0324](0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md):
  each has its pin, and each still reads as it did.*
- **Around the colon**: the costs under Consequences, of which the
  colon-and-space time and the fullwidth time on a refund's total line are
  pinned by no case.
  *Closed by
  [0325](0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md):
  both are pinned at the reading they had.*

### The model lane

- The harness's *type newly asked* column counts the parser's direction.
  The type question a model's purchase gains under a figure in the print
  is counted by no run; one case holds it.
- #552's three model-lane lines are grading policy and are as 0189 lists
  them. No model-lane grade changed here.

### The measurement

- As in 0188 and 0189: generated receipts, four currencies, Latin labels.
- **What the harness cannot count for these two rules.** It prints no
  receipt with seconds, no fullwidth colon, no tax in spaced parentheses
  over a net, and no sign spaced before its figure inside parentheses.
  Named rows and cases hold those: C196 and the colon's cases; C189 and
  C188; C182 and C184. The grid of 43,520 texts was read once, outside the
  harness, and is not kept in the repository.
- The six sets' *before* is 0189's *after* because no class was added
  between the two records. A class added later moves them again; the fixed
  set is what the next record compares with.

### The browser run

- Journey 221 answers Vision and the on-device model from the page. No
  photo is read and no device is driven there.
- The second reading took the lane and one card. The sign before the
  figure, the labelled aside and the model's three answers were read at
  the lane alone, in both.
- Neither reading was in view. The cards were read at 1024 by 768 alone,
  and only the first of them in Japanese and Traditional Chinese.

### The device

- One simulator and one picture, picked from the simulator's photo
  library: no camera and no paper. Two sessions, one on each side of the
  rule.
- D8 read the card and not the text. That the picture comes back with
  exactly one space is D7's reading, of the day before. The rule's reading
  of that text is held by the three pins, and D8's card agrees with them.
- The on-device model generated nothing in either session, so no model has
  been seen reading this slip on a device. The model's three answers are
  journey 221's, from the page.
- The colon rule was read on no device. The pictures the two sessions read
  print their date year first before a time of hours and minutes, which
  read the same day before the rule.
