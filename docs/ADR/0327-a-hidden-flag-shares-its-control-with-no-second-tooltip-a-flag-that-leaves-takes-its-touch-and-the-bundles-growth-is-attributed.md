# 327. A hidden flag shares its control with no second tooltip, a flag that leaves takes its touch, and the bundle's growth is attributed

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #695

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../receipt-import.md](../receipt-import.md) and
[../performance.md](../performance.md).

Five small debts of #695, from the flags of
[0288](0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)
and the grades of
[0285](0285-the-parsers-harness-grades-with-the-device-lanes-own-module-and-one-mixed-set-is-pinned.md).
The gate's fourteenth rule now fails a hidden flag that shares its control
with a second tooltip. The directive that opens a flag forgets a touch when
the flag it landed on leaves. The form's position case reads that the type's
sentence stays open while the form scrolls, and not only where it stands. A
constant is read from the one file that declares it. And what grew the initial
bundle past its warning is read.

Narrows two gaps of 0288: the shapes that pass the fourteenth rule, of which
the second tooltip is one no more, and the open sentence no case had scrolled.

Narrows a gap of 0285: the bundle still stands over its warning, and what the
growth is made of is now known.

## Context

- **One tooltip to a control.** `appOpenFlagTooltip` opens the first
  MatTooltip its query finds in the control, at any depth. A control with two
  flags, or a flag beside another element's tooltip, opens one sentence for
  the keyboard and leaves the other shut. 0288 listed the shape as one its
  gate did not count.
- **A touch start outlived its flag.** The directive keeps when a touch landed
  on the flag, and prevents the lift of one held long enough. A flag that left
  under the finger kept that time for the flag that came back. No browser can
  lift on the new icon without a start of its own, so nobody met it.
- **A case that read a place.** The form's type sentence opens under its
  toggle because Material closes a tooltip its scroll container clips. The
  case that held it read where the sentence stood as it opened, and with one
  of its two edges about 12px from the window's foot it could have failed for
  a short window.
- **A second way in.** `receipt-consolidation.ts` exported
  `REVIEW_AMOUNT_CONFIDENCE` again after 0285 moved it, so that five specs
  could keep their import.
- **An overrun nobody had read.** The initial bundle passed its 2,442,000-byte
  warning before 0285, which recorded the figure and left the cause.

## Decision

### The gate counts the tooltips of a control

`scanSecondTooltips` in `scripts/check-icon-labels.mjs` fails a hidden flag
whose innermost control holds another tooltip at any depth, another flag's or
any element's, bound or literal, before it or after it. It fails whether the
control opens the flag or not. A tooltip in a control nested in the flag's own
counts, since the directive's query finds it; one in a control around the
flag's own does not.

**Two that never show together are one to the control.** Tooltips in the arms
of one `@if` or `@switch` pass. Two in `@if` blocks of their own do not, as
both can show.

The finding names the flag, the control and the other tooltip's line, and says
what to do: put both reasons in the flag's sentence, move the other tooltip
out, or put the two in arms of one block. The run prints *Checked the same 6
hidden tooltip icon(s) for a second tooltip in their control: 0 of them stand
beside one.* The app had none.

**A missing or a bound `aria-hidden` stays the limit 0288 pinned.** A tooltip
icon inside a control with no `aria-hidden` attribute, which `MatIcon` hides
at run time, still passes every rule, and so does a bound one. 0288 turned the
wider rule down, its self-test holds both as limits, and neither moved.

### A flag that leaves takes the touch with it

The directive's effect runs when the flag arrives, leaves or is another one,
and drops the kept start each time. That covers a flag replaced by another in
one render as well as one that left and came back.

### The form's case scrolls under the open sentence

The case opens the type's sentence with room on both sides, scrolls the toggle
to 8px from the scroll area's top edge, waits 300 ms and reads that the
sentence is still open, inside what shows of the area, and under the toggle.
Its room is asserted first, so a window too short for it reads as a failed
precondition. With the sentence asked for above, Material closes it as the
scroll clips it, and the case fails on *still open after the scroll*.

### One home for the grade

`receipt-consolidation.ts` imports `REVIEW_AMOUNT_CONFIDENCE` from
`src/app/models/import-history.model.ts` and exports it no more. The five
specs read it there.

### The bundle is attributed and the warning stays

| Read | Initial total | Over the 2,442,000 |
|---|---|---|
| `0acee073`, where the growth was read | 2,571,554 bytes | 129,554 |
| `c413600e`, the last code read | 2,575,593 bytes | 133,593 |

Against `ef8f7e73`, the last tree read under the warning, the first of the two
is 129,801 bytes larger. Two builds of that older tree part the growth: 70,614
bytes came with newer packages, most of them in Material's chips, Firebase
Auth and `chart.js`, and 59,187 with the app's own source, spread over many
files. [../performance.md](../performance.md) has it by input.

The warning is not moved. The rule there moves it in the commit that moves the
number and says what bought the space, and none of this space was bought.

### Where it is held

- The gate's self-test, 626 checks, seven of them for the second tooltip: a
  lone flag, two flags, a flag beside another element's tooltip, a nested
  control, arms that never show together, a control with no hidden flag, and
  the limits. CI runs it as `npm run icon-labels:check`.
- `open-flag-tooltip.directive.spec.ts`, 28 cases, the two new ones under *under
  a finger held on the flag*: *keeps no touch start once its flag left: a lift
  on the flag that comes back, no touch having landed on it, keeps its
  default* and *keeps no touch start for a flag that takes the place of the
  one touched, in one render: a lift on the second keeps its default*.
- `transaction-form.component.spec.ts`: *stays open and inside the form's
  scroll area as the toggle scrolls up to its top edge: Material closes an
  open tooltip that its scroll container comes to clip*.

A second tooltip put into the review card's currency button made the gate's
run fail, and was taken out again. The two touch cases were each seen to fail
first, the second with the clear moved to where a leaving flag alone reaches
it.

## What was rejected

- **Failing every control with two tooltips.** With no hidden flag in it
  nothing is left shut by the directive. The rule is about the flag.
- **Failing arms that never show together.** The app's own controls may say
  one reason or another in one place.
- **Moving the warning to the figure.** It would hide the next overrun under
  this one.
- **Waiting 300 ms where the sentence opens.** Built first. Material closes a
  tooltip when a clip is reported, and nothing is reported of one that does
  not move, so the wait passed for a clipped sentence too.

## Consequences

- A control that needs two sentences says them in one tooltip.
- A production build still prints the budget warning, and completes.

## Known gaps

- **A second tooltip that a repeat stamps is not counted.** An `@for` around
  one flag is one tag to the gate, and two flags in the arms of an `@if`
  inside an `@for` read as never together though different items can draw
  both. The self-test holds the first shape as a limit; no case holds the
  second.
- **A tooltip on the control itself is not counted.** It is no part of what
  the directive's query reads in the control.
- **The touch cases use events made in the spec.** No browser of the lanes
  reaches the shape.
- **The rest of what 0288 lists stands**: a flag stamped from a template
  outside its control, the readings with a real finger, and the sentence that
  covers the line above its control.
- **What the 4,039 bytes between the two readings are made of was not read.**
  All of them are JavaScript.
- **The code that followed `c413600e` on this branch was not measured.**
- **Of Firebase Auth's share, what is the package's change and what the
  builder's was not told apart**, nor which code of `chart.js` the newer
  builder keeps.
- **The bundle is over its warning**, 124,407 bytes under the error.
