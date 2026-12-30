# 288. A control opens its hidden flag's sentence when the keyboard reaches it

**Status:** Accepted · **Date:** 2026-12-26 · **Issues:** #464

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

A reading the app asks its reader to check is marked by a flag, an
`error_outline` icon whose tooltip says why. Five of those flags stand
inside the control they mark, hidden from a screen reader, because the
control's own name already carries the sentence: the review card's date,
currency and type buttons, and the transaction form's two type segments.
Material opens a tooltip for a pointer over its own element and for
keyboard focus of its own element, and a hidden icon takes no focus. So the
sentence opened for a mouse and for a long press, and never for a reader
who came to the control by Tab. It is the third item #464 is still open on.

A directive on the control now opens the flag's tooltip when the keyboard
reaches the control, and closes it when focus leaves. The tooltip stays on
the icon. No name changes, and no control gains a description, a role or a
tab stop. `icon-labels:check` gains a fourteenth rule, which holds the next
hidden flag to a control that opens it.

Two things the runs found are decided here too. On the form the type
flag's sentence opens under its toggle, where the first reading by
keyboard saw it open above and shut itself. And on a phone the lift of the
long press that opens a flag's sentence no longer presses the control the
flag stands in: read on the iPhone simulator, that lift turned a scanned
refund's *Income* into *Expense*.

Closes a gap of
[0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
*A doubted type's sentence opens on hover or long-press only*, for the
keyboard, and for the card's date and currency flags, which are built as
the type flags are. Keeps its rejection of a focusable flag: the flag is
still a hidden icon, and the control is still the one tab stop.

Follows
[0243](0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md):
whose tooltip opens is told by `:focus-visible`, the test the phone header
makes for its own, and not by the focus monitor's origin. 0243 rejected the
origin, said the two can differ for a focus that a script moves after a key
press, and knew no such path on the header. The review card has three.

Keeps
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
rule that a tooltip a reader reaches on the card is its control's whole
name and describes nothing. The card's three flag tooltips stay on hidden
icons, which that rule does not reach, and its case counts what it counted:
three on hidden icons, nine reached.

Applies
[0145](0145-a-class-found-by-reading-becomes-a-gate.md), a class found by
reading becoming a gate, and adds a rule to the gate that
[0281](0281-a-busy-buttons-spinner-takes-no-focus.md) left with thirteen.

## Context

Each of the five is built one way. The control is named by an `aria-label`
that holds the flag's sentence and then the control's own words, joined in
the reader's own stop (`dateChipLabel`, `currencyChipLabel` and
`typeToggleLabel` on the card, `typeButtonLabel` on the form). Inside it,
in an arm of an `@if` block, stands a `mat-icon` with a literal
`aria-hidden="true"`, a bound `[matTooltip]` and, as they stood,
`matTooltipPosition="above"`. A screen reader reads the sentence once, in
the name. A sighted reader sees an icon and has to open its tooltip to
learn what it asks.

0185 gave the three flags that name themselves, the form's amount and date
flags and the card's amount flag, a `tabindex="0"` and a fifth
`icon-labels:check` rule. It left the type flags hidden inside their
controls, rejected a focusable one, and recorded the cost: the tooltip
belongs to the icon, which the keyboard never reaches. The fifth rule reads
only an icon that is named and not hidden. A hidden one it took to sit in a
control that says its sentence, and no rule asked whether the sentence
could be seen.

