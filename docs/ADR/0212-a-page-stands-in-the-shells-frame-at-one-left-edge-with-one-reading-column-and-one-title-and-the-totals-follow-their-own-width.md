# 212. A page stands in the shell's frame at one left edge, with one reading column and one title, and the totals follow their own width

**Status:** Accepted, implemented · **Date:** 2026-12-03 · **Issues:** #566

Reference documentation lives in [../layout.md](../layout.md) and
[../ui-overflow.md](../ui-overflow.md).

Every page now stands at the shell's left edge and pads nothing of its own.
Five pages keep one shared 800px reading column, left-aligned; every other
page fills the shell's 1280px. Every page's title is the page header's. The
three totals choose a row or a column by their own width, and the category
manager gives a name the row's room on a phone. The finding came from the
whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and is a row of tracker #622.

## Context

**Pages padded inside the shell's padding.** The shell's `.content-wrapper`
pads 16px a side on a phone and 24px above. Budgets wrapped the page in
`p-4 md:p-6`; the household, the data hub and search history gave
`.page-container` 16px; import history gave `.import-history` 24px (16px
below 640px); `/ai` padded its header and `.main-content` 16px; Reports gave
`.tab-content` 24px. At 320px their content started at 32px (Reports' first
card at 40px) and was 248 to 256px wide, Reports' first cards 232px, where
the dashboard's was 280px. On the household overview at 320px the period
strip scrolled with *Year* cut to *Ye*, and the shared rows dropped each
amount to a line of its own.

**Pages centred caps of their own.** At 1440px, in the 1128px column beside
the docked sidebar, the `h1` stood at eight left edges: 280px (dashboard,
transactions, Reports), 304 (budgets, capped at 1280), 348 (`/data`, 1024),
352 (`/household`, 1024), 444 to 448 (Settings and About at 800, Smart
Import at 960), 470 (import history, 900), 504 (search history, 720) and 516
(`/ai`, 800). A centred column also moved 4px with its own scrollbar.

**Titles differed.** Ten routes used `app-page-header`, whose title is 24px,
weight 700, in `--text-primary`. `/ai`'s *AI Processing* was its own `h1` at
24px, weight 600, in `--mat-sys-on-surface`, on a gradient band; Smart
Import's was 30px at weight 600 above 768px. `/ai`'s card titles read a line
height of `normal` where Material's card title reads 28px elsewhere.

**The totals stood two and one.** `financial-summary.component.html` laid
the three totals out with `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`.
Tailwind's `sm` is 640px while the app's tablet layout starts at 600px, so at
768px *Total Income* and *Total Expenses* shared a row and *Net Balance*
stood alone with the row's right half empty.

**The category manager's names broke inside words.** At 320px the manager
gave a name an 80px column. 14 of the 91 names it listed for the demo
account broke inside a word at text size 1 (*Restaurant / s*,
*Miscellane / ous*), and 61 of 91 at 1.3, where the column was 74px. The
*Default* badge under a name broke its word too: *DEFAUL / T* in en at 1.3.

**Why no gate saw it.** Each page's spec hosted its page at a width of its
own, and nothing compared one page's frame with another's. Karma's window is
756px, so no spec saw a 1440px window or a phone's media query.

## Decision

### One left edge

The owner chose one left edge. A page's outer wrapper pads nothing inline
and sets no centring margin, so it stands where the shell's padding puts it.
The shell alone decides the gutter: `.content-wrapper` in
`main-layout.component.scss` pads 24px a side, 16px under 600px, each the
larger of that and the safe-area inset, and caps the column at 1280px,
centred in the window.

Budgets lost `p-4 md:p-6` and `max-w-7xl`; the household and the data hub
their 16px padding and 1024px cap; Smart Import its 960px cap and its own
padding; import history its 900px cap and 24px padding; search history its
720px cap and 16px padding; `/ai` its header's and `.main-content`'s 16px.

### One reading column

The owner chose that Settings, About, search history and import history keep
one shared reading column of 800px, left-aligned. `/ai` capped itself at
800px already and is a fifth. The column is the mixin `reading-column` in
`src/theme/_page.scss`, `max-width: var(--page-reading-width)`, and the
variable is 800px on `:root` in `src/styles.scss`, so the five pages cannot
drift apart. It is left-aligned because a centred column puts the title at a
different left edge from the full pages beside it. Every other page fills
the shell's 1280px.

