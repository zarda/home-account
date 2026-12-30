# 287. What the device reads from the Japanese receipt

**Status:** Accepted · **Date:** 2026-12-26 · **Issues:** #604

Reference documentation lives in
[../receipt-import.md](../receipt-import.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md),
[../model-probe/README.md](../model-probe/README.md) and
[../e2e.md](../e2e.md).

On 2026-11-27 the iOS app read the Japanese test receipt, `jp` of
`docs/model-probe/receipts.html`, as -¥1,000, the cash handed over, where
its 合計 prints ¥538. Neither the text the device recognised nor the lane
that structured it was read that day, and #604 asks for both. They were
read on 2026-12-25, in the native build on the iPhone simulator, as device
journey D7. The device returns the receipt's price column apart from its
labels, after every other line, with a middle dot where each of the
column's six yen signs is printed. Every scan was structured by the regex
lane, after the on-device model failed to generate. The released parser
reads 1,000 from that text at 0.8, with no flag on the amount. Neither
parser rule of this branch reads 538 from it. So no rule lands for it and
no case pins a reading of 538. Device journey D8 scanned the picture again
on 2026-12-26, on a build that carries both rules, and the card read
-¥1,000 as before. This record holds the text as the device returned it,
the lane, the builds, what the parser reads from the text and why, one
rule the text points at that was neither taken nor measured, and what the
two runs read of the refund slips. #604 stays open.

Follows
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
whose draft F41 this was. The draft is answered for what the device
recognised and which lane read it, and is not fixed.

Keeps the rule of
[0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)
that a figure with no currency mark pairs with one beside a mark only
where the cash stands between the two. A parser rule lands on a
measurement by the harness 0188 keeps, and none was made for this text.
Applies [0008](0008-universal-receipt-language-support.md): no word is
read, the 合計 the device returned included.

Finds again what
[0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)
recorded of this simulator: the on-device model fails every request, and
every scan falls back to the regex lane. No earlier record's list of
known gaps is changed by this one.

Both runs also read the refund slip in the euro print, which is the print
the parentheses rule of
[0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)
takes. What the device returned for it and the card each build made of it
are recorded here, and the rule and its measurement in 0286.

## Context

`jp` prints a store's name, its branch, an address, a telephone number, a
date and a time, three items, 小計 ¥499, 消費税(8%) ¥39 and 合計 ¥538, each
label at the left of its row and each price at the right, and then in
small print 現金 ¥1,000, お釣り ¥462 and a registration number.

Those lines, each price beside its label, are a case of
`receipt-text-parser.spec.ts`: *reads the Japanese and Korean receipts as
the purchases they are*. The parser reads 538 there. The cash is shaped
like a note, the total and the change add up to it, and
`tenderedDemotion` reads the total.

Device journey D4 scanned the picture in the native build on 2026-11-27
and its card read セブン-イレブン, -¥1,000 JPY, an expense, with its date
flagged. The audit's ledger drafted it as F41
(`docs/ui-audit/ledger-2026-11.md`) and it was filed as #604. The issue
gives two ways the reading could have come about. Either the text the
device recognised is not the printed lines, or the parser did not choose
the figure: `NativeReceiptService` hands the text to Apple's on-device
model where the model says it is available, and takes that model's
amount. From variants of the printed lines the issue reasoned that a
column read apart does not explain the reading and that a figure misread
or dropped would, and from 0162's record of this simulator that the regex
lane was the likelier. Nothing had read the text or the lane.

A parser reading can be made on any machine. What Vision returns for a
picture can be read only on a device.

## Decision

### The text is recorded, and no rule lands for it

The device's text of `jp` stands below, as the bridge returned it. No
parser rule is added for it by this branch. No case is added that reads
538 from it, since nothing reads 538 from it, and 1,000 is not pinned on
it either.

