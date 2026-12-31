# 295. A spinner inside a control is hidden and its words name the control once

**Status:** Accepted · **Date:** 2026-12-27 · **Issues:** #693

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../page-states.md](../page-states.md) and
[../testing.md](../testing.md).

Two controls draw the shared loading spinner inside themselves while they
work: the receipt preview button on the transaction form, and the import
dropzone on `/data`. The spinner carried its message as its own name and
drew the same words under itself, and a control takes its name from all it
holds, so each said its busy words twice: *Processing file… Processing
file…*. Now a spinner told that it stands in a control hides its arc from
assistive technology, and the drawn words name the control, once. Nothing
looks different, and a spinner outside a control is named as it was.
`icon-labels:check` gains a fifteenth rule, which holds the next control
that takes the shared spinner. This takes one line of #693, which stays
open.

Closes a gap of [0281](0281-a-busy-buttons-spinner-takes-no-focus.md):
*Two controls say their busy words twice*.

Keeps 0281's rule that a busy control's spinner takes no focus. Both forms
of the shared spinner give up Material's `tabindex`.

Extends the gate that
[0288](0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)
left with fourteen rules. The new rule takes its controls and its walk from
the thirteenth, 0281's.

Applies
[0151](0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)'s
rule that a progress indicator is named, or hidden inside the control that
names it, and
[0145](0145-a-class-found-by-reading-becomes-a-gate.md), a class found by
reading becoming a gate.

## Context

`LoadingSpinnerComponent`, in
`src/app/shared/components/loading-spinner/loading-spinner.component.ts`,
drew one `mat-spinner` with its `message` as the `aria-label`, or
`common.loading` where it had none, and drew the `message` in a paragraph
under it. On a page or a card the two are a named progressbar and a line of
text. Inside a control they are both parts of one name.

Two controls hold it. The receipt preview button of
`transaction-form.component.html` draws it over the photo while a stored
receipt is converted (`receiptImages.converting`, *Converting…*), and the
photo's own `alt` leads the name. The dropzone of
`data-management.component.html`, a `role="button"`, draws it while a file
is read (`settings.processingFile`, *Processing file…*).

[../accessibility.md](../accessibility.md) already ruled on a spinner
written by hand in such a place: a literal `aria-hidden="true"`, because the
control's own text says what is happening and a name would say it twice. The
shared one had no way to follow it.

0281 found the doubled name while it audited every busy control. It weighed
hiding the drawn words, which would have changed what is read on every
loading line the component draws, left the name as it was, pinned it in two
specs and sent the line to a follow-up, #693.

## Decision

### Inside a control the arc is hidden and the drawn words are the name

`LoadingSpinnerComponent` has an `inControl` input, `false` unless given.
With it, the `mat-spinner` is drawn from a second branch of the template,
which carries a literal `aria-hidden="true"` and no `aria-label`. The
paragraph under it is drawn as before, and is what the control's name takes.
The size, the stroke and `[attr.tabindex]="null"` are the same in both
branches.

The receipt preview button and the dropzone set `[inControl]="true"`. In
English the button is now *Receipt image 2 of 2 Converting…* while it works,
and the dropzone *Processing file…*. The form's other shared spinner, over a
new photo while it is scanned, stands in a plain element and keeps its name.

**A second branch, not two bound attributes.** The literal attribute is the
form accessibility.md rules for a hand-written spinner, and the one the
gate's progress rule reads as hidden: it takes a bound `aria-hidden` for no
answer. With both attributes bound on one spinner that rule would pass on
the `aria-label` it sees in the source, and say nothing of the arc in a
control.

**The caller says it, with a message.** The input's JSDoc says to give it
with a `message`, since without one the control is left with no words. The
component does not check. The gate does.

### A fifteenth rule in the icon-labels gate

`scripts/check-icon-labels.mjs` fails an `app-loading-spinner` inside a
`<button>`, an `<a>` or an element with a literal `role="button"`, at any
depth, unless it carries exactly `[inControl]="true"` and a `message`, bound
or literal (`readControlSharedSpinners`, `scanDoubleNamingSpinners`).

- **Only that binding passes.** `false`, another expression, the literal
  `inControl` and `bind-inControl` are hits: the gate cannot say from them
  that the arc is hidden.
- **An empty literal `message` is no message.** With the arc hidden, the
  drawn words are all the spinner gives the control's name.

The walk is the thirteenth rule's. Its stack of open elements is now a
function of its own, `readInsideControls`, which both rules read, so an
`@if` arm inside a control and an inline template are read by both. What the
thirteenth rule finds did not change. Its header said a control may hold the
shared spinner as it is; it now says that the spinner takes no focus there,
and that what the control must still give it is the fifteenth rule's.

### Where it is held

- **The component.** `loading-spinner.component.spec.ts`: *inside a control
  hides its arc from assistive technology and names nothing on it, so the
  drawn words alone name the control*, which also reads one arc with no
  `tabindex`, at its small size; *outside a control leaves its arc in the
  accessibility tree*. *names the spinner from its own message, so the
  caller's copy is what a screen reader hears* and *takes no focus, so a
  control it stands in holds no second one, its name and its drawn words
  kept* hold the other branch as it was.
- **The receipt preview.** `transaction-form.component.spec.ts`: *says a
  stored receipt is busy while it becomes a note, and that one alone, its
  spinner taking no focus* now expects the words once; *hides the
  converting receipt's arc from assistive technology, and the busy receipt
  passes axe*.
