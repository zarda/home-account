# 338. A notice is placed against a dialog as it will stand once opened, the room under it outranks the dialog's own padding, the setup choice keeps its colour beside the side navigation, and a change that rounds to nothing reads No change

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #716, #621

Reference documentation lives in [../layout.md](../layout.md),
[../page-states.md](../page-states.md#a-notice-that-stands-over-a-page-or-a-dialog),
[../household.md](../household.md), [../dashboard.md](../dashboard.md) and
[../e2e.md](../e2e.md).

The records just before this one were held in specs. Their screens were then
read in a browser, on the emulators, and five things were wrong. A notice
already up when a dialog opened was placed by the smaller box an opening
dialog is drawn in, and stood over its buttons or over a field. The
transaction form never gained the room the notice asks for. The household
switcher's setup choice lost its colour wherever the side navigation is on the
page. A figure that had not changed was drawn as a rise, on the dashboard
and in Reports' *Monthly Details*, which is older than those records. And with
motion reduced, a notice already lifted fell back over the dialog's buttons as
the window changed height.

Amends
[0332](0332-a-notice-already-up-comes-over-the-dialog-that-opens-and-the-dialog-makes-room-for-it-every-page-has-room-under-a-notice-with-an-action-and-undo-over-a-row-already-gone-says-it-came-too-late.md):
the notice's 8px over the action row is measured to where the row stands once
the dialog has opened, the room in the dialog is written with priority, and
both are measured with the transitions off.
Closes a gap of 0332, with no change: the page's room is read under a list's
own last row. Narrows another: the stacking, the room and the focus are read
in a browser, and not on a device.

Amends
[0334](0334-nameless-members-go-by-one-number-in-the-members-list-the-overviews-member-lines-and-the-plans-a-new-row-is-written-to-the-account-that-started-it-and-the-setup-choice-clears-its-contrast-with-room.md):
the setup choice names its colour in the list's own tokens as well. Narrows a
gap of 0334: the members' numbers and the choice's colour are read in a
browser.

Narrows a gap of
[0319](0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md):
four cases put the app's 0.01ms back, so its one-frame hold is read in the
reduced-motion lane where a notice is placed, and nowhere else.

Keeps 0332's 8px, its room of the notice's height and 16px, and 0334's token.
Leaves
[0226](0226-a-share-of-a-total-is-written-one-way-and-a-share-above-nothing-never-reads-0.md)
as it stands: its rule is for a share of a total, and *No change* is for a
change.

## Context

The first three were read on 2026-12-31, in
[journey 264](../e2e.md#264-a-notice-and-a-dialog-share-the-foot-of-the-screen)
and [journey 270](../e2e.md#270-the-setup-choices-own-colour); the fourth was
seen on the dashboard in the same run. A second run that day read the fixes of
all four, and found the fifth.

- **A box that was still growing.** Material draws an opening dialog at
  `scale(0.8)` and grows it by a transform. The notice was placed by the
  action row as it stood in the first frame. A transform changes no element's
  size, so the size observer that follows the dialog heard nothing after it.

  | Window | Where the notice stood |
  |---|---|
  | 1440px | over *Add Transaction*, not lifted |
  | 768px | 4.8px over the foot of the buttons' row, not lifted, on no button |
  | 375px | 58.5px above the row, over a field |
  | 320px | 31.5px above the row, over a field |

- **A padding that outranked the room.** The room was written inline on the
  dialog's content. The transaction form's sheet pads that content with
  `!important`, 24px and, up to 480px, 16px, so the inline padding never
  applied. The form's *Note* stayed under the notice by 24px at 375 and 320
  and by 16px at 768 and 1440. The recurring form, whose sheet does not, read
  8px clear at the four widths.
- **A stylesheet from elsewhere on the page.** `.switcher-setup` set the
  colour on the option. The side navigation is a `mat-nav-list`, whose
  stylesheet colours the words of every list item, an option's among them, one
  element below. At 1440px the choice read in `--mat-sys-on-surface`, the
  households' own colour. No contrast was lost, 14.80:1 in light and 12.65:1
  in dark, only what sets the choice apart. The spec that held the colour had
  no such list on its page.
- **A rise of nothing.** The chip of a stat card asked whether the change was
  `>= 0`. A total that had not moved drew an upward arrow and *0.0%*, in the
  good colour, and for expenses in the bad one. *Monthly Details* asked the
  same, and its *Trend* drew a `trending_up` in the bad colour; that was read
  in the code.
- **An old value read back.** Reduced motion gives every property of every
  element a transition of 0.01ms, and a property in one is read, in the task
  that set it, at the value it had before. Each look at a notice takes its
  lift off and reads where it stands. With motion reduced it was read where
  the lift had put it, found clear, and left without one, on the row. It was
  seen as the window changed height, and at one opening of the recurring
  form. Rounding could hide it: a lift with a part of a pixel in it is read
  back rounded, which could leave the notice a hair short of clear and so
  lifted again. A lift of whole pixels had nothing to hide it.

## Decision

### The dialog's row is read as it will stand

`settledBox()` in `notification.service.ts` reads the transform in force on
the dialog's surface and takes it back out of the row's box, about the
surface's centre. Whether the notice has to be lifted, and by how much, are
both worked out from that box. It gives the same place at any frame of the
opening, and with no motion at all, where there is no transform to take out.
So the notice stands 8px above the row from the first look, and has nothing to
be moved to as the dialog reaches its size.

### The room is written with priority

`giveRoom()` writes the content's `padding-bottom` inline with `!important`,
which outranks a sheet's own. It is added to what that sheet gives, read as it
is applied, and it is taken off with the notice, which hands the sheet's
padding back. It holds for any dialog, whatever its sheet says, and the
transaction form's rules stay as they are.

### A look is taken with the transitions off

Each look takes the lift and the room off, reads the boxes, and writes both
again, in one task. `withoutTransitions()` runs it with the transitions of the
notice and of the dialog's content switched off, inline and with priority,
since the rule that shortens them has it too. What the look leaves is laid out
before the transitions come back, so none starts from it, and neither box
keeps an inline `transition`. The content's own padding is read as truly as
the notice's place: read back with the room still in it, a room of 64px would
have been given again on top of itself, as 128 and then 192.

### The setup choice names the list's tokens

`.switcher-setup` keeps its `color` and sets
`--mat-list-list-item-label-text-color` and its hover and focus twins to the
same `--mat-sys-on-primary-container`. The list's stylesheet then paints the
words in the colour the choice asks for, and the ratios 0334 lists hold with
the side navigation on the page or without it.

### A change that rounds to nothing says so

`roundsToNoChange(percent)` in `core/utils/percent-change.utils.ts` is true
for a change that rounds to 0.0%, the tenth of a percent a change is printed
at. Two places ask it, a stat card's chip, which the dashboard's three totals
carry, and Reports' *Monthly Details*, for the change beside a month's income
and its expenses, the *Trend* cell and the change on the year before.

There the reader gets `common.noChange`, *No change*, ja *変化なし*, tc
*沒有變化*, in `--text-secondary`, with no arrow, no percent and neither the
good colour nor the bad. A screen reader is given the same words. A change of
a tenth of a percent is drawn as before, as the rise or the fall it is.

0226 writes a share above nothing as *<1%*, because *0%* would deny money that
was spent. A change has no such words: one above nothing and under 0.05%, up
or down, also reads *No change*, and its size is not said.

### Where it is held

- `notification.service.spec.ts`, *already up when a dialog opens drawn at less
  than its size, as Material draws one while it opens*, three cases: a dialog
  as tall as its cap, a row whose foot alone reaches the notice, as at 768px,
  and a control focused while the dialog is still short of its size. *A notice
  standing as a dialog opens with its motion* lets the opening run.
- The room: in the same file *gives the room to a content box whose own
  stylesheet pads it with !important, and hands that padding back*, and in
  `transaction-form.component.spec.ts`, over the form's own sheet, *gives its
  content the room of a notice lifted over its action row, past the padding
  its own stylesheet sets*.
- Motion reduced: in `notification.service.spec.ts`, *with motion reduced,
  where every property set is read back at its old value in the task that set
  it*, three cases: *keeps a lifted notice 8px above the action row as the
  window grows shorter, then taller*, *lifts a standing notice over a dialog
  that opens, looked at again and again, and gives it its own place back as
  the dialog closes*, and *leaves the notice and the dialog's content their
  own transitions*. The opening is held beside them by *stands there with
  motion reduced too, the notice reported open frames after the dialog, once
  the one it replaced has left*. All four put back the 0.01ms that
  `test-page.scss` takes away. Without that `npm run test:reduced-motion`
  cannot see this fault.
- `household.component.spec.ts`: 0334's case on the setup choice runs twice,
  the second time *beside the side navigation too*, with a `mat-nav-list` drawn
  on the page.
- `stat-card.component.spec.ts`: *says a figure that did not change has not,
  with no arrow, no figure and no verdict*, in en, ja and tc, over 0, 0.04 and
  -0.04; a tenth of a percent either way; and the colour in the four palettes.
  `monthly-comparison.component.spec.ts`, *a month that did not change*, holds
  the same of the four cells of a row, and `percent-change.utils.spec.ts` the
  rounding.
- In a browser, on the emulators,
  [journey 264](../e2e.md#264-a-notice-and-a-dialog-share-the-foot-of-the-screen):
  the notice ended 8px above the row in all sixteen openings, at 320, 375, 768
  and 1440 with motion on and reduced, twice each; in dark; and at 320 in
  Japanese and Traditional Chinese. The transaction form's *Note* read 40,
  39.8, 48.1 and 48px clear at the four widths. A third run, after the look
  was taken with the transitions off, changed the window's height under the
  notice, over both forms, with motion reduced and on, at 1440 in dark and 375
  in light: 8px at every height, and the content's padding the same from look
  to look, 64px in the recurring form, 88 and 80 in the transaction form. The
  recurring form, opened eight times with motion reduced, was right each time.
- [Journey 270](../e2e.md#270-the-setup-choices-own-colour) read the setup
  choice at 375 and beside the side navigation at 1440, alike: 8.06:1 at rest
  and 6.36:1 active in light, 12.64:1 and 9.21:1 in dark.
  [Journey 273](../e2e.md#273-a-figure-that-did-not-change) read *No change*,
  *変化なし* and *沒有變化* on the dashboard's cards, 9.30:1 in light and
  13.86:1 in dark, and in *Monthly Details*, whose table at 320 and 375 scrolls
  inside its own region and gives the page no sideways scroll.

## What was rejected

- **Placing the notice again once the dialog has opened.** `afterOpened()` is
  timed apart from the transform, so it is no sure sign that the transform has
  ended.
- **Waiting for `transitionend`.** With no motion there is none.
- **Taking `!important` out of the transaction form's sheet.** It is there to
  win over Material's own padding, and the next sheet written so would lose
  the room again.
- **Working a notice's place out from the lift it was given.** The notice's
  own margin changes with the bottom bar. And where the row would stand
  without the room cannot be had by subtraction once the dialog is at its cap
  and scrolls.
- **Leaving margin and padding out of the reduced-motion rules.** They hold
  for every element of the app, and the next property read back in its own
  task would meet the same fault.
- **Looking again a frame later.** The notice would be painted over the
  buttons until then, and a page that draws no frames would never look.
- **A plain *0.0%* with no arrow.** It is a figure of nothing, where two words
  say what happened.

## Consequences

- A dialog's sheet may pad its content as it likes, with `!important` or
  without, and still gains the room.
- Code that sets a property and reads the page back in the same task reads the
  value before it wherever motion is reduced, unless it switches the
  transition off first.
- A page that sets a colour on an option has to set the list's tokens too,
  since the side navigation's stylesheet is on every page that draws it.
- A month or a period that matched the one before reads as neither good news
  nor bad.
- A new screen that prints a change asks `roundsToNoChange` before it draws an
  arrow.

## Known gaps

- **Nothing was read in a visible window.** The pane stayed out of view for
  journeys 260 to 273, in all three runs, so each reading is of the DOM and of
  computed boxes and colours, with a screenshot beside it, and no opening was
  watched. The notices raised over a form already open, those under which the
  window changed height among them, were raised by script.
- **Not read:** the system's own reduced motion, which carries the same rule
  as the app's; Japanese and Traditional Chinese over a dialog wider than 320;
  the setup choice in the two high-contrast palettes; an unchanged *Spending
  vs last year*; a phone, its keyboard, or a screen reader.
- **A notice is looked at again only when it or the dialog changes size.** A
  window that changes height and moves a dialog without resizing it, as one
  shorter than its cap, brings no look. That is read in the code and has not
  been reproduced.
- **The reduced-motion lane does not see this fault by itself.** A case has to
  put the 0.01ms back, as the four above do.
- **Forced colours cannot be read in that pane.**
  [Journey 271](../e2e.md#271-six-cards-in-forced-colours-owed), on the six
  cards of
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md),
  is owed, and the local forced-colours lane alone holds them.
- **Only a scale is taken back out of the row's box.** Under a dialog
  that opened by a slide or a turn the notice would be misplaced. Material's
  opens by a scale alone.
- **A true change under 0.05% reads *No change*.** On a total of 1,000,000 that
  is anything under 500. The totals themselves are on the page.
- **A balance of exactly zero still prints *+* in the good colour** in
  *Monthly Details*, in the table and on the best and the worst month. It is a
  balance and not a change, and the rule does not reach it.
- **No gate holds a new change to the rule.** An arrow drawn on `>= 0` passes
  every check.
