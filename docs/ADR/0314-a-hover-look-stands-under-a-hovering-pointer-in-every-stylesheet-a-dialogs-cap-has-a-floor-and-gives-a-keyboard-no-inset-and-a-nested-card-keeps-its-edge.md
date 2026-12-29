# 314. A hover look stands under a hovering pointer in every stylesheet, a dialog's cap has a floor and gives a keyboard no inset, and a nested card keeps its edge

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #645, #673, #680, #683, #671, #678, #600

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../layout.md](../layout.md), [../ui-overflow.md](../ui-overflow.md) and
[../testing.md](../testing.md).

The lines four follow-up lists left on layout, the cascade, high contrast
and hover. A touch screen kept a hover look on whatever was last tapped in
29 stylesheets. A dialog's height cap took the home indicator's inset off
under a keyboard that already covered it, could compute to nothing in a
short box, and its two custom properties were written on every scroll
event. A card nested in one that gave up its high-contrast edge lost its
own. A card title beside an avatar was set right on one page of two. The
rest are holds: a helper that counted rules where it said it compared
them, a sweep that had not been made, and cases nobody had written. These
are lines of #645, #673, #680 and #683, which stay open for the rest of
what they list, and rows of tracker #622.

Closes a gap of
[0261](0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md):
the other stylesheets' hover rules stand under the query, and a gate
holds them there.

Closes a gap of
[0263](0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md):
the cap takes no bottom inset off under a keyboard. Narrows one more of
that record's: a tapped tab drops Material's hover layer, and Material's
other controls keep theirs.

Closes a gap of
[0212](0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md):
import history's card titles take the token's line height, from the rule
`/ai` used.

Closes two gaps of
[0245](0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md):
the app-order helper compares rules and not their count, and the sheet's
older one-class rules over Material are swept.

Closes three gaps of
[0246](0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md):
the divider helper reads a line's thickness, the budget card's and import
history's one edge are read on the real cards, and the camera screen's two
boxes are read. Narrows one more of that record's: the gate's self-test
runs the production edge table over the stylesheet and over each border
put back to its plain value; the row's title and the second report line
are as they were.

Closes two gaps of
[0248](0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md):
the mark is read against the table's select cell and right to left in both
lists, and the period's tick against what is painted under its box.

Closes a gap of
[0264](0264-every-card-draws-one-corner-carried-by-one-token.md):
the phone list on Transactions is in the spec's list.

Closes two gaps of
[0266](0266-an-unsized-glyph-takes-its-size-from-the-root.md):
a menu item and a field's suffix are measured on a small phone at *Extra
large*, and the contribution's group is held at *Large*.

Amends 0246: `--high-contrast-card-edge` no longer inherits. Amends 0213:
the narrow mixin takes no `$padding`. Adds a case to 0268's select bar.
Follows 0245's standing rule in both new global rules: each outranks
Material's by its selector, in either sheet order.

Carries out what 0261 put off: its *What was rejected* left the sweep of
every stylesheet to an issue of its own, and the pattern it wrote is the
one used. Keeps 0263's rejections: no keyboard plugin, and no top inset
on a dialog with no keyboard up.

## Context

- **Hover on a touch screen.** A browser on a touch screen matches
  `:hover` on the last element tapped until another is tapped. 0261 moved
  the upload area's hover looks under `@media (hover: hover)` and 0263 the
  drawer's, and both left the rest: 54 rules in 28 component stylesheets
  and partials and one in `src/styles.scss`, each a row, link, chip or
  button that kept its hovered fill, border or lift after a tap. One more
  was not a `:hover` in the source at all: the scan button applied
  Tailwind's `hover:border-brand`, which Tailwind writes as a bare
  `:hover` rule, since the build does not set `hoverOnlyWhenSupported`.
