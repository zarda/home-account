# 239. An expansion header grows with its words, open or closed

**Status:** Accepted, implemented · **Date:** 2026-12-13 · **Issues:** #597

Reference documentation lives in [../ui-overflow.md](../ui-overflow.md),
[../layout.md](../layout.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

On `/reports`, a category row's header is now as tall as its name needs
whether the row is closed or open, and an open one is never under 64px. So
in a 232px tab at text size 1.3, the tab the audit read in a 320px window,
an open category's name and its count stand inside the header and above
the share bar, in en and in ja, and a row that opens is never shorter than
it was closed. A row whose name keeps one line is as it was: 48px closed
and 64px open, and 56px closed from 768px. With this, two of the app's
expansion headers take the height of their words in both states: the
category rows at every width, and *Pattern history* under 640px of panel,
as it already did. The finding is draft
[F34](../ui-audit/ledger-2026-11.md#f34-at-text-size-13-materials-fixed-expansion-headers-cut-an-open-categorys-name-and-a-detected-recurring-row-takes-a-third-line)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
the open state its row A109 left to be decided, and a row of tracker #622.

Follows two rows of 0207. Row A109 (`ac87fd77`) let a closed category
header grow with a name that wraps, above its share bar, and left an open
one at Material's 64px. Row A106 (`994c1af7`) gave the *Pattern history*
header, under 640px of panel, the shape the category header has now: the
height its content needs, over a floor for each state. That header is not
changed here.

Applies [0010](0010-nothing-truncates.md): a name wraps onto more lines
and nothing is cut.

The issue's other half, a detected recurring row's third line, is record
[0240](0240-a-recurring-rows-text-opens-its-payments.md)'s.

## Context

#597 reported the category rows of `/reports`' *Categories* tab. Each
category is a Material expansion panel. Its header holds the category's
tile, its name with the count of its transactions, *Bills & Utilities
(1)*, its amount from 768px, a chip with its share, and a 3px share bar
that stands 4px above the header's foot (`.row-bar`).

### A row that opened was shorter than it had been closed

Read in a browser on 2026-11-26, at 320px, light, English, text size 1.3,
on the seeded account's categories, with the second reading of the
audit's row A109: a closed row whose name took two lines was 78.4px tall
and one whose name took three 109.6px, and each open one was 64px. An
open two-line name's count ran 2.0px into the share bar, and *Board games
& tabletop*, open on three lines, was cut 14.8px above its header.

The same in Karma, with Verdana pinned, before this change (the whole
table is under *What was read*):

- **In a 232px tab at text size 1.3**, a two-line name's row was 78.4px
  closed and 64px open, its count 1px into the bar; a three-line name's
  109.6px and 64px, cut 14.8px at each end; the five-line name's 172px and
  64px, cut 46px at each end.
- **In the same tab at text size 1**, a three-line name's row was 88px
  closed and 64px open, cut 4px at each end, its count 7px past the bar's
  top.
- **Under the rules from 768px, in a 326px tab at text size 1.3**, a
  three-line name's row was 117.6px closed and 64px open, cut 14.8px.

### Material fixes a header's height twice, and one of the two had been freed

Material 22.2.7 sets the header's height in the expansion panel's own
sheet, whose rules are not encapsulated:

- `.mat-expansion-panel-header { height: var(--mat-expansion-header-collapsed-state-height, 48px) }`,
  of weight (0,1,0);
- `.mat-expansion-panel-header.mat-expanded { height: var(--mat-expansion-header-expanded-state-height, 64px) }`,
  of weight (0,2,0).

The header is a flex row that centres what it holds, and the panel is
`overflow: hidden`. So a name taller than its header runs past it by the
same amount above and below, and the panel cuts what passes its own edge.

The rows came to wrap in two steps, both in the audit of 0207:

- **Row A57** (`803ffef3`) let a category's name wrap beside its share.
- **Row A109** (`ac87fd77`) let a closed header grow to hold the wrapped
  name:

  ```scss
      .mat-expansion-panel-header {
        position: relative;
        padding: 4px 12px;
        min-height: 48px;

        &:not(.mat-expanded) {
          height: auto;
        }
      }
  ```

  with `margin-block: 4px` on the name and, from 768px,
  `padding: 8px 20px` beside the `min-height: 56px` that block already
  had. A closed header was then its name's lines and 8px above and below
  them, 12px from 768px, or its floor where those are less.

An open header no longer matched `:not(.mat-expanded)`, so Material's
second rule gave it 64px whatever its name. That was left on purpose:
whether an open header may grow past 64px was a look to be decided, and
the audit drafted it as F34.

### The cases held the open header at 64px, on a one-line row

`569b78af`'s block in `category-breakdown.component.spec.ts` held the
closed rows in thirteen cases, twelve by tab, language and text size and
one under the rules from 768px. It held the open state in two, *keeps an
open row's header at Material's 64px in a 232px tab, in en at text size
1.3* and its twin in a 326px tab at text size 1. Each opened *Tea* alone,
the block's one-line name, and read 64px. No case opened a row whose name
wraps.

## Decision

### A header's height is its content's in every state, and an open one is never under 64px

The question F34 left, whether an open header may grow past 64px, was
decided: it grows with the name, `height: auto` in every state and at
least 64px when open. In `category-breakdown.component.scss`, inside
`.categories-accordion ::ng-deep`:

```scss
    .mat-expansion-panel-header {
      position: relative;
      padding: 4px 12px;
      height: auto;
      min-height: 48px;

      &.mat-expanded {
        min-height: var(--mat-expansion-header-expanded-state-height, 64px);
      }
    }
```

- **`height: auto` lost its condition.** It stood under
  `&:not(.mat-expanded)`; it now holds closed and open, so in either
  state the header is its name's lines, the name's 4px margins and the
  header's own padding, or its floor where those are less.
- **An open header's floor is Material's figure.**
  `min-height` reads the token Material's own rule reads, with Material's
  fallback. No sheet of the app sets the token, so the floor is 64px. An
  open row whose name keeps one line is 64px, as it was, over the 48px it
  has closed.
- **At every width.** The block from 768px is untouched,
  `padding: 8px 20px; min-height: 56px`. The open floor outweighs that
  56px (below), so from 768px a one-line row is 56px closed and 64px open,
  as it was.
- **It is the issue's candidate rule, as the issue wrote it.**
- **No template and no TypeScript changed**, and no string.

### The rule holds by its weight, not by its place

Emulated encapsulation writes the breakdown's attribute into each
selector, so the rule compiles to two:

- `.categories-accordion[_ngcontent-…] .mat-expansion-panel-header`, for
  `height: auto` and `min-height: 48px`: a class, the attribute and a
  class, weight (0,3,0). It outweighs both of Material's height rules,
  (0,1,0) and (0,2,0).
- `.categories-accordion[_ngcontent-…] .mat-expansion-panel-header.mat-expanded`,
  for the open floor: weight (0,4,0). It outweighs the breakdown's own
  `min-height: 48px` at (0,3,0), and the `min-height: 56px` from 768px,
  which is (0,3,0) too and stands later in the sheet.

Place would not have carried it. In Karma's page the breakdown's sheet
was index 1 of 12 and Material's header sheet index 8, since a
component's sheet is added before its children's: Material's rules are
the later ones and would win a tie. They lose by weight, and one case
holds that whatever the order (*Where it is held*).

### The header's height does not ease, and has not since the closed header went `auto`

Material eases a header between its two heights:

```css
.mat-expansion-panel-animations-enabled .mat-expansion-panel-header {
  transition: height 225ms cubic-bezier(0.4, 0, 0.2, 1);
}
```

A transition runs between two lengths, and `auto` is not one. Since
`ac87fd77` a closed header's `height` is `auto`, so from that commit the
rule has had nothing to run between: `auto` to `64px` on opening, and
back. That commit's message says the height no longer animates, and that
the *Pattern history* header had made the same trade.

Read by a probe that was not kept, with Material's animations on, in a
232px tab at text size 1.3, Verdana pinned:

| | Before this change | After |
|---|---|---|
| A one-line row | steps from 48px to 64px at once on opening, and back at once; `getAnimations()` on the header empty | still steps from 48px to 64px at once, and back |
| The long name's row | drops from 172px to 64px at once on opening | stays 172px, with nothing running on the header |

- **The panel's own transitions run as they did**: its margins, the
  indicator's `transform`, the content wrapper's `grid-template-rows` and
  the content's `visibility`.
- **No jump is added, and one is gone**: a row whose name wraps no longer
  drops to 64px as it opens.
- **A one-line row's 16px step is as it was, uneased.** Its height now
  moves by `min-height`, which is not in Material's transition list.
- **Material's transition rule is left in place**, inert on these
  headers, and not overridden. The change declares no transition of its
  own, and `npm run motion:check` passed with nothing recorded.

The probe has one limit, given under *Known gaps*.

### *Pattern history* keeps the rules it had

The Insights tab's history accordion, `.history-accordion` in
`insights-tab.component.scss`, is a container
(`container: history-accordion / inline-size`), and since `994c1af7` its
header follows the panel's width, not the window's:

- **Up to 639.98px of panel**
  (`@container history-accordion (max-width: 639.98px)`) the header is
  `height: auto` over
  `min-height: var(--mat-expansion-header-collapsed-state-height, 48px)`,
  with `padding-block: 8px`, and an open one over
  `min-height: var(--mat-expansion-header-expanded-state-height, 64px)`.
  `.mat-content` is a column there, so the count stands under the title,
  and each takes `flex-basis: auto`.
- **From 640px** one rule applies, `min-width: max-content` on the title,
  which holds the title on one line. The header keeps Material's 48px
  and 64px.

`insights-tab.component.spec.ts`, describe *the history panel's header at
a panel's width, in each catalog's words*, holds the wide arrangement in
the pinned face: *keeps the title on one line with the description beside
it in a 640px panel, closed and open, in en at text size 1.3*, and the
same at 648px, and at 700px in en at 1 and in ja at 1.3. By the issue,
648px is the panel of a 1024px window beside the docked menu, and before
the title's rule the English title at 1.3, in Verdana, wrapped to two
lines inside the 48px header there.

Nothing was to change there before a browser had read a panel of 640 to
660px at en 1.3, where the app's face may be wider than Verdana.
Journey 169 of [../e2e.md](../e2e.md) read that band at a 648px panel:
the title is on one line and the count inside the header (*What the
browser runs found*). So nothing is changed there. Had the title wrapped
or the count left the header, the header would have grown at every panel
width, by taking `height: auto` and the two floors out of the query, as
a change of its own.

### Where it is held

In
`src/app/features/reports/category-breakdown/category-breakdown.component.spec.ts`,
in the describe `569b78af` wrote, now titled *a row's header and its
name, closed in a 232 or 326px tab in each catalog's words and under the
rules from 768px, open at the height its name needs and never under 64px
(real template, with the real chip)*. Its title ended *open at Material's
64px (real template, with the real chip)*.

The block renders the breakdown's real template with the real chip, one
category of one transaction for each of ten names: eight of the catalog's
own, by key, so each language reads its own words; *Board games, puzzles
& tabletop*, a custom name longer than the audit's *Board games &
tabletop*, so that every case has a name that wraps; and *Tea*, which
keeps one line. Its `layOut` sets the host to the tab's width, stamps the
text size on the root, and pins Verdana on the host and on four of
Material's font tokens, `--mat-sys-title-medium-font` among them, which
the header's text reads
([testing.md](../testing.md#karma-serves-no-fonts)). 232 and 326px are
the tabs the audit's second reading measured in a 320 and a 414px window.

Two cases were rewritten and seven are new. None asserts how many lines
a wrapped name takes: a case holds that a name wraps, or that *Tea* keeps
one line.

1. *an open row's header is the height its name needs and never under
   64px in a 232px tab, in en at text size 1.3*, and its twin *in a 326px
   tab, in en at text size 1*: the two that held Material's 64px. Each
   opens the ten rows in turn and holds the header at the name's height
   and the room around it, or 64px where those are less. The room is the
   header's padding and the name's margin above and below, as computed,
   and is held at 16px. *Tea* is then held at 64px. Against the old
   stylesheet the first failed with
   `Board games, puzzles & tabletop (1), open: the header its name's lines and 8px above and below them, or 64px: Expected 64 to be close to 172.015625, 0.`
   and its like, on nine rows in all. The twin passed: no name there
   takes more than two lines, and two lines and 16px are 64px.
2. *cuts nothing of an open row's wrapped name above its header or below
   it, in a 232px tab in en at text size 1.3*: the long name, inside its
   header at the top and at the foot, and inside the panel's top. Before:
   `the name's top against its open header's: Expected 1028.265625 to be greater than or equal 1073.765625.`
   and
   `the name's foot against its open header's: Expected 1184.28125 to be less than or equal 1138.765625.`
3. *holds an open row's name and its count inside its header and above
   the share bar, under each name that wraps, in a 232px tab in en at
   text size 1.3*, and the same *in ja*. Every row whose name wraps is
   opened, the named one among them: the long name in en, and in ja the
   catalog's own *サブスクリプション*. The bar's foot is 4px above the
   header's, and the name and the count each start inside the header and
   end above the bar. Before:
   `Subscriptions (1), open: its count ends above the share bar: Expected 385.40625 to be less than or equal 384.90625.`
   and
   `サブスクリプション (1), open: its name starts inside the header: Expected 281.40625 to be greater than or equal 295.703125.`
   among others.
4. *opening a row whose name wraps leaves its header no shorter than it
   was closed, in a 232px tab in en at text size 1.3*, and the same *in
   ja*: every wrapped row, its closed height read first. Before:
   `Board games, puzzles & tabletop (1): its open header against the 172.015625px it had closed: Expected 64 to be greater than or equal 171.515625.`
   and
   `サブスクリプション (1): its open header against the 109.609375px it had closed: Expected 64 to be greater than or equal 109.109375.`
5. *takes an open header's height from the breakdown's own rule by its
   weight, not its place: with Material's expanded height written again
   after it, a wrapped name's open header is still the height the name
   needs, in a 232px tab in en at text size 1.3*. It finds the
   breakdown's one `height` rule for a header outside any media query,
   which declares `auto`, and Material's one expanded rule, which holds
   `64px` (`styleRules`, `expectOneRule`). It writes Material's rule
   again in a sheet at the end of `<head>`, holds that the copy stands
   after the breakdown's sheet, and reads the open header: its computed
   `height` is `auto`, its box is the name's lines and the room around
   them, and it is taller than 64px. The computed value is read through
   `computedStyleMap()`, since `getComputedStyle` answers the used
   pixels. Before:
   `the open header's computed height: Expected '64px' to be 'auto'.`
6. *keeps an open one-line row at 64px over the closed row's 56px and
   grows a wrapped name's open header to its lines and 12px above and
   below them under the rules from 768px, written after the breakdown's
   own, in a 326px tab in en at text size 1.3*. Closed, *Tea*'s floor
   computes `56px` and its header is 56px. Each open row is then the
   name's height and 24px, or 64px; *Tea*'s floor computes `64px` and its
   header is 64px; and the long name's open header is taller than 64px.
   Before:
   `Bills & Utilities (1), open: the header its name's lines and 12px above and below them, or 64px: Expected 64 to be close to 86.40625, 0.`
   and
   `an open header's floor from 768px: Expected '56px' to be '64px'.`

**A name that wraps, whatever the face.** `layOutWrapped`, in the block,
lays the tab out and then narrows it 8px at a time, to no less than
160px, until the named name takes a second line, and fails if it never
does. In Verdana it never narrows. Cases 2 to 6 start from it, so none
rests on a width at which one face wraps a name and another does not.

**The rules from 768px, through the cascade.** Karma's window is 756px
wide, so a rule under `min-width: 768px` never applies in it
([testing.md](../testing.md#karmas-window-is-756-px)). The block's closed
case for those rules, from `569b78af`, which this change leaves as it
was, reads the header's rule and the name's with `rulesUnder` and lays
each inline on its nodes with `underRule`. That would not do for an open
header: an inline declaration stands above every selector, so
`underRule`'s `min-height: 56px` would outrank the open floor's 64px and
read an open one-line row at 56px, which a window of 768px does not
show. Case 6 reads the same two rules, holds each to one rule
(`expectOneRule`), and writes them again, selectors kept, in a sheet of
their own at the end of `<head>`, outside any media query, through
`writtenLast`, a helper local to the block. Each rule keeps its weight and gains the last place, so
the open floor wins there as it does in a wide window, by weight.
`writtenLast` fails unless its copy stands after the sheet each rule
came from, and takes the copy away when the case ends. Case 5 uses it
for Material's rule.

Eight of the nine failed against the stylesheet as it stood, 8 of 86 in
the file. `category-breakdown.component.spec.ts` ran 86 of 86 after the
change, where it had held 79. With
`category-breakdown.overflow.spec.ts`, `reports.overflow.spec.ts` and
`reports.component.spec.ts` it ran 150 of 150.

**On the emulators.**
`src/app/features/reports/reports-categories.smoke.spec.ts`, *keeps the
header of a long-named category no shorter open than closed, its name
inside it, at Extra large in a 280px page*. The case seeds the category
*Board games, puzzles & tabletop* and one expense under it, opens
`/reports?tab=categories` in English and holds the page to 280px at Extra
large. The name takes more than one line and the closed header is no
shorter than it; after a click on the header, the open header is no
shorter than the closed one and the name's four edges are inside it. The
closed header read 172.015625px, the unit cases' figure for a 232px tab
at 1.3. Against the header's rule as it stood before the change it failed
with
`the open header, px, against the 172.015625px it had closed: Expected 64 to be greater than or equal 171.515625.`
The file ran 4 of 4, where it had held 3.

### What was read

In Karma on one Mac, with Verdana pinned. Each cell is the header's
height closed, then open, in px. The name's line is 24px at text size 1
and 31.2px at 1.3; the header's padding is 4px and the name's margin 4px,
above and below, and from 768px the padding is 8px.

| Tab, text size | The name | Before | After |
|---|---|---|---|
| 232px, 1 | one line (*Tea*) | 48 / 64 | 48 / 64 |
| 232px, 1 | two lines (*Bills & Utilities*) | 64 / 64 | 64 / 64 |
| 232px, 1 | three lines (the long name) | 88 / 64, cut 4 at each end, the count 7 past the bar's top | 88 / 88 |
| 232px, 1.3 | one line (*Tea*) | 48 / 64 | 48 / 64 |
| 232px, 1.3 | two lines (*Subscriptions*; ja *公共料金*) | 78.4 / 64, the count 1 into the bar | 78.4 / 78.4 |
| 232px, 1.3 | three lines (*Bills & Utilities*; ja *サブスクリプション*) | 109.6 / 64, cut 14.8 at each end | 109.6 / 109.6 |
| 232px, 1.3 | five lines (the long name) | 172 / 64, cut 46 at each end | 172 / 172 |
| 326px, 1 | one line | 48 / 64 | 48 / 64 |
| 326px, 1 | two lines (the long name) | 64 / 64 | 64 / 64 |
| 326px, 1.3 | two lines (*Taxi & Ride Share*) | 78.4 / 64 | 78.4 / 78.4 |
| 326px, 1.3 | three lines (the long name) | 109.6 / 64, cut 14.8 | 109.6 / 109.6 |
| 326px, 1, the rules from 768px | one line | 56 / 64 | 56 / 64 |
| 326px, 1, the rules from 768px | two lines (the long name) | 72 / 64 | 72 / 72 |
| 326px, 1.3, the rules from 768px | one line | 56 / 64 | 56 / 64 |
| 326px, 1.3, the rules from 768px | two lines | 86.4 / 64, the count 3 into the bar | 86.4 / 86.4 |
| 326px, 1.3, the rules from 768px | three lines (the long name) | 117.6 / 64, cut 14.8 | 117.6 / 117.6 |

After the change an open row whose name wraps has its closed row's
geometry. The name stands 8px inside the header at each end, 12px from
768px. The count's foot is 6.2px above the bar's top at text size 1.3, 5px
at 1, and 8.2px from 768px at 1.3. The header's computed `height` is
`auto` closed and open, where an open one computed `64px`; its
`min-height` is 48px closed and 64px open, and 56px and 64px from 768px.

The issue's 78.4, 109.6 and 140.8px are two, three and four lines at 1.3
and their 16px. Its count 2px into the bar, read in a browser, is 1px in
Verdana.

## What was rejected

- **Clamping an open name to two lines.** It cuts words, against 0010,
  whose decision is that text reflows onto more lines and nothing
  truncates; and the row would show less of its name open than closed.
  It would not have kept 64px either: two lines and their 16px are 78.4px
  at text size 1.3.
- **A fixed, taller open height.** A name's lines are the face's, the
  tab's and the text size's to say: in the pinned face the long name's
  row is 64px in a 326px tab at text size 1 and 172px in a 232px tab at
  1.3. A figure tall enough for the tallest would stand every open
  one-line row in that much header, and a longer custom name would pass
  it again.
- **Freeing the open header at phone widths alone.** The closed header
  has grown at every width since `ac87fd77`, over 56px from 768px, and a
  category's name is the account's own, of any length. An open header
  fixed from 768px would again be shorter than its closed one wherever a
  name wraps there: under the rules from 768px, in the pinned face at
  text size 1.3, a three-line name's row is 117.6px closed.
- **Easing a one-line row's step with `transition: min-height`.** It is
  what would ease the 16px, and it is not in this change. *Known gaps*
  carries it.

## Consequences

- **A row that opens is never shorter than it was closed.** Where its
  name wraps, the open header is the closed one's height; where it keeps
  one line, 64px over 48px, or over 56px from 768px.
- **In a 232px tab at text size 1.3 an open name and its count stand
  inside the header and above the share bar**, in en and in ja. In the
  other tabs and text sizes read, an open header whose name wraps has its
  closed one's height.
- **An open row with a long name is a tall one.** In the pinned face the
  long name's open header is 172px in a 232px tab at text size 1.3, where
  it was 64px with 46px of the name cut at each end. The row's figures
  start that much lower. This is the cost 0010 names: a row grows taller
  when its content is long.
- **A one-line row is as it was**, closed and open, at every width.
- **No header of the category rows has a fixed height in either state.**
  Material's two height rules still match and lose. The floors are the
  breakdown's own 48px, 56px from 768px, and Material's 64px for an open
  header, by its token.
- **A wrapped row no longer drops as it opens.** A one-line row steps as
  it did.
- ***Pattern history* is as it was**, under 640px of panel and from it.

## Departures from the issue and the plan

- **The two rewritten cases open every row, not *Tea* alone.** The plan
  rewrote them as `max(64, the name's height + 16)`. Read on each of the
  ten rows, the formula holds wrapped names too, which is what makes the
  232px case fail on the old stylesheet.
- **The open reading from 768px is a case of its own, and goes through
  the cascade.** The plan had the closed case gain an open reading. That
  case is untouched; case 6 stands beside it and writes the rules again
  through `writtenLast`, not `underRule`. *Where it is held* gives the
  reason.
- **A case for the weight**, which the plan's list did not hold.
- **Cases 3 and 4 read every row whose name wraps**, not the long name
  alone, and case 3 runs in ja as well as in en and holds the name with
  the count. The issue's criterion is in en and in ja, and the name whose
  count met the bar was a two-line one.
- **No Japanese name was made up for ja.** The block's names render the
  ja catalog's own words, and *サブスクリプション*
  (`categoryNames.subscriptions`) is the named row that wraps. The long
  custom name reads the same in ja and is among the wrapped rows there
  too.
- **The text size and the face come from the block's own `layOut`**, not
  from `atExtraLarge` and `pinToggleFace`, the helpers the plan listed
  for reuse. The scale stamped on the root holds here, since the
  breakdown builds no `AccessibilityService`, and `pinToggleFace` does
  not pin `--mat-sys-title-medium-font`.
- **"On more than two lines" is not asserted.** The plan worded the long
  name so and also asked that no count of lines be asserted. The long
  name is on five in Verdana; case 2 holds that it wraps and that nothing
  of it is cut.
- **The issue's three-line case is the long name's, on five lines.** The
  issue asked for a case over a three-line name that fails before the
  change. Case 2's name is on five lines in the pinned face. The block's
  three-line names there, *Bills & Utilities* and *サブスクリプション*,
  are among the rows cases 1, 3 and 4 open, and each failed before the
  change.
- **Two of the issue's three criteria are not answered by this record's
  change.** *Pattern history* from 640px was answered by a browser's
  reading, which found nothing to change (*What the browser runs
  found*), and the recurring row is record
  [0240](0240-a-recurring-rows-text-opens-its-payments.md)'s.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators
([journey 169](../e2e.md#169-reports-at-320px-and-the-largest-text)), on
`/reports` at 320 by 640 and text size *Extra large*, the root font
20.8px. Both were read with the pane out of view; the second was of the
final code tree, `ce4690c5`. *Pattern history* at a 648px panel was read
once, with the pane in view, on that tree.

**The category rows, opened.** In en, eight rows opened in turn: no
header is shorter open than closed. A one-line name's header is 48px
closed and 64px open, and a wrapped name's 78.4px both ways; the name is
inside its header, the count above the bar, and `aria-expanded` reads
`true`. The second reading read the same heights. In ja, in the first
reading: one line 48 and 64px, two lines 78.4px both ways, and three
lines 109.6px both ways (*サブスクリプション*, *Board games &
tabletop*). They are the heights of the table under *What was read*, in
the app's own face.

***Pattern history*.** At 320 by 640 its panel is 248px wide, under the
rules up to 639.98px: the title and the count, *8 months saved* in en,
are inside the header and not cut, in en, ja and tc, in the first
reading. At 1024 by 768, in en at *Extra large*, the panel is 648px
wide, in the band this record left for a browser. Read after a
screenshot: the header is 48px tall; the title is on one line, 31.2px
tall on a 31.2px line, at x 337 to 523; and *8 months saved* stands at
x 539 to 911, inside the header's 313 to 959, and is not cut. So the
header keeps the rules it had, and nothing was changed.

No defect was met. Not read: an open row in tc; a panel of the band
other than 648px, and ja or tc in it; an open header in a window of
768px or more; and WebKit. The recurring rows are
[0240](0240-a-recurring-rows-text-opens-its-payments.md)'s.

## Known gaps

- **A one-line row's step on opening is not eased.** It goes from 48px
  to 64px at once, and back, as it has since `ac87fd77`; by the two
  floors the step from 768px is 8px, which the probe did not read.
  `transition: min-height` on the header would ease it. It was not part
  of what was decided, and it is not done.
- **The probe's limit.** The first panel it opened was opened before
  Material had put `mat-expansion-panel-animations-enabled` on it, so the
  one-line row's opening was read without Material's transition rule in
  force. Its closing, and the long name's opening and closing, were read
  with it.
- **No case reads the motion.** The block runs under `provideNoMotion()`,
  and the probe was not kept.
- **The runner's face has not read these cases.** They assert relations,
  none says how many lines a wrapped name takes, and a case narrows its
  own tab until its name wraps. The first run on the Linux runner is the
  reading of it.
- **No window of 768px or more has read an open header.** The cascade
  from 768px is shown in Karma's 756px window by rules written again
  last, not by a media query that matches. The 326px tab under those
  rules is the block's own arrangement, a phone's tab under a wide
  window's rules; the tab a window of 768px gives was not read.
- **The emulator case reads one row, in en, in the unit cases' own
  tab.** It holds the page to 280px in Karma's 756px window and does not
  lay Reports' padding for a phone, so its tab is the unit cases' 232px
  and not the 248px a 320px window gives now. ja and the rules from 768px
  are not read against the emulators.
- **What the specs do not read, and the browser run did.** No spec reads
  the rows in the app's own face or in a real 320px window. Journey 169
  of [../e2e.md](../e2e.md) read them closed and open at 320 by 640 and
  1.3, in en and in ja (*What the browser runs found*). No open case
  runs in tc, and the browser read no open row in tc either. WebKit has
  not read the rule.
- ***Pattern history* from 640px of panel was read in a browser at one
  width.** Journey 169 read the title on one line and the count inside
  the header at a 648px panel, at en 1.3, in the app's face, so this
  record changes nothing there. The rest of the 640 to 660px band, and
  ja and tc in it, were not read.
- **The cases' tabs are the audit's, not today's.** 232 and 326px were
  the tab's widths in a 320 and a 414px window on 2026-11-26.
  [0212](0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)
  has since taken a tab body's padding on a phone from 24px to 16px, and
  [layout.md](../layout.md#a-320px-window-in-a-spec) gives Reports' tab
  body at a 320px window as 248px. The narrower tab is the harder one for
  a name, and the relations the cases hold do not turn on the width, but
  no open case stands at the tab a 320px window gives now. Journey 169's
  reading, in a real window of 320 by 640, is the one taken there.
- **Two other accordions keep Material's two heights.** Settings'
  sections and the import's duplicate warning set no `height` on their
  headers, so by their sheets each is Material's 48px closed and 64px
  open whatever its words. Neither was read here.
- **The rule names Material's classes and reads its token.** A release
  that renamed `mat-expanded` would leave an open header at the closed
  floor, 48px or 56px, with its name still whole. A release that changed
  the expanded height's fallback would not move the breakdown's, which
  writes 64px itself. Case 5 finds Material's expanded rule by its
  selector and holds that it says 64px, so either change fails it.
