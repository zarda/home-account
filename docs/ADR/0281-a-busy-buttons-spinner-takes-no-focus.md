# 281. A busy button's spinner takes no focus

**Status:** Accepted · **Date:** 2026-12-25 · **Issues:** #621

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../testing.md](../testing.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md) and
[../e2e.md](../e2e.md).

Fourteen buttons draw a spinner inside themselves while they wait. Material
gives the spinner a `tabindex`, so each of them held something that takes
focus inside a control, which axe's `nested-interactive` fails, and no axe
pass read any of them busy. Now every spinner inside a control gives that
attribute up, the shared spinner included, and the nine controls that did
not say they were busy say so. Each has a case that audits it while it
waits, and `icon-labels:check` gains a thirteenth rule that keeps the next
one honest. How a busy button looks does not change. The finding is a
criterion of #621, a row of tracker #622.

Closes a gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
a busy button that failed `nested-interactive`, on fourteen buttons, with
no sweep that read one.

Applies the fix
[0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)
made for the stale line's *Refresh*, and
[0145](0145-a-class-found-by-reading-becomes-a-gate.md), a class found by
reading becoming a gate.

Adds a rule to the gate that
[0200](0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)
left with twelve, and keeps
[0151](0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)'s
`aria-busy` and its names for a button whose words a spinner replaces.

## Context

Angular Material writes `tabindex="-1"` on the host of every
`mat-progress-spinner`, and `mat-spinner` is that component by another tag.
A `tabindex` of any value makes an element focusable. A button's children
are presentational: a screen reader reads the button, not what stands in
it. So a focusable element inside one is a thing a reader's focus can reach
and nothing will name. axe files it as `nested-interactive`, and an
`aria-hidden` on the spinner does not excuse it.

0205 counted fourteen buttons: sign-in; three on the AI settings page; the
feedback dialog's; the camera's; two in the transaction form; the import
wizard's; the budget form's; the household goal, budget and contribution
dialogs'; and the export dialog's. Two more controls hold the shared
`LoadingSpinnerComponent`: the transaction form's receipt preview button
and the `/data` page's import dropzone, a `role="button"`.

The state lasts as long as a save, so no audit met it. `/login`'s full pass
left its own out and said so.

## Decision

### The spinner gives up the attribute

Each of the fourteen binds `[attr.tabindex]="null"`, which takes Material's
attribute off, as `stale-line.component.ts` has done since 0252. The shared
spinner binds it once in its own template, for every place it stands. A
literal `tabindex` leaves an attribute on, and `[tabindex]` sets the
property, which writes it back.

### Every busy control says so

Nine of the sixteen controls carried no `aria-busy`: sign-in, the form's
locate button and its receipt preview button, *Import*, *Save* in the three
household dialogs, *Export* and the dropzone. All bind it to their busy
signal now. What each is called while it waits, and which of
them are disabled while they do, is as it was.

### A button that stays enabled draws its spinner in its label's colour

Three of the buttons are not disabled while they wait, so that focus
stays on them: the transaction form's submit, the budget form's and the
feedback dialog's *Send*. They are filled primary buttons, and Material's
arc is the primary colour, so the arc could not be seen on them. Each
component's stylesheet gives its arc `currentColor`, the shape *Export*'s
spinner already had, so it follows the label in light and in dark. The
buttons that are disabled while they wait keep Material's arc, which
stands on the disabled fill.

### No busy-button component

One component for all of them was considered. A spinner's styles must be
the using component's own ([../ui-overflow.md](../ui-overflow.md)), and the
buttons differ in what they show while they wait: some keep their words,
some change them, some show the spinner alone. The gate gives what the
component would have: a fifteenth button cannot forget.

### One rule is audited, not the whole pass

`nestedInteractiveFindings(control)`, in
`src/app/core/services/testing/axe.ts`, runs `nested-interactive` alone
over one control, beside the pass that runs contrast alone, and
`expectNoNestedInteractive` asserts it. axe's rule judges a progressbar as
well as a button, so a run could pass on the spinner without the button
having been judged. It throws when axe never judged the control itself.
A whole pass on each control in both schemes would have cost the lane
minutes for the same verdict.

