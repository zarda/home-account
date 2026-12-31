# 236. A notice stays inside the window, and lets a tap through to the bar wherever the bar shows

**Status:** Accepted, implemented · **Date:** 2026-12-13 · **Issues:** #575

Reference documentation lives in [../layout.md](../layout.md),
[../accessibility.md](../accessibility.md),
[../ui-overflow.md](../ui-overflow.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A notice's words now break inside a long word, its container is capped at
the window less Material's two 8px margins, and off a handset its surface
gives up Material's 344px floor in a window under 360px. So at 320px a
notice that names a long URL ends inside the window, its *Undo* whole, and
a tap presses it. While the phone's bottom bar is shown, the notice's
overlay pane lets a tap through to the bar in any orientation, and the
notice still takes its own. The notice stands 8px above the bar, as it did.
The finding is draft
[F12](../ui-audit/ledger-2026-11.md#f12-a-notice-on-a-phone-can-hold-undo-off-the-screen-and-in-a-narrow-window-that-is-not-portrait-it-still-covers-the-bottom-bar)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and a row of tracker #622.

Closes a gap of
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md),
the remainder of D129-1: the pass-through answered only in a portrait
window under 600px, and no case stood anywhere else.

Keeps the lift of
[0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md),
and applies [0010](0010-nothing-truncates.md): a long word wraps and
nothing is cut.

## Context

#575 reported two defects of the notice a transaction's delete raises, with
its *Undo*, in a window narrow enough to show the bottom bar.

### A long name pushed Undo off the screen

Read in a browser at 320px, light, English, text size 1, on `/transactions`
(the audit's row A54): a notice naming a row whose description is a long URL
set its label 353px wide, from 12 to 365, since the URL's longest piece,
*“https://example.com/billing/invoices/2026-*, has no break in it. The
container ran from 8 to 328, past the window's right edge, and *Undo* stood
at 301 to 365: 19px of it in view and its middle outside the window, so the
one action that brings the row back could not be pressed. A short name
fitted: *Deleted “Parking garage”* set the container at 8 to 312 and *Undo*
at 240 to 304. Both notices were raised through the page's own
`NotificationService.withAction`, with the app's `transactions.deleted`
words and nothing deleted.

Material 22.2.7 sizes a notice in the snack bar's own sheet, in literal
figures with no token:

- **Every container takes `margin: 8px`, and on a handset's pane
  `width: 100vw`.** The pane is no wider than the window (the CDK's
  `max-width: 100%`), and a short notice shrinks into it, to 8 to 312. A
  notice whose words cannot break does not shrink: it keeps the window's
  width, set in by its margin, which is the issue's 8 to 328, and its words
  and *Undo* run on past it.
- **Off a handset's pane the surface has a floor**,
  `.mat-mdc-snack-bar-container .mat-mdc-snackbar-surface { min-width: 344px; max-width: 672px }`,
  which Material itself takes away on a handset's
  (`.mat-mdc-snack-bar-handset .mat-mdc-snackbar-surface { width: 100%; min-width: 0 }`).
  With its two margins such a notice needs 360px. In a narrower window that
  Material does not mark, a short notice ran past the edge too: 8 to 352 in
  a window 340px wide, read as *Where it is held* describes.
- **Nothing let the label, `.mdc-snackbar__label`, break inside a word.**

### Under 600px and wider than tall, the pane still covered the bar

The lift of 0197 is a margin on the notice's container,
`margin-bottom: calc(64px + var(--safe-bottom) + 8px)`, under
`body.bottom-nav-shown`. The margin lies inside the notice's overlay pane,
so the pane reaches down over the bar. Since `bf4ae10c`, which 0203 records
as D129-1, a tap passed through the pane under
`body.bottom-nav-shown .mat-mdc-snack-bar-handset { pointer-events: none }`.

Two breakpoints met in that rule, and they are not the same:

- `MatSnackBar` puts `mat-mdc-snack-bar-handset` on the pane only while the
  CDK's `Breakpoints.HandsetPortrait` matches,
  `(max-width: 599.98px) and (orientation: portrait)`.
- `MainLayoutComponent` puts `bottom-nav-shown` on the body from
  `APP_BREAKPOINTS.mobile` in `src/app/core/layout/breakpoints.ts`,
  `(max-width: 599.98px)`, in any orientation.

So in a window under 600px that is wider than it is tall, a small phone
turned sideways at 568 by 320 for one, the bar showed, the pane carried no
mark, and the pane took the taps meant for the bar's middle items. The
issue reasoned this from the code, and no browser had read it; the portrait
window was read at 529 by 708 on 2026-11-25. The one case that held the
pass-through, from `7015ba0c`, had Material's query answered *true* and no
other way.

Read in Karma with that query answered *false*: the unmarked pane stood in
the window's middle, 360px wide, from 194 to 554 of 748, and reached from
y 251 to the window's foot at 413, over the bar from 315. It lay over the
centres of *Transactions*, *Add* and *Budgets*, and a tap at each landed on
`div.cdk-overlay-pane`.

### Why no case saw either

Karma's window is 756px wide. A phone query never fires in it and `vw`
reads its width, and the shell's notice cases raised *Deleted Coffee* or a
long sentence of short words, which wraps at its spaces.

## Decision

### Three rules keep a notice inside the window

In `src/styles.scss`, for every notice:

```scss
.mdc-snackbar__label {
  overflow-wrap: anywhere;
}

.mat-mdc-snack-bar-container {
  max-width: calc(100vw - 16px);
}

.cdk-overlay-pane:not(.mat-mdc-snack-bar-handset) > .mat-mdc-snack-bar-container .mat-mdc-snackbar-surface {
  min-width: min(344px, calc(100vw - 16px));
}
```

- **The label breaks a long word.** `anywhere`, as 0010 has it: of the
  values that break a word, only `anywhere` lowers an element's min-content
  size. It is the first hold: at 320px it lets the container shrink into
  its pane by itself.
- **The container is capped at the window less its margins**, Material's
  8px a side. It is the second hold, and the one the issue asked for by
  name: the container is never wider than that, whatever its pane and its
  words would give it.
- **The surface's floor gives way under a 360px window.** Off a handset's
  pane the floor is Material's 344px from a 360px window up and the cap
  below that, so it gives way exactly where the cap drops under it, and a
  short notice there still fills the window less its margins, as a
  handset's does. The selector is (0,4,0) against Material's (0,2,0), so it
  wins wherever the two sheets stand: the build links the global sheet
  first and Karma last
  ([testing.md](../testing.md#a-320px-window-is-280px-of-content)), and a
  rule of equal weight would lose in the app. It leaves a handset's pane
  out, where Material's own `min-width: 0` stands.

Read in Karma with Verdana pinned at 14px, on the live notice with its
overlay wrapper held to 320px, a handset's pane:

| | Before | After |
|---|---|---|
| The long URL's container | 8 to 422.2, 88px tall | 8 to 312, 108px tall |
| Its label | 12 to 350.2 | 12 to 240 |
| Its *Undo* | 350.2 to 414.2 | 240 to 304, 64 by 40 |
| Its lines | 3 | 4 |
| A tap at the centre of *Undo* | lands on `div.main-container.with-bottom-nav` | presses *Undo* |
| The short notice | container 8 to 312, *Undo* 240 to 304, one line, 48px tall | the same |
| The bar's top under the notice | 8px | 8px |

`vw` reads Karma's own window there, so before the change the held
container ran as wide as its words and *Undo*, not to the issue's 328. A
copy of the notice in a window of its own width reads the rest:

| Window, pane, notice | Before | After |
|---|---|---|
| 320 by 568, a handset's, the long URL | container 8 to 328, *Undo* 350.2 to 414.2 | container 8 to 312, *Undo* 240 to 304; cap 304px, floor 0px |
| 340 by 300, unmarked, short | container 8 to 352, floor 344px | container 8 to 332, floor 324px |
| 340 by 300, unmarked, the long URL | container 8 to 422.2 | container 8 to 332, *Undo* 260 to 324; cap 324px, floor 324px |
| 359 by 300, unmarked | floor 344px | container 8 to 351; cap 343px, floor 343px |
| 360 by 300, unmarked | container 8 to 352, floor 344px | the same; cap 344px |
| 568 by 320, unmarked, short | container 112 to 456, 344px wide | the same; cap 552px, floor 344px |
| 568 by 320, unmarked, the long URL | container 8 to 560 | the same, 68px tall; cap 552px, floor 344px |

### A tap passes the notice's pane wherever the bar shows

```scss
body.bottom-nav-shown .mat-mdc-snack-bar-container {
  margin-bottom: calc(64px + var(--safe-bottom) + 8px);
  pointer-events: auto;
}

body.bottom-nav-shown .cdk-overlay-pane:has(> .mat-mdc-snack-bar-container) {
  pointer-events: none;
}
```

The first rule is as it stood. The second replaces
`body.bottom-nav-shown .mat-mdc-snack-bar-handset { pointer-events: none; }`.

- **It is keyed on the mark the lift is keyed on.** The lift is what
  stretches the pane over the bar, so the pane lets taps through wherever
  the lift applies: wherever the shell shows the bar, in either
  orientation.
- **It names the notice's own pane.** The container is the pane's direct
  child, so `:has(> .mat-mdc-snack-bar-container)` matches a notice's pane
  and no dialog's or menu's, which keep the CDK's `pointer-events: auto`.
  The selector is (0,3,1) against the CDK's `.cdk-overlay-pane` at (0,1,0).
- **The notice takes its taps back.** The container keeps
  `pointer-events: auto`, so *Undo* is pressed as before.
- **`:has()` is not avoided here.** 0197 moved the lift off a `:has()` that
  iOS 15's WebView before 15.4 would have dropped. 0203 corrected that
  premise: the App target deploys to 15.6, and Safari parses `:has()` from
  15.4. `styles.scss` already held one, on a dialog's wrapper. The lift
  stays on the class alone.

Read in Karma, whose window shows 748 by 413, over a 34px bottom inset,
with *Deleted Coffee* up:

| | Unmarked pane, wider than tall | A handset's pane, portrait |
|---|---|---|
| The pane | x 194 to 554, y 251 to 413 | x 0 to 748, y 251 to 413 |
| The container | x 202 to 546, y 259 to 307 | x 8 to 740, y 259 to 307 |
| The bar | y 315 to 413 | the same |
| The bar's parts under the pane | *Transactions*, *Add*, *Budgets* | all five |
| The pane's `pointer-events`, before and after | `auto`, then `none` | `none`, then `none` |
| The container's `pointer-events` | `auto` | `auto` |
| *Undo* | x 474 to 538, takes the tap | x 638 to 702, takes the tap |
| The bar's top under the notice | 8px | 8px |

### The lift is not touched

A notice stands 8px above the bar, as 0197 set it: the margin is the bar's
64px, the bottom inset and the gap. The four cases below that read the live
notice each read the gap at 8px.

### Over an open dialog, a notice stands clear of its action row

Added on 2026-12-29. A dialog as tall as its panel's cap ends in its action
row near the window's foot, where a notice stands, and on a phone the lift
above the bar puts the notice on that row: journey 245 of
[../e2e.md](../e2e.md) read the notice of a failed save at 692 to 740 down
a window 375 by 812, over the open form's *Cancel* at 671 to 711 and its
*Add Transaction* at 719 to 759, for its five seconds.

`NotificationService` now looks at every notice it raises while a dialog is
open (`standClearOfActions`), with an action or with *Close*:

- **The dialog is the topmost one still open.** One that is already
  closing, as a form is when its save lands and says so, lifts nothing.
- **The row is that dialog's last `mat-dialog-actions` with a box.** Where
  the notice in its own place would overlap the row, or end less than 8px
  above it, the notice's bottom margin is written so that it ends 8px above
  the row, over the dialog's content, as it stands 8px above the bar over a
  page's. A notice that would not reach the row stands where it did.
- **A press passes the pane to the row.** The margin is inside the notice's
  pane, as the lift above the bar is, so the lifted notice carries
  `notice-clear-of-actions` and `styles.scss` gives its pane
  `pointer-events: none` and the notice its own back, the two rules of the
  bar's pass-through keyed on the notice's class.
- **It follows the row.** One `ResizeObserver`, outside Angular, places the
  notice as it and the dialog are first laid out and whenever either
  changes size, and it is placed once more when it has opened, for a page
  that draws no frames. As the dialog starts to close the notice goes back
  to its own place.
- **A dialog that closes over another hands the notice on.** A
  confirmation closes over the form that asked it, and the notice, back in
  its own place, stood over the form's row. As the dialog it followed
  starts to close it looks again for the topmost dialog left open, is
  placed for that one at once and follows it from then on; with none left
  it stands in its own place.

The eight cases are in `src/app/core/services/notification.service.spec.ts`,
describe *NotificationService: a notice raised over an open dialog's action
row*, over Material's real dialog and snack bar and the app's stylesheet:
the 8px and a press at the middle of each of the row's buttons and of the
notice's own, off a phone and with the page marked `bottom-nav-shown`; the
same for a notice with an action; back to its own place as the dialog
closes; clear of the row of the dialog left open under the one that
closed, and in its own place once that has closed too; following a dialog
that grows; no lift from a dialog already closing; and no lift with none
open. Before the change the first failed
with
`from the notice's bottom to the action row's top, px: Expected -85.65625 to be close to 8, 0.`

### Where it is held

The seven unit cases are in
`src/app/shared/layout/main-layout/main-layout.component.spec.ts`, describe
*MainLayoutComponent, its real bottom nav under a notice on a phone*: the
real shell, its real bar and a notice on Material's real snack bar, raised
through `NotificationService.withAction` over a 34px bottom inset.

- **The pass-through, in both orientations.** *lets a tap on each of the
  bar's tabs and on Add reach it while a notice with an action stands above
  the bar on a portrait phone, where Material marks the notice's pane as a
  handset's, the notice's own Undo still taking one*, which is `7015ba0c`'s
  case under its own title, and its twin, *lets a tap on each of the bar's
  tabs and on Add reach it while a notice with an action stands above the
  bar in a window under 600px that is wider than it is tall, where Material
  leaves the notice's pane unmarked, the notice's own Undo still taking
  one*. They share one body, `expectTapsToReachTheBar`, and differ in one
  answer: `handsetPortrait`, the switch from which the describe's stand-in
  for `BreakpointObserver` answers Material's `Breakpoints.HandsetPortrait`.
  The shell's own breakpoints are answered from `breakpoint$`. Each case
  holds that the pane carries the handset's mark or does not, as its title
  says; that the bar stands 8px under the notice; that the pane lies over
  the centre of one of the bar's parts at least, so neither can pass with
  no pane to pass; that a tap at the centre of each of the four tabs and of
  *Add* reaches it; and that a tap at the centre of *Undo* presses it.
  Against the handset rule the twin failed with
  `a tap at the centre of nav.transactions, past the notice's pane, which holds the lift's margin over the bar; it lands on div.cdk-overlay-pane: Expected false to be true.`,
  and with the same line for `nav.add` and `nav.budgets`.
- **A long URL at 320px.** *keeps a notice that names a long URL, and its
  Undo, inside a 320px window: the URL breaks where a line ends, and a tap
  on Undo presses it*. The live notice's `.cdk-global-overlay-wrapper` is
  held to 320px and cuts what leaves it, as a window's edge does
  (`holdTo320`), with Verdana pinned
  ([testing.md](../testing.md#karma-serves-no-fonts)). The label computes
  `overflow-wrap: anywhere` and takes more than one line, the notice ends
  8px inside each edge, *Undo* stands wholly inside, the bar is 8px under
  the notice, and a tap at the centre of *Undo* presses it. Before the
  change it failed with
  `the label's overflow-wrap: Expected 'normal' to be 'anywhere'.` and
  `a tap at the centre of Undo, which lands on div.main-container.with-bottom-nav: Expected false to be true.`
  among others.
- **A short notice is as it stood.** *leaves a short notice in a 320px
  window as it stood: on one line, as wide as the window less its margins,
  8px above the bar*: the issue's *Deleted “Parking garage”* under the same
  hold. It passed before the change and passes after.
- **The two width rules, as written.** *declares one cap for a notice's
  container, the window less Material's two 8px margins, and one floor for
  its surface off a handset, 344px or that cap where the cap is less*,
  through `styleRules` and `expectOneRule`: one rule each, outside any
  media query, with the values the stylesheet spells. The CSSOM writes a
  sum back sorted, `calc(100vw - 16px)` as `calc(-16px + 100vw)`, so the
  case compares through `asWritten`, which sets a value on a detached
  element and reads it back.
- **The cap, in a window of its own width.** *caps a long-URL notice at the
  window less Material's two 8px margins in a window 320px wide, read in a
  window of that width: the notice and its Undo end inside it*: a handset's
  pane in a window of 320 by 568. The cap computes 304px and the surface's
  floor Material's own 0px, the container stands at 8 to 312, and *Undo*
  ends no further right than 312.
- **The floor, in three windows.** *lowers the 344px floor of a notice's
  surface to the window less its margins only in a window under 360px, off
  a handset, read in windows 340px, 360px and 568px wide*: an unmarked pane,
  by the switch. At 340px the floor computes 324px and the short notice
  stands at 8 to 332; at 360px, 344px and 8 to 352; at 568px, 344px under a
  cap of 552px, with the notice 344px wide in the window's middle, at 112
  to 456.

**A window of the rule's own width.** `vw` reads Karma's 756px window, so
neither the cap nor the floor can act on the live notice there, and a rule
pinned by its text does not show that the floor's selector outranks
Material's. `inOwnWindow`, in the spec, builds an inline frame in standards
mode and gives it every rule of the page's stylesheets, in their order, and
a copy of the notice's overlay container. Material's rules for the notice
are among them, and are in the page only while a notice is up. A case sizes
the frame, and `vw`, a computed style and a box then read that width
through the whole cascade. Font faces are left out of the copy, so the
frame asks the server for none, and the copy's words take the pinned face.
The test page's own `body { overflow-y: scroll; }`
([0234](0234-the-test-page-holds-no-html-reporter-and-keeps-the-one-rule-its-stylesheet-gave.md))
is taken off the frame's body: its 8px scrollbar took the first run's 320px
window to 312px shown, and the container read 8 to 304 there.

The file ran 55 of 55 after the change, where it had held 49 cases. The
four other unit specs that raise a real notice under the global sheet,
`notification.service.spec.ts`, `pending-delete.service.spec.ts`,
`no-motion.spec.ts` and `transaction-list.component.spec.ts`, ran 420 of
420.

**On the emulators.**
`src/app/features/transactions/delete-undo.smoke.spec.ts`, *keeps the
notice for a deleted row named by a long URL, and its Undo, inside a 320px
window on a phone's page, where a tap where Undo stands brings the row
back*. The case seeds a row whose description is a long URL, opens
`/transactions?showAll=true` in the real shell with the bottom bar shown,
and deletes the row by the keyboard through the real confirm. With the
notice's overlay wrapper held to 320px, as the unit case holds it, the
label takes more than one line, the notice and its *Undo* end inside the
wrapper, and the element at *Undo*'s centre is *Undo*. The row's document
is still in the emulator while the notice stands, a click where that tap
landed brings the row back to the list, and the document is still there
once the waiting delete has been flushed. With `overflow-wrap: normal` put
back on the label it failed with
`the notice's right edge, inside the window's: Expected 415.734375 to be less than or equal 320.`
and
`a tap at the centre of Undo, which lands on div.main-container.with-bottom-nav: Expected false to be true.`
The file ran 10 of 10, where it had held 9.

## What was rejected

- **A rule under a 360px media query for the floor**, as the plan first had
  it. It would give way at the same width. Below it, a query that dropped
  the floor would leave a short notice as wide as its words, where `min()`
  keeps the surface as wide as the window less its margins, as a handset's
  is.
- **`min-width: 0` on the label.** Material already gives a simple notice's
  label `overflow: auto`
  (`.mat-mdc-simple-snack-bar .mat-mdc-snack-bar-label`), under which a
  flex item's automatic minimum width is zero. The declaration would have
  changed nothing.
- **Keeping the pass-through on Material's handset class.** Material sets
  the class from its own query, `Breakpoints.HandsetPortrait`, and the
  shell shows the bar from the app's, `APP_BREAKPOINTS.mobile`. A rule on
  the class answers where Material's query does, in portrait alone, and
  would move with a release that changed the query or the class. The lift
  is keyed on the shell's mark, and the pane it stretches over the bar is
  the notice's own, so the pass-through is keyed on both.
- **Breaking long words only in the Undo notice.** Every notice ends in a
  button: `NotificationService` opens `success`, `info` and `error` with
  *Close*, and some of their words are the reader's own, a household
  member's name in *{{name}} was removed from the household.* for one. The
  Undo notice also has no class of its own to key on: `withAction` opens it
  with `panelClass: 'snackbar-info'`, as `info` does.

## Consequences

- **At 320px a notice that names the long URL ends inside the window.** In
  the pinned face its container stands at 8 to 312 and its *Undo* at 240 to
  304, where they ran to 328 and to 414.2, and a tap at the centre of
  *Undo* presses it.
- **A long notice is taller.** The long URL took three lines and 88px
  before, and takes four lines and 108px at 320px. A URL now breaks where a
  line ends, inside a word. The room a phone page gains at its end while a
  notice with an action is up follows the notice's height
  ([0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)),
  so it grows with it.
- **A short notice is as it was**: one line, 48px tall, 8 to 312 at 320px,
  its *Undo* at 240 to 304.
- **Every notice breaks a long word**, with *Undo* or with *Close*, on a
  phone and off it.
- **In a window under 360px that Material does not mark as a handset's, a
  notice is the window less its margins**, not 344px: 8 to 332 at 340px,
  where it stood at 8 to 352.
- **From a 360px window up, off a handset, the floor is Material's again.**
  At 568 by 320 a short notice is still 344px wide in the window's middle.
- **Wherever the shell shows the bar, each of its four links and *Add*
  takes a tap under a standing notice**, and the notice's own button still
  takes one. The pass-through and the lift now turn on one mark, the
  shell's.
- **The pass-through no longer reads Material's handset class.** The floor
  rule still names it, to leave Material's own rule for a handset standing.

## Departures from the issue and the plan

- **Two cases more than the plan's pin, read in a window of the rule's own
  width.** The plan pinned the cap and the floor by their text, since
  Karma's window cannot show them by geometry. A pinned text does not show
  which rule wins, so the cap and the floor are also read by computed style
  and by box in an inline frame of the rule's width.
- **The held wrapper also cuts what leaves it** (`overflow: hidden`), which
  the plan did not ask for. Without it a tap at the centre of *Undo* would
  reach *Undo* at x 382 of Karma's 748px window whatever the stylesheet
  says. With it the tap is red before the change and green after.
- **The floor is a `min()` on a selector that leaves a handset's pane out,
  not a rule under a 360px query.** The issue asked for the break and the
  cap alone; the plan added the floor, under a query. *What was rejected*
  gives the reason. The handset's pane is left out because that floor is
  Material's own to set, and because under the held wrapper, where `vw`
  reads Karma's window, the rule would floor a handset's surface at 344px.
- **The portrait case moved into a shared body.** The plan left it as it
  stood and wrote a twin beside it. Both now run `expectTapsToReachTheBar`,
  so they differ only in the stand-in's answer and in the mark expected on
  the pane. The portrait case keeps its title and everything it held, and
  both gained one precondition: the pane lies over the centre of one of the
  bar's parts at least.
- **The stand-in's switch serves the floor case too.** The plan gave the
  switch to the twin. The floor case, written with the width cases in
  `c8360e04`, first took the handset's mark off its copy of the pane; it
  now takes an unmarked pane from the switch, as Material would leave it.
- **The short notice is the issue's**, *Deleted “Parking garage”*, so the
  case holds the issue's own short reading, 8 to 312 with *Undo* at 240 to
  304. The two pass-through cases keep *Deleted Coffee*.
- **Four lines, not three.** The plan expected a long notice's words to
  take three lines on the narrowest phone. In the pinned face the long URL
  took three before the change and takes four after.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 166](../e2e.md#166-a-long-notice)), in English, on
the audit seed's long-URL row, deleted by the keyboard through its
confirm. The first was read with the pane in view at text size 1 and in
the landscape window, and out of view at *Extra large*. The second, of
the final code tree, `ce4690c5`, was read out of view, each key given
3 s before its reading.

**At 320 by 640 and text size 1**, in both readings: the notice's pane
carries `mat-mdc-snack-bar-handset` and computes `pointer-events: none`;
the notice stands at x 8 to 312, 304px wide, and y 440 to 568, its words
at x 12 to 240 on five lines; *Undo* stands at x 240 to 304 and y 484 to
524, and a hit test at its centre answers *Undo*; the bar's top is at
576, so the lift is 8px. A real tap on *Undo* brought the row back each
time, the list's count from 148 to 149 in the first.

**At *Extra large***, the root font 20.8px, read once and out of view:
the notice at x 8 to 312 and y 384 to 568, its words on six lines; *Undo*
at x 238.1 to 304 and y 456 to 496, answering its hit test; the lift
8px; and a real tap on *Undo* bringing the row back, the rows listed
from 49 to 50.

**At 568 by 320**, where the CDK's `HandsetPortrait` does not match and
the bar shows: the pane is a plain `cdk-overlay-pane`, without the
handset class, and computes `pointer-events: none`, its container
`auto`. In the first reading, under the notice for the seeded row
*Parking garage*, the pane stood at x 104 to 464 and y 192 to 320, over
the bar's middle, and the notice at x 112 to 456 and y 200 to 248, 344px
wide; the bar's top was at 256 and the lift 8px; a hit test at the
centre of *Dashboard*, *Transactions*, *Add*, *Budgets*, *Reports* and
*Undo* answered each itself, and a real tap on *Budgets* under the
standing notice landed on `/budgets`. In the second, under the long-URL
row's notice, the pane stood at x 0 to 568 and y 172 to 320, and the
notice at x 8 to 560 and y 180 to 248, 552px wide, the window less its
two 8px margins, its words on two lines; *Undo* stood at x 488 to 552
and y 194 to 234; the lift was 8px; the five bar items and *Undo* each
answered a hit test; and a real tap on *Undo* brought the row back, a
tap the first reading had not made.

The run met one defect, and not in the notice: the confirm that deletes
the long-URL row scrolled sideways at 320px. It is
[0244](0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)'s
to record, and was fixed on this branch.

Not read: a notice in ja or in tc; a window under 360px that is no
portrait handset's, where the floor gives way; *Extra large* a second
time, or in the landscape window; WebKit; and a device.

## Known gaps

- **What the specs do not read, and the browser run did.** No spec reads
  a notice at text size 1.3 or in the app's own face, and no unit case
  one raised by a real delete: the emulator case raises its notice by a
  real keyboard delete through the real confirm, at text size 1 in the
  pinned face. And no spec reads a real window of 568 by 320: the twin's
  window is Karma's own, 748 by 413, with the stand-in answering as a
  window under 600px that is wider than tall would. The issue reasoned
  that defect from the code. Journey 166 of [../e2e.md](../e2e.md) read
  each of them (*What the browser runs found*): the long notice at text
  size 1 and at *Extra large* in a window of 320 by 640, and in a window
  of 568 by 320 the pane, the hit tests, and real taps on the bar and on
  *Undo*.
- **A notice in ja or tc has been read by no spec and no browser.**
  Journey 166 ran in English.
- **The emulator case's phone is a breakpoint and a held width, not a
  window.** A stand-in for the CDK's `MediaMatcher` answers as a 320px
  window would, so the shell shows its bar and Material marks the notice's
  pane as a handset's, and the notice's overlay wrapper is held to 320px;
  Karma's window stays 756 by 413. `vw` reads Karma's window there as in
  the unit cases, so the case shows the break and the tap, and neither the
  cap nor the floor. Its words are the English catalog's, laid through the
  real `TranslationService` since the run serves no catalog, in the pinned
  face.
- **A long notice takes more of a short window.** Four lines and 108px at
  320px in the pinned face, and more for longer words: in the app's own
  face journey 166 read the long-URL notice on five lines and 128px at
  text size 1, and on six lines and 184px at *Extra large*. Material
  stops the label at half the window's height and scrolls it from there
  (`max-height: 50vh; overflow: auto`); no case reads a notice that long.
- **`100vw` counts a classic scrollbar.** Where a document itself scrolls,
  the cap is that much looser than the window, and what then holds the
  notice is the breaking label inside the pane's own `max-width: 100%`: the
  frame's first run, with the test page's scrollbar still on its body, read
  the container at 8 to 304 in the 312px shown. The app's document does not
  scroll (`html, body { height: 100%; }`; the shell's `.main-container`
  scrolls), so in the app the cap is exact. An unmarked pane in a window
  under 360px whose document did scroll would put the notice's end margin
  under the scrollbar; nothing in the app reaches that.
- **The 344px is Material's figure, copied.** Material writes it in its
  component's sheet with no token to read. The app's rule outranks
  Material's, so a release that changed the floor would leave the old one
  standing off a handset, and the floor case would still pass.
- **The rules name Material's and the CDK's classes**, and the pass-through
  rests on the container being the pane's direct child. A release that
  renamed one or put an element between them would undo a rule without a
  word from the stylesheet. The cases raise Material's real notice and find
  it by the same names, so a rename fails them, and a pane that stopped
  matching would take the twin's taps again.
- **A browser that does not parse `:has()` gets the lift and no
  pass-through**: it drops the second rule whole, and the pane covers the
  bar under a notice as it did before `bf4ae10c`.
- **Off the phone the pane takes taps, as before.** Without
  `bottom-nav-shown` the notice's pane keeps the CDK's
  `pointer-events: auto` over the notice and Material's 8px margin around
  it. No case reads that.
- **The floor's giving way is read in the frame alone.** A window under
  360px that is no portrait handset's, 340 by 300 for one, is no phone's
  window, and no browser has read a notice in one: journey 166's two
  windows were a portrait handset's, 320 by 640, and one 568px wide.
- **The frame reads widths, not taps.** It holds a copy of the notice's
  overlay container and no shell, so nothing in it has a bar to reach.
- **The runner's face has not read these cases.** The long-URL case holds
  more than one line and no width of its words. The short case holds one
  line, with 27px to spare in Verdana: its words are 177.1px of a 204px
  line. The first run on the Linux runner is the reading of it.
- **The lift over a dialog's action row has been read in no browser, and
  at no phone's width.** Its cases stand in Karma's window, 748 by 413,
  with a dialog of their own; the transaction form at 375 by 812 is the
  second browser run's to read. *2026-12-29:* that run read it, journey
  245's step 9, in a hidden pane without frames: 8px between the notice
  and the row, in light and dark, and each button answering a hit test.
  One dialog closing over another was read by a later run of that day, on the
  tree at `131095cc`, at 375 by 812 in light and dark: the notice 8px above
  the action row of the form left open once the confirmation over it closed.
  A dialog that keeps its buttons outside a
  `mat-dialog-actions` is not looked at, a notice already up when a dialog
  opens is left where it is, under that dialog, and a row that moves with
  neither the dialog nor the notice changing size is not followed. The
  lifted notice stands over the dialog's content, with its *Close*, for
  its length.

*2026-12-31:* a notice already up when a dialog opens is no longer left under
it. It is stacked over the dialog and lifted 8px above its action row, as one
raised over it is, wherever the dialog has a `mat-dialog-actions` and a
`mat-dialog-content`; and while a notice is lifted the content has room at its
end, so what the notice stands over can be scrolled clear
([0332](0332-a-notice-already-up-comes-over-the-dialog-that-opens-and-the-dialog-makes-room-for-it-every-page-has-room-under-a-notice-with-an-action-and-undo-over-a-row-already-gone-says-it-came-too-late.md)).
A dialog that keeps its buttons outside a `mat-dialog-actions` is still not
looked at, and a row that moves with neither the dialog nor the notice
changing size is still not followed.
