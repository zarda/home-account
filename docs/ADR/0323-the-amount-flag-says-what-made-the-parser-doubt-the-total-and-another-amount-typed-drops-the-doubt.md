# 323. The amount flag says what made the parser doubt the total, and another amount typed drops the doubt

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #698

Reference documentation lives in [../receipt-import.md](../receipt-import.md),
[../import-fields.md](../import-fields.md), [../i18n.md](../i18n.md),
[../accessibility.md](../accessibility.md) and [../e2e.md](../e2e.md).

A receipt read on the device can carry a total the text parser doubted. Its
flag said *Double-check this amount — the scan could not read it for certain*,
whatever the doubt was. The parser knows: it set a figure aside as cash,
passed one in parentheses, took one for a count, worked out what a discount
left, or read a figure with no currency mark. The flag now says which, on the
review card and in the transaction form. In the form, another amount typed
over the scan's takes the flag away, as it does on the card.

Closes a gap of
[0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md):
the flag that did not say why the parser doubted its total.

Follows
[0190](0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md),
which carries a grade's reason beside it and quotes a percentage only where a
model reported one, and extends it to the device's rows.

Amends
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md):
an edit takes its doubt with it in the form as well. 0206 found that the form
needed no change, since it dropped only the type's grade on an edit.

## Context

`receipt-text-parser.ts` answers `amountDemotion` beside a total it demoted:
`tender`, `aside`, `count`, `discount` or `unmarked`. The demotion takes the
grade under the review bar, and the reason went no further than the grade. A
reader sent to check ¥538 on a receipt that also prints ¥1,000 was not told
that the question was which of the two is the total.

`fieldDoubt` already carried a reason to the flag for a cloud row, where
consolidation stamps a grade of its own (0190). `fieldDoubtSentence`, the one
helper the card and the form share, answered a device row before it looked at
a reason.

In the form, a doubted amount kept its flag whatever was typed. The figure
standing in the field was then the user's, under a sentence that said the scan
could not read it.

## Decision

### The reason travels with the row

`FieldDoubt.amount` takes the parser's five reasons (`AmountDemotion`) beside
consolidation's two (`AmountBasis`), both in
`src/app/models/import-history.model.ts`. The regex lane of
`NativeReceiptService` sets it from `amountDemotion`, and sets nothing where
the parser demoted nothing. The slots that carry a cloud reader's reason are
typed `AmountBasis`, so a device reason cannot enter there.

It is a review-step mark like the rest of `fieldDoubt`: never written to a
transaction, and dropped with its grade by an amount edit, a split and a
merge.

### Each reason has a sentence

`fieldDoubtSentence` reads the parser's reason first. Each sentence follows
*Double-check this amount —*:

| Reason | Key | The sentence, in en |
|---|---|---|
| `tender` | `import.verifyAmountTender` | *a larger figure was read as the cash handed over, not the total* |
| `aside` | `import.verifyAmountAside` | *the scan could not tell whether a figure printed in parentheses is the total* |
| `count` | `import.verifyAmountCount` | *a larger whole number was read as a count or a code, not the total* |
| `discount` | `import.verifyAmountDiscount` | *the scan could not tell whether the figure before a discount or the one after it is the total* |
| `unmarked` | `import.verifyAmountUnmarked` | *the scan could not tell whether a figure printed with no currency mark is the total* |

**A sentence names a larger figure only where there always is one.** The cash
of a `tender` is always more than the total beside it, and the number behind a
`count` always larger than the figure read. The other three can go either way:

- `aside` marks a total read past a figure in parentheses, and one that is
  itself in parentheses (`(Total $64.79)`).
- `unmarked` marks a total with no currency mark, and one read past such a
  figure.
- `discount` usually marks the figure a discount leaves. Where a figure of the
  larger one's value is also printed negative, a free item under a coupon, the
  parser keeps the larger: `Shirt $20.00 / Shirt $20.00 / BOGO -$20.00 /
  Coupon -$5.00 / Total $15.00` reads 20. The sentence first said that a
  larger figure was passed over, and would have led that reader away from the
  15.

**What keeps the general sentence.** A device row with no reason, one that
carries a cloud reason, which none does, and a device date. No sentence quotes
a figure or a percentage.

**A new reason has to be given a sentence.** The parser's own type is written
out in the parser. A reason added there does not compile in
`native-receipt.service.ts` until `AmountDemotion` has it, and then not in
`import-review.utils.ts` until the map of sentences does. Both errors were
read by adding a sixth reason to a copy of the sources in memory. A reason
whose meaning changes under its old name is caught by nothing.

### Another amount typed is an answer

| | The card | The form |
|---|---|---|
| when it is judged | once, as the editor commits, by Enter or by leaving it | at each change of the field's value |
| the same amount, written another way (`12.00` over 12) | the flag stays | the flag stays |
| another amount | the grade and its reason go | the grade and its reason go |
| the field emptied, then the scan's figure typed back | the flag stays: the commit sees no change | the flag is gone: the empty field was another value |