`expectBusyControl(control, name, label)`, in `busy-control.ts` beside it,
is what each surface's case calls. It reads a progressbar with no
`tabindex`, `aria-busy="true"`, the accessible name and that one rule.

### Two whole passes read a busy state

`/login`'s full pass gains a third state, *while signing in*. And the
emulator suite sweeps one dialog whole while it works: the transaction form
with its save held.

### A thirteenth rule in the icon-labels gate

`scripts/check-icon-labels.mjs` fails a `mat-spinner` or
`mat-progress-spinner` inside a `<button>`, an `<a>` or an element with a
literal `role="button"`, at any depth, that does not take the attribute off
by `[attr.tabindex]="null"` or its long spelling, `bind-attr.tabindex`
(`scanFocusableSpinners`). It walks the tags as the twelfth rule does, over
inline templates too, and reads through control-flow blocks. When it landed
the self-test went from 556 cases to 567; it now runs 574.
It read 15 spinners inside controls, the fourteen and the stale line's, and
none takes focus. Taking one binding away from the budget form gave one
finding, at that line.

### Where it is held

One case for each control, in its own spec:

| Control | The case |
|---|---|
| sign-in | *says the sign-in button is busy while it signs in, its spinner taking no focus* |
| the form's submit | *says the submit is busy while it saves, its spinner taking no focus* |
| the form's locate button | *says the locate button is busy while it finds the position, its spinner taking no focus* |
| the form's receipt preview | *says a stored receipt is busy while it becomes a note, and that one alone, its spinner taking no focus* |
| the camera's process button | *says the process button is busy while it reads the photo, its spinner taking no focus* |
| *Import* | *says Import is busy while it imports, its spinner taking no focus* |
| the three *Test Key* buttons | *says each card's test button is busy while its key is tested, its spinner taking no focus* |
| the feedback dialog's *Send* | *says it is busy while it sends, its spinner taking no focus* |
| the budget form's *Save* | *says it is busy while it saves, its spinner taking no focus* |
| the household goal and budget dialogs | *says Create is busy while it saves, its spinner taking no focus* |
| the household contribution dialog | *says Add is busy while it saves, its spinner taking no focus* |
| *Export* | *says it is busy while it exports, its spinner taking no focus* |
| the `/data` dropzone | *says the dropzone is busy while it reads a file, its spinner taking no focus* |
| the transaction form's submit, its arc | *draws the submit's spinner so it stands out of the button's fill, in both schemes* |
| the budget form's submit and the feedback dialog's *Send*, their arcs | *draws its spinner so it stands out of the button's fill, in both schemes*, in each spec |

- `loading-spinner.component.spec.ts`: *takes no focus, so a control it
  stands in holds no second one, its name and its drawn words kept*. The
  gate passes that template with the binding or without, since no control
  stands in it; this case is what holds it.
- `axe.spec.ts`, under *the nested-interactive run*: *reports a button
  whose progressbar can take focus, hidden from a screen reader or not*;
  *passes a button whose progressbar holds no tabindex*; *runs
  nested-interactive alone*; *refuses an element the rule never judged,
  though a control inside it passed*.
- `login.component.spec.ts`: *passes axe's wcag2a and wcag2aa rules in both
  schemes*, with its third state.
- On the emulators, `app.smoke.spec.ts`: *keeps the transaction form clean
  under axe in both schemes while its save is out, its submit button busy
  with a spinner that takes no focus*.
- Journey 217 of [e2e.md](../e2e.md).

The household cases open the real dialog with `openPlanDialog` and set its
public `saving` signal. The plan named `auditPlanDialog`, which closes the
dialog and hands back only its audit, so the button could not be read
after it.

## Consequences

- Nothing changes in how a busy button looks, but for the three whose
  spinner could not be seen: their arc is now drawn in the label's colour.
- All sixteen controls, the fifteen buttons and the dropzone, say they are
  busy while they work.
