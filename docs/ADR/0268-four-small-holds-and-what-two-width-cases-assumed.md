# 268. Four small holds, and what two width cases assumed

**Status:** Accepted, implemented · **Date:** 2026-12-21 · **Issues:** #673, #671

Reference documentation lives in
[../accessibility.md](../accessibility.md), [../layout.md](../layout.md),
[../forecast.md](../forecast.md), [../testing.md](../testing.md) and
[../e2e.md](../e2e.md).

Four small things earlier records wrote down and left, each now fixed and
held by a case: a saved row's mark could paint over the sticky select bar;
the chart table's button said its state twice; a confirm's title did not
break one long name; and a cancelled slide back left the phone header's
tooltips off. With them, two width cases that failed under a narrower
face were read, and in both the app was right and the case assumed one
face's widths. The six are rows of tracker #622, from its follow-up
bundles #673 and #671.

Closes a gap of
[0248](0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md),
the mark sharing the select bar's layer, one of
[0244](0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md),
the confirm's title breaking no long word, and one of
[0243](0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md),
the cancel of a slide not being heard.

Amends
[0249](0249-a-chart-has-a-name-a-table-of-its-points-and-a-second-cue-for-each-series.md):
the table's button no longer carries `aria-expanded`. Amends the phone
case of
[0224](0224-the-chip-input-stands-after-its-grid.md):
the input stands on the chip line where the field has room for both, and
under the chip where it has not.

## Context

- **The mark and the bar.** 0248 gave a saved row a ringed tick at
  `z-index: 2`, over the row's selection stripe at 1. In select mode the
  list's sticky bar, `.select-bar.selecting`, stood at 2 as well, in the
  same stacking context and earlier in the document, so the mark of a row
  scrolled under it painted over it. 0248 listed it; no case read it.
- **The table's button.** 0249's disclosure says *Show as table* and then
  *Hide table*, and carried `aria-expanded` as well. A screen reader read
  *Hide table, expanded*: the state said twice, and the second time
  against the first.
- **The confirm's title.** 0244 gave the confirm's message
  `overflow-wrap: anywhere` and read, from the code, that the title had no
  such rule while three callers put a name in it: *Remove {{name}}?* and
  *Delete {{name}}?*.
- **The cancelled slide.** 0243 holds the header's three tooltips off
  until the slide back ends, by the host's `transitionend`. A slide that
  is cancelled sends none, and the tooltips stayed off until the header
  next left and came back.
- **The two width cases.** Run with Arial in Verdana's place, the unit
  lane failed two cases, as
  [0261](0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md)'s
  runs recorded: the filters' Tags case on a 375px phone, reading an
  outline 88px tall where it expected 64, and the household overview's
  phone-width case, reading a line 280px wide inside 279.

## Decision

### The select bar is above the mark

`.select-bar.selecting` takes `z-index: 3`. The mark keeps 2, which it
needs over the chosen row's edge at 1; nothing else in the list is
stacked.

### The table's button says its state by its words alone

The button drops `[attr.aria-expanded]`. The owner's decision of
2026-12-21: the words change, and the attribute goes. It keeps
`aria-controls` while the table is open, and only then, as before.

### A confirm's title breaks a long name

The `h2` takes a class, `.confirm-title`, and the stylesheet's
`overflow-wrap: anywhere` rule names it beside `.confirm-message`. Before
the fix the case read the title's words reaching 1034px against a pane
ending at 518px, and the dialog's surface 804px wide inside with 288
shown.

### The header hears `transitioncancel`, and rests only with no slide running

The host listens for `transitioncancel` beside `transitionend`, outside
Angular's zone, and takes both through one test, `ownSlide`: the host's
own event, for `transform`. On a cancel it rests when the header is
coming back and `sliding()` is false.

The second condition is for a return that interrupts the slide that takes
the header away. That slide is cancelled as the slide back starts, with
the header already asked for; resting there would let the tooltips go at
the start of the slide. In Chrome 159 the cancel is dispatched in the
frame after the style change that swapped the one slide for the other, so
the slide back is already in the host's `getAnimations()` when the
listener runs and `sliding()` reads true. No deferral is needed. A variant
without the `!sliding()` guard failed the case that holds this.

### The Tags case measures the room, and the member-line case allows FitText's margin

