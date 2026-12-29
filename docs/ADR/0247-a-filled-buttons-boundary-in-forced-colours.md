# 247. A filled button's boundary in forced colours

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #644

Reference documentation lives in [../accessibility.md](../accessibility.md)
and [../testing.md](../testing.md).

#644 read that a filled Material button has no border in forced colours,
and concluded that it has no boundary of its own there. The forced-colours
lane reads otherwise. A resting filled button, primary and warn, and a
raised one each compute a solid outline of 1px, at no offset, in the
system's button text colour, on a face of another colour. Material's own
stylesheet draws that line. So the button has its boundary, and no border
was added: a border inside that outline would give a filled button a second
line. What changed is the lane. It gains a case that holds the line, and
the case that holds a warn button to its primary twin now holds the twin's
outline too. No stylesheet changed.

Closes a gap of
[0210](0210-a-destructive-button-takes-the-error-role-mapped-once-in-the-theme.md),
*A filled button has no border in forced colours*, under its *Known gaps*.
The gap is true of the border and not of the boundary: the button is
outlined, and the case 0210 added, which held a warn button to its primary
twin "rather than to a boundary of its own", now also holds the boundary.

Follows
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md),
whose local lane this reading runs in: `karma.forced-colors.conf.cjs`,
`npm run test:forced-colors`, and `src/app/focus-indicator.forced-colors.spec.ts`.
The file's header already said that Material outlines every kind of button
the app holds in forced colours; 0201 read that line on a focused button,
and this record reads it on a resting one.

Keeps the clear of a focused button's outline that
[0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)
put under `@media (forced-colors: none)` and 0201 widened to seven more
targets. That block, and the `@media (forced-colors: active)` block that
pulls a list item's focus indicator 4px in, are in `src/styles.scss` as
they were. Neither touches a resting button.

## Context

#644 was filed from 0210's known gap. Its summary: in forced colours a
filled button keeps its words and its system fill and has no border, and
whether the system's `ButtonFace` alone marks it off from the page depends
on the palette the reader chose. It proposed a 1px `ButtonText` border on
`.mat-mdc-unelevated-button` under `(forced-colors: active)`, once, in
`src/styles.scss`, held in the lane. Its acceptance criteria:

- Under `npm run test:forced-colors` a filled button, primary and warn,
  computes a border of at least 1px.
- No button's size changes outside forced colours.

### What Material's sheet says

Material 22.2.7, in `node_modules/@angular/material/fesm2022/button.mjs`,
under `@media (forced-colors: active)`:

```css
.mat-mdc-button:not(.mdc-button--outlined),
.mat-mdc-unelevated-button:not(.mdc-button--outlined),
.mat-mdc-raised-button:not(.mdc-button--outlined),
.mat-mdc-outlined-button:not(.mdc-button--outlined),
.mat-mdc-button-base.mat-tonal-button,
.mat-mdc-icon-button.mat-mdc-icon-button,
.mat-mdc-outlined-button .mdc-button__ripple {
  outline: solid 1px;
}
```

The rule gives no colour, so the line takes `currentColor`, the words'.
Every filled, raised and text button the app holds matches it, warn or
primary, at rest as well as focused.

### Why no case had seen it

The lane's case for a warn button, *keeps the boundary and the readable
words its primary twin has: a drawn border on a stroked one, the system
face under the words of both*, read borders, words and faces. A filled
button's border is `0px none` there, warn and primary alike, so the case
held the warn button's zero to its twin's zero and read nothing of the
outline. The case 0201 added, *a focused Material button keeps an
outline*, reads the outline only on a button that holds keyboard focus.
No case read a resting button's outline, so the line the issue looked for
under the name *border* stood unread beside it.

### Why it is read only locally

The mode is rendered by one lane on this Mac. `npm run test:forced-colors`
starts ChromeHeadless with `--force-high-contrast`, which turns
`(forced-colors: active)` on in ChromeHeadless on macOS, and `test:ci`
leaves `*.forced-colors.spec.ts` out with its second `--exclude`, so CI
never runs it (0201, *Forced colours render in a local run*; 0201 also
rejected forced colours in CI, since the flag was read on macOS alone).
The browser runs leave forced colours to the lane: journey 127's *What it
does not drive* in [../e2e.md](../e2e.md) names them, and the in-app
browser pane the journeys use has no way to emulate the mode.

## Decision

The reading came first, as a case written to fail if no line was drawn.
It passed as written, so the first branch was taken: hold the line, add
nothing to the stylesheet.

### The line Material draws is the boundary, and the lane holds it

`focus-indicator.forced-colors.spec.ts`, `0edb85e2`:

- **The warn host gains a raised primary button**, `data-case="raised-primary"`,
  beside the flat warn, the stroked warn, the flat primary and the stroked
  primary it held.
- **The describe is renamed** from *a warn button in forced colours* to *a
  button in forced colours*, since its first case now reads a primary and
  a raised button too.
- **A new case**, *holds a resting filled button's boundary: Material's 1px
  solid outline, off its face, on a flat, a warn and a raised one*. For
  the flat primary, the flat warn and the raised primary, at rest, the
  computed `outline-style` is `solid`, the `outline-width` at least 1px,
  and the `outline-color` not the `background-color`.
- **The warn case is retitled and widened**: *gives a warn button the
  boundary and the readable words its primary twin has: a drawn border on
  a stroked one, an outline on a filled one, the system face under the
  words of both*. Beside the border, the words and the face, it now holds
  the warn button's `outline-style`, `outline-width` and `outline-color`
  to its primary twin's, for the flat pair and the stroked pair.

