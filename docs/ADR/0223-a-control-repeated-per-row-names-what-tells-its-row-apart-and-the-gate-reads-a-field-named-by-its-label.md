# 223. A control repeated per row names what tells its row apart, and the gate reads a field named by its label

**Status:** Accepted, implemented · **Date:** 2026-12-09 · **Issues:** #616, #592, #591, #599, #612

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../i18n.md](../i18n.md), [../testing.md](../testing.md),
[../insights.md](../insights.md), [../dashboard.md](../dashboard.md),
[../receipt-import.md](../receipt-import.md),
[../import-fields.md](../import-fields.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

Five names said which control and not which row, or said something of their
row that was not so. Each row of a goal's checklist and each part of a split
purchase now names its two fields by their place. Two receipts of one shop,
day and amount name their place among the receipts alike. An insight card's
heading says what the card is about, a recurring payment's card carries its
merchant, and the recurring list's title differs from the portfolio card's.
The period selector's calendar button says what it opens and is described
by the period chosen. The import review card's remove says *the location
you added* of a place the reviewer made, and *suggested* only of one the
import proposed. The sixth rule of `npm run icon-labels:check` now reads a
form field named by its `<mat-label>` alone, so a field stamped once per
item under a bare label fails. The findings are drafts F53, F29, F28, F36
and F49 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

Closes two gaps of
[0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
the four fields stamped once per item and named by a bare `<mat-label>`,
which the sixth rule counted and did not fail, and two receipts of one shop,
one day and one amount sharing their controls' names.

Closes a gap of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md),
the period selector's calendar button naming no chosen period.

Closes a gap of
[0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md),
the two pairs of insight headings that read alike.

## Context

Each was read in a browser against the emulators, or in the code where no
seeded account reaches the case.

- **#616.** On Edit Goal for *Kitchen renovation*, with three checklist
  items, the audit's name probe (`docs/ui-audit/tools/probes/p5-names.js`)
  failed the form at every width from 320px to 1440px: `input[text]` *Item*
  shared by three and `input[number]` *Amount* shared by three. Each row's
  delete already named its place. `split-parts.component.html` labelled each
  part's category and amount the same way. The sixth rule of
  `icon-labels:check` fails a control stamped once per item under a name
  with no parameters, but it skipped a field named by its `<mat-label>`
  (`perItemReads`), counted these four and failed none, which 0199 recorded
  under Known gaps.
- **#592.** The receipt manager names each row's thumbnails and buttons by
  its transaction's description, day and amount, since rows A40 and A41 of
  0207. Two transactions of one shop on one day at one amount still gave
  their controls one name, *Remove all images of Ace Hardware (Nov 23, 2025,
  $27.30)* twice. No seed holds such a pair; it follows from the keys.
- **#591.** On Reports' *Spending Patterns* tab the portfolio card and the
  recurring list were both headed *Recurring payments*, and two trend cards
  both *Falling*, each an `h2`. What told them apart was in their bodies.
  `InsightCardComponent.itemDetail` already held it, and only the card's
  action names used it.
- **#599.** The period selector's calendar button was named *Select Month*
  (`dashboard.selectMonth`), the words of its menu's first entry, with a
  period chosen or not. Since 0201 a pick or Escape hands focus back to
  that button, so a reader landed on *Select Month* with *Oct 2026* in the
  chip beside it, and the chip is no live region.
- **#612.** On the import's review card a place typed through *Add
  location* got a remove named *Remove the suggested location from
  {description}*, though nothing had suggested it. The row kept no record of
  where its place came from.

## Decision

### A checklist item's and a split part's fields name their row

Each field keeps its `<mat-label>`, which is what a sighted reader sees,
and takes an `aria-label` from a slotted key that holds the label's words
and the row's place:

| Key | en | ja | tc |
|---|---|---|---|
| `goal.itemNameLabel` | *Item {{position}}* | *項目 {{position}}* | *項目 {{position}}* |
| `goal.itemAmountLabel` | *Amount of item {{position}}* | *項目 {{position}} の金額* | *第 {{position}} 個項目的金額* |
| `transactions.splitPartCategoryLabel` | *Category of part {{position}}* | *内訳 {{position}} のカテゴリ* | *第 {{position}} 筆分拆的類別* |
| `transactions.splitPartAmountLabel` | *Amount of part {{position}}* | *内訳 {{position}} の金額* | *第 {{position}} 筆分拆的金額* |

The inputs bind `[attr.aria-label]`. The split part's `mat-select` takes
Material's own `[aria-label]` input, since its host binding would overwrite
the attribute. The shown labels do not change, and the eleventh rule of
`icon-labels:check` holds each name to the words its label shows, in en, ja
and tc. The place is the row's number, as each row's delete already says
it; an item's name is a field being typed and cannot name its own row.

### The sixth rule reads a field named by its label

`scripts/check-icon-labels.mjs` read a field named by its `<mat-label>`
only in its ninth rule, among the fields rendered once. The sixth rule now
reads the ones stamped once per item too: a form field whose control
carries no `aria-label` is read at its label, and a label of bare keys
fails, reported at the label's line. The fix it prints
(`itemlessFieldHint`) is to keep the label and add a slotted `aria-label`
on the control, with the goal form's checklist amount as its model
(`ITEMLESS_FIELD_MODEL`), which the self-test holds to the goal form's
template. `perItemReads`, `unreadFields` and the run's count of fields not
read are gone. The rule's run line now reads:

*Checked the controls stamped once per item across 105 template(s): 0 take
their name from a key with no parameters (0 by their aria-label, 0 by their
own text, 0 as a field by its mat-label), 0 frozen by name; 14 template(s)
belong to a component another template stamps once per item.*

Its freeze, `ITEMLESS_FROZEN`, stays empty.

### Alike receipts name their place among themselves

`ReceiptImageManagerComponent.placesAmongAlike` groups the rows that share
their quoted name, the calendar day their row shows, their amount and their
currency. A row in a group of two or more gets its place in the list's
order and the group's size; a row that is alone is not in the map.
`nameAmongAlike` wraps each of the four names, the thumbnail's alt
(`receiptImages.imageNumberOf`), `removeAllImagesOf`, `convertImageOf` and
`removeImageOf`, in one key for those rows only:

| `receiptImages.amongAlike` | |
|---|---|
| en | *{{name}}, receipt {{place}} of {{count}}* |
| ja | *{{name}}、{{count}}件中{{place}}件目のレシート* |
| tc | *{{name}}，第 {{place}} 張收據，共 {{count}} 張* |

So *Remove all images of Ace Hardware (Nov 23, 2025, $27.30), receipt 1 of
2*. A row that is alone keeps its names exactly, and a row whose twin has
left takes its plain names back.

A place is only as steady as the list's order. The service sorts by date
alone over a query ordered by `receiptUrl`, which a convert rewrites, so
two rows of one moment could change places between two openings. The dialog
sorts its own groups in `ngOnInit`, newest first and then by id
(`byDateThenId`); the service's order is left as it is.

### A card's heading says what it is about

`InsightCardComponent.heading` joins the card's title and its `itemDetail`
through `insights.titleWithDetail`, *{{title}}: {{detail}}*, with a
full-width colon in ja and tc, and reads the bare title when the detail is
empty. The card's `h2` shows it:

- A card about one category reads *Falling: Groceries*.
- A recurring payment's card reads its merchant, its category and its
  figure a month, *A new recurring payment: Reelhouse, Subscriptions,
  USD 9.99 per month* (`insights.recurringItemDetailWithMerchant`).
- The portfolio card's detail is empty, so it keeps *Recurring payments*;
  it stands for every payment, and with one category among them it would
  have read *Recurring payments: Subscriptions*.
- A habit card, and a small-purchases card over more than one category,
  is the only one of its kind on the tab and keeps its bare title.

The recurring list keeps its key, `insights.recurringListTitle`, with new
words: *All recurring payments*, *すべての定期的な支払い*, *所有定期支出*.

The owner decided that a recurring card carries its merchant, so that two
payments of one kind, category and amount read apart. `recurringItemCard`
in `core/utils/insight-card.utils.ts` puts the group's label, trimmed, on
the card as `merchant`, and leaves the key out for a blank label, since
Firestore rejects an undefined field. The label is the most recent
occurrence's description. A card stored before the field existed, or one
whose payment has no description, reads its category and figure alone
(`insights.recurringItemDetail`).

The card's action names take the title and the detail apart, in a sentence
of their own (*View transactions: {{name}} ({{detail}})*), and so a
recurring card's now lead with its merchant too.

### The calendar button says what it opens, and the period chosen

The button is named `dashboard.choosePeriod` in every state: *Choose a
month or year*, *月または年を選択*, *選擇月份或年份*. While a month or a
year is chosen it takes `aria-describedby` to the chip's label span, whose
id is the selector's own (`period-selector-chosen-N`, numbered per
instance), so two selectors on one page each describe their own button.
With no period chosen the attribute is absent. The menu's two entries keep
*Select Month* and *Select Year*.

