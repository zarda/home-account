# 202. A model's headings sit under the card's title, every card title and Settings section is a heading, a page opens at h1, and a title or a link looks like the others of its kind

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #557

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../testing.md](../testing.md), [../dashboard.md](../dashboard.md),
[../data.md](../data.md), [../prompts.md](../prompts.md),
[../insights.md](../insights.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md) and
[../e2e.md](../e2e.md).

[0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)
put the dashboard's cards, the budgets, the Data page's sections and
seventeen empty states one level under each page's `h1`, and gave the
sign-in page its `h1`. What it could not settle it listed under its Known
gaps, and #557 took them up with the audit's leftovers on the same screens:
the headings a model writes, which rendered beside the card's own title;
Settings' sections, labelled by spans; sixteen card titles that were no
heading; a page that opened at `h2` and still read as ordered; the Reports
tabs past the first, which no heading run met; and five looks: the sign-in
title's utilities, which lost to Material's card sheet in the app and won
under Karma, two looks for the dashboard's "go to page" links, Budget
Progress's padding, the insights card's eyebrow title, and the Data page's
note, singular in English. This record holds a model's headings under the
card's title, heads every Settings section and every card title, fails a
page that opens below `h1`, runs the heading order on each Reports tab, sets
the sign-in title like every page's title with a gate behind it, and gives
the dashboard's titles and links one look each.

Closes ten gaps of
[0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md):
the first heading of a root judged against the document, the Reports tabs
past the first, the headings a model writes, the Settings outline, the card
titles that are no heading, the sign-in title's utilities, the dashboard's
two link looks, Budget Progress's padding, the insights card's eyebrow title
and the Data page's singular note.

Narrows one more of 0194's: a browser has now shown an unavailable count,
through a page-only wrapper that fails every count request.

Amends 0194: the sign-in title no longer keeps the look the app drew before
it was a heading. Extends the gate of
[0128](0128-a-material-module-a-template-never-uses-fails-the-build.md)
with a fourth rule, and applies
[0145](0145-a-class-found-by-reading-becomes-a-gate.md) (a class found by
reading becomes a gate) and
[0171](0171-second-copies-fold-into-one-copy-of-each-helper.md) (one copy
of each helper).

## Context

**The headings a model writes.** `markdownToHtml` maps `#`, `##` and `###`
to `h1`, `h2` and `h3` wherever it renders, and the summary's prompt asks for
every section on its own `## ` line, so the AI summary's sections landed as
`h2`s beside the card's own `h2` title. The narrative's title was no heading,
so a `#` in its text would have opened a second `h1` on Reports; its prompt
asks for no headings, and nothing held one that came anyway. A raw `<h1>` in
a model's text passes `HEADING_LINE` untouched, and Angular's sanitiser, on
the path for text that looks unsafe, keeps `h1` to `h6`.

**Settings.** Seven sections of the Preferences panel (theme, accessibility,
app lock, reminders, weekly recap, usage statistics and security activity)
were labelled by `span.section-label`, while Security activity's and the
category manager's empty states were `h2`s. The panel's title sits in
Material's `role="button"` header, so no heading named a section, and an
empty state stood alone under the page's `h1`. #557 asked for a decision:
the labels become headings with the empty states under them, or the empty
states stop being headings.

**Card titles.** The AI page's nine cards, each import record, the insight
cards, the narrative, and spending analysis's and monthly comparison's two
cards each kept a bare `mat-card-title`: sixteen titles a reader who moves by
headings did not find. Five stylesheets styled a title by its element, and
twelve spec queries selected it by its element; both stop matching once a
heading carries the title.

**A page that opens at `h2`.** Axe's `heading-order` orders every heading of
the document, since the root of its tree is the document element, and
passes the document's first heading at any level. Karma's page holds no
heading of its own, so a routed page whose `h1` had gone, or become an `h2`,
read as ordered. `page-has-heading-one` asks for an `h1`, but it judges the
whole document and is disabled in the shared options.

**The Reports tabs.** The walkthrough ran its heading check on `/reports`
once, while the first tab showed, and then audited Forecast only in view.
Material detaches an inactive tab's body, so Categories, Monthly, Insights
and Forecast never met `heading-order` on the emulators. 0194 recorded that
as a departure, with journey 124 and the unit outline cases holding the
tabs.

**The welcome.** 0194's second run did not read the welcome's outline again,
since the dialog shows once per account, and no spec held it. About's
*Replay welcome* shows it again to any account.

**The sign-in card.** The built app links the global stylesheet, which
holds the utilities, before the sheets components add as they render, so
Material's `.mat-mdc-card-title`, as heavy as a utility and later, wins
there; Karma links the global sheet last, so the utilities win in every
spec. The title's `text-2xl font-bold mt-4` read 24px / 700 / a 32px line /
16px above in its spec and 22px / 400 / 28px / no margin in the app, while
every other page's `h1` is 24px at 700. Material projects every child of
`mat-card-header` but an avatar, the title and the subtitle after
`.mat-mdc-card-header-text`, so the logo tile the template puts first stood
under the tagline. The subtitle's `mt-2` and the content's
`flex flex-col items-center py-6` lost the same way, and Budget Progress's
header carried a plain `flex`, which Material sets too. Nothing looked for
such a utility.