**The filters' grid.** Its tracks are
`repeat(auto-fit, minmax(min(100%, calc(56px + 10ch)), 1fr))`, so the
face's zero decides how many columns stand in a width. In the 312px grid a
375px phone leaves, Verdana's zero sets one column and Arial's narrower
zero sets two, of 152px each. The narrowest grid that holds two columns is
324px in Verdana and 298px in Arial. In a 152px column the field's infix
is 128px, which cannot hold an 80.81px chip, the 8px gap and the 150px the
input asks for before it takes a line, so the input wraps under the chip
and the outline is 88px and not 64. That is what the rule is for.
Production was right. The case now lays the 375px phone's grid and the
widest one-column grid, reads the columns, the infix, the chip, the gap
and the input's basis, and expects the input on the chip line where the
room is at least the basis and under the chip where it is not.

**The overview's member line.** `FitTextDirective` shrinks a value only
when `scrollWidth > clientWidth + 1`, so that a rounded width never
shrinks a value that fits. Arial draws `-USD 1200.00` at 14px 88.72px wide
in an 87.66px cell, 1.06px over and inside that margin, where Verdana's,
wider, passes the margin and is fitted. The line's scroll width then reads
280 in 279, and nothing is cut off. Production was right here too. The
case now allows a part that holds a fitted figure one pixel, and reads
each figure's own box against its cell and its drawn right edge against
the section. The pixel is allowed outside Verdana only: under Verdana
nothing reaches past its cell, and the case allows none.

**Three faces.** Each case runs once under Verdana, once under Arial and
once under DejaVu Sans, the Linux runner's face. No lane pins a face, so
the case does. A face the machine cannot draw is reported pending:
`faceInstalled` in `core/services/testing/toggle-row.ts` measures a line
on a canvas in the face ahead of a generic family and in the generic
family alone, since `document.fonts.check` answers true for any family no
`@font-face` declares. Before the review (`5e851472`) such a case ran in
the generic face under the missing one's name.

### Where it is held

- **The bar.** `transaction-list.component.spec.ts`: *lies under the
  sticky select bar when its row is scrolled beneath it: one stacking
  context, the bar above*. It reads the two `z-index` values, that no
  element between the mark and the list makes a stacking context of its
  own, and, with the row scrolled under the bar, that the bar's box covers
  the mark's. The cover is read as box geometry: the mark has
  `pointer-events: none`, so a hit test would pass through it.
- **The button.** `chart-data-table.component.spec.ts`: *says its state
  once in en: the words turn, no aria-expanded stands beside them, closed
  or open*, and the same in ja and tc; *is closed at first: the button
  controls nothing and there is no table*, which was *is closed at first:
  the button is not expanded, controls nothing and there is no table*; and
  the nine open-and-close cases, which now hold no `aria-expanded`.
  `forecast.component.spec.ts`: *says it is open in its words alone, with
  no aria-expanded beside them*. On the emulators,
  `phone-rows.smoke.spec.ts`'s table cases read no `aria-expanded`,
  closed, open and closed again.
- **The title.** `confirm-dialog.component.spec.ts`: *breaks one long name
  in the title, so the words end inside the pane on more than one line and
  nothing scrolls sideways*, in a 288 and a 320 by 576 pane, with one name
  of sixty letters. `household-members.component.spec.ts`: *hands the
  confirm a long name whole in its title, one word of sixty letters, for
  the dialog to break*. `household-plans.component.spec.ts`: *hand the
  confirm a long budget name whole in its title, one word of sixty
  letters, for the dialog to break*.
- **The cancel.** `header.component.spec.ts`: *opens the tooltip below its
  button when the slide back is cancelled without ending, its transition
  taken off the host half-way, and no transitionend comes*; *stays shut
  when a return interrupts the slide that takes the header away: the
  cancel of that slide is heard with the slide back already running, and
  rests nothing*; *stays shut for a dispatched transitioncancel that is
  not the header's own slide*, from inside the header or for another
  property; *stays shut for a cancel heard while the header leaves again*;
  and *stops listening for the cancel of a slide once it is destroyed*.
- **The widths.** `transaction-filters.component.spec.ts`: *with a tag,
  keeps the input on the chip line where the field has the room for both
  and under the chip where it has not, on a 375 px phone and in the widest
  one-column grid, in Verdana*, in Arial and in 'DejaVu Sans'.
  `household-overview.component.spec.ts`: *keeps the heading, the period,
  every member line, every caption and every row inside the section, a
  fitted figure inside its cell, in Verdana*, and *a fitted figure within
  a pixel of its cell* in Arial and in 'DejaVu Sans'.

## What was rejected

- **The mark at 1.** It must stay over the row's selection stripe.
- **`aria-expanded` kept and the words fixed at *Show as table*.** The
  owner chose the words.