### One title

`/ai` and Smart Import take `app-page-header`, with their back button in its
`header-leading` slot, so twelve routes now use it: a 24px title at weight
700 in `--text-primary`. `/ai`'s gradient band went with its own header.

`/ai`'s card titles read `normal` because of Material's own rule for a card
with an avatar, `.mat-mdc-card-avatar ~ .mat-mdc-card-header-text
.mat-mdc-card-title`, and every card on that page has one. The page sets the
title's line height back to Material's card title token.

### Reports' tab strip is the page's card

The tab group is painted and clipped as one card, so its tab bodies stay
padded inside it: 16px on a phone (24px before), 24px from 600px and 32px
from 1024px. Taking the surface off the strip and carding each tab body
instead is left open.

### The import wizard keeps Material's stepper padding above a phone

From 600px up the stepper keeps the padding Material gives each step's
content. Below 600px it has none: the 5px it keeps there for the focus
indicator is taken back by a `-5px` margin, as before. Whether a wide window
should keep Material's padding is left open.

### The totals follow their own width

The three totals, on the dashboard and on the household overview, stand
three in a row once their strip is 712px wide and in one column below, never
two and one. `financial-summary.component.scss` makes the host a container
(`container: totals / inline-size`) and the grid one `minmax(0, 1fr)` track,
three from `@container totals (min-width: 712px)`. 712px is the strip a
1024px desktop window leaves: 1024, less the docked sidebar's 256px, the
shell's 48px of padding and the page's 8px scrollbar. It is the narrowest
three-up the app showed before, three 226.7px cards beside two 16px gaps. A
window's breakpoint would not say how wide the strip is, since the docked
sidebar takes 256px of a desktop window; the strip's own width does. So a
600 to 767px window stacks the three, and a 768px tablet, whose strip is
also 712px, shows three in a row.

### The category manager's names get the row's room

On a phone the manager's row pads 8px and keeps 6px gaps (12px of each
before), and every Settings panel's body pads 12px a side (20px before). In
a 256px manager, what a 320px window leaves, the name's column is 122px at
text size 1 and 116px at 1.3; with the old spacing it was 96 and 90px at the
same width. The badge keeps its letter-spacing, which would have changed it
everywhere it stands; the row's spacing gave the room.

### What the browser run moved

Three figures above are not the ones first built. Each was read in a browser
against the emulators, fixed with a failing case first and read again
(journeys 140 and 141 in [../e2e.md](../e2e.md)):

- **The totals' threshold was 720px**, the 1024px window without its
  scrollbar. A desktop window at exactly 1024px left the strip 712px and
  stacked the three, and so did a 768px tablet. It is 712px.
- **The category row's gaps were 8px**, which gave the name 116px at text
  size 1. *Accommodation* is 116px in the app's face and broke there. The
  gaps are 6px and the column 122px.
- **A goal card's figures could not wrap.** With the Budgets page at the
  shell's width a goal card is 280px in a 320px window. In Traditional
  Chinese, where US dollars carry a `US$` prefix, at text size 1.3 the saved
  amount, the target and the percentage needed up to 288px of a 248px line:
  the percentage stood 24px past the card and the Goals tab scrolled
  sideways. `.progress-line` now wraps, each figure whole, the percentage
  at the end of its line.

### Where it is held

- `core/services/testing/page-frame.ts`: `expectStandsAtShellEdge(fixture,
  selector, maxWidth)` hosts the page 1400px wide, wider than any cap a page
  used to carry, and fails unless the wrapper stands at the host's left
  edge, pads nothing inline and caps at `800px` or `none`. The specs of
  Settings, About, search history, import history and `/ai` call it with
  `800px`; budgets, the data hub, the household and Smart Import with
  `none`. Reports' spec holds the tabs card at the shell's edge and reads
  its phone rule for the tab body's 16px.
- The wizard's and `/ai`'s specs hold their title to the page header's `h1`
  in size, weight and colour, the back button ahead of it and the subtitle
  under it; `/ai`'s reads each card title's line height as a plain card's,
  28px.
- `financial-summary.component.spec.ts` lays real stat cards out at 280,
  552, 711, 712, 720 and 1000px, one row exactly from 712px and one column
  below, and at 712px and text size 1.3, with amounts in the millions, keeps
  each figure, label and comparison line inside its card.