### The review card knows a place it was given by hand

The owner chose two names. The location chip's remove reads
`import.removeTypedLocation` on a row marked `placeAddedOnCard`, and
`import.removeLocation` otherwise:

| | en | ja | tc |
|---|---|---|---|
| `import.removeLocation` | *Remove the suggested location from {{description}}* | *{{description}}から提案された場所を削除* | *從{{description}}移除建議的地點* |
| `import.removeTypedLocation` | *Remove the location you added from {{description}}* | *{{description}}から追加した場所を削除* | *從{{description}}移除您新增的地點* |

Two review-step marks on the row carry it, declared beside `editedOnCard`
in `import-history.model.ts`. Neither is written: `toCreateTransactionDTO`
names its fields, and the import history stores counts.

- **`placeAddedOnCard`** is set when `commitPlaceName` commits a name, on a
  row with no place and over a proposed place alike, and when `setCountry`
  gives a country to a row with neither a location nor a receipt country.
  A proposed place whose country alone is changed stays proposed, and so
  does one whose name is opened and committed unchanged. `removeLocation`
  clears it, and so does a withdrawal or an emptied name that takes the
  location off the row.
- **`countryPickedOnCard`** is set when a country is picked for a row that
  had none, in a location or from the receipt, and stays while that country
  is changed for another. A country picked in place of a proposed one is
  not marked. It is read at one point: when a typed name is emptied and a
  country is left under it, the row stays *added* only if this mark stands.
  Over a country the import proposed, the name was all the reviewer had
  given, and the chip is the proposed place again.

