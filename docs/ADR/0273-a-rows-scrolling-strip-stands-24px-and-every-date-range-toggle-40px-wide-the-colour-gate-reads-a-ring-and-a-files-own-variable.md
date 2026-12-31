# 273. A row's scrolling strip stands 24px and every date-range toggle 40px wide; the colour gate reads a ring and a file's own variable

**Status:** Accepted, implemented · **Date:** 2026-12-22 · **Issues:** #680, #683

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../ui-overflow.md](../ui-overflow.md), [../layout.md](../layout.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

A transaction row's second line, its strip of category, place and tags,
is a Tab stop where it scrolls, and its box was its one line: 21px at the
default text size, under the 24px a target is owed. It now stands 24px or
more while it is a Tab stop. And on a phone a quick range of the period
selector stood 39px wide where its segment draws a border beside its
button; each such button is now 40px or more across. Separately,
`npm run colors:check` kept a `color-mix()` out of a border and did not
see two other ways to the same edge, a ring drawn by `box-shadow` and a
Sass variable that holds the mix; it now fails both. The findings are rows
of tracker #622, from its follow-up bundles #680 and #683.

Closes a gap of
[0260](0260-the-target-probes-read-an-after-by-its-margins-and-five-surfaces-touch-spans-no-longer-overlap.md),
the two dashboard rows it listed under 24px, and two gaps of
[0265](0265-a-tinted-border-firms-in-high-contrast-through-one-mixin-the-sign-in-card-shows-one-edge-and-a-stroked-buttons-outline-is-one-colour-enabled-or-disabled.md)
that #683 lists and that record's own list did not carry: the gate not
reading a tinted ring drawn by `box-shadow`, nor a Sass variable that
holds a mix and is used in a border.

Corrects 0260's line on what the two rows were: both were recent rows'
strips, and the date-range toggle was never under 24px. Amends 0265 on
what `edge-mix` reads, and adds a rule, `ring-mix`, beside it.

Keeps
[0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)'s
phone rule for the period strip, its one line and its 40px floor a
segment, and 0265's mixin, its one property and the three doors `edge-mix`
already held.

## Context

### What 0260 listed, and what was there

0260's Known gaps say two rows on the dashboard read under 24px at 375 and
1440: *a date-range toggle and the recent rows' `.row-category` beside
`.row-head.row-activate`*.

Read again in the browser on 2026-12-22 with
`docs/ui-audit/tools/probes/p3-targets.js` over this branch's tree before
the fix, as the seeded account Alex at text size 1. Journey 208 of
[e2e.md](../e2e.md) reads the page after it:

| Width | Under 24px | Box | `takenBy` |
|---|---|---|---|
| 375 | two `span.row-category`, each the strip of a recent row | 279 by 21 | empty |
| 1440 | two `span.row-category`, the same | 312 by 21 | empty |

Both were strips that scroll, each carrying `tabindex="0"`, the Tab stop
the audit's row A47 gave a strip that overflows. With `takenBy` empty each is a size and not a pair: nothing else takes its presses. The
21px is the line box, 14px at a line height of 1.5, and no scrollbar: the
strip's `clientHeight` equalled its box.

**The date-range toggle was not under 24px.** At 375 the *3M* toggle's
inner `button.mat-button-toggle-button` read 39 by 41.5. Its host is held
to exactly `min-width: 40px` by the phone rule, and a segment that follows
another draws a 1px border on its start side, which came out of the
button. That is 1px under the house's 40px floor, and well over WCAG's 24.
At 1440 P3 lists no toggle. 0260's line named the toggle's failing
wrongly.

### What the gate did not read

0265 gave `colors:check` the rule `edge-mix`: no `color-mix()` in a
`border*` or `outline*` declaration, in a custom property whose name ends
in `outline-color` or `border-color`, or under a key so named in a
Material override map. Two ways to a tinted edge went past it:

- **A ring.** `box-shadow: inset 0 0 0 1px color-mix(…)` paints a line
  round the box and is no border by its property's name.
- **A variable.** `$edge: color-mix(…);` and then `border: 1px solid
  $edge;` puts the mix in a border one line removed, and the border's own
  value holds no `color-mix(`.

Neither stood in the tree. #683 lists both, and asks that the gate fail
the first or the record say why not.

## Decision

### A strip stands 24px while it is a Tab stop

`.row-category[tabindex] { min-block-size: 24px; }` in
`src/app/shared/components/transaction-row/transaction-row.component.scss`.

- **Only where it scrolls.** The template gives the strip a `tabindex`
  only while it overflows (`stripScrolls()`), and a strip that shows all
  it holds is no control. That one keeps its 21px line, so a row without a scrolling
  strip does not move.
- **Its chips stay at its middle.** The strip already set
  `align-items: center`.
- **What grows.** A row whose strip scrolls is 3px taller at text size 1,
  and no taller at 1.3, where the line is 27.3px already.
- **Where.** The row is one component, on the dashboard's recent list,
  `/transactions`' phone rows and the household overview.
- **The scrollbar test is untouched.** `onActivate` leaves a click whose
  `offsetY` is past the strip's `clientHeight` to the scrollbar, and reads
  both from the strip as it now stands.

### A quick range's own button is 40px across on a phone

`period-selector.component.scss`'s phone rule gains
`::ng-deep .mat-button-toggle-button { min-width: 40px; }` beside the
host's own `min-width: 40px`, which stays. A narrow segment that draws a
border is then 41px, its button 40 and the border beside it. The one line
(`white-space: nowrap`) and the scroller's `max-content` width are as
0213 left them.

### `ring-mix`: a `box-shadow` layer that draws only a line

`scripts/check-colors.mjs` reads every `box-shadow` and
`-webkit-box-shadow` declaration (`RING_PROPERTY`), in a stylesheet or a
component's inline styles. `ringMixHits` splits the value into its layers
with the script's `topLevelArguments`, and for each layer that holds a
`color-mix(` takes the mix and any `inset`, leading or trailing, away and
reads what is left as lengths, cut at top-level whitespace
(`topLevelWords`, so a `calc(1px + 2px)` is one word):

| The layer | Verdict |
|---|---|
| both offsets and the blur zero as written (`ZERO_LENGTH`: `0`, `0px`, `0.0rem`), and a spread that is written and is not zero | `ring-mix` |
| no spread, with or without a blur, or a spread written as zero: a layer that paints nothing, the rest state of a pulse or a transition | passes |
| an offset or a blur that is not zero: a hard offset shadow, a blurred shadow, a glow | passes |
| an offset or a blur written as a `var()` or a `calc()` | unknown, and passes |
| a spread written as a `var()`, the offsets and the blur zero | `ring-mix` |
| no `color-mix(` in it, a ring in a token among them | passes |

A mix that another rule has already flagged, an undeclared operand for
one, is one hit and not two. A mix inside another function in the layer
is read as the layer's own. `ADVICE['ring-mix']` says to draw the edge as
a border with the `tinted-edge` mixin.

### `edge-mix` follows a variable the file declares

A pre-pass, `mixVariables`, collects every Sass variable the file declares
with a `color-mix(` in its value, wherever in the file and at whatever
depth. `edgeVariableHits` then fails each use of one, as `edge-mix`, in a
`border*` or `outline*` declaration and in a custom property named for an
edge's colour. A `_` and a `-` in the name are one character, as Sass
compares them; an interpolated `#{$edge}` is a use; and a declaration
after the use counts. The same variable in a fill passes, and so does a
variable of another module (`theme.$edge`).

### Nothing in the tree moved

Both rules read 0 hits over the tree. The only `box-shadow` over a
`color-mix()` is the bottom bar's *Add* button's, a blurred `0 4px 12px`
in `src/app/shared/layout/bottom-nav/bottom-nav.component.scss`, which
passes. `src/app` and `src/styles.scss` declare no Sass variable at all,
so the self-test's rows are the variable rule's only proof.

### Where it is held

**The strip.** `transaction-row.component.spec.ts`, under
*TransactionRowComponent's category strip, which the keys reach where it
scrolls (real template)*, three cases:

- *stands a strip that scrolls 24px tall or more, its chips at its middle,
  at text size 1*, seen red before the fix on the strip's height, 21
  against 24;
- the same *at text size 1.3*, a guard: the line is 27.3px there and it
  passed before the change;
- *leaves a strip that shows all it holds its line's height, under 24px at
  text size 1, the floor being the Tab stop's alone*, a guard too.

**The toggle.** `period-selector.overflow.spec.ts`, a new describe,
*overflow guard: the period selector's own buttons take a press 40px
across, under the phone rule*, with the real phone rules of the
stylesheet laid on a 343px row:

- six cases, *stands every quick range's button 40px or more each way in a
  343px row, in en at text size 1* and its like in en, ja and tc at 1 and
  1.3. On this machine five of the six failed before the fix and one held
  already (en at text size 1.3); which one depends on the face;
- *stands a button whose word is one letter 40px wide, the border its
  segment draws beside it not taken out of it*, seen red before the fix at
  39.

**The gate.** `npm run colors:check` runs its self-test first: 205 rows,
184 before. The twenty-one new ones are, as must-hit rows:

- *a ring drawn by an inset box-shadow over a color-mix()* and *by an
  outer box-shadow*;
- *a ring whose inset trails its colour*;
- *a ring whose colour leads, and one whose zeros carry units*;
- *a ring among the layers of a box-shadow is the one layer that fails*;
- *a ring in a box-shadow written over several lines, at the line of its
  mix*;
- *a ring whose spread is a var(), its offsets and blur zero*;
- *a ring drawn by a box-shadow in inline styles*;
- *a ring whose mix is already flagged is still one hit*;
- *a border given a variable the file declares as a color-mix()*;
- *a mix's variable in an outline, an edge's custom property and an
  interpolation, declared after its use and spelled with an underscore*.

And as rows that must pass:

- *a blurred box-shadow over a color-mix()*;
- *a glow, which has a blur and no offset*;
- *a blur or an offset that only ends in a zero*;
- *a hard offset shadow over a color-mix()*;
- *a shadow whose spread is not written, with or without its blur, which
  paints nothing*;
- *a shadow whose spread is written as zero, with a unit or without, which
  paints nothing*;
- *a box-shadow whose blur or offset is a var() or a calc(), which nothing
  here can read*;
- *a ring in a token, and no box-shadow at all*;
- *a drop-shadow filter over a color-mix()*;
- *a mix's variable in a fill, and a border given a variable that holds no
  mix or one of another module*.

On the emulators, `app.smoke.spec.ts`, under *App routes (emulator smoke
test)*: *stands every quick range's button 40px wide or more and a recent
row's scrolling strip 24px tall or more on the dashboard held to a 375px
window's 343px column, its phone rules laid on and its words English*.
Karma's window does not narrow, so the column and the phone
rules are laid on by hand; what a 375px window draws is the journey's to
read.

## What was rejected

- **An `::after` on the strip to carry the 24px.** The strip's own
  `overflow-x: auto` would clip it, and P3 does not count a static
  pseudo-element as a pressable area.
- **The `narrow` mixin of `_toggle-row.scss` for the period strip.** It
  wraps the group and stretches its segments; the period strip is one line
  that scrolls, by 0213's decision.
- **Failing every `box-shadow` over a mix.** A blurred or an offset shadow
  is no edge, and the bottom bar draws one.
- **Reading a `var()` or a `calc()` length as zero.** What it computes to
  is not written in the file; a rule that guessed would fail shadows it
  cannot know to be rings.

## Consequences

- A strip that scrolls is a 24px target at every text size, and a quick
  range's button a 40px one at a phone's width.
- A row whose strip scrolls is 3px taller at the default text size than
  one whose strip does not, on the dashboard, `/transactions` and the
  household overview.
- A period strip is 1px wider for each narrow segment that draws a
  border.
- A tinted ring written as a zero-offset, unblurred `box-shadow` with a
  spread, over a `color-mix()`, fails the gate, as does a border given a mix through a
  variable of its own file. The answer to both is a border written by the
  `tinted-edge` mixin.
- The gate's self-test is 205 rows.

## Departures from the issues and the plan

- **The toggle was held to the house floor, not to 24px.** #680 and the
  plan's task name two dashboard targets under 24px; one of them was 39px
  wide, under 40 and not under 24. The record's title says what each
  became.
- **The variable rule was not asked for by a criterion.** #683's criterion
  names the ring; its list names the variable beside it, and both were
  taken.
- **A ring's spread as a `var()` fails.** The plan says a `var()` length
  is unknown and passes; that holds for an offset and a blur, the two that
  decide whether the layer is a line.

## What the browser runs found

Journey 208 of [e2e.md](../e2e.md), read on 2026-12-23 on the tree at
`2f26f3e5`, with the browser pane reported out of view: P3 and P4 at
320, 375, 1024 and 1440, at text size 1 and at 1.3 set by
`--app-font-scale` on `<html>`, on the dashboard, `/transactions` and
the household overview.

**The two fixes read as decided.** On the dashboard a strip that scrolls
read 279 by 24 at 375 and 312 by 24 at 1440, 224 by 24 at 320 and 173 by
24 at 1024, each with its `tabindex`; one that shows all it holds read
21px; at 1.3 every strip read 27.3px. The quick ranges' own buttons read
85.1, 40.9, 40 and 41.8 wide at 375 and at 320, and 96.8, 48.4, 40.6 and
49.6 at 1.3. A one-line row read 86px with a strip that scrolls and 83
without, and 101.9 with either at 1.3.

**Under 24px, P3 listed three targets, on the table.** On
`/transactions` at 1024 and 1440 and text size 1, the `role="button"`
inside each sort header read 20px tall. The header cell around it is
40px tall and takes the press: a click on the cell outside the inner
button sorted the column. Every other page, width and size read none.

**Under 40px** it listed the strips that scroll, the phone rows'
`button.row-head.row-activate` at 24px tall, the table's 32px row menus
and note button, and those sort headers. The household overview listed
none; no strip scrolls there on the seed.

**P4 listed no pair on the dashboard, the household overview or the
table, but for false ones.** A control scrolled past the edge of its own
scroller is paired with the button beyond it: *Year* with the calendar
button at 320 and 1.3, and on `/transactions` *Custom*, and at 320 and
1.3 *Month*, with the filters button, 0260's candidate. In each the
overlap lay wholly past the scroller's clip. Rows under the bottom bar
are paired with its buttons. And each phone row on `/transactions` is
listed once, its first line with its own menu button, which stands over
that line's right corner by the row's design; a press there reached the
menu.

Not read: a build of `main` beside it, a classic scrollbar, a finger,
Japanese and Traditional Chinese, and a scrolling strip on the household
overview.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms and no animation running at each of twenty-four
readings, the same widths, sizes and pages with no change detection
forced; the emulators held more rows, so the counts differ. The strips
read as above: 224, 279, 173.3 and 312 by 24 where one scrolls, each with
its `tabindex`, 21px where it does not and 27.3px at 1.3. The quick ranges
read 85.1, 40.9, 40 and 41.8 wide at 320 and 375, and 96.8, 48.4, 40.6 and
49.6 at 1.3. Under 24px P3 listed the three sort headers' inner buttons at
1024 and 1440 at size 1, 20px tall in 40px cells, and a real click on the
*Amount* cell outside its button sorted the column. P4 listed the same
pairs: *Year* under the calendar button at 320 and 1.3, *Custom*, and at
320 and 1.3 *Month*, under the filters button past the scroller's clip,
rows under the bottom bar, and each phone row's first line with its menu
button; none on the table. A one-line row read 86px and 83 on
`/transactions` at 320 and 375, a two-line row 112 and 109 at 1024, and
101.9 with either at 375 and 1.3. Not read: the 86 and 83 on the dashboard
at 1440, where the one row whose strip scrolled ran to three lines, and
what the paragraph above lists.

## Known gaps

- **The row's first line is 24px tall.** `button.row-head.row-activate`
  reads 279 by 24 on the recent rows: at WCAG's 24 and under the house's
  40px floor. A press anywhere on the row opens it, since the row's host
  answers a click the button did not take
  ([accessibility.md](../accessibility.md#a-transaction-row-is-a-button-beside-its-controls),
  [0151](0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)),
  so the pointer's target is the row and the button's box is the
  keyboard's.
  *Closed by
  [0276](0276-a-transaction-row-is-the-pointers-target-and-p3-reads-its-button-by-the-row.md),
  by decision: the button is not grown, cases tap the 40px square round
  it, and P3 and P4 read the button through its row.*
- **The strip's height was not measured where the platform draws a classic
  scrollbar.** There the bar takes room inside the strip's box, and what
  is left for the chips was not read.
- **0260's other candidate is a false pair.** At 320 and at 375 on
  `/transactions`, `button.quick-btn.custom-btn` is listed under the
  filter toggle because the probes do not cut a control's own box to the
  scroller that clips it; journey 208 read the overlap wholly past the
  clip. The probes still list it, and the like of it on the period
  strip at 320 and text size 1.3.
  *Closed by
  [0317](0317-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md):
  the probes cut a control's area to the scroller that clips it.*
- **The table's sort headers read 20px tall to P3**, at 1024 and 1440
  and text size 1: the button inside each. The 40px cell around it takes
  the press. Older than this change, and not in the plan.
  Read in view on 2026-12-23: the same three at both widths, 26px tall at
  1.3, and a real click on the cell outside its button sorted the column.
  *Closed by
  [0331](0331-the-more-tags-chip-stands-beside-its-strip-a-search-box-is-a-24px-target-a-fitted-figure-counts-the-icon-beside-it-and-the-recurring-forms-pair-tightens-at-large-text.md):
  P3 and P4 read a sort header by its cell, which takes the press.*
- **P4 lists each phone row's first line with its menu button** on
  `/transactions`, the button standing over the line's corner. Older
  than this change; not read before.
- **The probes still count what is scrolled under a fixed bar as one layer
  with it**, as 0260 says.
  *Closed by
  [0317](0317-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md):
  a fixed bar is a layer of its own.*
- **CI's face was not run locally.** The cases' widths are this machine's
  faces', and which of the six toggle cases is the guard may differ on the
  runner.
- **The emulator case stands the phone's dashboard up by hand**, in
  English only and at text size 1; no case runs under a real 375px window.
- **`ring-mix` reads one declaration's own words.** It does not see:
  - a ring carried through a custom property (`--ring: 0 0 0 1px
    color-mix(…)` and then `box-shadow: var(--ring)`), the `--shadow-*`
    tokens among them
    (*closed by
    [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
    it fails where it is declared*);
  - a ring whose colour is a `var()` or a Sass variable that holds the
    mix
    (*closed by
    [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
    both are followed*);
  - a layer whose offset or blur is a `var()`, a `calc()`, a `min()` or
    Sass arithmetic;
  - a ring handed to a mixin or to a Material override;
  - one bound in a template or held in a TypeScript string outside inline
    styles.
- **Some edges are not edges by this rule**: a `text-shadow`, a
  `filter: drop-shadow()`, an edge drawn by a background, and a one-sided
  hairline drawn by an offset shadow (`inset 0 -1px 0 color-mix(…)`),
  which passes by design.
- **`ring-mix` over-reaches twice.** A ring written as the mixin writes a
  border, `var(--tinted-edge-firm, color-mix(…))`, would firm under high
  contrast and fails all the same; the answer is still a border. And a
  spread written as a `var()` or a `calc()` that comes to zero is taken
  for a ring, where one written as zero, or not written, paints nothing
  and passes.
- **The variable rule reads one file.** It does not see:
  - a variable brought in by `@use`, `@forward` or `@import`, nor anything
    under `src/theme`, which the gate does not scan
    (*narrowed by
    [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
    the partials under `src/theme` are scanned*)
    (*narrowed by
    [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
    `@use` and `@forward` are followed, `@import` is not*);
  - one step of indirection, `$b: $a`, a `map.get` of the file's own map
    given to a second variable among them;
  - a mix returned by a `@function`, a mixin's argument or its default, a
    loop's binding;
  - a border written as a nested property (`border: { color: $edge; }`);
  - a variable under a Material override's edge key;
  - a file's variable used as a ring's colour: the two rules are not
    joined
    (*closed by
    [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
    a ring reads a variable as an edge does*).
- **The variable rule ignores scope and order**, an over-reach: a name
  declared with a mix anywhere in the file fails in every border of the
  file, a block that redeclares it with a token among them.
  *Narrowed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  a name is found by Sass's scope; order is still not read.*
- **The contrast gate still cannot read `color-mix`**, as 0265 says.