- `category-manager.component.spec.ts`, in a 256px manager: every word of
  every default name (all 132 `categoryNames` keys) on one line unless the
  word alone is wider than the column, in en, ja and tc at 1 and 1.3; the
  badge's word likewise; the row's 8px padding and 6px gap under the phone
  query; and the name's column at 112px or more. `settings.component.spec.ts`
  holds a panel body's 12px a side on a phone.
- `goal-progress-card.component.spec.ts`, *at the 280px the Goals tab gives
  a card in a 320px window, at the largest text*: with figures written as
  the tc locale writes US dollars, up to the millions, the progress line
  holds its figures, each on one line inside the line, the percentage ending
  it.
- `stylesheet:check`'s record lost `.md\:p-6` and the three `grid-cols`
  classes, so a page or the totals putting one back fails it.
- On the emulators, `app.smoke.spec.ts` holds every page its walk opens to
  the dashboard's title: one `h1`, its title row starting where the
  dashboard's does, in the dashboard's size, weight and colour; and the
  first block drawn under the page header to the content wrapper's inner
  edge. The pages are `/dashboard`, `/transactions`, `/budgets` and its
  Recurring and Goals tabs, `/reports`, `/settings`, `/data`,
  `/import/file`, `/import/history`, `/search-history`, `/ai`, `/household`
  and `/about`. The import wizard's first block is exempt: Material's
  stepper pads it 24px a side at Karma's 756px. The walk gained
  `/import/history` and `/search-history`, each in its empty state, and
  `/ai` with no provider set up, to read them; its axe pass and heading run
  now reach those three as well
  ([../emulator-blind-spots.md](../emulator-blind-spots.md)).

## Departures from the issue

- **Two caps, not one.** The issue proposed one width cap. The owner chose a
  reading column for five pages and the shell's width for the rest.
- **The totals answer their own width, not the app's breakpoints.** The issue
  proposed the app's breakpoints; the strip's width is what decides whether
  three cards fit, wherever it stands.
- **The badge keeps its letter-spacing.** The issue offered dropping it as the
  owner's call beside the padding; the padding alone gave the room.
- **A page with a Back button starts its title after the button.** The issue
  asked for one `h1` left edge. On `/ai`, Smart Import and import history
  the title row starts at the shell's edge and the `h1` stands 48px in,
  after the Back button in the header's leading slot.

## Known gaps

- **Import history's cards carry the same `normal` line height.** Their
  avatars meet the same Material rule, and the override is on `/ai` alone.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  one rule in the global sheet sets the token's line height for every
  card title beside an avatar.*
- **Reports' tab bodies and the wizard's stepper padding are left open**, as
  above.
- **What only a browser proves**, in the browser run (journeys 138 to 141 in
  [../e2e.md](../e2e.md)): that both totals hosts keep their width as
  inline-size containers at 600 and 768px; that a Settings panel's body
  pads 12px at 320px; and every default category name in the app's own face,
  PT Sans. The specs measure in Verdana.
- **The name-whole cases pass on the old spacing too.** They exempt a word
  wider than its column, and at 256px the old column exempted the words that
  broke. The column's 112px floor is what fails on the old spacing, and on
  the 8px gaps first built.
- **English at text size 1.3 still breaks nine default names inside a
  word**, each a word wider than the 116px column, which the issue exempts.
- **Nothing gates a new page's frame.** A new page with padding or a cap of
  its own fails only if its spec calls `expectStandsAtShellEdge`, or once
  the emulator walk opens it, and the walk reads an edge at 756px, not a
  cap.
- **The totals' 712px is the strip beside the app's own 8px scrollbar.**
  `::-webkit-scrollbar` sets that width, and a browser that draws a classic
  scrollbar of 15 to 17px instead leaves the strip about 703px in a 768px
  window and from 1024px to about 1033px. The three stand in one column
  there: never two and one, but not the row this record names at those
  widths. An overlay scrollbar takes no width and is not affected.
- **The import history's time-of-day sweep starts at 256px**, 32px under a
  320px phone's card.
- **19 hand-written 640 and 768px media queries** remain elsewhere in
  `src/app/features`, outside the app's breakpoints.
