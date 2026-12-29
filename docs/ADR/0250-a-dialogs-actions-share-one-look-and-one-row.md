# 250. A dialog's actions share one look and one row

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #568

Reference documentation lives in [../layout.md](../layout.md),
[../onboarding.md](../onboarding.md), [../testing.md](../testing.md),
[../accessibility.md](../accessibility.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

One kind of action looked different from dialog to dialog. *Cancel* was a
stroked button in six dialogs and a text button in eight. Two actions
stacked on a phone stood 4px apart sideways, because Material's 8px
margin between neighbours stayed on the second. A primary button's glyph
rode about 6.8px above its words in three dialogs, projected into the
label with them. The welcome's last step showed two filled primary
buttons. And the transaction form stretched its two actions across the
row, 48px tall in a one-to-two split, where every other form kept
Material's 40px buttons at the row's end. Now one rule in `src/styles.scss`
gives every dialog's action row 16px by 24px padding, an 8px gap and a
top line in `--border-primary`, leaves Material's placement alone, and
removes Material's margin between neighbours. At 480px and under a row of
two or more buttons stacks, each button the row's width, in the order it
is read: the way out above, the primary below. A way out that stands
beside a filled primary is a stroked button in every dialog. A primary
button's glyph rides in Material's icon slot, on its words' middle. The
welcome's last step holds one filled primary. The transaction form's row
is every form's row. Every per-dialog padding, gap, `!important` and
utility on an action row is gone. The finding is draft
[F5](../ui-audit/ledger-2026-11.md#f5-one-kind-of-action-looks-different-from-dialog-to-dialog)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
and a row of tracker #622.

Applies
[0245](0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md):
a global rule out-ranks the Material rule it meets by specificity, never
by the order of the sheets. The old action-row rule tied Material's on its
top line, its padding and its placement, and summed with Material's
margin between neighbours; why a tie wins in every spec and loses in the
app, and how the row met it, are 0245's. This record gives the row's look
and why, and its three selectors are counted under *The shared rule*.

Closes a gap of
[0210](0210-a-destructive-button-takes-the-error-role-mapped-once-in-the-theme.md),
whose *Known gaps* carries the line *Still open on the tracker: #568 (one
kind of action looks different from dialog to dialog)*.

Closes a gap of
[0211](0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md),
whose *Known gaps* names it: *Still open on the tracker: #568, one kind of
action looking different from dialog to dialog*. It keeps 0211's sizes. No
dialog's width, cap or named size moved. The helper the cases open their
dialogs through opens each at `dialogSize('standard')` unless the case
names another, so the lint guard 0211 wrote is met there too.

Keeps the waiting button of
[0215](0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md):
a save that waits for a connection still shows its words in the submit,
held whole in a 320px dialog in three languages for the budget form and
the transaction form. The two fixtures that hold it, rendered outside a
dialog container, now lay their row out with Material's own row
declarations, since the forms' stylesheets no longer make the row a flex
box (*Departures*).

Applies
[0241](0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md):
the three glyphs that move into the icon slot take Material's in-button
size, `1.125rem`, the type scale's `--text-lg` step, so they grow with the
text size, where in the label they stood at the icon font's own 24px.

No older record describes the transaction form's 48px buttons or its
action row. `docs/ADR/` was searched for `48px`, `submit-button`,
`cancel-button`, `dialog-actions` and *action row*: the hits are touch
targets, other rows, and the waiting words of 0215, which this record
keeps. None is amended.

Follows 0207, whose walk read the five findings in rows A38 (*Cancel*'s
two kinds), A55 (the stacked nudge), A56 (the glyphs), A76 (the welcome)
and A99 (the forms' rows), and drafted them together as F5.

## Context

### What the issue read

#568 was read in a browser against the emulators on 2026-11-21, signed in
as the seeded demo account, English, text size 1, light: computed styles
at 1024px, the stacked actions and the glyphs at 320px, the action rows
at 600 and 1024px.

- ***Cancel* came in two kinds.** The transaction form, the budget form,
  the goal form, the goal contribute dialog, the confirm dialog and the
  currency-code dialog used `mat-stroked-button`, with a 1px border; the
  recurring form, Export, the category dialog, the feedback dialog, the
  share dialog and the household's budget, goal and contribution dialogs
  used `mat-button`, with none.
- **Stacked actions were nudged 4px.** Material's `.mat-mdc-dialog-actions
  .mat-mdc-button-base + .mat-mdc-button-base { margin-left: 8px }` stayed
  on the second button when a row stacked on a phone, and nothing in the
  app dropped it. At 320px the transaction form's *Save Changes* stood at
  32 to 304 under *Cancel* at 28 to 300, past the row's content edge at
  296; the recurring form, Export and the confirm dialogs showed the same
  4px.
- **Three glyphs rode above their words.** The transaction form's *Add
  Transaction* and *Save Changes*, Export's *Export* and the feedback
  dialog's *Send* put their `mat-icon` and their words together inside an
  `@else { <ng-container> … }`, so the glyph was projected into
  `.mdc-button__label` with the words, not into the button's icon slot,
  and its middle stood 6.8px above theirs. The pages' own glyph buttons
  read within 0.3px.
- **The welcome's last step had two filled primaries.** *Add a
  transaction* and the footer's *Done* were both `mat-flat-button
  color="primary"`, and *Done* only closes the dialog.
- **The transaction form's row was its own.** Its stylesheet gave
  `.cancel-button` `flex: 1` and `.submit-button` `flex: 2`, both
  `height: 48px`. At 600px *Cancel* spanned 74 to 235 and *Add
  Transaction* 255 to 526, 48px tall; the budget, goal, recurring and
  household budget forms' actions stood at the row's end, 40px tall.

The issue's acceptance criteria, each answered under *Where it is held*:

1. Every dialog's *Cancel* computes one button kind.
2. At 320px, two stacked actions share one left edge.
3. A primary button's glyph and words share a middle within 1px.
4. Each step of the welcome holds at most one filled primary button.
5. The forms' action rows share one height and one placement.

### What was read in the code

Twenty dialogs hold a `mat-dialog-actions`, and the welcome holds one
with its step counter in it. Ten of those rows were restyled on their
own:

- the category form, `padding: 16px 24px !important`;
- the budget form, `@apply flex justify-end gap-2` and a border colour;
- the goal form and the goal contribute dialog, `!px-6 !pb-4 gap-2` on
  the element;
- the currency-code dialog, `gap-3`;
- the confirm dialog, `mt-6 gap-3`;
- the recurring form, padding and gap with `!important`, and on a phone
  `padding: 12px 16px !important`, `flex-direction: column` and every
  button `width: 100%`;
- Export, the same on a phone but `flex-direction: column-reverse`, which
  put *Export* above *Cancel* on screen while focus still met *Cancel*
  first;
- the transaction form, its own `.dialog-actions` rule (above);
- and the welcome, `!px-6 !pb-4`.

The global sheet's own rule was `.mat-mdc-dialog-actions { padding: 16px
24px; gap: 8px; border-top: 1px solid var(--border-primary);
justify-content: flex-end; }`, one class against Material 22.2.7's one
class. 0245 reads what that cost: the top line drawn in specs and never
in the app, and Material's 8px margin between neighbours added to the
app's 8px gap.

### Why no case saw it

Every dialog's spec builds its dialog with `createComponent`. That loads
none of Material's dialog-container rules: in a spec the row is not even
a flex box, Material's margin rule is not in the page, and Material's
transparent line never meets the app's. A case reading a row there reads
a row no app draws, so none could have gone red on the nudge, the line or
the placement. And no case read a button's kind across dialogs, or a
glyph's middle against its words'.

## Decision

### The shared rule

`src/styles.scss`, from line 466 (`e9bcadb4`):

```scss
mat-dialog-actions.mat-mdc-dialog-actions {
  padding: 16px 24px;
  gap: 8px;
  border-block-start: 1px solid var(--border-primary);
}

:root mat-dialog-actions.mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base {
  margin: 0;
}

@media (max-width: 480px) {
  mat-dialog-actions.mat-mdc-dialog-actions:not(.onboarding-actions):has(.mat-mdc-button-base ~ .mat-mdc-button-base) {
    flex-direction: column;
    align-items: stretch;
    padding: 12px 16px;
  }
}
```

- **The row.** 16px by 24px padding, an 8px gap and a 1px top line in
  `--border-primary`. The line was drawn in specs only before, where the
  app's rule came after Material's; in the app Material's `border-top:
  1px solid transparent` came later and won. Drawn as
  `border-block-start`, it is new in the app.
- **Material's placement is left alone.** The old rule's
  `justify-content: flex-end` is gone. Material places a row at the end
  by default, and its `[align=…]` rules place it elsewhere, so the
  confirm dialog's `align="center"` keeps its pair centred.
- **Material's margin between neighbours is removed**, on both sides, by
  `margin: 0`. A gap between two buttons is the row's 8px alone.

Each selector against the Material rule it meets, from
`node_modules/@angular/material/fesm2022/dialog.mjs`:

| Ours | Weight | Material's | Weight |
|---|---|---|---|
| `mat-dialog-actions.mat-mdc-dialog-actions` | (0,1,1) | `.mat-mdc-dialog-actions` | (0,1,0) |
| `:root mat-dialog-actions…` `+` reset | (0,4,1) | `.mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base` | (0,3,0) |
| the same | (0,4,1) | `[dir=rtl] .mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base` | (0,4,0) |
| the phone stack, `…:not(…):has(…)` | (0,4,1) | `.mat-mdc-dialog-actions[align=center]` | (0,2,0) |

The `:root` is what lifts the reset over Material's right-to-left rule,
which weighs a class more than its left-to-right twin, without asking for
a `dir` on any ancestor. Material's `.mat-button-base` twins of both
margin rules match no button in Material 22, and the reset does not name
them. The stack's weight counts its `:not()` argument and the more
specific of its `:has()` argument's selectors, two classes; it sets no
placement, so the `[align=center]` rule is met only in the count.

### The phone stack

At 480px and under, a row that holds two or more Material buttons becomes
a column with 12px by 16px padding, and `align-items: stretch` makes each
button the row's width. No rule is set on the buttons: a Material button
is an `inline-flex` box, blockified as a flex item, and stretches.

- **The condition.** `:has(.mat-mdc-button-base ~ .mat-mdc-button-base)`
  takes a row that holds one Material button followed by another. Both a
  `button` and an `a` with Material's button directive carry
  `.mat-mdc-button-base`, so the receipt viewer's link and *Close* count
  as two.
- **The order read is the order on screen.** The column keeps the order
  of the template, which puts the way out first in every dialog that has
  a pair: the way out stands above and the primary below, next to the
  thumb, and focus meets them in the order the eye does. Export's
  `column-reverse`, which broke that, is gone.
- **A lone button is neither stacked nor stretched.** The note, *Receipt
  images*, Smart Search and the camera before a photo is taken hold one
  button, which the condition does not take: it keeps its width at the
  row's end.
- **The welcome's row is left out by name**, `:not(.onboarding-actions)`.
  Its row holds the step counter, a spacer and its buttons, laid out by
  its own stylesheet, and it takes the shared padding, gap and line but
  not the stack.
- **Export's hint stands under its buttons at both widths.** The hint,
  shown when there is nothing to export, already carried `flex: 1 1 100%`
  in Export's stylesheet, so in the wide row, which Material lets wrap,
  it takes its own line under the buttons, and in the column it is the
  last child, on the row's start edge and its width. Nothing was added
  for it.

### Every per-dialog override is gone

`e9bcadb4` removes, file by file:

- `category-form-dialog.component.scss`: `mat-dialog-actions { padding:
  16px 24px !important; }`.
- `budget-form.component.scss`: `mat-dialog-actions { @apply flex
  justify-end gap-2; border-color: var(--border-primary); }`. Its spinner
  rule stays, and no `align` was added to its template: Material's end
  is the default.
- `recurring-form-dialog.component.scss`: the wide block's `padding: 16px
  24px !important; gap: 8px`, and the phone block's `padding: 12px 16px
  !important`, `flex-direction: column` and `button { width: 100% }`.
- `export-dialog.component.scss`: the wide block's `padding: 16px 24px
  !important` and `gap: 8px`, and the phone block's `padding: 12px 16px
  !important`, `flex-direction: column-reverse` and `button { width:
  100% }`. Its glyph margin went later, with the glyph (below).
- `goal-form.component.html` and `goal-contribute-dialog.component.html`:
  `class="!px-6 !pb-4 gap-2"` (`align="end"` stays).
- `currency-code-dialog.component.html`: `class="gap-3"` (`align="end"`
  stays).
- `confirm-dialog.component.html`: `class="mt-6 gap-3"` (`align="center"`
  stays). The `.mt-6` drew 24px over the row in specs alone, and is
  0245's.
- `onboarding-dialog.component.html`: `!px-6 !pb-4`; `onboarding-actions`
  stays, and so does its stylesheet's `.onboarding-actions { display:
  flex; align-items: center; gap: 8px }`, the welcome's own layout, whose
  gap equals the shared one.

The transaction form's row went in its own commit (below).

**The gate records that moved.** `scripts/check-stylesheet.mjs`'s
`RECORDED` lost `.\!pb-4`, `.gap-3` and `.mt-6`, the three utilities whose
last use this removed (`e9bcadb4`); `!px-6` and `gap-2` are used elsewhere
and stay. `scripts/check-direction.mjs`'s `BASELINE` did not move for the
rows, since nothing removed from them was a physical property the gate
counts; it moved when the glyphs' margins went (`f6dafb94`): the
transaction form's stylesheet from 13 hits to 12, and Export's from 2
to 1.

### A way out beside a filled primary is stroked

`aa34c26b` turns eleven buttons from `mat-button` into
`mat-stroked-button`, and changes nothing else on them: *Cancel* in the
feedback dialog, the category form, the share dialog, the recurring form,
Export, and the household's contribution, budget and goal dialogs; the
camera's *Cancel* and *Retake*; and the receipt limit dialog's *Close*,
in its inline template.

The rule: a way out that stands beside a filled primary is a stroked
button. So *Cancel* is stroked in every dialog that has one, the six that
already were among them, and so are *Retake* beside the camera's
*Process* and the receipt limit's *Close* beside *Manage images*. The
camera's *Cancel* is stroked in the state where it stands alone too, so
one control keeps one look across the dialog's states. A *Close* with no
filled primary beside it stays a text button: the note's, the receipt
viewer's beside its text link, *Receipt images*', Smart Search's. The
welcome's *Back* and *Skip* stay text, as a stepper's quiet moves.

### A primary button's glyph rides in the icon slot

`f6dafb94` moves three buttons' glyphs: the transaction form's submit
(*add* when adding, *save* when editing), Export's *Export* (*download*)
and the feedback dialog's *Send* (*send*). In each, the `<ng-container>`
that held the glyph and the words together is gone, and before the
button's existing `@if (busy) { spinner, words } @else { words }` stands
`@if (!busy) { <mat-icon>…</mat-icon> }`: a block with one root element,
which Angular projects as that element. So the glyph is the button's
direct child and Material's `mat-icon` content slot takes it, before the
label, with Material's margins on a filled button, 8px after and -8px
before. The words stay in the label. The spinner and the waiting words
are not touched: while the action runs the spinner stands first in the
label and no glyph shows.

The glyphs' own margins go: the transaction form's `.submit-button
mat-icon { margin-right: 8px }` and Export's `mat-dialog-actions button
mat-icon { margin-right: 4px }`. The feedback dialog had none.

The visible consequence: the three glyphs now take Material's in-button
size, `font-size: 1.125rem` on a `1.125rem` box, 18px at text size 1,
where in the label they were the icon font's default 24px. They are
smaller, and they grow with the text size as their words do.

### The welcome's last step holds one filled primary

`db6dcc93`: on the last step, *Done* (`.done-action`) is
`mat-stroked-button` with no `color`, as the app's other stroked ways out
carry none. *Add a transaction* (`.start-add`) stays the one filled
primary, beside the stroked *Scan a receipt* (`.start-scan`). On the first
two steps the footer's button is *Next*, filled, as before. The class,
the handler, the words and the order of focus are unchanged.

### The transaction form's row is every form's row

`8cff9b80` removes the form's row rule and nothing else of its
stylesheet:

| Removed | Now given by |
|---|---|
| `.dialog-actions { display: flex }` | Material's row, `display: flex` |
| `gap: 12px` | the shared rule, 8px |
| `padding: 16px 24px !important` | the shared rule |
| `border-top: 1px solid var(--border-primary)` | the shared rule's `border-block-start` |
| `margin: 0 !important`, `flex-shrink: 0` | Material's row |
| `.cancel-button { flex: 1; height: 48px }` | Material's button, as wide as its words, 40px |
| `.submit-button { flex: 2; height: 48px }` | the same |
| on a phone, `.dialog-actions { padding: 12px 16px !important; flex-direction: column }` | the phone stack |
| on a phone, `.cancel-button, .submit-button { flex: none; width: 100% }` | the phone stack's `align-items: stretch` |

The three classes stay in the template, as the hooks the form's specs and
a smoke case select, and so do `.submit-button mat-spinner`'s rule and
the phone block's rules for `.dialog-content`, `.amount-row` and
`.currency-field`. The row now holds Material's 40px buttons at its end,
8px apart; each keeps Material's 48px touch target. On a phone it stacks
as the others do: *Cancel* above, the submit below.

The English waiting button, *Saving… waiting for a connection*, takes two
lines in a 320px dialog under the phone rule and is 54px tall there, as
it was before the change; the global `button.mdc-button { min-height:
fit-content }` lets it grow. Japanese and Chinese hold one line, 40px.

The form's *Cancel* was already stroked; its kind is held only by this
row's cases.

### The spec helpers

`src/app/core/services/testing/dialog-actions.ts` (`baae3314`), exported
from the testing index:

- **`readDialogActions(component, config, read, prepare?)`** opens the
  component through a real `MatDialog`, so Material's dialog sheet is in
  the page as it is in the app. A fixture built with `createComponent`
  has none of it, and a case there cannot go red on the nudge or the
  line. The `MatDialog` is made in an environment injector of its own
  under the TestBed's, with an injector between them that answers
  `MatDialog` with `null`: several specs stand a spy in for `MatDialog`,
  and a real one would otherwise take that spy for its parent dialog and
  throw. `prepare` puts the open dialog in the state a case reads (a
  photo taken, an export running); after it a change detection pass and
  two frames go by; `read` then runs inside `withAppCascade`, the sheet
  order the build gives (0245), with the dialog's container. The dialog
  is closed and both injectors destroyed after, whether the case passed,
  failed or threw.
- **`actionRowLook(root)`** reads the one row under `root`, and throws
  with none or two: its padding on four sides, its gaps, its top line
  and `--border-primary` resolved through a probe, its placement,
  direction and content width, and each button in DOM order with its
  kind (text, filled, stroked, raised, tonal or icon, from Material's
  host classes), words, margins, start edge in the row's direction, top,
  width and height; and any other child that draws a box, such as
  Export's hint.
- **`stackedLook(root)`** reads the same under the phone rule. Karma's
  window is 756px wide, so the rule never applies there. The helper finds
  the rule under `max-width: 480px` through `rulesUnder`, asks
  `row.matches(rule.selectorText)`, so the `:has()` and the `:not()`
  decide whether it takes the row, and if it does, lays its declarations
  inline on the row for the reading and puts them back after. It is
  synchronous on purpose: `underRule` restores after an `await`, and
  `withAppCascade` takes a synchronous function.
- **`expectSharedRow`, `expectStacked`, `expectNotStacked`**: the three
  assertions every case uses. A stacked row is a column with 12px by 16px
  padding, every button on the content box's start edge and as wide as
  it, one under another in DOM order.

`src/app/core/services/testing/button-glyph.ts` (`d10df743`,
`63d6b037`): `expectGlyphInIconSlot(host, button, name)` pins Verdana on
the host and holds the glyph's parent to the button, the glyph before the
label and not in it, its inline margins to Material's 8px after and -8px
before, and its vertical middle within 1px of the middle of the words'
own text, read by a range over the label's text node. A review found that
a collapsed button would pass on two empty rects; the words' rect and the
glyph's box must now each have a width and a height, and a missing label
fails while the checks that need only the glyph still run.

### Where it is held

**The helper**, `src/app/core/services/testing/dialog-actions.spec.ts`,
describe *dialog-actions*, over small dialogs of its own opened through
`MatDialog` (`baae3314`):

1. *tells the six kinds of Material button apart, in DOM order*
2. *reads a row as the app lays it out: the shared padding, gap and line,
   no margin, Material's end placement, the buttons left to right*
3. *throws when the root holds no row, or two*
4. *stacks a row of two under the phone rule, a link among them, and
   leaves a lone button and the welcome alone*
5. *reads 0 margin on both sides of every button under dir=rtl, the gap
   alone between them, under the app's sheet order*

and in its nested describe *the global sheet*:

6. *holds the shared rule once, on one element and one class, over
   Material's one class*
7. *removes Material's margin between neighbours by a selector that
   counts more than both of Material's margin rules, its [dir=rtl] one
   included*, counting the reset at (0,4,1) against the two Material
   rules read from the CSSOM at (0,3,0) and (0,4,0)
8. *holds the phone stack under 480px, the welcome left out by name*

**Each dialog's row**, one case each, through `readDialogActions` and the
three assertions (`baae3314`). *gives its actions the shared row, and
stacks them on one edge under the phone rule*, in the specs of the
category form, the feedback dialog, the share dialog, the camera (a photo
set in `prepare`, so *Retake* and *Process* show), the budget form, the
goal form, the goal contribute dialog, the recurring form, the three
household dialogs, the currency-code dialog, and the receipt limit
dialog, in a spec of its own,
`src/app/features/transactions/receipt-images/receipt-limit-dialog.component.spec.ts`.
And:

- the receipt viewer: *gives its actions the shared row, and stacks its
  link and Close on one edge under the phone rule*;
- the note, *Receipt images* and Smart Search: *gives its lone action the
  shared row, and leaves it unstacked and unstretched under the phone
  rule*;
- Export, opened over no transactions so the hint shows: *gives its
  actions the shared row and stacks them under the phone rule, its hint
  under the buttons at both widths*;
- the confirm dialog: *gives its pair the shared action row, centred
  above 480px with no margin over it, and stacks it under the phone
  rule*, with `justify-content: center` and a row `margin-top` of 0;
- the welcome: *gives its actions the shared padding, gap and line, and
  the phone rule leaves its row unstacked, each button at its own width*
  (its title reworded in `5a3f552b`: it had claimed the step counter's
  place, which the case does not read).

**Each way out's kind** (`3570629d`), the kinds read off the row in DOM
order:

- *its way out is a stroked button beside the filled primary*: the
  feedback dialog, the category form, the share dialog, the recurring
  form and the three household dialogs;
- Export: *holds its way out to a stroked button beside the filled
  primary, while it exports too*, read at rest and with `isExporting`
  set;
- the camera: *holds its way out stroked: Cancel alone with no image,
  Retake beside the filled Process with one*;
- the receipt limit dialog: *its Close is a stroked button beside the
  filled Manage images*;
- the note, *Receipt images* and Smart Search: *its Close is a text
  button, and no button of its row is filled*;
- the receipt viewer: its row case, *gives its actions the shared row,
  and stacks its link and Close on one edge under the phone rule*, reads
  both as text buttons; a second case that repeated the reading was
  removed in `5a3f552b`;
- the goal form, the budget form, the goal contribute dialog, the
  currency-code dialog and the confirm dialog, already stroked: one
  line added to their row case, the first button stroked.

**The glyphs** (`d10df743`), Verdana pinned:

- `feedback-dialog.component.spec.ts`, under *the Send button*: *holds
  its glyph in the icon slot, level with its words, at text size 1*, and
  at 1.3; *names the button by its words alone*; *shows no glyph while it
  sends, the spinner first in the label before the words*.
- `export-dialog.component.spec.ts`, under *the Export button*: the same
  three, the last *shows no glyph while it exports, the spinner first in
  the label before the words*. Export's older spinner cases stay green
  unchanged.
- `transaction-form.component.spec.ts`, under *the submit button*: *holds
  its add glyph in the icon slot, level with its words, at text size 1*,
  and at 1.3, and the same for edit; *names the add button by its words
  alone*, and the edit; *shows no glyph while the add save runs, the
  spinner first in the label*, and the edit.

**The welcome**, `onboarding-dialog.component.spec.ts`, under *one filled
button a step (real template)* (`fd305201`): *holds Next as the one filled
button on the first step*; *holds Next as the one filled button on the
middle step*; *holds Add a transaction as the one filled button on the
last step, Done stroked beside it*; *keeps the last step in the same
order of focus and Done under the same words*.

**The transaction form**, `transaction-form.component.spec.ts`, under
*its action row, opened as a dialog: the row every form has*, at the
`form` size (`a33d21c4`):

- *gives its actions the shared row, Material's 40px buttons each as wide
  as its words at the row's end, adding*, and *editing*: *Cancel*
  stroked and the submit filled, each 40px tall and narrower than the
  row, the submit's end on the row's end, 8px between them, one line,
  each touch target 48px;
- *stacks its two actions on one edge under the phone rule, Cancel first,
  adding*, and *editing*;
- *holds what the budget and goal forms' cases hold, through the same
  helpers (the shared padding, a stroked way out and the same stack),
  and beyond them Material's 40px height and the row's end*;
- *keeps the shared row while it submits, the spinner held inside the
  submit*;
- *keeps the shared row while it waits for a connection, the spinner and
  the waiting words held inside the submit, wide, and stacked at 320px
  where the submit may grow past 40px to hold its words, in en*, and in
  ja and tc.

**Gates.** `npm run stylesheet:check` and `npm run direction:check` pass
at their moved records; `npm run material:check`, `npm run
truncation:check`, `npm run font-size:check` and `npm run
icon-labels:check` pass unchanged.

**The criteria, one by one.**

1. ***Cancel* computes one kind.** Stroked in every dialog that has one,
   held by the kind cases, the transaction form's in its row cases.
2. **Two stacked actions share one left edge at 320px.** `expectStacked`
   holds every button of every stacked row on the content box's start
   edge and at its width, under the phone rule laid inline. Journey 179
   read it at 320px in the app, one start edge and one width, 288px or
   240px, in every pair.
3. **A glyph and its words share a middle within 1px.** Held for the
   three buttons at text sizes 1 and 1.3.
4. **One filled primary a step.** Held for the welcome's three steps.
5. **The forms' rows share one height and one placement.** Each form's
   row is held to the shared padding and Material's end; the transaction
   form's buttons to Material's 40px. The three forms are compared
   through the same expected values (*Known gaps*).

### What was read

In Karma, in Chrome Headless in a 756px window on one Mac, under
`withAppCascade`, with Verdana pinned where a width is read.

**Red before the row.** With the shared rule and the removals reverted,
26 of 806 cases failed: all twenty dialog cases and six of the helper's
eight (the two that passed read the kinds and the throws, which the
change does not set). In the confirm dialog: the top line
`rgba(0, 0, 0, 0)` where `rgb(229, 231, 235)` was expected, *Confirm*'s
`margin-left` 8 where 0 was, no phone rule, the row's direction `row`
where `column` was, and its top padding 16 where 12 was.

**Material's end, as Chrome writes it.** A row placed by Material's
`flex-end` computes `justify-content` as `flow-end` in this Chrome, so the
helper's case holds the end by geometry, the last button's end on the
content box's end, and not by the string. `center` computes as written.

**The glyphs' middles**, the glyph's against the words', in px from the
top of Karma's page, before and after:

| Button | Size 1, before | Size 1, after | Size 1.3, before | Size 1.3, after |
|---|---|---|---|---|
| the form's submit | 1077.5 / 1084 | 1080 / 1080 | 1140.33 / 1145.33 | 1143.98 / 1143.33 |
| *Export* | 669.5 / 676 | 672 / 672 | 747.23 / 752.23 | 750.89 / 750.23 |
| *Send* | 444.5 / 451 | 447 / 447 | 492.75 / 497.75 | 496.41 / 495.75 |

Before, each glyph stood 5 to 6.5px above its words; after, within
0.66px. The red runs failed on *Expected 6.5 to be less than or equal 1*
and on the glyph's parent, place and margins.

**The transaction form's row**, opened through `MatDialog` at the `form`
size, 500px, its content box 452px wide (468px under the phone rule). The
words on *Cancel* are its spec's stub key, so the widths below are those
of the stub:

- before, wide, adding and editing: padding 16/24, gap 12, *Cancel* 48px
  tall and 164 wide at the start, the submit 48 by 276 at 176, the
  one-to-two split across the row;
- before, the phone rule laid on the row: padding still 16/24, since the
  form's `!important` beat the shared rule, gap 12, a column, *Cancel*
  31px tall and the submit 29px, each 452 wide;
- after, wide, adding: padding 16/24, gap 8, *Cancel* 40 by 160.8 at
  18.2, the submit 40 by 265 at 187, its end at 452; editing: *Cancel* at
  32, the submit 40 by 251.3 at 200.7, its end at 452;
- after, the phone rule: padding 12/16, gap 8, a column, each button 40px
  tall and 468 wide at the start, *Cancel* at top 0 and the submit at 48;
- each button's touch target 48px tall, wide and stacked.

**The form while it waits**, the catalogs' words: at 500px *Close* and
the submit stand at the row's end, 40px tall, on one line, in en, ja and
tc; in a 320px dialog under the phone rule, its content 288px wide, the
Japanese and Chinese submits are 40px tall and the English one 54px, on
two lines, its words and spinner inside its box in all three.

**Between the shared rule and the form's own row**, from `e9bcadb4` to
`8cff9b80`, the form's two buttons stood 12px apart in the app: the
shared reset took Material's 8px margin away, and the form's own 12px gap
still stood.

## What was rejected

- **Text buttons for every way out.** Beside a filled primary, a text
  button reads as a link more than as a button. The stroked kind keeps
  the way out a button, with a boundary of its own, while the filled
  primary stays the strongest control in the row; six dialogs, the most
  used among them, already drew it.
- **Stroking every way out, a lone *Close* included.** A stroked *Close*
  with nothing filled beside it would be the strongest control in its
  row and draw the eye from the content; text is the quiet kind, and
  there is nothing to tell it apart from.
- **Removing Material's margin with `!important`**, or by a selector of
  equal weight. The first is the habit this record removes from eight
  dialogs; the second wins only by the order of the sheets (0245).
- **`column-reverse` on a phone**, primary above, as Export had. It puts
  the primary at the top for the eye and second for focus. The column in
  reading order puts the primary at the bottom, next to the thumb, and
  focus and eye agree.
- **Stacking the welcome's row.** Its counter and spacer are part of the
  row; stacked, the counter would stand above *Next* as if it were a
  control.
- **Keeping the transaction form's 48px row** as the most used dialog's
  own. #568's last criterion asks for one height and one placement; the
  48px target stays as Material's touch target, so a tap lands as
  before.
- **Moving the glyph with CSS**, nudging it down inside the label. The
  slot is Material's own place for it, centres it on the words at any
  text size, and takes Material's spacing; a nudge would be a measured
  number for one font.

## Consequences

- **Every dialog's actions draw a top line in the app**, in
  `--border-primary`, which they drew only in specs before.
- **The gap between two buttons is 8px**, where in the app it was
  Material's 8px margin and the row's 8px gap together.
- **On a phone every row of two or more buttons stacks**, with the way
  out above. In the recurring form and Export, which stacked before, the
  padding is the same and Export's order is reversed: *Cancel* is now
  above *Export*.
- **Eleven ways out gain a 1px stroke**, and the welcome's *Done* on its
  last step loses its fill.
- **The three glyphs are 18px**, not 24px, at text size 1, and grow with
  the text.
- **The transaction form's actions are shorter and stand at the end.**
  The app's most used dialog changes its look: two content-wide 40px
  buttons at the row's end in place of two 48px buttons across the row.
- **The confirm dialog is 24px shorter in a spec's page**, where `.mt-6`
  drew (0245). In the app it is as it was, but for the top line.
- **A new dialog's row needs nothing.** It takes the look, the gap and
  the stack from the shared rule; a per-dialog override on an action row
  has no reason to exist.

## Departures from the issues and the plan

- **The helper opens a real dialog**, which the plan did not have. The
  plan's helper read a row through `underRule`; every dialog spec built
  its dialog with `createComponent`, where Material's dialog rules are
  absent and no case could go red. `readDialogActions` was written for
  it, and `stackedLook` lays the phone rule inline itself, since
  `underRule` restores after an `await` and the reading runs inside
  `withAppCascade`, which takes none.
- **The receipt limit dialog's case stands in a small spec of its own**,
  not in the transaction form's, where the plan placed it. There the
  dialog is only an argument to a spied `open`; its own spec opens it.
- **The transaction form's stroked *Cancel* was held only when its row
  was done.** The kinds' commit added no case for it, since its *Cancel*
  was already stroked; the row's cases hold it.
- **Between the shared rule and the form's own row, the form's buttons
  stood 12px apart in the app**, two commits apart (*What was read*). No
  case pinned the distance in between.
- **`check-direction.mjs`'s record moved with the glyphs, not with the
  rows.** The plan expected Export's row and the form's row to move it;
  nothing removed from either was a property the gate counts. The
  glyphs' margins were.
- **Two fixtures gained Material's row declarations.** The budget form's
  and the transaction form's 320px waiting-words cases render the form
  outside a dialog container; with the forms' `display: flex` gone their
  rows stood inline, and their stand-ins for Material's row rule now
  carry its display, alignment, margin and placement. Their assertions
  are unchanged. The transaction form's stand-in was later deleted
  (`d945c4ad`): a real dialog at 320px holds its claim, the waiting words
  inside each button, and pins each language's button height there. The
  budget form's stands.
- **The issue's *Cancel* in one kind** is met by a rule wider than
  *Cancel*: every way out beside a filled primary, *Retake* and a *Close*
  among them, is stroked, and a lone *Close* stays text.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 179](../e2e.md#179-a-dialogs-actions)), the second of
the code tree at `c34843e2`, over every dialog the app opens that the seed
reaches, at 1024 and 320px, in English and then in Japanese. At 1024px
every row was 16px 24px with an 8px gap and a 1px line, its buttons 40px
tall with no margin, *Cancel* stroked beside the filled primary at the
end, a lone *Close* text and the camera's lone *Cancel* stroked, and the
three confirms kept their centred pair. At 320px every pair stacked,
12px 16px, *Cancel* above the primary on one start edge and at one
width, 288px or 240px, while a lone button kept its row and its width.
The three glyphs were 18px, 0.25px from their words' middle and 8px from
them. The welcome held one filled button on each step, its row a row at
both widths. The receipt viewer and the receipt limit's dialog were not
reached: the seed holds no receipt photo, and the limit needs the quota
spent; their specs and the smoke case stand for them.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 25
frames in 400 ms ([journey 179](../e2e.md#179-a-dialogs-actions)): the
welcome on Alex's first boot and replayed at 320px, by real clicks, and 28
dialogs at each width in English and in Japanese, each opened from its own
door by a script's click. Every row, kind, height, glyph, stack and width
read as above; the confirms' centred pair 59.1, 92.6 and 89px in English.
The typed confirm of delete all was not entered.

## Known gaps

- **The stack's weight is counted, not cascaded.** `stackedLook` lays
  the phone rule's declarations inline, so no case shows the stack
  winning by the sheet's own cascade; the helper's spec holds its
  selector and its declarations.
- **The helper's close could wait forever** on a dialog that closes
  itself during `prepare`: its `finally` awaits `afterClosed` after
  calling `close`, and does not ask the dialog's state first.
- **The glyph helper's margin check holds in left-to-right only**, and
  would also pass an app rule that set the same 8px.
- **The three forms' looks are compared through shared expected values**,
  not field by field. The case *holds what the budget and goal forms'
  cases hold, through the same helpers* opens the transaction form alone
  and holds it to the values the budget form's and the goal form's cases
  hold theirs to.
- **The budget form's 320px waiting-words stand-in is a hand copy** of
  Material's row rule. The transaction form's was deleted (`d945c4ad`),
  a real dialog at 320px holding the same claim; the budget form's stands
  until it is opened as a real dialog or dropped.
- **The waiting button's height at 320px**, in the transaction form's
  real dialog, is pinned in Japanese and Traditional Chinese at 40px for
  both buttons, their words on one line, and in English at 40px for
  *Close*, the submit held taller than 40px to hold its words on two
  lines. The English submit's height is held as more than 40px, not as a
  figure, and no case holds that it was 54px before the change too.
- **The helper's spec pins an exact `cssText` string** for the phone
  rule's declarations, so a reordering of the same declarations fails it.
- **A future case that pins `justify-content: flex-end` as a string**
  will fail in this Chrome, which writes `flow-end`.
- **The welcome's *Done* words case** holds the stub's key, not the
  catalog's word, and the welcome's spec repeats the helper's kind
  mapping, which the helper does not export.
- **A browser without `:has()`** does not stack a row: it stays
  Material's wrapping row, its buttons at their own widths.
  *2026-12-29: accepted in
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)
  (#673): nothing is cut there, and no fallback is written.*
- **Material's forced-colours line.** Material sets the row's top line to
  `CanvasText` in forced colours, by one class; the shared rule's line,
  one class and one element, out-ranks it there too. The forced-colours
  lane has not read a dialog's row.
  *Closed by
  [0319](0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md):
  the lane reads the row's line.*
- **Widths in ja and tc with a stroked *Cancel*.** Export's, the
  camera's and the household dialogs' width cases have not been run in
  Japanese and Chinese with the stroked *Cancel* under a narrower face
  such as the Linux runner's.
- **What the emulator lane reads of the rows, and what it does not.**
  `dialog-sizes.smoke.spec.ts` (`61707616`) holds a stroked *Cancel*, the
  shared row and the phone stack's one start edge in five dialogs, each
  opened from its page: the transaction form, Export and feedback, the
  primary's glyph in its icon slot, and the recurring form and *Delete
  all transactions*' confirm. `app.smoke.spec.ts` holds the welcome's
  last step with one filled primary, *Add a transaction*, and *Done*
  stroked. The other dialogs' rows are read on the emulators only by
  journey 179. Neither the lane nor the journey reads the width a button
  gains or loses when the spinner replaces its glyph while it is busy,
  or the glyph's margins in right to left; journey 179 read the start
  padding with a glyph in the slot, 16px in the transaction form and
  Export.
