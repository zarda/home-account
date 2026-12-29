# 241. A glyph beside words is sized by the type scale, and a gate holds every font size in px

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #570

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../testing.md](../testing.md), [../layout.md](../layout.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

Sixteen stylesheet rules sized a glyph that stands beside words in px.
Fifteen of them now take the step of the type scale that is their size, or
`1.375rem` where the scale has no step, each in a box of `1em`. So at
Settings' *Extra large* text size each of those glyphs is 1.3 times its
size at the default, as its words are, and at the default size nothing
moved. Two fixed boxes that hold such a glyph grow with it: the bottom
bar's pill, and the import review's remove, change and country buttons.
The sixteenth rule is deleted. It sized the verify flag in the transaction
form's Income / Expense segment, which now takes the icon font's own size,
as the trend glyph it stands in for does, and so stays 24px at any text
size. And a gate, `npm run font-size:check`, fails a font size set in px
anywhere under `src`, bar seven it records by name. The gate landed on
2026-12-13, before the glyphs moved, and the glyphs moved on 2026-12-14.
The finding is draft
[F7](../ui-audit/ledger-2026-11.md#f7-glyph-sizes-set-in-px-stay-put-when-the-text-grows)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and a row of tracker #622.

Narrows a gap of 0207, *The audit is a walk, not a gate*. Of the four
things that record said nothing stops, a font size in px is now stopped.
A `routerLink` on a `div`, a hint that only hover shows and a pressed
state shown by colour alone are stopped by nothing still.

Applies
[0070](0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md):
text size is one variable on the root, and the type scale is in `rem` and
icons in `em` so that both follow it. These sixteen were icons that did
not.

Follows
[0145](0145-a-class-found-by-reading-becomes-a-gate.md),
by which a defect that one file shows becomes a gate, and takes the shape
of the opacity gate of
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md):
a table of recorded rows that ratchets, a self-test, and its helpers
copied in so that the script runs on its own, the one-pass comment and
`url(…)` lexer of
[0195](0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)
and
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)
among them.

