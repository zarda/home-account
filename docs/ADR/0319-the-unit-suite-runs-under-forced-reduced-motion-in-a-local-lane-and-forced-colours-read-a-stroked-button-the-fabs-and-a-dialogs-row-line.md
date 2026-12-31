# 319. The unit suite runs under forced reduced motion in a local lane, and forced colours read a stroked button, the FABs and a dialog's row line

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #621, #673

Reference documentation lives in [../testing.md](../testing.md) and
[../accessibility.md](../accessibility.md).

The unit suite had never run on a page that answers
`(prefers-reduced-motion: reduce)`, so a machine with Reduce Motion on
could fail it, and the forced-colours lane had not read a stroked button
at rest, the two FABs or the line over a dialog's buttons. This change
adds `npm run test:reduced-motion`, a local lane that runs every unit
spec under the forced media feature and is green, and three cases to the
forced-colours lane. No screen of the app changes, and no product
stylesheet: each forced-colours reading found the boundary already drawn.

Closes a gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
the whole unit suite has run under forced reduced motion, and the run is
green.

Closes two gaps of
[0247](0247-a-filled-buttons-boundary-in-forced-colours.md):
a resting stroked button's lines are recorded, and the FAB and the mini
FAB are read at rest.

Closes a gap of
[0250](0250-a-dialogs-actions-share-one-look-and-one-row.md):
the forced-colours lane reads a dialog's row line.

Narrows a gap of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
the FAB and the mini FAB are read in forced colours; the lane is still
read on one Mac, by a run CI never makes.

## Context

- **The app's rule.** Under `(prefers-reduced-motion: reduce)`, and under
  its own `reduced-motion` class, `styles.scss` gives every element
  `transition-duration: 0.01ms !important`. A property with no transition
  of its own then has one: a width, a padding or a font size set by a
  spec is read, in the same task, at the value it had before, and reaches
  the new one a frame later.
- **What the first run held.** `ChromeHeadless` started with
  `--force-prefers-reduced-motion` ran the 16,325 unit cases and failed
  378 of them, in layout, colour and focus specs alike: a phone rule's
  padding read at the desktop's, a root font size read at 16px after the
  text size was set, a grid read at the width before its container
  narrowed. 0205 expected eighteen to twenty-three.
- **What the forced-colours lane had not read.** 0247 held a stroked
  button's border and held its outline to its twin's, with no value
  recorded; 0247 and 0201 left the FAB and the mini FAB unread; 0250 left
  a dialog's row line unread.

## Decision

### `test:reduced-motion` runs the whole unit suite, locally

`karma.reduced-motion.conf.cjs` is `karma.forced-colors.conf.cjs` with one
launcher changed: `ChromeHeadlessReducedMotion`, ChromeHeadless started
with `--force-prefers-reduced-motion`, which turns the feature on for
`matchMedia` and for every `@media` rule. `npm run test:reduced-motion`
runs it with `test:ci`'s two excludes and no coverage. It is a local
lane, like `test:forced-colors`: CI's page answers `no-preference`.

### The test page ends a transition at once under the query

`core/services/testing/test-page.scss`, which only the test target's
`styles` lists and which comes after `styles.scss`, holds one more rule:
under `(prefers-reduced-motion: reduce)`, every element, and every
element under the `reduced-motion` class, has
`transition-duration: 0s !important`. It wins the tie with the app's
0.01ms by coming last, so a computed read follows the change that caused
it in the same task. The class is named too because the real
`AccessibilityService` stamps it on `<html>` when the page answers the
query, which brought the app's rule back at a higher specificity in every
spec that builds the service: with the element rule alone 74 cases still
failed, with both, 20.

On a page that answers `no-preference` the rule applies to nothing, so
`test:ci` and CI read the app's stylesheet as before.

### A case that reads motion while it runs is pending there

The 20 left each read a transition or an animation in flight, or the
smooth scroll the app asks for where motion is not reduced. One answers
the query itself: `transaction-preview-table.component.spec.ts`'s
*scrolls the first unfilled row into view, smoothly where motion is not
reduced* stands in for `matchMedia`, as its twin for reduced motion
already did. The other 19 call `needsMotion()`
(`core/services/testing/no-motion.ts`) first, which marks the case
pending, with the reason, on a page that answers the query and does
nothing on any other. A twentieth joined them on 2026-12-29:
`header.component.spec.ts`'s *opens the tooltip below its button under the
app's reduced-motion class, whose 0.01ms slide still comes to rest* ran
under the lane and passed hollow, the test page's `0s` standing where the
0.01ms it names should be. It now asserts a duration above 0 and calls the
helper, so it is pending in the lane and nowhere else:

| Spec | Cases |
|---|---|
| `header.component.spec.ts`, the returning header's tooltip and its slide | 11 |
| `painted-contrast.spec.ts`, a colour read while a transition runs | 4 |
| `transaction-list.component.spec.ts`, the two-second flash | 2 |
| `axe.spec.ts`, the harness's settling of motion | 2 |
| `period-selector.overflow.spec.ts`, Material's tick widening | 1 |

### The run

On this Mac: 16,309 passed, 22 skipped (the 19 and the three the suite
already skips), none failed, in 2 min 28 s and 2 min 6 s of the browser's
count and 189 s and 163 s of wall time, over two runs. The page guard
named no spec.

On 2026-12-29, with the twentieth case pending: 16,328 passed, 23 skipped
(the 20 and the same three), none failed, in 2 min 28 s of the browser's
count and 179 s of wall time; `test:ci` on the same tree ran 16,348 with 3
skipped. The page guard named no spec.

