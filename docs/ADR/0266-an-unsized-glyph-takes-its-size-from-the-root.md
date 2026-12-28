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
  already. It stands in a new `.direction-row` container,
  `goal-direction`, and in a row under `15rem`, the bound the form's type
  row takes, it takes 0213's `toggle-row` narrow rule: no glyph, no tick,
  the checked word at weight 600, words that wrap last. The full group,
  glyphs and tick, needs 236.5px at the default text size and 282.5px at
  *Extra large* in English, and 194.5px and 229.5px in Japanese and
  Traditional Chinese; `15rem` is 240px and 312px at those sizes. So the
  narrow group stands on a 320px or a 375px phone at *Extra large*, whose
  rows are 249.6px and 304.6px, and every row at the default text size
  and the 400px dialog at *Extra large*, 337.6px inside its padding, keep
  the glyphs and the tick.

  The rule was first written for a row of 420px or less, as 0213's other
  groups write it (`c5f83499`). The dialog is the compact size, 400px at
  most and 352px inside its padding, so its row is never wider than
  352px and the group had lost its glyphs and its tick at every width.
  The review found it, and `4d01ed38` set the bound to `15rem`.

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
  and stays in its middle*, its padding too half of what the glyph leaves,
  which a glyph token left at 24px fails.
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
group, which drops its glyphs and tick only in a row under 15rem: the full
group needs 236.5px at text size 1 and 282.5px at 1.3 in English, and
15rem is 240px and 312px*: six rows in en, ja and tc, each with either
segment checked, of the form *holds the full group to a 352px row with
every word whole, in en at text size 1: the 400px compact dialog less 24px
a side*. The rows are the 400px dialog's, 352px and 337.6px, a 375px
phone's, 327px and 304.6px, and a 320px phone's, 272px and 249.6px, at
text sizes 1 and 1.3. The two under `15rem`, 304.6px and 249.6px at 1.3,
are titled *the narrow group*: no glyph is displayed, no tick, and the
checked word is at weight 600. In the other four each glyph is one and a
half of the root and the tick is drawn. In all six the group stays inside
its row with no word split.

`period-selector.component.spec.ts`: *grows the clear's box with the text:
1.5rem, 31.2px a side at Extra large, round a glyph the scale already
sizes*.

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
- On a 320px or a 375px phone at *Extra large* the goal contribution's two
  choices show no glyph and no tick; at the default text size, and in the
  400px dialog at *Extra large*, they show both.

## Departures from the issues and the plan

- **Only `period-selector`'s box moved.** The plan named three stylesheets
  with a 24px box; the other two hold no unsized glyph.
- **No pin was re-pinned.** The plan expected the growth to move pins in
  about fifty specs that set the text size; none moved.
- **The contribution's group was fixed too.** The plan named the form's
  type toggle; the contribution's group was found beside it. Its bound
  was corrected once, from 420px to `15rem`, as above.

## What the browser runs found

Journey 200 of [e2e.md](../e2e.md), read on 2026-12-21 with the
browser pane out of view and *Extra large* set by `--app-font-scale` on
`<html>`, so diagnostic-grade. At 1024px every glyph read 1.3 times its
size, an unsized one 31.2px, in icon buttons that stayed 40 by 40. At 320
by 700 on eight pages no glyph stood outside its button, `.main-container`
did not scroll sideways, and the elements past the window's edge were the
same in number and in kind as with a 24px glyph forced in the page. A
row's menu held four items with their glyphs whole, and *Add
Transaction*'s type group stood 278px inside 278px.

The goal contribution's dialog was read twice. After the first pass, on
the tree before `4d01ed38`, at 320 by 700 and 1.3: the *Add / Take back*
group 256px inside 256px, its two glyphs not displayed, *Add* 104px and
*Take back* 151px, each 40px tall, the dialog's surface 320 of 320. After
the review's fix, on the tree at `6ee3c261`: at 1024px and scale 1 both
glyphs displayed and the group 350 of 350px; at 320 by 700 and scale 1
both displayed, 270 of 270; at 320 by 700 and 1.3 neither displayed, the
group 256 of 256 and the surface 320 of 320. The second reading covered
that dialog alone.

Not read: Japanese and Traditional Chinese, 375px, a form field's suffix,
and a build of `main` for the comparison.

Read on 2026-12-23, out of view, on the tree at `88970142`: five pages at
320, 375 and 1024px in Japanese and in Traditional Chinese, at the
default size, at *Large* and at *Extra large*. An unsized glyph read 24,
27.6 and 31.2px, no glyph stood outside its button, the icon buttons
kept their boxes but for Budgets' six, and the audit's overflow and
clipped-text probes found nothing at *Large* or *Extra large* that they
had not found at the default size. The dashboard's stat figures stood
inside their cells once fitted. Not read: a build of `main` for the
comparison, a form field's suffix, and any of it with the pane in view.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms: the six steps of journey 200 in English, a row's
menu and the type group in Japanese and Traditional Chinese with them,
and the five pages at 320, 375 and 1024px in the two languages at the
three sizes, the glyphs, the buttons' boxes and the two probes as the
reading out of view gave them. The dashboard's stat figures were timed on
arrival at *Extra large*, sampled after every frame for 1.5 s: over
eighteen arrivals through the router and eight by a load, in three
languages at three widths, no frame showed the shell or the document
wider than its box, and one sample of one arrival showed a figure
holding 4px more than its box, for 6 ms. The unfitted figures the reading out of view met
were the hidden pane's. Not read: a build of `main` for the comparison,
and a form field's suffix.

## Known gaps

- **Menu items and field suffixes are 7.2px wider at *Extra large*,** and
  no case measures either on a 320px phone.
  *Closed by
  [0312](0312-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  `glyph-size.spec.ts` measures a menu and a field with a suffix as
  a 320px phone holds them.*
- **The type group has 7 to 8px to spare on a 320px phone at *Extra
  large*,** in Verdana. A longer word, or a wider face, would use it.
- **Material's px glyphs stay**, as the table lists: at *Extra large* a
  chip's remove is 18px beside words 1.3 times their size.
- **The six illustration glyphs keep their px**, as 0241 recorded.
- **A longer catalog word was not tried** in either group; the cases read
  en, ja and tc as the catalogs hold them.
- **The contribution's group is read at the default text size and at
  *Extra large*,** and not at *Large*, where `15rem` is 276px.
  Read on 2026-12-23, out of view, at *Large* in English: full with both
  glyphs in a row of 344.8px at 1024px and of 319.8px at 375px, and
  narrow with neither in a row of 264.8px at 320px, the group as wide as
  its row in each. No case holds it at *Large*.
  Read in view on 2026-12-23: the same three rows at *Large*, 344.8 in
  345, 319.8 in 320 and 264.8 in 265, by a real Enter and a real Escape.
  *Closed by
  [0312](0312-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  the group's cases hold it at *Large*, full and narrow, in three
  languages.*