*2026-12-29: the card's amount flag, left here as 0185 had it, is superseded
by
[0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
at rest it is a hidden mark inside the amount button, opened by this
record's directive. Beside an open amount field it is as it was.*

Material 22.2.7, read in
`node_modules/@angular/material/fesm2022/_tooltip-chunk.mjs` and in the
CDK's `_overlay-module-chunk.mjs`:

- **A tooltip opens for keyboard focus of its own element alone.** It
  watches that element through the CDK's focus monitor, calls `show()` for
  the origin `keyboard`, and hides when the element loses focus.
- **`show()` returns at once** while the tooltip is disabled, its message
  is empty, or it is already visible.
- **Escape is the open tooltip's.** Its overlay takes a keydown only while
  the tooltip is visible, the `keyCode` is 27 and no modifier is held; it
  then prevents the default, stops the event and calls `hide(0)`. The CDK's
  keyboard dispatcher hands a keydown to the topmost overlay that takes it
  and to no other, so a closed tooltip takes no key from an overlay under
  it.
- **A long press is listened for on the tooltip's own element**, on a
  touch platform, 500 ms after a `touchstart` there. The 500 is a constant
  local to that listener, exported nowhere, used where the default options
  name no `touchLongPressShowDelay`. A `touchend` or `touchcancel` there
  clears the timer and hides the tooltip 1500 ms later. Nothing in it
  touches the lift itself, which the browser then takes for a tap on
  whatever the icon stands in.
- **An open tooltip that comes to be clipped is closed.** The tooltip's
  subscriber to its position strategy calls `hide(0)` when the strategy
  reports the overlay clipped by a scroll container registered with the
  CDK while the tooltip is visible. The strategy reports only when the
  position or the clip state differs from the last report. Whether *below*
  or its fallback *above* is taken is judged against the window less 8px,
  and never against a scroll container.
- **The description is written on the tooltip's own element**, by the
  CDK's describer, and the open tooltip's own host carries
  `aria-hidden="true"`.

On the review card focus also arrives on a flagged control from code, after
a key, on three paths: the date picker closed by Escape hands focus back to
the date button; a dismissed currency offer hands it to the currency
button; and a *Continue* press that is held lands on the first date button
left unanswered. The browser draws its focus indicator on each.

## Decision

### The control opens its flag's tooltip

`OpenFlagTooltipDirective`, in
`src/app/shared/directives/open-flag-tooltip.directive.ts`, is the
attribute `appOpenFlagTooltip` on the control. It takes no input. It finds
the flag as `contentChild(MatTooltip, { descendants: true })`, the first
tooltip inside the control at any depth, which resolves an icon in an `@if`
arm and one projected into a `mat-button-toggle`. It listens on its host
for `focusin` and `focusout`, and for the touch events of *The lift of a
long press on a flag does not press its control*.

- **On `focusin`** it asks whether the control holds keyboard focus and, if
  so, calls the tooltip's `show()`, with the tooltip's own delay.
- **On `focusout`** it calls `hide(0)`, unless the event's `relatedTarget`
  is still inside the control: focus that moves from one element of a
  control to another closes nothing.

Only `show()` and `hide()` are called, both public. The directive reads
and writes no underscore field of Material's.

### Whose focus opens it is told by `:focus-visible`

The control holds keyboard focus when the document's focused element is the
control or inside it and matches `:focus-visible`. That is 0243's test, and
not Material's, which goes by the focus monitor's origin. The two differ
for a focus that code moves after a key press: the monitor may answer
`program` where the browser draws its indicator. The three arrivals under
Context are such a focus, and each opens the sentence. A focus that draws
no indicator, as a tap leaves one, opens nothing.

### A flag that arrives while focus rests on the control is opened too

A flag can arrive while focus already rests on its control, and one can
leave. An effect on the query waits for the next render, through
`afterNextRender` with the directive's injector, and then asks the same
question inside the zone, as Material's own focus path runs.

The wait is needed. The message of an icon in an `@if` arm is set by a
later pass than the one that tells the query the icon is there, and
`show()` returns at once on an empty message.

A flag that leaves takes its tooltip with it. *Space* on the card's type
toggle answers the flag, and the sentence goes with its icon while focus
stays on the toggle. An arrow key on the form checks the other segment and
moves focus there; the change of type answers the flag, and neither segment
shows a sentence.

### Escape is left to Material

The directive listens for no key. The open tooltip's overlay takes Escape,
closes, and stops the press there, with focus still on the control. On the
card's date button the press closes the sentence and opens no picker.
Nothing reopens the sentence until focus arrives again or another flag
does.

### On the form the sentence opens under the toggle

The form's two type flags carry `matTooltipPosition="below"`. The card's
three keep *above*.

The form's fields scroll inside `mat-dialog-content`, which Material
registers with the CDK. Where the toggle stands at that area's top edge, a
sentence opened above it crosses the edge, and Material closes it. That is
what the first reading by keyboard met (*What the browser and device runs
found*): the sentence shut itself 55 ms after it opened. The toggle stands
there when the form has been scrolled back up to it, as focus coming back
from a field below brings it, and whenever nothing is drawn over it. With a
scan engine configured the scan buttons or the strip of queued pictures
stand over the toggle, and at the top of the form a sentence above it has
room; the journey's reading and the emulator case start their scan on the
form's instance with no engine, where the toggle is the area's first row.

Opened below, the sentence stands inside the area in each of those
places. The edge it can cross is then the area's bottom one, in a window
too short to hold the toggle and a sentence under it (*Known gaps*).

### The lift of a long press on a flag does not press its control

The lift of a touch that began on the flag's own icon and was held at
least MatTooltip's long-press delay has its default prevented. The click
the browser sends after a lift is the default action of that lift, so the
control is not pressed by the press that opened its flag's sentence.

- **`touchstart`** is heard on the host through the renderer, passively,
  as MatTooltip hears its own: it is only read, and a host listener is
  never passive. Where its target is the flag's icon or inside it, the
  event's `timeStamp` is kept.
- **`touchend`** is a host listener. Its default is prevented only when
  its target is the flag's icon or inside it, a start there was kept and
  is not yet spent, the event is cancelable, and its `timeStamp` less the
  start's is at least the delay. The kept start is spent on that lift
  either way.
- **`touchcancel`** on the icon drops the kept start, as MatTooltip drops
  its timer.
- **The delay** is read where MatTooltip reads it:
  `MAT_TOOLTIP_DEFAULT_OPTIONS`'s `touchLongPressShowDelay`, else 500, a
  constant of the directive whose JSDoc says whose default it copies.
- **The icon** is a second `contentChild` of the same locator, read as an
  `ElementRef`.

No timer runs, and the directive does not ask whether the tooltip is
open. A quick tap on the flag presses the control it is part of, as it
did. A long press anywhere else in the control is the control's own.
MatTooltip opens and closes the sentence as it did, so the sentence stands
for its 1500 ms after the prevented lift. The prevented lift also moves no
focus to the control.

Only the card's type toggle could be changed by the lift: the date button
would have opened its picker and the currency button its menu. On the form
the flag stands only in the checked segment, and a press on a checked
segment of a single-choice group changes nothing, so the form never had
the harm; the rule is the directive's and holds there all the same.

### Nothing a screen reader reads changes

- **No name.** Each control's `aria-label` reads as it read.
- **No `aria-describedby`.** The CDK's description stays on the hidden
  icon, where nothing reads it, and the control is described by nothing,
  the sentence shut or open.
- **No role and no tab stop.** The directive writes no attribute: its host
  metadata holds four listeners (`focusin`, `focusout`, `touchend`,
  `touchcancel`) and nothing else. On the spec's button,
  read with the sentence open, the `tabIndex` is 0 and nothing inside it
  carries a `tabindex`. No case reads a role.
- **The open tooltip is hidden** from a screen reader by Material's own
  host.

### The five sites

| Template | The control | Its flag stands while | The sentence |
|---|---|---|---|
| `transaction-preview-table.component.html` | `button.date-chip` | `dateFlagged(row)`: a grade under the bar, or a receipt day that is not today, on a date not yet reviewed | `dateTooltip(row)` |
| the same | `button.currency-chip` | `row.currencyFellBack` | `currencyFellBackTooltip()` |
| the same | `button.type-toggle` | `needsVerification(row, 'type')` | `verificationTooltip(row, 'type')` |
| `transaction-form.component.html` | `mat-button-toggle.expense` | `flagsType('expense')` | `verifyFieldTooltip('type')` |
| the same | `mat-button-toggle.income` | `flagsType('income')` | `verifyFieldTooltip('type')` |

On the form the attribute is on the `mat-button-toggle`, and the focus is
its inner `<button>`'s: `focusin` reaches the host from inside, and so does
a `touchend` whose target is the icon. The card's three flags ask for the
place above their control, the form's two for the place below.
`TransactionPreviewTableComponent` and `TransactionFormComponent` list the
directive in their imports.

### A fourteenth rule in the icon-labels gate

`scripts/check-icon-labels.mjs` fails a `mat-icon` that carries a tooltip,
bound or literal, and a literal `aria-hidden="true"`, in either quote,
where it stands inside a control and the innermost control around it does
not carry `appOpenFlagTooltip` (`readControlFlags`, `scanUnopenedFlags`).
A control is what the sixth and ninth rules count as one: a tag in
`CONTROL_TAGS`, `mat-button-toggle` among them, or a literal role of
button, link, checkbox, switch, radio, menuitem or tab. It is not the
thirteenth rule's narrower three. The tags are walked as the thirteenth
rule walks them, over inline templates too, and through control-flow
blocks.

- **Only the innermost control counts.** The attribute on a control further
  out, or on an element that is no control, opens nothing for the control
  the keyboard lands on.
- **Only the whole attribute counts.** A longer name, or the name inside
  another attribute's value, is not it.
- **Only `"true"`.** The pattern is the rule's own, `FLAG_HIDDEN`. A named
  icon with `aria-hidden="false"` is the fifth rule's, and takes focus
  itself.

The fifth rule's own header now says that the fourteenth holds the hidden
icon it assumes.
*Extended by
[0295](0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md):
the gate has a fifteenth rule, which fails a shared loading spinner inside a
control unless it carries `[inControl]="true"` and a `message`.*

What the rule cannot see, as its header lists it, with what to do about
each:

- **A hidden flag inside no control** is no hit. Nothing says where its
  sentence should open.
- **A bound `aria-hidden`** is not read, as the first rule reads none.
- **A tooltip icon with no `aria-hidden` attribute at all** is not read,
  inside a control or out of one, though `MatIcon` hides it at run time all
  the same. It is the same defect and passes all fourteen rules. No
  template of the app holds one today: each of its tooltip icons writes the
  attribute.
- **A second tooltip in one control** is not counted. The directive opens
  one, the first its query finds.
  *2026-12-30: since
  [0327](0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md)
  it is counted. A hidden flag beside a second tooltip in its control fails,
  unless the two stand in arms that never show together.*
- **The attribute is read, and not the component's imports.** A template
  that carries `appOpenFlagTooltip` in a component that does not list the
  directive passes the gate with a plain attribute that opens nothing.
  Karma holds that, on the real card and the real form (*Where it is
  held*).
- **A flag in an `<ng-template>` written outside the control** that stamps
  it is not read, and the directive's query does not find it there either.
- **A role that is bound, or set by a host**, is not read as a control.

### Where it is held

- **The directive**, in `open-flag-tooltip.directive.spec.ts`, 26 cases
  on hosts under `OnPush`, each with its flag in an `@if` arm and a bound
  message. On a button: *opens the flag's sentence when a focus that draws
  an indicator reaches the control*; *stays shut for a focus that draws no
  indicator, as a tap leaves one*; *closes when focus leaves the control*;
  *closes on Escape, focus staying on the control and the key going no
  further*; *opens a flag that arrives while focus rests on the control,
  and lets go of one that leaves*; *leaves an arriving flag shut where the
  resting focus draws no indicator*; *does nothing on a control that holds
  no flag*; *gives the control no aria-describedby and leaves its name as
  it was, the sentence shut or open*; *passes axe with the sentence open*.
  On a `mat-button-toggle`: *opens the checked segment's flag from its
  inner button*; *takes the sentence away with the flag when an arrow key
  checks the other segment*. On a control with two buttons in it: *keeps
  the sentence open while focus moves from one element inside the control
  to the other, and closes it when focus leaves the control*.
- **The long press**, in the same file, under *under a finger held on the
  flag*, fourteen cases. On a button, among them: *prevents the default of
  the lift that ends a press held until MatTooltip opened the sentence:
  the browser sends no click after such a lift, so the press that read the
  flag does not press its control*, the one case that waits real time, on
  a MatTooltip told it stands on a touch platform; *lets a quick tap on
  the flag through, the flag being part of its control: the lift keeps its
  default and the browser presses the control*; *draws the line at the
  long-press delay itself: a lift one millisecond short of it keeps its
  default, a lift on it does not*; *reads the delay where MatTooltip reads
  it, the default options' touchLongPressShowDelay*; *leaves a long press
  on the control outside the flag to the control: the lift keeps its
  default*; *forgets a touch the browser took away, as MatTooltip drops
  its timer on touchcancel: a lift after it keeps its default*; *does not
  try to cancel a lift the browser will not let it cancel*. On a
  `mat-button-toggle`: *prevents the default of the lift that ends a long
  press on the checked segment's flag, the lift reaching the segment from
  inside its inner button, and of no quick tap's*. Each reads the lift's
  `defaultPrevented`. No browser of the lanes sends a click after a
  scripted touch, so no case can read that the control was not pressed:
  that is the device's reading.
  *2026-12-30: since
  [0327](0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md)
  the file holds 28 cases, sixteen of them for a finger held on the flag. The
  two added hold that a touch start goes with the flag it landed on.*
- **The long press at two sites.** On the card: *prevents the default of
  the lift that ends a long press on a scanned refund's type flag, so the
  browser sends the toggle no click and the press that read the flag
  leaves Income standing, and of no quick tap's*. On the form: *prevents
  the default of the lift that ends a long press on the checked segment's
  flag, so the browser sends the segment no click after the press that
  read the flag, and of no quick tap's*.
- **The form's place.** In `transaction-form.component.spec.ts`: *stands
  inside the form's scroll area with room above it left unused: Material
  closes an open tooltip that its scroll container clips*. It scrolls the
  toggle to the area's top edge, leaves the window room for a sentence
  above, and reads the sentence's box inside the area and under the
  toggle. It reads where the sentence stands, not that it stays open.
  *2026-12-30: since
  [0327](0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md)
  the case scrolls under the open sentence and reads that it stays open, and
  is named for that.* The
  emulator case of the form, in `routes-arrival.smoke.spec.ts`, reads that
  the sentence opens, says the catalog's words and closes on Escape, and
  passes with either place.
- **The card**, in `transaction-preview-table.component.spec.ts`, under *a
  hidden flag's sentence, opened by the control that holds it*: *opens a
  doubted date's sentence when the keyboard reaches the date button, and
  closes it on Escape and when focus leaves*; *opens the fallen-back
  currency's sentence when the keyboard reaches the currency button, and
  closes it when focus leaves*; *opens a doubted type's sentence when the
  keyboard reaches the type toggle, and takes it away with the flag once
  the toggle is pressed*; *opens the currency sentence when a dismissed
  offer hands its focus to the currency button*; *opens the date sentence
  when a held Continue press lands on the unanswered date button*. The
  first three read the control's name as it was and no description beside
  it; the last two read that the hand-off landed on the control with the
  indicator drawn.
- **The picker's hand-back**, in the same file, in a describe of its own
  that leaves Material's motion on, *TransactionPreviewTableComponent, its
  date picker closed by Escape with motion on*: *opens the doubted date's
  sentence again when the picker, closed by Escape, hands its focus back to
  the date button*. With motion on the picker hands focus back only after
  its exit animation, long after the key.
- **0187's count**, in the same file, under *a tooltip a reader reaches on
  the card*: *says its control's whole name, so no description repeats the
  name, in ${l}* still reads three tooltips on hidden icons and nine
  reached.
- **The form**, in `transaction-form.component.spec.ts`, under *the type
  flag's sentence, opened by the checked segment*: *opens when the keyboard
  reaches the checked segment, its name as it was and no description beside
  it, and closes on Escape and when focus leaves*; *goes with the flag when
  an arrow key checks the other segment*; *opens from the income segment
  where that is the checked one, as a scanned refund's doubted type
  stands*.
- **The imports.** The card's cases render the card with its own imports.
  `transaction-form.component.spec.ts` lists the form's imports by hand, so
  `transaction-form.suggestions.spec.ts`, which renders the form as it
  ships, holds the form's: under *the type flag, on the form as it ships,
  its own imports*, *opens its sentence when the keyboard reaches the
  checked segment*.
- **The keys.** `pressKey` takes Escape and ArrowRight, with `keyCode` 27
  and 39 where a case asks for it. `key-press.spec.ts`: *presses nothing on
  Escape or ArrowRight, and carries their key codes only when asked: an
  open tooltip closes on the one, a toggle group moves on the other*.
- **The gate.** Twenty-four cases of the script's self-test, among them *a
  hidden flag in a button that does not open it is a hit, at the icon's
  line*; *the attribute on an outer control only, the innermost control
  bare, is a hit*; *a flag in a bare mat-button-toggle, the form's type
  segment, is a hit*; *a void control and a self-closed control hold
  nothing: a flag written after one is not read as standing in it*; and,
  as limits, *a hidden flag inside no control is no hit, a limit*, *a bound
  aria-hidden is not read, a limit* and *a tooltip icon with no aria-hidden
  of its own, which MatIcon hides itself, is not read, a limit*. CI runs
  the gate as `npm run icon-labels:check`.
- Journey 223 and device journey D8 of [e2e.md](../e2e.md).

### What was read

Every Karma figure here was read in Chrome Headless on one Mac.

**The gate, run on the tree before the directive and after it.**

| The tree | Hidden tooltip icons read inside a control | Standing in a control that does not open them |
|---|---|---|
| before the directive | 5, across 107 templates | 5 |
| with the attribute at the five sites | 5, across 107 templates | 0 |

The five were the card's three, each inside a `<button>`, and the form's
two, each inside a `<mat-button-toggle>`. Both rows were read with the rule
as first written, before it was committed. The committed rule, run over the
tree as it stood before the directive, printed the same five findings line
for line, and over the tree with the attributes none. Taking the attribute
off the form's expense segment afterwards gave one finding, at that icon's
line. When the rule landed the self-test went from 574 cases to 597; it now
runs 598.

**The cases, red first.** Against a directive that did nothing, eight of
the directive's eleven cases failed, each for a sentence that never opened;
the three that expect none passed. With the directive written, and neither
an attribute in a template nor the directive in a component's imports, nine
cases of the card's and the form's specs failed the same way, and 867
passed. With the five attributes and the two imports in, the five spec
files named under *Where it is held* ran 892 cases with no failure, and 894
once the income segment's case and the two-button host's were added
(*Things that only became apparent while building*).

**The long press, red first.** Against the directive with no touch
listener, four of the 24 directive cases then written failed, and the
card's case; the form's case failed with the directive's `touchend`
listener taken out. Each read *Expected false to be true* on the lift's
`defaultPrevented`. With the `preventDefault` taken out afterwards, six
cases of 886 failed, across the directive's, the card's and the form's
specs, each on the same expectation. With it in, the directive's spec ran
25 cases, and the directive's, the card's, the form's and the suggestions
specs together 905, with no failure.

**The form's place, red first.** With the two attributes put back to
*above*, the new case failed alone of the form spec's 389, on two
expectations: the sentence's top edge stood at 299 against a scroll area
starting at 313.

**The guarded lines, broken one at a time.** On the finished tree nine
lines of the directive, its attribute at each of the five sites and the
form's place were each broken alone, and the directive's, the card's and
the form's specs run against each: fourteen of the fifteen went red. The
one that did not was the touch's start, counted wherever in the control
it landed and not on the flag alone. A lift names the element its touch
began on, so no browser tells the two apart, and the line is the
directive's own care. It gained a case, *does not carry a press that
began elsewhere in the control over to a lift on the flag*, which fails
with the line broken. With it the directive's spec holds 26 cases and the
four specs together 906.

**The two places, measured on the real template in the unit lane.** The
form with one or three queued pictures, 500 or 320px wide, its scroll area
450, 400, 300 or 250px tall, in English, Japanese and Traditional Chinese,
at the top of the form: 96 readings in a 756 by 413 window.

| Place | Still open after 500 ms | Closed itself |
|---|---|---|
| below | 42 of 48 | 6, all with one queued picture and a 250px area |
| above | 48 of 48 | none |

Twelve of the readings below were placed above by the window's own bottom
edge, the area running past the window. The sentence is 72px tall in
English, 56 in Japanese and 40 in Traditional Chinese at 200px wide. In the
emulator lane's real dialog, in the same window, nothing closed with
either place, a sentence 67px past the area's bottom edge included: the
closing needs the clip state to change after the sentence is visible.

**What each part holds, by taking it out.**

| Taken out | What failed |
|---|---|
| the wait for a render, `show()` called in the effect at once | *opens a flag that arrives while focus rests on the control, and lets go of one that leaves*, alone of the directive's cases |
| the form's import of the directive, and the `:focus-visible` test, in one run | the suggestions spec's case on the form as it ships, and the directive's two cases for a focus with no indicator |
| the return for focus that moves inside the control | *keeps the sentence open while focus moves…*, on its two expectations of `hide` |
| the attribute on the card's date button and on the form's income segment, in one run | four cases: the card's two date cases, the picker's hand-back and the income segment's |

## What was rejected

- **Moving the tooltip onto the control, with the control's whole name as
  its message.** Material would then open it for keyboard focus itself, and
  0187's rule would be met, since a tooltip equal to its control's name
  describes nothing. But the tooltip would show the whole name, the
  sentence and then *Change date (currently {date}) — tap to pick another
  day* or *Expense*, over a control that already draws the date or the
  word; a pointer anywhere on the control would open it, where now only
  the flag does; and the three arrivals that code makes would open nothing
  where the monitor answers `program`. It would also turn 0187's count from
  three and nine to none and twelve. This is read from Material's source
  and the card's templates; it was not built.
- **The focus monitor's origin, in place of `:focus-visible`.** 0243
  rejected it on the phone header, where the two can differ for focus that
  a script moves after a key press and no such path was known. Here there
  are three, and each lands on a flagged control with the indicator drawn:
  where the monitor answers `program`, a reader sent to an unanswered date
  by *Continue* would see the ring and no sentence.
- **A focusable flag.** 0185's reason stands: a tab stop inside a toggle
  segment, or inside the card's buttons, is a focusable element nested in a
  button, and the control already takes focus and says the sentence.
- **Widening the rule to a tooltip icon with no `aria-hidden` attribute.**
  It would cost no finding today. It was left as a stated limit, with a
  case that pins it, and the header tells the author to write the
  attribute.
- **Reading the component's imports in the gate.** The gate reads templates
  as text. Which directive an attribute resolves to is the compiler's to
  say, and a spec that renders the component with its own imports says it.
- **Leaving the form's sentence above its toggle.** At the top of a form
  with a scan engine it has room, and in the unit lane's measurement it
  never closed there. But the toggle comes to the area's top edge whenever
  focus returns to it from a field below, in a window of any height, and
  there a sentence above shuts itself. The place below fails only in a
  window too short for the toggle and a sentence under it.
- **Choosing the place against the scroll area's edges.** The CDK judges a
  place against the window alone. Doing it here would mean a position
  strategy of the app's own for five icons. Not tried.
- **Preventing the default at `touchstart`.** It would also take the quick
  tap, which presses the control the flag is part of, and the listener
  there is passive by design.
- **Asking at the lift whether the tooltip is open.** A sentence that was
  clipped shut, or closed by another press, would then let the lift of the
  press that opened it change the answer.
- **A gate on the platform.** The directive prevents the lift wherever a
  touch is held on a flag for the delay, also where MatTooltip takes no
  touch (*Known gaps*). The old behaviour there was the same defect.

## Consequences

- A reader who comes by Tab to a flagged date, currency or type sees the
  sentence the control's name already says, in the flag's own tooltip, and
  a reader the card sends there by code after a key sees it too.
- A screen reader hears what it heard.
- Escape on a control whose sentence is open is spent on the sentence: the
  press is cancelled and goes no further.
- A finger held on a flag for MatTooltip's long-press delay or more reads
  the sentence and presses nothing; a quick tap on the flag presses the
  control as before.
- On the form the type flag's sentence stands under the toggle, over the
  amount field, while focus rests on the checked segment. The form opens
  one sentence under its control and two, the amount's and the date's,
  above theirs.
- Each `focusin`, `focusout`, `touchend` and `touchcancel` on the five
  controls marks the card's or the form's `OnPush` view for a check, as
  any host listener does. The passive `touchstart` listener marks none.
- A new hidden tooltip icon inside a control fails CI until the innermost
  control around it carries the attribute, and the component that carries
  it must list the directive, which only its spec can say.
- `pressKey` knows two more keys, and a case that sends Escape or an arrow
  to Material asks for the `keyCode`.

## What the browser and device runs found

The steps and the full readings are in [e2e.md](../e2e.md) under journey
223 and device journey D8. Journey 223 was read on the emulators with every
key a real key press. The app's window was out of view for the whole run,
so none of its readings is a reading in view: each is the focused element,
the tooltip's own state, the sentence's box, and the control's name and
description, read from the page. The readings in view are owed.

**The card, by keyboard.** Tab to a currency button whose currency fell
back opened one sentence, 200 by 56px above the button, with the button's
name as it was and no `aria-describedby`; Escape closed it with focus kept
and the key already cancelled when it reached the body; Tab away and back
opened it again. Tab to a doubted date and to a doubted type opened theirs;
*Space* on the type toggle took the flag and the sentence. Each of the
three arrivals code makes landed on its control with the indicator drawn
and the sentence open: the date picker closed by Escape, the dismissed
currency offer, and a held *Continue*. A second reading on the later tree
read the same.

**At 320 by 568 with the text size at 1.3**, in English, Japanese and
Traditional Chinese, every sentence stood inside the window and was not
cut. Each covered part of the line above its control:

| Language | Control | The sentence | Over the description | Over the amount |
|---|---|---|---|---|
| en | date | 200 by 112 | 114 by 53 | 57 by 31 |
| en | type | 160 by 73 | none | 75 by 9 |
| en | currency | 160 by 56 | none | none |
| ja | date | 160 by 107 | 94 by 47 | 57 by 31 |
| ja | type | 200 by 91 | none | 75 by 27 |
| ja | currency | 160 by 57 | none | none |
| tc | date | 160 by 73 | 94 by 14 | 81 by 31 |
| tc | type | 200 by 71 | none | 99 by 7 |
| tc | currency | 160 by 39 | none | none |

**Page Down with a sentence open was not readable.** Out of view the page
drew no frames and did not scroll at all, by key or by wheel.

**The form, before its fix.** On the tree at `916c13ee`, Tab from the
dialog's close button onto the checked segment showed no sentence 450 ms
later. Traced: `show()`, then MatTooltip's own position subscriber calling
`hide(0)` 55 ms later for an overlay reported clipped. The trace logged the
overlay's top at 113, the scroll area from 111 and the toggle at 135 to
185; which of the overlay's boxes the 113 is was not settled, and the
closing was not reproduced outside that browser.
Tab away and Shift+Tab back left it open, over the dialog's title. Fixed
in `fe204c5d`, with its case in `c53d258c`.

**The form, after it.** On `c53d258c` the same Tab left the sentence open
1.4 s later, under the toggle, with no hide logged, the segment's name as
it was and no description. Escape closed it with the form still open;
ArrowLeft checked *Expense* and took the flag and the sentence. With the
form scrolled to its foot and focus on *Amount*, Shift+Tab brought the
toggle back to the top and the sentence stood open 1.4 s later.

**The device, a long press.** Device journey D8 read the review card of a
scanned refund on an iPhone 17 simulator, iOS 26.2, its touches the
simulator's own. On the build of `c53d258c`, a press held 1.5 s on the
type flag turned *Income* into *Expense* at its lift and took the flag,
two of two, one of them the first touch on a fresh card; presses held 3 s
and 4.8 s left the sentence standing and the type alone. The fix is
`d449c4c2`, with its cases in `8998b8e3`. On the build of `cb954145`,
which carries it:

| Touch | The card right after the lift |
|---|---|
| held 1.5 s on the type flag, the first touch on a fresh card | the sentence over the card, *Income* with its flag |
| held 0.8 s on the same flag | the same |
| held 1.5 s on the date button's flag | the date's sentence, no picker |
| a quick tap on the type flag | *Expense*, the flag gone |
| held 1.5 s on the toggle's word, outside a flag | the type changed back |

The last row says the simulator still takes a press of 1.5 s elsewhere on
the control for a tap, so the first row is the fix's doing. Not read on the
device: the currency button's flag, the form, a real finger, and whether
the sentence is already up during the hold.

## Things that only became apparent while building

- **The open state cannot hold the return for a move inside the control.**
  `focusout` and `focusin` arrive in one task, `hide(0)` only starts a
  timer, and `show()` on a visible tooltip cancels a pending hide. So the
  sentence stays open across such a move with the return or without it.
  The case holds the return by a spy on the tooltip's `hide`: no call on a
  move inside, one call with 0 on leaving. None of the five sites holds two
  focusable elements.
- **No case held the fifth site at first.** Every form case focused the
  expense segment, the one checked by default, and with the income
  segment's attribute taken out all 887 cases of the four specs passed, in
  a run that had the return for a move inside the control taken out too.
  The income segment is where a scanned refund's doubted type stands.
  *opens from the income segment…* was added and seen red.
- **A case with several long waits ran on into the next spec.** The
  picker's case waited up to four seconds four times inside Jasmine's five.
  When it failed it timed out, and what was left of it pressed Escape on
  whatever held focus by then and was charged to a case of the form's. Its
  wait now answers whether it came true, the case stops at the first step
  that did not, and it carries a timeout of 20 seconds, its `afterEach` 10.
- **A synthetic Escape or arrow reaches neither the tooltip nor the toggle
  group without its `keyCode`**, which Material reads for both.
- **The gate's skip of a void or self-closed element was held by no case.**
  `<input>` is a control here and is void, and `mat-datepicker-toggle` and
  `mat-checkbox` are written self-closed. With the skip deleted every
  case still passed, 596 of them then, though a flag written after an
  `<input matInput>` is read as standing in it. One case holds the skip
  now, and fails with either half of it taken out.
- **A hidden flag written `aria-hidden='true'` passed the rule as first
  written.** The pattern takes either quote now. The tree holds none in
  single quotes.
- **The pattern's lookbehind was held by no case either.** It refuses a
  longer attribute name that only ends in `aria-hidden`, and with it taken
  out every case of the rule still passed. *an attribute whose name only
  ends in aria-hidden is not the literal one: a data- attribute, and an
  unbracketed attr. spelling* holds it.

## Known gaps

- **The wizard's seal and the category grade's dot are not taken up.**
  Neither is a hidden icon inside a control. The seal is a named icon
  stamped through an `<ng-template>` into a step header, the fifth rule's
  exemption, and the dot is a named `role="img"` that stands in no control
  and takes no focus. Each names itself, so a screen reader reads its
  sentence, and neither shows it to a reader who came by Tab.
  *Narrowed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  the dot is a hidden mark whose sentence the category button says
  and opens. The seal is as it was.*
- **On touch the sentence still opens only by a long press on the icon
  itself.** A press elsewhere on the control is the control's, and a tap
  leaves a focus with no indicator, which opens nothing.
- **That a prevented lift leaves the control unpressed is read on the
  simulator alone.** The cases read `defaultPrevented`; the simulator's
  touches are synthetic; a real finger was not read, nor the currency
  flag or the form on the device.
- **Where MatTooltip takes no touch, a long press on a flag does
  nothing.** It listens for touch only where the CDK's platform test
  answers iOS or Android; an iPad that reports a desktop user agent and a
  desktop touch screen are not among them. There the directive still
  prevents the lift of a press held on the flag, so the hover the browser
  would emulate at the lift, which used to open the sentence there, does
  not come, and the control is not pressed.
- **With `touchLongPressShowDelay` set to 0 every tap on a flag is
  prevented.** MatTooltip would open at once for every touch at that
  setting. The app sets no delay, so 500 applies.
- **A lift that falls between the delay by the events' clocks and the
  moment MatTooltip's own timer fires is prevented though the sentence
  never opened.** The window is a few milliseconds and errs toward not
  changing the answer.
- **A flag that leaves under the finger is out of the directive's reach.**
  The lift goes to the removed icon and never reaches the control. That
  the browser then sends no click is a reading of WebKit, not a
  measurement.
- **Under its toggle the form's sentence can cross the scroll area's
  bottom edge.** In the unit lane it closed itself in six readings of six
  with one queued picture and a 250px area. By arithmetic from the real
  dialog's measured parts, and by no reading, that is a window about 440
  to 490px tall in English. Not read in a browser.
- **The form's amount and date flags still open above.** They are
  focusable icons with their own tooltips, 0185's, and not this
  directive's; scrolled to the area's top edge they are the crossing the
  type flag had.
- **The position is held by one unit case.** The emulator lane does not
  reproduce the closing and passes with either place.
- **An open sentence does not follow a scroll of the page.** Material
  places a tooltip again on a scroll the CDK hears: the document's own, or
  that of a container registered with it. The review card's page scrolls
  inside `.main-container`, a plain element the app does not register, so
  by that reading the sentence stays where it opened while its control
  moves. The form's fields stand inside `mat-dialog-content`, which
  Material does register, so a scroll of it should place the sentence
  again, and close it once the content's edge clips it. Journey 223 saw
  that closing on the form, at the area's top edge. The rest are readings
  of the code: no case scrolls under an open sentence, and the journey's
  Page Down could not be read out of view.
  *2026-12-30: narrowed by
  [0327](0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md):
  a case scrolls the form under its open type sentence, which stays open under
  its toggle. On the card, journey 223's run of 2026-12-30 read it out of view:
  the control scrolled away and the sentence stayed open where it was. Not
  fixed, and no case scrolls the card under one.*
- **An open sentence can cover the line above its control.** The card's
  three ask for the place above, and the date, currency and type buttons
  stand in the row under the description and the amount. At 320 by 568
  with the text size at 1.3 the date's sentence covers up to 114 by 53px
  of the description and the type's up to 99 by 27 of the amount (*What
  the browser and device runs found*). Recorded, not changed; no case
  reads it.
