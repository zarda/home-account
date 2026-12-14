# 210. A destructive button takes the error role, mapped once in the theme

**Status:** Accepted, implemented · **Date:** 2026-12-03 · **Issues:** #571

Reference documentation lives in [../accessibility.md](../accessibility.md)
and [../layout.md](../layout.md).

A Material button marked `color="warn"` now paints the theme's error role in
every palette, through one rule in `src/styles.scss`, and no call site
changed to get it. The finding came from the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and is a row of tracker #622. It leans on
[0164](0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md):
the colour comes from a token, never a literal.

## Context

Every Material button given `color="warn"` painted the primary indigo the
app's main actions take, so a delete confirm looked like *Start Smart
Import*. On `/data` at 1024px in light, the Danger Zone's *Delete All* and
*Delete Account* and *Delete All*'s confirm painted `rgb(67, 85, 185)`,
`--mat-sys-primary` (`#4355b9`), where `--mat-sys-error` is `#ba1a1a`. On
`/transactions` at 375px in dark, the *Delete Transaction* confirm filled
its *Delete* with dark's primary, `rgb(186, 195, 255)`. In light high
contrast the same *Delete* filled `rgb(67, 85, 185)` while the row menu's
*Delete* that opened it read red, `rgb(185, 28, 28)`, from
`.menu-item-destructive`. The confirm dialog's own glyph already turned red
for `warn`; only its button did not.

**Why warn painted primary.** The theme is built with `mat.theme`, Material's
M3 API, which gives a component's `color` input no rule of its own. The rules
that paint `color="warn"`, `primary` or `accent` come only from
`mat.color-variants-backwards-compatibility`, which the app never included.
So `mat-warn` was a class with no rule, and a warn button kept the primary
tokens every button starts from.

There were 35 such places in 22 files: `color="warn"` on 9 buttons in
templates, and `confirmColor: 'warn'` in 26 calls that open
`ConfirmDialogComponent`, which binds it as `[color]` on its confirm button.

**Why no gate saw it.** `contrast:check` scores the app's own `--color-*`
tokens and cannot read Material's `--mat-sys-*` ones, and `colors:check`
counts literals, of which there were none. Nothing read a Material button
as painted.

## Decision

### One rule maps warn to the error role

`src/styles.scss` holds one rule, `.mat-mdc-button-base.mat-warn`, written
with `mat.button-overrides` and `mat.icon-button-overrides`, so it sets
Material's own tokens on the button rather than painting over them:

- a filled button's container is `--mat-sys-error`, its words, state layer
  and ripple `--mat-sys-on-error`;
- a stroked or text button's words, state layer and ripple are
  `--mat-sys-error`;
- an icon button's glyph, state layer and ripple are `--mat-sys-error`.

Each ripple is the role mixed at 12% with transparent
(`color-mix(in srgb, … 12%, transparent)`). The rule names the
role, not a colour, so each palette brings its own error and on-error, and
the 34 call sites keep `color="warn"` and `confirmColor: 'warn'` as they
were. Material's compatibility mixin was passed over: it brings back a
colour variant for every component that takes `color`, steppers, checkboxes
and chips included, where only the buttons needed one.

### Regenerate is not destructive

Insights' *Regenerate*, on the stale snapshot's strip
(`snapshot-timeline.component.html`), lost its `color="warn"`. It replaces a
snapshot with a fresh one; with the fix it would have turned red beside real
deletes. Each of the other 34 places deletes, clears, leaves or dissolves
something.

### Where it is held

`theme-aliases.spec.ts`, *a warn Material button*, renders a filled, a
stroked, a text and an icon warn button and, in each of the four palettes
(plain, high contrast, dark, dark high contrast), holds the filled one's
container to `--mat-sys-error` and its words to `--mat-sys-on-error` at
4.5:1 on that fill, the stroked and text ones' words to `--mat-sys-error` at
4.5:1 on the surface under them, the icon at 3:1, and every state layer and
ripple to its token. A primary filled button beside them still paints the
primary role. `confirm-dialog.component.spec.ts` paints the confirm button
in the error role for `warn` and in the primary role for the default, in
both themes. `snapshot-timeline.component.spec.ts` holds *Regenerate* to no
`mat-warn`. In forced colours, `focus-indicator.forced-colors.spec.ts`
(*a warn button in forced colours*) holds a warn button to its primary
twin's border, words and face, and a stroked one to a solid border.

On the emulators, `app.smoke.spec.ts` reads the Danger Zone on `/data` in
each of the four palettes: its two stroked buttons paint their words in
`--mat-sys-error` at 4.5:1 or better on what they sit on, and the page's
filled primary action still paints its container in the primary role.
`dialog-sizes.smoke.spec.ts` opens *Delete All*'s confirm and holds its
confirm button filled in the error role.

## Departures from the issue

- **One call site changed.** The issue asked that none should. *Regenerate*
  was marked warn without deleting anything, and the fix would have painted
  it red.
- **Text and icon buttons are mapped too.** The issue named filled and
  outlined buttons; the app's warn sites include two text buttons and one
  icon button.
- **Raised and tonal buttons are not mapped.** No warn site in the app uses
  either.

## Known gaps

- **The colour is held by a spec, not a gate.** `contrast:check` cannot read
  Material's tokens, so a change to the error role that fails 4.5:1 fails in
  the unit run and, on the Danger Zone, in the smoke, and in no gate.
- **A filled button has no border in forced colours,** warn or primary. The
  case therefore holds a warn button to its primary twin rather than to a
  boundary of its own; that is older than this record. *Closed by
  [0247](0247-a-filled-buttons-boundary-in-forced-colours.md): the button
  has Material's 1px outline there, and the case now holds that boundary
  too.*
  `npm run test:forced-colors` runs locally, never in CI.
- **The painted buttons are read in a browser only by the browser run**
  (journeys 138 to 141 in [../e2e.md](../e2e.md)).
- **Still open on the tracker:** #568 (one kind of action looks different
  from dialog to dialog) and #572 (high contrast and Material's surfaces).
  *Closed by [0250](0250-a-dialogs-actions-share-one-look-and-one-row.md):
  #568, a dialog's actions share one look and one row. Closed by
  [0245](0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md):
  #572 for the dashboard's cards. Closed by
  [0246](0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md):
  #572 for high contrast's roles and borders.*