A split copies its row whole, so both halves carry the marks.
`mergeImportRows` takes them from whichever row gave the survivor its
location, and drops them from a survivor with no location.

### Where it is held

- **The fields.** `goal-form.component.spec.ts`, *names each item's two
  fields by the label each shows and the item's place, six names apart*, and
  `split-parts.component.spec.ts`, *a part's two fields*, each through the
  real template in en, ja and tc: six different names over three rows, each
  holding its shown label whole and its place, the shown labels unchanged.
- **The gate.** The script's self-test: *the per-item rule fails a field
  stamped once per item under a bare mat-label, at the label, by its own
  repeat or another template's, and passes one rendered once and one its
  own slotted aria-label names, an input by the attribute and a select by
  Material's input*, and the hint's model held to the goal form's template. `npm run icon-labels:check` passes the tree.
- **The receipts.** `receipt-image-manager.component.spec.ts`, *receipts of
  one shop, day, amount and currency, each control naming its row's place
  among them*, in en, ja and tc: different alts and remove-all, convert and
  remove names for two alike rows, a row of another amount left as it was;
  one order, and so one place each, whichever way the rows were read and
  after one is converted; two hours of one day alike and another currency
  apart; and the plain names back once the twin has left.
- **The headings.** `insight-card.component.spec.ts`, *heads each card with
  its title and what it is about, no two alike*;
  `insights-tab.component.spec.ts`, *reads every h2 on the tab in words of
  its own*, with the portfolio card, two new payments of one category and
  amount, two falling trends and the recurring list drawn together, in en,
  ja and tc; `insight-card.utils.spec.ts`, *a recurring card's merchant*.
- **The calendar button.** `period-selector.component.spec.ts`, *the
  calendar button says what it opens, and the period chosen as its
  description*, through the real template in en, ja and tc: named for its
  menu with no period, described by the chip after a month and after a
  year, by nothing once the chip is cleared, and two selectors on one page
  each by its own chip.
