# 246. High contrast moves Material's roles, and its own borders reach 3:1

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #572

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../testing.md](../testing.md), [../../README.md](../../README.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

The app's high-contrast setting moved six of the app's tokens and drew a
3px focus ring, and left everything drawn in Material's roles or in the
app's surface tokens as it was. In dark high contrast the moved borders
themselves stopped short of 3:1. So a reader who turned it on got firmer
text and app borders beside the same faint Material lines as before: a
progress track at 1.16:1 on its card, a tab line under 2:1, `/ai`'s
outlined cards at about 1.6:1, cards with no edge at all, disabled
labels at Material's 38%, a focused field's 2px outline, and six dividers
drawn in a surface's colour at about 1.1:1. Four things stand now. **The
ramp**: light high contrast's `--border-secondary` and dark high
contrast's three borders are moved so that every border reads at least
3:1 on each of five surfaces, and `contrast:check` scores those thirty
pairs in a table of its own. **The dividers**: eight lines drawn in
`--surface-muted` take `--border-secondary`, the same colour outside high
contrast and a 3:1 one inside it. **Material's roles**: under
`.high-contrast` the app moves `--mat-sys-outline-variant`, the disabled
label colour of five button kinds and the icon button's, and the outlined
field's focus width, by Material's own tokens. **Material's own
transparent lines**: a progress bar's outline and an elevated card's
`::after` border take `--border-primary`, so a track gains an edge and a
card gains one, and no box moves by a pixel; five cards that draw a
border of their own opt out by one custom property. A tab strip keeps one
line, the app's, in every mode. The findings are draft
[F9](../ui-audit/ledger-2026-11.md#f9-high-contrast-leaves-materials-own-lines-and-surfaces-as-they-were-and-the-dashboards-cards-come-in-two-looks)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
its rows A92 and A98 and A28's form fields, and a row of tracker #622.
The cards' one look, which #572 also asks for, is
[0245](0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md)'s.

Amends
[0070](0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md),
*High contrast is deliberately not a second theme*. Its rule stands:
high contrast moves no surface and no brand colour, and the
`.dark-theme.high-contrast` block continues the dark-neutral ramp. What
changes is *legibility tokens only*. High contrast now also moves four of
Material's roles by their tokens and draws two of Material's transparent
lines, and the borders it moves are held at 3:1 by a gate.
`docs/accessibility.md`'s *High contrast is not a second theme* said
what 0070 said, and was rewritten for this when the reference pages were
brought up to date (`71071be2`).

Keeps the focus look of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
its fourteen Material selectors still take a 3px indicator under
`.high-contrast`, and the app's own outline is still 3px there. An
outlined form field, in neither list, now draws its focus outline 3px
under high contrast too, through Material's own width token.

Closes a gap of
[0210](0210-a-destructive-button-takes-the-error-role-mapped-once-in-the-theme.md),
whose *Known gaps* leaves #572 open on the tracker.

Applies 0245's rule on weight: each rule this record adds over a
Material selector counts more than Material's, and each case that reads
one runs under `withAppCascade`, the app's sheet order.

## Context

### What high contrast moved

`AccessibilityService` puts `.high-contrast` on `<html>`, beside
`.dark-theme` in dark. `src/styles.scss` answered with two blocks,
`.high-contrast` and `.dark-theme.high-contrast`, each setting
`--border-primary`, `--border-secondary`, `--border-strong`,
`--text-secondary`, `--text-muted` and `--text-disabled`; a list of
fourteen Material controls whose focus indicator widens to 3px; and
`.high-contrast :focus-visible`, a 3px outline. Nothing under `src/` set
a `--mat-*` token under `.high-contrast`.

#572 read every route in the shell and four dialogs at 375px, in en at
text size 1, in light and dark high contrast, against the emulators.

**Light high contrast.** The budget and goal tracks, Material's
`rgb(226, 225, 241)`, read 1.16:1 on the card, and the same colour under
the tab strips 1.18 and 1.29:1. `/ai`'s provider cards and its auto-sync
row, `rgb(197, 197, 212)`, read 1.56 to 1.62:1. The dashboard's four
content cards drew no edge: their fill read 1.02:1 on the page. Disabled
Material buttons kept their 38% label, 2.24 to 2.34:1, where
`--text-disabled` would read 7.56:1. Six dividers drawn in
`--surface-muted` read 1.01 to 1.10:1. High contrast's own
`--border-secondary`, `#9ca3af`, read 2.29 to 2.33:1.

**Dark high contrast.** `--border-primary`, `#5a5a5a`, read 2.42:1 on the
card and 2.72 on the page; `--border-secondary`, `#4a4a4a`, 1.88 and
2.11; `--border-strong`, `#717171`, 3.42 and 3.84. So the header's edge,
the stat, budget and recurring cards, the quick filters and every other
edge drawn in `--border-primary` read 2.42 to 2.72:1, where light high
contrast gave the same token 4.43 to 4.83. Material's tab line read 1.79
to 2.01, the track 1.84, the provider cards 2.01, the household rows
1.21, and the disabled labels 2.87 to 3.02.

**Focus.** A focused outlined field kept Material's 2px outline under
high contrast, where a button's indicator and the app's ring draw 3px.

### What was read in the code

- **The gate scored no border.** `scripts/check-contrast.mjs` scores
  `PAIRS` against WCAG AA in four modes, and its `EXEMPT` rows record
  `--border-primary` and `--border-strong` on `--surface-card` as
  hairlines 1.4.11 does not ask 3:1 of. Nothing scored a border in high
  contrast, where it is the edge the reader turned the setting on for.
- **Material ships two transparent lines.** In Material 22.2.7, read in
  `node_modules/@angular/material/fesm2022/`, `.mat-mdc-card::after` is
  an absolutely placed box over the whole card with `border: solid 1px
  transparent`, and `.mat-mdc-card-outlined::after` sets `border: none`.
  `.mdc-linear-progress`, which the bar's host carries, has `outline:
  1px solid transparent`. Both lines are drawn and invisible; neither
  takes room.
- **Material's tab divider is on the label container.**
  `.mat-mdc-tab-label-container` draws a bottom border of
  `--mat-tab-divider-height` (1px) in `--mat-tab-divider-color`,
  falling back to `--mat-sys-surface-variant`. The app draws its own line
  on the list, `mat-tab-group[appTabStripScroll] .mat-mdc-tab-list`, in
  `--border-primary`, and pads the label container 12px below it for the
  scrollbar, so Material's divider stood about 13px under the app's.
- **Material's disabled colours are tokens with a fallback.** Each
  button kind reads `--mat-button-{kind}-disabled-label-text-color`,
  falling back to `color-mix(in srgb, var(--mat-sys-on-surface) 38%,
  transparent)`; the icon button reads `--mat-icon-button-disabled-icon-
  color`. The warn override in `src/styles.scss` sets enabled colours
  only.
- **The focus width is a token.** An outlined field's notch pieces take
  `--mat-form-field-outlined-focus-outline-width` while it is focused.

### Why no case saw it

No case read a Material role, a card's `::after` or a bar's outline in a
high-contrast palette. The tab strip's cases read
`.mat-mdc-tab-header`'s bottom border as 0, an element Material never
draws its divider on, so they passed with the divider there. The gate
scored no border in high contrast.

## Decision

The issue proposed mapping Material's outline, surface and disabled roles
to the high-contrast tokens, a 3px focus outline on a field, a dark ramp
that reaches 3:1, and one look for the cards. This record takes each,
with one difference: a progress track takes an edge, not a darker fill.

### The ramp reaches 3:1 on five surfaces

`19689eb0` moves four values:

| Token | Light high contrast | Dark high contrast |
|---|---|---|
| `--border-primary` | `#6b7280` (unchanged) | `#5a5a5a` → `#8f8f8f` |
| `--border-secondary` | `#9ca3af` → `#7a8290` | `#4a4a4a` → `#878787` |
| `--border-strong` | `#4b5563` (unchanged) | `#717171` → `#a3a3a3` |

Neither high-contrast block moves a surface, so the five surfaces are
the theme's own: in light `--surface-card` `#ffffff`,
`--surface-background` `#f5f5f5`, `--surface-muted` `#f3f4f6`,
`--surface-strong` `#e5e7eb` and `--surface-hover` `#f9fafb`; in dark
`#1e1e1e`, `#121212`, `#2d2d2d`, `#383838` and `#3d3d3d`. Each new
value clears 3:1 on all five and keeps its block's ramp, a cool grey in
light and a neutral grey in dark, with secondary still the quietest,
primary next and strong the firmest. The ratios are under *What was
read*.

### The gate holds high contrast's edges in a table of their own

`67027526` adds `HIGH_CONTRAST_EDGES` to `scripts/check-contrast.mjs`:
each of `--border-primary`, `--border-secondary` and `--border-strong`
on each of the five surfaces, fifteen rows, each with its reason.
`edgeFindings` scores them at `NON_TEXT`, 3:1, in `light-hc` and `dark-hc`
only (`EDGE_MODES`), thirty pairings, and the report gains its own line:

```
Scored 30 high-contrast edge pairings (15 edges on surfaces, in light-hc and dark-hc only) at 3:1.
```

**The table is kept apart from `PAIRS`.** A row of `PAIRS` is scored in
all four modes at AA, and the self-test refuses a pair that is both
scored and exempt under the same name. `--border-primary` and
`--border-strong` on `--surface-card` are `EXEMPT` as hairlines in every
mode, and stay so: outside high contrast the default palettes keep their
hairlines, and the exemptions that cover them keep holding. In high
contrast the same pairs are scored by the edge table.

Eight self-test rows hold the table: the fixture edge is 2.54:1 on
white; *an edge under 3:1 on the card is a finding in a high-contrast
mode only* (the same value in `light` is no finding); *an edge that
clears 3:1 is no finding in a high-contrast mode*; *the production edge
table scores nothing in light or dark*; *a high-contrast edge row that
names an unknown token is a finding*; *every edge row carries a reason*;
*the edge table names each border on each of five surfaces* (15); and
*no edge row is also scored or exempt under the same name*.
`README.md`'s row for the gate adds that it holds high contrast's
borders at 3:1.

### Eight dividers take the border's token, where the plan named six

A line drawn in `--surface-muted` is drawn in a surface's colour, which
high contrast does not move, so it stayed at about 1.1:1 there. Outside
high contrast `--border-secondary` is the same colour as
`--surface-muted`, `#f3f4f6` in light and `#2d2d2d` in dark, so the swap
changes nothing there and moves the line to 3:1 inside it.

`02dfafe7` changes the six declarations #572 named, each
`border-block-start` but the filters' `border`:

- `weekly-recap.component.scss`, `.card-footer`;
- `upcoming-bills.component.scss`, `.net-footer`;
- `transaction-filters.component.scss`, the open suggestions' edge;
- `household-overview.component.scss`, `.member-line + .member-line` and
  `.overview-row + .overview-row`;
- `household-plans.component.scss`, `.contribution + .contribution`.

The plan asked for a grep for any other line drawn in a `--surface-*`
colour first. It found two more, drawn as a 1px box's fill rather than
as a border: `.divider` in `recent-transactions.component.scss` and
`.mobile-divider` in `transaction-list.component.scss`, each
`height: 1px; background: var(--surface-muted)`. `28e9830a` changes both
to `background: var(--border-secondary)`. The grep's other hits are no
line: the recurring list's hover halo, a 4px `box-shadow` that fills the
hover surface; the transaction list's hidden 1px `.window-sentinel`; and
the recurring form's 1px rule, already in `--border-primary`.

**`expectEdgeFirmInHighContrast`**, in
`src/app/core/services/testing/divider-edge.ts`, reads a divider in the
four palettes. Given an element, the longhand colour property that draws
its line, a label and the token the line was drawn in before
(`--surface-muted` by default), it reads, in light and dark, that the
colour is the old token's, and in both high-contrast palettes that it
reads at least 3:1 against `paintedBackground`: what is painted behind a
border's element, or, for `background-color`, what is painted behind the
box's parent, since the box's own fill is the line.

### High contrast moves four of Material's roles, by token

`0874412c` adds to the `.high-contrast` block:

```scss
--mat-sys-outline-variant: var(--border-primary);
--mat-button-text-disabled-label-text-color: var(--text-disabled);
--mat-button-filled-disabled-label-text-color: var(--text-disabled);
--mat-button-outlined-disabled-label-text-color: var(--text-disabled);
--mat-button-tonal-disabled-label-text-color: var(--text-disabled);
--mat-button-protected-disabled-label-text-color: var(--text-disabled);
--mat-icon-button-disabled-icon-color: var(--text-disabled);
--mat-form-field-outlined-focus-outline-width: 3px;
```

One block serves both palettes. The `var()`s resolve on `<html>`, where
`.dark-theme.high-contrast` has already moved `--border-primary` and
`--text-disabled`, so dark high contrast takes its own values. The block
weighs (0,1,0) against `mat.theme`'s `html`, (0,0,1), in the same sheet.

- **`--mat-sys-outline-variant`** is the border of every outlined
  `mat-card` (`/ai`'s status, provider and settings cards), the rules
  `/ai`'s own stylesheet draws in it (the auto-sync row's top, an info
  row's bottom), two boxes on the camera screen, and `mat-divider`, which
  the app does not use. It takes `--border-primary`.
- **A disabled button's words**, for the text, filled, stroked
  (`outlined`), tonal and raised (`protected`) kinds, and a disabled icon
  button's glyph, take `--text-disabled`, `#4b5563` in light high
  contrast (7.56:1 on white) and `#d1d5db` in dark (11.31:1 on
  `#1e1e1e`). The floating button is left as it is: the app's one, on
  Transactions, is never disabled.
- **A focused outlined field** draws its outline 3px. The notch pieces
  are placed absolutely, so the field's box does not move.

### A progress track gains an edge, not a darker fill

```scss
.high-contrast .mdc-linear-progress {
  outline-color: var(--border-primary);
}
```

(0,2,0) over Material's (0,1,0). Material's own 1px transparent outline
becomes a 1px line in `--border-primary` round the bar, outside its box,
so nothing moves. The track's fill is left as Material ships it.

A track dark enough to read 3:1 on its card would crowd the bar it
frames. In light, the lightest grey that clears 3:1 on Material's card
fill, `rgb(244, 242, 252)`, is about `rgb(141, 141, 141)`, and it stands
1.51:1 from a budget bar's `--color-success-text`, `#15803d`: the bar
would lose the edge that is its reading. The outline leaves the fill and
the bar as they were and draws the frame #572 asked for.

The import wizard's own track rule, `::ng-deep .custom-progress
.mdc-linear-progress__buffer-bar`, paints only the track's fill. Its host
carries `mdc-linear-progress`, so the outline reaches it, and it was not
changed.

### A card's edge is Material's own `::after`

```scss
.high-contrast .mat-mdc-card:not(.mat-mdc-card-outlined)::after {
  border-color: var(--high-contrast-card-edge, var(--border-primary));
  border-radius: inherit;
}
```

(0,3,1) over Material's `.mat-mdc-card::after`, (0,1,1). Every elevated
card's transparent 1px `::after` border takes `--border-primary` under
high contrast and the card's own corner (Material gives the `::after` its
own 12px; the app's cards round to 16px). The `::after` lies inside the
card's box, so no card moves by a pixel in either mode. An outlined card
is left out: its edge is its own border, which `--mat-sys-outline-variant`
now draws.

**Five cards draw a border of their own** and would show two edges.
Each sets `--high-contrast-card-edge: transparent` on its root, which the
rule reads first, so its `::after` stays transparent, and its own border
is held at 3:1 instead:

- **the budget progress card**, `.budget-card` on `/budgets`, and
- **import history**, `.history-item` on `/ai`'s import page, each draw
  `1px solid var(--border-primary)` in every mode, which the edge table
  scores at 3:1 in high contrast (4.83 and 5.15 on `--surface-card`);
- **the AI summary**, `.ai-summary-card` on the dashboard, and
- **the insight narrative**, `.narrative-card` on Reports, each draw a
  border of `color-mix(in srgb, var(--color-primary) 30%, transparent)`
  over a tinted gradient. A border at 30% alpha cannot be held at 3:1
  against what lies under it, so under `:host-context(.high-contrast)`
  each takes `border-color: var(--border-primary)`, read against both of
  the gradient's stops and the page;
- **the donate card**, `.donate-card` on `/about`, draws
  `1px solid color-mix(in srgb, var(--color-accent) 20%, transparent)`,
  and under `:host-context(.high-contrast)` takes
  `border-color: var(--border-primary)` (`4b8b0369`). It was found in
  journey 175 drawing two edges, its tinted border at 1.35:1 in light
  high contrast and 1.34:1 in dark beside the card's `::after`, and was
  made the fifth.

The property inherits, so a `mat-card` inside one of the five would lose
its edge too. None of the five holds one.

### A tab strip keeps one line, the app's, in every mode

```scss
mat-tab-group[appTabStripScroll] {
  --mat-tab-divider-height: 0;
}
```

The two tab groups that carry `appTabStripScroll`, on `/budgets` and
`/reports`, draw no Material divider. Its colour,
`--mat-sys-surface-variant`, is a role high contrast does not move, so
under high contrast the strip would have shown the app's firm line with a
faint one 13px under it. The token is set on the group, which Material
reads with a fallback and sets nowhere, so no sheet's order reaches it.
It is set in every mode: outside high contrast the faint second line
goes too, a small change in light and dark. The app's line reads 4.43:1
on the page in light high contrast and 5.79:1 in dark.

### Where it is held

**The gate.** `npm run contrast:check` runs the script's self-test, 42
rows, eight of them the edge table's, and then scores the thirty edge
pairings (`67027526`). Red with the table in and the old values,
the gate listed 18 problems: light high contrast's `--border-secondary`
on all five surfaces (2.05 to 2.54), dark high contrast's
`--border-primary` (1.57 to 2.72) and `--border-secondary` (1.23 to 2.11)
on all five, and its `--border-strong` on `--surface-muted`,
`--surface-strong` and `--surface-hover` (2.23 to 2.82).

**The dividers**, one case in each component's spec (`ed2e7384`,
`edad3c8c`), each through `expectEdgeFirmInHighContrast`:

- `upcoming-bills.component.spec.ts`, *the net footer divider*: *is the
  border token: 3:1 on the card in both high-contrast palettes, as it was
  in light and dark*;
- `weekly-recap.component.spec.ts`, *the footer divider*: the same title;
- `household-overview.component.spec.ts`, *its dividers*: *are the border
  token: 3:1 on the card in both high-contrast palettes, as they were in
  light and dark*, for both rules;
- `household-plans.component.spec.ts`, *a goal's contributions*: *are
  parted by the border token: 3:1 on the card in both high-contrast
  palettes, as they were in light and dark*;
- `transaction-filters.component.spec.ts`, *the edge of the open
  suggestions (real template)*: *is the border token: 3:1 on the panel in
  both high-contrast palettes, as it was in light and dark*;
- `recent-transactions.component.spec.ts`, *the divider between rows*:
  *is the border token: 3:1 on the card in both high-contrast palettes,
  as it was in light and dark*;
- `transaction-list.component.spec.ts`: *parts its rows by the border
  token: 3:1 on the list in both high-contrast palettes, as it was in
  light and dark*.

Red before the swaps: 5 of 468 in the first five specs, and 2 of 342 in
the last two (*What was read*).

**Material's roles and lines**, `src/app/high-contrast.spec.ts`
(`434dc048`), new. Its host holds an elevated card with a progress bar
on it, an outlined card, a card with a border of its own and the opt-out
property, a progress bar on the page, a disabled button of each of five
kinds (text, flat, stroked, raised, icon) and an outlined field, inside
a 360px column. Every reading runs inside `withAppCascade`, with the
palette's classes on `<html>` as the app sets them.

Under *high contrast, over Material*:

1. *firms an elevated card's edge and leaves an own-border card's off*:
   in both high-contrast palettes the elevated card's `::after` is
   solid, 1px, opaque, at least 3:1 against the card's fill and against
   the page, and round at the card's corner; the own-border card's
   `::after` is transparent and its own border reads 3:1 on both; in
   light and dark the `::after` is transparent.
2. *firms an outlined card's border, Material's outline-variant
   hairline*: 3:1 on both under high contrast; Material's own
   `--mat-sys-outline-variant` outside it.
3. *outlines a progress bar's track under high contrast, on a card and on
   the page, unclipped*: solid, 1px, 3:1 on both surfaces under high
   contrast, transparent outside it, and no ancestor that clips stands
   within a pixel of either bar.
4. *paints a disabled button's words in --text-disabled under high
   contrast and in Material's colour outside it*, for each of the five
   buttons in the four palettes.
5. *draws a focused outlined field's outline 3px under high contrast and
   2px outside it*, on the leading and trailing notch pieces (the notch
   itself has no top border once the label floats).
6. *moves no box between a palette and its high-contrast twin*: the
   eleven controls' boxes, the field focused, are equal in light and
   light high contrast and in dark and dark high contrast.

Under *the stylesheet, over Material under high contrast*:

7. *holds each new rule once*: `.high-contrast .mdc-linear-progress`,
   `.high-contrast .mat-mdc-card:not(.mat-mdc-card-outlined)::after` and
   `mat-tab-group[apptabstripscroll]`, as the CSSOM spells the attribute,
   through `styleRules`.
8. *moves Material's tokens in the one high-contrast block*: one
   `.high-contrast` block, with `--mat-sys-outline-variant` at
   `var(--border-primary)`, the six disabled tokens at
   `var(--text-disabled)` and the focus width at `3px`.

Red before `0874412c`, with the tab cases below: 10 of 30 failed. The
elevated card's edge `rgba(0, 0, 0, 0)`; the outlined card's border 1.54
and 1.84 on the card's fill; the bars' outline `rgba(0, 0, 0, 0)`; each
disabled kind `color(srgb 0.101961 0.105882 0.133333 / 0.38)` for
`rgb(75, 85, 99)`; the field's `2px` for `3px`; each new rule found 0
times.

**The two tinted cards.** `ai-summary.component.spec.ts` and
`insight-narrative.component.spec.ts`, each under *colours*: *draws the
card's one edge, its own border, at 3:1 over every stop and the page
under high contrast, and as it was in light and dark*. Their `::after`
is transparent in all four palettes. Run against the stylesheet before
the change, the AI summary's case read the `::after` as
`rgb(107, 114, 128)` and the border at 0.3 alpha.

**`/ai`.** `ai-settings-page.component.spec.ts`, *its edges under high
contrast (real template)*: *draws a provider card's border and the
auto-sync row's rule at 3:1 in both high-contrast palettes*, each opaque
and read against the surface under it, inside `withAppCascade`. It also
holds that the page has info rows and that none of them is `:not(:last-
child)` (*Departures*).

**The tab line.** `tab-strip-scroll.directive.spec.ts`, *rests the active
tab's underline on the divider, below the scrollbar's gutter*, now reads
the label container's bottom border as `0px` in all four palettes inside
`withAppCascade`, and the list's `border-block-end` opaque and at least
3:1 against the surface under it in both high-contrast palettes. The
case of the same title in `budgets.overflow.spec.ts` and in
`reports.overflow.spec.ts` reads the label container's bottom border as
`0px`. All three had read `.mat-mdc-tab-header`, which never carried
Material's divider, and moved into `0874412c` with the token. Red before
it: `Expected '1px' to be '0px'` in every palette and both overflow
specs.

**Gates and runs.** At `434dc048`: `npm run test:ci` 13570 cases, none
failing; the twelve hosts of a progress bar and both tab pages, 1510
cases; `stylesheet:check`, `colors:check`, `contrast:check`,
`direction:check`, `lint`, `comments:check` and the build.

### What was read

**The thirty edge pairings**, computed from the declared values (the
gate's arithmetic, done again by hand for this record):

| Border | card | page | muted | strong | hover |
|---|---|---|---|---|---|
| light hc primary `#6b7280` | 4.83 | 4.43 | 4.39 | 3.90 | 4.63 |
| light hc secondary `#7a8290` | 3.87 | 3.55 | 3.52 | 3.13 | 3.71 |
| light hc strong `#4b5563` | 7.56 | 6.93 | 6.87 | 6.10 | 7.23 |
| dark hc primary `#8f8f8f` | 5.15 | 5.79 | 4.26 | 3.63 | 3.36 |
| dark hc secondary `#878787` | 4.64 | 5.21 | 3.83 | 3.26 | 3.02 |
| dark hc strong `#a3a3a3` | 6.61 | 7.43 | 5.46 | 4.65 | 4.31 |

Before, dark high contrast's three read 2.42 / 2.72 / 2.00 / 1.70 / 1.57
(`#5a5a5a`), 1.88 / 2.11 / 1.55 / 1.32 / 1.23 (`#4a4a4a`) and
3.42 / 3.84 / 2.82 / 2.40 / 2.23 (`#717171`), and light high contrast's
secondary 2.54 / 2.33 / 2.31 / 2.05 / 2.43 (`#9ca3af`). The lowest now is
dark high contrast's secondary on a hovered row, 3.02.

**The dividers.** Red, in light high contrast: 1.0068 for the two that
sit on a dashboard card and for recent transactions, 1.1005 for the
filters, the household rows and the transaction list; in dark high
contrast the two box dividers read 1.2460 and 1.2105 (the five border
cases stop at the first failing palette). After, the two box dividers
logged 3.87 and 3.49 in light high contrast and 4.64 and 4.78 in dark.
By hand, `--border-secondary` reads 3.49 (light high contrast) and 4.78
(dark) on Material's card fill, and 3.87 and 4.64 on `--surface-card`.

**Material's lines**, read in Karma inside `withAppCascade`:

| Edge | Light hc | Dark hc |
|---|---|---|
| elevated card's `::after`, outlined card, own-border card, both bars, on the card's fill | 4.36 | 5.31 |
| the same, on the page | 4.43 | 5.79 |
| the tab strip's line, on the page | 4.43 | 5.79 |
| AI summary and narrative border, on the page | 4.43 | 5.79 |
| the same, on the gradient's two stops | 4.04, 4.17 | 4.46, 4.41 |
| `/ai`'s auto-sync rule, on its card | 4.60 | 5.73 |
| `/ai`'s provider card, on its fill | 4.60 | 3.83 |

The card's fill is Material's, `rgb(244, 242, 252)` in light and
`rgb(26, 27, 34)` in dark; `/ai`'s outlined cards are
`rgb(251, 248, 255)` and `rgb(18, 19, 25)`. The lowest reading in light
high contrast is the AI summary's border on its primary stop, 4.04. The
3.83 in dark is not the settled edge (*Known gaps*); the settled one, by
hand, is 5.73.

The focused field read 3px in both high-contrast palettes and 2px in
light and dark, and no box in the host moved between a palette and its
twin.

## What was rejected

- **A darker track.** It would close on the bar it frames, as
  *Decision* gives, and it changes the fill of every bar in the app
  where an outline changes nothing a reader already reads.
- **Mapping Material's surface roles under high contrast**, which #572's
  proposal names. A card already reads on the page by its new edge, and
  moving `--mat-sys-surface-*` would move every Material fill against the
  app's own surfaces, which 0070 keeps out of high contrast.
- **A border on each card in place of the `::after`.** A border takes a
  pixel a side, so every row inside a card would move between a palette
  and its high-contrast twin, and the specs that hold rows at a width
  would need a second figure. The `::after` is Material's own line and
  takes no room.
- **`appearance="outlined"` on every card under high contrast.** It is a
  template input, not a class a stylesheet can turn on, and an outlined
  card drops its shadow.
- **Firming Material's tab divider as a second line.** Two firm lines
  13px apart under one strip read as two edges for one thing.
- **Putting the edge rows in `PAIRS`.** They would be scored in light and
  dark too, where the hairlines are exempt by design, and two of them
  would be scored and exempt under one name, which the self-test refuses.
- **Moving the disabled colour by a rule on `[disabled]`**, over
  Material's selectors. Material reads a token for exactly this, and a
  token needs no weight against Material's rules.

## Consequences

- **Every elevated card has an edge under high contrast,** in
  `--border-primary`, on the dashboard, Reports, Budgets and every other
  page, beside the five that draw their own. Outside high contrast no
  card has one (0245).
- **Every progress bar is framed under high contrast**, its fill as it
  was.
- **Every outlined card and every rule drawn in
  `--mat-sys-outline-variant` firms under high contrast**, the camera
  screen's two boxes among them.
- **A disabled button's words read as firmly as body text under high
  contrast**, 7.56:1 in light and 11.31:1 in dark on the card. What tells
  it disabled is Material's disabled container where the kind has one,
  the hover and press layers it no longer shows, and that it takes no
  press. Journey 175 read the words in the `--text-disabled` token on
  every route and in four dialogs; whether a reader tells such a button
  disabled was not judged there.
- **The dark high-contrast palette is lighter at every border**, so its
  edges read as light high contrast's do, 3:1 or more everywhere.
- **The two tab strips lose a faint line in every mode.**
- **Eight dividers that were 1.0 to 1.25:1 under high contrast read 3.49
  to 4.78**, and nothing changed outside it.
- **A new border token pair in high contrast is scored by the gate**;
  a new Material role a reader depends on is not, and needs a case.

## Departures from the issues and the plan

- **Eight dividers, not six.** The grep the plan asked for found two
  lines drawn as a 1px box's fill, recent transactions' `.divider` and
  the transaction list's `.mobile-divider`. They were changed in a pair
  of their own (`28e9830a`, `edad3c8c`), and the divider helper learnt to
  read a `background-color` line against the box's parent.
- **A track gains an edge, not the darker fill the issue's word *surface*
  might suggest.** The plan put the darker track at about 1:1 against the
  bar; computed for this record, the lightest grey at 3:1 on the card
  stands 1.51:1 from the light budget green and 4.03:1 from the dark one.
  The reason stands in light, where the green is darker; in dark a
  darker track would still be told from the bar.
- **`/ai`'s info rows have no rule to read.** The plan named them beside
  the provider cards. Each info row is its card's only row, so
  `.info-row:not(:last-child)`, which draws the rule, matches none, and
  the case holds the count of such rows at 0 rather than reading a line.
- **The tonal button's disabled token is set and read by nothing.** The
  plan listed five kinds; the app has no tonal button, and the spec's
  host holds the other four kinds and the icon button.
- **The floating button is left out**, as the plan allowed: it is never
  disabled.
- **Three tab cases were corrected in the fix commit**, not the test
  commit, since the token moves what they read.
- **The import wizard's track was read, not changed**, as the plan said
  it might be.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 175](../e2e.md#175-high-contrasts-lines-and-edges)),
in light and dark high contrast, the second of the code tree at
`c34843e2`. Over 18 routes at 1024 and at 375px every card was edged and
every track outlined, 58 of 58 and 17 of 17 in each palette, the least
4.36:1 inside and outside in light and 5.15 in dark, a track 4.36 and 4.8
against the page; the tab strip showed one line, the app's, with
Material's divider 0; four dialogs' rows drew a 1px line at 4.6 and 5.73;
a focused outlined field's outline was 3px, 6.17:1 in light and 10.89:1
in dark, the field 76px tall in every palette; a disabled button's words
took the `--text-disabled` token. `/about`'s donate card drew two edges,
and is now the fifth card that opts out and firms its own border; read
again after the fix it shows one edge, 4.43:1 in light and 5.79:1 in
dark, at the same 712 by 160px. Against `main`, in light and dark, nothing
moved but what the wave meant to move. Tinted borders drawn by
`color-mix` stay under 3:1 (*Known gaps*).

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms ([journey
175](../e2e.md#175-high-contrasts-lines-and-edges)): 58 of 58 cards edged
and 17 of 17 tracks outlined in each palette at both widths, the least
4.36:1 in light and 5.15 in dark; one line under the tab strip, light high
contrast's at 1024px read this time; the four dialogs' rows at 4.6 and
5.73; the focused field's outline 3px under high contrast and 2px without,
by a real click. The tinted borders the earlier readings found under 3:1
now reach it on this tree: the donate card, `/data`'s danger zone and
smart-import section, import history's errors and `/ai`'s disabled
outlines read 4.36:1 or more. The comparison with `main` was not read, the
tree being `main`.

## Known gaps

- **Tinted borders drawn by `color-mix` stay under 3:1 in high
  contrast.** Journey 175 read `/data`'s danger zone at 1.48:1 in light
  high contrast and 2.08 in dark, its smart-import section at 1.58 and
  1.62, and `/import/history`'s errors box at 1.62 and 1.85. 24 such
  declarations stand in 12 stylesheets, more than this change could
  take; they are left to a follow-up issue. `/ai`'s two disabled stroked
  buttons draw Material's 12% outline, 1.27 and 1.33, and are exempt as
  disabled.
  *Closed by
  [0265](0265-a-tinted-border-firms-in-high-contrast-through-one-mixin-the-sign-in-card-shows-one-edge-and-a-stroked-buttons-outline-is-one-colour-enabled-or-disabled.md):
  the 24 are written by one mixin and take `--border-primary` under high
  contrast, and a stroked button's outline takes it too, enabled or
  disabled.*
- **The `/ai` provider card's dark reading is the light edge.** The case
  reads 3.83:1 in dark high contrast, which is exactly `#6b7280`, light
  high contrast's `--border-primary`, on the card's dark fill; the
  settled `#8f8f8f` there reads 5.73, as the auto-sync rule beside it
  does. `.provider-card` carries `transition: border-color 0.2s ease`, and
  the case switches the palette and reads at once, with no
  `settleAnimations`, so it most likely reads the transition's first
  value. The case holds 3:1 either way, but it does not prove that it
  reads the dark edge the app settles on.
- **The divider helper reads colour only.** It does not read that a
  border has a width or that a box is 1px tall, and it drops alpha. A
  divider that lost its width would pass.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  `edgeWidth` reads the line's thickness, held at 1px or more in
  every palette. It still drops alpha.*
- **Two opt-out cards are held only through the generic host.** The
  budget progress card and import history set the property and draw
  `--border-primary`, which the gate scores; no case in their own specs
  reads their one edge. `high-contrast.spec.ts`'s own-border card stands
  for them.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  each card's own spec reads its one edge.*
- **The camera screen's two boxes** in `--mat-sys-outline-variant` firm
  with the role and are read by no case.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  the camera's spec reads both in every palette.*
- **The self-test row *no edge row is also scored or exempt under the
  same name* checks scored pairs only.** Two edge rows share a name with
  `EXEMPT` rows by design, and the title says more than the row checks.
  No self-test runs the production table against a regressed value, and
  the edge count is a second report line, not summed into the first.
  *Narrowed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  the self-test runs the production table over the stylesheet and
  over each border put back to its plain value. The title and the second
  report line are as they were.*
- **`contrast:check` reads declared values.** It cannot score a pair
  painted in Material's roles; those are held by the cases above, not by
  the gate.
- **The thinnest margins** are dark high contrast's `--border-secondary`
  on a hovered row, 3.02, and on `--surface-strong`, 3.26.
- **Forced colours are a different mode.** They replace the author's
  colours whatever this setting says, and are read by the local
  forced-colours lane, never in CI
  ([0247](0247-a-filled-buttons-boundary-in-forced-colours.md)).
- **The built app was read in journey 175**, not by a unit case: the
  edges on each route, the disabled words, a field's focus, and the
  routes against `main`. That nothing moves when high contrast is turned
  on rests on the field's 76px in every palette and the donate card's
  712 by 160px; no route's boxes were compared with high contrast on and
  off. The cards' look was read in journey 176.
