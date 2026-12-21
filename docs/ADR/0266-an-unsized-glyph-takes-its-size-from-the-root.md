# 266. An unsized glyph takes its size from the root

**Status:** Accepted, implemented · **Date:** 2026-12-21 · **Issues:** #671

Reference documentation lives in
[../accessibility.md](../accessibility.md), [../layout.md](../layout.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

A `mat-icon` no rule sizes took the icon font's base, 24px, and kept it
while the words beside it grew to 1.3 times their size at *Extra large*:
Material's icon buttons, the header's and every row menu's among them, a
menu item's glyph, a field's suffix. The base is now `1.5rem`, so such a
glyph is 24px at the default text size, 27.6px at *Large* and 31.2px at
*Extra large*. Two rows that no longer fitted a 320px phone at *Extra
large* were fixed where they stand. The finding is a row of tracker #622,
from its follow-up bundle #671.

Closes two gaps of
[0241](0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md):
a glyph no rule sizes keeping 24px at any text size, and the transaction
form's type toggle running 3px past its group on a 320px phone at *Extra
large*.

Applies
[0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)'s
narrow rule to one more group, and keeps
[0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)'s
type flag in the box of the glyph it replaces.

## Context

0241 sized sixteen glyphs beside words by the type scale and recorded the
rest as its first known gap: `%material-icon-base` in
`src/theme/_fonts.scss` set `font-size: 24px`, the first row of the `KEPT`
table in `scripts/check-font-size.mjs`, and every glyph without a size of
its own kept it. Moving the base resizes all of them at once, and Material
sizes some glyphs from tokens of its own, so the follow-up had both to
read.

## Decision

### The base is `1.5rem`

`%material-icon-base` sets `font-size: 1.5rem`. A `mat-icon`'s box is
`1em`, so the box follows.

### Two of Material's tokens are set to the same size

Material 22.2.7 sizes an icon button's glyph from
`--mat-icon-button-icon-size` and a menu item's glyph box from
`--mat-menu-item-icon-size`, 24px each unless set. The `html` rule that
sets the root's size in `src/styles.scss` now includes
`mat.icon-button-overrides((icon-size: 1.5rem))` and
`mat.menu-overrides((item-icon-size: 1.5rem))`. The include that already
stood inside the warn button's rule sizes warn buttons only. Without the
second, a menu item would hold a 31.2px glyph in a 24px box and cut it.

### What follows the root, and what does not

Material 22.2.7's glyph sizes, read in its stylesheets:

| | Which |
|---|---|
| **Followed the root already** | a bare `mat-icon`; a fab's; a tab label's; an option's; a form field's prefix and suffix; a text, filled or stroked button's icon, at 1.125rem; a form field's label and subscript icon, at 1em; the sidebar list's leading icon, by a token the app sets |
| **Follows after `icon-button-overrides`** | an icon button's glyph and a drawn `svg` in one; the date picker's toggle; the paginator's arrows |
| **Follows after `menu-overrides`** | a menu item's glyph box |
| **Stays in px in Material** | a chip's remove and trailing icon, 18px; a chip's primary icon, 18px, and its avatar, 24px; a stepper's step glyph, 16px, and its error's, 24px; an expansion panel's indicator, 24px; a sort header's arrow, 24px; the select's and the calendar's arrows, 10 by 5px; a slide toggle's icons, 16px; a button toggle's tick, 18px; a list's trailing icon, by a 24px token the app does not use |

### The icon button's box does not grow

An icon button stays 40px, and 48px where a holder sets it so. Its padding
is what the glyph leaves: 8px a side round 24px, and 4.4px a side round
31.2px in a 40px box.

### Two rows are fixed where they stand

The first whole run of the specs after the change was green: no existing
pin moved. Two rows did not fit a 320px phone at *Extra large*, and were
fixed in production (`c5f83499`) and not by holding a glyph back.

- **The transaction form's type toggle.** In English the *Expense / Income*
  group needed 303px of the 286px its row leaves it; it had needed 289px
  before the glyphs grew. `.type-toggle-container` is now a container,
  `type-row`, and in a row under `15rem` the group drops the tick and the
  30px Material keeps for it, pads its words 8px a side and sets the
  checked word at weight 600. Both glyphs stay, so the type flag still
  stands in the box of the glyph it replaces. `15rem` is 312px at *Extra
  large* and 276px at *Large*, so of the phone widths the app is held at
  the rule applies on a 320px phone at *Extra large* alone; a 375px phone's
  343px row keeps the tick.
- **The goal contribution's *Add / Take back*.** The group needed 281px of
  a 249.6px row, and 267px before the glyphs grew, so it overflowed
  already. It stands in a new `.direction-row` container and, in a row
  of 420px or less, takes 0213's `toggle-row` narrow rule as its sibling
  groups do: no glyph, no tick, the checked word at weight 600, words that
  wrap last. A phone's dialog is under that width, so on a phone the group
  shows words alone.

### One box moved with its glyph

The period chip's clear button, `.clear-btn` in
`period-selector.component.scss`, was a 24px box round a glyph the scale
already sizes, and is `1.5rem`. The 24px in `camera-capture` is a number
badge and the one in `recurring-transactions` a chip's `min-height`;
neither holds an unsized glyph, and both stay.

### The gate

The base's row leaves `KEPT`, which now has six rows, the six illustration
glyphs. The gate's self-test gains *the icon font's base in px fails
against the recorded rows*. `npm run font-size:check` reads *6 recorded: 6
that stay, none due to move to the type scale*.

### Where it is held

`src/app/glyph-size.spec.ts`, the describe *a glyph no rule sizes*, each
case at the three text sizes under the app's sheet order:

- *standing alone is one and a half of the root: 24px, 27.6px at Large and
  31.2px at Extra large*.
- *in an icon button grows in a box that stays 40px, and stays in its
  middle*, with the button's padding half of what the glyph leaves.
- *in an icon button a holder sets to 48px grows in a box that stays 48px,
  and stays in its middle*.
- *drawn as an svg in an icon button, as a date picker's toggle is, grows
  with it in the same 40px*.
- *in a menu item grows with a box at least its own size, so the item cuts
  none of it*.
- *as a form field's suffix grows inside Material's 12px of padding a
  side*.

`transaction-form.component.spec.ts`, under *in the 288px row a 320px
phone leaves it, 16px of padding a side*: for en, ja and tc at each text
size, *holds both segments whole in the group with either checked, each
glyph one and a half of the root*; *drops the tick and sets the checked
word at weight 600* at *Extra large* and *keeps the tick and the checked
word at weight 500* at the other two; *keeps the checked segment's word
where it stood when the type flag appears, at Extra large*; and *keeps the
tick in the 343px row a 375px phone leaves it, at Extra large*.

`goal-contribute-dialog.component.spec.ts`, under *its Add / Take back
group in the row a 320px dialog leaves it*: *holds the group to its row
with every word whole and the checked one at weight 600*, in en, ja and tc
at text sizes 1 and 1.3, through the shared toggle-row check; and *keeps
each glyph, one and a half of the root, and the tick in a row wider than
420px, at Extra large*.

On the emulators, `phone-rows.smoke.spec.ts`: *draws a glyph no rule
sizes, the header's sidebar button's and a dashboard card's menu button's,
at 24px and at 31.2px once Extra large is set, in a button whose box stays
the size it was and holds the glyph whole*.

`npm run font-size:check`, with its self-test.

## What was rejected

- **Holding a glyph at 24px where a row ran short.** The two rows were
  fixed.
- **Growing the icon button's box with its glyph.** A 40px button holds a
  31.2px glyph whole.
- **Moving Material's px glyphs.** They are left as Material ships them;
  the table above names them.

## Consequences

- Every glyph the app does not size, and every icon button's, grows with
  the text size.
- At *Extra large* an icon button's glyph has 4.4px of padding a side
  where it had 8px.
- A menu item and a field with a suffix are 7.2px wider at *Extra large*
  than they were.
- On a 320px phone at *Extra large* the form's type toggle shows no tick;
  the checked segment is told by its fill and its heavier word.
- On a phone the goal contribution's two choices show no glyph.

## Departures from the issues and the plan

- **Only `period-selector`'s box moved.** The plan named three stylesheets
  with a 24px box; the other two hold no unsized glyph.
- **No pin was re-pinned.** The plan expected the growth to move pins in
  about fifty specs that set the text size; none moved.
- **The contribution's group was fixed too.** The plan named the form's
  type toggle; the contribution's group was found beside it.

## What the browser runs found

Journey 200 of [e2e.md](../e2e.md), read once on 2026-12-21 with the
browser pane out of view and *Extra large* set by `--app-font-scale` on
`<html>`, so diagnostic-grade. At 1024px every glyph read 1.3 times its
size, an unsized one 31.2px, in icon buttons that stayed 40 by 40. At 320
by 700 on eight pages no glyph stood outside its button, `.main-container`
did not scroll sideways, and the elements past the window's edge were the
same in number and in kind as with a 24px glyph forced in the page. A
row's menu held four items with their glyphs whole, and *Add
Transaction*'s type group stood 278px inside 278px. Not read: Japanese and
Traditional Chinese, 375px, the goal contribution's *Add / Take back*, a
form field's suffix, and a build of `main` for the comparison.

## Known gaps

- **Menu items and field suffixes are 7.2px wider at *Extra large*,** and
  no case measures either on a 320px phone.
- **The type group has 7 to 8px to spare on a 320px phone at *Extra
  large*,** in Verdana. A longer word, or a wider face, would use it.
- **Material's px glyphs stay**, as the table lists: at *Extra large* a
  chip's remove is 18px beside words 1.3 times their size.
- **The six illustration glyphs keep their px**, as 0241 recorded.
- **A longer catalog word was not tried** in either group; the cases read
  en, ja and tc as the catalogs hold them.
