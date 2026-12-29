# 245. A card's look is Material's, and no global rule ties a Material rule

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #643, #572

Reference documentation lives in [../dashboard.md](../dashboard.md),
[../layout.md](../layout.md), [../testing.md](../testing.md),
[../ui-overflow.md](../ui-overflow.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A rule in the global stylesheet that weighs what a Material rule weighs
wins in every spec and loses in the app, because Karma links the global
sheet after Material's component styles and the build links it before
them. The shared class `.elevation-card` was such a rule. On the four
`mat-card`s that carried it, it drew a 1px border and a small shadow in
every spec's page and neither in the app, so the Forecast header's row
was 214px in its spec and 216px in the app. On the dashboard's three
totals, a `div`, the same class really painted, so the totals were the
one card in the app with a border, a white fill and a 12px corner, beside
content cards in Material's fill with a 16px corner and no border. The
class is gone. The four cards lost it first, and the Forecast's row is
216px in the spec and the smoke. Then the stat card's root became a
`mat-card` with the content cards' 16px radius, through every one of the
stat card's eleven uses in the templates, and both `.elevation-card` and the unused
`.elevation-card-interactive` left `src/styles.scss`. A card now has
Material's fill, Material's shadow and no border, in either sheet order;
high contrast gives it an edge, which is
[0246](0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md)'s.
The helper that lets a spec read the app's sheet order, `withAppCascade`,
is lifted out of the one spec that had it into
`src/app/core/services/testing/app-cascade.ts`, and a standing rule now
holds: a global rule out-ranks the Material rule it meets by specificity,
never by the order of the sheets. The other ties this wave met, on the
dialog's action row and on the confirm dialog's top margin, are settled by
that rule. The cards' two looks are row A98 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
drafted with high contrast's findings as
[F9](../ui-audit/ledger-2026-11.md#f9-high-contrast-leaves-materials-own-lines-and-surfaces-as-they-were-and-the-dashboards-cards-come-in-two-looks).

Amends
[0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md),
its *Where it is held*: the Forecast's horizon group is held in a 214px
row, with the words that the app's row is 216px and that a spec's page
draws the card's 1px border. The row is 216px in the spec and in the
smoke now, and no page draws that border.

Follows
[0164](0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md),
which recorded that Karma orders the stylesheets backwards and that the
transaction form's spec rebuilt the app's order with `withAppCascade`. The
helper is the same function, moved to the shared testing folder with a
spec of its own, and every case this wave adds about a tie runs under it.

Follows
[0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md),
which met the same two orders on the sign-in card, where Tailwind
utilities on the card's title won in every spec and lost to
`.mat-mdc-card-title` in the app, and settled them by a selector that
weighs (0,2,0) against Material's (0,1,0). Its spec keeps its own helper,
`inTheAppSheetOrder`, which moves Material's card sheet after the global
one rather than copying the global sheet ahead of it (*Known gaps*).

Follows
[0243](0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md),
whose header class `hidden` tied the global sheet's `display: none`
utility and was right in the app only by the order no file states. That
tie was with a component's own rule, and was settled by a name; the ties
here are with Material's rules, and are settled by weight.

Keeps the selector of
[0236](0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md),
whose notice surface's floor weighs (0,4,0) against Material's (0,2,0)
and gives the two orders as the reason. It already met the rule this
record states.

Closes a gap of
[0210](0210-a-destructive-button-takes-the-error-role-mapped-once-in-the-theme.md),
whose *Known gaps* leaves #572 open on the tracker, for its part on the
dashboard's cards. The rest of #572 is
[0246](0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md)'s.

## Context

### Two orders of the same sheets

Angular adds a component's styles to `<head>` as `<style>` elements when
the component first renders, Material's components included. The two
hosts put the app's global sheet, `src/styles.scss` built with Tailwind's
layers, in different places:

- **The build links the global sheet in the head of `index.html`**,
  before any component's `<style>`. A Material rule of the same weight
  comes later and wins.
- **Karma links the global sheet at the end of `<body>`**, after every
  component's `<style>`. The global rule comes later and wins.

So any global rule whose selector weighs what a Material selector weighs,
on a property both set, draws one look in every spec and another in the
app. No case read both orders, and only the transaction form's spec had a
way to.

### The class that drew a border only in specs (#643)

`src/styles.scss` held:

```scss
.elevation-card {
  border: 1px solid var(--border-primary);
  box-shadow: var(--shadow-sm);
}
```

and an `.elevation-card-interactive` beside it, with the same border and
shadow and a larger shadow on hover, that no template used. Material
22.2.7's card sheet, read in
`node_modules/@angular/material/fesm2022/card.mjs`, sets on
`.mat-mdc-card` `border-style: solid`, `border-width: 0`, its fill from
`--mat-sys-surface-container-low` and its shadow from `--mat-sys-level1`.
`.elevation-card` and `.mat-mdc-card` are one class each, (0,1,0).

Four `mat-card`s carried the class: the goal progress card, Forecast, the
insight card and the recurring list. In the app Material's rule came later
and the four drew no border and Material's three-layer shadow. In a spec
the class came later, and they drew a 1px `--border-primary` border and
the app's one-layer `--shadow-sm`. Read in Karma by the case this record
adds, against the Forecast card with the class still on it:

- `in Karma's order, the card's top border: Expected '1px' to be '0px'.`
- the shadow `rgba(0, 0, 0, 0.3) 0px 1px 2px 0px` against a bare
  `mat-card`'s three layers.

Under the app's order the same case already passed: Material won there.

The border cost each side of the card a pixel in a spec. #643 named its
mark: the Forecast's header row, a 320px window's 248px tab content less
16px of padding a side, was 216px in the app and 214px in a spec's page.
`forecast.component.spec.ts` held 214 and said why in its describe's
title, `phone-rows.smoke.spec.ts` held 214 and said why in a JSDoc, and
`docs/layout.md` and `docs/testing.md` explained the difference.

### The class that did paint (#572)

The dashboard's three totals are `app-stat-card`, whose root was a
`<div class="stat-card elevation-card">`. A `div` meets no Material rule,
so there the class painted in both orders: a 1px `--border-primary`
border and `--shadow-sm`, under the stat card's own `--surface-card` fill
and `--radius-card` corner (12px). The four content cards beside them,
*Recent Transactions*, *Upcoming Bills*, *Spending by Category* and
*Budget Progress*, are `mat-card`s in Material's fill with no border, each
setting `border-radius: var(--radius-lg)` (16px) in its own stylesheet.
#572 read the two looks at 1440 and 375px in light and light high
contrast: the totals white with a border and a 12px corner, the content
cards in `rgb(244, 242, 252)` with no border, told from the page's
`rgb(245, 245, 245)` by their shadow alone (1.02:1 by fill).

The stat card stands in eleven places: the dashboard's three, Monthly
Comparison's four, Spending Analysis's three, and one inside each insight
card on Reports.

### Why no case saw it

The Forecast's horizon cases host the header row at the width they are
given, so they passed at 214 and pass at 216: the figure was a statement
of the spec page's arithmetic, not a reading. The smoke case reads the
real header's width and held the spec page's figure. No case compared a
card's border or shadow with a bare `mat-card`'s, and none read a card
under the app's order.

## Decision

#643 offered two fixes: raise the rule so the app draws the border, or
delete it and move the 214px rows to 216. This is the second. A border
round a card is not the look the app ships, nor the look #572 asks the
totals to share; the content cards never had one in the app.

### The class leaves the four `mat-card`s

`2b4e85bf` takes `elevation-card` out of the four templates. Each card
keeps its own class (`goal-card`, `forecast-card`, `insight-card`,
`recurring-card`) and now draws what the app drew: Material's fill,
Material's shadow, no border, in either order.

In the same commit:

- `phone-rows.smoke.spec.ts`: `FORECAST_ROW_WIDTH` is 216, its JSDoc
  loses the border, and the file's header says *the 216px row*.
- `recurring-list.component.spec.ts`: `ROW_INSET_PX`, the list's width
  less a row's content, is 56 where it was 58. The two pixels were the
  card's border in the spec's page; the rows stay 176 and 231px wide as
  the app lays them.

No case of the goal progress card or the insight card moved.

### The totals are `mat-card`s, all eleven

`720d3732` makes the stat card's root `<mat-card class="stat-card">`,
imports `MatCardModule`, and changes three declarations of `.stat-card`:

- `flex-direction: row`, since a `mat-card` is a column by Material's
  rule;
- `border-radius: var(--radius-lg)`, 16px, as each content card sets for
  itself;
- the `--surface-card` fill and the `--radius-card` corner go.

`.stat-card` is component-scoped, `.stat-card[_ngcontent-…]`, (0,2,0),
so its direction and its corner out-rank `.mat-mdc-card`'s in either
order. Its fill, border and shadow are Material's. Every stat card
changes with the component, on the dashboard and on Reports.

The class's last user gone, `.elevation-card` and
`.elevation-card-interactive` leave `src/styles.scss`. Neither was in
`check-stylesheet.mjs`'s record, which lists Tailwind's class selectors.

`insights-tab.component.spec.ts` counted the insight cards as
`app-insight-card mat-card` and read 10 once each card held a stat card
that is itself a `mat-card`. It counts `app-insight-card > mat-card`, 5.

### The class was retired in two steps

The two steps are two different faults. On the four `mat-card`s the class
drew nothing in the app, so taking it off changes no pixel there and
moves only the specs; that is #643, and its commit says so. On the stat
card the class did paint, and taking it off alone would have left the
totals a white `div` with no edge at all. That change belongs with making
them cards, so it went in #572's commit, with the rules' removal from the
sheet. Each commit leaves the app in a look it means to have.

### A card has no border outside high contrast

What tells a card from the page outside high contrast is Material's
level-1 shadow, as it was for the content cards in the app before this
record. Under high contrast every elevated card draws an edge of at
least 3:1 through Material's own transparent `::after` border; how, and
the five cards that draw a border of their own, are
[0246](0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md)'s.

### One helper gives a spec the app's sheet order

`068de9a8` moves `withAppCascade` out of
`transaction-form.component.spec.ts`, unchanged, into
`src/app/core/services/testing/app-cascade.ts`, exported from the testing
index. It:

1. finds the `<link rel="stylesheet">` whose path ends in `/styles.css`,
   and throws if there is none;
2. copies its parsed rules, as `cssText`, into a `<style>` prepended to
   `<head>`, ahead of every component `<style>`, and throws if the copy
   does not hold as many rules as the sheet;
3. disables the link, runs `fn`, and in a `finally` enables the link and
   removes the copy.

A case reads under both orders by running its reads twice, once plainly
and once inside the helper:

```ts
read("in Karma's order");
withAppCascade(() => read("in the app's order"));
```

or by looping over the two as the stat card's spec does. The helper is
synchronous: `fn` cannot `await`, so a case nests `inPalette` inside it
and not `underRule`, which restores after an `await`. A case about a rule
under a phone query lays the rule's declarations inline instead (as the
dialog row's `stackedLook` does), which no sheet order moves, and holds
the selector's weight by counting it.

### A global rule out-ranks a Material rule by specificity, never by order

A rule added to `src/styles.scss` over a Material selector counts at
least one class or element more than the Material rule it meets, so it
wins wherever the sheets stand. The case that holds it runs under
`withAppCascade`, and the built app is read for it in the browser run.
The older rules of the sheet were not all counted again (*Known gaps*).
The rules this wave adds or rewrites over Material:

| Rule in `src/styles.scss` | Weight | Material's | Weight |
|---|---|---|---|
| `mat-dialog-actions.mat-mdc-dialog-actions` | (0,1,1) | `.mat-mdc-dialog-actions` | (0,1,0) |
| `:root mat-dialog-actions…` `+` reset | (0,4,1) | the margin rule | (0,3,0) |
| the same | (0,4,1) | its `[dir=rtl]` twin | (0,4,0) |
| the phone stack, `…:not(…):has(…)` | (0,4,1) | `[align=center]` | (0,2,0) |
| `.high-contrast .mdc-linear-progress` | (0,2,0) | `.mdc-linear-progress` | (0,1,0) |
| `.high-contrast .mat-mdc-card:not(…)::after` | (0,3,1) | `.mat-mdc-card::after` | (0,1,1) |

The two high-contrast rules are 0246's, the three dialog rules
[0250](0250-a-dialogs-actions-share-one-look-and-one-row.md)'s. The
`.high-contrast` token block sets custom properties on `<html>`, where
`mat.theme` sets Material's under `html`, (0,0,1), in the same sheet, so
no second sheet's order reaches it. `mat-tab-group[appTabStripScroll]`
sets `--mat-tab-divider-height` on the group, which Material reads with
a fallback and sets nowhere, so nothing ties it.

### The dialog's action row met two ties and a sum

The global sheet's old rule for a dialog's actions was
`.mat-mdc-dialog-actions { padding: 16px 24px; gap: 8px; border-top: 1px
solid var(--border-primary); justify-content: flex-end; }`, one class.
Material 22.2.7's dialog sheet, read in
`node_modules/@angular/material/fesm2022/dialog.mjs`, sets on the same
class `margin: 0`, `border-top: 1px solid transparent`, its padding and
its placement.

- **The top line was a tie.** In the app Material's transparent line came
  later and won, and no dialog drew a line over its actions; in a spec
  the app's line won. (In most dialog specs Material's dialog sheet was
  not loaded at all, since the dialog was built with `createComponent`,
  and the app's rule stood alone.) The padding and the placement tied
  too, with values that happened to agree.
- **The margin between neighbours was a sum, not a tie.** The old rule
  set no margin, so Material's 8px between two buttons stood beside the
  app's 8px gap in the app.

`e9bcadb4` rewrites the row by weight. The shared rule's selector names
the element and the class, (0,1,1), and draws its line as
`border-block-start`, so the line is drawn in the app now. The reset of
Material's margin weighs (0,4,1): `.mat-mdc-dialog-actions
.mat-mdc-button-base + .mat-mdc-button-base` weighs (0,3,0) and its
`[dir=rtl]` twin (0,4,0), and the `:root` is what lifts the reset over the
second without asking for a `dir` on any ancestor. Material's
`.mat-button-base` twin of that rule matches no button in Material 22
and is not named. The row's look, its stack on a phone and why are
[0250](0250-a-dialogs-actions-share-one-look-and-one-row.md)'s.

### The confirm dialog's top margin was a spec's alone

The confirm dialog's row carried `class="mt-6 gap-3"`. Tailwind's `.mt-6`
is one class, as `.mat-mdc-dialog-actions` is, and Material's rule sets
`margin: 0`. In the app Material's rule came later and the row had no
top margin; in a spec `.mt-6` came later and put 24px over the row. The
`gap-3` lost in both orders to the old rule's `gap: 8px`, a later rule
of the same weight in the same sheet. `e9bcadb4` takes both utilities off
(`align="center"` stays) and takes `.mt-6` and `.gap-3` out of
`check-stylesheet.mjs`'s record, since nothing uses them now. The row
draws in a spec what it drew in the app.

### Where it is held

**The helper**, `src/app/core/services/testing/app-cascade.spec.ts`
(`068de9a8`), three cases under *withAppCascade*:

1. *copies the global sheet rule for rule into a style at the head of
   \<head\> while it runs*: the head's first element is the copy, its
   rule count is the sheet's, and the link is disabled.
2. *puts the link back on and removes the copy when it returns*.
3. *puts the link back on and removes the copy after a throw, and lets
   the error through*.

**The card's border and shadow**, `forecast.component.spec.ts`
(`6e00222f`): *draws its card with no border and the shadow a bare
mat-card draws, in Karma's sheet order and in the app's*. It renders the
Forecast and a bare `mat-card` in a second fixture, and reads the card's
`border-top-width` as `0px` and its `box-shadow` as the bare card's,
plainly and inside `withAppCascade`. Red before `2b4e85bf` in Karma's
order alone, as *Context* gives.

**The Forecast's row**, the same file: the describe *its horizon group in
a 216px row, the 248px tab content at a 320px window less 16px padding a
side*, whose six cases (en, ja and tc at text sizes 1 and 1.3) are titled
*holds the group to its row with every word whole and the checked one at
weight 600, in {locale} at text size {scale}*, with `ROW_WIDTH` 216. And
`phone-rows.smoke.spec.ts`, in the emulator lane, reads the real
Forecast header's width against `FORECAST_ROW_WIDTH`, 216, to the pixel.

**The totals**, `stat-card.component.spec.ts` (`e4bad92b`), the describe
*StatCardComponent as a card among the content cards*, over a host that
renders a stat card beside a bare `mat-card class="twin"`:

1. *is a mat-card*: the root is `MAT-CARD`, carries `mat-mdc-card` and
   not `elevation-card`.
2. *takes the content cards' fill, border and shadow and the 16px radius,
   in {palette}, {order}*, eight cases, for each of the four palettes
   (`inPalette`) and each of *read plainly* and *read with the sheet where
   the build puts it* (`withAppCascade`): the fill, the top border's width
   and the shadow are the twin's, and the top-left radius is
   `--radius-lg`'s, `16px`.
3. *keeps its icon, label and value on a row, in that order*:
   `flex-direction: row`, the tile's right edge at or before the label's
   left, the label's foot at or above the value's top, label and value on
   one left edge.

Red before `720d3732`: 10 of 87 in the file and `theme-aliases.spec.ts`
failed: `DIV` for `MAT-CARD`; the fill `rgb(255, 255, 255)` for
`rgb(244, 242, 252)`; a `1px` border for `0px`; `--shadow-sm` for
Material's three layers; `12px` for `16px`, in every palette and both
orders; and the class's rules found.

The stat card's older cases stand, among them its glyphs read at Extra
large through `atExtraLarge`.

**The class's rules**, `src/app/theme-aliases.spec.ts`: *holds no rule
whose selector names elevation-card*. It first finds `.text-fg-disabled`,
a safelisted alias, so the sheet it reads is the Tailwind sheet, then
finds no selector that matches `/elevation-card/`.

**The dialog ties**, held by cases that are
[0250](0250-a-dialogs-actions-share-one-look-and-one-row.md)'s:

- `src/app/core/services/testing/dialog-actions.spec.ts`, under *the
  global sheet*: *holds the shared rule once, on one element and one
  class, over Material's one class*, which holds (0,1,1) over (0,1,0);
  and *removes Material's margin between neighbours by a selector that
  counts more than both of Material's margin rules, its [dir=rtl] one
  included*, which reads Material's two selectors from the CSSOM and
  counts (0,4,1), (0,3,0) and (0,4,0). Beside them, *reads a row as the
  app lays it out: the shared padding, gap and line, no margin,
  Material's end placement, the buttons left to right* and *reads 0
  margin on both sides of every button under dir=rtl, the gap alone
  between them, under the app's sheet order*, both through a real
  `MatDialog` and inside `withAppCascade`.
- `confirm-dialog.component.spec.ts`: *gives its pair the shared action
  row, centred above 480px with no margin over it, and stacks it under the
  phone rule*, which reads the row's `margin-top` as `0px` inside
  `withAppCascade`.

**Gates.** `npm run stylesheet:check` and `npm run test:ci` exited 0 at
the end of each pair: 13541 cases after #643's, and the full run again
after #572's, once the insights tab's count was re-pinned.

### What was read

Read in Karma, in Chrome Headless, by the cases above:

| | Before | After |
|---|---|---|
| Forecast card, top border, Karma's order | 1px | 0px |
| Forecast card, top border, the app's order | 0px | 0px |
| Forecast card, shadow, Karma's order | `--shadow-sm`, one layer | Material's three |
| stat card, root | `DIV` | `MAT-CARD` |
| stat card, fill (light) | `rgb(255, 255, 255)` | `rgb(244, 242, 252)` |
| stat card, top border | 1px | 0px |
| stat card, corner | 12px | 16px |
| recurring list, row inset | 58px | 56px |

## What was rejected

- **Raising `.elevation-card` so the app draws the border**, #643's first
  offer. Every card would gain a 1px border it has never shown in the
  app, the 216px rows would become 214 in the app as well, and the
  content cards would have to take the class too for #572's one look.
  The owner chose Material's look, with an edge in high contrast only.
- **Keeping the stat card a `div` and copying Material's look onto it**:
  its fill from `--mat-sys-surface-container-low`, its shadow from
  `--mat-sys-level1`, Material's corner. The copy would follow Material
  only as long as someone kept it in step, and high contrast's edge,
  drawn by Material's `::after`, would not reach it. A `mat-card` is the
  look itself.
- **`appearance="outlined"` on every card**, a border by Material's own
  route. It changes the content cards' look in the app, which no one
  asked for, and an outlined card is flat, with no shadow.
- **Making the rule depend on the order**: linking the global sheet in
  Karma where the build links it. Where the sheet stands in a spec's page
  is the test builder's choice, not the app's. A change there would make
  every spec right without saying which rules were ties, and the next
  tie would be a tie again the moment a host
  linked the sheets differently. Weight holds in any order.
- **Leaving the totals with their border and giving the content cards
  the same**, through `.elevation-card` on a `mat-card`. That is the tie
  this record removes.

## Consequences

- **Outside high contrast, no card in the app has a border.** The totals
  lose the 1px border they drew, take Material's fill in place of the
  card token's white, and round to 16px. On the page in light, a card is
  told by its shadow, as the content cards already were.
- **The totals on Reports change with the dashboard's.** Monthly
  Comparison's four, Spending Analysis's three and the insight cards'
  one each are `mat-card`s now.
- **A stat card inside an insight card is a card on a card.** Raised, in
  its parent's fill, it read flat in dark in journey 176, told from the
  insight card by a black shadow that barely showed, so there it is
  outlined: the stat card takes an `appearance` input, raised by default,
  and the insight card passes `outlined` (`dba148d5`).
- **Every spec draws the four `mat-card`s as the app draws them.** The
  2px a spec's page took from each row inside them is back.
- **A dialog's actions draw a top line in the app**, which they drew only
  in specs before. Material's 8px margin between two buttons is gone, so
  the gap between them is the row's 8px alone.
- **The confirm dialog is 24px shorter in a spec's page**, where `.mt-6`
  drew. In the app it is as it was.
- **A new global rule over a Material selector has to count more**, and
  its case runs under `withAppCascade`. A rule of equal weight would pass
  every case that does not, and fail in the app.

## Departures from the issues and the plan

- **#643's first criterion is met with no `mat-card.elevation-card` left
  to read.** It asks that such a card compute one `border-width` in a
  spec's page and in the app. The class is retired, as the plan decided,
  so the case reads a `mat-card`'s border as 0 under both orders;
  the built app was read in journey 176, the forecast card's
  `border-top-width` 0px.
- **#643's second criterion is met in the spec and the smoke, and waited
  on `docs/layout.md`**, which gave *216px in the app, 214px in a spec's
  page* and the paragraph that explained it, until the reference pages
  were brought up to date (`71071be2`). `docs/testing.md` quoted the old
  describe's title the same way. Both now give 216px in the spec, in the
  smoke and in the app.
- **The border and shadow case reads the Forecast card alone**, of the
  four `mat-card`s that lost the class. The other three lost it in the
  same commit, and `theme-aliases.spec.ts` holds that no rule of the
  class is left to draw on any of them.
- **The Forecast's 214 was never a reading.** The plan expected the row's
  cases to run red at 214; they host the row at the width given and
  passed before and after. The red case is the new border and shadow
  case.
- **Two specs outside the plan's list moved**: the recurring list's
  inset, in #643's commit, and the insights tab's card count, in #572's.
- **The stat card's spec imports `withAppCascade` from its file**, not
  from the testing index as every other spec does. It is the same
  function.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 176](../e2e.md#176-the-cards-one-look)), the second
of the code tree at `c34843e2`. The dashboard's 7 cards, 3 of them stat
cards, take one look at 1024, 375 and 320px in the four palettes: a 16px
radius, Material's fill (`#f4f2fc` in light, `#1a1b22` in dark), a 0px
border and one shadow, the edge only under high contrast. In the built
app the forecast card reads `border-top-width` 0px with no
`elevation-card`, its header 216.0px wide in a 248px card, and the
confirms keep their centred pair at 1024px. The stat card nested in each
insight card read flat in dark, `rgb(26, 27, 34)` on its parent's fill;
it is now outlined there through a new `appearance` input on the stat
card, raised by default, and the second reading read it outlined in the
four palettes, 93px tall, with no shadow drawn. Against `main`
([journey 175](../e2e.md#175-high-contrasts-lines-and-edges)) the stat
cards went from a 1px border and a 12px radius to border 0 and 16px, and
the four `mat-card`s that carried `elevation-card` read border 0 on
`main` too, as #643 says; Reports' stat cards, which matched the 12px
cards beside them on `main`, now stand at 16px beside them (*Known
gaps*).

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 25
frames in 400 ms ([journey 176](../e2e.md#176-the-cards-one-look)): the
dashboard's cards take the same one look at the three widths in the four
palettes. Every card on the eighteen routes now reads a 16px radius, and
the nested stat card 12px inside its 16px parent, as [ADR
0264](0264-every-card-draws-one-corner-carried-by-one-token.md) has it;
its border read 1.62:1 and 1.54 in light and 1.99 and 1.84 in dark, 4.6
and 4.36, 5.73 and 5.31 under high contrast.

## Known gaps

- **The app's cards carry three radii.** 8px on Budgets; 12px on About,
  `/ai`, Goals and import history, and on Reports' chart, table and
  forecast cards, as Reports' own tab container is; 16px on the
  dashboard, the stat cards and Insights. On `main` Reports' stat cards,
  at 12px, matched the cards beside them; they are now 16px beside 12px.
  Matching them is the app-wide decision on one radius for every card,
  left to a follow-up issue.
  *Closed by
  [0264](0264-every-card-draws-one-corner-carried-by-one-token.md):
  every card draws 16px, from `--radius-card`, and a stat card inside
  another card 12px.*
- **The nested stat card's outline is faint outside high contrast.**
  Journey 176 read it at 1.62:1 on its own fill and 1.54 on its parent's
  in light, and 1.99 and 1.84 in dark; under high contrast it reads 4.6
  and 4.36 in light and 5.73 and 5.31 in dark.
- **What the built app computes for a card's border was read in journey
  176, not by a unit case.** A unit case reads both sheet orders through
  `withAppCascade`, which rebuilds the app's order from the sheet Karma
  serves; it cannot read the built app's own sheets.
- **The helper's first case compares rule counts, not rules.** *Rule for
  rule* in its title is held by the count, and by the helper's own throw
  when the counts differ; a rule that copied with different text would
  pass.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  `firstRuleApart` compares each rule's text, and the helper throws
  on the first that differs.*
- **The sign-in card's spec keeps its own helper.** `inTheAppSheetOrder`
  in `login.component.spec.ts` (0202) moves Material's card sheet after
  the global one. It reads the same order by another route, and was not
  folded into the shared helper.
  *Closed by
  [0265](0265-a-tinted-border-firms-in-high-contrast-through-one-mixin-the-sign-in-card-shows-one-edge-and-a-stroked-buttons-outline-is-one-colour-enabled-or-disabled.md):
  the spec reads the order through `withAppCascade`.*
- **The sheet's older rules over Material were not swept.** The rule on
  weight was applied to every rule this wave added or rewrote, and to the
  class it retired; the rest of `src/styles.scss` was not read rule by
  rule against Material's sheets.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  `global-material-ties.spec.ts` reads the sheet's eighteen one-class
  rules over a Material selector in both sheet orders, and found no tie.*
- **`.mat-elevation-soft`**, a one-class `box-shadow: var(--shadow-sm)`
  rule, is still in `src/styles.scss`, used by no template. On a
  `mat-card` it would tie Material's shadow as `.elevation-card` did. It
  was not part of this change.
  *Closed by
  [0264](0264-every-card-draws-one-corner-carried-by-one-token.md):
  the rule is deleted.*
- **The phone stack's weight is counted, not cascaded.** `stackedLook`
  lays the phone rule's declarations inline for its reading, since
  Karma's window is 756px wide and `withAppCascade` takes no `await`, so
  no case shows the stack winning by the sheet's own cascade; the dialog
  helper's spec holds its selector instead.
- **No smoke reading is cited here.** The smoke case reads the Forecast
  header at 216px in the emulator lane, which runs in the wave's full
  verification.