- **Deferring the cancel's check by a frame.** The slide back is already
  among the host's animations when the cancel is heard.
- **Resting on any cancel while coming back.** It lets the tooltips go at
  the start of a slide back that interrupted a leave.
- **Changing the filters' grid or the fit directive.** Both do what they
  are for; the cases were wrong about what a narrower face draws.

## Consequences

- A saved row's mark passes under the select bar.
- A screen reader hears *Show as table* or *Hide table*, and no state
  after it.
- A member, a budget or a goal named by one long word breaks in a
  confirm's title, and the dialog does not scroll sideways.
- The header's tooltips come back after a slide back that was cancelled.
- The two width cases pass under a wide face and a narrow one, and read
  why.

## Departures from the issues and the plan

- **No production change came of the Tags diagnosis.** The plan allowed
  for one if the app wrapped where the field had room; it does not.
- **The member-line case was read in the same task**, as the plan said,
  and its change is the case's alone.

## What the browser runs found

Journeys 199 and 201 of [e2e.md](../e2e.md), read on 2026-12-21
with the browser pane out of view. The Forecast table's button read *Show
as table* and *Hide table* by a real Enter and a real Space with no
`aria-expanded`, as the pane's accessibility tree listed it, and Spending
Analysis's button, read after the first pass by a scripted click with
focus on it, did the same, its open table a region of 31 rows; a marked row
scrolled under the select bar gave the bar at the mark's centre, the mark
put on by script, so diagnostic-grade. A 63-letter budget name broke over
5 lines inside a 320px confirm and stayed inside it at 1.3, and the page
did not scroll sideways. The header's tooltips were free 2.5 s after an interrupted
return, the host having dispatched one `transitioncancel` and three
`transitionend`. Not read: the phone list's mark, a real save, the
member's *Remove …* title, and a hover or a keyboard focus opening a
tooltip afterwards. Neither journey was read a second time after the
review's fixes: no commit after the first reading touched the production
code they read.

Read on 2026-12-23, out of view, on the tree at `88970142`: the member's
*Remove …* title, as the gap below records; and, after the header had
left and come back by a slide that ended, a real Tab onto *Toggle
sidebar*, *Command Palette* and *Smart Search* opened each one's tooltip
8px under its button. Not read: a tooltip opened by a hover, the pane's
phone emulation being a touch device where Material binds no mouse; one
opened after a cancelled return; and any of it with the pane in view.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms: journey 199's five steps, the two tables' buttons by
real keys and the mark under the bar with the class put on by script; and
journey 201's four, the long name typed by real keys and put back, the
member's title, the browser's own `transitioncancel` from an interrupted
return, and the three tooltips opened by real Shift+Tabs after a real
wheel scroll had taken the header away and brought it back. A tooltip by
a real hover was read as well: the pane's own window, with no width set,
is 596px wide here, a desktop browser with a mouse, and the header slides
under 600px; after a slide away and back, and after a return that was
cancelled and the slide that followed it, a pointer resting on *Command
Palette* opened its tooltip 8px under the button. Not read: a tooltip
opened by keyboard focus after a cancelled return, and a cancel by the
header leaving layout.

## Known gaps

- **A cancel caused by the header leaving layout mid-slide was not
  verified.** The case cancels the slide by taking the transition off the
  host.
  *Closed by
  [0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md):
  a case takes the header out of layout half-way through its slide, and a
  tooltip opens once it is drawn again.*
- **The cancel's timing is Chrome's.** That the slide back is already
  among the host's animations when the cancel is dispatched was read in
  Chrome 159 and in no other engine.
- **`FitTextDirective`'s margin lets a value overhang its box by up to
  about 1.5px.** Under a parent with `overflow: hidden` that could shave
  the edge of a digit.
- **DejaVu Sans is not installed on the Mac that ran the cases.** Its
  two cases are pending there; the runner draws the face and runs them.
- **The title's case reads one caller's sentence**, *Remove {{name}}?*, in
  English. The two *Delete {{name}}?* callers are held to handing the name
  on whole.
  Read on 2026-12-23, out of view: *Remove Sam Lee?* in the app's own
  dialog at 320px, on one line inside the pane, and on two at text size
  1.3; the seed's name is short, so a long member's name there is still
  the spec's.
  Read in view on 2026-12-23: the same title by a real click, one line
  from 65 to 255 and two at text size 1.3, left by a real click on
  *Cancel*.
- **Not heard on a screen reader**: the button with no `aria-expanded`.
