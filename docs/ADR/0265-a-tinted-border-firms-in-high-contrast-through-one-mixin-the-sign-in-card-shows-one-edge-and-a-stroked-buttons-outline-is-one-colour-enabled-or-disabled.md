# 265. A tinted border firms in high contrast through one mixin, the sign-in card shows one edge, and a stroked button's outline is one colour enabled or disabled

**Status:** Accepted, implemented · **Date:** 2026-12-21 · **Issues:** #673

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

Under high contrast three kinds of edge were still faint or doubled.
Twenty-four borders in twelve stylesheets mixed 20 to 40% of a hue over
transparent and read 1.5 to 2:1. The sign-in card would have drawn the
firm edge every card gets inside its own glass border. And a disabled
stroked button kept Material's 12% outline while its words firmed. Now
each tinted border is written by one mixin and takes `--border-primary`
under high contrast, the sign-in card shows one edge, and a stroked
button's outline is `--border-primary` there whether the button is enabled
or disabled. The three are rows of tracker #622, from its follow-up bundle
#673.

Closes a gap of
[0246](0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md),
the tinted borders and the disabled stroked outline it left under 3:1, and
one of
[0245](0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md),
the sign-in card's spec keeping a sheet-order helper of its own.

Amends 0246: the three cards that firmed a tinted border by a rule of
their own, the AI summary, the insight narrative and `/about`'s donate
card, now firm it through the mixin, and a stroked button's outline joins
the Material roles high contrast moves. Applies 0245's `withAppCascade`
and the stylesheet helper of
[0264](0264-every-card-draws-one-corner-carried-by-one-token.md).

## Context

**Tinted borders.** 0246 held the app's three border tokens at 3:1 on five
surfaces under high contrast, and listed as its first known gap the
borders that take no token: `border: 1px solid color-mix(in srgb,
var(--color-error) 30%, transparent)` and its kin. Journey 175 had read
`/data`'s danger zone at 1.48:1 in light high contrast and 2.08 in dark.
There were 24 such declarations in 12 stylesheets. Three cards had been
firmed by hand, each with a `:host-context(.high-contrast)` rule that set
`border-color: var(--border-primary)`.

**The sign-in card.** Under high contrast every elevated card's
transparent `::after` border takes `--border-primary`. A card that draws a
border of its own sets `--high-contrast-card-edge: transparent` so that it
shows one edge. The sign-in card draws a glass border, white at 30% in
light and 10% in dark, and did not opt out.

**The disabled stroked outline.** 0246 moved a disabled button's words to
`--text-disabled` and left a disabled stroked button's outline at
Material's 12% of the on-surface colour, 1.27 and 1.33:1 on `/ai`, exempt
as disabled.

## Decision

### One mixin writes a tinted border

`src/theme/_tinted-edge.scss` holds
`tinted-edge($hue, $share, $side: null, $width: 1px, $style: solid)`. It
writes the border's colour as
`var(--tinted-edge-firm, color-mix(in srgb, $hue $share, transparent))`:
a whole `border` by default, one side's with `$side`, and the colour alone
with `$width: null`. All 24 declarations take it, in the same 12
stylesheets, with the hue and share each had. The selected row of the
import review keeps its 35% in the dark theme beside 25% in the light.

### High contrast sets one property

`.high-contrast` in `src/styles.scss` sets
`--tinted-edge-firm: var(--border-primary)`. The property is set on
`<html>` and inherits, so it reaches a component's box with no
`:host-context` rule. Outside high contrast it is unset, the `var()` falls
back, and every border computes to the colour it was. The three rules that
firmed a card by hand are deleted.

### The three hover borders take the mixin, and keep a second cue

Three `:hover` rules mixed a border: the category form's icon option, and
`/data`'s export button and import drop zone. Each also changes the fill.
Under high contrast the hovered edge is then the same `--border-primary`
as at rest, and the fill is what says the pointer is over the box. None
needed `--color-primary` for its edge.

### What it reads

The lowest ratios the firm edge reads under high contrast are 3.83:1 in
the light palette, on `.smart-import-section` against the first stop of
its gradient, and 4.20:1 in the dark, on `.import-dropzone` against its
hovered fill. Against a card's fill the edge reads 4.83:1 in light and
5.15:1 in dark.

### The sign-in card shows its own border

`.login-card` sets `--high-contrast-card-edge: transparent`, and
`:host-context(.high-contrast) .login-card` sets
`border-color: var(--border-primary)`, written after the nested dark-theme
`border` shorthand and in both themes. Against the card's fill the border
reads 4.83:1 in light and 5.15:1 in dark. Outside high contrast the glass
edge is as it was.

### A stroked button's outline is `--border-primary`, enabled or disabled

`.high-contrast` sets both `--mat-button-outlined-outline-color` and
`--mat-button-outlined-disabled-outline-color` to `var(--border-primary)`.
The words tell a disabled button: they keep `--text-disabled`.