- A new spinner inside a control fails CI until it gives up the attribute.
- A spinner outside any control is untouched, but for the shared one: the
  list's edge rows, the form's suggestion line, the receipt tiles and the
  search dialog keep Material's.

## What the browser runs found

Journey 217, read on 2026-12-25 on the emulators as the seeded account, at
1024 by 768 and 375 by 812, light and dark. The app's window was off screen
for the run, so nothing was read in view: what is read is the DOM, boxes
and screenshots. Each busy state is a stand-in, the component's own signal
set by hand with nothing sent, so the readings are diagnostic-grade; each
dialog was opened by a real click.

Every reading, in all four combinations: `aria-busy="true"`, no `tabindex`
on the spinner, and the spinner inside its control's box.

| Control | Name while busy |
|---|---|
| the transaction form's submit | *Saving…* |
| the form's locate button | *Use my location* |
| the budget form's submit | *Saving…* |
| the household goal dialog's save | *Create* |
| *Export* | *Exporting…* |
| the feedback dialog's *Send* | *Sending…* |
| the three *Test Key* buttons | their own, as at rest |
| the `/data` dropzone | *Processing file…*, on the spinner and drawn under it |
| sign-in, read last and signed out | *Loading…* |

Released, the sign-in button read *Sign in with Google* and
`aria-busy="false"`.

Not read there: *Import*, the camera's button, the household budget and
contribution dialogs and the receipt preview, which the cases hold; the
spinner turning; and a screen reader.

A second reading the same day, on the tree at `6c8a5fd9`, read the
transaction form, the budget form and the feedback dialog at 1024 in
light: `aria-busy="true"`, no `tabindex` on a spinner, the names as in the
table. It also compared each arc with the button under it, and found the
three buttons that stay enabled drawing theirs in the fill's own colour,
`rgb(67, 85, 185)` on `rgb(67, 85, 185)`, on `main` as well: no arc to
see, and a blank pill on the transaction form, whose submit draws no
words until its write is slow. With *fix(ui): a busy button that stays
enabled draws its spinner in its label's colour*, read on the tree at
`040dd013`, the three arcs are `rgb(255, 255, 255)` on that fill in
light, 6.48 to 1, and `rgb(8, 33, 138)` on `rgb(186, 195, 255)` in dark,
7.74 to 1. Not in view either, so the arc turning is not read.

## Known gaps

- **Two controls say their busy words twice.** The shared spinner puts its
  `message` in its `aria-label` and draws it under itself, so the receipt
  preview button and the `/data` dropzone are named *Processing file…
  Processing file…* and its like. Hiding the drawn words from a screen
  reader would mend the name, but the same component draws the loading line
  of most pages and cards, and would change what is read on each; no screen
  reader was at hand to hear the difference. The two cases pin the name as
  it reads, and the line goes to a follow-up issue.
  *Closed by
  [0295](0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md):
  a spinner told that it stands in a control hides its arc, and the drawn
  words name the control once. A spinner outside a control is named as it
  was.*
- **The gate does not read a spinner another component stamps** inside a
  control. The shared spinner is one, held by its own case.
- **The gate does not read `mat-progress-bar`.** Material gives it the same
  `tabindex`; no control holds one today.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  the thirteenth rule reads it.*
- **A spinner in an `<ng-template>` written outside the control** that
  stamps it is not read either; the tags are read where they are written.
  *Closed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  it is read in the control whose outlet names the template.*
- **A role that is bound, or set by a host, is not read as a control** by
  this rule. The tenth rule fails a bound one.
- **Only two busy states are audited whole.** The others are held to one
  rule, a name and `aria-busy`.
- **What a screen reader says of `aria-busy` was not heard.**

**Note, 2026-12-31.** *A button that stays enabled draws its spinner in its
label's colour* names a shape *Export*'s spinner already had. That shape is
gone: *Export* is disabled while it waits, and `currentColor` dimmed its arc
to the disabled label's ink, 2.24:1 in light and 2.87:1 in dark. It draws
Material's arc now, 4.83:1 and 8.18:1, like the other buttons that are
disabled while they wait. The three that stay enabled keep `currentColor`.