**The dashboard's looks.** Budget Progress's *Manage* was a Material text
button in `--mat-sys-primary` with a 16px `arrow_forward`, beside two cards
whose *View All* is a plain link in `--color-accent` with an 18px
`chevron_right`, its rules kept as two identical copies. Budget Progress
padded its header 12px 16px 0 and its content 12px all round, with
Tailwind's 12px corner, where the other dashboard cards pad their header
16px 16px 12px (14px 14px 10px at 480px and under) and round at
`--radius-lg`. The AI insights card's title was an eyebrow, 14px, upper case
and spaced, in `--color-primary-text`, and the narrative's title a second
one at 16px, while every other card title reads `--text-lg` at 600 in
`--text-primary`. Capitals do nothing in Japanese or Chinese, so the eyebrow
set the card apart only in English.

**The Data page's note.** One note stands over the list while any count is
unavailable, and each unavailable row takes it as its description; offline,
every count is. The English line was singular, *Count unavailable — this
needs a connection.*, where ja and tc carry no number. No browser had shown
it: the emulators always answer a count.

## Decision

### A model's headings sit under the card's title

`holdHeadingsUnder(html, parent)` in `core/utils/markdown.utils.ts` moves the
headings of a model's text under a heading of level `parent`. The first
becomes `h(parent + 1)`. Each later one keeps its step down from the
shallowest level the text uses, but lands no more than one level under the
heading before it, and none goes past `h6`. A closing tag takes the level of
the heading it closes. Only the tag's name changes: its attributes stay,
`markdown-hN` among them, so a markdown heading keeps the class, and the
look, of the level it was written at.

`AiSummaryComponent.formatMarkdown` and `InsightNarrativeComponent.formatted`
call it with 2 on both render paths, on the final string after
`markdownToHtml` and after the sanitiser alike. The summary's sections read
as `h3`s under the card's `h2`, and a `#` in the narrative as an `h3` under
its title. `markdownToHtml`, `HEADING_LINE` and the prompt's `## ` stay as
they were. `h4` to `h6` join the summary's `.structured-content` heading
rule, so a heading held to those levels keeps a heading's look.

It reads the markup token by token (`MARKUP_TOKEN`), split the way the HTML
tokenizer splits a page's body: a comment ended where the parser ends one, a
bogus comment, a raw-text or RCDATA element with its words up to its own end
tag, `<plaintext>`, and a tag with its quoted attribute values whole. Only a
token the parser makes a heading is held. A heading tag inside a comment, an
attribute value or a textarea's or title's words stays as written, and so
does a heading written as text, in inline code or escaped in a code block.

`markdown.utils.spec.ts`'s `holdHeadingsUnder` cases pin it, among them
*holds headings under a parent level* (`## A` then `### B` reads `h3 A`,
`h4 B`; `### A` then `# B` reads `h3 A`, `h3 B`; a raw `<h1>` reads `h3`),
*caps the deepest at h6, seven headings each a level under the last as far
as HTML goes*, *passes over a comment, a quoted attribute value and the
words of a textarea or title whole, and holds the headings around them* and
*closes a heading at its own end tag, not at one quoted inside an
attribute*. The summary's spec holds *holds the summary's own headings under
the card's title* and *holds the raw headings of text the sanitiser takes
under the card's title*; the narrative's *titles the card as an h2 and holds
the narrative's own headings from h3 down, so a # opens no second h1 on
Reports* and *holds the raw headings of text the sanitiser takes from h3
down*. *sets each held heading in the look of the level it was written at,
in both themes* and the narrative's *sets a held heading in the look of the
level it was written at* hold the looks.

### Each Settings section is headed

The seven labels are `<h2 class="section-label">`, their ids and every
`aria-labelledby` that points at them unchanged. Security activity's empty
state drops `[headingLevel]="2"` and takes its default `h3`, under its
section's `h2`. The category manager's empty state stays an `h2`: under
`/settings?panel=categories` the Preferences panel is shut, Material makes a
shut panel's body `inert` and `visibility: hidden`, and the heading a reader
meets before the manager is the page's `h1`, so an `h3` there would skip.

The labels keep their look. Tailwind's preflight sets `h1` to `h6` to
inherit their size and weight with no margin, and `.section-label` sets
size, weight and colour: 14px at 500 on a 24px line in the app, as the span
read. Each of the seven section specs holds *heads its section as an h2*,
which reads the outline, the label's tag, the name of whatever the id
labels, and the look against its tokens; Security activity's spec holds
*heads the empty state under the section's own h2*. The walkthrough expects
`/settings`' `h2`s to be the seven sections' keys, in the order the panel
shows them.

### Every card title is a heading

The sixteen titles are `<hN mat-card-title>`, one level under what heads
them, as 0194 did for Budget Progress and the Reports cards. On `/ai`,
Gemini, OpenAI (ChatGPT) and Anthropic Claude are `h3`s under the section's
`h2` *Cloud AI Providers*; Provider preferences, Insights, the offline
queue, the category and tag memories and Storage are `h2`s under the page's
`h1`. Each import record, each insight card, the narrative and the two cards
each of spending analysis and monthly comparison are `h2`s. No template in
the app holds a bare `mat-card-title` now: twenty-one card titles in eleven
templates are headings.

The five sheets that styled a title by its element select
`.mat-mdc-card-title` instead, which Material sets on whichever tag carries
the title. With the encapsulation attribute a bare rule weighs (0,2,0) where
it weighed (0,1,1), still above Material's (0,1,0) in either sheet order, so
every title keeps its size, weight and colour. The twelve spec queries
select the class too. `/ai`'s 16px `h2` stays smaller than its 22px `h3`
card titles: the decision is the outline, and no look moves for it.

