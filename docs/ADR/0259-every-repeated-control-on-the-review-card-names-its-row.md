# 259. Every repeated control on the review card names its row

**Status:** Accepted, implemented · **Date:** 2026-12-19 · **Issues:** #660

Reference documentation lives in
[../receipt-import.md](../receipt-import.md),
[../accessibility.md](../accessibility.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

On the import's review card three controls that repeat on every row named
no row: the income or expense toggle (*Expense*), the place button while a
row has no place name (*Add a place name*) and the country button while no
country is set (*Set country*). A screen-reader user who lists the buttons
heard each name once per row. Now each holds the row's description:
*Expense for Morning coffee*, *Add a place name to Morning coffee*, *Set
country for Morning coffee*. The finding is a row of tracker #622.

Closes a gap of
[0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)
and one of
[0223](0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md):
the review card's type toggle and its unset place and country buttons
named no row.

## Context

`transaction-preview-table.component.ts` builds the three names in
TypeScript. `typeToggleLabel` joined the verification hint, when the row's
type is doubted, to `common.income` or `common.expense`. `placeNameLabel`
answered `import.addPlaceName` with no parameter for a row with no place
name, and `countryButtonLabel` answered `import.setCountry` the same way
for a row with no country. The row's other controls, *Add location*, the
removes and the place name field, already carried the row's description.

The sixth rule of `icon-labels:check` fails a control stamped once per
item under a name with no parameters. It reads the template, and each of
these names reaches the template through a method, so it passed all
three. 0199 recorded them under *Known gaps*, and 0223, which made the
rule read a field named by its label, left them there.

## Decision

### Three names with the row in them

| Key | en | ja | tc |
|---|---|---|---|
| `import.typeFor` | *{{type}} for {{description}}* | *{{type}}: {{description}}* | *{{type}}：{{description}}* |
| `import.addPlaceNameTo` | *Add a place name to {{description}}* | *{{description}}に場所の名前を追加* | *為{{description}}新增地點名稱* |
| `import.setCountryFor` | *Set country for {{description}}* | *{{description}}の国を設定* | *為{{description}}設定國家* |

The description is `announceDescription(row)`, the one every other control
and announcement on the card uses: the row's own description in the
reader's quotation marks, or the catalog's words for an untitled row,
bare. The fields commit on Enter or blur, so a description being typed
does not rename the controls beside it.

### The type stays first

The toggle shows its type as words, and a name must hold the words its
control shows (0199). In each language the type opens the name: en joins
it to the row with *for*, and ja and tc set it as a label and its value,
*支出: …* and *支出：…*, since a sentence in either would move the type
behind the description. A doubted row's toggle still leads with its
verification hint, and then says the type and the row.

### A row that has a place name or a country keeps its names

`import.editPlaceName`, *Edit place name ({{name}})*, and
`import.changeCountry`, *Country: {{country}} — change*, are unchanged.
Each already holds what the row shows there.

### The two old keys leave

`import.addPlaceName` and `import.setCountry` had no other user and are
gone from en, ja and tc.

### The gate's code is not changed

`icon-labels:check` still cannot read a name built by a method, and names
none of the three. They are held by the component's spec, row against
row.

### Where it is held

- **The names.** `transaction-preview-table.component.spec.ts`, *the type
  toggle, the unset place button and the unset country button name their
  row*, in en, ja and tc: three rows, two titled and one untitled, read
  apart on each of the three controls; the words the type toggle shows
  kept at the head of its name (`holdsShownWords`); a doubted row's toggle
  led by its hint, then the type and the row; and a row with a place name
  and a row with a country left the names they had. The older case for an
  unflagged toggle now reads *names an unflagged toggle by what it shows
  and its row, with no hint before them*.
- **The catalogs.** `npm run i18n:check` resolves the three keys in all
  three languages.
- **The gate.** `npm run icon-labels:check` passes as before.
- **In a browser.** Journey 192 in [../e2e.md](../e2e.md).

## What was rejected

- **Teaching the per-item rule to read a name built by a method.** #660
  offered it. The rule reads templates; following a call into TypeScript,
  through `joinSentences` and a conditional, is a different tool, and the
  spec already reads the rendered names.
- **A list of names read by hand in the gate.** It would pass whatever the
  three methods returned.
- **The description first in ja and tc.** A sentence in either puts the
  shown word after the row's name, and the toggle's name would no longer
  open with what the toggle shows.

## Consequences

- Each of the three controls reads apart from row to row in a list of
  buttons, in each language.
- The toggle's name is longer, and changes when the row's description is
  committed.
- A new control stamped per row on this card whose name is built by a
  method needs a case of its own in the spec; the gate will not ask for
  one.

## Departures from the issue and the plan

None.

## What the browser runs found

Journey 192 of [e2e.md](../e2e.md), run on 2026-12-19 against the emulators, on three
rows read from a CSV. The type toggles read *Expense for Coffee Shop*,
*Expense for Book Store* and *Expense for Unknown*; a row with a place and
no country offered *Set country for Coffee Shop*, and rows with a country
and no place *Add a place name to Book Store* and *Add a place name to
Unknown*; the same held in Japanese and Traditional Chinese, and at 320px
and text size 1.3 with nothing scrolling sideways. At that width the
place and country buttons measured 18 and 26px tall, which this record
does not change. Not read: a doubted row, and two rows with one
description.

## Known gaps

- **The type's name in ja and tc is a terse pair,** *支出: …*, a label and
  its value and not a sentence, where the other two names read as
  sentences.
- **The gate cannot read a name built by a method.** The three names are
  held by the component's spec alone, and a fourth such name would pass
  `icon-labels:check` without a row in it.
  *2026-12-29: accepted in
  [0312](0312-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  the names are left to the spec (#678).*
- **Two rows with one description still read alike** on all three
  controls: the name holds the description and no place among the rows.
- **Not heard on a screen reader.**
