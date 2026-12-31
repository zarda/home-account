# 213. A toggle group in a narrow row tightens, drops its icon and wraps last, and a narrow bar's links share by their words

**Status:** Accepted, implemented · **Date:** 2026-12-03 · **Issues:** #583

Reference documentation lives in [../layout.md](../layout.md),
[../ui-overflow.md](../ui-overflow.md) and [../accessibility.md](../accessibility.md).

In a row under 420px a toggle group now gives up width in a fixed order: its
padding first, then its icons and tick, then its words wrap. The period strip
keeps one line and its sideways scroller under a phone rule of its own. In a
window under 380px the bottom bar's links share the width by their words and
*Add* stays a 48px circle. The finding came from the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and is a row of tracker #622. It applies
[0010](0010-nothing-truncates.md) and
[0012](0012-a-strip-scrolls-rather-than-growing-the-row.md), and the rows it
measures stand in the page frame of
[0212](0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md).

## Context

At 320px the bottom bar and five toggle groups were wider than the rows that
held them, and none wrapped or shrank, so a target fell under the app's 40px
floor or a segment's words were cut. Read in a browser at 320px against the
emulators, unless a figure says it was computed:

- **The bar.** At the largest text size in English the four labels were 79,
  86, 62 and 59px wide and *Add* was squeezed to 24 by 48, an upright oval.
  `.action-button` was 48px wide with the default `flex-shrink: 1`; each link
  was `flex: 1` up to 88px. Computed in Karma, which lays text in Verdana,
  *Reports* already ended at 335.7px of a 320px window; `flex-shrink: 0` on
  *Add* alone pushed it to 359.7; equal shares took *Dashboard* and
  *Transactions* down to the 12px floor; shares by words set every label at
  about 12.1px and made the columns unequal on every phone.
- **The period strip.** At the largest text size its four phone labels were
  about 240px wide in a 216 or 224px scroller, so *Year* / *年* stood half
  past the edge. At the default size 年 read 39.1px in a real 320px window in
  ja and tc, under the 40px floor.
- **Reports' pair.** *Total Expenses* / *Income* was 275px wide in its 232px
  card at the default size in English, *Income* cut to *Incom*, and the tab
  body scrolled sideways. It also named a total for what is a choice of kind.
- **The Forecast horizon** was 244px in a 200px row in English at the
  default size, *90 days* clipped to *9*.
- **The goal form's kind** was 284px in 248 at the largest size in English
  and 319 in ja, *Project* cut.
- **The category manager's pair** held 246px of content in 238 at the default
  size in English.

**Why no gate saw it.** Karma's window is 756px, so no phone rule ran in a
spec, and each group's spec, where it had one, laid the group out at a width
it fitted. The bar's spec held the gutter between two labels, not *Add*. The
audit's clipped-text probe flagged the horizon and the kind toggle but passed
Reports' pair, whose cut is at the edge of a box that scrolls.

## Decision

### A toggle group in a narrow row

The owner chose the order a group gives up width in: tighten to 8px side
padding over a 40px floor, drop the icon, and wrap words last. It is one
mixin, `narrow($padding: 8px)` in `src/theme/_toggle-row.scss`:

- each segment sizes by its words (`flex: 1 1 auto`) with a 40px minimum, and
  its button is at least Material's toggle height and grows with its words;
- every icon is hidden but the transaction form's doubt flag
  (`.verify-flag`), which the mixin is written to keep, and so is the
  selection tick, with the start padding Material keeps for it on the
  checked segment;
- the words pad 6px by 8px, set at a line height of 1.2, wrap at spaces and
  then anywhere (`overflow-wrap: anywhere`);
- the checked segment's words go to weight 600. With the tick gone, colour
  alone would say which segment is checked, and in forced colours the colour
  goes too.

Each component includes the mixin under a named container query on its own
row, `@container <name> (max-width: 420px)`, 420px being the threshold the
theme toggle already used. The rule is scoped to the component because its
`::ng-deep` rules then carry the component's attribute and beat Material's
own stylesheet; the same rule written globally loses the cascade. A
container query works in a narrow dialog on any window, and lets a spec
measure the rule at a real width. It is on the four groups that failed:
Reports' pair (`breakdown-type`), the Forecast horizon (`forecast-horizon`),
the goal form's kind (`goal-kind`, on a new `div.kind-row`) and the category
manager's pair (`category-type`).

Reports' pair now reads `common.expense` / `common.income`, *Expense* /
*Income*, as the category manager's and the Type groups' do. The old key
keeps its other readers.

### The period strip

The owner chose that the period strip keeps one line and its sideways
scroller, so it does not take the mixin. Under `bp.mobile` its segments'
words pad 8px a side, each segment keeps a 40px floor, and the words stay on
one line. In the pinned face every language and text size then fits the
216 and 224px scrollers with every segment, 年 included, at least 40px,
except English at text size 1.3: the group is 231.6px there and scrolls
sideways, as a strip may. In the app's own face, which is narrower, the
browser run read English at 1.3 at 210.4px, inside its scroller, and 年 at
40.0px.

### The bottom bar

The owner chose that *Add* keeps 48px and stays round, that under a 380px
window the links share the width by their words and shrink together, and
that wider phones keep equal columns. *Add* is `flex: none`. The bar is a
container (`container: bottom-bar / inline-size`), and the switch is
`@container bottom-bar (max-width: 363.98px)`: the bar pads 8px a side, so a
content box under 364px is a window under 380px. Inside it a link takes its
width from its words (`flex: 0 1 auto`), may shrink below them
(`min-width: 0`), has no 88px cap, and pads 2px a side instead of 4.
`appFitText` then fits each label, down to its 12px floor. A container query,
not a media query, so the spec can lay the bar out at the width it promises.