Each component holds an outline case, red before the change: *titles each
card one level under what heads it: each provider h3 under Cloud AI
Providers, every other card h2 under the page*, *heads each record as an h2,
one level under the page's own heading*, *titles the card as an h2, one
level under the Reports page's own heading*, the narrative's case above, and
*titles both cards as h2, one level under the page's own heading* in
spending analysis and monthly comparison. Each moved sheet holds a look case
that fails if its element rule is left behind, among them *keeps both cards'
titles in the tab's own size and weight on the h2 that carries them, in both
themes* and *keeps its title's own size, weight and line height on the h2
that carries it, in both themes*. These read the title on the `h2` the
template renders, so a rule moved to the `h2` tag would pass them; the
narrative's case below puts a twin of another tag in the title's place. On the emulators, the walkthrough reads
`/reports`' first tab as its `h1` and two `h2` card titles, and the import
history's own smoke spec holds *reads each stored record's file name as an
h2 under the page's h1*.

### A page opens at `h1`

`pageHeadingsOutOfOrder(root)` and `expectPageHeadingsInOrder(root, where)`,
in `core/services/testing/axe.ts`, take `headingsOutOfOrder`'s lines for a
root that stands for a whole page and add one more,
`heading-order: the page opens at hN, not h1`, when the first heading a
reader reaches is not an `h1`. That heading is the first `h1` to `h6` or
`role="heading"` that is drawn, not `visibility: hidden`, and under no
`inert` or `aria-hidden="true"` element, the headings `heading-order` itself
orders; its level is the one a reader hears, `aria-level` over the tag, and
an element whose role names another role is no heading. A root with no
heading gives only the line that says so. The walkthrough's
`expectNoAxeViolations` and the sign-in spec use the page run; a fragment,
such as the wizard's step, keeps `expectHeadingsInOrder`.

`axe.spec.ts` holds *fails a page that opens at h2 with no h1*, *passes a
page that opens at h1*, *keeps the run's own lines for a page that opens at
h1*, *gives only the line that says no heading was found for a page with
none*, *fails a page whose only h1 is hidden, under aria-hidden or inert*,
*passes a page whose h1 is the first heading a reader reaches, a hidden h2
before it*, *passes a page opened by role="heading" at aria-level 1* and
*reads the opening's level as a reader hears it: aria-level over the tag,
and an h1 that takes another role as no heading*. With the page header's
`h1` made an `h2` by hand, thirteen of the walkthrough's page runs failed.

### Each Reports tab meets the heading run

After the first tab's outline, the walkthrough picks Categories, Monthly and
Insights by their tabs, waits until the tab is chosen, its body stands
alone and its spinner has gone (`reportTabShownAlone`), and runs the page's
heading order on each. Monthly is read again on last month, which holds no
row since every seeded row is dated today, so its empty state meets the run
too, and that outline is pinned as the page's `h1` and the empty state's
`h2`. Forecast is read before its first rule, over its empty state, and
again with its chart drawn. On the walkthrough's own seed Insights shows a
young account's getting-started state, and the walkthrough pins its outline
as `['h1 reports.title', 'h2 insights.gettingStartedTitle']`. Monthly's empty
state made an `h3` by hand fails the run on last month.

### The welcome's outline is pinned

`onboarding-dialog.component.spec.ts` holds *heads the welcome h2 and each
pane h3*: it walks the three panes and reads each heading as its tag and the
name a reader hears. The title's text carries the header's icon ligature,
which the icon keeps from a reader with `aria-hidden`, so the case reads the
accessible name, not the text. The pane titles made `h4` by hand turn it
red.

### The sign-in title is set like every page's title

The card's own `mat-card-header .mat-mdc-card-title` rule in
`login.component.scss` sets `--text-2xl`, weight 700, a `2rem` line and a
`1rem` top margin. With the encapsulation attributes it weighs (0,3,1),
above Material's `.mat-mdc-card-title` and preflight's `h1` in either sheet
order, so the app draws the title at 24px / 700 / 32px with 16px above it,
where it drew 22px / 400 / 28px with none. The margin is in `rem`, as `mt-4`
was, so it grows with the account's text size as the page `h1` does. The
`h1` keeps only `text-center`.

`.icon-wrapper` takes `order: -1`, so the logo leads the header's flex
column and stands 16px above the title, the title's own top margin.

The card's other parts lose the utilities that never showed in the app: the
subtitle's `mt-2`, the content's `flex flex-col items-center py-6`, and the
header's four classes, which its own rule already outweighs. The app keeps
the look it drew, and Karma now draws the same. Budget Progress's header
drops a `flex` Material sets.