A parser rule is kept on its measurement: the harness 0188 keeps, as
[0285](0285-the-parsers-harness-grades-with-the-device-lanes-own-module-and-one-mixed-set-is-pinned.md)
left it, on two versions of the parser, in two zones and both day orders.
This branch measured two rules that way, both in 0286: accounting
parentheses where the currency sign stands one space from the figure, and
a colon that parts no date. Neither touches the cash-tendered sum or a
figure with no mark, and the parser of this branch reads the device's
text of `jp` exactly as the released one does.

What is to change for this receipt is not decided here: the parser, by
the rule below, or what Vision is asked for. #604 holds the question, and
this record holds what an answer needs.

### The text, as the device returned it

Twenty blocks, one line a block, in Vision's order, the recogniser's
confidence 0.79:

```
セブン-イレブン
渋谷道玄坂二丁目店
東京都渋谷区道玄坂2-10-12
TEL 03-3461-8901
2026年8月14日（金）19:42
おにぎり鮭
緑茶 500ml
肉まん
小計
消費税（8%）
合計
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

Outside ASCII, kana and Han characters it holds `¥`, U+00A5, twice, on
the cash and on the change; `·`, U+00B7, six times, before each figure of
the last six lines; and the full-width parentheses `（` and `）`, U+FF08
and U+FF09, around 金 and around 8%.

Against the picture:

- **The price column is read apart from its labels and returned after
  every other line.** The six labels that have a price stand in the
  picture's order, and their six prices follow the registration number,
  in the same order.
- **Each yen sign of that column is read as a middle dot.** The two signs
  on the cash's line and the change's, each after its label in one block,
  are read as yen signs.
- The picture's ASCII parentheses are returned full-width, and two spaces
  are lost, the one inside おにぎり 鮭 and the one before the time.
- No digit is misread and no line is lost.

Vision graded the cash's block 0.3. It graded the store's name, the date,
おにぎり鮭, 緑茶 500ml, the tax's label, the change and the registration
number 0.5 each, and every other block 1, each figure of the price column
among them.

Two pictures of `jp` were scanned: the one already in the simulator's
library, which the run of 2026-11-27 read, and one rendered fresh on
2026-12-25. The two texts are the same character for character, and so
are the blocks' grades.

### Every scan was structured by the regex lane

At launch the bridge's `AppleIntelligence isAvailable` answered that the
model is available, with no reason against it. On each of D7's five scans
`VisionOCR recognizeText` was followed by `AppleIntelligence
parseReceiptText`, which failed every time:

> Apple Intelligence generation failed: The operation couldn’t be
> completed. (FoundationModels.LanguageModelSession.GenerationError
> error -1.)

and the service's own line followed, `[NativeReceipt] Apple Intelligence
parsing failed, using basic parser`. So the lane was the regex lane after
a failed call to the model, five times of five. The model's amount was
never taken, because the model never gave one. D8's five scans, a day
later on another build, went the same way: the same answer at launch, the
same failure and the same line, five times of five.

This is what the simulator does: it reports the model available and
cannot generate with it. 0162 found the same failure on the same
simulator and runtime. It says nothing of a phone. Where the model
generates, `structureOcrResult` structures the same text on the model
lane, and no run on record has read that lane on this receipt.

Each native read of D7 was usable: the parser's confidence times the
recogniser's was 0.64 for `jp` and 0.81 for each refund slip, over
`USABLE_CONFIDENCE`, 0.4, in `ai-strategy.service.ts`. So the strategy
had no cause to ask a cloud provider, which only a network log could
confirm. In both runs the camera dialog's mode line read *Native Vision
OCR* before each photo was picked and again before *Process with AI*.

### A middle dot before a figure: seen, not taken, not measured

The parser knows no middle dot. To it `·538` is a figure with no currency
mark, as a bare `538` is: the text with its six dots dropped reads as the
text does.

The text points at one rule. A middle dot that touches the front of a
figure is read as the receipt's own currency sign, where the receipt
prints a real sign elsewhere. This receipt prints `¥` twice. Read that
way, in the order the device returned, the released parser reads 538 at
0.6, as cash tendered.

The rule is not taken, and it was not measured. That one reading in
memory is all that was made of it. It is a rule of the parser, which a
case can hold, and not a change to recognition. It would need a class of
its own in the harness and the harness's four runs, and what it costs on
receipts that print a middle dot for another reason is not known.

### What Vision returned for the refund slips

D7 scanned the three refund slips of the same fixture page. Each came
back as `jp` did, its labels first and its price column after them, with
every block graded 1.

`refund` and `refund-tender` kept every minus and every dollar sign:
`-$12.99`, `-$12.99`, `-$1.04`, `-$14.03`, and in `refund-tender` the
line `VISA $14.03` before them. They read as they do with each price
beside its label: 14.03 as a credit at 0.5, and with the card's line as a
purchase asked about at 0.3.

`refund-euro`, twelve blocks:

```
HARBOUR SUPPLIES
2026-09-28 14:32
REFUND
Mooring rope 10m
Subtotal
Tax 7%
TOTAL
Returned to card ending 4242
(14,99 €)
(14,99 €)
(1,05 €)
(16,04 €)
```

Each figure is `(`, U+0028, the digits with their comma, one plain space,
U+0020, `€`, U+20AC, and `)`, U+0029. Vision kept the print's spacing
exactly. So the one space that 0286's rule allows between a figure and
its sign is the print a device returns, and not only the fixture's
markup.

D7's build carried the released parser. It read the slip as 16.04 at 0.8,
a debit graded 0 with no type grade, and the card filed a refund as
spending with nothing asked: #464's first item, met on the device. Read in
memory with the parser of this branch, the same text is a credit at 0.5.
D8's build carried that parser, and its card for the same picture read
+€16.04, Income, with the type flag.

### Where it is held

No case reads 538 from the device's text of `jp`, and this record adds
none.

`receipt-text-parser.spec.ts` keeps *reads the Japanese and Korean
receipts as the purchases they are*, over the printed lines, which is
not the text a device returns.

The device's text of `refund-euro` is held by 0286's cases.
`receipt-text-parser.spec.ts`: *reads the euro refund slip as the device
returns it, every figure in spaced accounting parentheses, as a credit*.
`native-receipt.service.spec.ts`: *files the euro refund slip as the
device printed it, its figures after its labels, as income, graded for
review*. The battery's row C194 is the same text.

Device journeys D7 and D8 of [e2e.md](../e2e.md#device-journeys). D7 is
the capture this record rests on. D8 scanned `jp` and the three refund
slips again, on a build that carries this branch's parser. Journey 222 of
the same page, the browser's reading of the device's text, keeps its
number there and was not run. What each found, and why the third was not
run, is under *What the device and browser runs found* below.

## The score

The device's text of `jp`, read in memory with the released parser,
26.12.205, and four variants of it:

| The text | Reads |
|---|---|
| As the device returned it | 1,000 at 0.8, nothing demoted |
| The six middle dots read as yen signs, the order as returned | 538 at 0.6, `'tender'` |
| The six middle dots dropped, the order as returned | 1,000 at 0.8, nothing demoted |
| The dots kept, each price beside its label | 538 at 0.6, `'tender'` |
| Yen signs, and each price beside its label | 538 at 0.6, `'tender'` |

Neither fault alone makes 1,000.

- **With the signs kept**, the total and the change are both figures
  beside a currency mark, printed after the cash. They add up to it, the
  larger is not round, and 0188's cash-tendered sum reads the larger of a
  pair printed wholly after the pick.
- **With the column in its place**, the total has no mark and stands
  before the cash, and the change has its mark and stands after. That is
  0188's pair of a marked and an unmarked figure with the pick between
  them, and the one printed before the pick is read.
- **With both**, the total is a figure with no mark printed after the
  change. The cash and the change are the only figures beside a currency
  mark, so no pair among them adds up. The total and the change do add up
  to the cash, but both are printed after it, and 0188 pairs a marked
  figure with an unmarked one only across the pick, which is what keeps a
  count and the price it counts from pairing. Nothing demotes the cash.
  It is the largest figure beside a currency mark, and it is read at its
  tier's grade.

The regex lane's reading of that text on the device was the same: the
amount 1,000 at 0.8 with nothing demoted, a debit graded 0, JPY, 14
August 2026 at 0.9.

## What was rejected

- **Landing the middle-dot rule on this one receipt.** It reads 538 from
  the one text it was drawn from, and nothing else was read with it. A
  parser rule lands on the harness's counts, as 0188's did.
- **Pairing two figures with no mark around the cash.** A total and a
  change that both print no mark could pair where one is printed before
  the cash and one after. Here the change keeps its sign and the total
  is printed after the cash, and no two figures with no mark in the text
  add up to 1,000.
- **Reading 合計.** The label is in the text, alone on the line above the
  cash, and its figure is the text's last line. A rule that knew the word
  would still have to find its figure. No word is read (0008).
- **Asking Vision another way.** The plugin's `recognizeText` takes a
  list of languages, and `native-receipt.service.ts` passes none: Vision
  detects the script itself. Whether a list would return the yen signs,
  or the column beside its labels, can be read only on a device, and no
  case could hold the answer.

## Consequences

- On the regex lane the iOS app reads this picture as -¥1,000, with no
  flag on the amount, as it did before this branch. The card asks about
  the date, and not about the amount. D8 read exactly that on a build of
  this branch.
- Of #604's three criteria the second, the lane recorded with the text,
  is answered here. The first, the text in the parser's spec reading 538,
  is not met. The third was read and not met: on the simulator again,
  the card read -¥1,000 and not -¥538. The issue stays open, with the
  text and the candidate rule to work from.
- A rule for this text can now be written and measured with no device.
  A change to what Vision returns cannot.
- 0286's rule for a sign one space from its figure stands on what the
  device returned, character for character, and D8 read its card on the
  device: the euro slip as income, with its type flagged.

## What the device and browser runs found

### D7, on 25 December 2026

**The build.** The tree at `e068aae3`, whose `receipt-text-parser.ts` and
`native-receipt.service.ts` were byte for byte those of `main` at
`5f51e8a4`, with temporary `console.warn` lines in
`native-receipt.service.ts` that print the recognised text, each block
and the lane's reading. They were JavaScript only, were never staged, and
were taken out before the next commit. `npm run build:ios`, then a signed
Debug build for the simulator, an iPhone 17 on iOS 26.2, with
`Info.plist` and `Package.resolved` reverted at once. It was installed
over the simulator's app, which was signed in to production, in English.
After the session a clean build of the same tree, with none of the
temporary lines in its bundle, was installed over the top.

**The bridge at launch.** Vision available, `isMacEnvironment` false,
its supported languages holding `ja-JP`. The on-device model available,
with no reason given against it. No share pending.

**The five scans**, each from the dashboard's **+**, **Scan Receipt** and
**Choose from library**:

| Picture | Text | The regex lane's reading | The card |
|---|---|---|---|
| `jp`, the picture already in the library | 20 blocks, 0.79, as above | 1,000 at 0.8, a debit graded 0, JPY, 14 Aug 2026 at 0.9 | セブン-イレブン, -¥1,000 JPY, Expense with no type flag, *Other*, no amount flag, the date flagged |
| `jp`, rendered fresh on 2026-12-25, 760 by 742 | the same | the same | the same |
| `refund` | 12 blocks, 1 | 14.03 at 0.8, a credit at 0.5, USD, 28 Sep 2026 at 0.9 | HARBOUR SUPPLIES, +$14.03 USD, Income with the type flag, *Other Income*, no amount flag, the date flagged |
| `refund-tender` | 13 blocks, 1 | 14.03 at 0.8, a debit at 0.3, USD, 28 Sep 2026 at 0.9 | HARBOUR SUPPLIES, -$14.03 USD, Expense with the type flag, *Other*, no amount flag, the date flagged |
| `refund-euro` | 12 blocks, 1 | 16.04 at 0.8, a debit graded 0, EUR, 28 Sep 2026 at 0.9 | HARBOUR SUPPLIES, -€16.04 EUR, Expense with no type flag, *Other*, no amount flag, the date flagged |

On the `jp` card the date's chip read *Dated Aug 14, 2026 — keep it?*,
the review's line read *Check 1 date before continuing*, and the Notes
field held the recognised text. The reading of 2026-11-27 reproduced
exactly.

**What the session wrote.** Nothing of its own. Nothing was saved,
confirmed, imported, deleted or switched, and no credential was typed.
Each card was left by the bottom bar's *Dashboard*. The Transactions
count and Import History's count on Your Data were read before the first
scan and after the last, and both were unchanged. No scan read nothing,
so no failed record was left in Import History. What the app writes by
itself when it starts signed in, the `lastLoginAt` stamp of
`auth.service.ts` among it, is not the session's and was not read.

**What it could not put back.** Each scan that reached a card sent one
analytics event, five in all, and a screen name with it. Four pictures
were added to the simulator's photo library: the fresh `jp`, `refund`,
`refund-tender` and `refund-euro`.

### D8, on 26 December 2026

**The build.** The tree at `c53d258c`, clean before the build and after
it, with no temporary line in its bundle. Its `receipt-text-parser.ts`
holds both rules of 0286, and its device lane takes its amount grades
from the module of 0285. `npm run build:ios`, then a signed Debug build
for the same simulator and runtime, with `Info.plist` and
`Package.resolved` reverted at once. It was installed over the
simulator's app, signed in to production, in English. The language and
every preference were left as found.

**The bridge at launch.** As D7 found it: Vision available,
`isMacEnvironment` false, the on-device model available with no reason
given against it, no share pending.

**The five scans**, each of a picture already in the library:

| Picture | The card | Result |
|---|---|---|
| `jp`, the picture the runs of 2026-11-27 and D7 read | セブン-イレブン, -¥1,000 JPY, Expense with no type flag, *Other*, no amount flag, the date flagged, *Dated Aug 14, 2026 — keep it?* | Recorded, not passed: the card D7 read. No rule landed for this text |
| `refund` | HARBOUR SUPPLIES, +$14.03 USD, Income with the type flag, *Other Income*, no amount flag, the date flagged | Pass |
| `refund`, a second time | the same | Recorded: scanned for the press named below |
| `refund-euro` | HARBOUR SUPPLIES, +€16.04 EUR, Income with the type flag, *Other Income*, no amount flag, the date flagged | Pass. D7, on the released parser, read -€16.04, Expense with no type flag |
| `refund-tender` | HARBOUR SUPPLIES, -$14.03 USD, Expense with the type flag, *Other*, no amount flag, the date flagged | Recorded: the card D7 read |

On the `jp` card the Notes field held the price column after its labels,
each figure behind a middle dot, read on the screen as far as `·499`.
With no temporary line in the build, neither the recognised text nor the
lane's reading was printed: the cards and the bridge's own lines are what
this run read.

**The lane.** The regex lane after a failed call to the model, five times
of five, by the bridge's lines and the service's as in D7. With D7's five
that is ten scans of ten.

**What the session wrote.** Nothing of its own. Nothing was saved,
confirmed, imported or deleted, and no credential was typed. Each card
was left by the bottom bar's *Dashboard*. The two counts on Your Data
were read before the first scan and after the last, and both were
unchanged. No scan read nothing, so no failed record was left in Import
History. On opening, the app handed the bridge one widget snapshot to
write, which lands in the simulator's App Group and not in the account.
The app was terminated after the last count.

A press of 1.5 s on the type toggle's flag flipped the toggle on each of
the two `refund` cards, which were left unsaved like the rest. A press of
3 s or longer, one on the first `refund` card and one on the `refund-euro`
card, showed the flag's sentence and left the toggle. The presses were
made for
[0288](0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md),
the record of that flag's sentence.

**What it could not put back.** Five analytics events, one a scan, and
fourteen screen names. No picture was added.

**A second session the same day**, on the build of `cb954145`, scanned
`refund` once more for the long press
[0288](0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)
records: the same lane after the same failed call, the same card, one more
event and seven screen names, and nothing saved.

### What was not read

- **The model lane.** The model gave no answer, on any scan of either
  run.
- **The text on a card in a browser.** Journey 222 of
  [e2e.md](../e2e.md) hands the device's text of `jp` to a review card
  through the stand-in for Vision and the on-device model that journey
  221 uses. It was not run, since no rule landed for the text. Its
  number stands in e2e.md, recorded as not run. So the text was read on
  no card where a model answers, a stand-in's answer included.
- **The text on D8's build.** That run read cards. The fresh render of
  `jp` was not scanned again, D7 having read the two pictures' texts
  equal.
- **A phone, and a photograph.** Each picture is a render of the
  fixture's page, pushed into the simulator's library. No camera took it
  and no paper was printed.
- **Japanese and Traditional Chinese.** Both runs were in English.
- **A cloud request.** Every native read of D7 was usable, so the
  strategy had none to make. No network log was read in either run to
  confirm it.
- **The middle-dot rule**, beyond the one reading in memory.
- **Another runtime.** This Mac runs iOS 26.2 alone.

## Departures from the issue

- **The text is not in `receipt-text-parser.spec.ts`.** #604's first
  criterion puts it there, read as 538. It is in this record, and it
  reads 1,000.
- **What the issue expected was not what was found.** It looked for a
  figure misread or a line dropped, or for the model's lane. Every figure
  and every line is whole, and the lane was the regex lane. Its own
  variants read 538 with the two columns read as two blocks, and with the
  yen sign lost on the total's line alone. The device does both at once,
  and loses the sign on every line of the column. Read in memory, the
  column apart with the sign lost on the total's line alone already
  reads 1,000 at 0.8.
- **The card was left by *Dashboard***, where the issue says *Back* as
  in D4. D6 leaves a review that way.
- **The second witness is not taken up.** The issue notes that the items
  and the tax still add up to the total. In the device's text they do:
  168, 151 and 180 make 499, and 499 and 39 make 538. No rule that reads
  that sum lands here, and #604 keeps it.

## Things that only became apparent while building

- **Two faults that each read right read wrong together.** A column read
  apart is a print the parser already reads, and so is a total with no
  mark. Only the two at once put the total on the change's side of the
  cash with no mark of its own.
- **The dot stood only where a yen sign leads its block.** The two yen
  signs that follow a label inside one block were kept. So were the
  dollar signs behind a minus and the euro signs inside parentheses, in
  the same column of their pictures.
- **An existing case's text is not the device's.** *reads the refund slip
  as the device returns it, and its tender line as a twin*, in
  `receipt-text-parser.spec.ts`, holds each price beside its label. The
  device returned the price column after the labels on every picture.
  The slip's two readings are the same either way.
- **A model that says it is available proves no lane.** The lane was read
  from the bridge's own lines, scan by scan.

## Known gaps

- **The Japanese receipt is read as its cash**, 1,000 at 0.8 with no flag
  on the amount, wherever the regex lane structures the device's text.
  #604.
  *Narrowed by
  [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md):
  the parser reads 538 at 0.6 from that text. The card on the device has not
  been read again.*
- **The middle-dot rule is unmeasured**, and so is its cost.
  *Closed by
  [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md):
  the rule as named here is not taken, and a narrower one is, on the harness's
  four runs: a dotted figure is the total where it and the change come to the
  cash.*
- **The model lane was not read on this receipt**, by either run or any
  other on record, nor in a browser with a stand-in answering: journey
  222 was not run. What a model that generates makes of a text whose
  total has no mark is not known.
- **One page, one simulator, one runtime, on two days.** Whether a
  phone's photograph of a printed receipt returns a middle dot for a yen
  sign, or its column apart, is not known, nor how often a real receipt
  is returned so.
- **No case holds the device's text of `jp`.** Neither the wrong reading
  nor a right one is pinned. The text stands here.
  *Closed by
  [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md):
  the text is a case of the parser's spec, read as 538 at 0.6.*
- **No case holds the dollar refund slips in the order the device
  returned them.** The euro slip's device text is held, by 0286's cases.
  *Closed by
  [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md):
  a case holds both slips in that order.*
- **The two sessions' analytics events and the pictures in the
  simulator's library stay.**
