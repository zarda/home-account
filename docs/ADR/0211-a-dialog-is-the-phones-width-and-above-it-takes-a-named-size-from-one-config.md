# 211. A dialog is the phone's width, and above it takes a named size from one config

**Status:** Accepted, implemented · **Date:** 2026-12-03 · **Issues:** #567

Reference documentation lives in [../layout.md](../layout.md),
[../ui-overflow.md](../ui-overflow.md) and [../accessibility.md](../accessibility.md).

On a phone every dialog is now the window's width, edge to edge. From 600px
up a dialog takes one of six named sizes, each a cap with at least a 16px
gutter, and no call to `MatDialog.open` passes a width of its own; a lint
guard refuses one. The finding came from the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and is a row of tracker #622.

## Context

`provideAppDialogs()` in `core/config/dialog.config.ts` gave every dialog
`width: 'min(480px, calc(100vw - 32px))'` and `maxWidth: 'calc(100vw - 32px)'`,
a 16px gutter. A call that passed its own `width` and `maxWidth` replaced
both, and many did: six width literals stood at 31 call sites.

- Seven dialogs opened at `width: '100%'` under a `maxWidth` of 400, 500 or
  520px: the goal form and the contribute dialog, the recurring form (from
  Recurring and from Insights' recurring list), Export, and the household's
  budget, goal and contribution dialogs through `PLAN_DIALOG_CONFIG` in
  `household-plan-form.ts`. In any window narrower than the cap they touched
  both edges.
- The transaction form, the budget form, *Receipt images*, Smart Search, the
  command palette, the welcome and the camera dialog passed
  `maxWidth: '95vw'`.
- The rest took the default.

So one kind of door stood three ways. At 320px the full-width dialogs stood
at 0 and were 320px wide, the 95vw ones at 8 and 304px wide, and the confirm
dialogs, the category dialog and the feedback dialog at 16 and 288px wide.
At 375px a full-width dialog was 375px, the confirm dialog 343px at 16, and
the transaction form 356px at 9. From 600px up no dialog ran edge to edge.

**Why no gate saw it.** Each dialog's spec, where it had one, pinned that
dialog's own literal, and nothing read the call sites together.

## Decision

### Edge to edge on a phone

The owner chose that on a phone every dialog is the window's width, edge to
edge, over a 16px gutter on every one. "A phone" is the app's own
breakpoint, under 600px (`bp.mobile`, `max-width: 599.98px`), the width at
which the shell's own layout changes, so a dialog and the page behind it
change together. A dialog's corners keep their radius.

### Sizes are CSS variables

`src/styles.scss` declares seven variables on `:root`: one width for each
named size and `--dialog-max-width`. From 600px up each width is
`min(<cap>, calc(100vw - 32px))` and the max width `calc(100vw - 32px)`;
under `bp.mobile` all seven are `100vw`. They are variables because a
dialog's options are strings handed to the overlay pane once, and a string
cannot hold a breakpoint; a variable can be redefined under one. CDK writes
`var(--dialog-width-…)` onto the pane untouched, and the pane resolves it
from the root. None is `!important`, so a dialog that styles its own pane is
not overruled.

The six names keep the six caps that existed, so nothing above 600px moved:

| Name | Cap |
|---|---|
| `compact` | 400px |
| `standard` | 480px, the default |
| `form` | 500px |
| `roomy` | 520px |
| `wide` | 560px |
| `viewer` | 720px |

`dialog.config.ts` exports `DIALOG_SIZES`, the `DialogSize` type and
`dialogSize(name)`, which returns `{ width: 'var(--dialog-width-<name>)' }`
for a call to spread: `{ ...dialogSize('form'), data }`. The defaults give
`var(--dialog-width-standard)` as the width and `var(--dialog-max-width)` as
the max width, which no call passes and so is always in force. A dialog of
the standard size names none. Each old literal maps to the size of its cap:
a `width: '100%'` with a 520px cap became `roomy`, a `95vw` with nothing
else became the default.

### A lint guard refuses a width at a call site

`eslint.config.js` holds a `no-restricted-syntax` selector that refuses a
`width`, `maxWidth` or `minWidth` key, bare or quoted, in the object literal
a `.open(…)` call is given. It is appended to the app block's array and
restated in the analytics transport's block, which replaces that array.
Specs resolve neither block. `scripts/check-lint-guards.mjs` carries its own
copy of the selector, lists it under both populations, and its self-test
holds ten cases: a width, a max width, a min width and a quoted key refused
once each, and once in the analytics transport; a spread named size, a
width in a spec, `window.open` with a features string, a snack bar's
`open` with options, and a width in an object that is no `.open` argument,
each passing.

The guard reads only a property written in the literal passed to the call.
A config held in a constant, or spread in from one, is not seen. That is why
`PLAN_DIALOG_CONFIG` was deleted, not renamed: the household's three plan
dialogs spread `dialogSize('roomy')` at their call.

### Where it is held

`theme-aliases.spec.ts`, *the dialog size variables*, reads the stylesheet:
each named width is `min(<cap>, calc(100vw - 32px))` and `100vw` under the
phone breakpoint, the max width likewise, and none of the seven is
`!important`. `dialog.config.spec.ts` holds the six names to the six
variables, `dialogSize` to its width and nothing else, a named size
replacing the default width but not the max width, and a dialog that names
none opening at the standard width. The budget form's and the transaction
form's phone cases now lay their column in a 375px dialog, the window's
width, where they used 356.

On the emulators, `dialog-sizes.smoke.spec.ts` opens the seven doors from
their real pages, and Insights' *Convert* and *Delete All*'s confirm, each
with a named width and the default max width, and with the phone rule laid
on the overlay container reads each pane at the window's width. It lays the
rule; it does not cascade it.

### Two fields in one row of a dialog

A dialog's padding, a `7rem` field and a `1rem` gap all grow with the
account's text size, and a phone's window does not. The browser run
(journey 139 in [../e2e.md](../e2e.md)) found what that leaves a field
beside another in a 320px dialog: the budget form's and the goal form's
amount, beside the currency, was 136 or 144px at text size 1 and 83px at
1.3, and Material cut its resting label with an ellipsis, *Budget Amount*
even at the default size in English. In the goal form's checklist the
item's name, beside its amount and its delete button, had 32px for its
label at 1.3.

Such a row now takes one rule, `stacking($basis)` in
`src/theme/_amount-row.scss`: the row wraps with no row gap, its first field
takes `flex: 1 1 calc($basis + 32px)`, the basis in rem so that it grows
with the text and the 32px Material's own side padding, and whatever
follows keeps its width. Where the first field would have less than its
basis the row wraps and the field takes the whole line. The amount rows use
9.5rem, the widest label, *Budget Amount*, being 143px in the pinned face;
the item row 3.75rem. So in a 320px window the amount stands over the
currency at every text size, and in a 375px window at text size 1 the two
share a line; the item row stays on one line in a 320px window at text size
1 and stacks at 1.3, the amount and the delete button together on its
second line.

`budget-form.component.spec.ts` and `goal-form.component.spec.ts` hold it
in en, ja and tc: stacked at the row a 320px window gives, at text sizes 1
and 1.3, the first field the row's width and every label whole; side by
side at the row a 375px window gives and at the dialog's desktop width; the
item row on one line at 320px and text size 1, stacked at 1.3 with the
delete button on the amount's line, inside the row and at least 40 by 40.

### A dialog's content keeps no cap of its own

The recurring form capped its fields at 450px inside a dialog that was
itself capped at 500px, so the cap never showed. With a dialog the window's
width under 600px, a window between about 500 and 599px drew the fields
stopping at 450px with up to 101px empty beside them, under actions that
spanned the dialog. The cap is gone: a dialog's named size is its only cap.
`recurring-form-dialog.component.spec.ts` holds the form to the width of its
dialog's content at 560px.

## Departures from the issue

- **The issue left the gutter to the owner.** Edge to edge was chosen, so the
  dialogs that stood 8 and 16px in on a phone moved, not the seven that ran
  edge to edge.
- **`minWidth` is refused too.** The issue named `width` and `maxWidth`; a
  `minWidth` at a call site would hold a dialog off the phone's width the
  same way.

## Known gaps

- **The cascade at a real phone width is read only in a browser.** Karma's
  window is 756px, so the specs read the variables from the stylesheet and do
  not cascade them onto a pane. That a pane stands at 0 at 320 and 375px, and
  that no other rule overrides its width on a phone, is the browser run's to
  read (journey 139 in [../e2e.md](../e2e.md)).
- **A row of two fields is held only where it takes the rule.** The budget
  form's and the goal form's amount rows and the goal form's item row
  include `stacking`. Nothing finds another row in a dialog whose field's
  label a phone and the largest text would cut.
- **The item row fits one line at 320px by 4px.** A wider face or a text
  size a little over 1 wraps it sooner, which keeps the labels whole.
- **Nothing finds a cap inside a dialog.** The recurring form's was read
  in review. The receipt limit dialog still caps its message at 420px, as it
  did before this record.
- **The guard reads a literal.** A config built in a constant and spread into
  `.open` passes it, and so does a width set by a stylesheet on a dialog's
  own pane.
- **Still open on the tracker:** #568, one kind of action looking different
  from dialog to dialog. *Closed by
  [0250](0250-a-dialogs-actions-share-one-look-and-one-row.md): every
  dialog's action row is one rule, and no dialog's size moved.*
