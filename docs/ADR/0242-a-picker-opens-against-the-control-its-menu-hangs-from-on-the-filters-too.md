# 242. A picker opens against the control its menu hangs from, on the filters too

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #595

Reference documentation lives in [../dashboard.md](../dashboard.md),
[../accessibility.md](../accessibility.md), [../testing.md](../testing.md),
[../layout.md](../layout.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

On `/transactions`, the filters' *Custom* menu opens three calendars,
*Pick a day*, *Select Month* and *Select Year*. Each now opens against
*Custom*: its top on the button's foot and, where the window has the room,
its left edge on the button's. Each had opened at the window's top-left
corner, over the header and the sidebar, far from *Custom*. A calendar
hangs from its picker's input, and the three inputs now lie unseen in
*Custom*'s own box, as the period selector's two have lain in its calendar
button's since `c78dd79b`. The rules that lay an input there are one
partial of two mixins, `src/theme/_picker-anchor.scss`, which both
components' stylesheets include, and the selector's compiled stylesheet is
byte for byte what it was. Nothing in the filters' quick row moved, at the
default text size or at Extra large. The finding is draft
[F32](../ui-audit/ledger-2026-11.md#f32-the-filters-custom-pickers-hang-from-a-hidden-input)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and a row of tracker #622.

Closes a gap of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md),
*The filters' Custom pickers hang from hidden inputs*, under its *Pickers
and targets*.

Follows row A32 of 0207 (`c78dd79b`, its cases in `f7b9d6c3`), which moved
the period selector's month and year pickers under its calendar button and
drafted the filters' three as F32. This record makes that repair a second
time, and gives the two one set of rules.

Keeps the hand-back of 0201: a picker opened from *Custom*'s menu still
gives focus back to *Custom*, after Escape and after a pick.
`transaction-filters.component.ts` is not changed.

## Context

#595 reported the three calendars of the filters' *Custom* menu. *Custom*
is the fourth button of the filters' quick row, `.quick-filters`, after
*Today*, *Week* and *Month*. It opens a menu, and each of the menu's three
entries opens a `mat-datepicker`.

### A calendar hangs from its input's box, and these inputs had none

Material's datepicker, 22.2.7, opens its calendar in an overlay connected
to an origin, and the origin is the picker's input:
`MatDatepickerInput.getConnectedOverlayOrigin()` answers the form field the
input stands in or, with none, the input's own element. As the overlay
opens, the CDK reads the origin's `getBoundingClientRect()` and sets the
pane against it: under it from its left edge first, then above it, then
the same two from its right edge.

No field shows what *Custom*'s pickers pick. A day, a month or a year
chosen there goes straight into the filters' date window. Each picker had
an input only because a datepicker cannot open without one, and the three
were taken out of the page by an inline style:

```html
      <input
        [matDatepicker]="dayPicker"
        (dateChange)="setDateFilter($event.value)"
        style="display: none"
      >
```

and the same for `monthPicker` and `yearPicker`, each with
`[min]="bounds().min"` and `[max]="bounds().max"` in place of the
`(dateChange)`. They stood after the menu, each before its
`mat-datepicker`.

An element under `display: none` has no box. Its rectangle reads 0 by 0 at
0, 0, the window's top-left corner wherever the page is scrolled, and the
pane was set against that.

### The pane stood at exactly 0, 0, not at 8, 8

Read in Karma before the change, by the cases this record adds: each of
the three calendars' panes stood at 0, 0, 296 by 354px, in both of the
cases' cards, six readings in all, with *Custom* 252.3px or 37.3px from
the window's left (the table is under *Consequences*).

That is the reading the issue had from journey 127 of
[../e2e.md](../e2e.md) on 2026-11-28, *Pick a day* pinned at 0, 0 in a
window of 1024 by 768, and marked diagnostic-grade, since the browser pane
reported itself hidden during that run. It is also what the audit read of
the period selector's pickers after a screenshot, in its row A32:
`.cdk-overlay-pane` at 0, 0, 296 by 354, at 1024px and at 320px.

The datepicker asks the CDK to keep its pane 8px inside the window
(`withViewportMargin(8)`), and the corner pane was not moved in by it. The
CDK's test of a position, `_getOverlayFit` in `@angular/cdk` 22.2.7,
counts a pane's room from 0 to the window's size less the margin on both
sides:

```js
    let leftOverflow = 0 - x;
    let rightOverflow = x + overlay.width - viewport.width;
    let topOverflow = 0 - y;
    let bottomOverflow = y + overlay.height - viewport.height;
```

where `viewport.width` and `viewport.height` are the window's less 16px.
A pane of 296 by 354px at 0, 0 overflows on no side of a window that is
312 by 370px or more, so the first position, under the origin from its
left edge, "fits", and is applied as it stands. The margin is kept only
by the push, which runs when no position fits. So the calendar stood in
the corner itself, and not 8px in from it.

### The period selector had been repaired, and the filters left

The period selector, on `/dashboard`, `/reports` and the household
overview, had the same two inputs under the same inline style. `c78dd79b`,
on 2026-11-25, wrapped its calendar button in `span.picker-anchor` and put
the two inputs inside as `input.picker-origin`, under two rules nested in
`.custom-period-picker`: the anchor positioned, the inputs laid over its
box and hidden with `visibility: hidden`. `f7b9d6c3` added the describe
*where each picker opens, against the calendar button its menu hangs from
(real template)*, and the audit read both pickers under the button in a
browser that day, at 1024px and at 320px.

The filters' three were seen in their template while that was done, and
not read in a browser. The audit drafted them as F32, and 0201 listed them
under its *Known gaps*.

### Why no case saw it

The filters' six cases under *hands focus back to Custom once a picker its
menu opened closes (real template)* (`417e9111`) open each picker from the
menu by keys and read where focus stands before and after. None reads
where the pane stands.

## Decision

### One anchor, shared as two mixins

`src/theme/_picker-anchor.scss`, whole:

```scss
@mixin anchor {
  position: relative;
  display: flex;
}

@mixin origin {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  visibility: hidden;
}
```

- **`anchor` is for the element that wraps a control and its pickers'
  inputs.** It is positioned, so the inputs are laid out against it, and
  it is a flex container whose one child in flow is the control, so its
  box is the control's box.
- **`origin` is for a picker's input.** The input is out of flow, laid
  over the whole of the anchor's box, with an input's own margin, padding
  and border taken off, and `visibility: hidden`. An element under
  `visibility: hidden` keeps its box, so the rectangle the CDK reads is
  the control's. It is not painted, takes no focus, so it is in no Tab
  order, takes no press, and by the platform's rules is left out of the
  accessibility tree, as it was under `display: none`.
- **The partial names no class.** Each component writes the two classes
  in its own stylesheet, scoped to it, so the same names in two components
  do not meet. It holds no comment
  ([0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md));
  what it is for is said here and in the period selector's JSDoc.
- **It stands with the rows components share**, `_amount-row.scss`
  ([0211](0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md))
  and `_toggle-row.scss`
  ([0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)),
  and is found as they are, by `src/theme` on the stylesheets' include
  path.

`period-selector.component.scss` now opens

```scss
@use 'breakpoints' as bp;
@use 'picker-anchor' as pa;
```

and, where the two rules stood, still nested under
`.custom-period-picker`:

```scss
  .picker-anchor {
    @include pa.anchor;
  }

  .picker-origin {
    @include pa.origin;
  }
```

Compiled alone with `sass --load-path=src/theme`, the selector's
stylesheet is byte for byte what it was before the change: 2253 bytes,
and `cmp` finds no difference. Its template and its two specs are not
touched.

### The filters wrap Custom and its three inputs in the anchor

`transaction-filters.component.html`, the fourth item of `.quick-filters`,
where the button stood:

```html
      <span class="picker-anchor">
        <button
          class="quick-btn custom-btn"
          [matMenuTriggerFor]="customMenu"
          [attr.aria-label]="'transactions.custom' | translate"
        >
          <mat-icon>calendar_month</mat-icon>
          <span>{{ 'transactions.custom' | translate }}</span>
        </button>
        <input class="picker-origin" [matDatepicker]="dayPicker" (dateChange)="setDateFilter($event.value)">
        <input class="picker-origin" [matDatepicker]="monthPicker" [min]="bounds().min" [max]="bounds().max">
        <input class="picker-origin" [matDatepicker]="yearPicker" [min]="bounds().min" [max]="bounds().max">
      </span>
```

`transaction-filters.component.scss` now opens

```scss
@use 'a11y';
@use 'picker-anchor' as pa;
```

and holds, between `.quick-filters` and `.quick-btn`:

```scss
.picker-anchor {
  @include pa.anchor;
  flex-shrink: 0;
}

.picker-origin {
  @include pa.origin;
}
```

- **The three inline `display: none` are gone.** The button's attributes
  and the three inputs' bindings are as they were.
- **The anchor says `flex-shrink: 0`, as the row's buttons do.** The quick
  row is a strip that scrolls sideways
  ([0012](0012-a-strip-scrolls-rather-than-growing-the-row.md)), and
  `.quick-btn` carries `flex-shrink: 0` so that no button is squeezed in
  it. The anchor is now the row's item where *Custom* was, and says the
  same of itself. Nothing holds that line, and *Known gaps* says why
  nothing can.
- **The menu and the three `mat-datepicker` elements stay outside the
  anchor**, children of the row after it, where they were. The anchor
  holds what the selector's holds, a button and its inputs. The menu's
  host is `display: none` and takes no part in the row. Each
  `mat-datepicker` host is an item of the row, 0px wide, that still takes
  one of the row's 4px gaps, so the three inside the anchor would have
  taken 12px off the row's scroll width, and this change was to move
  nothing in the row.
- **No TypeScript changed, and no string.** `openPastTheMenu`, which
  focuses *Custom* and then opens the picker, is 0201's and is as it was.
- **It is the issue's proposed fix**, with the rules shared and not
  copied.

### The pane's left is Custom's left and its top Custom's foot, with no offset

Each input's box is now *Custom*'s box, so the first of the datepicker's
positions sets the pane's top on *Custom*'s foot and its left edge on
*Custom*'s left. Material gives the datepicker's four positions no
offset: under the origin from its left edge, above it from its left edge,
and the same two from its right. So the cases allow none, and hold each
edge to half a pixel. In both cards the pane read *Custom*'s left and
*Custom*'s foot to the thousandth of a pixel.

That holds where the window has the room, by the CDK's own test: a pane
from *Custom*'s left edge that ends inside the window's width less 16px,
and under *Custom*'s foot inside the window's height less 16px. Where it
has not, the datepicker's other positions and the CDK's push decide, as
for every anchored picker in the app. *Known gaps* gives the two cases
known: a 320px window, and a short one.

### Where it is held

The eight unit cases are in
`src/app/features/transactions/transaction-filters/transaction-filters.component.spec.ts`,
describe *where each Custom picker opens, against Custom (real
template)*, which stands right after the focus describe (`679d79d5`).
Each renders the filters' real template under their real stylesheet.

Six read the pane, one for each picker in each of two cards:

1. *opens the day picker under Custom, from its left edge, not over the
   window's top corner, in the 712px card a 1024px window leaves*
2. *opens the month picker under Custom, from its left edge, not over the
   window's top corner, in the 712px card a 1024px window leaves*
3. *opens the year picker under Custom, from its left edge, not over the
   window's top corner, in the 712px card a 1024px window leaves*
4. *opens the day picker under Custom, from its left edge, not over the
   window's top corner, in the 280px card a 320px window leaves*
5. *opens the month picker under Custom, from its left edge, not over the
   window's top corner, in the 280px card a 320px window leaves*
6. *opens the year picker under Custom, from its left edge, not over the
   window's top corner, in the 280px card a 320px window leaves*

Each lays the filters' card out at its width, 16px from the window's
left, and lifts it until *Custom*'s top is the window's top (`layOutCard`).
It opens the picker through `openFromTheMenu`, the focus cases' own
opener: Enter on *Custom*, Enter on the entry, the menu gone and focus on
the calendar's active cell. It then finds the calendar's overlay pane and
reads it against *Custom*. Three preconditions come first, each of which
fails the case: *Custom*'s left edge is in view in its row; a pane under
*Custom*'s foot ends inside the window's height less 16px; and a pane
from *Custom*'s left edge ends inside the window's width less 16px. Then
the pane's top is on *Custom*'s foot, its left edge is on *Custom*'s, and
it is not at 0, 0.

Two read the anchor:

7. *holds the anchor and the three pickers' inputs to Custom's own box,
   the inputs out of sight, taking no focus and no press, and the row
   clean under axe, in the 280px card, whose row scrolls sideways, at
   text size 1*
8. *holds the anchor and the three pickers' inputs to Custom's own box,
   the inputs out of sight, taking no focus and no press, and the row
   clean under axe, in the 280px card, whose row scrolls sideways, at
   text size 1.3*

Each holds that the anchor is an item of the row and that the row is
wider than its card leaves it, brings *Custom* into view, and then holds:
the anchor's box on *Custom*'s, edge for edge to half a pixel; the three
inputs each in the anchor, each with *Custom*'s box and a computed
`visibility` of `hidden`; that `focus()` on an input leaves focus where
it was; that `elementFromPoint` at *Custom*'s centre answers *Custom* or
what it holds; and that the shared axe pass
([testing.md](../testing.md#what-the-shared-axe-pass-runs)) over the row
returns nothing. The second runs at Extra large, through `atExtraLarge`.

**Red first.** With the six pane cases written and the template as it
stood, six failed, each on the same three lines. One line from each of
three:

- `the pane's top, on Custom's foot (pane 0,0 296x354; Custom 252.34375,0 189.09375x40; window 756x413): Expected 0 to be close to 40, 0.`
- `the pane's left edge, on Custom's (pane 0,0 296x354; Custom 252.34375,0 189.09375x40; window 756x413): Expected 0 to be close to 252.34375, 0.`
- `the pane, off the window's top corner, where an origin with no box left it (pane 0,0 296x354; Custom 37.34375,0 189.09375x40; window 756x413): Expected [ 0, 0 ] not to equal [ 0, 0 ].`

With the cases in their final words and the fix set aside again, the
anchor case, at one size then, failed with
`the day picker's input: width, against Custom's (0,0,0,0 against 252.34375,0,189.09375,40): Expected 0 to be close to 189.09375, 0.`
and
`the day picker's input: out of sight and of the accessibility tree: Expected 'visible' to be 'hidden'.`

**The cases that stood are unchanged.** The six under *hands focus back to
Custom once a picker its menu opened closes (real template)*, a picker
closed by Escape and by a pick for each of the day, the month and the
year, pass with their bodies as they were; so do the two under *the month
and year pickers' bounds*. The period selector's 48 cases, in
`period-selector.component.spec.ts` and
`period-selector.overflow.spec.ts`, were not touched and pass.

On the fix alone, with the filters' spec as it stood, the filters' spec,
the selector's two and `transactions.component.spec.ts`, which renders
the real filters, ran 445 of 445. With the new cases they ran 453 of 453:
254 in the filters' spec, where it had held 246, 48 in the selector's two
and 151 in the page's. `npm run build` passed.

**Five mutations**, each run over the filters' spec and put back:

1. **The inline `display: none` put back on the three inputs, their
   class kept:** 8 of 254 failed. The six pane cases read the pane at
   0, 0 again, and the two anchor cases read each input 0 by 0.
2. **`class="picker-origin"` taken off the three inputs:** 8 of 254
   failed. The panes hung from the inputs, now in view
   (`Expected 226.4375 to be close to 37.34375, 0.`,
   `Expected 436 to be close to 252.34375, 0.`), the anchor was 714px
   wide, the inputs took focus, and axe named `label` on three nodes and
   `color-contrast`.
3. **`flex-shrink: 0` taken off the anchor:** 254 of 254 passed. No case
   bites on it (*Known gaps*).
4. **`visibility: hidden` taken out of the mixin**, run over the
   selector's two specs as well: 2 of 302 failed, the two anchor cases,
   with `focus, which it does not take`,
   `a press at Custom's centre, on Custom, found on input.mat-datepicker-input.picker-origin`,
   and axe's `label` on three nodes and `color-contrast` on one. The
   selector's 48 passed.
5. **The card not lifted:** 6 of 254 failed, the pane cases, first on
   the precondition, `Expected 404 to be less than or equal 397.`, and
   then on `Expected 43 to be close to 50, 0.`: the calendar is pushed
   7px up over *Custom*.

**On the emulators.**
`src/app/features/transactions/transaction-overflow.smoke.spec.ts`,
*opens each of Custom's three pickers under Custom on the real page, the
pane's top on Custom's foot and its left edge on Custom's, with the shell
lifted until Custom stands at the window's top, where a window this short
has a calendar's room*. On `/transactions?showAll=true` over the file's
61 rows, in English, each picker is opened as the unit cases open it,
Enter on *Custom* and Enter on the entry. The overlay's own room test
comes first, on both axes, as two preconditions. Then the pane's top is
on *Custom*'s foot, its left edge on *Custom*'s, its right edge inside
the window, and it is not at 0, 0; and once its backdrop has closed it,
focus is back on *Custom* and the page has not scrolled. It read *Custom*
at 260.34, 0, 105.2 by 40 and the pane at 260.34, 40, 296 by 354, in a
window of 748 by 413. With the inline `display: none` back on the three
inputs it failed, on the same three lines for each picker, the first
`the day picker: the pane's top, on Custom's foot (pane 0,0 296x354; Custom 260.34375,0 105.203125x40; window 748x413): Expected 0 to be close to 40, 0.`
The file ran 5 of 5, where it had held 4.

## What was rejected

- **A box of its own for each input, somewhere else in the row.** Left
  after the menu and given a size, each input would be an item of the
  row: it would add its width and a gap to a row that scrolls, and its
  calendar would open against where the input stood, not against
  *Custom*. The pane opens under *Custom* only from a box that is
  *Custom*'s.
- **Setting the overlay's origin through a private field or a position
  strategy of the app's own.** The datepicker has no input for its
  origin and takes no position strategy. It builds its own from
  `datepickerInput.getConnectedOverlayOrigin()` in `_getDropdownStrategy`,
  and holds the overlay in `_overlayRef`, built anew at every open. To
  point that at *Custom* is to reach an underscore field after each open,
  and to break without a word when a release renames it. Where its input
  stands is what the datepicker reads, and that is the page's to decide.
- **Making the filters use the period selector.** The selector is a
  toggle group of *This Month*, *Last Month*, *3 Months* and *This
  Year*, an icon button whose menu offers a month and a year, and a chip
  for the period chosen, and it emits a period. The filters' row is
  *Today*, *Week*, *Month* and *Custom*, whose menu also offers a day, on
  a calendar that marks the days with income or expenses, and it writes a
  date window into the filters. Swapping one for the other would change
  what the filters offer, for a defect that is two rules and a wrapper.
- **The two rules copied a second time**, into the filters' stylesheet.
  Two copies drift, and the line that matters most, `visibility: hidden`,
  was held by no case of the selector's (mutation 4). One partial is one
  place to change, and one place for a case to hold.
- **Moving the `mat-datepicker` hosts into the anchor.** It would have
  taken 12px off the row's scroll width, in a change that was to leave
  the row as it was, and it would have made the filters' anchor hold more
  than the selector's. The 12px is recorded under *Known gaps*.
- **Anchoring the import review's date picker.** Its `mat-datepicker` is
  `touchUi`, and a touch picker is laid out by a global strategy, centred
  in the window both ways, whatever its input's box. So that input stays
  as it is, with no box. It carries a class of the same name,
  `picker-anchor`, under the review table's own rule,
  `.picker-anchor, mat-datepicker { display: none; }`. That is a
  different thing with the partial's name: it is on the input, not on a
  wrapper, and it does not use the mixin.

## Consequences

- **Each of the three calendars opens under *Custom*, from its left
  edge**, where the window has the room. In a 320px window it has not
  the room for the left edge (*Known gaps*).
- **Nothing in the quick row moved**, at the default text size or at
  Extra large: *Custom*'s box, the row's box and scroll width and the
  toolbar's height read the same before and after, to the last digit.
- **The three inputs have a box, where they had none:** *Custom*'s. They
  are `display: block` under `visibility: hidden`, and add nothing to the
  row's scroll width.
- **The period selector is as it was.** Its compiled stylesheet did not
  change by a byte.
- **The rule is in one place.** A third picker opened from a menu wraps
  its control and its input and includes the two mixins.
- **Focus returns to *Custom* as it did**, after Escape and after a
  pick.

Every figure below was read in Karma, in Chrome Headless, in a window of
756 by 413px on one Mac, by the committed cases or by probes that were
not kept.

### The pane against Custom, before and after

Read by the six pane cases: before from their red run, after through a
logging line that was not kept. These cases run under the spec's stub
translator, which echoes a key, so *Custom* reads `transactions.custom`
and is 189.09px wide in the default face. The card is lifted, so
*Custom*'s top is at 0. Each cell is left, top, then width by height.

| Card (the window it stands for) | Picker | *Custom* | The pane before | The pane after |
|---|---|---|---|---|
| 712px (1024px) | day | 252.34375, 0, 189.09375 × 40 | 0, 0, 296 × 354 | 252.34375, 40, 296 × 354 |
| 712px (1024px) | month | the same | 0, 0, 296 × 354 | 252.34375, 40, 296 × 354 |
| 712px (1024px) | year | the same | 0, 0, 296 × 354 | 252.34375, 40, 296 × 354 |
| 280px (320px) | day | 37.34375, 0, 189.09375 × 40 | 0, 0, 296 × 354 | 37.34375, 40, 296 × 354 |
| 280px (320px) | month | the same | 0, 0, 296 × 354 | 37.34375, 40, 296 × 354 |
| 280px (320px) | year | the same | 0, 0, 296 × 354 | 37.34375, 40, 296 × 354 |

In the 280px card the row runs from 32 to 232, and the focus that opens
the menu had brought *Custom* into it.

### Custom and its row, before and after

Read by four probe cases that were not kept, with Verdana pinned
([testing.md](../testing.md#karma-serves-no-fonts)) and the English
catalog's words, *Today*, *Week*, *Month* and *Custom*; the row not
scrolled; the card 16px from the window's left and lifted as above; at
the default text size and at Extra large, where the root is 20.8px. In
the last two columns the first figure is the 712px card's and the second
the 280px card's. At the default size the row's client width is 632px in
the 712px card and 200px in the 280px one.

| | *Custom*'s box | Row's scroll width, 712px card | Row's scroll width, 280px card | Row's box | Toolbar's height |
|---|---|---|---|---|---|
| At 1, before | 256.59375, 0, 107.5625 × 40 | 632 | 344 | 632 × 52; 200 × 60 | 72; 80 |
| At 1, after | 256.59375, 0, 107.5625 × 40 | 632 | 344 | 632 × 52; 200 × 60 | 72; 80 |
| At 1.3, before | 293.296875, 0, 128.984375 × 45.296875 | 632 | 402 | 632 × 57.296875; 200 × 65.296875 | 77.296875; 85.296875 |
| At 1.3, after | 293.296875, 0, 128.984375 × 45.296875 | 632 | 402 | 632 × 57.296875; 200 × 65.296875 | 77.296875; 85.296875 |

- ***Today*, *Week* and *Month*** are 70.9375, 68.125 and 73.53125px wide
  at 1, and 83.1875, 79.546875 and 86.5625px at 1.3, before and after.
  The row's gap is 4px.
- **After the change the anchor's box and each of the three inputs'
  boxes are *Custom*'s box exactly**, at both sizes. Before it each input
  was `display: none`, 0 by 0 at 0, 0.
- **The row's children after the change:** three buttons, the anchor
  (`display: flex`), `mat-menu` (`display: none`) and three
  `mat-datepicker` hosts, each 0px wide and as tall as the row.

## Departures from the issue and the plan

- **The hosts are cards, not windows.** The plan asked for a 1024px and
  a 320px host. The cases lay the filters' card out at 712px and at
  280px, and their titles say so. 712px is what a 1024px window leaves
  the page beside the docked sidebar
  ([layout.md](../layout.md#breakpoints)): 1024 less the 256px sidebar,
  an 8px scrollbar and the page's two 24px gutters. 280px is what a 320px
  window leaves: 320 less the scrollbar and two 16px gutters
  ([testing.md](../testing.md#a-320px-window-is-280px-of-content)). The
  spec already sizes its grids so. The period selector's cases have one
  host, 320px wide, and no 1024 one to follow.
- **What the 280px card cannot show.** Karma's own window stays 756px
  wide whatever the card's width
  ([testing.md](../testing.md#karmas-window-is-756-px)), so the card has
  room at *Custom*'s right that a 320px window has not. There the overlay
  is pushed in from the window's edge, which journey 171 read in a
  browser, the pane's left at 8px, and these cases do not. A JSDoc on
  the cases' table says so. The card also stands under
  the rules of Karma's window, not of a phone's: its toolbar has the
  padding the stylesheet gives from 640px, 10px by 16px, so its row is
  200px wide.
- **The card is lifted, so the calendar has room.** The toolbar's 10px
  above *Custom* puts the button's foot at 50px. A 354px calendar under
  it would end at 404px, and the overlay counts 397px of Karma's 413px,
  so the calendar is pushed 7px up over *Custom* (mutation 5). Lifted,
  *Custom*'s foot is at 40px, where the selector's cases have their
  button's.
- **The room preconditions are the overlay's own test**, 8px tighter
  than the selector's cases'. Those check
  `innerHeight - 8 - bottom >= height`; the CDK asks that the pane end
  inside the window's size less 16px. These cases check the CDK's test,
  on both axes.
- **The opener and two helpers moved one scope out.** `openFromTheMenu`,
  `settle` and `nameOf` went from the focus describe to the file's outer
  describe, so that both describes open a picker the same way. The focus
  describe's six cases and the rest of what it holds are as they were,
  character for character.
- **Two cases more than the plan lists**, the anchor's. They hold what
  would otherwise be a reading: that the inputs are unseen, take no focus
  and no press, and pass axe. They are the only cases that bite on the
  mixin's `visibility: hidden` (mutation 4), and they hold the row's
  layout as a relation, the anchor on *Custom*'s box, where a scroll
  width is a face's figure.
- **The pane cases run under the stub translator**, as the focus cases
  do, so *Custom* is 189px wide in them. *Custom*'s box under the
  catalog's own word is the probe's reading.
- **The `test:` commit was amended once**, from `0ed09118` to
  `679d79d5`, while it was the branch's last commit and nothing was built
  on it. It first carried the two room preconditions in the selector's
  form; the amendment put the CDK's test in their place and corrected
  one JSDoc.
- **The `fix:` commit carries no spec.** No assertion that stood moved.
- **The emulator case lifts the shell; it does not scroll the page.**
  First written with the page scrolled until *Custom*'s top was the
  window's, it failed with
  `the day picker: the pane's top, on Custom's foot (pane 260.34375,43 296x354; Custom 260.34375,175 105.203125x40; window 748x413): Expected 43 to be close to 215, 0.`
  `.main-container` has a `scroll-padding-top` of the header's 64px and
  the top inset, so focus on a control lying in the band the header
  covers scrolls the page to bring it out, and the menu's close and the
  picker's hand-back both focus *Custom*. From where *Custom* then rests
  a 354px calendar has no room under it in Karma's 413px window, and
  Material pushes it up to 43px, the push mutation 5 read. So the case
  sets `transform: translateY(…)` on
  `app-main-layout`, which moves the header, the page and everything
  fixed inside the shell together, as a taller window cut at its top
  would show them. The overlay stands outside the shell and is placed
  against the real window. The case's title says so.
- **The emulator case runs at Karma's own 756px window, not at a phone's
  breakpoint**, and holds the left edge with the window's room as a
  stated precondition. At a phone's width the two left edges cannot agree
  (*Known gaps*).
- **The issue's first criterion is the browser's.** It asks for each
  calendar under *Custom* at 1024px and at 320px, read after a
  screenshot. Journey 171 read it so (*What the browser runs found*): at
  1024px each pane's top is on *Custom*'s foot and its left on
  *Custom*'s left, and at 320px "under *Custom*" is the pane's top and
  not its left edge, which stands at 8px (*Known gaps*).

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 171](../e2e.md#171-customs-pickers)), on
`/transactions?showAll=true` in en at text size 1, by real keys: Enter
on *Custom*, and the arrows and Enter in its menu. The first was read
with the pane in view, a screenshot taken with each day picker open; the
second, of the final code tree, `ce4690c5`, with it out of view.

**At 1024 by 768.** *Custom* stands at x 502.9 to 601.6 and y 162 to
202. *Pick a day*, *Select Month* and *Select Year* each open a pane
from 502.9, 202 to 798.9, 556, 296 by 354px: its top on *Custom*'s foot
and its left on *Custom*'s left, 0px off each, inside the window, in
both readings. A real Escape puts focus back on *Custom*. In the first
reading a year picked by Enter, 2026, put focus on *Custom* and took the
list from 148 rows to 76.

**At 320 by 640.** *Custom* is scrolled into view in its row first,
which scrolls 318px in 208px, and then stands at x 137.4 to 236.1. Each
of the three panes has its top on *Custom*'s foot, 0px off, and its left
at 8px, moved in, since a 296px pane cannot start at 137.4 in a 320px
window; it stands inside the window. In the first reading *Custom* stood
at y 188 to 228 and each pane from 8, 228 to 304, 582; in the second at
y 211 to 251 and each pane from 8, 251 to 304, 605. A real Escape puts
focus on *Custom*, and the page does not scroll. A day picked by Enter
puts focus on *Custom* and filters the list, to 4 rows in the first
reading and to 1 in the second.

A window 640px tall has the room: *Custom*'s foot and the pane's 354px
end at 582 and at 605, inside the window's height less 16px. No shorter
window was read, so a pane pushed up over *Custom*, or opened above it,
was not seen in a browser.

After *Custom*'s span the row's children at 320px are the three
`mat-datepicker` hosts, each 0px wide, and the menu: the 12px of empty
scroll in the row's 318px (*Known gaps*). Three Enters sent with no
reading between them once left a year's window, 76 rows, where a day
was meant. It did not happen again with a reading between the keys: the
keys had arrived faster than the menu closes, and that is not the
app's.

No defect was met. Not read: text size 1.3; ja and tc; a real Tab
through the toolbar; a window shorter than 640px; and WebKit.

## Known gaps

- **In a real 320px window the pane's left edge is the window's margin,
  not *Custom*'s.** A calendar's pane is 296px wide, and in a 320px
  window the overlay counts 304px of room, so by the CDK's test a pane
  fits only from a left edge between 0 and 8px. *Custom*'s left edge is
  not there, behind the page's gutter and the toolbar's padding; and a
  pane hung by its right edge from *Custom*'s right would start there
  only with that edge between 296px and 304px, which is past the end of
  *Custom*'s row. So no position fits. The CDK then takes the position
  that shows the most of the pane and pushes it inside its margin, and
  the pane rests at left 8px and right 304px, whichever of the left and
  the right edge it took. Its top is on *Custom*'s foot as long as the
  foot and 354px end inside the window's height less 16px. This was
  first read from `_getOverlayFit` and `_pushOverlayOnScreen` in
  `@angular/cdk` 22.2.7 and from the stylesheet: mutation 5 showed the
  push on the vertical axis in Karma, and the horizontal one cannot be
  read there, in a window 756px wide whatever the card's width. It
  agrees with what the audit read of the period selector's pickers in a
  browser on 2026-11-25, in its row A32: at 320px each opened from 8,
  193, under a button that stood from 153 to 193. Journey 171 then
  measured it on the filters, in a window of 320 by 640 with *Custom*
  scrolled into its row: each pane's left at 8px and its right at 304px,
  under a *Custom* whose left stood at 137.4px, and its top on
  *Custom*'s foot. A window 640px tall has room for the foot and 354px;
  one that has not was not read (the short-window gap, below). Whether a
  *Custom* pressed while its row's end cuts it can stand where the
  right-edge position fits was not read. So at 320px what holds is the
  pane's top on *Custom*'s foot, where the window has the room, and the
  pane inside the window, and not the two left edges.
- ***Custom* is out of view in the quick row at 320px until the row is
  scrolled.** In Verdana with the English words, *Custom* starts 224.6px
  into its row, and by the stylesheet a 320px window's row is 208px wide,
  or 216px where scrollbars overlay. A reader scrolls the row sideways to
  reach it, and keyboard focus scrolls it in. That is older than this
  record. A journey has to scroll the row before it presses *Custom*.
  Journey 171 did: in the app's own face the row scrolls 318px in 208px,
  and *Custom*, scrolled in, stands at x 137.4 to 236.1.
- **A short window pushes the calendar up over *Custom*, or opens it
  above.** Wherever *Custom*'s foot and 370px pass the window's height, a
  phone held sideways for one, the calendar does not fit under the
  button. That is Material's behaviour, the same for every anchored
  picker in the app, and nothing here changes it. On the real page
  against the emulators, unscrolled and at Karma's 756px of width,
  *Custom*'s foot rests at 202px, and at 215px at a phone's breakpoint;
  by that sum, not by a reading, a window 568px tall has no room under it
  either. Journey 171's 320px window was 640px tall, where *Custom*'s
  foot stood at 228px and at 251px and the calendar had its room; no
  shorter window was read in a browser.
- **Nothing holds `flex-shrink: 0` on the anchor, and nothing can**
  (mutation 3). The anchor's automatic minimum width is its content's,
  and its one child in flow is a button that neither wraps nor shrinks,
  so the row cannot squeeze the anchor with the declaration or without
  it. It is there because it says of the anchor what `.quick-btn` says
  of a button. It would start to matter only if the anchor were given
  `min-width: 0` or an `overflow`.
- **The period selector's own specs do not hold its inputs unseen.** With
  `visibility: hidden` out of the mixin its 48 cases pass (mutation 4),
  so the filters' two anchor cases are the only unit hold on that line,
  for both components.
- **The selector's room precondition is 8px looser than the CDK's
  test.** In Karma's 413px window its two pane cases have 3px to spare,
  40 and 354 against 397, not the 11px their own arithmetic gives. They
  were not changed.
- **The row has 12px of empty scroll after *Custom*.** The three
  `mat-datepicker` hosts are items of the row, 0px wide, each after a 4px
  gap, so the row's scroll width is its four buttons, three gaps and
  12px more: 344px for 332.16px of buttons and gaps in the 280px card. It
  is older than this record and is left as it was.
  `mat-datepicker { display: none }` in the filters' stylesheet, as the
  import review has, would take it away, as a change of its own to the
  row's scroll width.
  *Closed by
  [0284](0284-five-small-holds.md):
  the hosts take no room, there and in the period selector's row.*
- **Two things are called `picker-anchor`.** The import review's is a
  class on a `touchUi` input, with no box (*What was rejected*).
- **The filters' component says nothing of this in its JSDoc.** The
  selector's has a sentence on why its inputs lie in the button's box.
  The filters' reason is in the case titles and in this record;
  `transaction-filters.component.ts` was not in this change.
- **The fix rests on Material as it is at 22.2.7:** a datepicker takes
  its origin from its input's own element where no form field holds the
  input, and its positions carry no offset. The six pane cases open
  Material's real calendar, so a release that changed either fails them.
- **Not read:** a real Tab through the toolbar, the browser's
  accessibility tree, a screen reader, WebKit, and the Linux runner's
  face. Journey 171's real keys were Enter on *Custom*, the arrows and
  Enter in its menu and in a calendar, and Escape. The cases assert
  relations between boxes and no width of a word, but none has run on
  the runner. `npm run test:ci` and `npm run smoke`
  have since run whole, over the tree of `cd4465c9`: 13533 of 13533 and
  1001 of 1001.
- **What the specs do not read, and the browser run did.** No spec reads
  a calendar in a real window of 1024px or of 320px, in the app's own
  shell and face, at the page's own scroll position.
  `transaction-overflow.smoke.spec.ts` holds one case for the pickers,
  on the real `/transactions`, in Karma's window and with the shell
  lifted. Journey 171 of [../e2e.md](../e2e.md) read each of the three
  at 1024 by 768 and at 320 by 640, the first time after a screenshot,
  with Escape and a pick handing focus back to *Custom* (*What the
  browser runs found*). It read them in en at text size 1.