It got there in two commits. The first (`d6a1e7c6`) gave the disabled
outline the disabled words' colour, as the issue asked, and the enabled
outline `--border-primary`. The disabled outline then read 7.56:1 in light
and 11.31:1 in dark, heavier than an enabled button's 4.83 and 5.15, so
the second (`b34db538`) set the disabled outline to `--border-primary`
too.

### `colors:check` keeps a mix out of a border

`scripts/check-colors.mjs` gains two rules. `edge-mix` fails a
`color-mix()` written in any `border*` or `outline*` declaration, in a
stylesheet or a component's inline styles: a tinted edge is written with
the mixin and nowhere else. It fails one by two other doors as well,
added after the review (`6ee3c261`): a custom property whose name ends in
`outline-color` or `border-color`, as
`--mat-button-outlined-outline-color` does, and a key so named in a
Material override map, as `outlined-outline-color` in
`mat.button-overrides`. A mix given to either reaches the same outline and
would stay under 3:1 in high contrast. The tree held no such value, so
nothing is exempted. `tinted-edge-hue` reads the first argument of a
`tinted-edge` include, which the scanner would otherwise never see inside
the mix, and passes a declared `var()` with no fallback or `currentColor`;
an undeclared token there would make the border invalid and paint
`currentColor`. A hex given as the hue is the literal rule's, once. A
Material override's key that names no edge's colour,
`outlined-ripple-color` for one, is not an outline; a custom property
whose name only holds the words, `--border-color-wash`, is not one either;
and a `color-mix()` in a fill beside a tinted edge passes.

