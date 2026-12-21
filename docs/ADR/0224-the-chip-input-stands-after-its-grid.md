# 224. The chip input stands after its grid

**Status:** Accepted, implemented · **Date:** 2026-12-09 · **Issues:** #608

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../testing.md](../testing.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

The Tags field of the transaction form and of the transaction filters now
holds its text input after its `mat-chip-grid`, not inside it, so the grid
holds only its rows and axe's `aria-required-children` passes with a tag in
either. The input is still bound to its grid by `matChipInputFor`. Each
field's infix is a wrapping flex row, so the input shares the last chip's
line where the field has room and takes the next line where it has not, as
it did inside the grid. The finding is draft F45 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

## Context

Read on 2026-11-28 against the emulators, in the Edit Transaction dialog for
the seeded transaction *Q3 retainer*, in English, with axe-core run over the
open dialog: on `mat-chip-grid[role="grid"]`, *Element has children which
are not allowed: input*. It was reported at 1024px, 1440px, 768px and 600px
at text size 1, and at 1024px, 375px and 320px at text size 1.15.

`transaction-form.component.html` put a `mat-chip-row` for each tag and,
after them, the `input` bound by `[matChipInputFor]`, all inside the grid. A
`grid` may hold only rows. Material gives the grid its role only while it is
not empty, so Add Transaction, with no tag, reported nothing, and no sweep
opened a form with tags in it. `transaction-filters.component.html` was
built the same way; no tag filter was set in the browser, so axe never read
it.

#608 offered the input after the grid, or the finding recorded as accepted.

## Decision

### What Material allows

Material's chip input may stand inside or outside its grid: the directive's
own description says so, and Material's stylesheet has a rule for an input
that follows a chip set. The owner chose to move it. In both templates the
`<input>` now stands directly after `</mat-chip-grid>`, inside the same
`mat-form-field`, with its bindings unchanged: `matChipInputFor`,
`matChipInputSeparatorKeyCodes` and `matChipInputTokenEnd`.

What the move keeps, each read through the real template:

- Enter and a comma add a tag and empty the input.
- A chip's remove takes its tag away.
- Backspace in the empty input moves focus to the last chip. The input
  handles that key itself and asks the grid it is bound to.
- The form field's label still points at the input, and the filters' hint
  still describes it.
- A click on the field focuses the input while there is no tag, and a chip
  once there are tags, which is the chip grid's own rule and was before.

### A wrapping row

Material sets the input beside the chips only while it is their flex
sibling inside the grid. Moved out, it is a block sibling of the grid in
the field's infix. So both stylesheets make the Tags field's infix
(`.tags-field .mat-mdc-form-field-infix`) a wrapping flex row with an 8px
column gap, hold the grid and the input to the field's width, and take the
gap back off a grid that holds no chip, so an input with no tag starts
where the field starts and spans it. The transaction form's field gains the
`tags-field` class the filters' already had.

With that, each field measures as it did on main under Material 22.2.7. In
the filters, the Tags outline with a tag is a chip line and an input line,
88px, in the 688px and 944px grids and the narrowest two-column grid, and
one chip line, 64px, on a 375px phone, where the input shares the chip's
line; every other field's outline stays 40px.

### The Shift+Tab cost

Inside the grid, Shift+Tab from the input was caught by the grid's own
keydown handler, which moved focus to the last chip. The input now stands
outside the grid, so its keydown never reaches that handler, and Shift+Tab
follows the page's Tab order. Backspace in the empty input still reaches
the last chip.

### An empty grid is "incomplete", not a violation

The grid counts itself empty only when it has no chip and its input holds
no text. With text typed and no tag yet it carries `role="grid"` and holds
no row. axe 4.13 lists `grid` among the roles it reviews when empty, and
files that under `incomplete`, not as a violation, so nothing more is
bound. A case in each spec holds that the rule reports no violation there.

### Where it is held

- **The form.** `transaction-form.component.spec.ts`, *the Tags input,
  which stands after its chip grid (real template)*: *holds nothing in the
  grid but its rows, so axe's children rule passes with two tags*; the rule
  with text typed and no tag; Enter and a comma; the chip's remove;
  Backspace; the label; a click on the field with no tag and with tags; and
  the input on the chip line and inside the field on a 375px phone.
- **The filters.** `transaction-filters.component.spec.ts`, the describe of
  the same name: the rule with a tag filtered by and with text and no tag;
  Enter, a comma, the remove and Backspace; the label and the hint, in en,
  ja and tc; the click; the outline at a chip line and an input line with
  the input inside the field in the three grids, in en, ja and tc; the
  input on the chip line on a 375px phone; and with no tag, the input
  starting where the field starts, as wide as the field.
  *Amended by
  [0268](0268-four-small-holds-and-what-two-width-cases-assumed.md):
  the phone case measures the room, and keeps the input on the chip line
  where the field has room for both and under the chip where it has not,
  under three faces.*
- **On the emulators.** `app.smoke.spec.ts`: the filters' axe pass with a
  tag set and with text typed and no tag.
- **In a browser.** Journey 155 in [../e2e.md](../e2e.md).

## What was rejected

- **Freezing the finding in `KNOWN_VIOLATIONS`.** The freeze in
  `core/services/testing/axe.ts` is empty and stays so
  ([0151](0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)),
  and the fix is two templates.
- **Recording the finding as accepted.** #608's second choice. A grid that
  holds an input is announced with a child its role does not allow, and
  Material supports the other placement.
- **Binding the grid's role away.** Material sets the role from the grid's
  own state, a binding on the host does not hold against it, and the role
  is right for what the grid holds once the input is out.
- **Leaving the input on a line of its own.** Without the wrapping row the
  input stood under the chips at every width, on a phone too, where it had
  shared their line, and ran past the field's edge.

## Consequences

- Both tag fields pass axe's children rule with tags in them, and a spec
  runs the rule on each grid with a chip in it.
- Shift+Tab from the tag input moves by Tab order, not to the last chip.
- The two stylesheets carry the same four rules under `.tags-field`. A
  third chip grid with an input needs the class and the rules, or its input
  stands on its own line.

## Departures from the issue and the plan

- **Both fields take the wrapping row.** The plan gave it to the filters
  alone, and only if the outline's height asked for it, and accepted the
  input on its own line in the form. Moved alone, the input overran its
  field in both, so both stylesheets carry the row and neither field
  changed its measurements.
- **The chip line is read off the chip.** The filters' cases had a chip
  line written down as 40px. Material 22.2 sets 8px over and under a chip,
  so a line is 48px; the markup on main measures the same 88px and 64px
  outlines, and the cases now derive the line from the chip's height and
  margins.

## What the browser runs found

Two readings on 2026-12-09 against the emulators (journey 155 in
[../e2e.md](../e2e.md)): axe-core reported no violation on either tags
field with a tag in it, at 1024, 375 and 320px; Enter and a comma added a
tag, Backspace in the empty input moved to the last chip and removed it at
the next press, and Shift+Tab went to a chip by tab order. Where the chips
left less than the input's own width on their line the input stood on the
next; with five chips over two lines in the 444px form field it took a
third, the field 152px tall. No defect was met.

## Known gaps

- **Shift+Tab from the input no longer jumps to the last chip.** It follows
  the Tab order. Backspace in the empty input is the key that reaches the
  last chip.
- **A grid with text and no chip is left to axe's review.** The rule files
  it as incomplete; nothing in the app judges it.
- **No gate holds a new chip grid to this placement.** There are two, and
  each is held by its own spec's axe case. A third built with its input
  inside would pass every gate until a spec ran axe on it with a chip.
- **The empty grid's gap is taken back with `:has()`.** A browser without
  it starts an empty Tags input 8px in from the field's start.
- **Nothing was heard on a screen reader.** The specs read axe's rule and
  where focus goes, not how a grid followed by its input is announced.