### Forced colours read three more things

`focus-indicator.forced-colors.spec.ts` gains three cases, and the lane
holds three files and eighteen cases:

- *draws a resting stroked button one line, its border on every side, in
  one colour off the surface it stands on, its words off that surface
  too.* Read on this Mac's forced palette: a 1px solid border in
  `rgb(255, 255, 255)` on a surface of `rgb(18, 18, 18)`, and no outline
  at rest. One line, not two.
- *draws a resting FAB and mini FAB, and the page's own Add, a boundary
  off the surface around it, the glyph off the face under it.* The
  boundary is neither an outline nor a border of the button: it is the
  transparent 1px border Material lays over the face on `::before`, which
  forced colours paint, `rgb(255, 255, 255)` on all four sides round a
  face of `rgb(107, 107, 107)`. The transactions page's Add, a FAB sized
  to 48px by three utilities, reads the same.
- *draws the line over a dialog's row of buttons: solid, a pixel or more,
  in a colour off the dialog's surface*, through a dialog opened by
  `MatDialog`: 1px solid `rgb(255, 255, 255)` over `rgb(18, 18, 18)`.

All three were green on the stylesheets as they stood, so nothing in the
product changed.

### Where it is held

`test-page.spec.ts`: *ends a transition at once on a machine that asks
for reduced motion, after the 0.01ms the app gives every element there*,
which reads both rules from the CSSOM in sheet order, so it holds on
CI's page too, and a width in the task that set it. `no-motion.spec.ts`:
*marks the case pending, with why, on a page that asks for reduced
motion* and *lets the case run on a page that does not*.

## What was rejected

- **`settleAnimations` after each change, spec by spec.** It is what
  `profile-settings.overflow.spec.ts` does for one read; 378 cases in
  about a hundred files would each need it, and the next spec written on
  a machine that answers `no-preference` would not have it.
- **`transition-duration: 0s` in the app.** No `transitionend` is
  dispatched for a transition that never starts, and the header's
  returning tooltip waits for one; 0.01ms is there so the event comes.
- **The lane in CI.** A second full unit run a push, for a setting the
  first page does not answer; 0201 and 0247 kept the forced-colours lane
  local for the same reason.
- **Failing the 20.** A lane that is red by design is read by nobody.
- **Taking the query's rules out of the CSSOM for the 20**, so they run
  as on a page that answers `no-preference`. Six component
  stylesheets hold a rule under the query, added as each component first
  renders; a helper would have to follow them.
- **A product rule for the FAB.** The reading found Material's boundary.

## Departures

- **The plan asked that a spec which asserts motion pin `no-preference`
  through an existing helper, or be reported.** No helper could pin a
  media feature; one case stands in for `matchMedia`, and 19 are pending
  under the lane through a new helper, `needsMotion` (20 since
  2026-12-29).
- **The lane does not read the app's 0.01ms.** Under it a transition ends
  at once, so the one frame the app's rule holds a value back is not
  exercised by any unit case in this lane.
- **The three forced-colours cases were green when written**, on
  stylesheets that already drew each boundary. The FAB case failed once,
  for looking for the boundary on the button and not on its `::before`.

## Consequences

- `npm run test:reduced-motion` is a second full unit run, about three
  minutes here, made by hand.
- A machine with Reduce Motion on runs `test:ci` on the same page as the
  lane: green, with 20 more cases pending.
- A new case that reads motion while it runs calls `needsMotion()`
  first, or fails under the lane.
- The test page's stylesheet holds two rules.

## Known gaps

- **20 cases do not run where motion is reduced**, the table above. What
  they hold is read on CI's page alone.
- **The app's one-frame hold is unread in the lane**, as *Departures*
  says. `header.component.spec.ts` reads the 0.01ms slide under the
  `reduced-motion` class on CI's page.
- **An animation is left as the app sets it**, 0.01ms: the test page's
  rule ends transitions only. No case failed for one.
- **Both lanes run on one Mac**, in one forced palette, and never in CI.
  `--force-prefers-reduced-motion` was read in ChromeHeadless 159 on
  macOS alone.
- **The emulator lane and the date lane were not run under forced
  reduced motion.**
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  both ran once by hand, and the emulator date lane with them, every case
  green.*
- **A card, a tonal surface and a disabled button** are not read in
  forced colours, and no journey reads forced colours in a browser.
  *Narrowed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  a card is read, in five shapes and in the six that draw a border of their
  own.*

*2026-12-31:* the forced-colours lane holds four files and thirty-one cases.
The new one, `card-shape.forced-colors.spec.ts`, found the first boundary this
lane read that the product had to change: six cards drew two lines, and draw
one now
([0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md)).

*2026-12-31:* the test page's `0s` hid a fault from this lane. A lifted notice
was read back at its old margin under the app's 0.01ms and fell onto a
dialog's buttons as the window changed height; it was found in a browser, and
the lane could not have failed for it
([0338](0338-a-notice-is-placed-against-a-dialog-as-it-will-stand-once-opened-the-room-under-it-outranks-the-dialogs-own-padding-the-setup-choice-keeps-its-colour-beside-the-side-navigation-and-a-change-that-rounds-to-nothing-reads-no-change.md)).
Four cases of `notification.service.spec.ts` put the 0.01ms back, by a rule
that outranks the test page's, and run in this lane as in `test:ci`. That
narrows the gap on the one-frame hold: it is read where a notice is placed.
Any other code that sets a property and reads it back in the same task is
still unread under reduced motion.
