# 238. A page header's text takes its row's free width, and its title keeps its own

**Status:** Accepted, implemented · **Date:** 2026-12-13 · **Issues:** #611

Reference documentation lives in [../layout.md](../layout.md),
[../household.md](../household.md),
[../accessibility.md](../accessibility.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A page header's title row and its text block now take the free width of
the header's row, and each thing in the block, the title, the subtitle and
a line a page projects under them, is as wide as its own words. The
household switcher, which stands in that block, alone asks for the block's
width, up to its 28rem. So on `/household` in ja and tc the switcher is as
wide as the column under it, or 28rem in a wider column, and its value
ends clear of its arrow, as it did in en. The header is as tall as it was
and its row breaks where it did. No title's words moved. A title's box,
and with it the focus ring a page shows on arrival, now ends with the
title's words, where it ran to the end of the header's widest line. The
finding is draft
[F48](../ui-audit/ledger-2026-11.md#f48-in-japanese-and-chinese-the-household-switcher-is-as-wide-as-its-header-text-not-its-column)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
met by journey 125 in the second browser run of
[0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md),
and a row of tracker #622.

Follows
[0212](0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md),
which stood the household page at the shell's edge, so the column under
its header is the shell's, and gave every page one title, the page
header's: twelve routes draw this header, and its rule reaches each.

Keeps the arrival of
[0219](0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md):
a page's heading takes focus as it did, with the app's ordinary ring,
around a narrower box. The switcher is that of
[0158](0158-an-account-holds-up-to-ten-memberships-each-named-by-an-index-it-owns.md);
its 28rem came with it in `c36016aa` and stands.

## Context

#611 reported the household switcher, the select in `/household`'s page
header, as wide as the header's text and not as the column under it. It
was read on 2026-11-28 on the emulators as the seeded account *Alex Chen*,
in light, at 1024, 375 and 320px, in ja, tc and en: journey 125 of
[../e2e.md](../e2e.md) and its re-drive, the audit's readings D2-j125-1
and R2-j125-2.

### In ja and tc the field stopped short of its column

- **The setup view**, the page's create-or-join view, with the switcher
  on *別の世帯を作成または参加* in ja and *建立或加入另一個家庭* in tc. The
  field was 240px wide in ja and 207px in tc at every width, against
  columns of 688, 303 and 248px at 1024, 375 and 320. Both values ended
  at the arrow's left edge, with no room between.
- **tc's member view**, a household's own page. The field was 280px, the
  subtitle's width, against 303px at 375 and 680px at 1024.
- **en.** The field was as wide as its column at 375 and 320, its value
  ending 31 and 57px clear of the arrow.

Those columns are the page's as it stood that day, padded 16px a side
inside the shell's own padding. 0212 took that padding away five days
later (`cf2410bd`), so the page's column is now the shell's, 32px wider:
280px in a 320px window whose page scrolls
([testing.md](../testing.md#a-320px-window-is-280px-of-content)). The
field's widths did not turn on the column, and 0212 did not move them:
before this record the cases below read 239.95, 206.97 and 280px.

### A percentage of a block that was as wide as what it held

`household.component.html` projects the switcher, a `mat-form-field` of
class `household-switcher`, into the page header's `[header-subtitle]`
slot, under the title and the subtitle. Since `c36016aa` its rule opened

```scss
.household-switcher {
  display: block;
  inline-size: 100%;
  max-inline-size: 28rem;
  margin-block-start: 12px;
```

and took Material's 180px off the field's infix (`inline-size: auto`), so
the field had no width but a share of its block's. The block is
`.page-header-text`, and the page header's sheet had no rule for it:

```scss
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 16px;
}

.page-header-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
```

- **Nothing in the row grew.** `.page-header-main`, the title row, is an
  item of `.page-header` and set no `flex`, so it was as wide as what it
  held, and `justify-content: space-between` sent the actions to the
  row's end. `.page-header-text` was a plain block, an item of the title
  row that did not grow either. So the text block was as wide as the
  widest line in it, or as the row where a line was wider than the row
  and wrapped.
- **A percentage of such a block is cyclic.** The block's width follows
  its content, and its content asked for the whole of the block's width.
  A browser breaks the circle in two steps. It sizes the block as if the
  field's `inline-size` were `auto`, so the field counts for its own
  content: the value on one line, the arrow and the field's padding. Then
  it gives the field 100% of the width the block came to.
- **So the field was as wide as the widest of three things**: the title,
  the subtitle and its own content. In ja's and tc's setup view its own
  content was the widest, 240 and 207px, and a field exactly as wide as
  its content has its value run to the arrow. In tc's member view the
  subtitle, *成員分享的交易，以及家庭自己的預算和目標*, was the widest
  and fitted on one line, and the field was its 280px.
- **In en the subtitle's longer words hid it.** *Share the transactions
  you choose with the people you live with* and *The transactions its
  members share, and its own budgets and goals* are wider than a phone's
  column and wrap, so the block was the column's width and the field
  with it. The rule was the same in three languages; en's words were
  longer.

### Why no case saw it

`page-header.component.spec.ts` held six cases of what the header
renders, and none laid it out in a row of a set width. The household
spec's two cases under *at a phone width* hold the switcher inside a
343px page and its open list inside the phone, which are upper bounds,
with the page in the stub's echoed keys. Nothing compared the field with
its column, and nothing rendered the page in ja's or tc's words, where
the short words are.

## Decision

### The title row and the text block take the row's free width

In `page-header.component.scss`, one declaration is added to
`.page-header-main` and one rule is new after it:

```scss
.page-header-main {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.page-header-text {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}
```

- **The title row grows.** `flex: 1 1 auto` gives `.page-header-main`
  what the actions and the row's 16px gap leave, and the whole row where
  a page projects no actions (`.page-header-actions` is `display: none`
  while it is empty).
- **Its base size is left `auto`, so the row breaks where it did.** A
  wrapping flex row breaks on its items' base sizes, not on what they
  grow to. With `auto` the title row's base is still its content's width:
  the actions stay beside the words while the words, the gap and the
  actions fit one row, and go under the words, at the row's start, when
  they do not.
- **The text block grows inside the title row**, after a leading control
  and its 8px gap where a page projects one.
- **`min-width: 0` lets the block be narrower than its longest word.** A
  flex item is otherwise no narrower than its content can be made, so a
  title of one long word would widen the block, and a block projected
  under it, past the row. `.page-header-main` carried `min-width: 0`
  already.

### The text block is a column, and each child keeps its own words' width

- **`align-items: flex-start`.** A column's items stretch across it
  unless told otherwise, and a stretched `h1` would be as wide as the
  row. Aligned to the start, each child is as wide as its content and no
  wider than the block, where its words wrap: the `h1`, the subtitle and
  a line a page projects. None needs a `max-width`.
- **The `h1` holds the title and what a page projects after it**
  (`[header-title-suffix]`), so on Transactions its own width is the
  title, the 8px gap and the count.
- **Margins add in a flex column, where they collapsed in a block.** Of
  each neighbouring pair in the block one margin is 0: the `h1`'s is 0,
  the subtitle's `4px 0 0`, the dashboard's line `mt-1 mb-0`,
  Transactions' line `4px 0 0`, the switcher's 12px at its start. So the
  sum and the collapse are one figure, and nothing moved down. No rule in
  `src/styles.scss`, in `src/theme` or in a page's own sheet names the
  header's classes.

### The switcher alone asks for the block's width

In `household.component.scss`, `align-self: stretch` stands where
`inline-size: 100%` stood:

```scss
.household-switcher {
  display: block;
  align-self: stretch;
  max-inline-size: 28rem;
  margin-block-start: 12px;

  ::ng-deep .mat-mdc-form-field-infix {
    inline-size: auto;
  }

  ::ng-deep .mat-mdc-select-value,
  ::ng-deep .mat-mdc-select-value-text {
    white-space: normal;
    overflow-wrap: anywhere;
  }
}
```

- **One child stretches.** The switcher is an item of the text block
  now, and `align-self: stretch` gives it the block's width, which is the
  row's free width. `max-inline-size: 28rem` stops it there: 448px at
  text size 1.
- **The rest of the rule is as it was**: `display: block`, the cap, the
  12px above, the infix without Material's width, and a value that wraps.
- **No template changed**, in the header or on the page.

### Where it is held

Twenty-one new unit cases, in two specs. They assert relations, the sizes
their own host sets, and heights that follow from set line heights; no
case gives a figure for a word's width, and one box is compared with
another to within half a pixel.

**The header, in a row of a set width.**
`src/app/shared/components/page-header/page-header.component.spec.ts`,
describe *PageHeaderComponent, in its row*: nine cases, the first six run
in a 320px and in a 688px row, fifteen in all. The host lays the real
header in a row of a width it sets and turns parts on: a 40px leading
button, a 96 by 40px action, a line with the dashboard's own classes
(`text-sm mt-1 mb-0`), and a block that stands in for the switcher
(`align-self: stretch`, `max-inline-size: 28rem`, 56px tall, 12px above).
The title is *Reports* and the subtitle *Your spending by month*. Verdana
is pinned with `pinToggleFace`
([testing.md](../testing.md#karma-serves-no-fonts)), and the box a part's
words are drawn in is read from a range over them.

1. *gives its text the whole of a 320px row, the title and the subtitle
   each as wide as their own words*. The title row and the text block are
   as wide as the row. The `h1` and the subtitle each start at the row's
   start, are as wide as their words and narrower than the row. Before
   the change it failed with
   `the text block: Expected 171.515625 to be close to 320, 0.` and
   `h1.page-title, against the 105.078125px its words take: Expected 171.515625 to be close to 105.078125, 0.`
2. *gives its text a 320px row less the actions and the gap between them,
   and keeps the actions at the row's end*. The gap is 16px, the actions
   are 96px wide, end at the row's end and stand beside the text, and the
   text block is the row less both. Before:
   `the text block: Expected 171.515625 to be close to 208, 0.`
3. *gives its text what a leading control and the actions leave of a
   320px row*. The control stands at the row's start and keeps its 40px,
   the text starts a gap after it and ends a gap before the actions.
   Before:
   `the text ends a gap before the actions: Expected 153.078125 to be close to 208, 0.`
4. *keeps a line a page projects under the title as wide as its own words
   in a 320px row*, and the title above it as wide as its own. Before:
   `the line, against the 100.734375px its words take: Expected 105.078125 to be close to 100.734375, 0.`
5. *lets a projected block that asks for the text's width have it in a
   320px row, up to the block's own 28rem*. The block starts at the row's
   start and is as wide as the row, or as 28rem of the root's font size
   where that is less. Before:
   `the block, against the row or its cap: Expected 171.515625 to be close to 320, 0.`
6. *is as tall in a 320px row as it was, its title, its subtitle and what
   a page projects under them where they were*. A pin: it passed before
   the change. The header is 36px with a title alone and 61px with a
   subtitle, which starts at 40px and is 21px tall. Actions stand 10.5px
   down a 61px header. A projected block starts at 73px in a header of
   129px. A projected line with no subtitle starts at 40px, is 20px tall,
   and the header is 60px.
7. *wraps a title too long for a 320px row inside the row, splits no word
   of it and scrolls nothing sideways, beside a leading control too*. A
   pin. This is the case that shows no child needs a `max-width`.
8. *stays as wide as a 320px row, and so does a block projected into it,
   under a title of one word the row cannot hold*. It holds
   `min-width: 0`. Before:
   `the text block: Expected 1083.28125 to be close to 320, 0.` and
   `the projected block: Expected 448 to be close to 320, 0.`
9. *breaks its row where it did: actions that fit beside the words by a
   pixel stay on the row, and in a row a pixel too short for both they go
   under the words, at the row's start*. A pin, and the case that holds
   the base size at `auto`. It measures the words, the gap and the
   actions and sets its own row a pixel either side of their sum, 285 and
   282px in the pinned face, so no face decides it. The header is 61px
   with the actions beside the words and 113px with them under: the
   text, the 12px row gap and the actions' 40px.

**The switcher against its column.**
`src/app/features/household/household.component.spec.ts`, describe *the
switcher against its column, in each language's own words*: six cases,
*is as wide as its column, or 28rem in a wider one, in en in the setup
view, its value ending clear of the arrow* and its five siblings, en, ja
and tc by the setup view and the member view.

- **The page's real template in the shipped words.** The spec's
  translation stub is given `catalogTranslator(locale, { strict: true })`,
  its locale and version signals are moved so every pipe reads again, and
  `lang` is set on the host as the app sets it. The four sections stay
  stubbed, as the spec had them. Verdana is pinned.
- **Both views as a reader reaches them.** Two live memberships, *The
  Lins* and *Flat 4B*; the setup view is reached by choosing it from the
  switcher. Each case first holds the switcher's value, the setup
  choice's words or the household's name, and the page's title in that
  language.
- **Three columns a case.** The host is set to 248, 303 and 688px in
  turn. At each, the column (`.page-container`) is the host's width; in
  the member view the sections under the header fill it; the field is as
  wide as the column, or as 28rem where that is less; the field starts
  where the column does; and the room between the value's last word and
  the arrow is more than 0.
- **ja's and tc's four failed before the change**, with
  `ja, the setup view, a 248px column: the switcher, against its column or its 28rem cap: Expected 239.953125 to be close to 248, 0.`,
  `tc, the setup view, a 248px column: the switcher, against its column or its 28rem cap: Expected 206.96875 to be close to 248, 0.`,
  `ja, the setup view, a 248px column: the room between the value's last word and the arrow, px: Expected 0 to be greater than 0.`,
  `tc, the member view, a 303px column: the switcher, against its column or its 28rem cap: Expected 280 to be close to 303, 0.`
  and
  `ja, the member view, a 688px column: the switcher, against its column or its 28rem cap: Expected 320.609375 to be close to 448, 0.`
  among others.
- **en's two are a pin.** They passed before the change at all three
  columns.

Of the twenty-one, fifteen failed before the change and six passed as
pins: en's two, the two height cases, the long title and the row break.

**Four mutations**, each run against the cases and put back:

- `.page-header-text` without `min-width: 0`: case 8 failed, the text
  block at 1083.28px and the projected block at 448px in a 320px row.
- `.page-header-main` at `flex: 1 1 0`: case 9 failed. The actions stayed
  on a row a pixel too short for the words and them: their top read 21
  where the case expects 94, and the header 82px where it expects 113.
- `.page-header-text` without `align-items: flex-start`: cases 1, 2 and 4
  failed at both widths, the `h1`, the subtitle and the projected line
  each as wide as the row, 320 and 688px.
- `.household-switcher` without `align-self: stretch`, and without the
  old percentage: all six household cases failed, the field 112.88px
  wide in the member view in each language, as wide as its own content.
  The older *keeps every choice in the open list inside the phone, the
  long name whole* failed with them.

`page-header.component.spec.ts` ran 21 of 21 after the change, where it
had held 6, and `household.component.spec.ts` 113 of 113, where it had
held 107. With `switch-on-choice.directive.spec.ts`, the household
folder's other spec, they ran 153 of 153; with the dashboard's and
Transactions' specs, `add-affordance.spec.ts` and
`phrase-breaks.spec.ts`, 505 of 505. The seventeen other unit specs that
render the real header or read it ran 1172 of 1172. No value an older
case pins moved.

**On the emulators.** `src/app/phone-rows.smoke.spec.ts`, *makes the
household switcher as wide as its column, the whole of the header, in a
280px page over a seeded household, in the keys this run renders and in
English*. A household is made through `HouseholdService` and `/household`
opened in the real shell, the page held to 280px. Twice, in the keys the
run renders and then in the English catalog's words, the header's row is
280px, its text column is as wide as the row, and the switcher is as wide
as the column and starts where it does. Without `align-self: stretch` on
`.household-switcher` it failed with
`in keys: the switcher, px, against its column's: Expected 138.90625 to be close to 280, 0.`
Against the stylesheets as they stood before the change the reading in
keys failed with
`in keys: the header's text column, px, against its row's: Expected 202.296875 to be close to 280, 0.`
and the English one passed: the English subtitle wraps and fills the
column either way, and a key is one short word, which is why the case
reads both.

### What was read

All of it in Karma on one Mac, with Verdana pinned and ja's and tc's
glyphs drawn in the Mac's own fallback face. The root is 16px, so 28rem
is 448px.

**The switcher**, by the six cases, before and after. Each cell is the
field's width, then the room between the value's last word and the
arrow, in px.

| Language, view | 248 before | 248 after | 303 before | 303 after | 688 before | 688 after |
|---|---|---|---|---|---|---|
| ja, setup | 239.95, 0 | 248, 8.05 | 239.95, 0 | 303, 63.05 | 239.95, 0 | 448, 208.05 |
| tc, setup | 206.97, 0 | 248, 41.03 | 206.97, 0 | 303, 96.03 | 206.97, 0 | 448, 241.03 |
| ja, member | 248, 135.13 | 248, 135.13 | 303, 190.13 | 303, 190.13 | 320.61, 207.73 | 448, 335.13 |
| tc, member | 248, 135.13 | 248, 135.13 | 280, 167.13 | 303, 190.13 | 280, 167.13 | 448, 335.13 |
| en, setup | 248, 30.20 | 248, 30.20 | 303, 85.20 | 303, 85.20 | 448, 137.59 | 448, 137.59 |
| en, member | 248, 135.13 | 248, 135.13 | 303, 190.13 | 303, 190.13 | 448, 335.13 | 448, 335.13 |

In ja's and tc's member view the field was already the column's width
wherever the subtitle is wider than the column and wraps. It fell short
where the subtitle fits on one line: tc at 303 and 688px, ja at 688px.

The household page's header was as tall after as before in all eighteen
readings, and the field started where it had:

| Language, view | Header at 248, 303, 688 | The field's top at 248, 303, 688 |
|---|---|---|
| ja, setup | 129, 129, 129 | 73, 73, 73 |
| tc, setup | 129, 129, 129 | 73, 73, 73 |
| ja, member | 150, 150, 129 | 94, 94, 73 |
| tc, member | 150, 129, 129 | 94, 73, 73 |
| en, setup | 174, 174, 129 | 94, 94, 73 |
| en, member | 171, 150, 129 | 115, 94, 73 |

The field is 56px tall, and 80px in en's setup view at 248 and 303px,
where *Start or join another household* takes two lines.

**The header**, by a probe that was not kept: twelve arrangements in a
320px and in a 688px row, read on the tree before the change and again
after it. Its title, *Reports*, is 105.08px wide and its subtitle
190.17px; the committed cases' subtitle is shorter, 171.52px.

Heights and offsets were the same in all twenty-four readings:

- A title alone: the header 36px, the `h1` at 0 and 36px tall.
- With a subtitle: the header 61px, the subtitle at 40px and 21px tall.
- With 40px actions: the header 61px, the actions 10.5px down, at x 224
  in the 320px row and x 592 in the 688px one.
- With a line projected under a subtitle, 4px above it and 21px tall:
  the line at 65px, the header 86px.
- With the dashboard's line and no subtitle, 14px on a 20px line: the
  line at 40px and 20px tall, the header 60px.
- With a projected block, 12px above it and 56px tall: the block at
  73px, the header 129px.
- A 40px leading control, a subtitle and actions in the 320px row, where
  238.17px, the 16px gap and 96px do not fit: the actions under the
  words at x 0 and y 73, the header 113px, both times.
- A long title: 108px tall in the 320px row, on three lines, and 72px in
  the 688px one. With a long subtitle and actions the header was 206 and
  149px, the actions on a line of their own at x 0, both times.

Widths that moved:

| | Before | After |
|---|---|---|
| The text block and the title row | 105.08 with a title alone, 190.17 with the subtitle | the row, 320 and 688; 208 and 576 beside 96px actions; 272 and 528 beside a leading control |
| A projected block | 190.17 | 320 in the 320px row, 448 in the 688px one, 208 beside actions in the 320px one |
| The `h1`'s box, under the subtitle | 190.17 | 105.08 |
| A projected line narrower than the subtitle | 190.17 | 140.78 |

272 is 320 less the control and its 8px gap, where the actions stand
under the words; 528 is 688 less those, the 16px gap and the 96px
actions.

## What was rejected

- **A width set on the household page alone**, in `ch` or as a
  `min-inline-size`. The field would then be as wide as a figure someone
  chose, right in one column, one face and one language, and the block
  it stands in would still be as wide as its words. The column is the
  shell's to give (0212), and the header is where its width was lost: the
  next block a page projects into the slot would have met the same
  header.
- **`flex: 1 1 0` for the title row.** It grows the same, and it moves
  where the row breaks. With a base of 0 the title row asks for nothing
  when the row is broken into lines, so the actions always fit beside it,
  and the words are squeezed where today the actions go under them. The
  second mutation above is this rule.
- **Stretching every child**, a column's own default. The `h1`, the
  subtitle and a projected line would each be as wide as the row, and the
  ring a page shows on arrival would span the row with the title's words
  at one end of it. The third mutation is this.
- **`inline-size: 100%` kept beside the stretch.** A stretch applies only
  to an item whose cross size is `auto`, so beside a percentage it is a
  declaration that does nothing. Either alone gives the width, now that
  the block takes the row's. The stretch is the one kept, and the fourth
  mutation shows the width rests on it.
- **Keeping a title's box as wide as the header's widest line.** It
  would take a wrapper round the title and the subtitle, or a grid, to
  rebuild a width nobody chose: the box was that wide because its block
  was, not because a title wants a ring that reaches the end of its
  subtitle. *Consequences* says what moved.

## Consequences

- **On `/household` the switcher is as wide as its column, up to 28rem,
  in each language and both views**, and its value ends clear of the
  arrow. In the pinned face, in a 248px column, ja's setup field is 248px
  where it was 239.95, and tc's 248px where it was 206.97; in a 688px
  column each is 448px.
- **en reads as it did** in the pinned face, at all three columns.
- **The header is as tall as it was, its parts start where they did, and
  its row breaks at the width it did.** No reading of a height, an offset
  or a wrapped arrangement changed.
- **A title's box now ends with its words, and so does the ring it shows
  on arrival.** The plan expected no title to change, and that was not
  so. The `h1` was a block-level box in a plain block, so it was as wide
  as the text block, which was as wide as the widest line of the header:
  190.17px under a subtitle of 190.17px in the probe, though its words
  take 105.08px. It is now 105.08px. Its words, its place and its height
  did not move. The arrival of 0219 focuses that `h1`, and the app's
  `:focus-visible` outline is drawn round the focused element's box, so
  wherever a subtitle or a projected line is wider than the title, the
  ring that reached the end of that line now ends after the title's last
  word, or after the count on Transactions. This is kept on purpose: a
  ring that hugs the words it names is the better reading.
- **Which pages that is.** Seven of the twelve give the header a
  subtitle: Settings, `/ai`, About, Smart Import, the household, the
  data hub and Reports. The dashboard projects its greeting, and
  Transactions its totals line on a phone. On Budgets, import history
  and search history, which have neither, the `h1` was as wide as its
  words already and its box did not change.
- **A subtitle and a projected line are as wide as their own words too.**
  The same holds for a line narrower than the title or the subtitle, the
  dashboard's greeting and Transactions' totals line: 140.78px where it
  was 190.17 in the probe. The totals line's
  `clip-path: inset(-24px -6px)`
  ([0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md))
  is measured from its own box. Where the line is narrower than the
  title and its count, that box now ends where the line's parts end, and
  the clip stands 6px past them and not past the end of a wider title.
  `transactions.component.spec.ts`'s *keeps the whole focus outline of an
  action that ends the line*, which narrows the line to its action before
  it reads, passes as it stood.
- **A block a page projects under the title can be as wide as the
  column**, by asking: `align-self: stretch`. One that does not ask is as
  wide as its content.
- **A title of one word the row cannot hold no longer widens the text
  block**, or a block projected under it.
- **Twelve routes take the rule**, since 0212 made the page header every
  page's title.

## Departures from the issue and the plan

- **A title's box did change.** The plan's sixth call was headed *no
  title changes size* and said every page's `h1`, its focus ring on
  arrival and Transactions' totals line "stay as they are". It guarded
  against a ring that would span the row, and did not see that the box
  was already wider than its words: as wide as the header's widest line,
  190.17px under a 190.17px subtitle in the probe, for words of 105.08px.
  The words, their place and their height stayed. The box is now as wide
  as the words, so the ring on arrival ends with the title where it
  reached the end of a wider subtitle or projected line; on a page with
  neither, nothing moved. A projected line narrower than the title or the
  subtitle narrowed to its own words the same way. This is accepted on
  purpose: a ring that hugs the words it names is the better reading, and
  yesterday's box would take a wrapper element or a grid, for no gain.
  What the plan asked of the cases, an `h1` and a subtitle the width of
  their own words, is what they hold.
- **`align-self: stretch` replaced `inline-size: 100%`.** The plan named
  the stretch and said nothing of the percentage. *What was rejected*
  gives the reason one of them had to go.
- **Six household cases, one a language and a view.** The plan listed ja
  and tc by two views and three hosts, and a pin for en. Each case reads
  its three columns in turn and names the column in every failure line,
  and en's pin is the same case in en's words, which passes on the
  unchanged code.
- **Seven header cases the plan did not list.** It listed the first two.
  The leading control (3), the projected line (4) and the projected block
  in the header's own spec (5) hold what the rule gives; the heights (6)
  and the long title (7) pin what it must not move; the one-word title
  (8) and the row break (9) hold `min-width: 0` and the `auto` base, the
  two declarations the plan's cases pass without.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 168](../e2e.md#168-the-switchers-width)), on
`/household` in a member's view, *Chen home*, and in the setup view, the
switcher's last choice, in en, ja and tc. The first was read with the
pane in view; the second, of the final code tree, `ce4690c5`, with it
out of view.

**The switcher against its column.** In each view and each language: at
320px the switcher is 280px, its column 280px and the card under it
280px, from x 16; at 375px each is 335px; at 1024px the switcher is
448px, its 28rem cap, in a 712px column, 720px in the setup view, whose
page does not scroll. The second reading read ja and tc at all three
widths and en at 320px, and agrees.

**The value and the arrow.** The value is never cut, and stands clear of
the arrow everywhere. In a member's view the room between them is 156px
at 320px, 211px at 375px and 324px at 1024px. The setup view at 320px is
the narrowest: 8px in en (*Start or join another household*), 40px in ja
and 73px in tc. At 375 and 1024px the setup view's room, read in the
second reading, is 95 and 208px in ja and 128 and 241px in tc; en's was
not recorded there.

**Every route's title.** In en, at 1024 and at 320px, `/dashboard`,
`/transactions`, `/budgets`, `/reports`, `/household`, `/ai`, `/data`,
`/settings` and `/about`, each arrived at through its menu link: each
`h1`'s box is as wide as its own words, 109.7, 162.3, 83.6, 79, 109.7,
136.6, 99.7, 84 and 61.6px in that order; its left edge is at 280 at
1024px, 328 on `/ai`, after its back control, and at 16 at 320px, 64 on
`/ai`; and focus is on the `h1` after each arrival. The second reading
read the nine again at 320px, in a 280px row, and agrees. At 320px a
real Enter on the bottom bar's *Budgets* link, in the first reading:
focus on the `h1`, which matches `:focus-visible`, its outline solid,
2px, offset 2px, the `h1` at x 16 to 99.6, 83.6px, in a 280px row.

The titles were read on this branch alone, each against its own words,
and not against a build of `main`. That a title's box used to reach the
end of a wider subtitle (*Consequences*) is the probe's reading, and no
browser's.

No defect was met. Not read: text size 1.3 on the household page;
Transactions' totals line on a phone; and WebKit.

## Known gaps

- **What the specs do not read, and the browser run did.** No spec reads
  the page in the app's own face, in a real window of 320, 375 or
  1024px, or against the cards under the header: the cases stub the
  page's four sections and compare the field with its column. And no
  spec reads any other route's title, the ring it shows on arrival, or
  Transactions' totals line on a phone in its narrower box; the cases
  hold the `h1`'s box, which the outline follows. Journey 168 of
  [../e2e.md](../e2e.md) read the switcher in both views at the three
  windows in three languages, against the card under it at 320 and
  375px, nine routes' titles, and the outline after an arrival by a real
  Enter (*What the browser runs found*). It read the titles on this
  branch alone, not against a build of `main`, and it did not read
  Transactions' totals line.
- **The cases' columns are the issue's, not today's.** 248, 303 and
  688px were the page's columns when it padded 16px a side. Since 0212 a
  320, a 375 and a 1024px window give it 280, 335 and 712px where the
  page scrolls, by the shell's own figures; journey 168 read those three
  columns, and 720px in the setup view, whose page does not scroll. The
  relation the cases hold does not turn on the column, and the narrower
  column is the harder one for the value's room, but no case stands at
  the widths the page has now.
- **Text size 1.3 was not read on the household page.** The cap follows
  the root's font size, 582.4px there. The value's words grow with the
  text and a phone's column does not; the rule lets the value wrap, and
  nothing read where it then ends.
- **ja's setup value ends 8.05px before the arrow in a 248px column**, in
  the pinned face: twelve glyphs at 16px with 0.5px of tracking, 197.95px,
  in a value box of 206px. It is clear, and the case asks only for more
  than 0. By the sum above the page's own column leaves about 40px, and
  journey 168 read 40px there.
- **en at 688px read 448px before the change only because the pinned
  face's subtitle is wider than 28rem**: the text block read 451.14 and
  477.48px in the two views. In the app's narrower face en may have
  fallen short of its cap in a wide column before. Not measured.
- **On the dashboard from 600px and on Reports from 768px the header may
  have no free width to take.** Each page puts `.header-section` on the
  header's host, a flex row from that width, and the header is an item of
  it that does not grow. By the two stylesheets the header is then as
  wide as its content and its text as wide as its widest line, as before,
  with each line's box its own words' all the same. No case lays either
  page's header out and nothing measured it.
- **Margins no longer collapse in the text block.** A page that projected
  two things whose margins met would get their sum. None does today, and
  nothing gates it.
- **Nothing tells a page to ask.** A new block projected into the slot is
  as wide as its content until its own rule says `align-self: stretch`.
  The header's fifth case shows the way and holds no page to it.
- **A word wider than the row still runs past it.** The eighth case holds
  the block and what is projected under it, not the word: its title of
  forty letters is wider than the row before and after.
- **The emulator case reads one column, in the member view, in keys and
  in English.** The run serves no catalog, so ja and tc, where the field
  fell short, are not read against the emulators; the reading in keys,
  whose subtitle is one short word, is the one that fails on the old
  stylesheets. The page is held to 280px in Karma's 756px window, and the
  setup view is not opened. `app.smoke.spec.ts` reads where the first
  drawn child of `.page-header-main` starts on every page it opens; no
  reading here moved a part across.
- **The runner's face has not read these cases.** They assert relations
  and heights that follow from set line heights. ja's setup case at 248px
  passes by the 8.05px above in one Mac's fallback face; the first run
  on the Linux runner is the reading of it.