- **Nothing here was read in view.** Journey 223's readings are of the
  page's state with its window off screen; what the eye sees of the
  sentence, and the Page Down step, are owed.
- **The one axe pass reads the control and its hidden flag while the
  sentence is open, and not the sentence.** The tooltip is drawn in the
  overlay container, outside the element the pass is given, and no spec
  runs axe over that container. The card and the form have no axe case of
  their own with a sentence open.
- **A tooltip icon with no `aria-hidden` attribute, inside a control,
  passes the gate** (*A fourteenth rule in the icon-labels gate*). So do a
  bound `aria-hidden`, a second tooltip in one control, and a flag in a
  template stamped from outside its control.
  *2026-12-30: narrowed by
  [0327](0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md):
  a second tooltip in one control fails now. The other three pass as before.*
- **No spec presses a real Tab.** The cases place focus through
  `FocusMonitor.focusVia(…, 'keyboard')` and read that the control then
  matches `:focus-visible`. A tap is staged with `focusVisible: false`,
  since Karma's events never reach the browser's own heuristic. The held
  *Continue* case calls the card's `revealFirstBlocking()` itself, with no
  key before it. And no case reads what the focus monitor answers on the
  three arrivals: each reads the indicator and the open sentence.
- **No case ran in WebKit**, which is the iOS app's web view. Whether it
  matches `:focus-visible` on the three arrivals that code makes is not
  known.
- **The picker's case waits on Material's motion.** It is the one case
  here that leaves motion on, and it waits on the picker's exit animation
  by real timers, up to four seconds a step. It was green in every kept
  run of the code as committed.
- **What closes a sentence that focus opened, other than focus and
  Escape, is Material's and is pinned by no case here**: by its source, a
  press outside the sentence, and a pointer that comes over the icon and
  leaves it.
- **No case presses Escape on the form inside a real dialog.** The form's
  case renders the form alone, over a stand-in for its dialog's reference:
  it reads the press cancelled and `close` not called on the stand-in. The
  directive's case reads that a listener on the document hears nothing.
  That a real dialog's overlay, which takes Escape itself, is passed over
  for the sentence opened after it is a reading of the CDK's dispatcher,
  and of no case.
- **The fix rests on Material as it is at 22.2.7:** `show()` returns at
  once on an empty message and cancels a pending hide on a visible tooltip,
  the overlay takes Escape only while the tooltip is visible, and the
  description is written on the tooltip's own element. The cases open
  Material's real tooltip, so a release that changed one of these fails
  them.
- **The thirteenth rule's reader has the same skip of a void or
  self-closed element, held by no case.** Its three controls are neither
  void nor commonly self-closed. It is older than this change and was not
  touched.