- **The review card.** `transaction-preview-table.component.spec.ts`, *the
  chip's remove says whose place it takes away*, fourteen cases and the two
  names in en, ja and tc; `import-review.utils.spec.ts`, *a place the
  reviewer added on the card*, for a split and a merge;
  `import-dto.utils.spec.ts`, *writes no review-step mark of the card's*.
- **In a browser.** Journeys 154 and 157 in [../e2e.md](../e2e.md).

## What was rejected

- **Changing the shown labels.** #616 kept them. The name adds the place
  and holds the label's words, so a voice user can still say what the field
  shows.
- **Leaving the four fields counted.** A count that fails nothing lets a
  fifth in.
- **A place on every receipt row.** A row that is alone would gain words
  that tell it from nothing.
- **A new key for the recurring list's title.** The list keeps its key, so
  its spec and its template stand; only the words differ.
- **The chosen period in the button's name.** A name that changes with
  state reads as a different control, and the name would no longer say what
  the button opens. The description carries the period.
- **One remove name that says nothing of where the place came from.** #612
  offered it. The owner chose two, so *suggested* still tells a reviewer
  that the import put the place there.
- **One mark for a place and its country.** A name typed over a proposed
  country and then emptied could not be told from one typed over a picked
  country, and the first read *added* of a place the import proposed.

## Consequences

- A screen-reader user moving down a checklist, a split, a list of alike
  receipts or the Spending Patterns headings hears which row each control
  belongs to.
- A new field stamped once per item under a bare `<mat-label>` fails
  `icon-labels:check`, with the fix printed under it.
- An insight card, and so a stored snapshot's card, can now hold a string
  the reader typed: a recurring payment's description, as `merchant`. The
  snapshot's recurring facts already stored each group's label.
- A heading on the Spending Patterns tab is now as long as its detail, a
  recurring payment's with its merchant, category and figure.

## Departures from the issue and the plan

- **The review card has two marks, not one.** The plan had
  `placeAddedOnCard` alone. Read again after it landed, a name typed over a
  proposed country and then emptied still read *added*;
  `countryPickedOnCard` came in a second pair of commits.
- **The portfolio card is left out of the join by name.** The plan joined
  every card with a detail; an account whose payments share one category
  gave the portfolio that category as its detail.
- **The receipts' currency is part of what makes two rows alike.** The
  issue names shop, day and amount; two rows of one figure in two
  currencies print different amounts and are not alike.
- **The split parts were not read by the probe.** No seeded account holds
  a split purchase; the component spec reads the names through the real
  template, and the browser run read them by name on a split made in the
  add form.

## What the browser runs found

One reading on 2026-12-09 against the emulators (journeys 154 and 157 in
[../e2e.md](../e2e.md)): a goal's three items, a split's three parts and
two receipts of one shop, day and amount each read names that differ; the
period button read *Choose a month or year* and, with November picked, was
described by *Nov 2026*; Spending Patterns' headings differed in en, ja and
tc; and the review card called a place from the file *suggested* and one
typed or renamed on the card *added*. The seeded account raises no trend
or recurring item card, so a joined heading was not read there. No defect
was met.

## Known gaps

- **Two receipts whose amounts differ by less than a cent** print one
  amount and are not counted alike, so they still share their names. The
  map keys on the stored amount, not the printed one.
- **A receipt's place moves when a newer alike row arrives.** Places follow
  the list's order, newest first, so *receipt 1 of 2* becomes *receipt 2 of
  3*.
- **Two declared recurring rules of one description, category and amount**
  still head their cards alike. The detector folds such transactions into
  one group, so it takes two rules written the same.
- **A recurring card stored before it carried a merchant** reads its
  category and figure alone, and two such cards can still read alike in an
  old snapshot.
- **The review card's type toggle and its unset place and country buttons
  still name no row**, as 0199 records.
  *Closed by
  [0259](0259-every-repeated-control-on-the-review-card-names-its-row.md):
  each of the three names holds its row's description.*
- **A place the import proposed and the reviewer renamed reads *added*.**
  The whole chip is called the reviewer's once its name is; its country may
  still be the import's.
- **Nothing was heard on a screen reader.**