- **A tapped tab.** Device journey D5 saw a tab on Budgets keep a grey
  tint until the next tap. It is Material's layer,
  `.mat-mdc-tab:hover .mdc-tab__ripple::before { opacity: 0.04 }`, a fixed
  value that reads no token. The icon button's and the list item's layers
  read one, which 0261 and 0263 set to 0.
- **The cap.** The pane's cap was
  `min(90vh, calc(var(--visual-height, 100dvh) - var(--safe-top) - var(--safe-bottom) - 24px))`.
  A written `--visual-height` is what a keyboard left of the window, and
  the keyboard covers the home indicator's strip, so the bottom inset came
  off twice: 34pt of a dialog's height on such a phone. In a visible box
  of 80px with a 44px top inset the cap came to 12px, and to less than
  nothing in a shorter one. `VisualViewportService` wrote both properties
  on every `resize` and `scroll` of the visual viewport, a frame at a time
  through a pan, and removed both on every event with the window whole.
- **The edge of a nested card.** Six cards that draw a border of their own
  set `--high-contrast-card-edge: transparent`, which the elevated card's
  `::after` reads before `--border-primary`. A custom property inherits,
  so a `mat-card` inside one of them read `transparent` too and drew no
  edge in high contrast. 0246 said so and noted that none held one.
- **A title beside an avatar.** Material sets `line-height: normal` on a
  card title that follows a `mat-card-avatar`. 0212 set the token's line
  height back in `/ai`'s own stylesheet; import history's cards, with the
  same avatar, kept `normal`.
- **What the helpers held.** `withAppCascade` threw when its copy held a
  different number of rules than the sheet, and its first case, titled
  *rule for rule*, compared the two counts. The divider helper read a
  line's colour and never that the line had a width. The gate's edge
  table was never run against a border that had lost its firm value.
- **Small leftovers.** `/ai`'s template kept a `div` with no class round
  the page's content, and the narrow toggle mixin a `$padding` parameter
  no caller set.

## Decision

### Every hover look stands under `@media (hover: hover)`

Each `:hover` rule moves inside the query, nested where it was nested:

```scss
.kind-link {
  @media (hover: hover) {
    &:hover {
      background: var(--surface-hover);
    }
  }
}
```

A rule that shared its selector list with another state is split. The
answer history's and the command palette's rows, the search dialog's and
the review table's inline edit wrote `&:hover, &:focus-visible`, and the
export dialog a hovered option beside a checked one. The other state
keeps the rule where it stood and `:hover` takes a copy under the query,
so focus by a keyboard on a tablet draws as before. The scan button's
border is the plain `border-brand` applied inside `&:hover` under the
query. The review table's two dashed add buttons, whose hover rules were
the same declarations written twice, share one block: wrapped one by one
the sheet came to 12.09 kB against a budget of 12, and with the block
shared it builds under it.

Compiled before and after, each of the 97 sheets holds the same selectors
with the same declarations; the query is the only difference, and one
rule that stood under `prefers-reduced-motion` stands under both.

### A tapped tab drops Material's layer by a rule, since there is no token

```scss
@media (hover: none) {
  .mat-mdc-tab:hover:not(.cdk-keyboard-focused):not(.cdk-program-focused) .mdc-tab__ripple::before {
    opacity: 0;
  }
}
```

It stands in `src/styles.scss`, since tabs are Budgets' and Reports'. It
counts five classes to Material's three for the hover rule and three for
the focus rule, so it wins in either sheet order (0245), and the two
`:not()` leave the layer Material paints at 12% on a tab focused by the
keyboard or by script.

### `hover:check` holds both

`scripts/check-hover.mjs` runs in the static job after its `--self-test`
(82 fixtures). It reads every stylesheet under `src`, each inline style
of a component, and every template, and fails:

| Shape | What it is |
| --- | --- |
| `bare` | a `:hover` rule no enclosing `@media (hover: hover)` wraps |
| `shared` | a bare rule whose list also holds a selector with no `:hover`, or whose `:is(…)` or `:where(…)` list does |
| `shared-under-media` | that list inside the query, where a touch device loses the other selector |
| `apply` | an `@apply` of a Tailwind hover utility outside the query, ended by a semicolon or by its block's brace |
| `utility` | a Tailwind `hover:`, `group-hover:` or `peer-hover:` class in a template or a component's strings, a `[class.hover:…]` binding, a named group or peer (`group-hover/row:`), a hover behind a bracketed variant (`data-[state=open]:hover:`) or an arbitrary variant (`[&:hover]:`, and not `[&:not(:hover)]:`) |

The query is a `@media` whose condition holds `(hover: hover)` with no
`not` and no comma. `(any-hover: hover)` does not count. `:hover` inside
`:not(…)` is the state at rest and is passed over. A rule under
`@media (hover: none)` is passed over too: it is written for the touch
screen, and it is how the tab's layer is taken off. The allowlist is
empty, and a row in it that no longer matches fails.

### The cap gives a keyboard no inset, and has a floor

```scss
max-height: max(
  min(120px, calc(var(--visual-height, 100dvh) - var(--safe-top))),
  min(90vh, calc(var(--visual-height, calc(100dvh - var(--safe-bottom))) - var(--safe-top) - 24px))
);
```

`--safe-bottom` stands inside the fallback, so it comes off only while no
height is written. The floor is 120px, or the visible box under the status
bar where that is shorter: in a 150px box the pane is 106px where the cap
was 82, in an 80px box 36 where it was 12, in a 60px box 16 where it was
less than nothing. In each the pane stays inside the box and under the
status bar. Where the cap is over 120px nothing moves.

### The two properties are written when they change

The service remembers the two figures it last wrote. An event writes the
property whose figure moved, and neither when neither did; with the
window whole it removes them once and then does nothing until one is
written again. After a removal the same box is written again in full.

### The card edge's property does not inherit

```scss
@property --high-contrast-card-edge {
  syntax: '*';
  inherits: false;
}

.high-contrast .mat-mdc-card:not(.mat-mdc-card-outlined)::after {
  --high-contrast-card-edge: inherit;
  border-color: var(--high-contrast-card-edge, var(--border-primary));
  border-radius: inherit;
}
```

The registration has no initial value, so the property is still unset on
a card that does not set it and the rule's fallback still answers. The
`::after` asks for its own card's value by `inherit`, which a registered
property that does not inherit still honours. A card nested in one of the
six draws `--border-primary` again.

### A card title beside an avatar is set right once

`.mat-mdc-card .mat-mdc-card-avatar ~ .mat-mdc-card-header-text .mat-mdc-card-title`
in `src/styles.scss` gives the title
`var(--mat-card-title-text-line-height, var(--mat-sys-title-large-line-height))`,
one class over Material's rule. `/ai`'s own copy is deleted.

### Holds

- `firstRuleApart(own, copy)` compares two rule lists by `cssText` and
  answers the first place they differ. `withAppCascade` throws on it, and
  the helper's first case reads it.
- `global-material-ties.spec.ts` lists the eighteen one-class rules of the
  global sheet over a Material selector, renders each control, and reads
  each declared property in both sheet orders. A case finds the one-class
  rules in the sheet and fails on one the table lacks; another proves the
  reading on a tie made for it. The sweep found no tie.
- `edgeWidth(el, property)` reads a line's thickness, and
  `expectEdgeFirmInHighContrast` holds it at 1px or more in every palette.
- The budget card's and import history's one edge are read on the real
  cards, and the camera screen's two outlined boxes in every palette.
- `contrast:check`'s self-test runs the production edge table over the
  shipped stylesheet, and over the stylesheet with each firm border put
  back to its plain value, which must fail.
- The saved row's mark: a case lets the mark take a hit, scrolls its row
  under the select bar and asks the page what is at the mark's middle; it
  is the bar, and with the mark lifted over the bar by the case it is the
  mark's owner. Another reads the mark in the table's select cell, clear
  of the cell's 3px bar and a layer over it, and another both lists right
  to left.
