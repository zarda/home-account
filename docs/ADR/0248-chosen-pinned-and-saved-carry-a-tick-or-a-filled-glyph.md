# 248. Chosen, pinned and saved carry a tick or a filled glyph

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #569

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../smart-search.md](../smart-search.md), [../insights.md](../insights.md),
[../layout.md](../layout.md), [../testing.md](../testing.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

Four states were told from their neighbours by a colour and nothing else:
a pinned saved answer, the snapshot timeline's chosen month, the period
selector's chosen period, and the transaction row a save lands on. Each
now carries a shape that says so. A pinned answer's pin is the filled
glyph and an unpinned one's the outlined glyph, in the saved answers and
in Smart Search's *Past answers*. A chosen month chip leads with a tick,
and every chip is at least 40px tall. A chosen period shows Material's own
tick at every width, and the strip it stands in keeps it in view by its
own scroll. A saved row holds a small ringed tick in its top-start corner
for the two seconds it is marked, with motion on or off. Each mark was read
in forced colours against the surface painted under it. The narrow toggle
rows of
[0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)
are not changed. The finding is draft
[F6](../ui-audit/ledger-2026-11.md#f6-pressed-selected-and-saved-show-by-colour-alone)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
and a row of tracker #622.

Keeps the narrow toggle rows of 0213, and is the answer to the line its
*Known gaps* carries, *Still open on the tracker: #569, selected shown by
colour alone beyond the weight this record adds*. A toggle group in a row
under 420px keeps dropping its tick: its checked segment is told by weight
600 against Material's 500 and, in forced colours, by the band Material
draws on a checked segment, which is a property other than colour.
`focus-indicator.forced-colors.spec.ts`, *a toggle group in a narrow row,
in forced colours*, case *keeps the mark Material draws on a checked
segment, the band its focus overlay fills, though the row drops the
selection tick*, holds the band and still runs green in the lane beside
this record's cases.

Keeps the period strip of 0213, which applies
[0012](0012-a-strip-scrolls-rather-than-growing-the-row.md): one line
under its own phone rule, scrolling sideways where the group is wider than
its scroller. The chosen segment is now wider by its tick, so on a 320px
phone the strip scrolls in more cases than it did, and it now scrolls
itself to the chosen segment.

Applies
[0055](0055-the-active-route-is-announced-not-only-coloured.md):
colour is never the only carrier of a state, and its counterpart survives
forced colours as a shape and not as a heavier font. 0055 wrote it for the
two navigation surfaces; the four states here take it.

Follows 0207, whose walk read three of the states in the ledger's rows
A14, A15 and A93 and drafted the four as F6. Keeps its row A101, the saved
row's still mark
under reduced motion (`9e44b78a`): the row keeps its `--surface-muted` tint
while motion is reduced and its 2s flash while it is not, and gains the
tick in both.

Applies
[0241](0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md):
the month chip's tick is sized by the type scale in a box of `1em`, and
the saved row's mark is sized in `rem`, so both grow with the text size;
`npm run font-size:check` passes.

Applies
[0071](0071-direction-comes-from-the-locale-and-physical-css-is-frozen.md):
the saved row's mark is placed in logical properties, and the period
strip's scroll is computed from box differences that hold in either
writing direction; `npm run direction:check` stays at its baseline.

Follows
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md),
in whose local forced-colours lane the four marks are read, in a second
file, `src/app/state-cues.forced-colors.spec.ts`.

## Context

#569 was read in a browser against the emulators, as the seeded demo
account, in English at text size 1: on 2026-11-21 at 1024px in light, at
375px in dark and in both high-contrast palettes, and on 2026-11-25 at
1024px in light with reduced motion on. It reported:

- **The history pin.** On `/search-history` and in Smart Search's *Past
  answers* a pinned and an unpinned pin shared the glyph `push_pin`, the
  name and every computed property but `color` (`.history-pin.is-pinned`),
  1.5:1 apart in light and 2.14:1 in light high contrast. `aria-pressed`
  was set, so a screen reader heard the state; the eye had the colour.
- **The snapshot timeline.** On Reports' Spending Patterns tab the chosen
  month chip (`aria-pressed="true"`) differed from the others by its fill
  and text colour alone (`.month-chip.selected`), at the same weight and
  border width. The chips were 38px tall at text size 1.
- **The period selector**, on `/dashboard`, `/reports` and the household
  overview. Its template set `hideSingleSelectionIndicator`, which takes
  Material's tick off the chosen period, so it differed by a fill and a
  text colour alone; at 1024px in light the fill read 1.12:1 against the
  card. Forecast's horizon toggle and the transaction form's type toggle
  kept Material's tick.
- **The saved row.** Since `9e44b78a`, with reduced motion on, the row an
  add or an edit lands on stays tinted in `--surface-muted`, the desktop
  row's hover tone, 1.10:1 in light and 1.21:1 in dark against the next
  row. The list already used a tint for hover, a 3px leading bar for a
  chosen row in select mode and an outline for focus, so the issue left
  the saved row's look to the owner.

It proposed one non-colour cue, a check or a filled glyph, a border width
or a weight, chosen once and used by all four, and chips grown to 40px.
Its acceptance criteria:

- In each of the four, the state differs from its neighbour by a property
  other than colour, in every palette.
- Under forced colours each state still shows.
- Each snapshot chip is at least 40px tall.
- A saved row's mark reads apart from a hovered row.

### Why no case saw it

The pin's cases read its name and `aria-pressed`, and the timeline's read
which month a press opens; none read what the eye has of either beside
the colour. The period selector's overflow spec held the tick's absence on
purpose: its case *starts the selected segment's label as far in as every
other segment's* read every segment's start padding as the same. The saved row's case, *the row a save lands on, marked still where
motion is reduced*, read the tint. No case asked what a reader without the
colour would have left, and the forced-colours lane held none of the four.

## Decision

The cue is **a tick or a filled glyph**, the owner's decision before the
work began. Three of the states take a tick; the pin, which is a glyph and
has no words, takes the filled form of its own glyph.

### Why a tick and not weight

- **A tick says *chosen* by itself.** Weight reads only against the
  neighbour beside it, and 600 against 500 is a step a reader can miss;
  [../accessibility.md](../accessibility.md) says as much of 0213's rows,
  whose weight leaves a reader who cannot tell 600 from 500 with the
  colour alone.
- **Weight has nothing to act on in two of the four.** The pin is a glyph
  with no words. A saved row holds a description, a category, an amount
  and a date, already in several weights.
- **The app's other toggles already speak with a tick.** Forecast's horizon
  and the transaction form's type toggle keep Material's. A tick in the
  period selector is Material's own mark, given back.
- **0055's counterpart is a shape, not a heavier font**, and forced colours
  keep a glyph or a drawn mark where they replace every colour.

### A pinned answer's pin is the filled glyph, an unpinned one's the outlined

`search-answer-history.component.html` and
`ai-search-dialog.component.html`, the two places the pin stands
(`680e9b7b`):

```html
<mat-icon [fontSet]="record.pinned ? '' : 'material-icons-outlined'">push_pin</mat-icon>
```

- **The face comes from the outlined icon font the app already ships.**
  `src/theme/_fonts.scss` declares `'Material Icons Outlined'` from
  `/assets/fonts/material-icons-outlined.woff2` and the class
  `.material-icons-outlined` that sets it. An empty `fontSet` leaves
  Material's default class, `material-icons`; the outlined name swaps that
  class for `material-icons-outlined`. The ligature stays `push_pin`.
- **The name, the pressed state and the colour stay.** The button's name
  and `aria-pressed` are as they were, and so is
  `.history-pin.is-pinned`'s colour. The glyph stays hidden from assistive
  technology, as Material hides it.
- **What a spec can read of a glyph.** Karma serves no fonts, so no spec
  sees the glyph drawn. A spec reads the computed `font-family` and the
  font-set class: `Material Icons` for a pinned pin, `Material Icons
  Outlined` for an unpinned one, in each of the four palettes. That the
  shipped outlined font draws `push_pin` as an outlined pin, and the two
  glyphs side by side, are read by eye in journey 177.

### A chosen month leads with a tick, and every chip is 40px tall

`snapshot-timeline.component.html` (`8476e25d`):

```html
@if (selectedMonth() === snapshot.monthKey) {
  <mat-icon>check</mat-icon>
}
{{ monthLabel(snapshot.monthKey) }}
```

`snapshot-timeline.component.scss`, on `.month-chip`: `display:
inline-flex`, `align-items: center`, `gap: 4px`, `min-height: 40px`; and
`.month-chip mat-icon { font-size: var(--text-base); width: 1em; height:
1em; line-height: 1em; }`.

- **The tick is hidden from assistive technology** (`aria-hidden="true"`,
  Material's default for a `mat-icon`), so the chip's name stays the month
  alone, as it is when the chip is not chosen. `aria-pressed` stays, and
  says the state to a screen reader as it did.
- **The tick is sized by the type scale**, at `--text-base` in a box of
  `1em`, and stands in the chip's text colour on its fill.
- **Only the chosen chip holds one**, and none does while no month is
  chosen. The chip grows by the tick and the gap; the row wraps as it did.

### A chosen period shows Material's tick at every width, and stays in view

`period-selector.component.html` loses `hideSingleSelectionIndicator`
(`15dd486f`), so Material draws its selection tick in the chosen segment at
every width. Material 22.2.7 draws it as a pseudo-checkbox hidden from
assistive technology, so the segment's name and its checked state are
Material's as before. It places the tick's wrapper, 18px wide, at the
button's inline start plus 12px, and pads the checked button's start by
30px to make room (`.mat-button-toggle-checked
.mat-button-toggle-button:has(.mat-button-toggle-checkbox-wrapper)`, with a
twin for right to left). The app's phone rule pads the label content
(`.period-toggle .mat-button-toggle-label-content { padding-inline: 8px }`
under `bp.mobile`), a different element, so the two never compete and the
stylesheet is unchanged. On a phone the tick fills 12 to 30px, the label
box starts at 30px and the words at 38px; at desktop width the words start
at 42px. The chosen segment is 30px wider than it is unchosen, and its
neighbours keep their widths.

**On a 320px phone the chosen period grows by its tick and the strip
scrolls sideways**, the owner's decision. The strip's scroller there is
216px, or 224px where a phone's scrollbar overlays the page (the shell's
280 or 288px, less the calendar button's 64px). So the chosen segment can
start or end out of view, and the component brings it in.

`period-selector.component.ts`, after `e9021006`:

- **`keepChosenInView()` sets the scroller's own `scrollLeft`**, never
  `scrollIntoView`, which would scroll the page as well. It finds
  `.mat-button-toggle-checked` inside the scroller, reads its box against
  the scroller's visible span (the strip's left edge plus `clientLeft`,
  and `clientWidth` from there), and moves the strip by the difference,
  just far enough that the segment is whole inside; a segment wider than
  the strip is shown from its start, read from the strip's `direction`.
  Moving by a box difference holds in either writing direction.
- **It returns at once** when no segment is checked, which is what
  *Custom* gives, and when the strip fits (`scrollWidth <= clientWidth`).
- **It runs after a choice and on arrival**, from an `afterRenderEffect`
  (`followChoice()`) that reads `selectedPeriod()` and `isCustomPeriod()`,
  so it runs after the render in which the new segment has its checked
  class.
- **One `ResizeObserver` re-runs it after a later layout change.** Built
  in `afterNextRender` (`followBoxChanges()`), so never on the server, it
  observes the scroller, the `.period-toggle` group and each
  `mat-button-toggle`, and is disconnected through the component's
  `DestroyRef`. The segments are observed as well as the group because a
  choice moves the tick from one segment to another: one shrinks by 30px
  and the other grows by 30px, and the group can keep its width while the
  chosen segment's edges move. It sees a late face, a rotation, the labels
  swapping at the breakpoint, a new text size, and the chosen segment
  widening while Material eases the tick's room in, 150ms after a 45ms
  delay with motion on, which no read straight after the choice can see.
  Setting `scrollLeft` changes no box, so the observer cannot feed itself.
  Where `ResizeObserver` is missing, it returns, as the app's other users
  of it do.
- **It replaced a `transitionend` handler.** The first version, at
  `15dd486f`, listened on the strip for a `padding*` transition's end. A
  review found that nothing re-ran the reveal after a later layout change,
  that the transition path had no case, and that the scroll cases never
  asserted that the strip overflowed. The observer covers the transition's
  widening as one box change among others, and the handler went.
- **The observer re-snaps the chosen segment into view after any box
  change of the strip, the group or a segment**, even when the reader has
  scrolled the strip away from it. A scroll alone changes no box and moves
  nothing; a rotation, a text size or a late face brings the chosen period
  back into view.

### A saved row is marked by a ringed tick in its corner

A tick that can be read is 9px wide or more. A phone row has 8px of start
padding, 3px of which select mode's bar takes, and a table's first cell
12px, so no tick fits beside a row's content without moving it. For the
two seconds a row is marked, its top-start corner holds a small ringed
tick instead.

`transaction-list.component.scss` (`f4952c48`, its `content` as `1767ab80`
left it), one mixin used by two rules:

```scss
@mixin saved-row-tick {
  content: '\2713\FE0E';
  position: absolute;
  z-index: 2;
  inset-block-start: 2px;
  inset-inline-start: 4px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 0.875rem;
  block-size: 0.875rem;
  border: 1px solid var(--text-primary);
  border-radius: 50%;
  background: var(--surface-card);
  color: var(--text-primary);
  font-size: 0.625rem;
  font-weight: 700;
  line-height: 1;
  pointer-events: none;

  @supports (content: 'x' / '') {
    content: '\2713\FE0E' / '';
  }
}

app-transaction-row.row-highlight,
tr.row-highlight > td:first-child {
  position: relative;
}

app-transaction-row.row-highlight::after {
  @include saved-row-tick;
}

tr.row-highlight > td:first-child::after {
  @include saved-row-tick;
}
```

- **The glyph is U+2713, in text presentation** (U+FE0E), with an empty
  alternative text after the slash, so a screen reader says nothing of it
  where the engine takes generated content's alternative text. An engine
  that does not drops the whole declaration, so since `1767ab80` the
  mixin declares the glyph alone first and the slash form under
  `@supports (content: 'x' / '')`: every engine draws the mark, and the
  silent form stands where it is known (*Known gaps*). The row's own name
  is unchanged.
- **A disc of the card's colour, ringed in the text's colour**, so the
  mark stands on whatever it laps and on any fill the row takes: the
  flash, the still tint, the hover tone or a chosen row's.
- **In the phone list it sits on the row's host**, where, as placed, it
  laps the corner of the category chip; **in the table it sits in the
  first cell**, above the date's first letter, or in the checkbox cell in
  select mode. What it laps is read by eye in journey 177.
  It is placed 4px in, clear of select mode's 3px bar, and 2px down.
- **It is there with motion on or off.** The rules are in no media query
  and are not animated, so the mark stands for the whole two seconds,
  under the flash and under the still tint alike.
- **It moves nothing.** It is absolutely placed, and the marked row's
  boxes are the unmarked row's.
- **Select mode's bar stays.** The bar is `::before`, at `z-index: 1`; the
  mark is `::after`. A marked, chosen row shows both.
- **A hovered row has none.** Hover is a tint, and every `::after` rule of
  the list's own stylesheet names `.row-highlight`.

### The four marks in forced colours

`src/app/state-cues.forced-colors.spec.ts` (`a7b93f55`, rewritten in
`8b653360`) reads the four through the real components in the lane, and
reads each mark against the surface painted under it: `paintedBackground`,
composited down to the canvas, which throws when nothing opaque is
painted, and every colour read is asserted opaque first. The first version
compared the pin's glyph with the button's face, which is transparent, so
the comparison could not fail and proved nothing. It compared the chip's
tick and the period's stroke with their elements' computed fills, and the
row's ring and glyph with the disc's, without asking that any be opaque.
It was rewritten so that every mark is read against what is painted under
it, and the row's ring also against the surface under the row.

- **The pin.** The pinned and the unpinned glyph differ by face and by
  font-set class. The system gives both glyphs one colour, so colour
  cannot tell them apart, and each stands off the surface under its
  button.
- **The month chip.** The chosen chip holds a tick with a box, in a colour
  other than the chip's painted fill, and no other chip holds one.
- **The period.** Material's tick is drawn on the chosen segment alone, its
  stroke in a colour other than the segment's painted fill.
- **The saved row**, in the phone list and in the table. The ring is solid
  and at least 1px on every side; the ring and the glyph are each in a
  colour other than the disc's fill, and the ring other than the surface
  painted under the row. An unmarked row's `::after` holds no content.

No state failed there, so no component was changed for it.

### Where it is held

**The pin, twelve cases** (`3d7aec45`), six in each of
`search-answer-history.component.spec.ts` (describe
*SearchAnswerHistoryComponent*) and `ai-search-dialog.component.spec.ts`
(describe *AiSearchDialogComponent*, *answer history*), in a describe *a
saved answer's pin, filled when pinned and outlined when not*:

1. *draws a pinned answer's glyph from the filled icon font and an unpinned
   one's from the outlined, in* plain, high contrast, dark and dark high
   contrast (four cases).
2. *swaps the face and aria-pressed together on a press, and back on the
   next*. Each fake history service's `togglePin` flips the stored record,
   so a real click runs the component's handler.
3. *keeps its name, its ligature, its hidden glyph and both boxes the same
   pinned and unpinned*.

**The month chip, ten cases** (`6de8405c`), in
`snapshot-timeline.component.spec.ts`, describe *the month chip*:

1. *holds one hidden tick before the chosen month and no other chip holds
   one*
2. *holds no tick on any chip while no month is chosen*
3. *names the chosen chip for its month alone, as it is named when not
   chosen*
4. *moves the tick and aria-pressed to the chip that is clicked*
5. *is at least 40px tall at the default text size and at Extra large, and
   the tick follows the text*: the tick's font size, line height, width
   and height read 1.3 times their size at Extra large.
6. *wraps in a 280px host and keeps every chip inside the row, with the
   tick shown*, in Verdana.
7. *paints the tick in the chosen chip's text on its fill, at 3:1 or more,
   in* each of the four palettes (four cases).

**The period, nineteen cases.** In `period-selector.component.spec.ts`
(`73905b2c`), describe *the chosen period's tick (real template)*, each
under the app's sheet order (`withAppCascade`):

1. *holds Material's tick in the chosen segment and in no other, 3:1 on its
   fill, at a desktop width, in* each palette (four cases).
2. *holds Material's tick in the chosen segment and in no other, 3:1 on its
   fill, at a phone width, in* each palette (four cases), in a 224px host
   with the short labels and the phone rules laid on through `underRule`.
3. *holds no tick on any period while a custom month is chosen*
4. *moves the tick to the segment the user clicks*

A segment counts as ticked when its wrapper has width and the
pseudo-checkbox's `::after` is opaque with both its strokes drawn.

In `period-selector.overflow.spec.ts` (`15dd486f`, `73905b2c`,
`d39f64c8`): *makes the chosen segment wider than its neighbours by its
tick, and keeps its words whole*, which replaces *starts the selected
segment's label as far in as every other segment's*: the tick 18px wide,
the chosen segment wider by the tick's end measured from the button's
start, its neighbours unchanged, its label unclipped, the tick before the
words and the words inside the segment. And the describe *overflow guard:
the period selector keeps the chosen segment inside its scroller, under
the phone rule*:

1. *ends the last period's segment inside a 216px scroller (a 280px host)
   after the user chooses it, out of view before, and leaves the page where
   it was*, and the same for a 224px scroller (a 288px host).
2. *ends the last period's segment inside a 216px scroller (a 280px host)
   on arrival, created with it chosen, and leaves the page where it was*,
   and the same at 224px. It asserts that the strip overflows from its
   first render and that its `scrollLeft` is above 0.
3. *brings the chosen segment back inside once its scroller narrows after
   arrival, and leaves the page where it was*
4. *brings the chosen segment into view when the period chosen before a
   custom month is chosen again*
5. *with motion on, ends the last period's segment whole inside the
   scroller once Material's tick has finished widening it*: built without
   `provideNoMotion()`, from *Custom*, waiting for the button's real
   `padding-left` `transitionend`, bounded at 2000ms.

The strip cases are self-adjusting. `makeItOverflow` narrows the scroller
to the group's width less 40px where the face in use lays the group inside
it, and fails the case unless the strip then overflows, so a narrower face
on the Linux runner cannot make a case pass with nothing to scroll. The
after-choice cases also assert that the last segment is not whole inside
before the click. Every strip case asserts that the page's own scroller
did not move, sideways or down. The fit-or-scroll case of 0213, *keeps the
group inside its scroller (en at 1.3 scrolls sideways) on one line with
every segment at least 40px wide*, keeps its self-adjusting form and runs
with the tick.

`household-overview.component.spec.ts`, carried in the `fix:` commit since
the tick moved what it pinned: *fits the period toggle in its strip under
the selector's phone rule, its chosen segment's tick and all, so the strip
neither scrolls nor draws a scrollbar*, at 311px.

**The saved row, twenty-one cases** (`0e66e96c`), in
`transaction-list.component.spec.ts`, describe *TransactionListComponent
the row a save lands on, marked still where motion is reduced*, in a
describe *the phone row's ringed tick* and its twin *the desktop row's
ringed tick*:

1. *holds a check mark in text presentation, silent to a screen reader, on
   a solid ring, while the row is marked*: the `content` holds U+2713
   U+FE0E and ends `/ ""`, the ring solid and at least 1px on every side,
   the disc round, the mark taking no touch.
2. *draws the ring and the glyph at 3:1 or more against the disc, in the*
   plain, high contrast, dark and dark high contrast *palette* (four cases).
3. *is 0.875rem across at the default size and at the Extra large scale,
   and lies inside the box it marks*
4. *is there with motion on, and under the in-app reduced motion*
5. *is gone with the highlight, and a row never marked holds none*
6. *moves no box of the row when it comes and goes*: every box in the
   row, marked and unmarked, to two decimals.
7. *keeps select mode's bar on a marked, chosen row and gains the mark
   beside it*: the bar 3px in the primary colour, and on a phone the mark
   at 3px or more from the start.

And the describe *the stylesheet's two marks*: *gives each list one rule
for it, outside any motion query, and the row never marked none*, which
finds one phone rule and one table rule, neither in a media query, and
every `::after` rule of the list's own stylesheet naming `.row-highlight`.

**Forced colours, six cases**, in `src/app/state-cues.forced-colors.spec.ts`,
run by `npm run test:forced-colors` with the earlier file's six, twelve in
the lane:

1. *forced colours*: *runs in forced colours*
2. *a pinned answer's pin in forced colours*: *draws a pinned glyph from
   another face and font-set class than an unpinned one, the two in one
   system colour, each off the surface under its button*
3. *a chosen month's chip in forced colours*: *holds a tick with a box in a
   colour other than the chip's painted fill, and no other chip holds one*
4. *a chosen period's segment in forced colours*: *draws Material's tick on
   the chosen segment alone, in a colour other than the segment's painted
   fill*
5. *a saved row's ringed tick in forced colours*: *draws the phone row's
   check mark and ring each in a colour other than the disc's fill, the
   ring also off the surface under the row, and no mark on an unmarked
   row*, and its twin for the desktop row.

**Red first.**

- The pin: 10 of 130 failed, the palette cases and the swap,
  `the unpinned glyph: Expected 'Material Icons' to be 'Material Icons Outlined'.`
  The name and box case passes before the change by design: it holds them
  equal.
- The chip: 8 of 36 failed, on the missing tick and a 35px chip.
- The period: 14 of 62 failed: the eight palette cases
  (`the segments with a tick: Expected $.length = 0 to equal 1`), the
  click case, the overflow tick case
  (`thisMonth: the tick's box: Expected null not to be null`) and the four
  scroll cases
  (`the chosen segment's end against the scroller's: Expected 230.609375 to be less than or equal 216.5`).
  The *Custom* case passed before and after; it guards the tick's absence.
- The strip, after the review: with `keepChosenInView()` made to return at
  once, 7 of 22 overflow cases failed, every strip case. With the observer
  never built, 2 failed: the narrowing case
  (`once the scroller has narrowed: the chosen segment's end against the scroller's: Expected 222.609375 to be less than or equal 184.5.`)
  and the motion case
  (`once the tick has settled: … Expected 253.609375 to be less than or equal 224.5.`).
  The *Custom* case passes without the observer, since `selectedPeriod`
  itself changes, and fails without the reveal.
- The saved row: 19 of 332 failed, on `content` reading `none` and on the
  stylesheet's rule counts reading 0.

**Gates.** `icon-labels:check`, `material:check`, `font-size:check`,
`direction:check`, `motion:check`, `colors:check`, `truncation:check`,
`stylesheet:check`, `comments:check`, lint and the production build each
passed on the commits that touched them. The unit run read 13630 at the
period selector's last commit.

### What was read

All in Karma, in Chrome Headless on one Mac, through the committed cases or
logging that was not kept. Widths are Verdana's where a case pins the face.

- **The pin.** Pinned: class `material-icons`, `font-family` `Material
  Icons`. Unpinned: class `material-icons-outlined`, `Material Icons
  Outlined`. The same in the four palettes. Before the change both read
  `Material Icons`, so the global sheet reaches the spec's page.
- **The month chip.** 40px tall at text size 1 and 41.3px at 1.3, where
  the chip read 35px before; the tick 16 by 16 at 1 and 20.8 by 20.8 at
  1.3. The tick against the chosen fill: 6.87:1 in plain and in high
  contrast, 5.14:1 in dark and in dark high contrast; the tick is in the
  chip's text colour.
- **The period.** The chosen segment 30px wider than unchosen, the tick's
  12px inset and its 18px. Under the phone rule at text size 1.3 the
  *Year* segment reads 57.06px unchosen and 87.06px chosen. The group at
  1.3 is 261.6px against a 216 or 224px scroller, so the strip overflows
  here without narrowing. With Material's motion on, a choice that moves
  the tick from one segment to the last leaves the last segment's end in
  place, the two paddings cancelling; a choice from *Custom* or of an
  earlier segment ends 30px wider than it was at the click. The household
  overview's strip fits at 311px under the phone rule with the tick; read
  under Karma's 756px window rules alone it measured 256px against 247px
  and would have scrolled.
- **The saved row.** The mark 0.875rem square; ring and glyph in
  `--text-primary` on a `--surface-card` disc, 3:1 or more in the four
  palettes.
- **Forced colours**, the palette `--force-high-contrast` gives on this
  Mac. The pin's glyphs `rgb(255, 255, 255)`, both, on a painted
  `rgb(18, 18, 18)` under each button. The chip's tick `rgb(255, 255, 255)`
  on the chip's painted `rgb(107, 107, 107)`, 16 by 16. The period's tick
  stroke `rgb(255, 255, 255)` on the segment's `rgb(18, 18, 18)`, its
  wrapper 18px. The saved row's ring and glyph `rgb(255, 255, 255)` on a
  `rgb(18, 18, 18)` disc, the ring 1px solid, over a `rgb(18, 18, 18)`
  surface, in both lists.

### How the issue's criteria stand

1. **A property other than colour, in every palette: met.** The pin by its
   face, read in each palette; the chip and the period by a tick, read in
   each palette at 3:1 on the chosen fill; the saved row by its mark, its
   ring and glyph read in each palette at 3:1 on its disc.
2. **Each state shows under forced colours: met**, in the local lane.
3. **Each chip at least 40px tall: met**, at text sizes 1 and 1.3.
4. **A saved row's mark reads apart from a hovered row: met by
   construction.** The mark is a shape a hovered row never holds; the
   stylesheet case holds that only a marked row or its first cell has an
   `::after`. No case hovers a row.

## What was rejected

- **Weight**, for the reasons under *Decision*.
- **A border width.** The chip already draws a 1px border, and a wider one
  would change its size with the state, and the pin is an icon button
  with no border to widen.
- **A tick beside the saved row's content.** It does not fit the row's
  start padding or the table's first cell without moving the row's
  content, and a row that shifts for two seconds after every save is worse
  than one that does not.
- **Another tint, bar or outline for the saved row.** Hover is a tint,
  select mode a bar and focus an outline; a fourth look built from one of
  those would read as one of them.
- **`scrollIntoView`** for the chosen period. It scrolls every scrolling
  ancestor, the page among them.
- **A `transitionend` handler** for the eased tick, as built first. It ran
  for one cause of a box change and missed the others.
- **A 1px ring on the pinned pin**, the plan's fallback should the shipped
  outlined font not draw `push_pin`. Nothing read showed that it does not,
  so the fallback was not taken; journey 177 reads the glyph.
- **A tick in the narrow toggle rows.** 0213 dropped it to give the words
  room in a row under 420px; weight and Material's band stand there.

## Consequences

- **A reader without the colour can tell the four states**, and so can a
  reader in forced colours.
- **The period strip scrolls in more cases on a phone.** The chosen segment
  is 30px wider, and the strip keeps it in view on arrival, after a choice
  and after any box change of the strip, the group or a segment. A rotation
  or a text-size change brings the chosen period back into view even
  after the reader scrolled the strip away from it.
- **The month chips are taller**, 40px at text size 1, and the chosen chip
  wider by its tick and a 4px gap.
- **For two seconds after a save a small mark laps the row's corner**: the
  category chip's corner on a phone, the space above the date's first
  letter in the table, the checkbox cell in select mode.
- **The outlined icon font is now drawn.** The two pins are its only users,
  so the first unpinned pin a session draws fetches its 155 kB file, and
  `font-display: block` holds the glyph blank while it loads.
- **The four states keep their colours.** The tick and the face are added
  to the colour, not put in its place.

## Departures from the issues and the plan

- **The pane was not asked first whether the outlined font draws
  `push_pin`.** The plan opened the pin's work with that reading. The
  change was made on the font's declaration and the computed face, and
  the glyph was left to journey 177, whose screenshots told the filled
  pins from the outlined one without colour, both icon fonts loaded.
- **The period selector's stylesheet is unchanged.** The plan had the
  phone rule's paddings re-read so the tick would not cut a label. They
  were: Material pads the button and the app pads the label content, so
  the tick has its room and the label its own.
- **The keep-in-view step runs from an `afterRenderEffect` and a
  `ResizeObserver`**, where the plan named the scroller's position set from
  the segment's offsets after render. Boxes are read with
  `getBoundingClientRect()`, so a box difference holds in either
  direction, and the observer stands where the first build had a
  `transitionend` handler.
- **The household overview's fit case was rewritten in the period's `fix:`
  commit.** It read the strip under Karma's window rules, where the tick
  made it scroll, and now reads it under the selector's phone rule, as a
  phone has it.
- **Reduced motion is read by the app's class, not the media query.** The
  plan asked for the mark under the media query too. The stylesheet case
  holds that both rules stand in no media query, so the query cannot take
  them away; no case emulates it.
- **A hovered row is not hovered.** The plan asked that a hovered,
  unmarked row hold no mark. The cases hold a row never marked to none and
  every `::after` rule of the list to `.row-highlight`. Journey 177's
  second reading hovered an unmarked table row with a real pointer: it
  matched `:hover`, took the hover fill, and its first cell's `::after`
  was `none`.
- **The forced-colours cases compare against painted surfaces**, where the
  plan spoke of a face colour. A button's face can be transparent, and a
  comparison with it holds nothing.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 177](../e2e.md#177-pinned-chosen-and-saved)), the
second of the code tree at `c34843e2`. One change to app code came after
it, `1767ab80`, the tick's plain `content` for an engine without
generated content's alternative text; it was read by its unit case, by
the forced-colours lane and in the built stylesheet, not in a browser.
A pinned pin drew from `Material Icons` with `aria-pressed="true"` and an
unpinned one from `Material Icons Outlined`, each button 40 by 40px, on `/search-history` and in
Smart Search; a press swapped them and the screenshots told them apart
without colour, in light and in dark high contrast. The chosen month chip
led with a 16px `check` glyph, hidden from the accessibility tree, each
chip 40px tall, 45.2 at text size 1.3. The chosen period segment was 30px
wider by its tick, on it alone, at 1024, 375 and 320px in English,
Japanese and Traditional Chinese at both sizes; at 320px and *Extra
large* the scroller kept the chosen segment in view after each choice,
and the page never scrolled sideways. A row saved through the real form,
in the phone list and in the table, with motion on and under *Reduce
motion*, carried the ringed tick, 14 by 14px, its ring at 16.12:1 or
more and its glyph at 17.74:1, for about two seconds; a real hover over an
unmarked row drew none.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 25
frames in 400 ms ([journey 177](../e2e.md#177-pinned-chosen-and-saved)),
every press a real click: the pins' two faces on `/search-history` and in
Smart Search, told apart in shots; the month chips' tick; the period strip
fitting at 375 and 1024px in the three languages and, at 320px and *Extra
large*, moving on its own to keep each chosen segment in view (0, 23.5 and
1 in English; 1 and 21.5 in Japanese and Traditional Chinese). The
saved-row mark was seen 209 to 325 ms after the submit and stood 2004 to
2013 ms, in both lists, with motion on and reduced, its ring at 16.12:1
and its glyph at 17.74:1.

## Known gaps

- **Where an engine does not take generated content's alternative text**
  (Safari before 17.4, Firefox before 128), the saved row's mark is drawn
  from the glyph alone and its glyph is not silenced, so a screen reader
  there may read a check mark.
- **What a spec cannot read of a glyph.** Karma serves no fonts, so the
  pin's case that holds its box the same pinned and unpinned cannot see a
  difference in the two glyphs' widths. The two glyphs are read by eye in
  journey 177.
- **What journey 177 did not read**: the mark over a table row in select
  mode, where it shares the checkbox cell; a marked row under the sticky
  select bar; either list in right to left; and, beyond the screenshots
  of a ringed tick, whether the glyph draws as text and not as an emoji
  on every platform. The pins, the chips' heights in the app's own face,
  the period strip in three languages at both sizes and three widths,
  and the saved row's mark with motion on and under *Reduce motion*, what
  it laps, its going and its absence on hover, were read (*What the
  browser runs found*).
- **The saved row's mark has `z-index: 2`, the sticky select bar's**
  (`.select-bar.selecting`). A marked row scrolled under that bar could
  paint its mark over the bar for up to two seconds; 1, the row bar's,
  would not. No case reads it.
  *Closed by
  [0268](0268-four-small-holds-and-what-two-width-cases-assumed.md):
  the bar takes `z-index: 3` and the mark keeps 2, held by a case.*
- **No table-side clearance case and no right-to-left case for the mark.**
  On a phone a case holds the mark 3px or more from select mode's bar; in
  the table no case reads it against `td.col-select::before`, and no case
  reads either list in right to left.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  a case reads the mark against the select cell's bar, and one reads
  both lists right to left.*
- **The period's tick is read against the segment's fill**, in the
  component spec and in the lane, not against the surface painted under
  the tick's wrapper. Whether anything is painted between the two is not
  read.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  the component's case reads it against what is painted under its
  box, every box between at full strength. The lane's reading is as it
  was.*
- **Spec cleanup left in `period-selector.overflow.spec.ts`.** The motion
  case starts its bounded wait for the transition before expectations and
  the click, so a case that failed before it awaits would leave the
  timer's rejection unhandled. The arrival case removes its measuring
  twin's host outside a `finally`. It also gives its second strip the
  phone layout from the first render through a scoped sheet of
  `!important` declarations, more machinery than the other cases. Two
  cases keep `fixture.autoDetectChanges()`, since a plain
  `detectChanges()` after a click let the zone's own tick run the render
  hook before the unattached fixture had the checked class.
  `followChoice()` reads `isCustomPeriod()` beside `selectedPeriod()`,
  from which it is computed, so the second read adds nothing.
- **Smaller repeats.** The 78-line pin block is the same in the two specs;
  the chosen-month expression stands three times in the timeline's
  template; the 1.3 times case allows half a pixel; the chip's tick case
  reads the month by stripping the word *check* from the text.
  *Narrowed by
  [0313](0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  the chosen-month expression stands once, in a `@let`.*
- **What the emulator lane reads of the four cues, and what it does
  not.** Its cases (`61707616`) read Smart Search's pinned and unpinned
  pins from the two icon fonts and a press swapping them
  (`dialog-sizes.smoke.spec.ts`); and the period selector's tick with the
  chosen segment kept inside its strip at 320px in English at *Extra
  large*, the chosen month chip's tick with every chip 40px tall, and a
  transaction saved through the real form landing with the ringed tick
  (`phone-rows.smoke.spec.ts`). No emulator case reads the pins on
  `/search-history`, the period strip in Japanese or Traditional Chinese,
  or the mark under *Reduce motion*; and none of the unit cases has run
  on the Linux runner.
- **Forced colours are read on this Mac alone**, in one forced palette, by
  a lane CI never runs.