*Amended by
[0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
`edge-mix` also fails a Sass variable the file itself declares as a
`color-mix()` where a border, an outline or an edge-named custom property
uses it, and a third rule, `ring-mix`, fails a `box-shadow` layer over a
`color-mix()` that draws a ring: no offset on either axis, a blur written
as zero, and a spread that is written and is not zero as written. A layer
with no spread, or a spread of zero, paints nothing and passes.*

### Where it is held

`src/app/tinted-edge.spec.ts`, the describe *a tinted border*, lays each
box under its component's compiled stylesheet (`mountUnderSheet`) and
reads it in the four palettes:

- *twelve stylesheets carry it* and *all twenty-four declarations take the
  mixin*.
- `reaches a component from <html>: --tinted-edge-firm is set under high
  contrast only, and inherits`.
- One case a box, its title naming the component and the markup laid and
  ending *the tint it was outside high contrast, the firm border at 3:1
  inside*: outside, the same mix;
  inside, `--border-primary`, opaque, at 3:1 against the box's own fill,
  each stop of its gradient where it has one, a card's fill and the page.
- Three of the form *DataManagementComponent .export-btn:hover: the tint
  it was outside high contrast, the firm border at 3:1 on the hovered fill
  inside*, each also holding that hovering still changes the fill.
- Twelve of the form *AboutComponent: no border or outline mixes a colour
  outside the firm edge, and no rule firms one by hand*.

`data-management.component.spec.ts` reads the two hover edges' declared
value as the mixin writes it.

`login.component.spec.ts`, *its edge (real template)*: *shows one edge
under high contrast, its own border in the border's colour at 3:1 on the
card's fill, and the glass edge outside it*. The spec's own
`inTheAppSheetOrder` is gone; it reads the app's sheet order through the
shared `withAppCascade`.

`src/app/high-contrast.spec.ts`:

- *draws a disabled stroked button's outline as an enabled one's under
  high contrast, firm and no heavier, and in Material's outside it*.
- *draws an enabled stroked button's outline in the border's colour under
  high contrast, at 3:1 on a card and the page, and in Material's outside
  it*.
- *moves no box between a palette and its high-contrast twin* now reads
  the enabled stroked button too.

On the emulators, `phone-rows.smoke.spec.ts`: *firms /data's Danger Zone's
tinted edge, translucent as it ships, to an opaque 3:1 against its own
fill and the page once high contrast is set as the settings page sets it,
in light and in dark*.

`npm run colors:check`, whose self-test holds the two new rules.

## What was rejected

- **A `:host-context(.high-contrast)` rule beside each of the 24.** The
  three written that way were the pattern, and 21 more had been left
  because there were too many to write.
- **`--color-primary` on a hovered edge.** It was kept for a hover rule
  that changed nothing but its border. None does.
- **The disabled outline in the disabled words' colour.** Built first; it
  drew a disabled button heavier than an enabled one.

## Consequences

- Under high contrast every tinted border reads 3:1 or more, and outside
  it nothing moved.
- A new tinted border is one include, and a `color-mix()` written into a
  border fails the gate.
- Under high contrast an error box, a warning box and an AI box share one
  edge colour. Their fills and words still differ.
- A stroked button's outline no longer says whether it is disabled under
  high contrast; its words do.

## Departures from the issues and the plan

- **The disabled outline does not follow its words.** The issue and the
  plan asked that it firm with them. It did, read heavier than an enabled
  outline, and was set to the enabled outline's colour.
- **The enabled outline moved as well.** Material's own `--mat-sys-outline`
  was left alone by 0246; it is `--border-primary` under high contrast now,
  so that the two outlines are one colour.
- **No hover rule took `--color-primary`.** The plan kept it for a rule
  that changed only its border.

## What the browser runs found

Journey 198 of [e2e.md](../e2e.md), read once on 2026-12-21 with the
browser pane out of view and the palettes set by the classes on `<html>`,
so diagnostic-grade. The sign-in card showed one edge in each of the four
palettes, its `::after` transparent, the border 4.83:1 on white in light
high contrast. As read in the browser, against the nearest opaque fill
behind each box, `/data`'s danger zone was 4.32:1 in light high contrast
and 6.49:1 in dark, its smart-import section 4.43:1 and 5.79:1 against the
page behind its gradient, and the failed import's errors box on
`/import/history` 4.32:1 and 6.49:1 on its own fill, 4.83:1 and 5.15:1 on
the card; these are the browser's readings of four boxes, and the lowest
ratios above, 3.83:1 and 4.20:1, are the spec's over every box and stand
as they are. `/ai`'s two disabled stroked buttons read 4.6:1 and 5.73:1 on
the card. Not read: the sign-in card's border against its fill as painted
over the gradient, an enabled stroked button beside the disabled two, the
import review's selected and duplicate rows, and the other nine
stylesheets' boxes.

Read on 2026-12-23, out of view, on the tree at `88970142`, with high
contrast and dark set through the services: the review's selected row
and duplicate row, as the gap below records; and an enabled stroked
button beside a disabled one, *Forget all* twice on `/ai` and *Sign
Out* and *Set a PIN* beside *Reset to default* on `/settings`, every
outline `rgb(107,114,128)` in light high contrast, 4.6:1 on the card and
4.83:1 on white, and `rgb(143,143,143)` in dark, 5.73:1 and 5.15:1. Not
read: the sign-in card over its gradient, the other nine stylesheets'
boxes, and any of it with the pane in view.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms: the four steps of journey 198, the review's two rows
and the five stroked buttons, every colour and every ratio as the reading
out of view gave them, with captures of the review in both high-contrast
palettes. One figure differs from the journey's steps and not from that
reading: a border's ratio against its own tinted fill is 4.36:1 in light
high contrast and 4.6:1 in dark once the fill is laid over what stands
behind it, where the steps give 4.32:1 and 6.49:1. Not read: the sign-in
card over its gradient, and the other nine stylesheets' boxes.

## Known gaps

- **The hue is lost under high contrast.** A box that was told from its
  neighbours by the tint of its edge is told by its fill and its words.
- **In the import review a selected row and a duplicate row share one
  edge colour there.** Each keeps another cue: a selected row its checked
  checkbox and its own fill, a duplicate row its *Duplicate* badge and its
  own fill.
  Read on 2026-12-23, out of view: the two edges are 1:1 against each
  other in both high-contrast palettes, and the two fills 1.05:1 in
  light and 1.03:1 in dark, so the fill tells little. The checked box
  reads 5.95:1 on its row in light and 8.37:1 in dark beside an empty
  box outlined at 8.95:1 and 11.43:1, and the word *Duplicate* 4.68:1
  and 4.75:1 on its badge: the checkbox and the word carry it.
  Read in view on 2026-12-23: the same figures, and in captures of both
  palettes the two rows read apart by the filled box against the empty
  one and by the badge, the fills by a faint cast only.
- **The sign-in card's border is faint against the gradient behind it.**
  It reads 1.32 to 2.36:1 against the light gradient's three stops and
  3.39 to 4.94:1 against the dark one's. The 3:1 is against the card's
  fill, and the card's fill is what tells it from the page.
- **The sign-in card's fill is 90% of `--surface-card`** over that
  gradient, and the case scores the border against the token, not against
  the painted mix.
- **The contrast gate still cannot read `color-mix`.** The 3:1 is held by
  the painted cases above and not by `contrast:check`.
- **`colors:check` did not read a tinted ring drawn by `box-shadow`**,
  `inset 0 0 0 1px color-mix(…)`, which is an edge by another property.
  Not listed when this record was written; #683 lists it.
  *Closed by
  [0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
  `ring-mix` fails a layer over a `color-mix()` with no offset, a blur
  written as zero and a spread that is written and is not zero as
  written; a layer with no spread paints no ring and passes.*
- **Nor a Sass variable that holds a mix and is used in a border later.**
  Not listed when this record was written; #683 lists it.
  *Closed by
  [0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
  `edge-mix` fails such a variable of the file's own in a border, an
  outline or an edge-named custom property.*
- **`colors:check` reads the mixin's first argument only.** A share that
  is no percentage, or a side that names no border, is the compiler's to
  refuse.
- **A hovered box's second cue is the fill alone** under high contrast, on
  the three boxes above.