### Where it is held

- **The four groups.** A describe in each component's spec lays the row out
  at the width a 320px window gives it, 248px for Reports' pair, 214 for the
  horizon (the app's row is 216px; a spec's page draws the card's 1px
  border, which the built app does not), 272 for the kind (249.6 at text
  size 1.3, where its dialog's padding grows with the text and the form
  scrolls) and 256 for the manager's pair, in the pinned
  face, in en, ja and tc at text sizes 1 and 1.3, and with each segment
  checked in turn holds the group inside its row, every segment's words
  whole and the checked label at weight 600, through the shared
  `expectGroupHeldToRow` (`core/services/testing/toggle-row.ts`).
  *The horizon's row is amended by
  [0245](0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md):
  it is 216px in the spec and in the smoke now, and no page draws that
  border.*
- **Forced colours.** `focus-indicator.forced-colors.spec.ts`, *a toggle group
  in a narrow row, in forced colours*, holds the band Material draws on a
  checked segment once the row has dropped the tick.
- **The period strip.** `period-selector.overflow.spec.ts`, *the period
  selector under the phone rule*, in a 216 and a 224px scroller (280 and
  288px hosts), in en, ja and tc at 1 and 1.3: one line, every segment at
  least 40px, and the group inside its scroller or, where the face lays it
  wider than its scroller, the scroller taking all its room and the group's
  end reached by scrolling. The case chooses by what it measures: English at
  1.3 scrolls in the pinned face.
- **The bar.** `bottom-nav.overflow.spec.ts`, *at the narrowest bar the
  decision promises to hold*: in en, ja and tc at text size 1.3, at the
  narrowest bar the labels allow, worked out from their width in the pinned
  face at the smallest size they are fitted to and never under 320px, *Add*
  is 48 by 48 with a 50% radius, every label is on one line at 12px or more
  inside its link, the bar does not scroll sideways, and a second fit changes
  no size; *Add* stays 48 by 48 at 280, 300 and 320px; and at 390px the four
  links are equal in ja and tc.
- **On the emulators.** `phone-rows.smoke.spec.ts` opens Reports'
  Categories and Forecast tabs with seeded rows in a 280px page, and the
  goal form in a 320px pane from Budgets' Goals tab. Whichever segment is
  checked, every label is laid inside its segment and its group clips
  nothing: the pair's and the kind's labels on one line, the horizon's
  three splitting no word. The smoke serves no catalog, so it reads
  Reports' pair for the key it carries, `common.expense`, and measures the
  rows in the English catalog's words.

## Departures from the issue

- **Not one rule under the phone breakpoint.** The issue proposed one
  `bp.mobile` rule for the bar and every group. The groups take a mixin under
  a container query each, the bar a container rule of its own and the period
  strip a phone rule of its own, because each answers a different row and a
  global rule loses to Material's stylesheet.
- **The period strip does not fit its scroller in English at 1.3 in the
  pinned face.** The issue asked that it fit. The owner chose one line and
  the scroller; in the spec's face English at the largest size scrolls, and
  in the app's own face it fits.
- **The Forecast horizon wraps in English at 1.3.** Its three labels stand
  on two lines each, *30* over *days*, whole words, in a group exactly as
  wide as its 216px row. That is the order the owner chose, words wrapping
  last, and the issue's *whole*; it is not one line.
- **The Settings toggles keep their own copy of the narrow rule.** Moving the
  theme and text-size toggles onto the mixin at 6px broke three cases of
  their overflow specs: their segments are `flex: 1`, equal, where the
  mixin's size by their words, and the text-size toggle pads on the block
  axis only. The change was dropped.
- **Three groups are left alone:** the transaction form's, the recurring
  form's and the contribute dialog's. Nothing was read failing there.
  *2026-12-29: one is left. Since
  [0266](0266-an-unsized-glyph-takes-its-size-from-the-root.md)
  the contribute dialog's group takes the narrow rule under 15rem, and
  the transaction form's type row has a narrow rule of its own under the
  same width. The recurring form's has none, and nothing has been read
  failing there (#645).*

## Known gaps

- **What only a browser proves**, in the browser run (journeys 138 to 141 in
  [../e2e.md](../e2e.md)): the bar at a true 320px window in PT Sans, and 年
  after the fix at the default size in ja and tc. The specs measure in
  Verdana.
- **The forced-colours case runs locally only** (`npm run test:forced-colors`),
  and it holds Material's mark on the checked segment, not anything the mixin
  draws.
- **A new group is not covered until it adopts the mixin.** Nothing finds a
  toggle group in a row that can narrow without it.
- **Still open on the tracker:** #569, selected shown by colour alone beyond
  the weight this record adds. Answered by
  [0248](0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md),
  which keeps this record's narrow toggle rows on weight and Material's band
  and gives the other four states a tick or a filled glyph.

*2026-12-31:* no group is left alone. The recurring form's pair needs
more than its row at 320px at *Large* and *Extra large*, and takes the narrow
rule under a bound of its own, `calc(10rem + 88px)`
([0331](0331-the-more-tags-chip-stands-beside-its-strip-a-search-box-is-a-24px-target-a-fitted-figure-counts-the-icon-beside-it-and-the-recurring-forms-pair-tightens-at-large-text.md)).
