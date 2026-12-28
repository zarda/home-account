# 240. A recurring row's text opens its payments

**Status:** Accepted, implemented · **Date:** 2026-12-13 · **Issues:** #597

Reference documentation lives in [../insights.md](../insights.md),
[../accessibility.md](../accessibility.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

On `/reports`, in the *Spending Patterns* tab's list of recurring
payments, a row that has payments to show is now opened by its own text.
The row's name and details are one native button with `aria-expanded`,
named by the words it shows and never under 40px tall, and a chevron at
the start of the name's line shows whether the row is open. The separate
chevron button is gone, and its name, `insights.showTransactionsFor`, has
left the three catalogs. So the line under a detected row's name holds
its amount and *Track as recurring* and nothing else: in a 176px row, the
row the audit read in a 320px window, at text size 1.3, no button stands
alone on a third line, in en, ja or tc. A row with no payments to show
keeps a plain block, with no button and no chevron. The finding is draft
[F34](../ui-audit/ledger-2026-11.md#f34-at-text-size-13-materials-fixed-expansion-headers-cut-an-open-categorys-name-and-a-detected-recurring-row-takes-a-third-line)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
the third line its row A105 left to be filed, and a row of tracker #622.

Amends
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
*Every control has a name of its own*, item 6, and
[0192](0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md),
*Ten more controls name their item*. Their rule stands: a control
repeated per item names its item, and the control that opens a group's
payments still does, by the group's label, the first of its own words.
What changes is the name and the button it named. 0187 named the row's
two buttons from the catalog, `insights.convertToRuleFor` and
`insights.showTransactionsFor`, *Show transactions for {name}*. The
second is retired with its button, and the opener's name is the row's
words. 0192 gave the insight card keys of its own and said the recurring
list kept `insights.showTransactionsFor`. The list no longer does, and
no template reads the key.

Follows row A105 of 0207 (`d271b125`), which made the row a container and
stacked it under 400px of its own width: the name beside its chip, the
amount and the controls on a line below. That rule is not changed here.

Keeps the conversion of
[0020](0020-detected-groups-convert-through-the-prefilled-form.md):
*Track as recurring* opens the prefilled form as it did, under the name
0187 gave it.

Applies [0010](0010-nothing-truncates.md): a name wraps beside the
chevron or under it, and nothing is cut.

The issue's other half, the expansion headers, is record
[0239](0239-an-expansion-header-grows-with-its-words-open-or-closed.md)'s.

## Context

#597 reported, beside the expansion headers of 0239, a leftover of the
text-size fixes in the list the *Spending Patterns* tab titles *All
recurring payments*: a detected row's drill-down button on a third line.

### A row's line could not hold an amount and two buttons

Each recurring group is a row. It held a 32px category chip; a text
block, the group's name over its details (the cadence, a middle dot, the
count of its payments, and a price flag where the amount went up); the
amount over *per month*; and up to two of Material's 40px icon buttons.

- **A detected row**, under *Found in your history*, could hold both:
  *Track as recurring* (`.row-convert`), and after it the button that
  opened the group's payments in place (`.row-toggle`).
- **A declared row**, under *Set up by you*, has no *Track as recurring*.
- **Either had the second button only with payments to show**:
  `canExpand` wants ids for the group and a list that is no frozen
  snapshot's.

The second button, as it stood:

```html
          @if (canExpand(group)) {
            <button
              mat-icon-button
              class="row-toggle"
              (click)="toggle(group)"
              [attr.aria-expanded]="isExpanded(group)"
              [attr.aria-label]="'insights.showTransactionsFor' | translate: { name: group.label }"
            >
              <mat-icon>{{ isExpanded(group) ? 'expand_less' : 'expand_more' }}</mat-icon>
            </button>
          }
```

Since `d271b125` the row is a container
(`container: recurring-row / inline-size`), and under 400px of row it
wraps:

```scss
@container recurring-row (max-width: 399.98px) {
  .row-main {
    flex-wrap: wrap;
    justify-content: flex-end;
    row-gap: 8px;
  }

  .row-text {
    flex-basis: calc(100% - 32px - 12px);
  }
}
```

So the first line is the chip, a 12px gap and the text block, and what
follows wraps under them, set at the row's end, 8px lower.

The audit read the row at 176px in a 320px window. There the text block
is 132px, and the second line has 176px for everything else:

- **Two buttons and the gaps before them take 104px**, 40 + 12 + 40 + 12,
  which leaves the amount 72px.
- **One button and its gap take 52px**, which leaves the amount 124px.

The amount block is as wide as the wider of its figure and *per month*,
and it never wraps (`white-space: nowrap`). A flex line that cannot hold
its last item sends it to the next, and the last item was `.row-toggle`.

Read in Karma, with Verdana pinned, by a probe that was not kept, on the
width cases' three rows (the whole table is under *What was read*):

| | The amount, a detected row | Its buttons | The amount, the declared row | Its button |
|---|---|---|---|---|
| en, text size 1 | 62.8px | both beside it | 79.8px | beside it |
| ja, 1 | 67.6px | both beside it | 79.8px | beside it |
| tc, 1 | 76.1px | `.row-toggle` alone on a third line | 101.1px | beside it |
| en, 1.3 | 81.7px | `.row-toggle` alone on a third line | 103.7px | beside it |
| ja, 1.3 | 87.9px | `.row-toggle` alone on a third line | 103.7px | beside it |
| tc, 1.3 | 98.9px | `.row-toggle` alone on a third line | 131.4px | alone on a third line |

The button stood at the row's end, under the amount, and its line cost
the row 48px, the button's 40px and the 8px between lines. In en and ja
at 1.3 a detected row's `.row-main`, from the top of its name to the
foot of that button, was 208.1px. Nothing was cut.

### The issue named two of those places, and left the choice open

The issue gave the third line at 320px in ja and tc at 1.3, measured in
the component's Karma cases. No seeded account held a detected row, so no
browser had read one: the audit's row A105 marks a detected row as not
read. The issue proposed nothing for it. The third line was to be
accepted, or folded into the row's second line, and its criterion asked
for the amount and both buttons on the second line, or for the third
line to be accepted and recorded.

The amount and both buttons cannot share that line. The amount is a
figure and does not shrink, the buttons are held to 40px, and past 72px
of amount the three need more than 176px.

### Why no case held it

`d168d093`'s cases, in the describe *a row's label, amount and controls
at a row's width, in the words and figures a reader sees*, held each
label in whole words on two lines at most, the amount on one line, each
control at 40px, and every part inside the row. None read which line a
part stood on.

## Decision

The question the issue left was decided: the row's text opens it. The
name-and-details block is the disclosure, the chevron button goes, and
only *Track as recurring* shares the amount's line.

### The row's text is the button that opens its payments

In `recurring-list.component.html`, inside each row's `.row-main`, after
the chip and before the amount:

```html
          @if (canExpand(group)) {
            <button
              type="button"
              class="row-text"
              (click)="toggle(group)"
              [attr.aria-expanded]="isExpanded(group)"
            >
              <mat-icon class="row-chevron" aria-hidden="true">{{ isExpanded(group) ? 'expand_less' : 'expand_more' }}</mat-icon>
              <ng-container [ngTemplateOutlet]="words" [ngTemplateOutletContext]="{ group: group }" />
            </button>
          } @else {
            <div class="row-text">
              <ng-container [ngTemplateOutlet]="words" [ngTemplateOutletContext]="{ group: group }" />
            </div>
          }
```

and, at the template's end, the words both branches render:

```html
<ng-template #words let-group="group">
  <span class="row-label">{{ group.label }}</span>
  <span class="row-meta">
    {{ cadenceLabel(group) }}
    &middot;
    {{ 'insights.occurrences' | translate:{ count: group.occurrenceCount } }}
    @if (group.priceIncreased) {
      <span class="row-flag">
        <mat-icon>trending_up</mat-icon>
        {{ 'insights.priceIncreased' | translate }}
      </span>
    }
  </span>
</ng-template>
```

- **A native button.** It takes a click, Enter and Space with no handler
  of its own for keys, and `type="button"` submits nothing.
- **Its state is `aria-expanded`**, `"false"` closed and `"true"` open,
  from the same `isExpanded` the old button read.
- **It is named by its own words.** It carries no `aria-label`, so its
  name is what it shows: the group's name, the cadence, the count, and
  the price flag's words when the flag shows. In the shipped catalogs,
  *Rent monthly · 4 payments*, *Rent 毎月 · 4回の支払い* and *Rent 每月
  · 4 次支付*.
- **The chip, the amount and *Track as recurring* stay outside it.**
- **A row with nothing to show keeps a plain block.** Where `canExpand`
  is false, a frozen snapshot's row or a group with no ids, the text
  block is the `div` it was, with no state, no chevron and no button.
- **One template for the words.** Both branches render `#words`, so a
  row's name and details are written once.
- **The component's class did not change.** `canExpand`, `toggle` and
  `isExpanded` are the old button's, so the same row opens, one at a
  time, and its payments are listed in place under it, as before.

### The chevron is a glyph at the start of the name's line

The chevron is inside the opener, before the label and not in it: a
`mat-icon` with a literal `aria-hidden="true"`, `expand_more` closed and
`expand_less` open. It stands where a native disclosure keeps its
triangle. In `recurring-list.component.scss`:

```scss
.row-text {
  display: block;
  min-width: 0;
  flex: 1;
  font-size: var(--text-sm);
}
```

```scss
.row-chevron {
  font-size: 1.25em;
  width: 1em;
  height: 1em;
  line-height: 1em;
  margin-inline-end: 0.2em;
  vertical-align: -0.2em;
}

.row-label {
  font-weight: 500;
  overflow-wrap: anywhere;
}
```

- **The text block is a block, in both branches.** It was a flex column.
  As a block, the chevron and the name are one line of text, and the
  details, still `display: flex`, start the next line.
- **The block carries the name's size.** `--text-sm` moved from
  `.row-label` to `.row-text`, so the first line's height is the name's
  own, 21px at text size 1 and 27.3px at 1.3, as when the label was a
  flex item, and the chevron's `em` is the name's.
- **The chevron is sized in `em`**: 1.25 times the name's size, in a
  square box of its own size, with a margin of 0.2 of its size after it.
  It takes 1.5em of the name's first line, 21px at text size 1 and
  27.3px at 1.3, and grows with the text.
- **`vertical-align: -0.2em` sets it on the line's middle** without
  making the line taller. Without it the details started 1.5px lower at
  text size 1 (*Where it is held*).
- **It is inline, not floated.** Material's sheet makes a `mat-icon` an
  inline-block. A line may break on either side of an inline-block, so a
  first word that does not fit beside the chevron goes whole to the next
  line, and `overflow-wrap: anywhere` is tried only on a word the column
  itself cannot hold. No white space stands between the glyph and the
  label, and none is needed.
- **It is a sibling of the label**, so `.row-label`'s text is the name
  alone.
- **Its margin is logical**, `margin-inline-end`.
  [0071](0071-direction-comes-from-the-locale-and-physical-css-is-frozen.md)
  froze the physical spellings, and `direction:check` passed at its
  baseline.

### The opener keeps the look of the text it holds

```scss
button.row-text {
  appearance: none;
  box-sizing: border-box;
  min-height: 40px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--text-sm);
  text-align: start;
  cursor: pointer;

  &:hover {
    background: var(--surface-muted);
    box-shadow: 0 0 0 4px var(--surface-muted);
  }
}
```

- **The reset.** No fill, border, margin or padding, the row's colour
  and face, and text from the start edge. `font: inherit` resets the
  size, so `font-size` is written again after it.
- **A 40px floor.** At text size 1, in the pinned face, a name on one
  line over details on one line is 39px of words, and the opener is
  40px, its words in its middle. Taller words make a taller opener.
- **The focus ring is the app's own.** `src/styles.scss` gives every
  `:focus-visible` element `outline: 2px solid var(--color-primary)`
  with `outline-offset: 2px`, 3px wide under high contrast. A plain
  button takes it with nothing written here, and nothing here takes it
  away.
- **Under a pointer the opener is tinted** `--surface-muted` on the
  row's `--surface-subtle`, and the same colour as a 4px `box-shadow`
  spread, so the tint stands 4px clear of the words without a padding
  that would move them. `border-radius` rounds the tint and the ring.
  Nothing eases it.

### The button and its name go

The `.row-toggle` button is out of the template and its rule,
`.row-toggle { flex-shrink: 0; }`, out of the stylesheet.
`insights.showTransactionsFor` is out of `en.json`, `ja.json` and
`tc.json`: *Show transactions for {name}*, *「{name}」の取引を表示* and
*顯示「{name}」的交易*. It had no other reader. The insight card's keys,
`insights.showTransactionsNamed` and its like, are untouched.

### The amount's line holds the amount and Track as recurring

With one 40px button and its 12px gap, the amount's line in a 176px row
has 176 − 40 − 12 = 124px for the amount where it had 72px, and a
declared row's amount has the line to itself. The container rule of
`d271b125` is as it stood. From 400px of row everything is on one line,
as before, and the text block takes the 52px the button and its gap
held.

### Where it is held

In
`src/app/features/reports/insights/recurring-list/recurring-list.component.spec.ts`,
describe *RecurringListComponent, through its own template*: the list's
real template with the real chip and Material's real icon.

**Six cases were rewritten with the change**, since each read the button
that is gone.

- *opens a row in place and closes it again by a click, by Enter and by
  Space on its text, the same button each time*, which was *expands a
  row in place and collapses it again*. After each of six presses it
  reads `aria-expanded`, the chevron's glyph and the payments list as
  the row's own child, and holds that the opener is the element it was.
  Before: `the row's text, a button: Expected null not to be null.`
- *sets a group with no payments to show in a plain block, with no
  button to open it and no chevron*, which was *offers no toggle for a
  group with no drill-down ids*: a declared and a detected row, each a
  `div` with no `aria-expanded` and no chevron, the first with no button
  at all and the second with *Track as recurring* alone.
- *names each row's convert by the group's label and its opener by its
  own words in en*, and in ja and in tc, which were *names each row's
  convert and toggle by the group's label in …*. From the shipped
  catalogs, through `accessibleName`: each opener's name is its name,
  its cadence and its count, with one space between the name and the
  details, and no opener carries an `aria-label`. Before:
  `Expected $[0] = null to equal 'Rent monthly · 4 payments'.`
- *leaves a frozen snapshot row no button at all: its text is a plain
  block and nothing converts*, which was *strips both row controls from
  a frozen snapshot*. The old case asked for `.row-toggle` and would
  have passed on a class that no longer exists, so this one reads every
  button of the row.

The second and the fourth passed before the change too: they read rows
that never had the old button. `partName`, by which the width cases name
a part in a failure, calls `button.row-text` *the opener* where it
called `.row-toggle` *the drill-down toggle*.

**Eighteen cases are new.** Seven stand in a describe of their own, *a
row with payments to show*:

1. *holds one button besides Track as recurring: its name and details,
   with the chip and the amount outside it*. A declared row's buttons
   are the opener, a detected row's the opener and *Track as recurring*;
   the opener is a `type="button"` child of `.row-main` that holds the
   chevron, the label and the details in that order and no chip, amount
   or button. Before:
   `Expected $[0][0] = 'mdc-icon-button mat-mdc-icon-button mat-mdc-button-base row-toggle mat-unthemed _mat-animation-noopable' to equal 'the opener'.`
2. *keeps the chevron out of the name: a decorative glyph set before the
   label, whose text is the name alone*. The label's whole text is
   *NETFLIX.COM*; the chevron is a `mat-icon` with `aria-hidden="true"`,
   the opener's own child, the label next after it; the opener's name
   holds no `expand_`; and the computed displays are a block opener, an
   inline-block chevron with `float: none`, an inline label and flex
   details.
3. *holds the opener to 40px of height where its two lines need less*:
   a name on one line over its details, two lines whose heights come to
   less than 40px, in an opener no shorter than 40px.
4. *reads an opener's words as a plain row's: the same face, sizes and
   colours, from the same edge, with no fill, border or padding of a
   button's own*. An opener and a plain row of one name: eleven computed
   type properties of the label and of the details are equal in both,
   the opener's own box computes no fill, border, padding, margin or
   shadow, and the text block's start and width and the details' start
   are a plain row's.
5. *draws the app's own focus outline round a focused opener in every
   palette, and keeps focus on it as it opens and closes*. Focused as a
   key press does, in the four palettes: a solid outline in
   `--color-primary`, 2px wide and 2px out, 3px wide under high
   contrast, at 3:1 or more on the row behind it, its four edges inside
   the tinted row; and after each of two presses of Enter the opener
   still holds focus.
6. *passes the shared axe pass with a row closed and with it open, in
   the words a reader sees*: a declared row and a detected row with its
   price flag showing.
7. *tints the opener under the pointer in a surface the row is not, read
   from its stylesheet*: one `:hover` rule for `button.row-text`, its
   fill `var(--surface-muted)`, a colour that is not the row's own fill
   in any of the four palettes. Before:
   `the hover rule's fill: Expected undefined to be 'var(--surface-muted)'.`

Eleven stand in the width describe, whose `layOut` sets the list to a
row's width, pins Verdana on the host and on three of Material's font
tokens ([testing.md](../testing.md#karma-serves-no-fonts)), stamps the
text size on the root and renders each language's own words and
figures:

8. *sets the amount and Track as recurring on one line under the name,
   and nothing on a third, in a 176px row (a 320px window), in en at
   text size 1.3*, and the same in ja and in tc. The row's parts, line
   by line, are the chip and the opener, then the amount and *Track as
   recurring*, or the amount alone in the declared row. Before:
   `Gym membership: the row's parts, line by line: Expected $.length = 3 to equal 2.`
9. *stands the chevron at the start of the name's first line, a square
   1.25 times the name's size, in a 176px row, in en at text size 1*,
   and in a 176px row in ja at 1.3 and in tc at 1.3, and in a 600px row
   in en at 1. The chevron starts where the opener does, ends before the
   name's first character, has its middle inside the first line's
   height, and is 1.25 times the label's computed size: its font size
   and its line box exactly, its box to 0.05px. At 1.3 the box is laid
   out at 22.73px under a font size of 22.75px.
10. *sets the chevron on the name's line without making that line
    taller: the details start as far under the block's top with it as
    without, to a pixel, at text size 1*, and at 1.3: an opener beside a
    plain row of the same name.
11. *sets a name of one long word whole on the line under the chevron
    where it fits the column and not the space beside the chevron, in en
    at text size 1*, and in ja at 1.3. The case measures
    *Krankenversicherung* and what the chevron takes in a 600px row,
    then lays the row out again with a column the word's width, rounded
    up, and 2px. It holds that the column is wide enough for the word
    and not for both, that the word is on one line with no character
    split from it, at the column's start and under the chevron's line,
    and that neither the label nor the opener cuts or scrolls.

Cases 8 to 11 are eleven by language, text size and width. The six older
width cases keep every assertion; `layOut` now takes its groups as an
argument, with the old three as the default.

**Red and green.** The spec as first written, 45 cases, ran against the
unchanged component: 21 failed. The axe case was added after the change
and never ran red, since the old row gave it nothing to fail on. On the
committed tree the file runs 46 of 46, where it held 28. With
`truncation-guard.spec.ts`, `insights-tab.component.spec.ts`,
`translation-keys.spec.ts` and the insight card's, the narrative's and
the two snapshot components' specs it ran 240 of 240. `i18n:check`,
`icon-labels:check`, `motion:check` and `npm run build` passed.

**The truncation guard's line.** `src/app/shared/truncation-guard.spec.ts`,
*wraps a long label rather than shortening it*, renders this list in a
311px box and read the label's `scrollWidth` against its `clientWidth`.
The label was a flex item, a box of its own. In a block it is an inline
box, and an inline box reports 0 for both, so the line would have passed
whatever the label did. It now holds that the label is inline, that the
label ends inside its block, and that the block's own `scrollWidth` is no
more than its `clientWidth`, each to a pixel. The line was rewritten in
the commit that made the label inline, so it never stood over an inline
label.

**Two wrong placements, tried and put back**, to see the new cases fail
on them:

- **Without `vertical-align`** two cases failed:
  `the details' start under the block's top, 22.5 with the chevron and 21 without: Expected 1.5 to be less than or equal 1.`
  At 1.3 the readings were 30.03 against 27.30.
- **With `float: inline-start` on the chevron** three failed, both
  long-word cases with
  `the word on one line, no character split from it: Expected $[0].lines = 2 to equal 1.`
  and case 2 on its reading of the chevron's display and float.

**On the emulators.** `src/app/phone-rows.smoke.spec.ts`, *opens a
detected payment's row by its text block, one button, onto the five
payments the emulator holds, and sets its amount and Track as recurring
on one line at Extra large, on Reports' Patterns tab in a 280px page*.
Five monthly payments of 12.95 to 12.99 are seeded and the tab opened in
the real shell. The row's buttons are the text block and *Track as
recurring*; the block reads `aria-expanded` false, and true after a
click, with five payments listed whose amounts are the five documents';
and at Extra large the amount and the button share the row's last line,
in that order, inside the row and under the text block. With
`(click)="toggle(group)"` taken off the opener it failed with
`Timed out waiting for: the row's payments`.

### What was read

In Karma on one Mac, with Verdana pinned, by a probe that was not kept.
The rows are the width cases' own, in USD: *Monthly rent*, declared, at
2,200 a month, and *Gym membership* at 49.99 and *Netflix subscription*
at 15.99, detected, each with payments to show. The readings after the
change were taken again on the committed tree and were the same.

**In a 176px row.** The chip is 32px square and the text block 132px
wide in every row, before and after. Each cell is before, then after, in
px; the row's height is `.row-main`'s, to which the row adds 20px of
padding.

| | The amount's width | The text block's height | The row's height |
|---|---|---|---|
| en, 1, *Monthly rent* | 79.8 | 57 / 57 | 105 / 104 |
| en, 1, *Gym membership* | 62.8 | 57 / 78 | 105 / 126 |
| en, 1, *Netflix subscription* | 62.8 | 78 / 78 | 126 / 126 |
| en, 1.3, *Monthly rent* | 103.7 | 74.1 / 101.4 | 132.8 / 160.1 |
| en, 1.3, the two detected rows | 81.7 | 101.4 / 101.4 | 208.1, a third line / 160.1 |
| ja, 1, *Monthly rent* | 79.8 | 39 / 40 | 87 / 87 |
| ja, 1, *Gym membership* | 67.6 | 39 / 60 | 87 / 108 |
| ja, 1, *Netflix subscription* | 67.6 | 60 / 60 | 108 / 108 |
| ja, 1.3, *Monthly rent* | 103.7 | 74.1 / 101.4 | 132.8 / 160.1 |
| ja, 1.3, the two detected rows | 87.9 | 101.4 / 101.4 | 208.1, a third line / 160.1 |
| tc, 1, *Monthly rent* | 101.1 | 39 / 40 | 87 / 87 |
| tc, 1, *Gym membership* | 76.1 | 39 / 60 | 135, a third line / 108 |
| tc, 1, *Netflix subscription* | 76.1 | 60 / 60 | 156, a third line / 108 |
| tc, 1.3, *Monthly rent* | 131.4 | 50.7 / 78 | 157.4, a third line / 136.7 |
| tc, 1.3, the two detected rows | 98.9 | 78 / 78 | 184.7, a third line / 136.7 |

After the change the chevron's box is 17.5px square at text size 1 and
22.7px at 1.3, at the block's start, and the name's first line starts
21px into the block, 27.3px at 1.3. *Track as recurring* stands at the
row's end, from 136px, where `.row-toggle` stood when it shared the
line.

**From 400px of row**, where the row is one line. Each cell is before,
then after: the text block's width, and where the amount and *Track as
recurring* start, from the row's own start. The old button stood at the
row's end, at 360px in a 400px row and at 560px in a 600px one.

| | The text block | The amount | *Track as recurring* |
|---|---|---|---|
| 400px, en, 1, declared | 212.2 / 264.2 | 268.2 / 320.2 | |
| 400px, en, 1, detected | 177.2 / 229.2 | 233.2 / 285.2 | 308 / 360 |
| 600px, en, 1, declared | 412.2 / 464.2 | 468.2 / 520.2 | |
| 600px, en, 1, detected | 377.2 / 429.2 | 433.2 / 485.2 | 508 / 560 |
| 600px, ja, 1.3, declared | 388.3 / 440.3 | 444.3 / 496.3 | |
| 600px, ja, 1.3, detected | 352.1 / 404.1 | 408.1 / 460.1 | 508 / 560 |
| 600px, tc, 1.3, declared | 360.6 / 412.6 | 416.6 / 468.6 | |
| 600px, tc, 1.3, detected | 341.1 / 393.1 | 397.1 / 449.1 | 508 / 560 |

The chip does not move and nothing moves up or down. `.row-main` is 40px
at text size 1 and 50.7px at 1.3, before and after, and the row 60px and
70.7px. At text size 1 the opener is 40px for 39px of words; a row with
nothing to open keeps the 39px block.

**Between the two**, in the wrapped layout and at its edge:

- **231px and 399px, en, 1.** The second line's parts are 52px nearer
  the row's end. The declared row is 87px before and after, a detected
  row 87px before and 88px after, the opener's 40px for 39px of words.
- **231px, ja, 1.3.** The declared row is 109.4px before and after. A
  detected row is 109.4px before and 136.7px after: its name, 162.4px or
  175.2px in a 187px column, took one line and takes two beside the
  chevron.
- **400px, ja, 1.3.** The declared row is 50.7px before and after. A
  detected row is 78px before and 50.7px after: its name took two lines
  in a 152.1px block and takes one in 204.1px.

**The room for the amount**, in a 176px row with a detected payment,
whose amount block is as wide as the wider of its figure and *per
month*:

| | Beside *Track as recurring* | Sends it to a third line |
|---|---|---|
| en, 1.3 | `$12,345.67`, 116.6px | `$123,456.78`, 129.5px |
| ja, 1.3 | the same | the same |
| tc, 1 | `US$123,456.78`, 121px | |
| tc, 1.3 | `US$999.99`, 111.9px | `US$1,234.56`, 131.4px |

**A name of one long word**, before and after on the same rows:

- ***Krankenversicherung*** is 148.4px at text size 1. In a 196px row,
  a 152px column, it took one line in a 39px block. Now the chevron
  stands alone on the first line and the word whole on the second, from
  the column's start; the opener is 60px and the row 21px taller.
- **In a 176px row**, whose 132px column is narrower than the word, it
  was split 130.9 and 17.6px over two lines. It is split the same over
  the second and third, under the chevron, 21px taller. A URL of 53
  characters, four lines before, is the same four lines under the
  chevron.
- ***NETFLIX.COM*** in a 176px row is 97px at text size 1, beside the
  chevron on one line as before. At 1.3 it is 126px, which fits the
  column and not the 104.7px beside the chevron, so it stands under it
  and the block is 101.4px for 74.1px.
- **A Japanese name**, *動画配信サービス月額プラン* at 1.3, starts
  beside the chevron and breaks between characters: three lines for
  two.

Nothing is cut or scrolled in any of them.

## What was rejected

- **Keeping both buttons and accepting the third line**, the second
  branch of the issue's criterion. The line was no corner case. It stood
  in every detected row read at 1.3, in tc at text size 1, and in tc's
  declared row at 1.3 (*What was read*), and each time it cost the row
  48px for one glyph: 208.1px in en and ja at 1.3, where the row is now
  160.1px. The button stood at the row's end under the amount, two
  lines from the name it opened.
- **Dropping both buttons together to a line of their own**, so that
  neither stands alone. The pair needs the same 104px beside the amount,
  so it would leave the amount's line in every place the lone button
  did, and the third line would be as tall. A declared row has one
  button, which in tc at 1.3 would still drop alone.
- **The payment count as the control**: *4 payments*, in the details, as
  the thing to press. It says what would open. It is also the row's
  smallest text, `--text-xs` on a line 18px tall at text size 1 in the
  pinned face, the block's 39px less the name's 21px. A control there is
  under the 40px the row's controls are held to, or the details' line
  grows to 40px and every row with it. And it stands inside a line that
  wraps, between the cadence and the price flag.
- **The chevron at the end of the name's line**, as this design was
  first drawn. To stand at the end of the first line of a name that
  wraps, and take room from that line alone, a glyph has to float. A
  float shortens the line box beside it, and the label breaks anywhere
  (`overflow-wrap: anywhere`, by 0010), so a first word wider than the
  shortened line is not sent whole to the next: as much of it as fits
  stays, and the word is split. The second mutation under *Where it is
  held* shows it, two lines for one on *Krankenversicherung* in a column
  that holds the word. That mutation floated the chevron where it
  stands, at the start; a float at the end shortens the same line from
  its other side, and was not run. A column of its own at the block's
  end, which was not tried either, would narrow every line of the name
  and the details and not the first alone, and would leave a word that
  fits the block and not that column no wider line to go to.
- **The chevron inside the label.** A `mat-icon` draws its glyph from
  letters, and `expand_more` is the element's text. Inside `.row-label`
  those letters would be part of the label's own text, before the name,
  for everything that reads a label's text. As a sibling the label is
  the name alone. In either place it is `aria-hidden="true"` that keeps
  the letters out of the opener's name, and case 2 holds both.

## Consequences

- **In a 176px row at text size 1.3 the amount and *Track as recurring*
  share one line and nothing stands on a third**, in en, ja and tc, on
  the rows read. The rows that had a third line are shorter in the
  pinned face: a detected row in en and ja at 1.3 is 160.1px where it
  was 208.1px; in tc at 1.3, 136.7px for 184.7px; in tc at text size 1,
  108px for 135px and for 156px; and tc's declared row at 1.3 is 136.7px
  for 157.4px.
- **The chevron takes 1.5em of the name's first line**, 21px at text
  size 1 and 27.3px at 1.3. A name that came within 1.5em of filling its
  line now wraps, and its row is a line taller. In a 176px row, the
  detected *Gym membership* at text size 1 went from 105px to 126px in
  en and from 87px to 108px in ja, and the declared *Monthly rent* at
  1.3 from 132.8px to 160.1px in en and in ja. In a 231px row in ja at
  1.3 a detected row went from 109.4px to 136.7px. These rows had no
  third line to lose, so they are taller than they were. In tc the same
  two names take the second line too, and their rows are shorter all
  the same, their third line being gone.
- **A first word wider than the column less 1.5em stands whole under the
  chevron, at the cost of one line.** *Krankenversicherung* in a 152px
  column makes its row 21px taller. *NETFLIX.COM* at 1.3 in a 176px row
  makes its block 101.4px where it was 74.1px; that row had a third
  line, and is 160.1px where it was 180.8px. A word wider than the
  column is split as it was, one line lower.
- **From 400px of row the amount and *Track as recurring* stand 52px
  nearer the row's end**, the removed button's 40px and its 12px gap,
  which the text block gains. They could not both stay where they were:
  the button they stood before is gone. The row is as tall as it was.
  Where the 52px lets a name fit, a line comes back: a detected row at
  400px in ja at 1.3 is 50.7px where it was 78px.
- **The opener's accessible name is the row's words**, with its
  expanded state: *Gym monthly · 4 payments*, and *went up* after it
  when the price flag shows, where the old button said *Show
  transactions for Gym*. The name is longer, and it no longer says what
  pressing does. The state and the chevron say that.
- **The whole text block takes the press.** In a 176px row the opener
  is 132px wide and at least 40px tall, where the control was a 40px
  button at the row's end.
- **The opener comes before *Track as recurring* in the tab order.**
  The old button came after it.
- **A button's text cannot be selected by dragging.** The name and the
  details of a row with payments to show can no longer be copied that
  way. A row with none is plain text, as before.
- **The row's text answers a pointer.** It takes the tint, 4px past its
  words on every side, where it took nothing.
- **A row with nothing to show has no chevron**, so its name starts at
  the block's edge, 1.5em before the name of a row that opens. On a
  frozen snapshot no row has one.
- **A detected row's line holds one icon button where it held two, and
  a declared row's none where it held one.**
- **`insights.showTransactionsFor` is gone from the three catalogs.**

## Departures from the issue and the plan

- **The third line stood in more places than the issue named.** The
  issue gave ja and tc at 1.3. Read before the change, it stood in en at
  1.3 as well, in tc at text size 1, and in tc's declared row at 1.3,
  whose 131.4px amount could not stand beside its one button. So the
  amount-and-button case runs in en as well as in ja and tc.
- **The issue's criterion is met by neither of its branches.** It asked
  for the amount and both buttons on the second line, or for the third
  line to be accepted. One of the two buttons is gone, and the third
  line with it for the figures read.
- **The amount and *Track as recurring* do move, sideways.** The plan
  said the chevron "costs the amount's line nothing", and it does not.
  The button that left does: up and down nothing on that line moves,
  but from 400px of row both parts stand 52px nearer the row's end, and
  in the wrapped layout *Track as recurring* stands at the row's end,
  where the old button stood.
- **The plan's *offers no toggle* case could not read "no button".**
  Its group is detected and keeps *Track as recurring*. The case reads a
  declared row with no button at all and a detected row with that one,
  a plain `div` and no chevron in both.
- **Six things the plan's list did not hold**: the case for the reset
  and the type (4), the focus outline (5), the axe pass (6), the hover
  rule (7), the case that the chevron leaves its line no taller (10),
  and the truncation guard's rewritten line.
- **The float that was tried stands at the start.** The plan rejected a
  float at the name's end. The mutation floated the chevron where it is
  committed, and a float at the end was not run (*What was rejected*).
- **`.row-label` lost its own `font-size`.** The block sets it. The
  computed size is the same, and case 4 holds it against a plain row's.
- **The chevron's box is not held with `iconSquare`**, the helper for a
  glyph sized by a token: the type scale has no token of 1.25 times
  `--text-sm`, so case 9 computes the size from the label's own.
- **No `aria-controls`, and nothing announced on opening.** The old
  button had neither, and the opener is given neither.
- **No row was added to `scripts/check-contrast.mjs` for the tint.**
  Its three pairs, `--text-primary`, `--text-muted` and
  `--color-expense-text` on `--surface-muted`, are scored there already,
  each for another surface.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators
([journey 169](../e2e.md#169-reports-at-320px-and-the-largest-text)), on
Reports' Patterns tab at 320 by 640 and text size *Extra large*, over
the audit seed with `--detected-recurring`. Both were read with the pane
out of view; the second, of the final code tree, `ce4690c5`, gave each
key 3 s before its reading. No step pressed *Track as recurring*, which
would write a rule.

**The rows, in en.** Two sections, *Set up by you* with three rows and
*Found in your history* with one. Every row's text block is a `button`
with `aria-expanded="false"`, named by its own words, the name, the
cadence and the count; the chevron is 22.7 by 22.7px, on the name's
first line and before the name; no word is split. The detected row,
*Streaming subscription* at $12.99 a month, holds two buttons, the
opener and *Track as recurring*; its amount, 69.2px wide, and *Track as
recurring* stand on one line inside the 192px row. A declared row holds
one button, its amount below the text.

**Opened by real keys and a tap**, on the detected row's text. A real
Enter sets `aria-expanded` to `true` and the chevron to `expand_less`,
the list shows the five payments of $12.99, and focus stays on the
opener. A real Space closes it, the list gone and the chevron
`expand_more`. A tap on the text opens it again. The second reading
pressed Enter and Space and read the same; it made no tap.

**In ja and tc.** In ja four rows, each a `button`, the chevron first
and on the name's first line, no word split, and in the detected row
the amount, *$12.99 1か月あたり*, 86.5px wide, on one line with *Track
as recurring*. In tc *US$12.99 每月*, 77.1px wide, on that button's
line, and a declared row's *US$2,200.00 每月* 102.3px wide. The second
reading read tc again, and not ja.

No defect was met. Not read: a hover and its tint; a figure wide enough
to send *Track as recurring* to a third line; a screen reader; and
WebKit.

## Known gaps

- **A figure past about 124px still sends *Track as recurring* to a
  third line.** The room in a 176px row is 124px, and the readings fall
  on both sides of it (*What was read*). In en and ja at 1.3
  `$12,345.67` stays beside the button and `$123,456.78` does not; in
  tc at 1.3 `US$999.99` stays and `US$1,234.56` does not; in tc at text
  size 1 `US$123,456.78` stays. So in the pinned face, in tc at text
  size 1.3, a detected payment of US$1,000 a month or more still takes a
  third line in a 176px row, and in en and ja one of $100,000 or more.
  It is not fixed. Only USD was read, and another currency's mark is
  another width.
  [0303](0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md)
  read the row a 320px window gives on 2026-12-28, 192px, and met no
  third line for figures up to 127px wide at text size 1.3; there the gap
  is a figure past about 140px, and it stays open.
- **The 176px row is the audit's, not today's.** 176px was the row in a
  320px window on 2026-11-25, and 231px in a 375px one.
  [0212](0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)
  has since taken a Reports tab body's padding on a phone from 24px to
  16px, and [layout.md](../layout.md#a-320px-window-in-a-spec) gives the
  tab body at a 320px window as 248px. No case reads the row a 320px
  window gives now; journey 169 read it, 192px wide at *Extra large*.
  The narrower row is the harder one for the amount's
  line, and the cases' titles still call 176px a 320px window.
- **What the specs do not read, and the browser run did.** No spec reads
  a row in the app's own face, in a real window, or under a real pointer
  or key. Journey 169 of [../e2e.md](../e2e.md) read a detected row at
  320px and 1.3: its text opened by a real Enter, a real Space and a
  tap, the amount and *Track as recurring* on one line in en, ja and tc,
  and the chevron and the names' lines in three languages (*What the
  browser runs found*). No seeded account held a detected
  row, so `docs/ui-audit/tools/seed-audit.mjs` takes
  `--detected-recurring` (`aeef7fb5`), and under it alone writes the
  seeded account Alex five *Streaming subscription* payments of 12.99 in
  the account's base currency, in Subscriptions, thirty days apart, the
  newest two days before the run and none under a rule. Without the
  flag none is written, so no figure another journey pins on that seed
  moves; the app's detector, run over the five outside the page, calls
  them one detected monthly group, and the tab, opened on them by
  journey 169, lists one row under *Found in your history*.
- **The tint is read from the stylesheet alone.** Karma moves no
  pointer. Under forced colours neither the fill nor the shadow would
  show, and that was not read. On a touch screen a tap can leave a
  hover standing until the next tap elsewhere; no device read it. The
  browser run read no hover either.
- **A spec's key is a click.** `pressKey` presses a native button by its
  click, so Enter and Space are held only as far as a native button
  holds them. Journey 169 pressed a real Enter and a real Space on the
  opener: the first opened it and the second closed it.
- **Not read:** the Linux runner's face, a mouse's pointer, a screen
  reader, WebKit, and a right-to-left page; a real key and a tap were
  journey 169's. The new cases assert
  relations, and the long-word case sizes its own row from the word, but
  none has run on the runner. How a reader speaks the middle dot in the
  opener's name was not heard.
- **No case reads the opener's name with the price flag showing.** The
  names cases render rows without it. The axe pass renders one and
  reads no name.
- **The opener names no region, and opening says nothing**, as before.
- **The emulator case opens the row by a click, in English.** A real
  Enter and a real Space on the opener are not in it, nor ja and tc, and
  its row is a 280px page's in Karma's 756px window.
  `dialog-sizes.smoke.spec.ts` reaches *Track as recurring* by
  `.row-convert`, whose class and place are unchanged.
- **The contrast gate has no row for the details at rest.**
  `--text-muted` on `--surface-subtle`, the details' pair in this row
  and in others, is not among the pairs `scripts/check-contrast.mjs`
  scores. It is older than this change.
- **The rule for the chevron rests on Material's `mat-icon` being an
  inline-block.** A release that made it a block or a flex item would
  set the chevron on a line of its own. Case 2 reads the computed
  display, and fails on it.