- **The dropzone.** `data-management.component.spec.ts`: *says the dropzone
  is busy while it reads a file, its spinner taking no focus* now expects
  the words once; *hides the reading dropzone's arc from assistive
  technology, and the busy dropzone passes axe*.
- **The gate.** `npm run icon-labels:check` runs eleven new self-test cases,
  609 in all where it ran 598. Over the app it reads *Checked 2 shared
  spinner(s) inside a button, a link or a role="button" across 107
  template(s): 0 of them lack [inControl]="true" or a message*. Nothing is
  frozen.

Before the change the component's `inControl` case, the two arc cases and
the two that read a name failed. The case outside a control passed, as a pin
of what must not change.

Nothing on the emulators holds this, and no case there was changed for it:
none opens a receipt while it is converted or reads the dropzone while it
reads a file. The three component specs and the gate above hold it.

## What was rejected

- **Hiding the drawn words and keeping the arc's name**, which 0281 weighed.
  The component draws the loading line of most pages and cards, and what is
  read on each would change for the sake of two controls.
- **Reading the hidden arc in `expectBusyControl`.** Thirteen spec files
  call that helper, and most of them on a control whose spinner is written
  by hand. It gains nothing the other controls would have to meet, and the
  two specs read the arc themselves.
- **The wider set of controls**, the one the fourteenth rule reads, a
  `mat-button-toggle` and the other control roles among them. This rule
  stands beside the thirteenth and reads the same three.

## Consequences

- The two controls say their busy words once. How they look, when they are
  busy and their `aria-busy` are as they were.
- Every loading line outside a control is named and drawn as it was.
- A third control that takes the shared spinner fails CI until it sets
  `[inControl]="true"` and gives a message.
- The component's template holds two `mat-spinner` tags that must agree in
  size, stroke and `tabindex`. The specs read `tabindex` on both.

## What the browser runs found

Journey 230, read on 2026-12-27 on the emulators as the seeded account, on
`/data` and in *Edit Transaction* over a row with five stored receipts, at
1024 by 768 in English. The app's window was off screen for the run, so
nothing was read in view: what is read is each control's name in the
browser's accessibility tree, the DOM, computed colours and two
screenshots of the preview.

Every busy state is diagnostic-grade, a signal set from the page:
`isImporting` on the data page and `busyStoredSlot` on the form.

| Control | Name while busy | The arc |
|---|---|---|
| `/data`'s dropzone | *Processing file…*, once | `aria-hidden="true"`, no `aria-label`, no `tabindex` |
| the first receipt preview | *Receipt image 1 of 5 Converting…*: the photo's words, then the busy words once | the same |

The dropzone's arc stood at 6.2 to 1 against its fill in light,
`rgb(67, 85, 185)` on `rgb(249, 250, 251)`, and at 9.12 to 1 in dark,
`rgb(186, 195, 255)` on `rgb(36, 36, 36)`.

**Found and fixed: words the veil hid.** The preview's busy words and arc
are drawn on a dark veil over the photo, black at 0.6, which comes to
`rgb(102, 102, 102)` over a white receipt. The words were the muted text
colour, `rgb(75, 85, 99)`, and the arc the primary one,
`rgb(67, 85, 185)`: about 1.3 to 1 and 1.1 to 1, and in the screenshot the
words barely showed. The form's stylesheet meant a white label, but its
rule named a `span`, and the shared spinner draws its words in a `p` with a
colour of its own; the veil over a pending receipt while it is scanned
draws the same spinner under the same rule. The veil now sets the two
values its content reads, the muted text colour and the spinner's stroke,
to white (*fix(transactions): the scanning veil's words and arc read
against it*). `transaction-form.component.spec.ts` holds it under *the
scanning veil over a white receipt photo*, one case for each placement in
both schemes. Read again on the fixed page: the words and the arc are
`rgb(255, 255, 255)` on the veil in both placements and both themes, 5.74
to 1 over a white photo, and the second screenshot shows them plainly.

Not read: Japanese and Traditional Chinese, whose busy words did not
change; 375 wide; the arc turning; what a screen reader says.

## Things that only became apparent while building

- **The doubled name was pinned by two cases.** Both expected the words
  twice, as 0281 left them to, so both failed on the fix and were given the
  name with the words once. Their titles stand.
- **Three of the gate's eleven cases cannot fail against a rule that finds
  nothing**: the spinner in its right form, one outside any control and one
  commented out. With the rule stubbed to find nothing, the other eight
  failed.

## Known gaps

- **What a screen reader says was not heard**, before or after. The name is
  read as axe computes it.
- **A bound message that is empty when drawn passes the gate**, and leaves
  the control without the spinner's words. Binding a catalog key through
  `translate` avoids it.
  *Narrowed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  a message bound to an empty literal fails.*
  *Closed by
  [0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md):
  the arc is not hidden then and says the loading word, unless the control
  names itself. The gate still passes the binding.*
- **A shared spinner another component stamps inside a control is not
  read**, nor is one in an `<ng-template>` written outside the control that
  stamps it. Such a spinner needs the binding where it is written, and a
  case in that component's spec.
  *Narrowed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  one in an `<ng-template>` is read through the control's outlet; one another
  component stamps is not.*
- **Only a `<button>`, an `<a>` and a literal `role="button"` count as
  controls.** A role that is bound or set by a host, and a control of
  another kind, are not read by this rule.
- **A loading line outside a control still has its words twice**, as the
  arc's name and as drawn text, which
  [0282](0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md)
  records. They are two things a reader can move through there, not one
  name, and it was left as it is.