Keeps three things earlier records set. The form's type flag stands in the
box of the trend icon it replaces, so the toggle does not move when it
appears
([0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).
The import review's glyph-only buttons keep a hit area 40px wide
([0200](0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)).
And the bottom bar's four links and *Add* still fit a 320px window
([0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)).

## Context

#570 reported that at the largest text size the words grow and the glyphs
beside them do not, wherever a stylesheet sizes a `mat-icon` in px.

### Words follow the root, and a size in px does not

Text size is one variable. 0070 writes `--app-font-scale` on the root
element, and `src/styles.scss` reads it:

```scss
html {
  font-size: calc(100% * var(--app-font-scale, 1));
}
```

It takes three values, 1, 1.15 and 1.3 (`FONT_SCALES` in
`src/app/models/user.model.ts`): Settings' *Default*, *Large* and *Extra
large*. At 1.3 a 16px root is 20.8px.

Words follow it because they are sized in `rem`. The type scale in
`src/styles.scss` has eight steps: `--text-xs` 0.75rem, `--text-sm`
0.875rem, `--text-base` 1rem, `--text-lg` 1.125rem, `--text-xl` 1.25rem,
`--text-2xl` 1.5rem, `--text-3xl` 1.875rem and `--text-4xl` 2.25rem.

A glyph is a `mat-icon`, a ligature drawn in the icon font. One that no
rule sizes takes `font-size: 24px` from `%material-icon-base` in
`src/theme/_fonts.scss`, and a box of its own size from `src/styles.scss`:

```scss
mat-icon.mat-icon {
  width: 1em;
  height: 1em;
  line-height: 1;
  flex-shrink: 0;
}
```

A rule that sizes a glyph in px holds it at that size whatever the root
is. The issue read it in a browser against the emulators, in the light
palette:

- **`/import/history`**, at 1024 and 320px, in en, ja and tc: a record's
  file-type glyph (`receipt_long`, `table_view`) stayed 18px, while the
  same card's `delete` glyph grew from 18 to 23.4px, its `error` glyph
  from 24 to 31.2px, and the file name read 28.6px.
- **At 320px**, in en, ja and tc: the bottom bar's glyphs stayed 22px, the
  dashboard stat cards' delta arrows 14px, a phone row's swipe glyphs
  20px and About's sent-feedback delete glyph 18px, while the words around
  them read 18.2 to 31.2px.
- **`/settings`**, at 1024px in en: the panels' glyphs stayed 22px beside
  titles of 20.8px.

### Sixteen glyphs beside words, six pictures and the icon font's base

`grep -rn 'font-size: *[0-9.]*px' src/app --include='*.scss'` found 22
sizes in 14 stylesheets when the issue was filed, every one a glyph's. It
had found 26 at the walk, on 2026-11-21. Forecast's notes (`6f55a547`)
and the receipt strip's add-tile label (`e782f088`), rows A10 and A24 of
0207, had moved to the type scale since.

- **Sixteen sized a glyph that stands beside words**, at 14 to 24px, in
  ten stylesheets. Six of them are the glyphs the issue read. The other
  ten had not each been read in a browser: three in the transaction form,
  five in the import review's card, one in the category form and one in
  Security. The table under *Decision* lists all sixteen.
- **Six sized a large glyph that stands alone above its words**, at 40 to
  72px: the lock screen's padlock, three in the import wizard and two
  upload areas. The issue called their fixed size one that costs a reader
  little.
- **One more stood outside `src/app`**, where the grep does not look: the
  icon font's 24px base itself.

### Nothing stopped a new size in px

`docs/accessibility.md`, under *Font size is a variable, not a class*,
says the type scale is in `rem` and icons in `em` so that both follow the
text size. No gate under `scripts/` held it. A size in px compiles, lints,
passes every spec at the default text size, and looks right in a
screenshot taken there. 0207 recorded as much under *The audit is a walk,
not a gate*, and its draft F7 proposed the rule.

### Why no case saw it

No case read one of the sixteen at a second text size. The two commits
that converted them moved no assertion in any spec that stood before
them, and the whole unit suite ran green over the converted tree with no
layout pin moved.

## Decision

### A glyph beside words takes its size's step of the type scale, in a box of 1em

A glyph that stands beside words is sized by the step of the type scale
that is its size:

| The glyph's size | Its rule's `font-size` |
|---|---|
| 14px | `var(--text-sm)` |
| 16px | `var(--text-base)` |
| 18px | `var(--text-lg)` |
| 20px | `var(--text-xl)` |
| 22px | `1.375rem` |

Each takes `width: 1em` and `height: 1em` with it. `mat-icon.mat-icon`
already gives every icon that box, but a component's own `width: 18px`
outranks the global rule, so a px `width` and `height` beside a converted
size would have held the box while the font grew. Four of the sixteen
rules already wrote `1em`, and only their `font-size` changed.

The sixteen rules, as they stood and as they were committed, in two
commits by area. `a2208f04` converted the first eight: Settings, the
category form, Security, About, the transaction form and the import
history. `f5385336` converted the other eight: the import review's card,
the bottom bar, the phone row and the stat card. `11a180fe` then withdrew
one (*The type segment's verify flag takes no size of its own*). The
files:

- `src/app/features/settings/settings.component.scss`
- `src/app/features/settings/category-manager/category-form-dialog/category-form-dialog.component.scss`
- `src/app/features/settings/security-settings/security-settings.component.scss`
- `src/app/features/about/about.component.scss`
- `src/app/features/transactions/transaction-form/transaction-form.component.scss`
- `src/app/features/ai/import/import-history/import-history.component.scss`
- `src/app/features/ai/import/transaction-preview-table/transaction-preview-table.component.scss`
- `src/app/shared/layout/bottom-nav/bottom-nav.component.scss`
- `src/app/shared/components/transaction-row/transaction-row.component.scss`
- `src/app/shared/components/stat-card/stat-card.component.scss`

The readings in this table, and in every table and list of sizes after
it, were taken in Karma (Chrome Headless 158, a 756px window, one Mac),
by probe cases that were not kept, before and after each change, on one
render at the default text size and then at Extra large, where the root
is 20.8px. Verdana was pinned where a table says so. "At 1" is the
default text size and "at 1.3" Extra large. A figure such as 23.39 for
23.4 is a box snapped to a sixty-fourth of a pixel.

| File | Rule | Before | After | The glyph at 1 | The glyph at 1.3 | What holds it, and whether the holder changed |
|---|---|---|---|---|---|---|
| `settings.component.scss` | `.section-icon` | `font-size: 22px; width: 1em; height: 1em` | `font-size: 1.375rem; width: 1em; height: 1em` | 22 × 22, font and line 22 | 28.6 (rect 28.59) | `mat-panel-title`, a 24px line at 1 and 31.2px at 1.3 (the glyph 1px, then 1.3px, clear above and below), in the 48px closed and 64px open header (13 / 21px clear at 1; 9.7 / 17.7px at 1.3). No holder rule changed. |
| `category-form-dialog.component.scss` | `.icon-btn mat-icon` | `font-size: 22px; width: 1em; height: 1em` | `font-size: 1.375rem; width: 1em; height: 1em` | 22 × 22 | 28.6 | The 44 × 44px option (42px inside its border): 11px clear a side at 1, 7.7px at 1.3, centred. Not changed. |
| `security-settings.component.scss` | `.warning-icon` | `width: 18px; height: 18px; font-size: 18px` | `width: 1em; height: 1em; font-size: var(--text-lg)` | 18 × 18 | 23.4 (rect 23.39) | The notice's own line, `.lock-warning` (flex, centred): 21px at 1, 27.3px at 1.3; the glyph 1.5px, then 1.95px, clear above and below. Not changed. |
| `about.component.scss` | `.feedback-item-delete mat-icon` | `font-size: 18px; width: 18px; height: 18px` | `font-size: var(--text-lg); width: 1em; height: 1em` | 18 × 18 | 23.4 | The 32 × 32px button (`padding: 0`): 7px clear a side at 1, 4.3px at 1.3, centred. Not changed. |
| `transaction-form.component.scss` | `.type-button .verify-flag` | `font-size: 24px; width: 24px; height: 24px` | `font-size: var(--text-2xl); width: 1em; height: 1em` in `a2208f04`; the rule deleted in `11a180fe` | 24 × 24 | 31.2 (rect 31.19) under the token; 24 × 24 since the rule went | Its segment, the 48px-high `mat-button-toggle.type-button`, whose inner button is 41.3px at 1 and 42.2px at 1.3. Under the token the glyph stood 9.3px from its top and 8px from its foot at 1, 6.6 and 4.4px at 1.3. Not changed. |
| `transaction-form.component.scss` | `.verify-flag` | `font-size: 16px; width: 16px; height: 16px` | `font-size: var(--text-base); width: 1em; height: 1em`, since `11a180fe` under `mat-form-field .verify-flag` | 16 × 16 inside Material's 12px a side (rect 40 × 16) | 20.8 (rect 44.8 × 20.8) | The field's outlined box, 56px at 1 and 63.2px at 1.3 by Material's own rem. Amount: 20px clear above and below at 1, 21.2px at 1.3. Date, beside the 40px calendar button: 24 / 16px at 1, 22.8 / 19.6px at 1.3. The suffix is 4.8px wider at 1.3, taken from the input. No rule changed. |
| `transaction-form.component.scss` | `.suggestion-dismiss .mat-icon` | `font-size: 18px; width: 18px; height: 18px` | `font-size: var(--text-lg); width: 1em; height: 1em` | 18 × 18 | 23.4 | The 32 × 32px button (Material's 8px padding, the rule's `line-height: 32px`): 7px clear a side at 1, 4.3px at 1.3, centred. Not changed. The px line height stays: the glyph is a centred flex item with `line-height: 1` of its own. |
| `import-history.component.scss` | `.kind-chip mat-icon` | `font-size: 18px; width: 18px; height: 18px; margin-right: 4px; vertical-align: -4px` | `font-size: var(--text-lg); width: 1em; height: 1em; margin-right: 4px; vertical-align: -0.2222em` | 18 × 18; computed `vertical-align` -3.9996px | 23.4; `vertical-align` -5.19948px | The chip, 32px high at both sizes, and its label's line, 20px at 1 and 26px at 1.3. In the line: 1px clear above and below at 1; 1.8px above and 0.8px below at 1.3. In the chip: 7 / 7px at 1, 4.8 / 3.8px at 1.3. Not changed. Before the change the 18px glyph at 1.3 sat 6px under the line's top and 2px over its foot, off the middle of words that had grown. |
| `transaction-preview-table.component.scss` | `.duplicate-badge .duplicate-clear mat-icon` | `font-size: 16px; width: 16px; height: 16px` | `font-size: var(--text-base); width: 1em; height: 1em` | 16 × 16 | 20.8 (rect 20.797) | The clear button, 40 × 40 at both sizes: 12px clear a side at 1, 9.6px at 1.3. Not changed. |
| `transaction-preview-table.component.scss` | `.currency-chip .chip-caret` | `font-size: 18px; width: 18px; height: 18px` | `font-size: var(--text-lg); width: 1em; height: 1em` | 18 × 18 | 23.4 (rect 23.391) | The currency chip, 40px tall by its `min-height` at both sizes: 11px above and below at 1, 8.3px at 1.3. The chip is 5.4px wider at 1.3 (71.94 to 77.33px). Not changed. |
| `transaction-preview-table.component.scss` | `.recurring-link mat-icon` | `font-size: 16px; width: 16px; height: 16px; vertical-align: text-bottom; margin-inline-end: 4px` | `font-size: var(--text-base); width: 1em; height: 1em`, the rest as it was | 16 × 16 | 20.8 | The checkbox's label line, 20px at 1 and 26px at 1.3: 2px above and 2px below at 1; 3.2px above and 2px below at 1.3. It stands on the text's foot and grows upward; before, the 16px glyph at 1.3 had 8px above it. Not changed. |
| `transaction-preview-table.component.scss` | `.extra-remove mat-icon, .extra-country mat-icon` | `font-size: 16px; width: 16px; height: 16px` | `font-size: var(--text-base); width: 1em; height: 1em` | 16 × 16 | 20.8 | Its button, `.extra-remove, .extra-country`: **changed**, `width: 20px; height: 20px` to `width: 1.25rem; height: 1.25rem`. The button is 28 × 20 at 1 and 28 × 26 at 1.3. The glyph is 6px from each side and 2px from top and foot at 1; 3.6px and 2.6px at 1.3, centred. |
| `transaction-preview-table.component.scss` | `.verify-flag` | `font-size: 16px; width: 16px; height: 16px` | `font-size: var(--text-base); width: 1em; height: 1em` | 16 × 16 | 20.8 | Beside the amount: the 40px amount section, on the amount's baseline, 10px above and 14px below at 1, 7.1 and 12.1px at 1.3; the section is 4.8px wider. In the currency chip: 12px above and below at 1, 9.6px at 1.3; the chip 4.8px wider. No holder changed. |
| `bottom-nav.component.scss` | `.icon-pill mat-icon` | `font-size: 22px; width: 1em; height: 1em; line-height: 1em` | `font-size: 1.375rem`, the rest as it was | 22 × 22 | 28.6 (rect 28.594) | The pill: **changed**, `height: 26px` to `height: 1.625rem`, `width: 48px` kept. 48 × 26 at 1, 48 × 33.8 (rect 33.797) at 1.3. The glyph is 13px from each side and 2px from top and foot at 1; 9.7px and 2.6px at 1.3. |
| `transaction-row.component.scss` | `.swipe-action mat-icon` | `font-size: 20px; width: 20px; height: 20px` | `font-size: var(--text-xl); width: 1em; height: 1em` | 20 × 20 | 26 × 26 | The swipe button, 72px wide and as tall as its row: 83px at 1 and 101.875px at 1.3 for the probe's two rows, at 320px, at 375px and at the window's width alike. Glyph, 2px gap and word are 40px at 1 (21.5px clear above and below) and 51.39px at 1.3 (25.2px clear above and below), where they were 45.39px with the 20px glyph. Not changed. |
| `stat-card.component.scss` | `.delta-chip mat-icon` | `font-size: 14px; width: 1em; height: 1em; line-height: 1em` | `font-size: var(--text-sm)`, the rest as it was | 14 × 14 | 18.2 (rect 18.188) | The chip, which is as large as its content: 72.36 × 22 at 1 (the glyph 8px from its start, 4px above and below); 87.25 × 27.39 at 1.3 (4.6px above and below), 4.19px wider than the 83.06px it was at 1.3 with the 14px glyph, growing leftward. `.stat-delta` (129.95px wide) and the card (110.09px tall) did not move. Not changed. |

### A 22px glyph is 1.375rem, and the scale gains no step

Three of the sixteen are 22px: a settings panel's glyph, an icon option
in the category form and a bottom bar link's glyph. The scale steps from
20px (`--text-xl`) to 24px (`--text-2xl`), so each of the three is written
`1.375rem`, which is 22px at a 16px root and follows the root as a step
does. *What was rejected* says why the scale was given no step for them.

### A fixed box that holds a glyph grows with it

Two holders were sized in px for the glyph they held, with 2px to spare
above and below it, and would have been outgrown at 1.3. Both now grow by
the same factor.

In `bottom-nav.component.scss`, the pill a link's glyph stands in:

```scss
.icon-pill {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 1.625rem;
  border-radius: var(--radius-full);
  transition: background-color 0.15s ease;

  mat-icon {
    font-size: 1.375rem;
    width: 1em;
    height: 1em;
    line-height: 1em;
  }
}
```

- **The height grows and the width does not.** `1.625rem` is 26px at 1
  and 33.8px at 1.3. The pill keeps its 48px width, so across the bar
  nothing changes: four pills of 48px, their links' 4px of padding each,
  *Add* at 48px and the bar's 16px come to 272px of a 320px window, at
  both sizes.
- **The link and the bar do not grow.** A link is 52px tall and the bar
  64px, as they were (*The bottom bar at 320px*, under *Consequences*).

In `transaction-preview-table.component.scss`, the box of a chip's
remove, change and country buttons:

```scss
.extra-remove,
.extra-country {
  width: 1.25rem;
  height: 1.25rem;
```

- **The height is what applies.** `1.25rem` is 20px at 1 and 26px at 1.3.
  The buttons are 28px wide at both sizes, from `.extra-remove`'s
  `inline-size: 28px` and `.extra-country`'s `min-inline-size: 28px`,
  which come later in the sheet at the same weight. The `width` was moved
  with the height so that the rule reads as one box.
- **The hit area keeps 0200's width.** The buttons' `::after`
  (`inset: -10px -6px`) is untouched.

No other holder changed, and the table says what each has to spare. A
32px button holds a 23.4px glyph with 4.3px clear a side, the category
form's 44px option a 28.6px glyph with 7.7px, and the import review's
40px clear button a 20.8px glyph with 9.6px. A chip that is as large as
its content grows with its glyph.

### A px offset beside a glyph moves to em

One of the sixteen rules also set its glyph on the line by a length in
px. In `import-history.component.scss`:

```scss
.kind-chip mat-icon {
  font-size: var(--text-lg);
  width: 1em;
  height: 1em;
  margin-right: 4px;
  vertical-align: -0.2222em;
}
```

`-0.2222em` is two ninths of the glyph's size, the 4px of an 18px glyph:
it computes -3.9996px at 1 and -5.19948px at 1.3, so the offset grows
with the glyph it sets.

What is not an offset of the glyph stays as it was. `margin-right: 4px`
here and `margin-inline-end: 4px` on the import review's recurring link
are gaps. That link's `vertical-align: text-bottom` is a keyword. The
form's dismiss button keeps `line-height: 32px`, since its glyph is a
centred flex item with a line height of its own.

### The type segment's verify flag takes no size of its own

One of the sixteen was withdrawn after it was converted.

In the transaction form's Income / Expense toggle, while a scan doubts
the type, the checked segment shows the amber `error_outline` flag in
place of its trend glyph, `trending_down` or `trending_up` (0185). No
rule sizes a trend glyph: it takes the icon font's 24px. 0185 had the
flag take that glyph's own 24px box, so that the group and the checked
label do not move when the flag appears, and `9fe1339b` wrote it as a
rule of the flag's own, `.type-button .verify-flag`, at
`font-size: 24px; width: 24px; height: 24px`, over the 16px the form's
other flags take.

`a2208f04` converted that rule with the others, to `var(--text-2xl)` in
a box of `1em`. At the default size the two glyphs were still 24px and
nothing moved when the flag appeared, read in hosts of 500, 375 and
320px in en, ja and tc. At Extra large the flag was 31.2px and the trend
glyph it replaces still 24px, so the flag's arrival moved the segment's
word. Read with Verdana pinned and *Expense* checked, the word's left
edge measured from the group's:

| At Extra large | Under `var(--text-2xl)` | With the rule deleted |
|---|---|---|
| The flag | 31.19 × 31.19, 6.45px under the segment's top | 24 × 24, 10.05px under it: the trend glyph's box and place |
| en, the word's slide when the flag appears, in 500, 375 and 320px hosts | 7.19px (75 to 82.19px; the segment 163.14 to 170.33px and the other 154.86 to 147.67px, in the 320px group) | 0 |
| ja, the word's slide | 3.6px (92.92 to 96.52px in the 320px group, 84.92 to 88.52px in the 288px one; both segments stay) | 0 |
| tc, the word's slide | 3.6px (the same figures as ja: a two-character word, 36.64px wide) | 0 |
| en in a 320px host, a 288px column: the group's content against its 286px inside | 289 without the flag, 296 with it | 289 with or without it |

In English the checked segment is already as wide as its content, so it
took the whole 7.2px from the other segment. In ja and tc both segments
kept their width and the word slid half as far. In a 320px window in
English the group's content, which already ran 3px past the group with no
flag, ran 10px past it with one.

So `11a180fe` deleted the rule and scoped the 16px to the flags that
stand in a field:

```scss
.verify-flag {
  color: var(--color-warning-text);
  cursor: help;
  flex-shrink: 0;
}

mat-form-field .verify-flag {
  font-size: var(--text-base);
  width: 1em;
  height: 1em;
}
```

- **The type flag takes what the trend glyph takes.** Its font size
  comes from the icon font's base, its `1em` box and its line from
  `mat-icon.mat-icon`, its 8px margin from `.type-button mat-icon`, and
  its colour and cursor from `.verify-flag`. Bar the colour and cursor
  that is the trend glyph's own list, so the two are one box at any text
  size, and will stay one when the base moves.
- **It stays 24px at Extra large.** The flag does not grow with the
  words. Neither does the glyph it replaces, which is the first of the
  *Known gaps*. Against the tree before this record the flag is the size
  it was at every text size; what changed is where that size comes from.
- **The selector names the field.** The form's four flags stand in two
  places. The two that keep a size are each a suffix icon inside a
  `mat-form-field`, the amount's and the date's. The two that take none
  are inside `mat-button-toggle.type-button`. Naming the field says where
  the 16px belongs, and is the stylesheet's own habit
  (`.type-button mat-icon`, `mat-option > mat-icon`).
  `:not(.type-button .verify-flag)` would say only where it does not
  belong, and would hand the field's size to any flag added elsewhere
  later. `.verify-flag[matIconSuffix]` would match the same two glyphs
  today, but would tie the size to a Material directive's attribute where
  the reason for it is the field the flag stands in.
- **Its weight.** With the attribute the component's encapsulation adds
  to each part, `mat-form-field .verify-flag` is (0,3,1). That is above
  everything else that styles those two glyphs: `mat-icon.mat-icon` in
  `src/styles.scss`, (0,1,1), the `1em` box and `line-height: 1`;
  Material's `.mat-icon`, (0,1,0), a 24px box; `.material-icons`,
  (0,1,0), the 24px base; and Material's
  `.mat-mdc-form-field-icon-suffix > .mat-icon`, (0,2,0), 12px of padding
  a side and no size. The rule it replaces was (0,2,0).
- **The import review has no such pair.** In the review card's date chip
  and type button a flag is sized by its holder's own, heavier rule
  (`.date-chip mat-icon`, `.type-toggle mat-icon`, both
  `var(--text-sm)`): 14px at 1 and 18.2px at 1.3, the same as the
  calendar and trend glyphs it replaces, before and after.

### A gate fails a font size set in px

`scripts/check-font-size.mjs`, run as `npm run font-size:check`.

**What it reads.** Every `.scss` and `.css` under `src`; every `.html`
template; and, in every `.ts` that declares a `@Component` and is no
spec, each `template:` and `styles:` string, quoted or in backticks, a
file's second component included. Over the tree today that is 114
stylesheets and 106 templates, inline ones included.

**What it fails.**

- **The property.** A `font-size` in a rule, at any depth of nesting.
- **The `font` shorthand**, read up to its `/`: `font: 14px/1.5 Roboto`
  fails, and `font: 1rem/20px Roboto` passes.
- **Tailwind's arbitrary size**, `text-[18px]`, with its variants, `!`
  and a `length:` hint, in a template, a class binding or a stylesheet's
  `@apply`; and the arbitrary properties `[font-size:…]` and `[font:…]`.
- **A size token where it is declared**: a custom property whose name
  holds the words `font-size`, or ends in `text-size` as Material's label
  and title sizes do, or is a step of the type scale, `--text-xs` to
  `--text-9xl`. Declared in px it would carry the px to every rule that
  reads it. The same token named in an override mixin's map is read the
  same way.
- **The other shapes a template can write it in**: a declaration in a
  static `style` attribute, `[style.font-size.px]`, a style binding to
  one quoted literal, and a `<style>` element, read as a stylesheet.
- **Every absolute unit, and a px anywhere in the size.** pt, pc, in, cm,
  mm and Q are each a fixed multiple of a px and fail as px does. A px
  term of a `calc()`, a px bound of a `clamp()`, `min()` or `max()`, and a
  px fallback of a `var()` fail too.

**What passes.** `rem`, `em`, `%`, a keyword, a step of the scale, `0`
and `0px`, and `vw`. `line-height` and `letter-spacing` in px pass, as
does the line height after the shorthand's slash, and so do `width`,
`height` and every other length: the gate is about the font size a rule
sets and nothing else. A commented-out declaration is not counted.

**The seven it records by name**, in its `KEPT` table, each with its
reason as committed:

| File | Rule | Size | Reason |
|---|---|---|---|
| `src/theme/_fonts.scss` | `%material-icon-base` | 24px | the icon font's 24px base, which every glyph no rule sizes keeps at any text size, Material's icon buttons among them. Moving it to rem resizes all of them at once, a change of its own (#570) |
| `src/app/features/auth/app-lock/app-lock.component.scss` | `.lock-icon` | 48px | the lock screen's 48px padlock, an illustration above its title |
| `src/app/features/ai/import/import-wizard/import-wizard.component.scss` | `.ai-icon` | 48px | the wizard's 48px glyph while a file is read, an illustration above its title |
| the same file | `.success-icon` | 72px | the wizard's 72px tick when a read has finished, an illustration above its title |
| the same file | `.error-icon` | 72px | the wizard's 72px mark when a read failed or found nothing, an illustration above its message |
| `src/app/features/ai/import/file-dropzone/file-dropzone.component.scss` | `.upload-icon` | 40px | the import upload area's 40px glyph, an illustration above its title |
| `src/app/features/data/data-management/data-management.component.scss` | `.import-dropzone mat-icon` | 40px | the data import upload area's 40px glyph, an illustration above its prompt |

**A row is one rule.** A recorded size is keyed by its file and its
resolved selector: `&` standing for the level above, a selector list
whole, `@media` and `@include` left out, the `@mixin` or `@keyframes`
that holds it kept. So a row outlives a moved line and a changed
breakpoint, and does not outlive a renamed selector.

**Counts only go down, and a stale row fails in both directions.** A px
size under a rule with no row fails, and so does one more than a row's
count. A row whose rule holds fewer than it says, or none, or whose file
is clean or gone, fails as well, as
`1 px font size(s) left in .section-icon but ALLOWED still says 2` or
`ALLOWED says 1 for .converted-icon but the rule holds none`. So a repair
edits the table in the commit that makes it.

**Two tables, one of them empty.** `KEPT` holds the sizes that are in px
on purpose. `DUE_TO_MOVE` holds sizes a repair has yet to reach, and
holds no row. The ratchet reads the two joined (*Departures from the
issue and the plan* says why there are two).

**What it prints today:**

```text
check-font-size self-test: 147 passed
Checked 114 stylesheets and 106 templates, inline ones included, for font sizes set in px (7 recorded: 7 that stay, none due to move to the type scale).
No font size set in px that is not recorded.
```

**Its self-test** runs first, 147 cases, and the scanner only if every
one passes. Among them, by name:

- **What must fail:** *a px font size in a rule*, *a px size in a nested
  rule, keyed by its resolved selector*, *the font shorthand*, *a px
  floor in clamp()*, *every other absolute unit*, *a step of the type
  scale*, *an arbitrary px size*, *a static style attribute*, *an inline
  style px size, at its line in the file*.
- **What must pass:** *a rem size*, *an em size*, *a step of the type
  scale, taken*, *a zero size in px*, *a px line height in the font
  shorthand*, *a px box beside a rem size*, *a commented-out px size*, *a
  custom property that is a box*, *a spec's inline styles are not read*.
- **The ratchet:** *an unrecorded px size fails*, *a px size over its
  recorded count names every hit*, *a row whose count dropped is stale*,
  *a row whose rule holds none is stale, beside a rule that still does*,
  *a row whose file is clean is stale*, *a row whose file is gone is
  stale*.
- **The two tables:** *every row that stays carries a reason*, *every row
  due to move carries a reason*, *no rule stands in both groups*, *the
  summary counts each group by its hits*, *the summary of a group with no
  row says none*.

**Where it runs.** `package.json`'s `font-size:check` is
`node scripts/check-font-size.mjs --self-test && node scripts/check-font-size.mjs`.
In `.github/workflows/ci.yml` it is the step *Check font sizes* of the
`static` job, after *Check resting opacity* and before *Check colour
contrast*. `README.md` lists it in the Scripts table and among the static
lane's steps.

### Where it is held

**The gate** (`86d46029`, and `6e7011fe` for the workflow's step).

- **The self-test was written first**, 140 cases against six functions
  that returned nothing: 72 failed and 68 passed, the first as
  `FAIL a px font size in a rule / expected ["font-size: 18px"] / actual []`.
  With the scanner written, 140 passed. Five cases were added later with
  their logic and never ran red: four for Material's override maps and
  one for an `@apply` inside a `<style>` element. It landed at 145.
- **Nine mutants of the scanner were run and put back**: no override-map
  read, the shorthand read past its slash, zero px counted, every call
  read, px alone, at-rules in the key, a dropped count not stale, an
  unused row not stale, and a colour type hint read as a size. Eight
  failed two to six cases each. The ninth showed a branch that did
  nothing, which was removed.
- **Over the tree it found 23 sizes and nothing else**, on 2026-12-13:
  the sixteen, the six and the icon font's base. No template, no
  component's inline `styles` or `template`, and nothing else in
  `src/styles.scss` or `src/theme/` held a font size in px.
- **Two planted failures, read that day.** A file
  `src/app/zz-font-size-plant.scss` holding
  `.planted mat-icon { font-size: 18px; }` failed the run with
  `src/app/zz-font-size-plant.scss:2  font-size: 18px  in .planted mat-icon`;
  it was removed. And with the row for `.section-icon` taken out of a
  scratch copy of the script, its rule not yet converted, the run failed
  with
  `src/app/features/settings/settings.component.scss:136  font-size: 22px  in .section-icon`.
  The two stale messages quoted above were read the same way.
- **Two cases were added with the empty table** (`f5385336`), written
  first:
  `FAIL the summary of a group with no row says none / expected "1 recorded: 1 that stay, none due to move to the type scale" / actual "1 recorded: 1 that stay, 0 due to move to the type scale"`.
  The self-test is 147.

**The issue's own grep**, over the tree today, finds its six lines and
nothing else:

```text
src/app/features/auth/app-lock/app-lock.component.scss:26:  font-size: 48px;
src/app/features/ai/import/import-wizard/import-wizard.component.scss:217:  font-size: 48px;
src/app/features/ai/import/import-wizard/import-wizard.component.scss:312:  font-size: 72px;
src/app/features/ai/import/import-wizard/import-wizard.component.scss:347:  font-size: 72px;
src/app/features/ai/import/file-dropzone/file-dropzone.component.scss:83:  font-size: 40px;
src/app/features/data/data-management/data-management.component.scss:155:    font-size: 40px;
```

**The first eight glyphs**: 14 cases in six spec files (`eb98d52e`), each
through the component's real template and stylesheet, each reading the
glyph at the default text size and again at Extra large on one render.

- `src/app/features/settings/settings.component.spec.ts`, *a panel's
  glyph beside its title, as the text size grows (real template)*:
  *draws each of the three in a 22px square at the default text size and
  1.3 times it at Extra large, inside its title and its header*.
- `src/app/features/settings/category-manager/category-form-dialog/category-form-dialog.component.spec.ts`,
  *an icon option's glyph, as the text size grows*: *draws every
  option's in a 22px square at the default text size and 1.3 times it at
  Extra large*, over all 25 options, and *keeps every option its 44px
  square at Extra large, its glyph whole in its middle*.
- `src/app/features/settings/security-settings/security-settings.component.spec.ts`,
  *the lock notice's glyph, as the text size grows*: *draws it in an 18px
  square at the default text size and 1.3 times it at Extra large, inside
  the notice it leads*.
- `src/app/features/about/about.component.spec.ts`, *a sent entry's
  delete glyph, as the text size grows*: *draws it in an 18px square at
  the default text size and 1.3 times it at Extra large*, and *keeps the
  delete button its 32px square at Extra large, the glyph whole in its
  middle*.
- `src/app/features/transactions/transaction-form/transaction-form.component.spec.ts`,
  *its glyphs beside words, as the text size grows (real template)*, six
  cases. Four are a table, *draws … in a square of …px at the default
  text size and of …px, 1.3 times it, at Extra large, whole inside …*:
  the amount field's verify flag and the date field's at 16 and 20.8px,
  inside the field's box, and the currency offer's dismiss glyph and the
  location offer's at 18 and 23.4px, inside its button. The fifth is
  *keeps each offer's dismiss its 32px square at Extra large, the glyph
  whole in its middle*. The sixth was a fifth row of the table, the type
  flag at 24 and 31.2px; the flag's own case, below, now stands in its
  place.
- `src/app/features/ai/import/import-history/import-history.component.spec.ts`,
  *ImportHistoryComponent, a record's file-type and engine glyphs as the
  text size grows (real template)*: *draws each in an 18px square at the
  default text size and 1.3 times it at Extra large, whole inside its
  chip and the line of its words*, and *sets each below the line its
  words stand on by two ninths of its size, 4px at the default text size
  and 5.2px at Extra large*, which reads the computed `vertical-align`
  that no face moves.

Before the stylesheets changed the six files ran
`TOTAL: 11 FAILED, 605 SUCCESS`, every failure at Extra large and none at
the default size, as
`tune, Extra large: fontSize, px: Expected 22 to be close to 28.6, 1.`
for Settings and
`Extra large, px: Expected -4 to be close to -5.2, 1.` for the import
history's offset. Three cases passed from the start, by their nature: a
44px option and a 32px button already held a 22 or 18px glyph. To see
them fail, the three glyph rules were set to `2.5rem` and put back; the
three files ran `TOTAL: 7 FAILED, 409 SUCCESS`, all three among them,
with
`the glyph's left edge against its holder's: Expected 104 to be greater than or equal 107.5.`

**The other eight glyphs and the two boxes**: 20 cases in five spec files
(`32223fc4`), through the real template and stylesheet.

- `src/app/features/ai/import/transaction-preview-table/transaction-preview-table.component.spec.ts`,
  *its glyphs beside words, as the text size grows (real template)*, six
  cases. Five are a table, one a rule, *draws … in a square of …px at the
  default text size and of …px, 1.3 times it, at Extra large*: the
  duplicate badge's clear glyph (16 and 20.8px), each currency chip's
  caret (18 and 23.4px), the recurring link's glyph, the glyph in a
  chip's remove, change and country buttons, and the verify flag beside
  the amount and in the currency chip (16 and 20.8px each). Each row
  names the glyphs it must find, so a rule with nothing drawn fails. The
  sixth is *grows a chip's remove, change and country buttons with their
  glyph: 20px tall at the default text size, 26px at Extra large, each no
  smaller than its glyph and the glyph whole in its middle*.
- `src/app/shared/layout/bottom-nav/bottom-nav.component.spec.ts`: *draws
  every link's glyph in a 22px square at the default text size and of
  28.6px, 1.3 times it, at Extra large*.
- `src/app/shared/layout/bottom-nav/bottom-nav.overflow.spec.ts`, *at the
  narrowest bar the decision promises to hold*, six cases, en, ja and tc
  at text size 1 and 1.3 in a 320 by 64px bar with Verdana pinned:
  *holds … at 320px at text size …: the bar 64px tall, each pill 48px
  wide and …px tall with its …px glyph whole in its middle, each link's
  pill and label inside its 52px box, and four pills and Add inside the
  bar*, the pill 26px with a 22px glyph at 1 and 33.8px with a 28.6px
  glyph at 1.3.
- `src/app/shared/components/transaction-row/transaction-row.component.spec.ts`,
  *TransactionRowComponent's swipe drawer, in three languages*, four
  cases: *draws each swipe action's glyph in a 20px square at the default
  text size and of 26px, 1.3 times it, at Extra large*, and *holds each
  swipe action's glyph above its word, both whole inside the button, at
  Extra large in en*, in ja and in tc.
- `src/app/shared/components/stat-card/stat-card.component.spec.ts`,
  *StatCardComponent delta chip*, three cases: *draws the chip's
  arrow_upward in a 14px square at the default text size and of 18.2px,
  1.3 times it, at Extra large*, the same for `arrow_downward`, and
  *holds the arrow whole inside its chip before the figure, and the chip
  inside its card, at Extra large*.

Before the stylesheets changed the five files ran
`TOTAL: 13 FAILED, 560 SUCCESS`, every failure at Extra large, as
`dashboard, Extra large: fontSize, px: Expected 22 to be close to 28.6, 1.`
and
`ja at text size 1.3, "ホーム": the pill's height, px: Expected 26 to be close to 33.8, 1.`
With the glyphs converted and the two boxes not yet grown they ran
`TOTAL: 4 FAILED, 569 SUCCESS`, the boxes' cases alone:
`public, Extra large: the button's height against its glyph's, px: Expected 20 to be greater than or equal 20.796875.`
and
`ja at text size 1.3, "ホーム": the glyph's top against its holder's: Expected 9.40625 to be greater than or equal 10.203125.`
The swipe button, the delta chip and the link held a larger glyph from
the start. To see their cases fail, three mutants were set and put back,
`.swipe-action mat-icon` at `5rem`, `.delta-chip` given `height: 14px`
and the pill at `1.75rem`: `TOTAL: 11 FAILED, 85 SUCCESS`, among them
`tc, row 0, 編輯, Extra large: the word's foot against its button's: Expected 115.640625 to be less than or equal 102.375.`
and
`ja at text size 1.3, "ホーム": the pill's height, px: Expected 34.40625 to be close to 33.8, 1.`
The first two totals, 573 cases each, include five probe cases that were
not kept; the five files hold 568.

**The type segment's flag** (`c3df50e4`, in the form's spec).

- *draws the checked type segment's verify flag in the box of the glyph
  it stands in for, which is the other segment's glyph's box, at the
  default text size and at Extra large, whole inside its segment*. On one
  render, at each size, it reads the checked segment's own glyph with no
  doubt set, sets the doubt, and holds the flag's box equal to that
  reading and to the other segment's glyph's, square at that glyph's own
  font size, inside its segment. It pins no figure in px, so it stays
  true when the icon font's base moves.
- *keeps the toggle group and the checked segment's label where they
  stood when the type flag appears, in the 500px dialog at the default
  text size*, and *at Extra large*, and the same two *at a 375px phone*,
  in the describe *the type toggle when the scan doubts the type*: four
  cases where there were two.

Against the rule at `var(--text-2xl)` the form's spec ran
`TOTAL: 3 FAILED, 350 SUCCESS`, a total that includes 18 probe cases not
kept:
`Extra large: the flag's box against the box of the glyph it replaced: Expected $.fontSize = 31.2 to equal 24.`
with its line height, width and height, the same against the other
segment's glyph, and
`the checked segment's label, left: Expected 109.6875 to be close to 102.5, 1.`
at the 375px phone and `Expected 172.1875 to be close to 165, 1.` in the
500px dialog.

**The helpers**, in `src/app/core/services/testing/icon-box.ts`, exported
by the testing barrel:

- `glyphBox(icon)` is `iconBox` with the icon's own padding taken off.
  Material pads a form field's suffix icon 12px a side, outside the `1em`
  its rule gives it, so `iconBox` reads 40px wide for a 16px glyph.
- `expectGlyphSquare(icon, size, name)` holds the glyph's font size, line
  box, width and height to `size`, each to a tenth of a pixel.
- `overflowOf(holder)` and `expectIconHeld(holder, icon, name, allowed?)`
  hold the glyph's box inside its holder's to half a pixel, and the
  holder's content to running no further past it than `allowed`. A case
  on Material's icon button, its chip or a field's box reads the overflow
  at the default size and passes it, since each overflows by a few px
  with its glyph well inside.
- `expectIconCentred(holder, icon, name)` holds equal room each side, to
  half a pixel.

**The whole suite.** `npm run test:ci` ran 13430 of 13430 after the first
eight, 13450 of 13450 over the other eight before they were committed,
and 13452 of 13452 after the last commit.

**On the emulators.** `src/app/phone-rows.smoke.spec.ts`, *draws the
bottom bar's four glyphs and a stat card's arrow 1.3 times their default
size at Extra large, each in a square of its own size, on the dashboard
at a phone's breakpoint*. Last month's rows are seeded so that a stat
card shows its change, and the dashboard is opened in the real shell with
the bar shown. Each of the five glyphs' font size, line height, width and
height is read at the default text size and again at Extra large, 1.3
times it. With `.icon-pill mat-icon` back at `font-size: 22px` it failed
with
`the bottom bar's glyph 1, dashboard, at Extra large, 1.3 times its 22px: fontSize, px: Expected 22 to be close to 28.6, 1.`

## What was rejected

- **Sizing each glyph in `em` of the word beside it**, the issue's other
  option, and what 0070's sentence says of icons. An `em` on a glyph is a
  multiple of its parent's size, and the parent is seldom the word. The
  bar's glyph stands in a pill whose sibling is the label. A delete, a
  dismiss or a clear glyph stands in a button that holds no text, and so
  does an icon option in the category form: there is no word to follow,
  and the factor would be of whatever size the button inherits. A step of
  the scale says the size in the rule that sets it, where an `em` says a
  ratio whose other half is in another rule. The steps are the ones the
  words take, so there is one scale, and a glyph at `--text-lg` is as
  large as text at `--text-lg`. And the gate reads a step where it is
  declared, so a step set in px would fail there for every rule that
  takes it. The chevron of
  [0240](0240-a-recurring-rows-text-opens-its-payments.md)
  stays in `em`: it stands inside the name's own line, at 1.25 times that
  name.
- **A step of the scale at 22px.** The scale's eight steps are sizes
  words take, and no text in the app is 22px. A ninth step would exist
  for three glyphs, and would offer every later rule a text size between
  `--text-xl` and `--text-2xl` that the design does not have. Moving the
  three to a neighbouring step, 20 or 24px, would have changed them at
  the default size, where this record changes nothing. `1.375rem` follows
  the root as a step does.
- **Moving the icon font's 24px base to `rem` now.** It is the one change
  that would let every glyph follow the text size. It would also resize
  every glyph no rule sizes, in the whole app at once, Material's icon
  buttons among them, each in a holder nobody has read at 1.3. It is left
  to a follow-up of its own, and the base is the first row of `KEPT`
  until then.
- **A lint rule in place of the script.** ESLint here reads `.ts` and
  `.html`, and every one of the 23 sizes was in a stylesheet. A
  stylesheet linter would be a new dependency for one rule, and would
  still need a way to record seven sizes by name, each with a reason, and
  to fail a record that has gone stale. The repo's stylesheet gates are
  scripts of one shape, each with a self-test, and a table that ratchets
  where it records what it lets by (0145, 0187). This is one more.
- **Sizing the trend glyphs too**, with a seventeenth rule,
  `.type-button mat-icon` at `var(--text-2xl)`, so that the flag and the
  glyph it replaces grow together. The trend glyphs are glyphs no rule
  sizes, the class the base's follow-up is for, and a rule for these two
  would size two of that class and leave the rest. By the same arithmetic
  as the flag's, not run, the form's toggle in English at 320px would
  then run 10px past its group with or without a flag. The follow-up
  makes the pair grow together with no rule.
- **Converting the six large glyphs.** Each is a picture, not text beside
  words: the lock screen's 48px padlock above its title; the import
  wizard's 48px glyph while a file is read, its 72px tick when a read has
  finished and its 72px mark when a read failed or found nothing; and the
  40px glyph of the import's upload area and of the data hub's. Each
  stands alone above the words it illustrates, and the issue set the six
  apart as sizes whose staying put costs a reader little. They are
  recorded by name instead, so that a seventh is a decision somebody
  makes.

## Consequences

- **At the default text size nothing moved.** Every glyph's box and its
  place in its holder read the same before and after, to the thousandth
  of a pixel: `1.25rem`, `1.375rem`, `1.625rem` and the steps are exact
  multiples of a 16px root. The one exception is the import history's
  glyph. `-0.2222em` of 18px is -3.9996px, and the glyph stands 0.016px
  higher in its chip, 6.984px from the top where it was 7px.
- **At Extra large fifteen glyphs are 1.3 times their size.** A 14px
  glyph is 18.2px, a 16px one 20.8px, an 18px one 23.4px, a 20px one
  26px and a 22px one 28.6px.
- **What holds a larger glyph is larger where it sizes to its content.**
  At Extra large, against the same size before the change:
  - the import review's currency chip is 5.4px wider for its caret, 77.33
    for 71.94px;
  - the amount section, and a currency chip that holds a verify flag, are
    each 4.8px wider;
  - a stat card's delta chip is 4.19px wider, 87.25 for 83.06px, growing
    leftward, with `.stat-delta` and the card where they were;
  - a chip round the import review's remove, change or country button is
    2.6px taller, 32px for 29.39px, and 34px for 31.39px on the date
    question's, which has a border. The button stands 3px under the
    chip's top as before, and the chip's own glyph and words 1.3px lower.
    The rows did not grow, since the add buttons that share them are 40px
    tall at both sizes: `.card-extras` is 148 and 94px and the cards 416
    and 318px, before and after;
  - a phone row's swipe button holds 51.39px of glyph, gap and word where
    it held 45.39px, in a button as tall as its row, with 25.2px clear
    above and below;
  - the form's amount and date fields give their flag's suffix 4.8px
    more, taken from the input.
- **A fixed holder has less room round its glyph**, and holds it: 4.3px a
  side in a 32px button for 7px, 7.7px in the category form's 44px option
  for 11px, 9.6px in the import review's 40px clear button for 12px.
- **The form's type flag is 24px at every text size**, as the trend glyph
  it replaces is, and its arrival moves nothing at any size. Between
  `a2208f04` and `11a180fe`, two commits of one branch, it was 31.2px at
  Extra large and slid the segment's word 7.19px in English.
- **A font size in px now fails CI**, in a stylesheet, a template or a
  component's inline styles, anywhere under `src`. A glyph that is to be
  a fixed picture needs a row in `KEPT` with its reason.
- **A conversion edits the gate's file.** A rule that loses its px size
  while its row stands fails as stale, so the two change in one commit.

### The bottom bar at 320px

With Verdana pinned and the bar's container given the 64px the layout
gives it:

| | Bar | Link | Pill | Glyph | Label | Pill's top to label's foot, in the 52px link |
|---|---|---|---|---|---|---|
| At 1, en, ja and tc, before and after | 320 × 64, its content 63 in 63 | 52px tall | 48 × 26, 6px under the link's top | 22 × 22 | 12px, 6px above the link's foot | 40px |
| At 1.3 before, ja and tc | 320 × 64 | 52 | 48 × 26 | 22 × 22 | 15.6px | 43.6px |
| At 1.3 after, ja and tc | 320 × 64, its content 63 in 63 | 52 | 48 × 33.8 | 28.6 | 15.6px | 51.39px: 0.30px above the pill and 0.31px under the label |
| At 1.3 after, en | 320 × 64 | 52 | 48 × 33.8 | 28.6 | fitted to 12.0 to 12.14px | 47.80 to 47.94px: 2.0 to 2.1px above and below |

- **The bar is 64px and a link 52px, at both sizes, in three languages.**
- **A ja or tc link at 1.3 is full.** Its pill, its 2px gap and its
  label take 51.39px of the link's 52px, with 0.3px to spare above and
  as much below.
- **A taller pill would be squashed, not cut a label.** The link is a
  flex column, so a mutant pill of `1.75rem` did not overflow the link:
  the column flattened it to 34.41px. A taller label line or pill would
  therefore show as a flattened pill, which is why the case pins the
  pill's height.
- **The link's `scrollHeight` reads 53 against 52 in ja and tc at 1.3**,
  and 52 in en. The label's line is `line-height: 1`, and the fallback
  CJK face's content area is taller than that line, so it reaches about
  1px past the link's foot. The label's own box is inside the link, which
  the case asserts. Nothing clips there: neither the link nor the bar
  clips, and the bar has 5.5px under the link. The figure follows the
  face, so the case does not assert it.

## Departures from the issue and the plan

- **The gate landed before the conversions, not after.** The plan had the
  sixteen converted first and the gate second. The gate landed on
  2026-12-13 with a second table, `DUE_TO_MOVE`, that held the sixteen
  rules, one row a rule, and its summary then read
  `23 recorded: 7 that stay, 16 due to move to the type scale`. Each
  conversion had to delete its row in the same commit, or fail as stale;
  and a row deleted with its rule not converted failed with the px size
  itself. So the gate proved every conversion, and from the moment it
  landed the tree was never without it. `a2208f04` took eight rows out
  and `f5385336` the other eight.
- **The table is kept, empty.** `DUE_TO_MOVE` is `{}`, and its JSDoc says
  what it is for: a later repair too large for one commit is staged in
  it the same way, one row a rule, each deleted by the commit that
  converts it, and no row for a size that is new.
- **The summary is a function with two cases of its own.** With the
  table empty the summary read `0 due to move`. `recordedSummary` now
  says `none` for a table with no row, and two self-test cases hold it.
  The plan had neither.
- **Seven recorded, where the issue has six.** The issue's gate was to
  read `src/app`. This one reads all of `src`, so it meets the icon
  font's base in `src/theme/_fonts.scss` and records it as the seventh.
- **Fifteen of the sixteen meet the issue's first criterion.** It asks
  that each glyph beside words read 1.3 times its size at 1.3. The form's
  type flag reads 24px at both sizes. The plan's row for it,
  `--text-2xl`, was applied in `a2208f04` and withdrawn in `11a180fe`
  (*The type segment's verify flag takes no size of its own*).
- **The sixteen were converted in two commits, by area**, each with a
  `test:` commit of its own, where the plan had one pair. The flag is a
  third pair, under `fix(transactions)`.
- **The flag's `fix:` commit touches the spec.** The first half's table
  held a row that pinned the flag at 24 and 31.2px. The fix makes it 24px
  at both, so that row left in the fix's commit, as the one pinned value
  the fix moves, and the case that replaces it is the `test:` commit. The
  form's spec ran green on each commit's content.
- **The gate fails more than the plan's px**: the other six absolute
  units, a px inside a `calc()`, a `clamp()` or a `var()` fallback, a
  size token's declaration, and the shapes a template can write beyond
  `text-[18px]`. None of them is in the tree today.
- **A recorded row is keyed by file and rule**, not by file alone as the
  opacity gate's rows are, so that one row is one rule and the sixteen
  could be deleted one at a time.
- **The helpers went into `icon-box.ts`**, five of them, where the plan
  had each spec read `iconBox`. The cases read a glyph through
  `glyphBox`, which takes Material's suffix padding off.
- **No case uses `iconSquare`.**
  `expect(iconBox(x)).toEqual(iconSquare('--text-lg'))` is exact to a
  hundredth and fails at 1.3, where a box snaps to a sixty-fourth of a
  pixel, 23.39 against 23.4. Each case carries both figures and compares
  to a tenth.
- **The bar's knock-on cases are in `bottom-nav.overflow.spec.ts`**,
  which has the 320px bar, the pinned face and the three languages. The
  glyph's own case is in `bottom-nav.component.spec.ts`.
- **The bar's case does not hold a link's `scrollHeight` to its
  `clientHeight`** (*The bottom bar at 320px*). It holds the pill's and
  the label's boxes inside the link, and the link inside the bar.
- **The category form's case reads every option**, 25 of them, not one.
- **The two `fix(a11y)` subjects are longer than the plan's**, each
  naming its half.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 170](../e2e.md#170-glyphs-at-extra-large)), at 320 by
640, both with the pane out of view; the second was of the final code
tree, `ce4690c5`. Text size 1.3 is *Extra large* written to the profile
document and applied on a reload, the root font 20.8px.

**Seven of the sixteen rules were read in the pane**, in en, each by its
computed `font-size`, its box and its `line-height`, at text size 1 and
at 1.3, in px:

| Rule | Where | At 1 | At 1.3 |
|---|---|---|---|
| `.icon-pill mat-icon` | the bottom bar | 22 | 28.6 |
| `.swipe-action mat-icon` | a phone row's swipe actions | 20 | 26 |
| `.delta-chip mat-icon` | a stat card | 14 | 18.2 |
| `.feedback-item-delete mat-icon` | About's sent feedback | 18 | 23.4 |
| `.section-icon` | `/settings` | 22 | 28.6 |
| `.icon-btn mat-icon` | the *Add Category* dialog | 22 | 28.6 |
| `.kind-chip mat-icon` | `/import/history` | 18 | 23.4 |

Each is exactly 1.3 times its size, each box square, each `line-height`
its size. `/import/history`'s glyph stood at y 531.1 to 554.5, inside
its chip's 526.8 to 558.8. The second reading read the same seven, the
last of them at 1.3 alone, and agrees.

**The other eight that size a glyph were not reached**, and stand on
their unit cases alone: Security's `.warning-icon`, which the web does
not render for this account; the transaction form's verify flag and its
suggestion's dismiss, which need a scan and a suggestion; and the import
review's five, with its two 20px boxes, which need a file in review. The
sixteenth is the type segment's flag, whose rule went in `11a180fe`: it
takes the icon font's 24px at both sizes (*Known gaps*), and no reading
reached it.

**The bottom bar at 1.3**, in en, in the first reading: the bar is still
64px tall, y 576 to 640, the pill 48 by 33.8px, and the four links 68.9,
79.3, 53.1 and 52px wide, none overflowing.

**The audit's overflow and clipped probes**
(`docs/ui-audit/tools/probes/p1-overflow.js` and `p2-clipped.js`), in
the first reading alone, at 1.3 in en, ja and tc, over `/dashboard`,
`/transactions`, `/budgets`, `/reports`, `/household`, `/ai`, `/data`,
`/settings` and `/about`, and over `/import/history` in tc alone.
Neither names anything on any route but `/transactions`. There both name
every phone row, the same way in all three languages,
`transaction-row scrollWidth 424 > clientWidth 280`, its text *Edit
Delete*: the row's swipe actions, 144px wide and moved 144px past the
row's clip by `.row-swipe-actions`, whose width and transform are in px.
That is by design, and those two rules are not this record's: its
change to the row's stylesheet is the glyph's three lines. The probes
were not run against a build of `main`, so that `main` reads the same
there rests on the diff and not on a reading.

No defect was met. Not read: the bottom bar at 1.3 in ja or tc, where a
link is full (*The bottom bar at 320px*); *Extra large* chosen in
Settings, not written to the profile; WebKit; and a phone.

## Known gaps

- **A glyph no rule sizes keeps the icon font's 24px at any text size.**
  That is every `mat-icon` without a size of its own: Material's icon
  buttons, which the issue counted as the header's four and every row
  menu, the Smart Search title's glyph, the form's two trend glyphs, and
  now its type flag with them, 24px beside a word that grew. It is wider
  than the issue put it, and this record does not narrow it. The
  follow-up is to move `%material-icon-base` to `rem`, which resizes all
  of them at once and takes the base's row out of `KEPT`. The issue named
  `--mat-icon-button-icon-size` for the buttons. Material 22.2.7 writes
  that token, 24px unless set, as an icon button's own `font-size` and
  into its padding, and the app does not set it; the glyph inside takes
  the base on itself. The follow-up has both to read.
  *Closed by
  [0266](0266-an-unsized-glyph-takes-its-size-from-the-root.md):
  the base is `1.5rem`, and the icon button's and the menu item's tokens
  are set to it.*
- **The issue's first criterion is not met for the form's type flag**,
  one of its sixteen glyphs (*Departures from the issue and the plan*).
  Since `11a180fe` deleted its rule it takes the icon font's 24px base,
  and reads 24px at 1.3 as at 1. The browser run did not reach it.
- **The six large glyphs keep their px.** At Extra large the lock's
  padlock is 48px above a title that grew, and the wizard's and the
  upload areas' glyphs likewise.
- **What the gate does not see.**
  - `FitTextDirective` writes a font size in px at run time, fitted down
    from the element's computed size to a 12px floor (`FLOOR_PX`). The
    bar's English labels at 1.3 are fitted by it, to 12.0 to 12.14px.
  - Chart.js draws a chart's labels on a canvas, and
    `chart-theme.service.ts` gives them a family and no size. Whether a
    chart's labels follow the text size was not read.
  - A size set from TypeScript: `element.style.fontSize`, a host binding,
    `[ngStyle]`, or a `[style.font-size]` bound to anything but one
    quoted literal.
    *Narrowed by
    [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
    lint fails a `fontSize` written on a style from code.*
  - A size that arrives from elsewhere: `font-size: var(--x)` under a
    name that does not say font size, a Sass variable, a mixin's
    argument, a unit joined on by interpolation, Material's `icon-size`
    and system tokens, and `tailwind.config.js`, which is outside `src`.
    The script's header lists them all.
- **The form's type toggle in English at 320px and Extra large runs 3px
  past its group**, 289 against 286px in Verdana, with no flag at all. It
  is older than this record and was not touched. By the segments' boxes
  the cut falls in the second segment's 12px end padding, so its word
  should be whole; the word's own box was not read there. Verdana is the
  wide case, and the app's own face was not read.
  *Closed by
  [0266](0266-an-unsized-glyph-takes-its-size-from-the-root.md):
  in a row under `15rem` the group drops its tick, and holds its row.*
- **`.extra-remove, .extra-country`'s `width` never applies.** The two
  `inline-size` rules after it decide the width. It could be deleted.
  0200's known gap on a long country name quotes the box at
  `height: 20px`; the box is `1.25rem` now and that gap stands as it
  was.
- **The import review button's hit area at Extra large was computed, not
  measured.** By its rule it is 40 by 40px at 1 and 40 by 46px at 1.3.
- **Karma serves no icon font.** A glyph there is its ligature's letters
  in a clipped box of `1em`. The sizes read true, and the drawing is not
  what a reader sees ([testing.md](../testing.md#karma-serves-no-fonts)).
- **Widths of words are a fallback face's, or Verdana's.** The chip, row
  and bar readings that depend on a word's width were taken on one Mac.
  The new cases assert sizes, boxes and relations, but none has run on
  the Linux runner.
- **Not read:** the Linux runner's face, WebKit, forced colours, a real
  phone, and a browser whose own default size is not 16px. A real
  browser read seven of the sixteen rules (*What the browser runs
  found*).
- **What the specs do not read, and what the browser run read of it.**
  No spec draws a glyph in the icon font, in the app's own face, in a
  real window. Journey 170 of [../e2e.md](../e2e.md) read seven of the
  sixteen there at text sizes 1 and 1.3 by their computed size: on
  `/import/history`, the bottom bar, a stat card, a phone row's swipe
  actions, About's sent feedback, `/settings` and the category dialog.
  It did not reach the transaction form's, the import review's or
  Security's, which their unit cases hold alone. It ran the audit's
  overflow and clipped-text probes over every route at 320px and 1.3 in
  en, ja and tc: clean on every route but `/transactions`, whose rows
  both probes name for their swipe actions, by rules this record does
  not change. The probes were not run against `main`.
  *Narrowed by
  [0317](0317-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md):
  P1 and P2 leave the drawer of swipe actions out of what a row holds.*
- **A physical margin stays.** `.kind-chip mat-icon` keeps
  `margin-right: 4px`, already in `direction:check`'s baseline
  ([0071](0071-direction-comes-from-the-locale-and-physical-css-is-frozen.md)).
- **The emulator case reads two of the sixteen rules, as boxes.** The
  bottom bar's glyph, on its four links, and a stat card's arrow are read
  on the dashboard; the other fourteen are held by their unit cases
  alone. Karma serves no icon font there either, and the case sets the
  text size itself: Extra large chosen in Settings, stored and applied on
  the next visit, is not in it. Journey 170 read a stored *Extra large*
  applied on a reload, written to the profile document and not chosen in
  Settings.
