# 276. A transaction row is the pointer's target, and P3 reads its button by the row

**Status:** Accepted, implemented · **Date:** 2026-12-23 · **Issues:** #685

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../testing.md](../testing.md), [../e2e.md](../e2e.md) and
[the audit harness's README](../ui-audit/tools/README.md).

A transaction row's button is its first line, 24px tall at the default
text size, and the audit's target probe listed it under the house's 40px
floor on every phone row. The button is not grown. The row's host answers
a press anywhere on the row, so the row is what a pointer presses, and
the button's box is the keyboard's. This record decides that, holds it by
cases that tap the 40px square round the button, and has the two target
probes read the button through its row. The app's look and behaviour are
unchanged. The finding is a row of tracker #622, from its follow-up
bundle #685.

Closes a gap of
[0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md),
the row's first line standing 24px tall under the 40px floor, by
decision.

Adds to what the target probes of
[0260](0260-the-target-probes-read-an-after-by-its-margins-and-five-surfaces-touch-spans-no-longer-overlap.md)
join into a control's area: a transaction row for its `.row-activate`
button, beside a form field's wrapper for its control.

Keeps
[0151](0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)'s
row, a native button beside its controls in a plain container, and
0273's 24px for a strip that scrolls.

## Context

0273's first known gap: `button.row-head.row-activate` reads 279 by 24 on
the recent rows, at WCAG's 24 and under the house's 40px floor. That
record already said why it does not fail a reader: the row's host answers
a click the button did not take. It asserted so and held it by no case,
and P3 went on listing every such button under 40px. #685 lists the line.

What the code does:

- **The host listens.** `transaction-row.component.ts` binds
  `'(click)': 'onActivate($event)'` on the component's host. `onActivate`
  opens the row for a click anywhere on it, and leaves a click on one of
  the row's own controls, the drawer's buttons, the maps link, the
  projected menu and what it renders, to that control, and a click on the
  strip's scrollbar to the scrollbar. A row that only shows opens
  nothing.
- **The row is tall.** Every row draws three lines, about 80px.
- **The square round the button lies in the row.** The row's padding is
  8px and the button's line 24px, so a 40px square centred on the button
  has its top edge on the row's own top edge and reaches 8px below the
  button's line.

## Decision

### The row is the pointer's target

A pointer's target for opening a row is the row. The button's own box is
the keyboard's target: it is what takes focus, Enter and Space. The
button stays its one line.

### Two roads not taken

- **`min-block-size: 40px` on the button.** It adds 16px to every row in
  every list.
- **An `::after` on the button, spanning the 40px.** It reaches 6px into
  the second line, over the maps link and the strip's scroller, which are
  controls of their own.

### P3 and P4 read a row's button through its row

`docs/ui-audit/tools/probes/p3-targets.js` already joins a form field's
`.mat-mdc-text-field-wrapper` into the area of the text field, text area
or select inside it, since Material hands the wrapper's press to the
control. A `.row-activate` is now read the same way through its
`.transaction-row` (`rowOf`):

- the row's box is joined into the button's area;
- a point of the area that lands on another control of the same row is
  counted apart, as `inRow`, and not as a press taken by another control;
- a button whose joined area misses no floor while its own box is under
  40px is listed as information, with the note *box under the floor; its
  row takes the press*, and counted in the summary as `heldByRow`.

`p4-overlap.js` takes the same area, and skips a pair made of a row's
button and another control of its own row, as it skips a pair inside one
form field. A control from outside the row that stands over it is still
paired with it.

### Where it is held

**The tap square.** `transaction-row.component.spec.ts`, a new describe,
*TransactionRowComponent's tap square*, five cases. Each asks the browser
what is painted on top at a point (`elementFromPoint`) and dispatches a
click on it. The points are the nine of the 40px square round the
button's centre: the centre, the four edges and the four corners, the top
three taken 1px inside the square, since its top edge is the row's own.
The maps-link case taps the link's centre alone.

- *opens the row once from a tap at each of the nine points of the 40px
  square round its button*;
- *does so on a row whose strip scrolls, the points that fall on the
  strip included*;
- *does so beside a projected menu, and leaves a tap on the menu to the
  menu*;
- *leaves a tap on the maps link to the link*;
- *opens nothing from any of the nine points on a row that only shows*.

They passed on the tree as it stood: they pin what 0273 asserted. They
were proved guards by a mutation, the host's click listener taken away,
under which six cases failed.

**The probes.** `src/app/shared/audit-probes.spec.ts`, under *the audit
probes P3 and P4 over an ::after*, a new describe, *on a transaction row,
whose host takes the press its button's 24px line does not*, four cases:

- *P3 reads the row's button by its row, and so under no floor, with a
  note that says so*;
- *P3 still reads the row's strip on its own, under the 40px floor*;
- *P4 pairs the row's button with nothing inside its own row*;
- *P4 still pairs it with a control from outside standing over the row,
  by the area P3 read*.

On the emulators, `app.smoke.spec.ts`, under *App routes (emulator smoke
test)*: *opens a recent row from a tap at each corner of the 40px square
round its 24px button, on the dashboard held to a 375px window's 343px
column*.

## Consequences

- No row changes its height, its look or what a press does.
- P3 lists a row's button under no floor. Where the button's own box is
  under 40px it is listed as information, and `heldByRow` counts it.
- P4 no longer pairs a row's button with its own menu button, the pair
  0273's known gaps list on `/transactions`' phone rows. The case holds
  that; journey 212's record carries no P4 reading.
- A reading of P3 made before this change lists more targets under 40px
  on any page of rows than one made after it.

## What the browser runs found

Journey 212 of [e2e.md](../e2e.md), read on 2026-12-23 on the tree at
`abb450a5`, on the emulators as the seeded account, over the audit seed's
rows. The window was reported off screen for the whole run,
so it was not read in view: what is read is the DOM, `elementFromPoint`
and the probe, with a few real clicks that landed. The text size is
`--app-font-scale` set on `<html>`, 1 and 1.3.

**The corners.** On each page and width P3 was run, and on up to three
rows from the second down the four corners of the 40px square centred on
`.row-activate` were asked `elementFromPoint`, the top two 1px inside the
row's top edge, and a click was dispatched on what was there. The page's
own handler was replaced by one that logs which row opened. Twelve of
twelve corners opened their own row on
`/dashboard` at 1024 by 768, 375 by 812 and 320 by 700 and on
`/transactions?showAll=true` at 375 by 812 and 320 by 700, at both text
sizes. On the dashboard at 375 the top corners landed on
`div.transaction-row` and the bottom ones on a tag chip, the tags, an
icon or the location chip.

**P3.** No row button read under a floor on the dashboard at 375 and at
320 at text size 1, nor on `/transactions` at 375 at either size. On
the dashboard at 375 it listed three row buttons, each with the note and
the row as its area, 335 by 83, and `heldByRow` 3; on `/transactions` at
375, `heldByRow` 48 at text size 1 and 26 at 1.3; at 320, 14 and 0, every
button there having wrapped to 64px or more at 1.3. At 1024 on the
dashboard the seed's long descriptions wrap, no button is under 40px, and
P3 lists none.

**Real clicks.** On `/transactions?showAll=true` at 320 by 700, on the
fourth row, *Airport transfer*, its button 224 by 24: three corners with
the logging stand-in each opened that row, and the fourth, with the
page's own handler, opened *Edit Transaction* on *Airport transfer*,
which was cancelled. A click dispatched at the centre of a row's *More
actions* button opened the menu and no row.

**Where there is no button.** `/transactions` at 1024 is the table, with
no row component. The household overview's rows are static and carry no
button at 1024, 375 or 320, so there is no square to press and P3 lists
none.

Not read: 1440; a finger; a maps link, which the seed has on none of
these pages and the spec holds; and the journey in view.

## Known gaps

- **P3 reads a row standing under the fixed bottom bar as covered by the
  bar's controls**, as it reads any control there. Journey 212 met it on
  the dashboard at 320 and text size 1.3 and on `/transactions` at 375
  and text size 1, one row button each.
  *Closed by
  [0315](0315-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md):
  the row is cut to its scroller, which ends above the bar, and the bar is
  a layer of its own.*
- **P3 reads a control partly scrolled out of a scrolling strip by its
  whole box.** On `/household` at 320 and text size 1.3 the period
  selector's *Year* toggle, 50 by 42, reads as covered by the calendar
  button, though the strip's scroller clips it: 240px of toggles in a
  scroller 216px wide. A probe reading, not paint.
  *Closed by
  [0315](0315-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md):
  P3 asks its points of the part the scroller shows.*
- **A keyboard's target is the button**, 24px tall at the default text
  size.
- **The household overview's rows are static** and have no button.
- **The corners were pressed by dispatched clicks**, but for four real
  ones on one row; no finger pressed any.
- **Not read in view, at 1440, or on a device.**