`login.component.spec.ts` pins it in both sheet orders through
`inTheAppSheetOrder(read)`, which moves Material's card sheet after the
global sheet, found by `.text-center`, runs the read and puts the sheets
back: *draws its title in the app's sheet order as in Karma's, in both
themes*, *keeps its title's look, in both themes*, *draws the logo above its
title*, *sets its title in the size and weight of every page's title, at
text sizes 1 and 1.3, in both sheet orders* (31.2px at 700 at 1.3, beside
the page header's `h1` drawn in the same case) and *draws its subtitle and
content alike in both sheet orders*.

### `material:check` fails a utility Material's own card styles override

A fourth rule in `scripts/check-material-imports.mjs` fails a card part
(`mat-card-title`, `mat-card-subtitle`, `mat-card-header` or
`mat-card-content`, as an element or by its attribute) whose `class` holds a
Tailwind utility that Material's card sheet overrides in the built app: a
utility for a property that a Material rule on that part sets at the same
weight or more, since in the app Material's sheet comes later and wins a
tie. Past the four parts' class names nothing in it is kept by hand. Each
part's selectors and every Material rule on it, with its properties and
weight, are read from the installed `card.mjs`; what a utility sets, and how
heavy its selector is, comes from running the installed `tailwindcss` over
`tailwind.config.js`. A utility marked `!` passes; `sm:` and, under this
config, `dark:` weigh what the bare utility weighs; `hover:` and `first:`
lose only to Material's rules of two classes or more; a utility aimed at the
children or at a pseudo-element sets nothing on the part. The script throws
when `card.mjs` no longer yields a part's selectors or rules.

Run over the tree before the fix, it named four parts: the sign-in header
(`flex`, `pb-4`), its subtitle (`mt-2`), its content (`flex`, `py-6`) and
Budget Progress's header (`flex`). Today it checks 85 card parts, three of
them with a class, and finds none. Its self-test cases for the rule are
*fails a type utility on a mat-card-title*, *fails a padding utility on
mat-card-content*, *fails a colour utility on a mat-card-subtitle, not on a
mat-card-title*, *passes a !-marked utility*, *passes text-center*, *passes
a utility aimed at a pseudo-element*, *reads every string of every styles
array* and *reads each part's properties from card.mjs*.

### Manage looks like View All

`src/theme/_card-link.scss` holds one mixin, `view-all-link`, which writes
`.view-all-link`, its `:hover` and `.view-all-icon`; Budget Progress, Recent
Transactions and Upcoming Bills include it, and the two copies are gone.
*Manage* is `a.view-all-link` with a `chevron_right`, its name
(`budget.manage`) unchanged: `--color-accent`, 14px at 500 on a 21px line, a
40px row as its target, a 2px gap, and an 18px chevron sized by
`font-size: var(--text-lg)` in a box of `1em`, since a type utility would
also bring a line height taller than the font size and drop the glyph low.
Hovered, the link moves a quarter of the way toward the text colour.
`MatButtonModule` leaves Budget Progress, and its `.header-actions` takes the
4px gap before the card menu that the other cards keep. Focused by keys,
*Manage* draws the app's outline, 2px (3px in high contrast) at a 2px offset
in `--color-primary`, at 3:1 or better over what it is drawn on, in each
palette.

Budget Progress's spec holds *gives Manage the look of the other cards' View
All*, *paints Manage in the accent at rest, and a different AA colour
hovered, in both themes* and *sizes Manage's chevron at --text-lg, its box
and line box the same*; the other two cards' specs hold *draws View All in
the dashboard's page-link look: --text-sm at 500, a 40px row, a --text-lg
chevron*.

### Budget Progress is padded and rounded like the other cards

Its own sheet pads the header 16px 16px 12px, and 14px 14px 10px at 480px
and under; the content takes Material's 0 16px 16px, with 14px sides at
480px and under; a `.card` class rounds the corner at `--radius-lg`, where
`!rounded-xl` gave 12px. The rules sit in the sheet rather than in
utilities, which the fourth rule would fail on a card part. *pads its header
and content and rounds its corners as the other dashboard cards do* reads
the 480px rule through `rulesUnder` and `underRule`, since Karma's 756px
window never applies it; the other two cards hold *pads its header 16px 16px
12px, 14px 14px 10px at 480px and under, and rounds its corners at
--radius-lg*.

### The insights titles take every card title's look

The summary's `.title` and the narrative's `.mat-mdc-card-title` read
`--text-lg` at 600, on a line one and a half times the size, with normal
tracking and no capitals, in `--text-primary`. The glyphs keep their
colours, the summary's `--color-primary-text` and the narrative's
`--color-primary`, and the `auto_awesome` glyph, the gradient and the 1px
border still mark both cards as a model's. Both specs hold *sets its title
in the look of every other card's title*; the narrative's holds *keeps its
title's look whatever tag carries it, in both themes*, and the summary's
*paints the title in the primary text and the AI icon in the brand text over
every stop of the gradient, in both themes*. Recent Transactions and
Upcoming Bills hold the side they share: *sets its title in the dashboard's
card-title look: --text-lg at 600, on a line one and a half times its size*.

### The Data page's note reads the same for one count or many

en `data.countUnavailable` reads *Not counted — this needs a connection.*,
its key unchanged; ja and tc already carry no number and stay. The Data
page's spec holds *words one note for every unavailable count* and *reads
one note in the same words for one unavailable count and for every count
offline, in* en, ja and tc.

## What was rejected

- **Empty states that stop being headings**, the other answer #557 offered:
  a `headingLevel` that draws a paragraph would leave no Settings section
  reachable by heading, and the shared empty state would grow a mode.
- **Leaving the sixteen card titles bare**, recorded. Nothing skipped a
  level, but a reader who moves by headings would still not find them.
- **An option on `markdownToHtml`** that maps headings lower. It would hold
  the markdown path only, and `HEADING_LINE`, which passes an `h1` to `h3`
  line through unwrapped, would wrap a mapped `h4` in a paragraph. One pass
  over the final string of both paths holds both.
- **A pattern that matches heading tags**, the first form of the helper. It
  matched a bare `<hN` anywhere, inside a comment, an attribute value or a
  textarea's words; a differential run against parse5 over 200,000 random
  inputs found 37,674 mismatches with it and none with the tokenizer.
- **Asking the summary's prompt for other headings.** The renderer needs the
  `## ` sections the prompt asks for, and a model can still write a raw
  `<h1>`.
- **Turning `page-has-heading-one` on.** It judges the whole document, which
  Karma owns, and scoped to a routed element it does not apply.
- **Keeping the sign-in title at 22px / 400**, dropping only its dead
  utilities, as 0194 chose. It would stay the one page title in the app not
  set at 24px / 700.
- **A sign-in case that reads both sheet orders, instead of a gate rule.** It
  would hold one card; 0145's rule is that a class found by reading becomes
  a gate.
- **A hand-written table from utility to property** in the gate. It would
  drift from Tailwind's config; the rule asks Tailwind instead.
- **Comparing properties without weights.** A `hover:` utility that wins in
  both orders would fail.
- **Both View Alls as `a mat-button`**, or the two looks kept and recorded.
  The plain link already held the 40px target and the contrast cases on two
  cards.
- **A third copy of the View All rules** in Budget Progress's sheet, where
  0171 asks for one copy.
- **Budget Progress's 12px kept as an exception.**
- **The eyebrow kept as the mark of a model's text.** Capitals mark nothing
  in ja or tc, and the glyph, gradient and border already mark it.
- **A plural entry for the note.** The note stands once over the list and is
  each unavailable row's description, so a count in it would misread on a
  row. *Counting needs a connection.* was the other wording offered; *Not
  counted* keeps the sentence's shape, so ja and tc stay as they are.
- **A fresh empty account to read the welcome.** About's replay shows it to
  any account.
- **Stopping the Firestore emulator** to show an unavailable count. Every
  read on the page would fail with it, where the page-only wrapper fails
  only the count requests.

## Consequences

- A reader who moves by headings reaches each Settings section, every card
  title in the app, and a model's sections one level under the card that
  shows them. With the audit's own fix for the Recurring tab (A21 in
  [the audit's ledger](../ui-audit/ledger-2026-11.md)), every card on the
  Budgets page is headed too.
- The walkthrough fails a page that opens below `h1` on every route it
  walks, as the sign-in spec does for `/login`, and runs the heading order on
  every Reports tab, on Monthly with and without data, and on Forecast
  before and after its first rule.
- The sign-in title is drawn larger and bolder in the app, 24px / 700 for
  22px / 400, and the logo stands above it rather than under the tagline.
- `material:check` runs Tailwind through postcss and reads Material's card
  sheet; its `run()` and `selfTest()` are asynchronous. Its self-test went
  from 70 cases to 78 over these commits, and reads 91 today with later
  rules.
- The dashboard has one card-title look, one "go to page" link and one
  padding and corner for its cards; the link's rules live once, in
  `src/theme/_card-link.scss`.
- Over these commits the initial bundle went from 1.18 kB over its warning
  to 796 B over, with `MatButtonModule` gone from Budget Progress.
- The unit run went from 11,335 cases to 11,396 over these commits. On the
  emulators the walkthrough gained `/settings`' `h2`s, `/reports`' first
  outline and the tab runs, and the import history's smoke spec one case,
  eleven in all there.

## What the browser runs found

### The audit, on 21 November 2026

The whole-app audit walked every route on the emulators before any code of
this wave. On these screens it found one thing #557 did not hold: the
sign-in card's logo stood under the tagline, at 375px the title at 268 to
296, *Personal Finance Manager* at 296 to 320 and the 80px logo at 320 to
400 (A73 in [the audit's ledger](../ui-audit/ledger-2026-11.md)). It
confirmed what the survey had read in `card.mjs`, and the logo moved with
the sign-in title. The audit listed Settings' outline, the bare card titles
and the dashboard's link looks as already in #557.

### Run 1, on 25 November 2026

On the emulators only, served from this branch's checkout on port 4300 with
the bundle naming `demo-home-account` alone, as Alex, signed in by a session
record written into the page, and signed out for the sign-in page. The pane
was hidden, so every reading followed a flush and finished animations. Pages
were read at the pane's 1024 × 768, and at 320 × 568 and 375 × 812 by its
emulation, each followed by a full load at that size; light, and dark where
said; in English, and in Japanese and Traditional Chinese for the Data
page's note. Journey 128 ([../e2e.md](../e2e.md)) holds this record's part.
Two outlines were read each time: journey 124's, and a reader's, which also
leaves out what is `visibility: hidden` or under `inert`. They differ only
where a shut expansion panel holds a heading: Material leaves its body laid
out, hidden and inert, and journey 124's script counts it.

- **`/settings`.** With Preferences open, `H1 Settings` and the seven `H2`s,
  *Theme* to *Recent Sign-In Activity*, in order, each
  `h2.section-label` with its id, at 14px / 500 / 24px in
  `rgb(55, 65, 81)`, the look the span had. Security activity listed three
  sign-ins, so its empty state did not draw.
- **`/settings?panel=categories`.** The reader's outline was `H1 Settings`
  alone: the seven `h2`s stood in the shut Preferences panel, hidden and
  inert, and journey 124's script listed them after the `h1`. Nothing
  skipped. The category manager listed Alex's categories, so its empty
  state did not draw.
- **`/ai`.** `H1 AI Processing`, `H2 Cloud AI Providers`, the three
  provider `H3`s, then `H2` *AI Insights*, *Offline Queue*, *Remembered
  categories*, *Remembered tags* and *Storage*: the card titles at 22px /
  400, the section's `h2` at 16px / 600. No provider was set, so the
  Provider preferences card did not draw.
- **`/import/history`.** The `h1` and three records at `h2`, 22px / 400 in
  `rgb(17, 24, 39)`, breaking anywhere: the moved rule held.
- **Reports' five tabs, by real clicks.** Each read in order. Categories
  read its three card titles at `h2` and *No countries recorded yet* at
  `h3`; Monthly its two titles at `h2`, 18px / 600; Spending Patterns four
  insight cards and the recurring list at `h2` over the list's `h3`; Forecast,
  with Alex's rules, the `h1` alone over its drawn projection.
- **The welcome, from About's replay.** On each of the three panes,
  `H2 Welcome to Home Account` over the pane's `H3`; journey 124's script
  reads the title with its icon's ligature, which the name leaves out.
- **`/login`, signed out**, at 1024 in light and at 320 in dark and light:
  the outline `['H1 Home Account']`; the `h1` at 24px / 700 / 32px with 16px
  above it, where the dashboard's page title read 24px / 700; the logo at 33
  to 113 over the title at 129 to 161, 16px apart; the subtitle flush under
  the title with no margin; the content a block with 16px sides; no
  sideways scroll. Those are the app-order values the unit cases pin.
- **The dashboard at 320, 375 and 1024px, in both themes.** *Manage* and
  both *View All*s read one computed look at every size and theme, in
  `rgb(79, 70, 229)` light and `rgb(129, 140, 248)` dark, at 5.67:1 and
  5.75:1, each with an 18px `chevron_right`. Budget Progress, Recent
  Transactions and Upcoming Bills each rounded at 16px, padded their headers
  16px 16px 12px at 1024 and 14px 14px 10px at 320 and 375, and set their
  titles at 18px / 600 / 27px. Budget Progress's content read 0 16px 16px,
  and 0 14px 16px on the phones. In the 1024 rail both links dropped below
  their titles, and a budget's header row stood 177.3px wide, 8px narrower
  than a 12px side gave, with nothing overflowing.
- **The Data page's note**, diagnostic-grade. A page-only wrapper on
  `XMLHttpRequest.prototype.open`, laid as journey 83's is, sent every
  `:runAggregationQuery` to a closed port, and the page's own `loadCounts()`
  ran again. Thirteen counts showed their dash, hidden from a reader, and
  each of their links was described by the note, *Not counted — this needs
  a connection.*; *API keys*, which is not counted, had neither. Switched
  through the account's preferences with no reload, ja and tc read their
  catalogs' lines over the same thirteen rows. A reload dropped the wrapper.

**Met: D128-1, two pairs of insight headings that read alike.** On Spending
Patterns the portfolio card and the recurring list both read *Recurring
payments*, and two trend cards both read *Falling*; what tells them apart is
in their bodies. It needs words for each card's heading in three languages,
which is above the audit's size limit, and it is drafted to file as F28 in
[the audit's ledger](../ui-audit/ledger-2026-11.md). It stays under Known
gaps.

**Found: D128-2, the note read as the subtitle's second line.** The note
stood flush under the page's subtitle, the subtitle's foot at 165 and the
note at 165 to 186, in the same size and nearly the same grey
(`rgb(75, 85, 99)` against `rgb(55, 65, 81)`), so the line about the list
read as part of the page's description. No case failed on it; it was a look
the run judged. Fixed by `fix: the count note stands apart from the page's
subtitle` (913ce7a8) and `test: the count note is spaced from the subtitle
as the list is from the note` (8105cc3b), whose case *sets the count note
apart from the page's subtitle, as far below it as the list is below the
note* read 0px above the note against 12px below it before the fix. Read
again the same day behind the same wrapper, in English: the subtitle at 144
to 165, the note at 177 to 198 and the list from 210, 12px each side.

**Journey 124, driven again.** Its steps whose triggers these commits
touched were read on the same run; for `/settings`, `/ai`,
`/import/history`, Reports and the welcome, journey 128's readings stood in
for them. `/dashboard`, `/budgets` in its three tabs, `/data`, `/household`,
`/import/file` and `/search-history` read in order as Alex; an account with
no data read the welcome at `h2` and `h3`, the dashboard cards' empty states
at `h3` under their titles and every other page's first empty state at `h2`
under its `h1`; and at 375px in dark every walked page read in order with no
sideways scroll, `/settings` with its `h1` and seven `h2`s. Journey 124's
written figures for the sign-in title, 22px / 400 / 28px, are the ones
6b3cc2d6 replaced.

The device runs on the iPhone simulator, D1 to D4 in [../e2e.md](../e2e.md),
read nothing this record owns.

### Run 2, on 28 November 2026

The same venue, at `e34a7112`: journey 128 from 22:23 to 22:35 UTC on 27
November, the pane reported hidden while its page read `visible`, so its
nine shots are diagnostic-grade, and step 9, as the journey says.

- **Steps 1 to 6 and 8, as written.** The outlines of Settings, the
  categories, `/ai`, Import History, Reports' five tabs and the welcome;
  *Manage* and both *View All* identical at 320, 375 and 1024 in both
  themes, and Budget Progress padded like its neighbours.
- **Step 9.** The note read *Not counted — this needs a connection.*,
  *件数を取得できません — 接続が必要です。* and *無法取得數量 — 需要連線。*,
  each describing the 13 counted rows; the subtitle at 144 to 165, the note
  at 177 to 198 and the list from 210.
- **Step 7, the sign-in page.** The title in every page title's size and
  weight, `24px` and `700`, one line at 320, the logo 16px clear above it,
  the subtitle flush under it, a 400 by 347 card at 1024 and no sideways
  scroll. Its script returned `324, 340` at 1024 × 768 and `216, 232` at 320
  × 568 where the clause gives `113, 129`: those are measured from the card's
  top, which stood at 210.5 and 102.5, and read exactly so at every size.
  The step's script now measures from `.login-card`.

Journey 124's outlines, driven again: Alex's pages in order, the Recurring
tab's rules now at `H2` (`a25b03dc`), where the first run read `H1 Budget`
alone; the empty account's, every first empty state under its page's `h1`;
and at 375 in dark, each walked page in order with no sideways scroll.

**The category manager's kind toggle** (journey 125). Its first choice read
`common.totalExpenses`, *Total Expenses*, *総支出* and *總支出*, beside
*Income*, where the group picks which kind of category is listed, and the
transaction form's and the recurring rule's Type groups read *Expense* and
*Income*. Fixed by `caebabef`, pinned by `e9419f11` and `157f385c`, and the
icon-labels gate's self-test quoting it by `0f709001`. Driven again at
`85f9a75d`, the language switched by real clicks on Settings' own select:
*Expense* and *Income*, *支出* and *収入*, *支出* and *收入*, the group still a
`radiogroup` named *Category type*, *カテゴリの種類* and *類別類型*. At 320 by
568 and text size 1 its box is 240 wide in every language; in en its
segments take 246 of the 238 inside it, *Income*'s segment running to
282.7 past the edge at 275 while its words end at 270.7, whole with either
choice; in ja and tc 207 of 238. P2 passed in all three. Reports' *Category
Breakdown* pair still reads *Total Expenses* and *Income*, 274.8 wide in a
232 card.

**Found:** one defect, fixed and read again (above). Three readings beside
this record's clauses are the ledger's: Spending Patterns' two pairs of
`H2`s that read alike
([F28](../ui-audit/ledger-2026-11.md#f28-two-pairs-of-insight-headings-read-alike));
`/ai`'s `h1`, *AI Processing*, at 24px, 600 and a 36px line in
`rgb(26, 27, 34)`, where the other titles read 24px, 700 and
`rgb(17, 24, 39)`, A97 holding its weight and not its colour; and `/ai`'s
card titles at 22px, 400 and a line height of `normal`, where Material's card
title draws 22px, 400 and 28px in the app, as *The sign-in card* above reads
it; nothing in the source was found to set `normal`. The last two are added
to
[F3](../ui-audit/ledger-2026-11.md#f3-pages-pad-inside-the-shells-padding-and-cap-their-own-width-so-their-content-is-narrower-and-lands-differently-on-each-route).

## Departures from the issue

- **The sign-in title's look moves in the app.** #557 named the utilities
  that lost; the fix sets the title like every page's title, a visible
  change that amends 0194's choice to keep the look. The logo moving above
  it is no item of #557: the survey read it in `card.mjs` and the audit
  confirmed it.
- **The gate goes past "has not been looked for".** It holds every card part
  at every `material:check`, not one reading of the templates, and it asks
  Tailwind and Material's installed sheet rather than a table, comparing
  weights as well as properties. The fix landed before the gate, so each
  commit passes the gate alone.
- **More than the gate's hits left the sign-in card**: the header's
  `flex-col` and `items-center`, which its own rule outweighs, and the
  content's `flex-col` and `items-center`, which a block box ignores.
- **Budget Progress moved further than its padding.** Its corner went from
  12px to 16px, its header actions took a 4px gap, since without the
  button's padding the card menu stood flush against the chevron and its
  48px touch span reached over *Manage*, and at 480px and under its content
  takes 14px sides, as its header does. b4006eec's body, written before that
  last change, says the content takes Material's 16px sides, which holds
  above 480px only.
- **The other cards' side is pinned too.** Recent Transactions and Upcoming
  Bills gained cases for their View All, their padding and corner, and their
  title's type, the figures Budget Progress and the insights titles now
  share; each was green on arrival and red under a mutation run once by hand.
- **A raw `h4` to `h6` in a model's text changes look.** Held to `h3` or
  deeper, it joins the summary's heading rule: weight 600, 16px above and 8px
  below, a 1.4 line, in `--text-primary`, where it read 400, no margin, a 1.6
  line and `--text-secondary`. A raw `h1` to `h3` reads as it did.
- **The tab runs are page runs**, through `expectPageHeadingsInOrder`, and
  Monthly is read a second time on last month. The mutation first named for
  the tab runs, Monthly's empty state made an `h3`, reaches the walkthrough
  only through that read, since every seeded row is dated today.
- **The Data page's note gained room above it.** D128-2 was a look the run
  judged rather than a failure the issue names.

## Things that only became apparent while building

- **Axe orders the whole document, and Karma's document has no heading.**
  `heading-order`'s tree is rooted at the document element and passes its
  first heading at any level, so any root that opened below `h1` read as
  ordered; and it orders only the headings a screen reader reaches, so the
  page run had to choose its opening the same way, by visibility, `inert`,
  `aria-hidden`, role and `aria-level`.
- **The sanitiser in a spy never reaches the binding.** `[innerHTML]` goes
  through Angular core's own sanitiser, and `@angular/platform-browser`
  22.1.4 does not link it to `DomSanitizer`, so a case that spied
  `DomSanitizer` proved nothing about the page. The summary's sanitiser case
  is backed by the real implementation.
- **`markdownToHtml` has no code fences.** A `## ` line between fences is a
  heading, an `h2` before this record and an `h3` now.
- **Material draws the sign-in logo after the title block.** The header's
  catch-all slot comes after `.mat-mdc-card-header-text`, so the tile the
  template puts first had its foot 132px below the title's top in the app's
  order and 144px below it in Karma's, before `order: -1`.
- **An element rule stops at a heading's tag.** With the templates changed
  and the rules not yet moved, the titles of the insight card, the narrative,
  spending analysis and monthly comparison read Material's 22px / 400, and
  the import history's lost their `overflow-wrap`, so its overflow case read
  725px against 294.
- **A shut expansion panel is still laid out.** Its body is
  `visibility: hidden` and `inert`, so `checkVisibility()` with no options
  passes it and journey 124's outline script lists its headings;
  `checkVisibility({ visibilityProperty: true })` and an `inert` test leave
  them out, as a reader does.
- **The walkthrough's Monthly tab never drew its empty state.** Every seeded
  row is dated today, so This Month always holds data; only a period with no
  row reaches the empty state.
- **The welcome's title text is not its name.** It carries the icon's
  ligature, *celebration*, which a reader never hears, so its outline is read
  by accessible name.
- **`card.mjs` holds more than one string per `styles` array.** The gate's
  first reader dropped the second array's second string; *reads every string
  of every styles array* holds it.
- **Tailwind's variants differ in weight.** Under this config `sm:` and
  `dark:` keep one class, while `hover:` and `first:` add a pseudo-class and
  so beat Material's one-class rules; a weightless check would have failed
  utilities that win in both orders.
- **The sign-in card slides in under keyframes that no-motion does not
  stop.** Its 30px `translateY` makes absolute positions differ from run to
  run, so the card's cases measure boxes from the card's corner.
- **A rail's budget row is 8px narrower.** With 16px sides in place of 12px,
  each budget's header row in the 1024px rail is 177.3px wide where 12px
  sides gave 185.3px; the rail's spec constant went from 204 to 212, and
  nothing overflows.

## Known gaps

### Headings

- **Two pairs of insight headings read alike.** On Spending Patterns the
  portfolio card and the recurring list are both *Recurring payments*
  (`insights.recurringPortfolioTitle` equals `recurringListTitle` in all
  three catalogs), and two trend cards are both *Falling*. Words for what
  each heading is about, in three languages, would close it; F28 in
  [the audit's ledger](../ui-audit/ledger-2026-11.md) drafts it.
  *Closed by
  [0223](0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md):
  a card's heading joins its title to what it is about, a recurring
  payment's card carries its merchant, and the list is titled *All
  recurring payments*.*
- **An import record's heading can read in English.** A record made from
  several images is named in English when it is written: *3 images* by the
  camera capture, and the same words with the first file's name after them
  by the import service. Its `h2` reads so under ja and tc too. A stored
  image count and a catalog key, with a decision for the records already
  stored, would close it.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  a new record stores the count and its heading words it from the
  catalog; a record already stored reads as stored.*
- **Two Settings panels have no heading of their own.** The Dashboard
  layout's and the Categories panel's bodies follow Security activity's `h2`
  in the outline; Material's `role="region"` on a panel body softens it.
  Which words head them, and at what level, is not decided.
- **The summary's Financial Tip label and the narrative's note are no
  headings**, and follow the model's `h3`s. Whether the label is a heading,
  and what sets the narrative's note apart from the model's text, are not
  decided.
- **A `## ` line between code fences is a heading**, since `markdownToHtml`
  reads no fences.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  the lines between two fences are kept as code.*
- **`holdHeadingsUnder` follows neither SVG nor MathML content, nor a
  select's own insertion rules.** Its JSDoc says so.
- **The walkthrough reads Insights only in its getting-started state.** On
  the walkthrough's own seed no insight card draws, and the narrative draws
  on no seed without a provider, so neither title meets a page run there;
  their unit outline cases hold both, and journey 128 reads the cards.
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  a case of its own draws an insight card and the narrative on the routed
  page, over a stand-in for the provider, and reads its outline and axe. The
  walkthrough itself is as it was.*

### Looks and the gate

- **The fourth rule cannot see** a class bound in code (`[class]`,
  `[class.x]`, `[ngClass]`, an interpolation inside `class`), a class of the
  global sheet's own that Tailwind does not make, or a utility that loses to
  the component's own sheet, which loses in both orders and so shows in
  specs. A Material rule counts for a part wherever it stands, so a rule that
  holds only beside an avatar counts everywhere. `mat-card` itself is not one
  of the four parts.
- **Only the sign-in spec reads the app's sheet order.**
  `inTheAppSheetOrder` lives in `login.component.spec.ts`; the dashboard
  cards' look cases run in Karma's order and rest on every moved rule
  outweighing Material's. Journey 128 read those cards in the app.
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  the dashboard cards' look cases read under `withAppCascade`.*
- **A card's forced-colours outline keeps Material's corner.** Material's
  `.mat-mdc-card::after` takes its own corner token, not `--radius-lg`; it
  was neither measured nor changed.
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  it is read in real forced colours, and one rule rounds it as the card is
  rounded.*

### What no browser has read

- **A model's held headings and the insights titles' new look.** Neither
  card draws without a configured provider, and no key is typed into a run.
  The larger titles at 320px in ja and tc, beside the cards' controls, were
  not measured either. The unit outline, look and contrast cases hold them.
- **Settings' two empty states.** Security activity's as an `h3` under its
  `h2`, and the category manager's as an `h2` under
  `/settings?panel=categories`, did not draw: Alex had sign-ins and
  categories, and emptying either is a write the run did not make. Their
  specs hold them.
- **An unavailable count as a reader meets one.** Journey 128 showed the
  note only behind a page-only wrapper that fails every count request; one
  unavailable count beside ready ones, and a real lost connection, have not
  been shown, and the spacing was read again in English only. The Data
  page's unit cases hold one count and every count, in en, ja and tc.
- **What a screen reader says on reaching a section by heading.** The runs
  read the outline, not a listener's ear.
- **The category manager's renamed pair at 320 and text size 1.3.** Not read
  after `caebabef`. By A59's own two figures only the words grow at 1.3, by
  0.3 of their width, so the new words would take about 276 of the 238: an
  estimate, which would leave it one of
  [F20](../ui-audit/ledger-2026-11.md#f20-on-a-320px-phone-the-bottom-bar-and-the-toggle-groups-outgrow-their-rows)'s
  groups. At text size 1, en's 7.7px overrun lies inside the 8px classic
  scrollbar the pane's emulation draws, where a phone's takes no width; only
  the as-drawn figure was read.