### No border is added

A border inside that outline would give a filled button two lines where
a stroked button shows one, and would add a second rule to say what
Material's rule already says. The proposed border remains available if it
is wanted. It is the plan's second branch: `border: 1px solid ButtonText`
in the `@media (forced-colors: active)` block of `src/styles.scss`, by a
selector that counts two classes against
`.mdc-button`'s one, so that it wins in either order of the sheets, with a
case in `focus-indicator.spec.ts` that finds the rule only under that
query and a filled button's border at 0px and its size unchanged outside
it. Read from Material's sheet and not rendered, its cost in forced
colours is two pixels across: `.mdc-button` is `box-sizing: border-box`
with a fixed height of 40px and an automatic width, so the border would
widen the button by 2px and take its 2px of height from inside the face.

### How the issue's criteria stand

1. **A drawn boundary of at least 1px, primary and warn: met in substance,
   not in word.** Under `npm run test:forced-colors` a resting filled
   button, primary and warn, computes a 1px solid line off its face. It is
   an outline, so its computed `border` is still `0px none`, and the
   criterion as written, *computes a border*, is not met. The new case
   holds the line; the warn case holds the warn button's line to its
   twin's.
2. **No button's size changes outside forced colours: holds**, because
   no style changed. `0edb85e2` touches one spec file.

### Where it is held

In `src/app/focus-indicator.forced-colors.spec.ts`, describe *a button in
forced colours*:

1. *holds a resting filled button's boundary: Material's 1px solid
   outline, off its face, on a flat, a warn and a raised one*.
2. *gives a warn button the boundary and the readable words its primary
   twin has: a drawn border on a stroked one, an outline on a filled one,
   the system face under the words of both*.

The lane ran 6 of 6, the new case among them, where it had held 5. It is
not a gate: nothing outside this Mac runs it.

### What was read

Read in the lane, ChromeHeadless started with `--force-high-contrast` on
one Mac, through logging that was not kept, on the warn host's buttons at
rest. The flat warn, the flat primary and the raised primary read alike:

- outline: `rgb(255, 255, 255) solid 1px`, `outline-offset` `0px`;
- border: `0px none rgb(255, 255, 255)`;
- face (`background-color`): `rgb(107, 107, 107)`;
- words (`color`): `rgb(255, 255, 255)`.

So the line is in the words' colour, as `currentColor` gives it, on a face
of another colour. These are the system colours of the palette Chrome
forces on this Mac. A reader's own palette sets other values, and the
outline follows the button's text colour in each.

## What was rejected

- **The border the issue proposed**, alongside the outline. Two lines on
  every filled button, the second inside the first, for a boundary that is
  already drawn; and two pixels of width in forced colours that no reader
  asked for.
- **Clearing Material's outline and drawing the border instead.** One line
  either way, but it would trade a rule Material keeps for two the app
  must keep, the clear and the border, each of which has to out-rank a
  Material selector by specificity to hold in both orders of the sheets.
- **Leaving the lane as it was.** The line would stand unheld, and a
  Material release that dropped it would pass every case.

## Consequences

- **#644 closes on a reading.** Nothing a reader sees changed: the line
  was there before this record.
- **A filled button's boundary in forced colours is Material's.** It
  stands while Material's rule does, and the new case fails if it goes.
- **The word *border* in 0210's gap is answered, not altered.** That
  record's gap keeps its words, with a line that points here.

## Departures from the issues and the plan

- **The issue's fix is not made.** Its first criterion is met by an
  outline, its second by nothing having changed. The issue is closed on
  that, and the border stays on offer.
- **No assertion said *none*.** The plan expected the lane's assertions on
  a filled button's *none* to be rewritten. The file held none: its case
  compared a filled warn button's border with its twin's, and its header
  already said Material outlines every button. What was stale was the
  describe's name and the case's title, which spoke of a border alone;
  both were rewritten, and the case gained the three outline assertions.
- **The new case reads three buttons, not two**: the raised primary
  beside the flat pair, as the plan's reading asked.

## What the browser runs found

No journey read this decision. The desktop browser pane the journeys of
2026-12-14 drove cannot emulate forced colours, so journeys 175 to 180
read high contrast and left forced colours out
([journey 175](../e2e.md#175-high-contrasts-lines-and-edges) reads the
app's own setting). The local lane, `npm run test:forced-colors`, stands
for the outline as it stood when this was written.

## Known gaps

- **The lane runs on this Mac alone**, never in CI. A Material release
  that dropped the outline would pass `test:ci` and fail only here.
- **One forced palette was read**, the one `--force-high-contrast` gives
  in ChromeHeadless on macOS. Whether `ButtonFace` stands off the page in
  a reader's own palette, the question the issue raised, is not read;
  the outline in the text colour is what separates the button in each.
- **A stroked button's outline is not recorded.** The lane holds its
  border and holds its outline to its twin's, but no value was read, so
  whether a stroked button draws one line or two in forced colours is not
  stated here.
  *Closed by
  [0319](0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md):
  one line, its 1px border, and no outline at rest.*
- **The tonal button, the FAB and the mini FAB were not read at rest.**
  Material's rule names the tonal button; the app's FABs were not read in
  forced colours by 0201 either.
  *Closed by
  [0319](0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md):
  the FAB and the mini FAB are read at rest; the app has no tonal button
  (0246).*
- **No browser reading.** Forced colours are not read in any journey; the
  lane stands for them.