- The period's tick is read at 3:1 against what is painted under its box,
  with every box between the tick and the segment at full strength.
- `.mobile-list` is in `card-shape.spec.ts`'s list of drawn cards.
- `glyph-size.spec.ts` measures, at *Extra large*, a menu whose long item
  wraps whole inside a panel Material caps at 280px, and a field with a
  suffix in the 288px row a 320px phone leaves.
- `atTextSize(fixture, scale)` sets either larger text size, and the
  contribution's group is held at *Large*: full at 344.8, 319.8 and
  311.8px, narrow at 264.8 and 256.8px, in three languages.
- By category's stat figures at 320px and *Extra large* are read with
  their panel shut and open.

### Lines read and left as they are

Decisions on lines of the follow-up lists, recorded here so the lists can
strike them:

- **The bar's *Transactions* link is about 6px wider than its three
  neighbours at 390px in English at text size 1.3** (#645). Accepted: the
  links share the bar by their words, as 0213 decided, and a longer word
  takes more.
- **The period strip brings the chosen segment back into view after the
  reader scrolled it away, when the strip's box changes** (#673).
  Accepted: 0248 decided it and says so twice.
- **A browser without `:has()` does not stack a dialog's actions** (#673).
  Accepted, and noted on 0250: the row stays Material's wrapping row
  there, its buttons at their own widths, and nothing is cut.
- **A long-URL notice takes six lines, 184px, on the narrowest phone at
  *Extra large*** (#671). Accepted as 0236 left it: Material stops a
  notice at half the window's height and scrolls it, so nothing of it is
  out of reach.
- **Every page's title was read on the branch only, not against a build
  of `main`** (#671). Accepted as 0238 left it: the comparison would now
  be made against the commit before that work merged, two trees a month
  old, and `docs/e2e.md` struck #685's three comparisons for the same
  reason.
- **In a window too short for the 354px calendar under *Custom* the
  overlay is pushed over its button** (#671). Accepted as 0242 left it:
  it is Material's behaviour for every anchored picker.
- **`icon-labels:check` cannot read a name built by a method, so the
  review card's three names are held by the component's spec alone**
  (#678). Accepted, and noted on 0259: the spec is where they stay held,
  and 0259 rejected teaching the gate to read a method.
- **The page panned behind a dialog's backdrop in the native web view**
  (#600). Accepted, and noted on 0263: the dialog keeps its place with
  its title and close in view, and what moves is behind the backdrop.

## What was rejected

- **Tailwind's `hoverOnlyWhenSupported`.** It would wrap the one utility
  the app applied, and every one added later, with no line in the
  stylesheet that says so. The source would still read as a hover rule
  with no query, and the gate reads the source.
- **Wrapping a shared list whole.** `&:hover, &:focus-visible` under the
  query takes the focus look off a tablet with a keyboard.
- **`(any-hover: hover)`.** A phone with a mouse paired answers it while
  its screen is still the thing tapped.
- **Reading the pointer in script and stamping a class on the root.** A
  device with a screen and a mouse changes its answer as the reader
  changes hands, and the media query follows that with no code.
- **The tab's ripple colour set transparent under `(hover: none)`.** It is
  the only token the layer reads, and the focus layer and the press ripple
  read it too.
- **The tab rule without the two `:not()`.** At Material's own weight it
  would tie the focus rule, which 0245 forbids.
- **Failing a `:hover` rule under `(hover: none)` in the gate.** The tab's
  rule is one, written on purpose, and an allowlist row for the global
  sheet would pass every other rule in it.
- **A `min-height` on the pane.** A pane taller than its box is the defect
  0263 fixed. The floor is inside the cap and is itself capped by the box.
- **`env(keyboard-inset-height)`.** WebKit does not set it.
- **Taking the bottom inset off whenever no keyboard is up, by a second
  property.** The service would have to tell a keyboard from a pan, which
  the visual viewport does not say. See *Known gaps*.
- **`@property` with an initial value.** A registered property with one is
  never unset, so the rule's fallback to `--border-primary` would never
  answer and every card would need the value set.
- **Resetting the property on a nested card by selector.** A rule for a
  card inside each of six cards, kept in step with the list by hand.
- **Keeping `/ai`'s override and copying it to import history.** Two
  copies of one answer to one Material rule, and a third for the next
  avatar.

## Departures

- **The tab's layer is taken off by a rule, not a token.** The line asks
  for Material's state-layer token set to 0, as the two fixed places do.
  The tab's layer reads none.
- **55 rules and a utility, not about 58 lines.** The count on the list
  was of lines that hold `:hover`; a rule with two selectors is two of
  them.
- **The gate reads templates and applied utilities too.** The line asks
  for `:hover` rules. The scan button's utility showed that the text of a
  stylesheet can hold a hover rule without the word.
- **The review table's two add buttons share a block.** The line asks for
  a move, rule by rule; that alone raised a budget warning.
- **By category's clipped stat card was not reproduced** (#673). At 320px
  and *Extra large* in Verdana, in three languages, each figure is whole
  inside its tile once its panel opens, and hidden whole
  (`visibility: hidden`) while it is shut, which is where the browser
  run's measurement was taken. The cases hold that; nothing was changed.
- **`perf:` for the service's writes.** No reader sees a difference.

## Consequences

- On a touch screen no row, link, chip or button keeps a hover look the
  app writes after a tap, and a tapped tab keeps no tint. With a mouse every look is
  as it was.
- A stylesheet that adds a bare `:hover` rule fails CI's static job.
- Under a keyboard on a phone with a home indicator a tall dialog is 34pt
  taller. In a box too short for its cap a dialog keeps up to 120px.
- A pan writes the root's style when a figure moves, not on every event.
- A card inside a card that draws its own border has an edge in high
  contrast.
- Import history's card titles are as tall as `/ai`'s.
- The static job has one more step, and the README's command table one
  more row.

## Known gaps

- **No hover rule was read on a device after the sweep.** The simulator's
  readings in 0261 and 0263 are of the upload area and the drawer. The
  tab's rule is read from the stylesheet: ChromeHeadless answers
  `(hover: hover)` on a Mac and `(hover: none)` on the Linux runner, which
  the pull request's first run showed, so a case stands on neither.
- **Material's hover layer stays on its other controls after a tap:** a
  button, a chip, a list item outside the drawer, a menu item, a toggle.
  None was reported on a device.
- **A box panned at its whole height loses the bottom inset from the
  cap.** The service writes the height for a pan with no keyboard, and a
  tall dialog may then be 34pt taller, its bottom about 17pt lower since
  the box is centred.
- **The floor was read in a unit page alone,** in boxes of 60, 80, 150 and
  180px. No device shows a box that short with a keyboard up unless the
  window is split or the phone is on its side.
- **Where `@property` is not supported the edge's property inherits as it
  did** (Safari before 16.4, Firefox before 128). A nested card there is
  as it was before this record.
- **The gate cannot see** a hover look laid by script, a selector or a
  class name put together at run time, or a stylesheet outside `src`. In
  a component's source it reads every string for a hover utility, so an
  object key written `hover:` straight before a value with no space would
  be taken for one.
- **The review table's stylesheet is within 0.1 kB of its budget.**
- **`contrast:check`'s edge row title and its second report line** are as
  0246 left them.
- **The sweep of one-class rules reads the properties each rule declares
  today.** A property added to one of the eighteen is read; a new
  two-class rule that ties a two-class Material rule is outside the table.
- **The menu and suffix cases use a stand-in menu and field,** with a long
  English name, in Verdana. The real row menu was measured in a browser
  in three languages (0266).