It holds for a cloud scan's amount as for a device's. The date's grade and
reason stay with the date. A scan sets its grades after it has filled the
form, so its own patch does not drop them, and a scan made over a typed amount
brings its own.

### The form's flags are 24px targets

The form's amount flag and date flag take focus, so they are targets. They
stood 16px tall, their glyph's height, under the 24px WCAG 2.5.8 asks. Padding
now grows each to 24px and an equal negative margin takes the height back, so
the field and everything in it stand where they did.

### Where it is held

- `native-receipt.service.spec.ts`: *carries the parser's reason for doubting
  the amount on the row*, seven texts over the five reasons, with the amount
  each reads; *carries no reason where the parser demoted nothing*; *carries
  no reason of the text parser's on a total the model read, whose flag keeps
  the general sentence*.
- `import-review.utils.spec.ts`: *says why the device's parser doubted the
  amount before its general sentence*, for each reason; *gives each of the
  parser's reasons a … sentence of its own, apart from the general one*, in
  the three languages, with no digit in any; *names no larger figure over a
  discount in …, since the parser may have kept the larger one*.
- `transaction-preview-table.component.spec.ts`: *says in the amount button's
  name and its flag's tooltip why the device's parser doubted the total*.
- `transaction-form.component.spec.ts`, under *the amount a scan doubted*, for
  the typed amount, and *stands each flag the keyboard can reach 24px tall,
  hit 11px above and below its middle, and moves nothing in its field*.
- On the emulators, `import-wizard.smoke.spec.ts` reads four of the sentences
  on cards of the shipped parser's readings: tender, aside, discount and
  unmarked.
- Journey 258 of [../e2e.md](../e2e.md).

## What the browser run read

Journey 258, on 2026-12-30, on the tree at `d7f52467`, in a hidden pane, so
every reading is of the DOM. Seven texts went through the shipped parser
behind a stand-in recogniser and model. The five reasons each read their own
sentence on the card's button and tooltip, in the three languages, and on the
form's flag in English. A total nothing doubted had no flag, and one the model
disputed kept the general sentence. 16 over 15 on the card, and 33.33 in the
form, took the flag away; `15.00` over 15 left it.

It also read the form's flag at 40 by 16. The target was fixed after it
(`13304da5`). A second run the same day, on the tree at `afd09ccb`, read the
amount's and the date's flags at 40 by 24 each, hit 11px above and below their
middle, with the fields unmoved, not in view.

## What was rejected

- **A sentence for a total the model and the parser read differently.** It
  keeps the general sentence, by decision. The figure shown there is the
  model's, and the parser's reason is about its own.
- **The parser's reason on a total the two agree on.** There the parser's
  demotion is why the row is flagged, so its reason would be true. #698 asks
  for the regex lane alone, and the model lane is left whole for one decision.
- **One sentence for several reasons.** #698 allows it where two read the same
  to a reader. No two do: each sends the reader to another line of the paper.
- **Naming the figure that was set aside.** The parser answers the reason and
  not the figure.
- **Dropping the form's flag at any keystroke.** `12.00` over 12 answers
  nothing.

## Departures

- **From 0190**: a device row was given its general sentence before any reason
  was looked at. That holds against a cloud reason alone now; the parser's own
  is read before the general sentence.
- **From 0206**: its table of the sites that drop a reason gains the form's
  amount.

## Consequences

- `import.verifyAmountOnDevice` is still said on the model's lane, where the
  model disputes the parser's total or shares one a rule picked.
- The drain writes no grade and so no reason. Its notice counts a doubted
  amount among the rows to check and does not say why
  ([0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md)).

## Known gaps

- **One reason is said where two hold.** The parser answers the first that
  applies: an aside before a count, a count before the cash.
- **No sentence follows a change of the parser's rules by itself.** Where a
  rule widens what a reason covers, its sentence has to be read again.
- **No device was used.** The reasons were read from texts, in specs and
  behind the journey's stand-in, and never off a photo.
- **The model lane never says why**, on an agreement as on a dispute.
- **The parser's list of reasons and `AmountDemotion` are two lists.** The
  compiler holds them together in one direction: a reason the parser drops
  would leave its sentence behind with no complaint.
- **In the form, a reader who clears the field and types the scan's figure
  again has dropped the flag.** A spec states it.
- **The Japanese and Traditional Chinese sentences await a native reader**
  ([../i18n.md](../i18n.md)), and only the discount's was read in the form in
  those languages.
- **The amount flag beside the review card's open amount field is still 16 by
  16**
  ([0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
  Only the form's two flags were changed.
- **The journey was not read in view**, nor with a touch on the flag or at a
  phone's width.
- **`icon-labels:check` does not measure a target.** The 24px is held by one
  case in the form's spec.
