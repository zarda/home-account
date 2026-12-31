# Accessibility

What the app guarantees to assistive technology, and where each guarantee is
enforced. This is a young document: it covers the rules that exist rather than
a full audit, and the gaps at the end are real.

## The active route is announced

The link for the page you are on carries `aria-current="page"` in **both**
navigation surfaces, and no other link does
(see [ADR 0055](ADR/0055-the-active-route-is-announced-not-only-coloured.md)).

Before this, the active route existed only as a CSS class: eight links
announced identically, and the current page was information sighted users had
and nobody else did.

The attribute is driven by the same activation `RouterLinkActive` already
tracks for the class, so there is no second source of truth and nothing to keep
in sync.

**The mechanism depends on the host element:**

| Host | Input | Why |
|---|---|---|
| Plain anchor (`bottom-nav`) | `ariaCurrentWhenActive="page"` | `RouterLinkActive`'s own input |
| `a mat-list-item` (`sidebar`) | `[activated]="rla.isActive"` | `MatListItem` host-binds `attr.aria-current`, and a host binding overwrites whatever the template sets on that element |

Do not reach for `[attr.aria-current]` on a `mat-list-item`. It reads as though
it works and it does not — the host binding wins. `[activated]` is also what
gets Material's own forced-colors marker for the row.

`MatListItem` answers `'page'` only when the host is an **anchor**. On a
non-anchor list item, `[activated]` gives the visual treatment and no attribute
at all.

**Each surface is a named landmark.** The sidebar's `nav` is *Main*
(`nav.landmarkMain`) and the bottom nav's is *Quick access*
(`nav.landmarkQuick`). A phone has both, the bottom nav on screen and the
sidebar in its drawer, and unnamed, each was announced only as *navigation*,
so a landmark list could not tell one from the other. The names are short
because a screen reader says *navigation* after them. The sidebar builds its
name with a `computed` over `TranslationService.t`, as it does its link
labels, and the bottom nav uses the translate pipe
([ADR 0165](ADR/0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md)).

**The phone drawer opens with focus on the current page's link, or on no
link.** The drawer is a focus trap that captures focus as it opens, and it
used to put it on its first link, *Dashboard*, whatever the page: on
`/import/file`, which no link owns, the row drew Material's focused tint
and read as the page's own. In the drawer (`inDrawer`, which the docked
sidebar does not set) the link the page is under carries
`cdkFocusInitial`; on a page no link owns the `nav` itself does, with
`tabindex="-1"`, so focus rests on the landmark, the first Tab reaches
*Dashboard*, and no row is tinted. The nav draws its outline 2px inside
the drawer when a keyboard opened it. Which link is current is read from
the router's `isActive` as the sidebar is first drawn, with the match
`routerLinkActive` makes for each link, since `routerLinkActive` answers
after the trap has looked; the mark and `aria-current` stay
`routerLinkActive`'s. Escape still returns focus to the menu button. The
rows' hover look stands only under a pointer that hovers
(`@media (hover: hover)`), and Material's own hover layer is zeroed where
none does, so a tap that opens the drawer under the finger tints nothing
([ADR 0263](ADR/0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md)).
`sidebar.component.spec.ts` holds it under *where the drawer's first focus
goes (#605)* and *its hover looks (#605)*, and `main-layout.component.spec.ts` with the
real header and sidebar.

## Arriving at a page says its name and focuses its heading

A move to another page used to change what was drawn and nothing else:
focus stayed on the link that was pressed, or fell to the document when that
link went with the old page, and a screen reader heard nothing of the page it
was now on (the audit's row A50 and its draft
[F10](ui-audit/ledger-2026-11.md#f10-every-page-is-titled-homeaccount-and-a-route-change-says-nothing)).
Now an arrival does three things
([ADR 0219](ADR/0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md)):

- **The tab's title names the page**, as `<page> · <app's name>` in the
  reader's language (*Budgets · Home Account*, *予算 · 家計簿*), and follows a
  language switch without a navigation. A route's `title` is its page's `h1`
  key, so the title, the announcement and the heading say one name (`/ai` is
  *AI Processing*, `/import/file` is *Smart Import*; [routes.md](routes.md)).
- **The page's name is announced once**, politely and queued
  (`PageArrivalService`, through `AnnouncerService`), so a page that says its
  own line on arrival with `'replace'` does not drop it: on `/transactions`
  the name comes first and the count after it.
- **Focus goes to the page's heading** once the page has rendered, through
  `focusWhenRendered`. `app-page-header` draws the `h1` with `tabindex="-1"`,
  so script can focus it and Tab never stops on it; it shows the app's
  ordinary `:focus-visible` ring, and the next Tab goes on into the page.
  The ring is drawn round the heading's own box, which ends with the
  title's last word, or with the count on Transactions, and not with a
  wider subtitle or line under it ([layout.md](layout.md#the-page-title),
  [ADR 0238](ADR/0238-a-page-headers-text-takes-its-rows-free-width-and-its-title-keeps-its-own.md)).

An arrival is a navigation that ends on a different titled route from the one
before. The app's first page, a change of query alone, `/household` to one of
its households, and a navigation a guard refuses are none: they say nothing
and move no focus.

**What does not move focus.** `/login` and `/lock` are announced, and keep
the focus they place themselves: the lock screen hands focus to its PIN field,
which a focused heading would take away on every relock, and sign-in's `h1` is
the app's name, not *Sign in*, so no heading is focused there. Focus stays
where it is while a dialog is open or focus is inside the overlay container,
as on the first sign-in, whose welcome opens in the same tick as the arrival.
A dialog that is closing as the page renders is not one that stays: a
control inside it closed it and started the move, as Smart Search's *See
all* does, and with motion on its exit is still playing when the page
arrives. Material gives focus back to the dialog's opener when that exit
ends, which left the reader on the header's Smart Search button. When every
open dialog is closing, the hand-off waits until all have closed
(`MatDialog.afterAllClosed`) and focuses the heading on the next render,
after Material's return of focus, so the heading keeps it. The wait is
given up when a dialog opens meanwhile, and the heading is left alone when
by then a newer arrival has taken over, the page has claimed the arrival, a
dialog is open, or focus rests in the overlay container. One dialog closing
over another that stays open moves nothing. The name is still said once, as
the page arrives. The camera's and the transaction form's hand-offs to
`/import/file` and Smart Search's *apply filters* close a dialog and move
the same way, and take the same wait
([ADR 0255](ADR/0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md)).
A page that lands on one of its own sections claims the arrival
(`PageArrivalService.claim()`), and the service then says the name and leaves
focus to the page: a data hub row's `?section=` link
([data.md](data.md#links-land-on-the-section-not-the-page)) and the
dashboard's `?bill=` ([dashboard.md](dashboard.md)). A claim is read once the
page has rendered and is spent with that arrival.

`/ai`'s section landing comes late, after its keys have loaded or failed
to, and a slow read leaves the reader time to start using the page. So it
yields to them: `landOnSection` is called with `onlyIfDropped` and the
page's own `h1` as `from`, and it moves focus only from where the arrival
left it, on the document or that heading, and scrolls only when it moves
focus. Focus the reader has placed on a control stays there, with the page
where it was read
([routes.md](routes.md#section),
[ADR 0255](ADR/0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md)).

Some screen readers say the name twice, once from the announcement and once
from the focused heading. Both were chosen, and ADR 0219 records it.

Pinned in `page-arrival.service.spec.ts` (*an arrival at another page*, *a
navigation that is no arrival*, *a page that claims the arrival*, *focus
that stays where it is* and *an arrival a closing dialog started*), in
`ai-settings-page.component.spec.ts` (*leaves focus the reader placed on a
control, and the page unscrolled, when ?section=…'s keys answer late* and
*lands on ?section=… from the page's own heading, where the reader has
placed nothing*, for each section), in `page-header.component.spec.ts` (the
heading's `tabindex`), in `app-lock.component.spec.ts` (the real lock screen
at `/lock` keeps its PIN field focused) and against the emulators in
`routes-arrival.smoke.spec.ts`, which presses *See all* with motion on
([testing.md](testing.md)). The browser run
of 2026-12-07 read every page's title, announcement and focused heading in
English, every page's title in Japanese and Traditional Chinese, and the
heading's ring in both palettes and under high contrast (journey 149 in
[e2e.md](e2e.md)).

## Active state is never conveyed by colour alone

Both navigation surfaces originally expressed "active" as colour plus a font
weight. Forced colors replaces author colours with system ones, so those cues
collapse and only the weight is left.

Every colour-built active treatment carries a `forced-colors` counterpart that
survives the mode — an outline or border, not a heavier font:

- `sidebar.component.scss` — an outline on `.nav-item.active`, alongside the
  trailing dash Material draws for an activated anchor.
- `bottom-nav.component.scss` — an outline on the active item's `.icon-pill`.

These are the first `forced-colors` blocks in `src/`. Nothing checks that a new
one appears when a new colour-only active treatment does.

A toggle group's checked segment carries a tick beside its words, which says
which segment is checked without colour. In a narrow row the shared rule
(`src/theme/_toggle-row.scss`, [layout.md](layout.md#a-toggle-group-in-a-narrow-row))
drops the tick to give the words room, so it sets the checked segment's
words at weight 600 instead, where Material sets every segment's at 500;
colour alone would otherwise be left. In forced colours Material still draws
its own band on the checked segment, the bottom border of its focus overlay,
and the tick's absence does not take it away
([ADR 0213](ADR/0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)). Each of the four groups that take the
rule holds the weight in its spec; `focus-indicator.forced-colors.spec.ts`,
*a toggle group in a narrow row, in forced colours*, holds the band in a
local run. Weight is the only cue added there, and it stays so: the four
states that showed by colour alone now carry a tick or a filled glyph (*A
state shows without its colour*), and the narrow rows keep weight 600 and,
in forced colours, Material's band, a property other than colour
([ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)).

## A state shows without its colour

Four states were once told from their neighbours by a colour alone; each now
carries a shape that says so, in every palette, and each mark was read in
forced colours against the surface painted under it ([ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)):

- **A pinned answer's pin is the filled glyph, an unpinned one's the
  outlined**, on `/search-history` and in the Smart Search dialog's *Past
  answers*. The `mat-icon` takes `[fontSet]="record.pinned ? '' :
  'material-icons-outlined'"`, the outlined icon font the app already ships
  (`src/theme/_fonts.scss`); the ligature stays `push_pin`, and the button's
  name, `aria-pressed` and colour are as they were
  ([smart-search.md](smart-search.md)).
- **A chosen month leads with a tick.** On the insights' snapshot timeline
  the chosen `.month-chip` holds a `mat-icon` *check* before its month,
  hidden from assistive technology, so the chip's name stays the month and
  `aria-pressed` still says the state. The tick is sized by the type scale
  (`--text-base` in a `1em` box), and every chip is at least 40px tall
  ([insights.md](insights.md)).
- **A chosen period shows Material's tick at every width.** The period
  selector no longer sets `hideSingleSelectionIndicator`, so the chosen
  segment carries Material's selection tick and is 30px wider than it is
  unchosen. The strip keeps it in view by setting its own `scrollLeft`,
  never `scrollIntoView`, after a choice, on arrival and, through one
  `ResizeObserver`, after any later change of the strip's, the group's or a
  segment's box; on a 320px phone the strip scrolls sideways
  ([layout.md](layout.md)).
- **A saved row is marked by a ringed tick in its top-start corner** for the
  two seconds it is marked, with motion on or off: a check mark in text
  presentation (`'\2713\FE0E' / ''`, silent to a screen reader where the
  engine takes generated content's alternative text; elsewhere the glyph
  alone, `'\2713\FE0E'`, drawn all the same and not silenced) on a disc
  of `--surface-card`, ringed 1px in `--text-primary`, `0.875rem` across. It
  stands on `app-transaction-row.row-highlight::after` in the phone list and
  on `tr.row-highlight > td:first-child::after` in the table, is placed
  absolutely in logical properties, moves no box, and leaves select mode's
  bar, the row's `::before`, in place. A hovered row has none. Under reduced
  motion the row keeps its still tint as well. The mark stands at
  `z-index: 2`, over the chosen row's edge at 1, and the sticky select bar
  (`.select-bar.selecting`) at 3, so the mark of a row scrolled under that
  bar passes beneath it
  ([ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md)).

What forced colours keep: the two pins differ by face and font-set class
(the system gives both one colour); the chosen chip's tick and the chosen
period's tick are drawn in a colour other than their element's painted fill;
the saved row's ring and glyph stand in a colour other than the disc's fill,
the ring also off the surface under the row. The narrow toggle rows of
*Active state is never conveyed by colour alone* keep weight 600 and
Material's band, and carry no tick.

Held in `search-answer-history.component.spec.ts` and
`ai-search-dialog.component.spec.ts` (the computed `font-family` and
font-set class in the four palettes, since Karma serves no fonts, and a
press swapping the face with `aria-pressed`), `snapshot-timeline.component.spec.ts`
(the tick, its silence, a 40px chip at text sizes 1 and 1.3),
`period-selector.component.spec.ts` and `period-selector.overflow.spec.ts`
(the tick in the four palettes, whole words, the chosen segment inside the
scroller after a choice, on arrival and after a resize, with motion on),
`transaction-list.component.spec.ts` (the ringed tick in the list and the
table, its silence, the row's unmoved box, and *lies under the sticky
select bar when its row is scrolled beneath it: one stacking context, the
bar above*), and in forced colours by
`src/app/state-cues.forced-colors.spec.ts` (*Forced colours are rendered in
a local run*).

## A chart reads as text

Each of the app's four canvases, Forecast's, Spending Analysis's trend,
Monthly Comparison's bars and the dashboard's spending donut, has
`role="img"` and a name: Forecast's from `reports.forecast` as an
`aria-label`, since its card has no heading, and the other three from their
card's heading through `aria-labelledby`. Monthly Comparison's canvas is
described by its *Monthly Details* table's heading as well
([ADR 0249](ADR/0249-a-chart-has-a-name-a-table-of-its-points-and-a-second-cue-for-each-series.md)).

**Two charts open as a table.** Under Forecast's chart and Spending
Analysis's trend stands `app-chart-data-table`
(`shared/components/chart-data-table/`): a text button, *Show as table*,
that opens a real `<table>` and turns to *Hide table*
(`common.showAsTable`, `common.hideTable`). It is closed at first, with no
table in the tree. Its words alone say its state: it carries no
`aria-expanded`, which beside words that turn was read as *Hide table,
expanded*, the state said twice
([ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md)).
It carries `aria-controls` only while the table exists, and focus stays on
it either way. The table has the
chart's name as its caption, a `scope="col"` header per column and a
`scope="row"` header per point, and a value the series lacks is an empty
cell, neither a dash nor a zero. It stands in a scroller at most `20rem`
tall that scrolls both ways, a scroll region which is a tab stop only while
it overflows (*A region that scrolls takes focus, a name and its keys*).
The region has a name of its own, the chart's name and that it is a table
that scrolls (`common.tableScrollArea`: *Cash-flow Forecast, scrollable
table*, *…、スクロールできる表*, *…，可捲動的表格*), held in a `hidden`
element beside the scroller that `aria-labelledby` points at: named by the
caption as the table is, a screen reader that entered a long table's region
said the one name twice. The column heads stay at the top of the scroller
while the rows scroll under them, on the card's own ground and with their
line; the table's borders are separate ones with no spacing, since a
collapsed border scrolls away from a cell held in place
([ADR 0313](ADR/0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md)). Forecast's rows are its points, up to 200, headed by
the axis's own dates, with the actuals to date and the projection in the
reader's currency ([forecast.md](forecast.md)); Spending Analysis's are its
days or months, headed *Date* or *Month* (`common.month`), with income,
total expenses and, where the chart draws it, the savings rate. Each
rebuilds from the same computed state the chart reads, so a horizon or a
granularity change reaches both, and a change of language while a table is
open turns its button, its caption, its region's name and its heads and
keeps its rows. The rows are built only while the table is open: the
component hands the table one empty list while it is closed. A point's
tooltip prints the money figure its table cell prints, both through
`CurrencyService.formatCurrency`, so a reader of the table and a reader of
the chart are given one figure; Monthly Comparison's bars of this year
print *Monthly Details*' figure the same way, and its bars of last year,
which the table gives only as a percent of change, go through the same
format. A table left open is open again when its chart leaves for a failed
state and a *Retry* draws it, since the chart's component keeps the state
([ADR 0302](ADR/0302-a-charts-tooltip-prints-its-tables-figure.md);
[ADR 0313](ADR/0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md)).
The button's words wrap whole in a narrow
card at Extra large, and the button grows with them.

**Each series has a second cue.** Spending Analysis's income is a solid line
with round points, its total expenses a dotted line (`borderDash: [2, 3]`)
with square points, and its savings rate dashed (`[6, 4]`). Monthly
Comparison tells its four series apart by fill and by hatch: this year's
bars are filled and last year's hollow, with a 2px edge; income is plain and
expenses are hatched, densely over a tint this year and sparsely over
nothing last year, by `diagonalHatch` in `core/utils/chart-pattern.utils.ts`.
A hollow bar is edged on every side, the one on the axis too
(`borderSkipped: false`). The hatch's tile is drawn in the device's pixels,
the window's ratio when it is made, and scaled back so that it repeats
every 6 or 12 CSS pixels at any ratio, and its lines end in square caps, so
a stripe is whole where it crosses a tile's corner. The legends follow,
since Chart.js draws each swatch from its dataset's fill and dash
([ADR 0313](ADR/0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md)).

**Known gaps.** By day Spending Analysis draws no points, so there its two
lines differ by dash alone. The donut and Monthly Comparison gain no new
table: their text is the donut's legend rows and the *Monthly Details*
table they already had. The hatch is drawn for the ratio the window had
when the chart's data was last computed: a window moved to a screen of
another ratio keeps the old tile, at the right spacing and a little soft,
until the data is computed again. The table's heads take the elevated
card's ground, the one ground both tables stand on today.

Held in `chart-data-table.component.spec.ts` (closed at first; a press,
Enter and Space opening it in en, ja and tc; the caption and scopes; a
200-row table a tab stop with its region's own name in en, ja and tc, and a
short one not; the heads at the top of a scrolled table; axe in both
states; the button's words in a narrow host at 1.3), `forecast.component.spec.ts`
and `spending-analysis.component.spec.ts` (each canvas's name, the table's
rows against the chart's, a horizon or granularity change),
`monthly-comparison.component.spec.ts` and `spending-chart.component.spec.ts`
(the canvases' names), `chart-pattern.utils.spec.ts` (the hatch's pixels)
and the two charts' specs for each dataset's dash, point and fill.

## Accessible names come from the catalog

An `aria-label` is a user-facing string, so it lives in the translation catalog
like any other (see [ADR 0036](ADR/0036-a-user-facing-string-lives-in-the-catalog.md)
and [i18n.md](i18n.md)).

`npm run i18n:check` enforces this: a hardcoded `aria-label` in a template is
flagged, while `[attr.aria-label]` and `[aria-label]` bound through `translate`
are allowed. The checker self-tests these cases, so the rule cannot rot
silently.

**A state must not be folded into a name.** The bottom nav's links carry an
`aria-label` that duplicates the visible label; expressing "current" by
appending to it would break the match between accessible name and visible text.
That is what `aria-current` is for.

**A short label is the name too.** The bottom nav names the dashboard with
a shorter word than the other surfaces (ホーム in ja, where ダッシュボード
does not fit the tab; [ui-overflow.md](ui-overflow.md#using-appfittext)).
One translated string feeds both the visible label and the link's
`aria-label`, so the name is still exactly what is shown. The active
label's bold is unchanged: it costs that label no width, and in normal
colour mode it is a cue that is not colour; under forced colors the outline
above carries the state
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)).

**A button that shows only a glyph or a colour is named for what it picks.**
The category dialog's icon grid and colour swatches show no text: each
button carries its icon's or colour's name from the catalog, and
`aria-pressed` says which one is picked, the selection its ring and fill
show. They are toggle buttons in a named `group`, not radios, which would
ask for arrow-key roving and one tab stop
([ADR 0169](ADR/0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md)).

**A name hidden for room is clipped, never removed.** Below 600px the import
wizard's four step labels give way to their numbered circles, since the
labels truncated past reading there. Each step header is a `role="tab"` named
by its label and, while the import is written, by the lock in it
([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)). So the labels
are clipped in place rather than taken out with `display: none`, which left
four unnamed tabs. The rule is a viewport query Karma's window cannot reach,
so `import-wizard.component.spec.ts` (*the step headers under the phone
rule*) reads its declarations from the stylesheet, lays them on the rendered
labels and sweeps the tab list with axe, in both schemes. That proves what
the rule declares; a 375px browser window is what proves the cascade
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).
Settings' Sign out had the same shape on a card below 480px, where it shows
its icon alone: its label, the button's only name, was taken out with
`display: none`, and is clipped now (`settings.component.spec.ts`, *Sign out
under the phone rule*).

Every such clip is one mixin, `visually-hidden` in `src/theme/_a11y.scss`,
which a stylesheet reaches with `@use 'a11y'` through the `src/theme`
include path: an absolutely positioned 1px box with `min-width: 0`,
`overflow: hidden`, `clip-path: inset(50%)` and `white-space: nowrap`. Its
insets stay auto, so the box sits where its text stood and the caller's
container needs no position of its own. The wizard's step labels, Sign out,
the stat card's `.delta-sr`, the transaction list's select column header
(`.select-header-label`) and the onboarding dialog's step sentence
(`.step-sentence`) all use it, and no Tailwind `sr-only` is left under
`src/`, not even in a comment. Tailwind reads the `.html` and `.ts` files
under `src/` for class names, comments included, and a spec comment that
named the utility once built it into the global stylesheet, about 140 bytes
of it. Specs, the `*.testing.ts` helpers, `core/services/testing/` and
`test-main.ts` are left out of what it reads now (`content` in
`tailwind.config.js`), so a word in a spec ships nothing, and only the app's
own files can build a utility
([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)).
`npm run stylesheet:check` holds Tailwind's layer to a recorded list of
class selectors and pins each content exclusion, so a word that would ship
a utility, `sr-only` among them, fails the build rather than the page
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)). A
pin in the list's and the onboarding dialog's specs reads the mixin's
`clip-path`, a box of 1px or less, and the words still in the name, so the
utility, whose `clip: rect(…)` leaves `clip-path` at `none`, fails it; a
copy of the mixin's declarations written by hand would pass
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).

**A row's checkbox is named for its row.** Each review card row's checkbox is
named *Select {description}*, and a row with no description yet *Select an
untitled row*, the stand-in the card's other sentences use (see *The import
review step*). *Select all* keeps its visible text as its name. The name is
bound through the toggle's `[aria-label]` input, the one spelling that reaches
the checkbox Material renders inside: Material clears the host's own
`aria-label` and `aria-labelledby`, so `[attr.aria-label]` names nothing
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).

**A toggle is named on the control a screen reader lands on.** `mat-slider`
takes no name input and forwards nothing to its thumbs, so the budget form's
alert slider is named on its thumb: the label's words sit in a
`<span id="threshold-label">` of their own, beside the `: ` and the value,
and the `<input matSliderThumb>` carries `aria-labelledby="threshold-label"`.
The name, *Alert when spending reaches*, holds no figure, since the thumb
speaks its own `aria-valuetext`. The AI page's Auto sync switch is named by
the words beside it: the span carries `id="auto-sync-label"` and the
`mat-slide-toggle` `aria-labelledby="auto-sync-label"`, which Material hands
to the `role="switch"` button inside, as the dashboard layout settings' card
toggles do. The shared axe pass (`runAxe`) runs `button-name` without its
`explicit-label` check, which takes any `<label for>` pointing at a button
as its name, even one out of sight: Material renders such a label beside
its switch and hides it while it projects nothing, so a switch nobody named
passed every sweep. Only `button-name` drops the check, so a field named by
its `<label for>` keeps that name. The AI page's spec runs the pass over the
real row, with Material's empty label in place
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
Settings' four switches, *Send reminders*, *Show the weekly recap*, *Require
a PIN* and *Share anonymous usage statistics*, pointed `aria-labelledby` at
their section's label, which Material hands to the switch in place of its
own `<label for>`: each was named by its section's title, and the words
shown beside it were not in its name (WCAG 2.5.3). Each now keeps its own
label, and the section's heading names the row round it, a `role="group"`
with `aria-labelledby`. The usage statistics switch is described by the
free plan's note through the toggle's `[aria-describedby]` input; bound as
an attribute on the host, which is no control, the note described nothing
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
The Accessibility section's three switches, *High contrast*, *Reduce motion*
and *Single-key shortcuts*, point `aria-labelledby` at a span inside their
own label and `aria-describedby` at the hint under them, so each is named by
the words it shows and described by its hint. The eleventh
`icon-labels:check` rule reads that pointer where it points, so a switch
pointed at its hint, whose words do not hold *High contrast*, fails it
([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).

**A control stamped once per item names its item.** A list of buttons that
all say *Delete* cannot be told apart by ear, nor can the rows they act on.
Each per-item control's name carries the item's own slot, read from what its
row shows, and a control that shows words keeps them whole inside its name
(*A name holds the words its control shows*, below)
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
[ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md),
[ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)):

| Where | Named by | For instance |
|---|---|---|
| The review card's fields and its three buttons | the row's description, in 「」 in tc, or *an untitled row*, never quoted (`announceDescription`) | *Amount of {description}*, *Not a duplicate — import {description}*, and the location chip's remove under two names: *Remove the suggested location from {description}* for a place the import proposed, *Remove the location you added from {description}* for one the reviewer made on the card (below) |
| The review card's type toggle, and its place and country buttons while unset | the row's description, the same way (`typeToggleLabel`, `placeNameLabel`, `countryButtonLabel`); the toggle's name opens with the type it shows, after the flag's sentence on a row the scan doubted, and a row with a place name or a country keeps *Edit place name ({name})* and *Country: {country} — change* | *Expense for {description}* (`import.typeFor`), *Add a place name to {description}* (`import.addPlaceNameTo`), *Set country for {description}* (`import.setCountryFor`) |
| The review card's *Add location*, *Add tag* and *Notes* | the row's description, as the card's other controls; *Notes* reads `import.notesLabel`, and the box it opens `import.notesBoxLabel`, in its hint's words; the split field reads `import.splitAmountLabel` the same way | *Add location to {description}*, *Add tag to {description}*, *Notes for {description}*, *Items, details, or notes for {description}*, *Split amount off {description}* |
| A receipt image's controls | its number, the one its thumbnail's alt says, and, where the list holds several transactions, the transaction, its day and its amount | *Move image {index}*, the camera tile's menu button, *Remove image {index} of {description} ({date}, {amount})* in the receipt manager, *Remove new image {index}* and *Remove stored image {index}* on the transaction form |
| The receipt manager's thumbnails, each a button named by its image's alt | the image's number, the transaction, its day and its amount (`receiptImages.imageNumberOf`) | *Receipt image {index} of {total} for {description} ({date}, {amount})* |
| The receipt manager's rows of one shop, day, amount and currency | each of the row's four names, and after it the row's place among the rows alike (`receiptImages.amongAlike`); a row that is alone keeps its names as they are | *Remove all images of {description} ({date}, {amount}), receipt 1 of 2* |
| The upload area's rows | a photo's number among the photos, or a file's among the other files, and its name | *Move photo 2 (image.jpg)*, *Remove file 1 (rows.csv)* (below) |
| About's feedback list | the entry's place, its category and the day it was sent, which its row shows; an entry not yet stamped, by its place and category | *Delete feedback {position} ({category}, {date})*, *Delete feedback {position} ({category})* |
| The saved answers, in the search history and the search dialog | the question and the date the row shows | *Delete {query} ({date})*, *Pin {query} ({date})*, and in the history *Refresh {query} ({date})* |
| An answer card's *View matching transactions* | the answer and its period, or a count answer's period alone, since its label already says what the button says | *View matching transactions ({answer}, {period})* |
| The goal form's items | the item's place, since its name is a field being typed; each of the row's two fields keeps its shown label and takes a name that holds it | *Item {position}*, *Amount of item {position}*, *Delete item {position}* |
| A split purchase's parts | the part's place; the category select and the amount keep their shown labels and take a name that holds them | *Category of part {position}*, *Amount of part {position}*, *Remove part {position}* |
| The goal card's Edit, Delete, *View Transactions* and *Contribute* | the goal's name | *Edit {name}*, *Delete {name}*, *View Transactions for {name}*, *Contribute to {name}* |
| The recurring groups | the group's label; the row's opener is the row's own name and details, a button with `aria-expanded` and no `aria-label`, so its name is the words it shows, which begin with the label | *Track {name} as recurring*; the opener reads *Rent monthly · 4 payments* |
| An insight card's *View transactions* and its show or hide toggle | the insight's title, and what tells it from another card of its kind: its category, and a recurring payment's merchant and its figure a month | *View transactions: {name} ({detail})*, *Show transactions: {name}* |
| An import record's *View transaction*, *View transactions* and *Delete* | the file's name and when it came in, since two photos can share a file name and two records a count | *View transactions ({count}) from {name} ({date})*, *Delete {name} ({date}) from import history* |
| The dashboard's two *View All* links | the card's title | *View All {name}* |
| The filter panel's suggestions | the saved search's label or else its query, and the recent query | *Remove saved search {name}*, *Remove recent search {query}* |
| The transaction list's note and receipt buttons, and the row's swipe *Edit* and *Delete* | the transaction's display name, in 「」 in tc when it is the description (`quotedTransactionName`) | *View note for {description}*, *View receipt for {description}*, *Edit {description}*, *Delete {description}* |
| The household overview's goal button, on one's own shared rows | the transaction's display name | *Count toward a goal: {name}* |
| The household's members, plans and received invites | the member's name, the invitee's address, the goal's name or the household's, in a sentence that holds the word the button shows | *Remove {name}*, *Try again for {name}*, *Revoke the invite to {email}*, *Add contribution to {name}*, *Accept the invite to {name} from {inviter}*, *Decline the invite to {name} from {inviter}*; a member who gave no name is *a member*, and *a member (1)* where the list holds two or more |

The receipt manager lists the images of several transactions, so its
thumbnails' alt names the transaction too, with the row's day and its
amount printed as money: a merchant's monthly rows share a description, and
named by it alone, 199 thumbnails shared 37 alts in the browser run of
25 November 2026 (journey 121's step 13; the audit's rows A40 and A41,
[ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)).
The camera, the transaction form and the receipt viewer each hold one
transaction's images and keep `receiptImages.imageNumber`, *Receipt image
{index} of {total}*. A thumbnail's tooltip, *View image*, describes it
without saying the transaction again, and is held to the catalog's words in
en, ja and tc.

Two receipts of one shop, one day, one amount and one currency would still
share every one of those names, so each such row adds its place among the
rows alike, *…, receipt 1 of 2*, in the list's order, which the dialog
holds steady by sorting its rows newest first and then by id. A row that
is alone gains nothing
([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).

A heading repeated per card is held to the same rule. An insight card's
`h2` joins its title to what the card is about, *Falling: Groceries*, and a
recurring payment's to its merchant, its category and its figure a month,
through `insights.titleWithDetail`; the portfolio card keeps *Recurring
payments* and the recurring list under it is titled *All recurring
payments*, so no two headings on the Spending Patterns tab share their
words ([insights.md](insights.md#a-cards-heading-says-what-it-is-about),
[ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).

A field stamped once per row is named as a button is. The goal form's
checklist and a split purchase's parts show *Item* and *Amount*, *Category*
and *Amount* on every row, so each field keeps that `<mat-label>` and takes
an `aria-label` from a slotted key that holds the label's words and the
row's place; the split part's `mat-select` takes it through Material's
`[aria-label]` input. The review card's location chip has two names for its
remove because a place has two sources: the card marks a row whose place
the reviewer typed or picked (`placeAddedOnCard`), and only a place the
import proposed is called *suggested*
([receipt-import.md](receipt-import.md)).

A transaction with no description is *an untitled transaction* wherever a
control or a dialog names it, through `transactionDisplayName(description, t)`
(`core/utils/transaction-display.utils.ts`): the list's row checkboxes and
menu triggers, the note and share dialogs, the receipt viewer's subtitle,
the transaction row's own button and the household overview's goal button.
Each dialog reads it in its own template, so the name follows a language
switch made while the dialog is open. The list's note and receipt
buttons, the row's swipe *Edit* and *Delete* and the receipt manager's image
controls read it through
`quotedTransactionName`, since tc quotes the transaction in their names: a
description goes in the reader's own quotation marks, `common.quotedName`
(none in en and ja, 「」 in tc), and the stand-in goes bare, so a blank
row's note button reads *查看未命名的交易的備註*. A sentence that quotes a
description in every catalog never quotes those words, which in quotes read
as the row's own name: the list's delete and stop-sharing confirms ask
instead about *this untitled transaction*, or a split part's delete about
*this untitled part of a split purchase*, from keys of their own chosen by
`isUntitled(description)`, the test the display name reads
([i18n.md](i18n.md#a-transaction-with-no-description)). `i18n:check` fails a
translated slot filled with a description read straight off a value, and
`translation-keys.spec.ts` a key that quotes `{{description}}` itself unless
it is listed with why its caller never hands it a stand-in. A toggle button
keeps its name while its state changes: the two pin buttons read one key,
and `aria-pressed` alone says whether the answer is pinned. ja puts the item
before の or quotes it in 「」 with the verb last; tc quotes it and puts the
verb first. A field commits on Enter or blur, never per keystroke, so a
description being typed does not rename the field it is typed into. Each
name is pinned in en, ja and tc in a describe that renders the real
template, read by axe's own name computation (`accessibleName`,
[testing.md](testing.md#shared-stubs)) against the catalog's words, but for
the review card's: its spec reads them through the echo stub, as keys and
parameters, and in tc through tc's catalog, a titled row's in 「」 and a
blank row's by the stand-in with no quotation mark (*every field and button
on a card names its row*). The table's newer rows, the review card's add
buttons, the goal card's four actions, the receipt manager's thumbnails and
the rest, are read through the shipped catalogs in en, ja and tc; each that
shows words is held to them by `holdsShownWords`, and two of a kind are
read one after the other so they cannot share a name: two rows, two photos
both called image.jpg imported on different days, two Rising trends in
different categories
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
The household's six buttons are read the same way, each by its member,
invitee, goal or household, in the members', plans' and setup's specs
(*names each Remove by its member and the words it shows* and its kin), and
the emulator walkthrough reads the held invite's *Revoke* and the goal's
*Add contribution* as their slotted keys. They used to show their bare word
on every copy and carry their item in `aria-describedby`, which a screen
reader reads after the name, after a pause or not at all; a description
names no item now, in any spelling. On the emulators the saved answers'
history smoke reads *Refresh*'s name with the question and its date slotted
in, through `echoTranslation`
([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).

**A tooltip on a named control says its whole name, or nothing the name
says.** The CDK describes a tooltip's host by the tooltip's text, through
`aria-describedby`, unless that text is the host's whole `aria-label`. The
review card's keep-date button and the accept button of its offered currency
showed the reason alone as their tooltips, words their joined names already
read, so a screen reader heard the reason twice and a sighted reader saw
part of the name. Both tooltips now show the whole name and describe
nothing. Each name opens with the words its chip shows, *Dated {date} —
keep it?* or *Looks like {country} — use {currency}?*, and then says why the
row is asked, so a speech-input user reaches the button by the words they
see (WCAG 2.5.3). They used to open with the reason and end in *Keep
{date}*, or read *Use {currency} for this row* before the reason, words the
chip never showed. The transaction form's offer was always named by its own
text, which holds its reason. The duplicate overrule reads one key with one
set of parameters for its name and its tooltip; the amount flag beside an
open amount field carries a tooltip equal to its `aria-label`; the category
grade's dot is a hidden mark whose sentence describes the category button
(`aria-describedby`) and is its tooltip; and the amount, date, currency and
type flags sit on hidden icons inside the controls whose
names carry their sentences, each opened by its control when the keyboard
reaches it (*A control opens its hidden flag's sentence when the keyboard
reaches it*, below). `transaction-preview-table.component.spec.ts`
(*a tooltip a reader reaches on the card*) walks every tooltip on the card
that a reader reaches and holds each to its control's whole name with an
empty description, in en and ja, and *a chip that asks is named first by
the words it shows* holds the keep-date and offer names, in en, ja and tc,
to open with their chips' words and then read the reason whole, with no
stop after the question's mark
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).

**A name holds the words its control shows.** A control named by an
`aria-label` that also shows words keeps those words whole inside its name,
so a speech-input user reaches it by what they see (WCAG 2.5.3). The name
*contains* them; it need not open with them, since a ja sentence ends in its
verb. Both are read without regard to case in the reader's own locale
(`holdsShownWords`, in `core/services/testing/axe.ts`), and the shown words
must stand as words, with no letter or digit beside them: *Edit* inside
*Credit card* would not reach a voice user saying *Edit*. Beside a Han or
kana character the edge is not read, since Japanese and Chinese put no
space between words. The cases that
call it leave a hidden glyph's ligature out of the shown words and fold a
trailing ellipsis away. So tc reads
*檢視交易：「{name}」* for the goal card's *檢視交易*, not a sentence that
splits the shown words round the goal. Two of the review card's buttons used
to miss: in en *Merge* showed *Merge into* and an ellipsis, two words its
name, *Merge {description} into another row*, did not hold together, and in
tc *Split* showed 分割 while its name said 分成. en now shows *Merge…*, as ja
*結合…* and tc *合併…* did, and tc's Split is named *將「{description}」分割成兩列*,
in the 將… order of Merge's *將「{description}」合併到其他列*.
The describe *a row action's name holds the words it shows* in
`transaction-preview-table.component.spec.ts` holds Split, Merge and Remove
on a titled row, and Split and Remove on a blank one, which is offered no
Merge, in en, ja and tc
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

A gate holds it too. The eleventh `icon-labels:check` rule reads both sides
of every name made of catalog keys from the catalogs, and holds the words
of each key a control shows inside its name, in en, ja and tc, each on its
own (below), so a catalog edit that splits a name's shown words, or spells
them otherwise, fails in that language. It counts what an element with
`aria-hidden` holds as shown, since that stands on the screen, and leaves a
`mat-icon`'s ligature out, as the cases do. A name built in TypeScript is
no catalog key to it, and its component spec holds it per locale: the
review card's Split, Merge and Remove, its description, amount, date,
currency, type, place and country buttons, the spending chart's legend, run
by run, and the transaction form's two type toggles (*a name built in
TypeScript holds the words its control shows* and its kin), each through
`shownRuns` in `core/services/testing/axe.ts`. The review card's amount
button held its figure without the sign it shows; it is named with the
signed figure now, *Edit amount (currently -$5.50)* (*names the amount
button by the signed figure it shows, on an expense row and an income row*)
([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).

Three of the review card's names said no row: the type toggle read the
type alone, and the place and country buttons read *Add a place name* and
*Set country* while unset, on every card alike, so a list of the page's
buttons read them together with nothing to tell them apart. Each now holds
its row, through `announceDescription` as the card's other names do.
They are built in TypeScript, so the gate reads none of them, and the
card's spec holds them, in en, ja and tc, under *the type toggle, the unset
place button and the unset country button name their row*: three rows read
apart on each of the three, two titled and one untitled; the toggle's shown
words at the head of its name; a doubted row's toggle led by its hint; and
a row with a place name or a country left the names it had
([ADR 0259](ADR/0259-every-repeated-control-on-the-review-card-names-its-row.md)).

**Controls that can show together say what each acts on.** Two controls
rendered once, side by side, can share a name as surely as a list's copies
can, and a screen reader moving between them hears one name twice
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)):

- **The transaction form's two dismissals**, on the currency offer and on
  the scanned position's offer, which a scan can show at once, both read
  *Close*. They are *Dismiss the currency suggestion* and *Dismiss the
  location suggestion* (`transactions.dismissCurrencySuggestion`,
  `transactions.dismissPositionSuggestion`), beside the dialog header's own
  *Close*.
- **The AI page names each provider.** Each key field is labelled *{provider}
  API key* (`settings.apiKeyFor`), with the provider's short name, which
  Material's floating label keeps whole at 320px, and the model selects of
  the two cards that hold one, which both read *Model*, are *{provider}
  model* (`settings.modelFor`). A key field's remove is *Remove the
  {provider} API key* (`settings.removeApiKey`). The *Get API Key* links and
  *Test Key* buttons keep the words they show and carry an `aria-label` that
  holds them and the provider (`settings.getApiKeyFor`,
  `settings.testApiKeyFor`). The two *Forget all* buttons, one for the
  remembered categories and one for the tags, are *Forget all remembered
  categories* and *Forget all remembered tags*
  (`aiPage.categoryMemoryClearLabel`, `aiPage.tagMemoryClearLabel`).
- **A pair of calendar buttons is named by field.** The filters' From and
  To, the recurring rule dialog's start and end dates and the household
  budget dialog's start and end each bind one slotted key,
  `datepicker.openCalendarFor`, *Open calendar: {field}*, filled with the
  field's own label, through `MatDatepickerToggle`'s `[aria-label]` input; a
  host `attr.aria-label` does not reach the button inside. Every other date
  field stands alone and keeps *Open calendar*.
- **The import wizard's header Back says where it goes.** The icon button
  above the steps read *Back*, beside the *Back* each step shows; it is
  *Back to transactions* (`import.backToTransactions`), and the four step
  Backs keep the word they show.
- **The dashboard's two dismissals**, the budget alert's and the weekly
  recap's, both read *Close*. They are *Dismiss budget alerts*
  (`budget.dismissAlert`, plural in en, since one press puts away every
  alert for the visit) and *Dismiss last week's recap* (`recap.dismiss`).
- **The transactions page's two Retries**, the totals' and the list's,
  show *Retry*, and both were named by it. They are *Retry loading totals*
  (`transactions.retryTotals`) and *Retry loading transactions*
  (`transactions.retryList`), each holding the word it shows.

The ninth `icon-labels:check` rule holds all of these (below): it reads
controls named by a bare key in their `aria-label` or by their own text, and
fields by their `<mat-label>`, in one template and across the components a
page stamps once. A dialog's header ✕ and its footer *Close*, which end in
one handler or close the dialog with one result, are one action offered
twice and may share their name
([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).

**A single-choice group is named for what it chooses.** A
`mat-button-toggle-group` that is not `multiple` renders `role="radiogroup"`
on its own host, as a `mat-radio-group` does, and a screen reader entering
one says the group's name before its first choice. The category manager's
Expenses / Income group had no name, nor had seven more: each announced its
first choice and its place among the others, and nothing that said what was
being chosen. Each of the eight carries an `aria-label` on its host now;
Settings' Theme and Font size, the feedback dialog's category and the export
dialog's format were named by their labels already. The app holds twelve:

| Where | Named by | en | ja | tc |
|---|---|---|---|---|
| The period selector's quick ranges, on the dashboard and Reports | `dashboard.period` | *Period* | *期間* | *期間* |
| Settings, Theme | `aria-labelledby` its label | *Theme* | *テーマ* | *主題* |
| Settings, Font size | `aria-labelledby` its label | *Font size* | *文字の大きさ* | *文字大小* |
| The category manager's Expenses / Income | `settings.categoryType` | *Category type* | *カテゴリの種類* | *類別類型* |
| The transaction form's type | `transactions.type` | *Type* | *種類* | *類型* |
| The goal form's kind | `goal.kindLabel` | *Goal type* | *目標の種類* | *目標類型* |
| The contribute dialog's direction | `goal.directionLabel` | *Add or take back* | *追加するか戻すか* | *存入或取回* |
| The recurring rule dialog's type | `transactions.type` | *Type* | *種類* | *類型* |
| Reports' category breakdown | `transactions.type` | *Type* | *種類* | *類型* |
| The forecast's horizon | `reports.forecastPeriod` | *Forecast period* | *予測期間* | *預測期間* |
| The export dialog's format | `aria-labelledby` its label | *Export Format* | *エクスポート形式* | *匯出格式* |
| The feedback dialog's category | `aria-labelledby` its label | *Category* | *種類* | *類別* |

Each component's spec reads its group's name, and the tenth
`icon-labels:check` rule fails a group with none (below)
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
The browser run of 25 November 2026 read all twelve in place, in en, ja and
tc: each a `radiogroup`, none `multiple`, none with an empty name (journey
125 in [e2e.md](e2e.md);
[ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).
Whether each name says what is chosen in ja and tc waits for a native
reader (*Known gaps*).

### A progress indicator is named, or hidden inside the control that names it

Material renders `mat-spinner`, `mat-progress-bar` and `mat-progress-spinner`
as `role="progressbar"` with no content to take a name from. Each one in the
tree either carries a name — `[attr.aria-label]` through `translate`, such as
*Refreshing dashboard data* or *{name}: {percent}% of budget used* — or a
literal `aria-hidden="true"`, because it sits inside a control whose own text
already says what is happening, where a name would say it twice. The shared
`LoadingSpinnerComponent` names itself with its `message`, or `common.loading`.

**The shared spinner inside a control takes `[inControl]="true"`.** It draws
its `message` under the arc, and a control takes its name from all it holds,
so an arc named by the same words would say them twice. With `inControl` the
arc carries a literal `aria-hidden="true"` and no `aria-label`, and the drawn
words alone name the control, so it needs a `message`. While a bound
message is empty when drawn, the arc keeps the name `common.loading` and
is not hidden, or the control would be left with no name; a control that
names itself by `aria-label` or `aria-labelledby` keeps the hidden arc. A control that carries its own `aria-label` or
`aria-labelledby` takes no name from what it holds, so a shared spinner
there says nothing twice and needs neither. Two controls use it: the transaction form's receipt preview,
*Receipt image 2 of 2 Converting…* while it works, and `/data`'s import
dropzone, *Processing file…*. A shared spinner outside a control keeps its
name
([ADR 0295](ADR/0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md)).

**A spinner on a veil is drawn in white.** The receipt preview's spinner, and
the one over a pending receipt while it is scanned, stand on a dark veil over
the photo (`.scanning-overlay`, black at 0.6). The shared spinner's words are
the muted text colour and its arc the primary one, which a veil over a white
receipt leaves at about 1.3 and 1.1 to 1, so the veil sets the two values its
content reads, `--text-muted` and
`--mat-progress-spinner-active-indicator-color`, to white: 5.74 to 1 over a
white photo, and more over any other. `transaction-form.component.spec.ts`
holds both placements in both schemes.

**A button whose label a spinner replaces keeps its name.** Hiding the spinner
inside such a button would leave it with no name at all while it is busy, so
it carries `aria-busy` and, only while busy, its idle label as `aria-label`
(the transaction form's submit, the camera's process button). Idle, the
visible text names it. The AI page's three *Test Key* buttons carry their
name in both states, *Test Key for {provider}*, since the visible text alone
did not tell them apart
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

**A spinner inside a control takes no focus.** Material gives the spinner's
host `tabindex="-1"`, which makes it a focusable element inside a button,
axe's `nested-interactive`. Each spinner drawn in a button, a link or an
element with `role="button"` takes the attribute off with `[attr.tabindex]="null"`, and
so does the one in `LoadingSpinnerComponent`, which stands in the
transaction form's receipt preview and in `/data`'s import dropzone.
Material gives `mat-progress-bar` the same `tabindex="-1"`, and a bar in
such a control takes the same binding; none stands in one today. Every
such control also carries `aria-busy` while it waits. Each one's spec reads
its busy state through `expectBusyControl(control, name, label)`
(`busy-control.ts`): the name, `aria-busy`, no `tabindex` on the spinner,
and axe's `nested-interactive` over the control
([testing.md](testing.md#what-the-shared-axe-pass-runs),
[ADR 0281](ADR/0281-a-busy-buttons-spinner-takes-no-focus.md)).

**A spinner in a button that stays enabled is drawn in the label's
colour.** Material draws the arc in the primary colour, which is the fill
of a filled primary button. A button disabled while it waits shows the
arc on its disabled fill; one that stays enabled, so that focus does not
leave it, would show nothing. The transaction form's submit, the budget
form's and the feedback dialog's *Send* give their arc `currentColor` in
their own stylesheets, and each one's spec reads the
arc against the button's fill at 3 to 1 or more in light and in dark. No
axe rule reads it: a spinner is a graphical object, not text.

**An arc on a disabled fill is measured and recorded, not held to 3 to 1.**
The disabled fill is translucent, so the reading is taken over the surface
the button stands on:

| Button | Its arc | Light | Dark |
|---|---|---|---|
| The camera's process button, *Save* in the three household dialogs, *Export*, the three key tests of the AI settings page | Material's, the primary colour | 4.83 | 8.18 |
| *Import*, on the wizard's card | Material's, the primary colour | 4.69 | 8.31 |

None is under 3 to 1. `currentColor` lifts an arc off a filled button that
stays enabled and dims it on one that is disabled, to the disabled label's
own translucent ink: *Export*'s arc took it and read 2.24 light and 2.87
dark, so it keeps Material's. The two OpenRouter buttons draw no
arc. Each spec holds its reading through `expectBusyArcRecorded`, 0.1 under
the measure, so an arc that dims fails, and `npm run busy:check` fails a
*filled, disabled* row whose file draws a spinner and whose spec has no
such call.

**Check:**

```bash
npm run icon-labels:check
```

`scripts/check-icon-labels.mjs` holds sixteen rules over every template,
inline templates included, and its self-test has 639 cases. Every freeze
list it keeps is empty:

- a `mat-icon` carrying `role="img"` or a label also carries a literal
  `aria-hidden` ([ADR 0146](ADR/0146-an-icon-that-carries-a-label-is-not-hidden-and-a-category-id-is-never-empty.md));
- every progress indicator carries an `aria-label` in any form, an
  `aria-labelledby`, or a literal `aria-hidden="true"` — `"false"` and a
  bound value hide nothing
  ([ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md));
- inside a `mat-option`, a `mat-icon` is a direct child of the option. The
  option projects such an icon into a slot beside its label and everything
  else into the label, whose text is the option's `viewValue`: what the
  closed select shows, what typeahead matches and what the trigger
  announces. An icon wrapped with the name in a `<div>` or `<span>` puts its
  ligature at the front of the name, while the open list, drawing the
  ligature as a glyph, looks right. Control-flow blocks are not elements
  and do not count; an `ng-container` does
  ([ADR 0169](ADR/0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md));
- a menu button stamped once per item does not take its name from
  `common.moreActions`, which names no item, so every copy down a list
  would say the same. It names its item with `common.moreActionsFor`, as
  *More actions for {description}*. "Once per item" is an `@for`, an
  element under `*ngFor`, `*cdkVirtualFor` or a table's cell or row
  definition, or a component that another template stamps that way: the
  budget card's button sits in no repeat of its own, and the overview's
  `@for` repeats it
  ([ADR 0169](ADR/0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md));
- a `mat-icon` with a `matTooltip`, a name and a literal
  `aria-hidden="false"` carries a literal `tabindex`, so its sentence opens
  for the keyboard: MatTooltip opens on focus, and an icon takes none by
  itself. The form's amount and date flags, and the review card's amount flag
  beside an open amount field, carry `tabindex="0"`. The form's two are targets
  24px tall, padded out from a 16px glyph and drawn back by a negative margin
  so that nothing in the field moves
  ([ADR 0323](ADR/0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md)); no rule here measures that, and
  a case in the form's spec does. At rest the card's flag
  is a hidden icon inside the amount button
  ([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)). An icon under an open `<ng-template>` is exempt — the
  wizard's seal icon is stamped into a step header that is already the
  `role="tab"` control and the tab stop — and so is a hidden icon inside a
  control that takes focus and names itself, as both type flags are: the
  fourteenth rule, below, holds that control to opening it
  ([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md));
- a control stamped once per item does not take its whole name from one
  catalog key with no parameters, bound or interpolated, which gives every
  copy the same name. A ternary between two such keys, piped once after it,
  `(cond ? 'a' : 'b') | translate`, or in each branch, the last with its
  parentheses or without (`cond ? ('a' | translate) : 'b' | translate`), is
  one of them and is reported with both its keys: every copy gets one of two
  names, neither of which says which item it acts on. A key given parameters,
  on either branch or on the pipe after a ternary, has a slot for the item;
  whether what fills it tells the items apart is a reading question, which is
  why the upload area's buttons name a photo by its number as well as its
  name. A repeated status (a row's spinner) may say the same of every item,
  and a menu button the fourth rule reports is reported there
  ([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).
  One expression reader reads every label and every text: it takes off the
  parentheses that wrap an expression or a branch whole, doubled or not
  (`unwrapParentheses`), and splits a ternary at its own `?` and the `:`
  that answers it (`splitTernary`), so a ternary nested in either branch is
  read to its last key and is as bare as one (`bareKeyOf`). A pipe binds to
  the branch it follows, as Angular parses it, so `c ? 'a' : 'b' | translate`
  shows a raw key in one state and is not bare
  ([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).
  A control's own text is read too (`readOwnTexts`). A link, a button, a
  Material toggle, a button toggle, a chip option or a chip row, or an
  element with a control's role takes its name from what it holds when no
  `aria-label` or `aria-labelledby` names it, and text that is one key with
  no parameters, or a ternary of such keys, names no item as such a label
  does: every transaction row's swipe drawer read *Edit* and *Delete*. The
  text is every run the control holds outside a `mat-icon` and outside an
  element with a literal `aria-hidden="true"`, with control-flow syntax taken
  out, and it is bare when every interpolation left is such a key, with
  literal words beside it or none: two keys side by side, or one in an `@if`
  and one in its `@else`, name no item either, and are reported together,
  `k1 : k2`. A component, an element a binding or a template outlet fills,
  and an `<img>` whose alt is bound to anything but a bare key add to the
  name, as the eighth rule reads them, so a key beside one is not bare.
  Each control records where its name comes from, `via: 'label'` or
  `via: 'text'`, and both feed the same tally across templates and the same
  freeze, since a key is one name however a control comes by it. A text hit
  is reported at the control's opening tag, and its hint asks for the words
  it shows kept and the item added, in an `aria-label` whose sentence holds
  them (WCAG 2.5.3). A text-named control inside a `<mat-menu>` is exempt,
  since the panel opens for the one trigger that is already held to name its
  item, unless a repeat inside the open menu stamps it (an `@for` or a
  `*ngFor` there), since its copies then share the one panel under one name,
  and it is reported. **A description names no item:** an
  `aria-describedby`, bound, interpolated or literal, exempts nothing,
  whether each copy points at its own element or every copy at one, since a
  description is read after the name, after a pause or not at all. The
  household's six buttons had that shape, named by what they do and
  described by their item, and name their item now
  ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md),
  [ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).
  "Once per item" is read two ways, as the fourth rule reads a menu
  trigger: inside the template, an `@for` or an element under a repeating
  structural directive; and across templates, a component another template
  stamps that way, so the goal card's Edit and Delete are repeated although
  nothing repeats in the card's own template (`scanItemlessAcross`, the run's
  own path). One reading is held apart: an `@case` under an `@switch` whose
  subject is the nearest `@for`'s own item renders for the one item that
  matches it, so it lifts that repeat, inside the template and across it.
  The dashboard stamps its cards that way, and the insights card's Refresh
  is one button on the page. What two or more of the switch's cases reach
  still repeats, a component's selector or a control under one bare key
  alike, whether a case writes it or reaches it through a component it
  stamps, at any depth (`heldApartAcross`): the card menu, written into all
  five cards, stays repeated, and so does the empty state, which four of
  the cards stamp. The tally is per `@for` and per selector or key, each of
  a ternary's keys counting on its own, so a plain key in one case and a
  ternary holding it in another are one key reached twice, and both
  controls are reported, in one template and across templates, in one
  switch on the item or in two. Each control counts only its innermost case
  that lifts a given `@for` (`innermostCases`), and cases grouped with no
  body between them are read as Angular groups them, one body for every
  head, a group holding a bodiless `@default` being that `@default`. An
  `@default`, an `@switch` on something the item holds and an outer `@for`
  around the switch still repeat. Only this rule holds cases apart; the
  fourth reads every `@for` as repeating. A form field whose control
  carries no `aria-label` is read by its `<mat-label>`, and one stamped once
  per item under a label of bare keys fails, reported at the label: the goal
  form's item rows and the split parts' rows were the four such fields, and
  each now takes a slotted `aria-label` that holds its label's words and its
  row's place. The hint under the hit says to keep the label and add that
  name, on the control or through a `mat-select`'s `[aria-label]` input,
  with the goal form's checklist amount as its model (`itemlessFieldHint`,
  `ITEMLESS_FIELD_MODEL`, which the self-test holds to the goal form's
  template)
  ([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)). Its freeze,
  `ITEMLESS_FROZEN`, is empty and stays so, as
  [ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)
  keeps an emptied freeze: the 28 controls it froze when it landed all name
  their item now, and so do the ten more the text pass found when it
  landed and the household's six the exemption had hidden, so a new hit
  fails. The run reads *Checked the controls stamped once per item across
  107 template(s): 0 take their name from a key with no parameters (0 by
  their aria-label, 0 by their own text, 0 as a field by its mat-label), 0
  frozen by name; 15 template(s) belong to a component another template
  stamps once per item*, 15 where the fourth rule counts 20, since the five
  dashboard cards are
  lifted by their `@case`
  ([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
  [ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md),
  [ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md));
- each id a literal `aria-labelledby`, `aria-describedby`, `aria-controls`,
  `aria-owns` or `for` lists is declared by a literal `id` in the same
  template, before or after the reference. A dangling one resolves to
  nothing without a word: axe lists it for review, not as a violation, and
  the control keeps whatever else names it, often nothing. It read 25
  references when it landed and froze none
  ([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md));
- a `mat-checkbox`, `mat-slide-toggle`, `mat-radio-button` or
  `mat-button-toggle` projects text, or carries `aria-label` or
  `aria-labelledby` as a literal, an interpolation or a bound input
  (`[aria-label]`, `[aria-labelledby]`), so the control it renders inside
  itself is named. `[attr.aria-label]` does not count, since Material clears
  it on the host, and neither does a `mat-icon`, which hides itself
  ([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).
  A `mat-chip-option` or `mat-chip-row`, in its `mat-basic-` spelling too,
  is read the same way but takes the `aria-label` input alone: a chip has no
  `aria-labelledby` input, and its host binding clears the host's
  `aria-label`. A static `mat-chip` is no action and is not read
  ([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).
  A `mat-slider` is read by its thumbs, whatever its host carries, since it
  forwards no name to them: each `matSliderThumb`, `matSliderStartThumb` or
  `matSliderEndThumb` input carries `aria-label` or `aria-labelledby` with a
  value, as a literal, an interpolation or a binding, `[attr.aria-label]` and
  `[attr.aria-labelledby]` included, since a thumb is the input itself
  ([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).
  A button, a link and an element with a control's literal role, read in
  single or double quotes as every other attribute is, are named
  the same way, by an `aria-label` or `aria-labelledby` in any spelling with
  a value that is not blank, or by what they hold. And what a control holds
  names it only in the states that render it: the transaction filters'
  toggle had a name only while its badge's count rendered, inside an
  `@if`, so with no filter set it had none. So what the control holds has to
  render in every state of its blocks (`readTree`, `heldBy`). Anything
  outside every block renders always; an `@if` renders in every state when
  it ends in a plain `@else`, an `@switch` when it has an `@default` (or
  Angular's exhaustive `@default never;`), and an `@for` when it has an
  `@empty`, each with something in every branch. A `@defer` is read as an
  `@if` with no `@else`. Text, an interpolation and an `<img>` whose alt is
  not empty render a name, and so, read as words, do a component, an
  `<ng-content>` and an element a binding or a template outlet fills; a
  `mat-icon` does not, nor does anything under a literal
  `aria-hidden="true"` or inside an `<ng-template>`. A control that holds
  nothing at all fails too, and a hit says which it is (`sometimes`), since
  the fixes differ. The states are read as Angular renders them
  ([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).
  A label whose top-level ternary has a `null`, `undefined` or empty branch
  names the control in the other state only (`absentWhen`), so what it holds
  must render words where the label is absent: the camera's process button
  and the form's submit name themselves by their label while a spinner
  stands under `@if (busy)`, and hold their words in the `@else`
  (`labelAbsent`). An element with a bound `aria-hidden` hides what it holds
  in some states (`hiddenBound`), and two side by side whose expressions
  cannot both hold, `x` and `!x`, are hidden in turn, so words in each name
  the control in every state. Cases grouped with no body between them are
  one branch, and a group holding a bodiless `@default` completes its
  switch. A structural `*ngIf` is read as rendering always, which stays
  sound because lint refuses one (`prefer-control-flow`, pinned by
  `check-lint-guards.mjs`). A `title` is no name, by design: a browser falls
  back on it only when nothing else names the control, and what it reaches
  then is a tooltip no touch user sees, so a control named by its `title`
  alone fails. Its freeze, `UNNAMED_FROZEN`, is empty and stays so: the
  slider and the switch it froze are named. The run reads *Checked 40
  checkbox, slide toggle, radio button and button toggle tag(s), 5 chip
  option(s) and chip row(s), 366 button(s), link(s) and element(s) with a
  control's role, and 1 slider(s) across 107 template(s): 265 take their
  name from what they hold, 22 of them hold a control-flow block; 0 name
  nothing in some state of their blocks or in all, 0 frozen by name*, the
  22 being every such control that holds a block at any depth, whether or
  not words outside every block name it
  ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md));
- two controls that can render at once, in one template or in two
  components one page stamps once, each named by an `aria-label` that is a
  bare key or by its own text of bare keys, do not share a key, and neither
  do two fields named by such a label or by a `<mat-label>` of bare keys
  (`readFieldLabels`). Each `@if`, `@else if` and `@else` is an arm of one
  chain, and each `@case` and `@default` an arm of its switch; two controls
  never render at once when, at the deepest chain both sit in, they sit in
  different arms, so the two arms of an `@if…@else` may share a name and two
  independent `@if`s may not. The cases of a switch on the nearest `@for`'s
  own item are no arms, since two cards show two of them at once; an
  `@defer` and the blocks after it, and an `@for` and its `@empty`, are read
  as rendering together. A control stamped once per item is the sixth rule's
  and is reported there, and so is a plain key in one case of a switch on
  the `@for`'s own item beside a ternary holding it in another, which the
  sixth rule's tally counts as one key reached twice. A
  `mat-datepicker-toggle` is a control by its tag here and in the sixth
  rule: it carries no role, and its `aria-label` input names the button it
  renders, so a pair of calendar toggles back on one bare key fails
  ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
  Five more readings keep a pair from being raised where none shows
  ([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).
  Two `@if`s whose conditions cannot both hold are apart: a condition `!x`,
  or one holding `!x` as a top-level `&&` conjunct, beside one that is `x` or
  holds it, as the transaction page's totals headers sit under
  `@if (!isMobileViewport())` and `@if (isMobileViewport() && …)`; and one
  expression strictly equal to two strings, as the list's three load-error
  Retries sit under `loadError() === 'prev'`, `'initial'` and `'next'`
  (`conditionsExclude`, `equalsOf`). A condition is read only outside every
  repeat and every `<ng-template>`, where it may read the item or a `let-`
  name. The steps of one stepper are apart, and so are the tabs of one tab
  group, since Material shows only the selected one and makes the rest
  `inert`; a step's or a tab's label is drawn in the header beside the
  others and takes no arm. A page is read with the components it stamps
  once by their selector, to any depth (`reachOnce`), each bringing the
  controls its own reading leaves it, and a pair across two files is
  reported once, on the nearest page that stamps both. And one action
  offered twice is no pair (`actionOf`, `oneAction`): two controls that end
  in one handler, a child's `closed.emit()` read through its stamp's
  `(closed)="close()"`, or that close their dialog with one result, may
  share a name, as the four dialogs that offer a header ✕ and a footer
  *Close* do; a handler that reads a name the template declares, a second
  event binding, a route, a menu or stepper trigger, a copy, a `type` other
  than `button` or a two-way binding makes two actions. It has no freeze.
  The run reads *Checked 293 control(s) rendered once and named by an
  aria-label or by their own text, or as a field by its mat-label, with a
  key with no parameters across 107 template(s), each template read alone
  and with the components it stamps once: 0 share a key with a control that
  can show beside them (0 named by their own text, 0 beside one of another
  component on their page)*. Run over the tree as it stood before it read
  text and pages, it fails twelve controls: the wizard's header Back and its
  four step Backs, the dashboard's two dismissals, and the totals' two
  Retries beside the list's three;
- each single-choice group, a `mat-button-toggle-group` that is not
  `multiple`, a `mat-radio-group` and any element with a literal
  `role="radiogroup"`, in either quote, carries `aria-label` or
  `aria-labelledby` in any spelling, with a value that is not blank
  (`readGroups`). A screen reader entering such a group says its name before
  its first choice. The category manager's Expenses / Income group had none,
  nor had seven more toggle groups, the transaction form's type, the period
  selector's quick ranges and the forecast's horizon among them: each
  announced its first choice and its place among the others, and nothing that
  said what was being chosen. The axe pass the specs run reads no radiogroup's
  name, so nothing failed. A `multiple` group renders `role="group"` and is
  not read, but a `[multiple]` bound to an expression may be single, and
  such a group needs a name. A role in a component's or directive's `host`
  metadata is read there, with the name its host gives it (`scanHostRoles`),
  and a role bound in a template or a host, which the gate cannot evaluate,
  is refused (`scanBoundRoles`): nothing binds a role today. The run reads
  *Checked 12 single-choice group(s), toggle groups that may be single, radio
  groups and elements with role="radiogroup", across 107 template(s), and
  the host metadata of 114 component and directive source(s): 0 carry no
  name, and 0 role(s) are bound where the gate cannot read them*
  ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
  [ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md));
- a control named by catalog keys, in an `aria-label` spelling that reaches
  it as the eighth rule reads one, or by a literal `aria-labelledby` that
  points at catalog keys in its own template, and that shows catalog keys of
  its own, holds the words of each key it shows, whole and as words, in the
  words of its name's keys, in en, ja and tc, each read on its own
  (`readLabelInName`, WCAG 2.5.3). Both sides come from the catalogs, and are
  compared by a copy of `axe.ts`'s `holdsShownWords`, which the self-test
  holds to `axe.ts`'s source, to `axe.spec.ts`'s table and to the
  translation service's tags. What a control shows is its text as a sighted
  user reads it (`seen`): not a `mat-icon`'s ligature, nor what a literal
  `cdk-visually-hidden` or `sr-only` class hides, nor what a chip projects
  into a cell of its own, but what an element with `aria-hidden` holds,
  which stands on the screen. A control a literal `aria-hidden="true"` hides
  has no name to hold and is not read. A field shows its `<mat-label>`, so an
  `aria-label` on its control is held to it; a placeholder is no words a
  field shows. A placeholder in a key, `{{name}}`, is read as one word of
  letters where it stands, and what fills it is not read, so a name with a
  slot for its item reads as any other; a plural is set beside the other side
  category by category; a label branch that is null in a state is not read
  there, and two keys are set side by side only where their conditions can
  hold together. The marks at the edges are folded on both sides: an
  ellipsis, a colon, a semicolon, a comma, a stop, a question or an
  exclamation mark, each in full width too, and an arrow at either end. A
  literal `aria-labelledby` is read where it points, the words of the
  elements it names joined by a space as a browser joins them, so the
  Accessibility section's three switches are held to the span inside their
  own label, and one pointed at its hint fails. Words are compared as the
  catalogs write them: a name repeats the shown key's spelling exactly, so
  ja *ＡＰＩキー* holds no *APIキー*, nor *取消す* *取り消す*. A hit says
  what the name lacks, in which language and plural category, and asks for
  that language's keys to hold the shown words, or, for a pointer that fails
  everywhere, to point at the words the control shows. Its freeze,
  `LABEL_IN_NAME_FROZEN`, is empty. The run reads *Checked 42 name(s) of
  catalog keys set beside the catalog keys their control shows, 3 of them
  given by a literal aria-labelledby and read where it points, across 107
  template(s), 46 pair(s) of a name's key and a shown key that can show
  together, each in en, ja, tc: 0 name(s) do not hold the words their
  control shows in some language, 0 hit(s) frozen by name*. Run over the
  tree as it stood before the rule, it reads 29 names and 32 pairs; the
  names since are the household's six buttons, the three Retries, the
  single-key shortcuts switch, and the four fields of the goal form's items
  and the split parts' rows, each held to its `<mat-label>`
  ([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md));
- an `<input>` whose literal `type` is `file` and that declares a
  reference, `#ref` or `ref-ref`, stands inside no open element, at any
  depth, a component's tag among them, whose `(click)` or `on-click` reads
  that reference (`scanFileInputsInsideClick`). A file input's own click is
  the picker, and it bubbles out through every element round the input, so
  an element whose click clicks an input inside it asks for the picker a
  second time on every press: the upload area's zone had that shape before
  [ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
  and the Data page's backup area sets its input beside the area for that
  reason. Only the reference itself is read, so `picker.fileInput.click()`
  reads no `#fileInput`, while `browse(fileInput)`, which hands it to a
  method, does; a reference with a value names a directive, not the input.
  Nothing is frozen. The run reads *Checked 7 input(s) with a literal
  type="file" across 107 template(s), 7 of them declaring a reference: 0
  time(s) an element around one reads its reference in a (click) or an
  on-click*
  ([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md));
- a `mat-spinner`, `mat-progress-spinner` or `mat-progress-bar` inside a
  `<button>`, an `<a>` or an element with a literal `role="button"`, at any
  depth, carries `[attr.tabindex]="null"` or its `bind-attr.` spelling, so
  the control holds no second focusable element (`scanFocusableSpinners`).
  A control of another kind is not read: an element with another control's
  literal role, a `mat-button-toggle`, a chip that acts and a
  `mat-expansion-panel-header`. Nothing is frozen. The run reads *Checked
  15 spinner(s) and progress bar(s) inside a button, a link or a
  role="button" across 107 template(s): 0 of them take focus*
  ([ADR 0281](ADR/0281-a-busy-buttons-spinner-takes-no-focus.md),
  [ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md));
- a `mat-icon` with a tooltip, bound or literal, and a literal
  `aria-hidden="true"`, in either quote, that stands inside a control stands
  in one that carries `appOpenFlagTooltip`, the attribute of the directive
  that opens the tooltip when the keyboard reaches the control
  (`scanUnopenedFlags`). A control is what the sixth and ninth rules count as
  one, a `mat-button-toggle` and an element with a control's literal role
  among them, and only the innermost one around the icon counts: the
  attribute on a control further out, or on an element that is no control,
  opens nothing for the control the keyboard lands on. Only the whole
  attribute counts, not a longer name or the name inside another attribute's
  value. Nothing is frozen. The run reads *Checked 6 hidden tooltip icon(s)
  inside a control across 107 template(s): 0 of them stand in a control that
  does not open them*
  ([ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).
  The same icon shares its control with no second tooltip, another flag's or
  any element's, at any depth, whether the control opens the flag or not:
  the directive opens the first it finds and leaves the other shut
  (`scanSecondTooltips`). Two that stand in arms of one `@if` or `@switch`
  never show together and pass. The run reads *Checked the same 6 hidden
  tooltip icon(s) for a second tooltip in their control: 0 of them stand
  beside one*
  ([ADR 0327](ADR/0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md));
- an `app-loading-spinner` inside a `<button>`, an `<a>` or an element with
  a literal `role="button"`, the thirteenth rule's three, at any depth, carries exactly `[inControl]="true"`
  and a `message`, bound or literal, so the control says its busy words once
  (`scanDoubleNamingSpinners`). `false`, another expression, the literal
  `inControl` and `bind-inControl` fail, and so do a blank literal `message`
  and a `[message]` bound to an empty literal: `''`, `""`, `null` or
  `undefined`, in any parentheses. A control that names itself is let
  through: one with a literal `aria-label` or `aria-labelledby` that is not
  blank, or a bound one that is no empty literal and no ternary with an
  empty branch, takes no name from what it holds, so its spinner says
  nothing twice. Only the innermost control's own label counts. Nothing is
  frozen. The run reads *Checked 2 shared spinner(s) inside a button, a link
  or a role="button" across 107 template(s), 0 of them in a control that
  names itself: 0 of the rest lack [inControl]="true" or a message*
  ([ADR 0295](ADR/0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md),
  [ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)).
- a `routerLink`, `[routerLink]` or `bind-routerLink` stands on an `<a>`, an
  `<area>`, an `<svg:a>` or a `<button>` (`scanLinksOffAnchors`). On any
  other element Angular adds a click and a tab stop and gives no role, no
  address and no answer to Enter: a stop the keyboard reaches and cannot
  press, which a screen reader calls nothing. A literal role does not clear
  it, since a role answers no key. Nothing is frozen. The run reads
  *Checked 15 router link(s) across 107 template(s): 0 of them stand on an
  element that is no link and no button*.

**A template is read where its outlet stamps it.** A spinner in an
`<ng-template>` is read in the control whose `ngTemplateOutlet` names that
template's reference, through a second template that stamps the first as
well, so the thirteenth and fifteenth rules see it wherever it is written.
A spinner two controls stamp is one hit, in the first that does not name
itself.

**A chip written as an attribute is the chip.** `<span mat-chip-option>` is
read as `<mat-chip-option>` by every rule that reads a chip. None stands in
the tree today; the thirteenth and fifteenth rules keep their three controls.

It reads the markup, so it cannot tell a useful label from a useless one, nor
whether the control a hidden indicator sits in really announces the state;
and it reads each tag alone, so an indicator under a hidden parent repeats the
attribute. Nor can it see a block that holds an option's icon beside other
nodes, which Angular projects whole into the label, or a menu button's name
built in TypeScript, nor a tooltip a directive's host binding adds, and a
literal `tabindex="-1"` passes the fifth rule although Tab skips it. The
sixth cannot see a name built in TypeScript, which its component spec holds;
a ternary with a branch that is not a quoted key; a field named by its
`<mat-label>`, which it counts and does not fail; a component stamped
through an outlet or a dialog; an item the list holds twice, whose `@case`
then renders twice; a name taken from `aria-labelledby`; text whose bare
keys sit beside a component or an element a binding fills, or beside an
`<img>` whose alt is bound to a constant that is no bare key, all read as
adding to the name; or the text a toggle or a chip projects when an
`[attr.aria-label]` sits on its host. The seventh cannot see a reference or
an id set in TypeScript or by a host binding, a bound or interpolated one,
an id declared twice or once per item, which leaves a reference ambiguous
rather than empty, or whether the element named holds any text. The eighth
cannot see a name written imperatively or by a host binding; whether a
component, a projection or a binding renders any words, each read as words,
which axe's `button-name` reads at run time in every pass over a real
child; a label null in a state in any shape but a branch of its top-level
ternary, or an `@if` on the label's condition spelled any way but it or its
negation; a name an `@for`, a `@let` or an `as` inside the control declares
again; what a chip projects into its trailing slot; or whether the name
says anything. The ninth cannot see what a
router outlet, a dialog or an `NgComponentOutlet` puts on one page; a
component whose selector is an attribute or a list; one component stamped
twice by a page, read as one; a control in an `<ng-template>`, read once
where it is declared; what a page projects into a component's
`<ng-content>`; an emit with an argument or an output under another name;
conditions apart in any way but a negation or one operand equal to two
strings, or through an `@else if`; a name an `@let` or `as` declares in two
blocks; two links to one route or two submits of one form, read as two
actions; and a control that acts through a directive the gate does not
name, a button with no `type` in a form, or a `<summary>` or `<label>` made
a control by its role. The tenth cannot see a name or a role written at run
time, a name a directive's host gives a group in a template, a name each
template that uses a component writes on its tag, two components declared
in one source, or whether the name says what is chosen. The eleventh cannot
see a name built in TypeScript; an `aria-labelledby` that is bound or
interpolated, names an undeclared or a doubly declared id, or names an
element in an `<ng-template>`; a control that shows no catalog key, as the
AI page's Auto sync switch, whose label beside it is its whole name; keys
inside one pointed element, read joined by a space, which errs toward a hit
in ja and tc and toward a pass in en; a placeholder the name fills from
another expression than the shown words; a field's control named by a
pointer, or a field of two labels or two controls, as a date range is;
shown words that are no catalog key; a mark inside the words; a class that
hides from sight bound or written as a variant; the order of two shown
keys; or keys under an `@case` or an `@for`. The twelfth cannot see a
reference read through a method or an `@let` alias, a click bound on a host
or in code, as the upload area's own zone answers its host's click and
guards itself in `onZoneClick`, a `<label>` that wraps the input or names
it, a bound `type`, an element HTML closes implicitly, or a `<` in a
block's parameters. The thirteenth cannot see a spinner another component's
template draws, as the shared `app-loading-spinner`, whose own spec holds its
binding; one in an `<ng-template>` handed on by an `*ngIf … else`, an
input, a query, an `@let` or a member of the class; a role bound or set by a host; or a control
of another kind: an element with another control's literal role, `link`,
`tab` or `menuitem` among them, a `mat-button-toggle`, a chip that acts
and a `mat-expansion-panel-header`. The fourteenth
cannot see a hidden flag inside no control; a bound `aria-hidden`; a tooltip
icon with no `aria-hidden` attribute at all, which `MatIcon` hides itself; a
second tooltip that stands on the control itself, or that an `@for` round one
flag stamps; two flags in arms of an `@if` inside an `@for`, which different
items can show at once; a component that carries the attribute and does not
list the directive in its imports, which its spec holds when it renders the
component with its own imports; a flag in an `<ng-template>` written outside the control that stamps
it, which the directive does not find either; or a role bound or set by a
host. The fifteenth cannot see a bound message that is empty when drawn,
from a method, a signal or a ternary; a bound label that is empty when
drawn, or an `aria-labelledby` that points inside the control, either of
which lets the spinner through; a shared spinner another component stamps
inside the control, or one in an `<ng-template>` that reaches it by
anything but an outlet that names its reference; or a control outside the thirteenth rule's set, a role bound or set by a host
among them. The sixteenth cannot see a `RouterLink` a directive's host
carries, or a navigation made in code from a click. The script's header lists
each limit, and for the last six what to do about it.

### A dialog is named by its title alone

Material names a dialog by its `mat-dialog-title`, through the container's
`aria-labelledby`, and `aria-labelledby` takes every word under the element
it names. The shared header, `app-dialog-header`, which 19 dialogs draw, held
its close button inside that `h2`, so each dialog was named for its title
and *Close*: *Note Close*, *メモ 閉じる*, *備註 關閉*, and a headings list
read the same words. The header's row is a `div` now. The `h2` holds the
title and any glyph beside it, which `mat-icon` hides, and the close button
stands beside the `h2`, so the dialog is named by the title's words. The
confirm, the currency code and the AI search dialogs write their own
titles, which hold words and, in the AI search, an `aria-hidden` glyph, and
no control.

And each one is a `dialog`. `MatDialog.open` spreads
`MAT_DIALOG_DEFAULT_OPTIONS` in place of Material's own defaults, not over
them, and the app's options named only the sizing and the two focus
settings, so no dialog carried a role or `aria-modal`.
`provideAppDialogs()` (`core/config/dialog.config.ts`) starts from
`new MatDialogConfig()` and changes three keys: the width, the max width,
and the focus trap's timing. The width is a named size, the window's whole
width on a phone, and the max width is always the config's
([layout.md](layout.md#dialogs), [ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md)). Focus moves into a dialog as it renders rather
than after its 150ms entrance, so keys typed straight after the press that
opened it reach the dialog, not the page behind. The old options gave the
app that trap by leaving the key out; it is kept now on purpose.

A dialog a menu's entry opened gives focus back to the menu's button when
it closes. The dialog returns focus to what held it as it opened, and that
is the entry, which has left the page with its menu by then, so focus fell
to the page: cancelling a row's Delete from its menu left a keyboard user
at the top (the third browser run). `provideAppDialogs()` carries the rule,
`returnFocusPastTheMenu`, beside its options: once the dialog has gone,
focus left on the page goes to the button whose `aria-controls` named the
menu. Focus the dialog could put back stays where it went, as where a dialog
was told where to return it, and the return carries the close's own origin,
a keyboard focus after Escape and a mouse focus after a click on the
backdrop, as the CDK's own restore would; that is read from the CDK, and no
spec pins it.

A datepicker a menu's entry opens is no dialog, and gave focus back to the
entry, which had left the page with its menu, so Escape or a pick left focus
on the page: the filters' day, month and year pickers under *Custom*, and
the period selector's month and year (the audit's row A61). Each now opens
through `openPastTheMenu`, which focuses the menu's button first, so the
element Material records, and focuses again as the picker closes, is still
on the page. After Escape or a pick, focus is on *Custom* or on the period
selector's calendar button, not on the chip's clear a pick reveals, since a
dialog gives focus back to what opened it
([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).
The calendar button says what it opens and is described by the period
chosen (*The calendar button says what it opens, and the period chosen*).

Each of those pickers also opens against the control its menu hangs from.
Material places a calendar against its picker's input. No field shows what
these pickers pick, so each has an input only because a datepicker cannot
open without one, and the inputs were `display: none`, a box of 0 by 0 at
the window's top-left corner: the calendar opened there, at 0, 0, over the
app's header and sidebar and away from the control that opened it (the
audit's row A32 for the period selector, and its draft
[F32](ui-audit/ledger-2026-11.md#f32-the-filters-custom-pickers-hang-from-a-hidden-input)
for the filters). Now the control stands in an anchor (`.picker-anchor`)
and the inputs (`.picker-origin`) lie over the anchor's box under
`visibility: hidden`, so they have the control's box and stay out of sight,
taking no focus and no press. On `/transactions` the three inputs lie in
*Custom*'s box, and each calendar opens with its top on *Custom*'s foot and
its left edge on *Custom*'s; the period selector's two lie in its calendar
button's. One partial, `src/theme/_picker-anchor.scss`, holds the rules as
two mixins that both stylesheets include
([dashboard.md](dashboard.md#the-period-selector-and-its-chip),
[ADR 0242](ADR/0242-a-picker-opens-against-the-control-its-menu-hangs-from-on-the-filters-too.md)).
Where the window has no room for a 296px calendar from the control's left
edge, a 320px window for one, Material's other positions and the CDK's push
decide (*Known gaps*).

Pinned in `dialog-header.component.spec.ts`, `dialog.config.spec.ts`,
`app.config.spec.ts`, for the menu's button
`transaction-list.component.spec.ts`, and for the pickers
`transaction-filters.component.spec.ts` and
`period-selector.component.spec.ts` (*What is tested*); no gate reads what
a title holds (*Known gaps*)
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).

## No page skips a heading level

A reader who moves by headings learns a page's shape from their levels, and
a level skipped reads as a section missing. A page's title is its `h1`, and
what stands directly under it sits one level down
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)):

- **Every card title is a heading.** The dashboard's card titles, the
  budget card's, the goal card's and each recurring rule's names, the Data
  page's five sections and the AI summary's title are `h2`. No template
  holds a bare `mat-card-title`: twenty-one card titles in eleven templates
  are `<hN mat-card-title>`, one level under what heads them. On `/ai` the
  four provider cards are `h3`s under the section's `h2`, *Cloud AI
  Providers*, and the other cards `h2`s under the page; each import record,
  each insight card, the narrative and the two cards each of spending
  analysis and monthly comparison are `h2`. A reader who moves by headings
  finds each one. What stood under them moved with them: upcoming bills' day
  header, the category breakdown's section title and the recurring list's
  two section labels are `h3`. A stylesheet that styled a title by its
  element selects `.mat-mdc-card-title` instead, the class Material sets on
  whichever tag carries the title: with the component's attribute it weighs
  (0,2,0) and outranks Material's own (0,1,0) in either sheet order, so the
  title keeps its look. `/ai`'s 16px `h2` stays smaller than its 22px `h3`
  card titles: the outline was the decision, and no look moved for it
  ([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md);
  each recurring rule's card, the audit's row A21,
  [ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)).
- **Each Settings section is headed.** The seven sections of the
  Preferences panel, theme, accessibility, app lock, reminders, weekly
  recap, usage statistics and security activity, are
  `<h2 class="section-label">`, at 14px and weight 500 as the span they
  replaced, their ids and every `aria-labelledby` that points at them
  unchanged. A panel's title sits in Material's `role="button"` header, so
  before this no heading named a section. Security activity's empty state is
  an `h3` under its section. The category manager's stays an `h2`: under
  `?panel=categories` the Preferences panel is shut, its body `inert`, and
  the heading a reader meets before the manager is the page's `h1`. The
  Dashboard layout's and the Categories panel's bodies have no heading of
  their own (*Known gaps*).
- **An empty state sits one level under what it stands under.** The shared
  empty state draws an `h3`; the seventeen that stand directly under a
  page's `h1` take `[headingLevel]="2"`, and those under a card title keep
  the `h3`: the AI summary's title is an `h2` under the dashboard's `h1`,
  and its empty state an `h3` under that.
- **A model's headings sit under the card's title.** `markdownToHtml` maps a
  model's `#`, `##` and `###` to `h1` to `h3`, and the summary's prompt asks
  for `## ` sections, so they landed as `h2`s beside the card's own `h2`
  title, and a `#` in the narrative would open a second `h1` on Reports.
  `holdHeadingsUnder(html, parent)` (`core/utils/markdown.utils.ts`) moves
  them under the card's level on both render paths, after the sanitiser
  too: the first becomes `h(parent + 1)`, each later one lands no more than
  one level under the heading before it, none goes past `h6`, and each keeps
  the look of the level it was written at. It reads the markup token by
  token, as the HTML tokenizer splits a page's body, so a heading tag inside
  a comment, an attribute value or a textarea's words stays as written.
- **The sign-in page's title is its `h1`**, set like every page's title:
  24px at weight 700 on a 32px line with 16px above it, in the app's sheet
  order as in Karma's, where Material's card sheet used to win in the app
  and draw it at 22px and 400. The card's own rule in `login.component.scss`
  outweighs Material's in either order, and the logo stands above the title
  (`order: -1`), where it stood under the tagline. The subtitle and the
  content lost the utilities that never showed in the app, so they too draw
  alike in both sheet orders.
  `material:check` fails a Tailwind utility on a card part that Material's
  card sheet overrides in the built app, read from the installed
  `card.mjs` and from running Tailwind over the repository's config, so the
  next such class fails the build, not a reader.
- **The welcome's outline is held**: an `h2` over each pane's `h3`, read by
  name, since the title's text carries its icon's ligature
  (`onboarding-dialog.component.spec.ts`, *heads the welcome h2 and each
  pane h3*).

**A page opens at `h1`.** axe's `heading-order` orders every heading of the
document and passes its first heading at any level, and Karma's page holds
no heading of its own, so a routed page whose `h1` had gone read as
ordered; `page-has-heading-one` judges the whole document and stays off.
`pageHeadingsOutOfOrder(root)` and `expectPageHeadingsInOrder(root, where)`
in `core/services/testing/axe.ts` take `headingsOutOfOrder`'s lines for a
root that stands for a page and add one, `heading-order: the page opens at
hN, not h1`, when the first heading a reader reaches is not an `h1`: the
first drawn heading that is not `visibility: hidden` and sits under no
`inert` or `aria-hidden="true"` element, at the level a reader hears,
`aria-level` over the tag. A root with no heading gives only the line that
says so, `heading-order: no heading found`, since an inapplicable rule
reports no violation. With the page header's `h1` made an `h2` by hand,
thirteen of the walkthrough's page runs failed
([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)).

The walkthrough runs the page's heading order once for each page it sweeps
whole, after the passes in both schemes, the redirect case's `/login`
included, and on `/reports` once more for each tab past the first, with
that tab's body alone shown: Categories, Monthly with its cards and again on
last month, when it draws its empty state, Insights, and Forecast before
its first rule and with its chart drawn. It also reads `/settings`' seven
`h2`s in the order the panel shows them. A fragment keeps
`expectHeadingsInOrder(root, where)`: the wizard's spec runs it over the
upload step. The rule is best practice, outside the WCAG run every sweep
makes, which is left as it was. With the Data page's first section put back
to `h3`, `npm run smoke` failed the walkthrough at `heading-order on /data`
with `Unexpected $[0] = 'heading-order (1): h3'`. Each site holds its
outline in its own spec's real-template block as well. Run 1 in the
browser, on 19 November 2026, found no skip on any page it walked, all five
Reports tabs and an empty account's pages included, and the browser run of
25 November 2026 read the new outlines of `/settings`, `/ai`,
`/import/history`, the five Reports tabs, the welcome and `/login` in order
(journey 128 in [e2e.md](e2e.md)).

## A transaction row is a button beside its controls

The row's first line — description and amount — is a native
`<button class="row-head row-activate">`, named *{description}, {amount},
{date}* (`transactions.rowLabel`). The row around it is a plain container: no
role, no tab stop, no listener in its template. Before
[ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)
the whole row was a `role="button"` holding the swipe drawer's buttons, the
menu trigger and the maps link, and a button's descendants are flattened away
for assistive technology.

- **The keyboard reaches the button; the pointer reaches the host.** Enter or
  Space on the button is one native click; a click anywhere else on the row,
  the category strip included, is answered by the component host's own click
  listener, which leaves a click on one of the row's own controls, or on the
  strip's scrollbar, to that control. Escape anywhere in the row closes the
  drawer.
- **The row is the pointer's target, and the button the keyboard's.** The
  button is its one line, 24px tall at the default text size, which is
  under the app's 40px floor for a target. It is not grown: a
  `min-block-size` of 40px would add 16px to every row in every list, and
  an `::after` spanning the 40px would reach over the maps link and the
  strip's scroller, controls of their own. The 40px square round the
  button lies inside the row, its top edge on the row's own, and a tap
  anywhere in it opens the row, but for a point on the menu or the maps
  link, which is that control's; a row that only shows opens nothing. The
  audit's target probes read the button through its row accordingly
  ([ADR 0276](ADR/0276-a-transaction-row-is-the-pointers-target-and-p3-reads-its-button-by-the-row.md),
  [the harness's README](ui-audit/tools/README.md)).
- **The strip is a Tab stop where it scrolls, and 24px tall there.** The
  second line, `.row-category`, carries `tabindex="0"` and a group's name
  only while it overflows. Its box was its one line, 21px at the default
  text size, under the 24px WCAG 2.5.8 asks of a target; a strip that
  carries a `tabindex` now has `min-block-size: 24px`, its chips at its
  middle. A strip that shows all it holds is no control and keeps its
  line, so only a row whose strip scrolls grows, by 3px at the default
  text size and by nothing at Extra large
  ([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)).
- **The menu comes first, and names its row** — *More actions for
  {description}* — because it no longer sits inside a named row. It precedes
  the row button in DOM order, which is Tab order: the list's reserve rules
  need `.row-actions` as the surface's first child.
- **A split part says so.** The button's `aria-label` replaces its content's
  name, so on a split part the button points at the split badge with
  `aria-describedby`.
- **The ring is drawn on the row**, inset, through
  `.transaction-row:has(.row-activate:focus-visible)`, which
  `a11y.frame-ring` in `src/theme/_a11y.scss` writes for the row, the
  upload area and the filter panel's two pills round their text boxes
  alike, clearing the control's own ring.
- **The maps link is a 24px target, and its row no taller.**
  `.location-link` has `min-block-size: 24px` in a row and in the table.
  In the table it takes the growth back with a negative block margin. In
  a row it sits in the category strip, which clips: a strip with a link
  and no `tabindex` grows to hold it and takes the growth back the same
  way, and the link's focus indicator is drawn inside its box
  (`outline-offset: -2px`), where the strip cannot clip it. A browser
  without `lh` or `:has()` leaves the row 3px taller
  ([ADR 0320](ADR/0320-the-windows-cap-counts-the-rows-the-list-shows-the-date-header-never-reads-none-and-a-rows-maps-link-is-a-24px-target.md)).
- **The table's Date header never reads `aria-sort="none"` over rows in
  date order.** It turns between `descending` and `ascending`, one press
  each way. Description and Amount go ascending, descending, cleared, and
  the press that clears one hands the order back to the Date header,
  which reads `descending` again (ADR 0320).

`a11y.frame-ring($frame, $control, $offset)` is included at the top level of a
component's stylesheet, with the frame's and the control's selectors, since its
high-contrast rule reads `:host-context(.high-contrast)`. The frame is no
control and never matches `:focus-visible` itself, but the whole frame is what
a keyboard user is choosing, so the mixin rings it while the control inside has
keyboard focus; any other control in the frame keeps its own focus. The offset
is the caller's, inset where the frame's container clips at its edge and
outset where there is room, and the mixin states its own 3px under high
contrast, because `styles.scss` widens rings there by matching
`:focus-visible`, which the frame never does.

## A focused control shows one indicator

Every Material button, of every kind, text, flat, stroked, raised, tonal,
icon and the FAB, shows Material's own focus indicator while it has keyboard
focus: a solid line 2px wide, 3px under high contrast, in the button's own
text colour, drawn inside the button. Material draws it as the `::before` of
a span inside every button and leaves it hidden until asked, and
`src/styles.scss` asks, on `.mat-mdc-button-base`
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
Before, Material cleared its icon buttons' outline, and a focused one was
marked by its 12% state layer alone.

- **The text colour**, because the button's label or glyph already reads in
  it against what the button sits on, so the line reads wherever the button
  does. No one colour does that on every surface a button sits on: the
  app's `--color-primary` outline scored 2.60:1 round the clear button on
  the dark period chip, and 1.09:1 inside the filled picker button.
- **Inside**, because a line drawn outside a button meets whatever is round
  it. Material draws this one a few px past the edge of a flat, raised,
  stroked or tonal button and the FAB, where the label's colour meets the
  page rather than the fill (a flat button's white label on a white card is
  1:1), and where a parent that clips its overflow cuts it off. A `margin: 0`
  at (0,3,1) takes Material's offset back, over its own (0,2,1); the FAB's
  line keeps the FAB's corner. Text and icon buttons already draw it inside.
- **An icon button's 12% focus state layer goes.** It tinted the fill under
  the line, and took a pinned answer's pin on dark `--surface-muted` from
  3.99:1 to 2.86:1.
- **The app's outline gives way** on a Material button, at (0,2,0) over the
  app's own `:focus-visible` at (0,1,0), whichever stylesheet reaches the
  page first, since the app and Karma load them in opposite orders. The rule
  sits under `@media (forced-colors: none)`, so forced colours keep the
  outline Material draws there.
- **A held button**, disabled but kept focusable so a keyboard user reaches
  it and the hint that says why it is held, draws its line in
  `--mat-sys-on-surface-variant`: in its 38% label colour the line scored
  2.2:1 to 2.7:1.
- **A framed control shows one outline.** `a11y.frame-ring` hides the
  indicator of the control it frames as it clears that control's outline,
  so Browse, inside the upload area's frame, shows one outline, not two.

**Every other Material control the app focuses shows the same indicator.**
Chips, menu items, tabs, switches, checkboxes, radios, button toggles, step
headers, the sidebar's links, expansion panel headers, calendar cells and
an open select's active option were marked, focused, by Material's 12%
state layer alone, 1.19 to 1.27:1 on what they sit on where the audit read
them, since Material's own
`outline: none` ties the app's `:focus-visible` and loads after it in the
app, or, on menu items and the sidebar's links, clears it at `:focus` at
(0,2,0), which outranks it in either order. The buttons' rule in
`src/styles.scss` names all thirteen kinds, and the budget form's alert
slider as a fourteenth, 3px under high contrast, and the app's outline gives
way on the seven focus
targets beside the buttons' at (0,2,0), under `forced-colors: none` as the
buttons' clear stands
([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md);
the audit's row A28,
[ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)):

- **A calendar cell's line is pulled inside the cell's circle** and rounded:
  Material draws it outside, where the chosen day's line read 1.22:1, 1.10:1
  in dark. Pulled in, the chosen day reads 6.48, 7.74 in dark.
- **A switch that is on carries a band.** Its line crosses the primary
  track, where it read 2.42:1, 1.27:1 in dark, and no one colour reads 3:1
  on both the page and the track. An inset band in
  `--mat-sys-on-primary`, as wide as the line, stands inside it, so the line
  reads on the page round the handle (13.21, 9.52 in dark) and the band on
  the track (5.45, 6.18 in dark): a two-colour indicator (WCAG C40).
- **A slider's thumb carries the same band.** The alert slider was left out
  of the rule at first: a focused thumb showed Material's 20% primary tint
  and its discrete value bubble but no line, its input painted at opacity 0.
  The round line about the thumb crosses the primary track and the tip of
  the primary value bubble, where it read 2.34:1, 1.54 in dark, so the
  switch's band stands inside it: the line reads on the page round the thumb
  (11.26, 9.45 in dark) and on the inactive track (10.28, 7.57 in dark), the
  band on the bubble and the active track (4.81, 5.19 in dark). Karma reads
  it; no browser run has.
- **A chip's indicator stays just outside the chip**, where Material draws
  it and it reads 8.56:1 or better on the page or the card; a chip with a
  trailing action, a tag with its remove, takes `position: static` on its
  label, so the chip, not the label, holds the line, which the label had
  cut off.
- **A radio shows the indicator after a mouse click too**, since Material
  keys it on any focus, and a select opened by the mouse or a touch shows it
  on its active option, the chosen one or else the first. Both are decided,
  and pinned. A slider's thumb shows it after a click as well, since
  Material marks the thumb focused on any focus; that is pinned too.
- **The table's sort headers keep Material's 1px underline**, computed from
  their tokens at 6.93 to 14.62:1 and not rendered.
- **The import's Review step header takes no fill.** Material moves focus to
  the next step's header after Continue, by mouse or by Enter, and filled a
  program- or keyboard-focused header with a grey block, 1.27:1 on the
  header row, 1.32:1 in dark. The wizard's stepper sets its focus state layer
  to transparent, and keyboard focus there shows the indicator inside the
  header, whose `overflow: hidden` cuts none of it (16.27, 18.73 in dark).
- **In forced colours a sidebar link's indicator is drawn 4px inside the
  link**, clear of the outline that marks the page's own link.
- **The upload area's drag handle takes no focus**, by decision: a photo's
  row menu, with *Move up* and *Move down*, is its keyboard path, and
  *leaves the drag handle out of the tab order and each menu button and
  remove in it* holds the tab stops.

No control's tint was zeroed: a state layer was to go only where it took the
line under 3:1, and none did. Hand-rolled controls keep the app's outline.
`src/app/focus-indicator.spec.ts` reads the rules from the stylesheet and
measures the rendered line through `readIndicator` and
`expectIndicatorInEveryPalette` (`core/services/testing/focus-indicator.ts`)
in the four palettes, with Material's focus state layer laid under it, at
3:1 or better on what it is drawn over and cut off by nothing: no box on the
indicator's containing-block chain whose overflow or paint containment cuts
the line off, and no ancestor's clip-path (`clippedBy`,
[testing.md](testing.md#a-focus-indicator-from-the-cssom)). The helper also
requires the show rule to hold and the focused element's own outline to be
`none`. The reading leaves Material's `cdk-keyboard-focused` class on a
button as it found it. On their own fill, in Karma, plain
and dark, a flat button's line reads 4.97 and 6.32, a text or stroked
button's 5.45 and 7.50, a raised button's 5.18 and 8.58 and the FAB's 5.96
and 5.50; of the other controls the lowest are a checked button toggle,
6.18 and 5.40, the period selector's checked *This Month* in its real
template, 5.43 and 4.43, and a slider's band on its value bubble, 4.81 and
5.19. Specs read it on their real templates, through the
same helper: the filter panel's, on Save and Cancel in the save pill, on
each suggestion's remove, on the Custom menu's items and on a tag chip and
its remove; the answer history's, on an open row's pinned pin; the goal
card's, on Edit and Delete; the header's, on the shortcuts hint's dismiss;
the period selector's, on its quick ranges; and the wizard's, on a focused
receipt-or-statement chip, picked or not. Run 1 in the
browser, on 19 November 2026, read the line after a real Tab onto eleven
buttons: drawn inside, 2px and 3px under high contrast, in the button's
text colour, from 4.94:1 up in all four palettes. The browser run of 25
November 2026 read a switch that is on, a tab, a menu item, a picked import
chip and a Settings panel header by real Tab, in dark: the indicator drawn,
solid 2px in the control's own colour, its outline `none`, the switch's
band in place and the chip's indicator outside the chip (journey 127 in
[e2e.md](e2e.md)).

**Forced colours are rendered in a local run.** `npm run test:forced-colors`
runs `**/*.forced-colors.spec.ts` under `karma.forced-colors.conf.cjs`, the
builder's Karma configuration with a ChromeHeadless launcher started with
`--force-high-contrast`, which forces colours on macOS, and without the
HTML reporter, as every run is; `test:ci` leaves the
pattern out, so CI never runs it. The lane holds four files and thirty-one
cases. `focus-indicator.forced-colors.spec.ts` holds nine: *runs in forced
colours*, red where the launcher forces nothing; *a focused Material button
keeps an outline*, for the text, flat, stroked, raised and icon buttons,
which Material outlines in a solid line there; *a focused link draws its
indicator 2px or more inside the outline that marks the page's own link*;
five under *a button in forced colours*, which hold a resting filled button's
boundary, Material's 1px solid outline off its face, on a flat, a warn and a
raised one, and a warn button's boundary and words to its primary twin's
([ADR 0247](ADR/0247-a-filled-buttons-boundary-in-forced-colours.md)), a resting stroked button's one line, its 1px border
with no outline round it, a resting FAB's, mini FAB's and the transactions
page's Add's boundary, the transparent border Material lays on `::before`,
which forced colours paint, and the solid line over a dialog's row of
buttons, each off the surface it stands on
([ADR 0319](ADR/0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md)); and the narrow toggle row's band (*Active state is never conveyed
by colour alone*). `state-cues.forced-colors.spec.ts` holds six: its own
*runs in forced colours*, and the four states of *A state shows without its
colour*, the saved row once in the phone list and once in the table, each
mark read against the surface painted under it. `shell-lines.forced-colors.spec.ts`
holds three: its own *runs in forced colours*, and the shell's stale line
and offline line, each a box with a solid edge on four sides where its
fill is not painted. `card-shape.forced-colors.spec.ts` holds thirteen: its own
*runs in forced colours*, a card's edge and corner, elevated, filled,
outlined, a stat card's and one inside another card ([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)),
the one edge of each of the six cards that draw a border of their own, and
the colour of an elevated card's line.

**A card draws one edge in forced colours, at its own corner.** Forced
colours paint the transparent 1px border Material lays over an elevated or a
filled card on `::after`, which is that card's edge there. The six cards that
draw a border of their own drew both, two lines on one corner, and on the
sign-in card one at 24px with the other inside it at 16px. Under
`@media (forced-colors: active)` a rule in `src/styles.scss` takes that
`::after` out of the forcing (`forced-color-adjust: none`) and colours it
itself: transparent where the card sets `--high-contrast-card-edge:
transparent`, the opt-out high contrast reads (*High contrast is not a second
theme*), and `CanvasText`, round the card's own corner, where it does not. A
card that draws a border of its own sets that property once and shows one
edge in both modes.

## The category dot says where its grade came from

The dot beside a review card's category chip is a graphic with a name of its
own (`role="img"`), and its name is its tooltip. It used to read *High
confidence (95%) — the AI is confident about this category* for a category
answered from memory, and *(100%)* for one the reader had picked: a figure
nothing had measured, said aloud. The name now says where the grade came
from, *You filed this merchant here before*, *You picked this category*,
*This category comes from the backup* and the rest, and quotes a percentage
only for a categorizer answer that carried its own
([import-fields.md](import-fields.md#what-the-chip-says-of-its-grade),
[ADR 0190](ADR/0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md)). The colour still follows the grade, and still owes 3:1 to the card
around it in both themes (`category-suggestion.component.spec.ts`).

A categorizer's answer names who suggested the category and quotes its
number without vouching for it: *Suggested by the AI, which was
{percent}% sure of it*, *Suggested by the AI, which was only {percent}%
sure — check that it fits*, and *The AI was only {percent}% sure of this
category — check it, or pick another*, which asks the reader to check the
category the chip still shows. An answer that carried no number reads
*Suggested by the AI — check that it fits* (`import.categoryFromModel`) and
quotes none. A word that claims confidence stands only inside a quote of the
AI's own number, in every locale, which the spec holds
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).
The dot is a 10px span with no tab stop, so a keyboard reaches its
sentence only through the accessible name (*Known gaps*).

A flagged amount or date is named the same way: by why it is doubted, with a
percentage only where a model reported one
([receipt-import.md](receipt-import.md)). An amount the device's text parser
doubted says what made it doubt, a figure set aside as cash, one in
parentheses, a count, a discount or a missing currency mark, in the name of the
card's amount button and of the form's flag, which is also the tooltip each
opens. In the form, another amount typed takes the flag away, and its tab stop
with it, while focus is in the field
([ADR 0323](ADR/0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md)).

## A filter date says why it is refused

The transaction filters' compact grid has no room beneath a field, so
Material's subscript is hidden there, and text that is no date in From or To
showed the error outline alone. Each input is described by a text of its own,
kept off the screen with the app's `visually-hidden` mixin: empty while the
field reads as a date, *Enter a valid date.* once the reader has left it
holding a parse error, and announced politely as it appears. It is filled
when the outline is drawn, not on the first keystroke, since every first
keystroke of a date is text that is no date
([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)).

That holds on every entry, not the first alone. A control stays `touched`
after its first blur, and Material's error state follows `touched`, so a
field left once before was refused, outline, `aria-invalid` and reason
together, at the first keystroke of a new entry. Each field now keeps a
signal that its text is being typed, set by the input's own `input` event
and cleared on `blur`, and an `ErrorStateMatcher` of its own
(`startRefused`, `endRefused`) that shows the field as refused when it is
invalid and touched and not being typed in; the reason's `@if` asks the
same matcher. While the reader types, the description is empty,
`aria-invalid` is `"false"` and no outline is drawn; leaving the field with
text that is no date says why, each time. Typing holds the refusal back,
not focus: a reader who Tabs back to a field that still holds refused text
keeps the reason until a key changes it, and a day picked from the calendar
clears it
([ADR 0225](ADR/0225-a-filter-dates-refusal-waits-out-every-entry.md)). Pinned in `transaction-filters.component.spec.ts`, under *text that
is no date* and its describe *on every entry, not the first alone*, for
From and To in en, ja and tc, and, on the routed
page with an axe pass, in `app.smoke.spec.ts`. A change of language or of
date format revalidates every date field with a calendar, so a parse error
read under the old format is read again under the new one, and a reason
left standing is said in the new language
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).

## A tag grid holds only its rows

A `mat-chip-grid` with a chip in it has the `grid` role, which may hold
only rows. The Tags field of the transaction form and of the filters kept
its text input inside the grid, after the chip rows, and axe reported
`aria-required-children` on each as soon as it held a tag: *Element has
children which are not allowed: input*. The input now stands directly after
the grid, inside the same form field and still bound by `matChipInputFor`,
which Material allows, and the field's infix is a wrapping flex row
(`.tags-field`), so the input shares the last chip's line where the field
has room and takes the next where it has not, as before
([ADR 0224](ADR/0224-the-chip-input-stands-after-its-grid.md)).

Enter and a comma still add a tag, a chip's remove takes it away, and
Backspace in the empty input moves focus to the last chip. The field's
label still points at the input, and a click on the field focuses the
input with no tag and a chip once there are tags. Shift+Tab from the input
follows the Tab order; inside the grid it jumped to the last chip (*Known
gaps*). With text typed and no tag yet the grid has its role and no row,
which axe files as incomplete, not as a violation. Pinned in
`transaction-form.component.spec.ts` and
`transaction-filters.component.spec.ts`, each under *the Tags input, which
stands after its chip grid (real template)*.

## The filter panel's text boxes say what they are for

The search box is named *Search transactions*
(`transactions.searchBoxLabel`; ja *取引を検索*, tc *搜尋交易*), its
placeholder's own words without the ellipsis. A placeholder is no name, and
it goes as soon as the box holds a query; the placeholder stays, as the
hint it was.

The save-search box opens holding the query as the name it offers, so a
placeholder in it showed only once the box was emptied, and was all a
screen reader had to name it by. A caption now stands above the box inside
its pill, *Name for this search* (`transactions.saveNameLabel`; ja
*この検索の名前*, tc *此搜尋的名稱*): a real `<label for>`, whose `for` names
that panel's box alone, shown whatever the box holds, and the box's name.
The placeholder and its key are gone. The caption takes the panel's hint
look, `--text-muted` at `--text-xs`, and wraps rather than being cut; the
pill grows from 48 to 60px, and Save and Cancel keep 40px inside it. The
caption reads at AA on the pill in the four palettes; run 1, on 19 November
2026, measured 6.87, 9.37, 5.84 and 11.12 to 1, plain, high contrast, dark
and dark high contrast. Pinned in `transaction-filters.component.spec.ts`
by *names the search box with its placeholder taken away* and the describe
*the save-search box's caption (real template)*, in en, ja and tc
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

## Smart Search's box is named by the question above it

The Smart Search dialog's box had no name but its placeholder, *Ask about
your transactions…*, and on a phone the box cut it: at 320px in English at
text size 1 it showed *Ask about your tra* beside *Search* (the audit's row
A63 and its draft
[F27](ui-audit/ledger-2026-11.md#f27-field-prompts-are-cut-on-a-phone-and-smart-searchs-box-is-named-only-by-its-placeholder)).
The question now stands above the field as a real
`<label for>`, `aiSearch.questionLabel`: *Ask about your transactions*, ja
*取引について質問*, tc *詢問你的交易*, the placeholder's words less their
ellipsis. It is the box's name, shown whatever the box holds, and it wraps
to a second line where the dialog's body is too narrow for one. The box has
no placeholder, and `aiSearch.placeholder` is gone from the three catalogs.

The examples line under the row, `aiSearch.examplesHint`, was a paragraph
nothing tied to the box. The box now points at it with a literal
`aria-describedby`, so the examples are the box's description, and the box
takes focus as the dialog opens with its name and its description. Both
ids are literal, `ai-search-question` and `ai-search-hint`, and the seventh
rule of `icon-labels:check` holds each to an `id` in its own template. The
label takes the look of the Accessibility section's row labels, `--text-sm`
at weight 500 in `--text-secondary`, and reads 9.80 to 1 on the dialog in
light and 14.97 to 1 in dark. The dialog is taller by the label, 20px at
text size 1 and 26px at 1.3 where the question takes one line.

Pinned in `ai-search-dialog.component.spec.ts`, describe *the question
above the box (real template)*, in the catalogs' own words: *names the
search box by the label above it, with no placeholder, and describes it by
the examples line, in en*, and in ja and tc; *stands the question whole
above the field in a 272px body at text size 1, in en* and its eleven
siblings, in a 272px and a 240px body at text sizes 1 and 1.3; and *wraps
the question to a second line in a body too narrow for one, and cuts
nothing, in en*, and in ja and tc. Its colour is held in *colours*, by
*paints the question above the box at AA or better on the dialog, in both
themes*
([ADR 0237](ADR/0237-smart-searchs-question-is-a-label-above-its-box.md)).

## The filter panel hands focus on when its controls go

A focused control that its own handler takes off the page drops focus to the
page, and a keyboard user starts again from the top. The transaction filters
had three such places
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)):

- **Clear all** goes once nothing is left to clear. Focus goes to the filter
  toggle, which stays, heads the panel it opened and then reads *Filters*
  with no count; not to the search box, whose focus opens the recent
  searches under it. The panel clearing itself on load, to show every
  transaction, moves no focus.
- **A suggestion applied from the keyboard**, reached by ArrowDown and
  pressed with Enter, goes with the panel that held it. Focus goes back to
  the search box, where a pointer tap had left it all along.
- **The save-search box** takes focus as it opens, with the query it offers
  as the name selected, so a typed name replaces it and Enter alone keeps
  it. Enter, the box's Save or Cancel, Escape, or a second press on Save
  search closes it, and focus goes back to Save search. Once an emptied
  query has taken Save search away too, there is nothing to save, so only
  Cancel and Escape close it, and focus goes to the search box, whose focus
  opens its suggestions, as it does under any empty query. The second press
  closes it the way Cancel does because a tap focuses nothing in WebKit
  (Safari and the iOS app), so focus would still be in the box the press
  takes away. An Enter or an Escape that ends an IME composition is the
  IME's. The Enter that saves is cancelled, since its keypress would
  otherwise press Save search, which holds focus by then. Save search says
  with `aria-expanded` whether the box is open, as the filter toggle does,
  and the box's own button is named *Save* (`common.save`): while the box
  was open, both read *Save search*, and the first closes the box unsaved
  (the third browser run). A voice command for Save search still closes the
  open box unsaved, as a disclosure does.

Each goes through `focusWhenRendered` (`shared/utils/focus-when-rendered.ts`),
the one helper for a hand-off made once a render has settled
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).
Forty components call it today: the upload area, the review card,
the household pages, the dashboard layout settings, a split's parts, the
receipt viewer, the note translation lens and the transaction list, as
before; the dashboard's card menu after a move, the dashboard after a hide
and on the weekly recap, the transactions page's totals through a
calculation and a Retry, the
list's select toggle after a run and the period chip's clear, which focused
straight from a render hook until
[ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md);
and the hand-offs the whole-app audit added, after a delete in six more
lists, in the PIN form and the lock screen, in the welcome and in the
camera, and after the budget alert's close
([ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md));
and since 26.12.192 the weekly recap's dismiss and Smart Search's *Past
answers*, and later the shell's stale line, Settings for the panel a
`?panel=` opens, `app-load-failed` and Spending Patterns among others, with
two callers that are not components: `PageArrivalService`,
which focuses a page's heading on arrival, and `landOnSection`
(`shared/utils/land-on-section.ts`), which brings a linked section into view
and focuses it.
A held Enter presses once: the helper drops the repeats of Enter and Space
held across a hand-off until the key is let go or pressed afresh, so no
repeat folds the panel Clear all left open or opens the box a close has
just shut, and a held *Move down* no longer reopens a dashboard card's menu.
A held Enter on the filter toggle itself still opens and closes
the panel on every repeat, as any toggle does. Each text box's pill draws
the ring while the box has focus (a text box matches `:focus-visible` on a
click as on a key), 2px solid `--color-primary` at a −2px offset and 3px
under high contrast, through `a11y.frame-ring`, since the box's own
`outline: none` outranks the app's ring and a focused box showed only its
caret; the save box's caption sits inside its pill, so the ring takes it in
too. Save search, and Save and Cancel in the save box's pill, show a
Material button's focus indicator (*A focused control shows one
indicator*). Pinned in
`transaction-filters.component.spec.ts` by the describe *focus after Clear
all, a suggestion or the save-search box takes the pressed control away
(real template)* and its nested *an Enter held down through the hand-off*,
*the save-search box, as it opens* and *Save search and the box it opens,
told apart*, and by *the two text boxes' ring (real template)*. A
suggestion's own remove still drops focus (*Known gaps*).

`npm run lint` refuses a focus moved inside a render hook in app code,
anywhere in the hook's arguments, a phase object included, unless it stands
in the function declared as `focusWhenRendered`. A render hook is
`afterNextRender`, `afterEveryRender` or `afterRenderEffect`, the three
Angular exports, by its bare name or off a namespace. What is refused
inside one is a member named `focus` or `focusVia`, plain or computed
(`el['focus']`), used as a function: called, an optional call included;
with `.call`, `.apply` or `.bind` taken off it; or handed on as an argument
(`afterNextRender(el.focus)`). A member only read through passes, since a
component keeps its focus context in a field named `focus` and a hook reads
`this.focus.injector` off it, and so does that context handed to
`focusWhenRendered`. The rule sits in the list every block of
`eslint.config.js` over the app's `.ts` files takes, and
`scripts/check-lint-guards.mjs` holds it in all four, its self-test passing
185 cases ([ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)). Upcoming Bills focuses a bill row from a render hook through a
method, which the rule does not read, and stays outside the helper by
decision: the row is `tabindex="-1"`, which a held key cannot press, and
moving it would need focus options and a callback the helper does not take
([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md);
*Known gaps*).

## Focus stays in the list after a delete

A confirmed delete takes its row off the list, and with it the control that
held focus: the confirm gives focus back to the row's menu button, which
leaves with the row. Once the row has gone, and only if focus fell to the
document, focus goes to the first of these that is drawn
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
[ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)):

1. the menu button of the row that followed it, as it was last listed;
2. the menu button of the row before it;
3. the menu button of the row now at its index;
4. the menu button of the row before that index;
5. the empty state's button;
6. the Retry of a load that failed.

The hand-off lists each row's two menu buttons, `.action-btn` in the
desktop table and `.row-menu-btn` in the phone list, since only one view
renders and which one can change while the confirm is open. The list has no
heading to fall back on, and its select toggle shows only for an account in
a household, so neither is a landing.

- **The row's neighbours are followed, then its place.** The deleted row's
  arm keeps the ids of the rows on either side of it beside its index
  (`RowPlace`, read by `placeOf`), read again as the confirm closes and kept
  fresh while the row is listed, so rows that load above it, or are trimmed
  from above it, in the same change it leaves in no longer move the landing:
  a prefetch did, by the index alone. Deleting the last loaded row while a
  next page lands in that change now lands on the row before it, where the
  index gave that page's first row.
- **The row leaves at once.** The page hides a confirmed row while its
  delete waits out the Undo window
  ([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)),
  so the hand-off runs as the confirm closes. It waits only while the list
  is loading, a list left with no row, no empty state and no failed load;
  it used to wait for good behind a failed page.
- **A failed load's Retry is the last landing, and focus stays with it.**
  The list's own Retry, in place of every row under a first load that
  failed, is the landing even with rows left; a failed previous or next
  page's Retry is one once no row is left. While focus rests on a Retry the
  delete is still followed, so when that Retry leaves for its load, by the
  reader's press or by the delete's own refresh as its window ends, focus
  goes on to a row, the empty state or the next Retry, and a held Enter's
  repeats press nothing there. A load that fails while focus is anywhere in
  the list hands focus to the list's Retry once it renders, delete or not
  (`focusRetryInPlaceOfRows`); with focus outside the list, as on a first
  load, it moves nothing.
- **The swipe door lands where a menu does.** The drawer shuts as its Delete
  is pressed, which hides that button and moves it off-canvas, so a confirm
  the drawer opened, cancelled or not, gives focus to the row's
  `.row-menu-btn`.
- **A row that comes back is offered focus.** Undo, or a delete that
  failed, lists the row again; the list scrolls to it and puts focus on its
  menu button if focus fell to the document or was left in a notice
  Material has started to take down (`mat-exit` on its container), as the
  Undo notice just pressed is: it keeps focus while it plays its way out
  and then drops it. On a phone while rows are being chosen, the row shows
  its checkbox in place of its menu button, and the checkbox is offered
  focus last. Focus in a notice still up stays there: a failure lands late,
  when the notice up is the next row's, whose Undo the reader may be about
  to press. Focus the reader has put anywhere else stays there too, and a
  later delete still waiting to hand focus on decides instead. With a dialog
  open over the list the row comes back with no scroll and no focus: the
  reader is in the dialog
  ([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)).
  Ctrl or Cmd+Z brings the row back the same way: the list scrolls to it,
  and focus stays where the chord was pressed, since nothing dropped it
  (*Announcements*).

Every hand-off here goes through `focusWhenRendered` with `onlyIfDropped`.
Pinned in `transaction-list.component.spec.ts` by the describe *focus after
a dialog a row menu opened (real template)*, through the desktop actions
menu, the phone's trailing menu and the phone's swipe drawer, and its
nested *when the page hides the row the moment its delete is confirmed*,
with *hands focus to Retry when the only row leaves a list whose next page
failed*, *moves focus from the row it was handed to onto Retry when the
refresh after the delete fails*, *follows a press of that Retry to the next
Retry when the page fails again, and to the first row once it loads*,
*cancels a held Enter's repeats on the Retry it handed focus to* and *lands
on the row that followed when rows load above it in the change the row
leaves*, each from all three doors.
`delete-undo.smoke.spec.ts` deletes by keyboard through the real menu and
confirm against the emulators, and finds focus on the row now in the
deleted row's place and back on the row after Undo. Run 1 in the browser,
on 19 November 2026, deleted from the desktop menu, the phone's menu and the
swipe door, and found focus on the menu button of the row now in its place
each time, and on the row's own after Undo. The emulators cannot fail one
page on demand, so the Retry landings are held by the unit cases alone.

**An edge row's Retry leaves focus on the row beside it.** A Retry above or
below the rows leaves as its page starts to load. When it held focus, and no
delete is being followed, focus goes to the first row for the edge above and
to the last for the edge below: the row's menu button, or its checkbox on a
phone while rows are being chosen. If the page fails again focus goes back
to that Retry; if it lands, or the press opened no fetch, focus stays on the
row. A delete confirmed meanwhile decides instead. With no row listed the
landings are the list's own Retry's. Pinned in
`transaction-list.component.spec.ts` under *an edge row's Retry*
([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

**Six more lists hand focus on after a delete.** A deleted budget, recurring
rule or category hands focus to the menu button of the card or row now in
its place; a deleted feedback entry, saved answer or import record, to the
delete of the entry, answer or record now in its place. Each used to drop
focus to the page with the confirm (the audit's row A06,
[ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md));
each spec holds it, *hands focus to the menu button of the card now in its
place* in the budgets' and the recurring rules', and its kin in the other
four.

**Six more actions hand focus on** (#576, the audit's draft
[F13](ui-audit/ledger-2026-11.md#f13-focus-falls-to-the-page-after-a-first-add-clear-history-a-preview-delete-or-the-recaps-dismiss-and-a-budgets-tab-link-leaves-it-on-the-old-tab)).
Five took away the control that
held focus and moved nothing, so focus fell to the page; the sixth, a tab
link, left focus on a tab Enter could no longer choose, or let it fall with
the tab body it took away. Each goes through `focusWhenRendered`
with `onlyIfDropped`, so focus the reader has put anywhere else stays:

- **A first transaction** added from an empty state lands on the new row's
  menu button, once the list has refreshed and every dialog has closed
  (`TransactionsComponent` hands the new id to the list's `rowAdded`, modelled
  on its `rowBack`). When the filters hide the new row and no row is left, it
  lands on the empty state's button. Focus a dialog gave back to the page's
  heading after `?action=add` counts as dropped. When the filters hide the row
  but other rows are listed, nothing lands and focus stays where the dialog
  left it.
- **A first budget** lands on its card's menu button (`.budget-grid
  .menu-btn`), driven by the list rather than the form's close, since offline
  the form can close before the write lands.
- **Clear history** on `/import/history` goes with the list it clears, and
  lands on the empty state's *Start Import*.
- **A delete in Smart Search's *Past answers*** lands on the next answer's
  delete, else the one before, else the search box.
- **The weekly recap's dismiss** lands on the first Tab stop after the recap,
  read from beside its empty host as the budget alert's close reads it (the
  shared `afterElement` in `shared/utils/next-tab-stop.ts`), and on the page's
  heading when nothing follows. The budget alert's close beside it still lands
  on the next Tab stop, which is the recap's dismiss when the recap shows; that
  is left as it is, by choice, and `BudgetAlertBannerComponent.dismiss` says so.
- **A Budgets tab link** (a budget notification's `/budgets?tab=`) that
  arrives while focus is on one of the strip's tabs moves focus to the tab it
  opens, as Reports' already did, so Enter and the arrow keys start from the
  tab that shows. On Budgets and Reports both, a link that arrives while focus
  is inside the tab body it takes away hands focus to the tab it opens once
  the render has settled, where it used to fall to the page. Focus anywhere
  else, the page's heading included, is left, and a link to the tab already
  shown moves nothing.

**The welcome's close lands on the heading.** The first-run welcome opens on
a full load over a page with nothing focused, so it has no control to give
focus back to, and its close used to leave focus on the page. Now, once the
close has rendered and every dialog has closed, the add form or the camera
its *Add* and *Scan* exits open included, and only if focus has dropped by
then, the shell hands it to the page's `h1` (`MainLayoutComponent`); focus
the close left anywhere else stays, and nothing is focused under a dialog
still open.

Pinned through the real templates in `transactions.component.spec.ts` (*the new
row after an add*), `budgets.component.spec.ts`,
`import-history.component.spec.ts`, `ai-search-dialog.component.spec.ts`,
`weekly-recap.component.spec.ts`, `next-tab-stop.spec.ts`,
`dashboard.component.spec.ts`, `reports.component.spec.ts` (the link from
inside a tab's body) and `main-layout.component.spec.ts` (the welcome), and
against the emulators by
`routes-arrival.smoke.spec.ts`'s first transaction and first budget. The
browser run of 2026-12-07 read each landing (journey 152 in [e2e.md](e2e.md)).

## Nothing focused stays under the Undo notice

On a phone the Undo notice stands over the bottom of the list's scroller, at
y 692 to 740 in a 375 × 812 window, and a hand-off after a delete, or a Tab,
could put focus on a control it covered (WCAG 2.4.11, Focus Not Obscured).
While a notice with an action is up, `NotificationService.withAction` keeps
whatever takes focus clear of it (`keepClear`,
[ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)):

- **What it listens to.** From the moment Material reports the notice open,
  capture listeners on the document for `focusin`, `mousedown` and `click`,
  added outside Angular, and one look at the active element as it opens,
  since the list's own hand-off lands before that.
- **What it moves.** A focused element outside the CDK overlay container,
  so the notice's own Undo, a menu and the palette are left alone, or inside
  the content of a dialog the notice is lifted over (*A notice over a
  dialog*, below), whose box
  meets the notice's on both axes or ends less than 8px above it
  (`NOTICE_CLEARANCE_PX`). 8px is the notice's own gap above the bottom
  nav, and it keeps an indicator drawn just outside a control off the
  notice: a control 1 to 7px above it drew its indicator under it. Its
  nearest ancestor with more to show scrolls it until it ends 8px above, at
  once (`behavior: 'instant'`), passing over a box that scrolls only
  sideways, as the desktop table does.
- **A press waits for its click.** Focus a mouse press or a tap gives is
  scrolled only once its click has come, and only if it still holds focus,
  so the control is not moved out from under the press; focus by key moves
  at once.
- **The page gains room while the notice is up.** The body is marked
  `action-notice-shown` from the call until the notice goes, and the
  notice's laid-out height is written to `--action-notice-height`; the page,
  at every width, then pads its end by that height and 8px, 56px for a one-line notice
  and 116px for three, so its last row can scroll clear of it. A later
  notice with an action takes the mark over, one without lets it go, and
  every way a notice ends removes the listeners, the observer and the mark.
  The rule lives in the global sheet because the shell's own is emulated, and
  a `body` selector there would match nothing. Desktop and tablet pages
  gained no room before, and the notice covered the last 32px of the last
  row there.

**A notice over a dialog** is lifted 8px above the dialog's action row
([layout.md](layout.md)), so it stands over the end of the dialog's content.
While it does, the content box is given the notice's height and 16px as
padding at its end and as `scroll-padding-bottom`, whether or not it
scrolled before: the dialog grows toward its cap and then scrolls. A control
in it that takes focus in the band under the notice is scrolled clear by the
browser, and one that already held focus there as the notice came is
scrolled clear by `keepClear`. This holds for every notice, one with *Close*
too. Pinned in `notification.service.spec.ts`, describe *the dialog's last
control, above the action row*.

**A press on the notice's button over a dialog leaves focus in the dialog.**
The press, on *Undo*, *View* or *Close*, takes focus to a button that leaves
with the notice. `NotificationService` (`keepFocusIn`) gives it back, before
the page hears of the press, to the control in the dialog that held it, else
to the dialog's first tabbable control, else to the dialog itself. While a
dialog is open the transactions list offers a returned row no focus and does
not scroll to it (`topOpenDialog`, `src/app/shared/utils/open-dialog.ts`).
Pinned there by *its button pressed over the dialog*, and in
`transaction-list.component.spec.ts` by *with a dialog open over the list*.

The clearing scroll is the page's own, so on a phone the header, which hides
for a downward scroll past 64px, may slide out of view; focus that then
enters it brings it back (*The phone header comes back for keyboard focus,
and its tooltips wait for it to rest*, below). The room goes with
the notice, so a page scrolled into it settles back as the notice goes, by
up to the room's height: 40px measured for a one-line notice and 100px for
three. Focus is not lost and the row stays in view; keeping the room until
the next scroll would break the rule that the mark goes with the notice.
Pinned in `notification.service.spec.ts`, describe *NotificationService: a
notice with an action*, among them *scrolls a control that takes focus
under the notice clear of it*, *scrolls a control focused less than 8px
above the notice to 8px clear, so its focus indicator is not under it*,
*scrolls clear a control that held focus where the notice opens, once it
has opened* and *gives a notice that runs to three lines room as tall as it
is, and takes the room away with it*; and in `main-layout.component.spec.ts`,
on the shell's own bottom nav, by *opens a notice above its own bottom nav
on a phone, and only there* and *gives its page room at the end on a phone
while a notice with an action is up, so the last row scrolls clear of it*.
The browser run of 25 November 2026 deleted a row in the bottom band by
keys at 375 × 812 and found focus on the row that followed, its menu button
at 644 to 684 and the notice at 692 to 740, 8px clear (journey 127 in
[e2e.md](e2e.md)).

The notice's pane lets a tap reach the bottom nav under it wherever the
shell shows the bar: on a portrait phone
([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md))
and in a window under 600px that is wider than it is tall, where Material
does not mark the pane as a handset's and the pane used to take the taps
meant for the bar's middle items. The rule is on the pane that holds a
notice, under the shell's own `bottom-nav-shown`, and the notice takes its
taps back, so Undo still presses. A notice also stays inside the window: its
container is capped at the window less Material's two 8px margins and its
label breaks a long word, so a notice that names a long URL ends 8px inside
each edge of a 320px window with Undo whole beside it, where Undo stood off
the screen ([layout.md](layout.md#the-notice-above-the-bar),
[ADR 0236](ADR/0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md);
the audit's row A54 and its draft
[F12](ui-audit/ledger-2026-11.md#f12-a-notice-on-a-phone-can-hold-undo-off-the-screen-and-in-a-narrow-window-that-is-not-portrait-it-still-covers-the-bottom-bar)).
Pinned in
`main-layout.component.spec.ts`, describe *MainLayoutComponent, its real
bottom nav under a notice on a phone*, among them *keeps a notice that names
a long URL, and its Undo, inside a 320px window: the URL breaks where a line
ends, and a tap on Undo presses it* and the two cases that tap each of the
bar's tabs and Add under a notice, one in each orientation.

## The phone header comes back for keyboard focus, and its tooltips wait for it to rest

Under 600px (`APP_BREAKPOINTS.mobile`) a downward scroll of the page past
64px takes the app's header off screen, by a transform over 0.3s, and an
upward scroll, the top of the page or a navigation brings it back
([ADR 0136](ADR/0136-the-shell-paints-the-status-bar-band-and-the-header-may-leave.md)).
Its four controls stay in the tab order while it is away, and a Tab past the
bottom bar's last item used to put focus on one of them out of view. Focus
that enters the header now brings it back (`showForFocus`, on the host's
`focusin`), and a further downward scroll leaves it on screen while a
control inside it holds focus that matches `:focus-visible`. Focus a tap
hands back to a control, as a menu closed by a tap does, shows no indicator
and does not hold it. From 600px the header never leaves
([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md);
the audit's row D2-j132b-1, read on 2026-11-28 at 375 and 320px).

- **The class that marks it off screen is its own.** The host carries
  `scrolled-away` (`SCROLLED_AWAY` in `header.component.ts`), under which
  its stylesheet moves it up by its own height. The class was `hidden`,
  which is also the name of the global stylesheet's `display: none`
  utility, and that rule weighs what the host's own `display: block`
  weighs, so the sheet that came later won. The built app links the global
  sheet first and kept the header laid out; a page that links it last, as
  Karma's does, took the off-screen header out of layout, where it does not
  slide and focus cannot enter it. No utility has the new name, so the
  header is laid out off screen in either order (the audit's draft
  [F57](ui-audit/ledger-2026-11.md#f57-the-phone-headers-hidden-class-shares-a-tailwind-utilitys-name)).
- **Its three tooltips are held while it is away and until it rests.**
  *Toggle sidebar*, *Command Palette* and *Smart Search* each carry a
  tooltip that repeats the button's name. Material opens one for keyboard
  focus and places it once, against the button's box as it then stands, so
  a Tab into the header while it was away placed the tooltip at the
  window's top, and it stayed there as the header slid back under it, over
  the button it named and taking that button's presses (the audit's draft
  [F56](ui-audit/ledger-2026-11.md#f56-the-tooltip-focus-opens-on-the-returning-phone-header-covers-the-button-it-names)).
  The three are now disabled (`[matTooltipDisabled]="tooltipsHeld()"`) from
  the moment the header leaves until its slide back has ended, and a
  tooltip open as the header leaves goes with it.
- **The header is at rest when its own slide ends.** That is the host's own
  `transitionend` for `transform`, heard while the header is coming back: a
  ripple's or a state layer's transition ending inside the header, and the
  end of the slide that takes the header away, bring nothing to rest. Where
  nothing slides, on a host whose transition is off, the header rests after
  the render that brings it back. Under reduced motion the slide is 0.01ms
  and still ends with the event.
- **A slide back that is cancelled rests the header too.** A cancelled
  slide sends no `transitionend`, so the host also hears its own
  `transitioncancel` for `transform`, and rests when the header is coming
  back and holds no slide. The second condition keeps a return that
  interrupts the slide away from resting anything: that slide is
  cancelled as the slide back starts, and the slide back is already among
  the host's animations when the cancel is heard
  ([ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md)).
- **The focused control's tooltip then opens below it.** Once a render has
  let the three go, the tooltip of the button that matches `:focus-visible`
  is opened through Material's public `show()`, and is placed against a
  button that is back on screen: its surface stands below the button's
  foot, and the button takes a press at its centre. Focus a tap handed over
  opens none, and the *User menu*'s button has no tooltip.
- **With no keyboard focus in the header, the button a pointer rests on
  gets its tooltip.** A header an upward scroll brought back has its three
  let go, and a mouse that stood where one of them arrived sent no
  `mouseenter`. At rest the header hands that button the event, and
  Material's own handler opens the tooltip after its show delay and closes
  it when the pointer leaves. Keyboard focus comes first when both exist,
  and nothing opens on a device whose pointer cannot hover
  (`(hover: none)`), nor when the pointer rests on none of the three
  ([ADR 0303](ADR/0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md)).
- **What a reader gets.** Each of the three buttons is named by its
  `aria-label` and the tooltip repeats that name for the eye, so nothing a
  screen reader hears moved. For the length of the slide, 0.3s where motion
  is not reduced, a keyboard reader sees the focus indicator and no
  tooltip. A header that never left opens its tooltips on keyboard focus
  and on hover, as it did.

Pinned in `header.component.spec.ts`. The describe *HeaderComponent,
keyboard focus inside the phone header a downward scroll took off screen*
holds the return (*comes back on screen when keyboard focus enters it*,
*stays on screen through a further downward scroll while focus is inside
it, as it moves between its controls*, *goes off screen on a downward
scroll while focus a tap handed back to the User menu is inside it, as that
focus shows no indicator*) and the class (*is marked off screen by a class
of its own, scrolled-away, and never by hidden, the name of a display
utility*, *stays laid out off screen with no inline style, its display
block on a page whose global stylesheet answers the name hidden with
display: none*), on a host no case lays out inline. Its nested describe
*and the tooltip of the control focus lands on* holds the tooltips, for each
of the three buttons by *keeps the tooltip of Toggle sidebar shut while the
header slides back, and opens it below its button once the slide has ended,
the button answering a hit test at its centre*, and beside them a host whose
transition is off, the app's reduced-motion class, a `transitionend` that is
not the header's own slide, a header that leaves again before its slide back
has ended and focus a tap handed over, and six cases of a cancelled slide
(*opens the tooltip below its button when the slide back is cancelled
without ending, its transition taken off the host half-way, and no
transitionend comes*, the same with the header taken out of layout
half-way and drawn again, *stays shut when a return interrupts the slide that
takes the header away: the cancel of that slide is heard with the slide
back already running, and rests nothing*, a `transitioncancel` that is not
the header's own slide, one heard while the header leaves again, and the
listener's removal). Under it, *and of the control a pointer rests on, the
header brought back by an upward scroll* holds the pointer's tooltip for
each of the three buttons (*opens the tooltip of ${name} below its button
once the header rests under a pointer standing on it*), its closing as the
pointer leaves, its staying while the pointer crosses onto it, the one
listener after two rests, keyboard focus first, and nothing on a device that
cannot hover; the cases answer for the hovered button themselves, since a
test runner moves no pointer. *HeaderComponent, through its own
template* pins a header that never left, on keyboard focus and on hover
([ADR 0243](ADR/0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md);
[testing.md](testing.md#a-slide-is-held-half-way-not-raced) for how the
cases hold the slide). A browser read the class and the tooltips after the
change, with its pane in view, once at 375px and once at 320px (*Known
gaps*; [journey 172](e2e.md#172-the-phone-header)).

## A control opens its hidden flag's sentence when the keyboard reaches it

A reading the app asks its reader to check carries a flag, an
`error_outline` icon whose tooltip says why. Five of those flags stand inside
the control they mark: the review card's date, currency and type buttons, and
the transaction form's two type segments. Each is a `mat-icon` with
`aria-hidden="true"`, because the control's own name opens with the flag's
sentence. Material opens a tooltip for a pointer over its own element and for
keyboard focus of its own element, and a hidden icon takes no focus, so the
sentence opened for a mouse and for a long press and never for a reader who
came to the control by Tab.

`OpenFlagTooltipDirective`, in
`src/app/shared/directives/open-flag-tooltip.directive.ts`, is the attribute
`appOpenFlagTooltip` on the control. It opens the tooltip of the flag inside
the control when the keyboard reaches the control, and closes it when focus
leaves. The tooltip stays on the icon
([ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).

- **Whose focus opens it is told by `:focus-visible`**, on the focused
  element, the control or one inside it, the test the phone header makes for
  its own tooltips (above). A focus that draws no indicator, as a tap leaves
  one, opens nothing. A focus that code moves after a key press draws one, and
  the card has three: the date picker closed by Escape hands focus back to the
  date button, a dismissed currency offer hands it to the currency button, and
  a held *Continue* lands on the first date button left unanswered. Each opens
  the sentence.
- **Escape is MatTooltip's own.** The directive listens for no key. The open
  tooltip takes the press, closes and stops it there, with focus still on the
  control: no date picker opens, and the add form stays open. Focus that
  moves from one element of a control to another inside it closes nothing.
- **A flag that arrives while keyboard focus rests on its control is opened
  too**, after the render that gives its tooltip its words. A flag that leaves
  takes its sentence with it: Space on the card's type toggle answers the
  flag, and so does an arrow key that checks the form's other segment.
- **Nothing a screen reader reads changes.** No name moved, the control gains
  no `aria-describedby`, no role and no tab stop, and the open tooltip's own
  element is hidden. The name says the sentence once, as it did.
- **The lift that ends a long press on a flag does not press its control.** On
  a phone MatTooltip opens the sentence for a finger held on the icon, and the
  browser takes the lift for a tap on the control round it: on the iPhone
  simulator, with nothing to stop it, a press held 1.5 s on the type flag of a
  scanned refund turned Income into Expense and took the flag away. The lift
  of a touch that began on the flag's own icon and was held for at least
  MatTooltip's long-press delay, 500 ms unless its default options name
  another, has its default prevented where the browser allows it, and the
  click is that default. A quick tap on the flag still presses the control,
  and a long press anywhere else in the control is the control's own. The
  start of a touch goes with the flag it landed on: once that flag leaves, or
  another takes its place in the same render, a lift on the flag that stands
  there keeps its default ([ADR 0327](ADR/0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md)).
- **The form's type flag asks for the place below its segment**
  (`matTooltipPosition="below"`), where the card's three ask for the place
  above. Material closes an open tooltip that is reported clipped by a scroll
  container registered with the CDK, as the form's `mat-dialog-content` is. A
  browser read that with no scan engine configured, where the toggle is the
  first row of that area: a sentence above it crossed the top edge and shut
  itself as it opened. With an engine the scan buttons or the queued photos
  stand over the toggle, and a sentence above has room until the form is
  scrolled and focus comes back up to the toggle. That it can shut itself
  there too is read from Material's code, and was not seen.

Pinned in `open-flag-tooltip.directive.spec.ts`, 28 cases on a button, a
button toggle and a control that holds two buttons, twelve for the keyboard
and sixteen for a finger held on the flag, and at the sites:

- `transaction-preview-table.component.spec.ts`, under *a hidden flag's
  sentence, opened by the control that holds it*, holds the card's three
  controls, the dismissed offer's hand-off and the held *Continue*'s, and in
  a describe of its own with Material's motion on, *opens the doubted date's
  sentence again when the picker, closed by Escape, hands its focus back to
  the date button*.
- `transaction-form.component.spec.ts`, under *the type flag's sentence,
  opened by the checked segment*, holds both segments, and the place below by
  *stays open and inside the form's scroll area as the toggle scrolls up to
  its top edge: Material closes an open tooltip that its scroll container
  comes to clip*, which fails with the sentence asked for above
  ([ADR 0327](ADR/0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md)).
  `transaction-form.suggestions.spec.ts` holds that the form as it ships
  lists the directive.
- On the emulators, `import-wizard.smoke.spec.ts` opens the card's three
  sentences by keyboard on the review, and `routes-arrival.smoke.spec.ts` the
  form's in its dialog, each closed by Escape.

The fourteenth `icon-labels:check` rule holds the next hidden flag to a
control that opens it (*Accessible names come from the catalog*). A browser
pressed the real keys, out of view
([journey 223](e2e.md#223-a-doubted-readings-sentence-by-keyboard)), and an
iPhone simulator read the long press, before the lift was held and after
(device journey D8 in [e2e.md](e2e.md#device-journeys)); what neither read is
under *Known gaps*.

## A region that scrolls takes focus, a name and its keys

A box that scrolls and holds nothing a key can focus is a box the keyboard
cannot be counted on to scroll: whether a key scrolls it is left to the
browser, and axe's `scrollable-region-focusable` fails it. Two stood in the
app. On a phone the account deletion's two long confirms scrolled their
message in a container that was no tab stop (the audit's draft
[F54](ui-audit/ledger-2026-11.md#f54-the-account-deletions-two-dialogs-at-320-hold-a-region-the-keyboard-cannot-reach)).
And the container of Reports' *Monthly Details* table, which the audit's
row A02 had made a tab stop and a named region at every width, left End to
the page behind it (its draft
[F55](ui-audit/ledger-2026-11.md#f55-end-in-monthly-details-scrolls-the-page-not-the-table)).
One directive, `appScrollRegion`
(`src/app/shared/directives/scroll-region.directive.ts`), now stands on both
containers
([ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)):

```html
<h2 mat-card-title id="monthly-details-title">{{ 'reports.monthlyDetails' | translate }}</h2>
<div class="table-container" [appScrollRegion]="'monthly-details-title'">
```

- **The host is the scroller, and the one input is an id.** The host's own
  stylesheet gives it `overflow`; the directive gives it no style and
  nothing to scroll with. Its input is the id of the element whose words
  name the region, and it is required, since a region has to be named.
- **A tab stop, a role and a name, only while the host overflows.** While
  the host has more than it shows, down or sideways, it carries
  `tabindex="0"`, `role="region"` and an `aria-labelledby` that holds the
  id, and once it has focus the browser's own arrow and page keys scroll
  it. A host that fits carries none of the three: a tab stop that scrolls
  nothing is a stop for nothing, and a named region is a landmark a screen
  reader lists. The same host is both in turn, a message that fits a
  desktop's window and scrolls on a phone, a table that fits its card at
  1024px and runs past it at 320px, so the host is measured and not
  declared.
- **It measures at its first render and on every report of a size.** First
  in the render hook, which needs no frame, so a host that overflows as it
  is first drawn is a region before any size has been reported. Then on
  each `ResizeObserver` report, of the host's size and of each element
  child's, since content that grows inside a host whose own box stays put
  resizes a child and not the host; a `MutationObserver` on the host's
  child list observes the children anew whenever one is added or removed,
  and measures. Overflow is more than a pixel of rounding (`ROUNDING_PX`):
  the scroll size and the client size are whole pixels, each rounded on its
  own, so content one pixel past the host reads as fitting and two pixels
  past as overflowing. `remeasure()` measures at once, for a caller that
  hands focus to the host in the render that makes it overflow: Reports asks
  for it after Monthly's own *Retry*, whose returning column can be what
  makes the table scroll
  ([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).
  The name follows its id: when the id changes, a host
  that is a region is renamed and a host that fits is given nothing. The
  attributes are written on the element and the listeners added by hand in
  the render hook, outside the zone, so a size report, a blur or a key
  starts no change detection, and all of it is taken off when the directive
  is destroyed.
- **What it cannot see.** Content that outgrows the host with no element
  child changing size: text that stands in the host with no element round
  it, a descendant that spills out of a child of fixed size, one placed out
  of flow. Neither use has any: the dialog's message is a `p` and its field
  a `mat-form-field`, and the table is its container's one child. A new use
  gives such content an element child of its own size. A browser with no
  `ResizeObserver` or no `MutationObserver` gets the first measure and
  nothing after it, the keys included.
- **A region that stops overflowing while it holds focus keeps all three
  until focus leaves.** Without its `tabindex` a box that no longer scrolls
  cannot hold focus, and the browser drops focus to the page at once: a
  reader who had the region focused as its content came to fit, in a window
  just widened, say, would start the next Tab from the top of the document,
  or of the dialog. So the attributes stay on a focused host that fits, and
  go when its `blur` comes. For that long the host is a stop that scrolls
  nothing.
- **Home and End, where the browser would spend them elsewhere.** The two
  are the browser's keys for a scroller's top and its bottom, so on a host
  that overflows sideways and not downward they find nothing to scroll in
  it and scroll the page behind it. There the host's own `keydown` takes
  them, pressed on the host itself with no modifier held: Home scrolls to
  the start of the line and End to its end, at once (`behavior:
  'instant'`), and the press is cancelled, which is what keeps the page
  where it is. The ends are the line's and not the window's: where the
  host's computed `direction` is `rtl` the start is 0 and the end lies
  below it. On a host that overflows downward, alone or both ways, Home and
  End stay the browser's; a key from a control inside the host is that
  control's; Ctrl, Meta, Alt or Shift held makes the press another command;
  and the arrows, the page keys and Space are never taken.
- **The vertical arrows on such a host move the page.** A host that
  scrolls sideways only has nothing for ArrowUp or ArrowDown to scroll,
  so the browser gives them to the page, as from any focused element:
  on the Monthly Details table at 320px a real ArrowUp moves the shell's
  scroller by 40px and ArrowDown brings it back. That is left to the
  browser by decision. Taking the two would leave a keyboard reader on
  the region unable to move the page a line
  ([ADR 0277](ADR/0277-the-vertical-arrows-on-a-region-that-scrolls-sideways-stay-the-browsers.md),
  [journey 174](e2e.md#174-monthly-details-keys)).

**A confirm dialog's message is the first use.** `ConfirmDialogComponent`,
which 28 calls open, holds its message in `mat-dialog-content`, with the
field under it where a confirm asks for a word to be typed, between its
title and its two buttons. A dialog's panel is capped to the window, and in
a pane too short for the dialog the title and the buttons keep their height
while the content takes what is left and scrolls inside it
([ui-overflow.md](ui-overflow.md#g5--screen-sized-boxes-use-dvh-and-inset-by---safe-)).
That content carries the directive, given the id of the dialog's own title:
`MatDialogTitle` exports itself as `matDialogTitle` with the id Material
generates and names the dialog by, the template reads it
(`[appScrollRegion]="title.id"`), and so the region and the dialog are named
by one element and no id is invented (*A dialog is named by its title
alone*). Every confirm whose message scrolls has the region, not the
deletion's two alone, and one whose message fits its pane gains nothing: no
stop, no role, no name. The message overflows downward, so the directive
takes no key there, and the arrows, the page keys, Home and End are the
browser's.

The message breaks a long word. Its paragraph carries the class
`confirm-message`, which `confirm-dialog.component.scss` gives
`overflow-wrap: anywhere`, so a name or an address the message quotes
wraps inside the pane. The title, an `h2` with the class `confirm-title`,
takes the same rule, so a member, a budget or a goal named by one long word
breaks in *Remove {{name}}?* and *Delete {{name}}?*
([ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md)).
Without the rule one unbroken word made the content
overflow sideways, and the directive, which marks a host that overflows
either way, made a region of a message that fitted downward. The browser
run met that at 320px on the transaction list's *Delete Transaction*
confirm for a row named by a URL, the content 300px wide in the 272px
shown; with the rule it is 272px in 272px and no region
([journey 173](e2e.md#173-the-deletions-dialogs),
[ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md#what-the-browser-runs-found)).
The title has no such rule (*Known gaps*).

First focus stays where it was: on the first button, *Cancel* or the backup
offer's *Continue without backup*, and on the field where a confirm has one.
It needed a change to stay there. Material gives first focus to the first
tab stop in a dialog, and a region now comes before the buttons; but the
focus trap first asks the dialog for an element that carries
`cdkFocusInitial`, so the field carries it, and the first button carries it
whenever there is no field
(`[attr.cdkFocusInitial]="data.requireText ? null : ''"`), in every confirm,
the ones whose message fits among them. The region is one Shift+Tab back
from where a reader starts. Had first focus gone to the region, the same
dialog would open on its message in a short window and on its first button
in a tall one, by the window's height and the text's size, and a
type-to-confirm would open on its message with its field a Tab away. The
tab order of a confirm whose message scrolls is the region, the field where
there is one, the first button, the second; a type-to-confirm's second
button waits for the word, so there the order ends at the first button
until it is typed.

**Monthly Details is the second.** The table's stylesheet gives
`.table-container` `overflow-x: auto` and `.monthly-table` a `min-width` of
500px, so on a phone the table runs past its card. The container had
`tabindex="0"`, `role="region"` and `aria-labelledby` written into its
template, so it was a tab stop and a region on a desktop too, where the
table fits and the stop scrolled nothing. It carries the directive in their
place, named by its card's title as before: a tab stop and a region while
the table runs past it, and neither where the table fits, so a keyboard
reader on a desktop passes the table with no stop. Where it scrolls, End
scrolls the table to its last column, *Balance* on a phone, and Home back
to *Month*, each press cancelled; End used to leave the table where it
stood and scroll the page behind it, the container having nothing to scroll
downward. The arrows, the page keys and Space are still the browser's, the
arrows by its own step, 40px a press when the audit logged them.

Pinned in `scroll-region.directive.spec.ts`, 22 cases on a probe whose
heights and widths the case sets, so that geometry alone decides each one.
Fourteen hold the attributes, among them *gives a host that fits no tab
stop, no role and no name, at its first render and once its sizes have been
reported*, *follows a block that grows and shrinks inside a host whose own
box stays as it was, with no node added or removed*, *reads content one
pixel past the host as fitting, since both sizes are rounded, and two pixels
past as overflowing*, *passes axe's scrollable-region-focusable on a host
that overflows, a rule the same host fails with the three attributes taken
off it by hand* and *keeps the tab stop while the region itself holds focus
and stops overflowing, so focus does not fall to the page, and gives it up
when focus leaves*. Eight are in the nested describe *Home and End*, among
them *scrolls a host that overflows sideways only to its end on End and to
its start on Home, in the task of the keydown, and cancels each so nothing
behind the host scrolls* and *takes End to the left end and Home to the
right in a host laid out right to left, where the start is 0 and the end
lies below it*.

In `confirm-dialog.component.spec.ts` the describe *ConfirmDialogComponent,
opened through MatDialog under the app's options* opens the dialog as the
app does, 32 cases. Twenty-four are the deletion's two confirms, in the
catalogs' own words, in a 288 by 576 and a 320 by 576 pane, in en, ja and
tc at text sizes 1 and 1.3. Each holds first focus on the first button,
nothing round the message's container scrolling, the container a tab stop
and a region named by the title's words exactly when it scrolls, the tab
stops in order, the title and both buttons where they stood and inside the
pane with the message scrolled to its end, and axe's rule over the dialog.
The English cases require the scroll; the Japanese and Chinese ones, whose
glyphs come from the machine's own face, hold the container to a region
exactly when it scrolls. Four are pins: *gives a short message no region in
the default pane: no tab stop, no role, no name, and one tab stop fewer than
a confirm whose message scrolls (pin)*, *puts first focus on the first
button of a confirm with no field, in the default pane, whether its message
fits or scrolls there (pin)*, *puts first focus on the type-to-confirm
field, in the default pane and in a phone pane, and still when the message
above the field scrolls and the region holding it is a tab stop (pin)* and
*draws the app's focus outline round a scrolling message a key focused, 3:1
or better on the dialog and cut by nothing round it, in every palette*.
Four hold a message that quotes a long word, the transaction list's
*Delete Transaction* confirm quoting a URL, two in each pane: *breaks the
long word of a message that quotes a URL, so the message's container has
nothing to show sideways and the words end inside it on more than one
line, in a 288 by 576 pane* and *gives a message that quotes a URL no
region once its long word breaks and it fits: no tab stop, no role, no
name, the two buttons the only stops and first focus on the first, in a
288 by 576 pane*, and each again in a 320 by 576 one.

In `monthly-comparison.component.spec.ts`: *scrolls Monthly Details to
Balance on End and back to Month on Home, in a 287px host with a phone's
columns, each key cancelled so the page behind the table stays put*, *gives
the Monthly Details table no tab stop, no role and no name in a 1280px host,
where it fits in the widest face a run draws it in, and takes no key there;
the same table becomes a region when the host narrows to 287px and gives
that up when it widens*, *draws the
app's focus outline whole round the Monthly Details region a key focused in
a 287px host: nothing round the container cuts it*, and the case that came
with A02's fix, *lets the keys reach the table a phone scrolls sideways, as
a region named by its card's title*. A key a spec sends scrolls nothing and
moves no focus
([testing.md](testing.md#a-specs-key-reaches-a-handler-and-scrolls-nothing)),
so what the cases hold of Home and End is that the directive heard the key,
moved its host by its own scroll and cancelled the press. Real keys were
pressed on both regions in the browser run, each time with its pane out of
view (*Known gaps*; journeys [173](e2e.md#173-the-deletions-dialogs) and
[174](e2e.md#174-monthly-details-keys)).

## The period chip's clear hands focus to the quick ranges

The period selector shows a month or a year picked from its calendars as a
chip with a clear button. The clear was named *Close*, which said nothing of
what it closed; it is *Clear {period}* (`dashboard.clearPeriod`), holding
the chip's own words. A clear pressed with focus on it takes the chip, and
itself, off the page, so focus goes to the quick range the period returns
to, the checked *This Month*, once the render that removes the chip has
checked it; a clear made while focus is elsewhere leaves focus alone.
Pinned in `period-selector.component.spec.ts`, in en, ja and tc for the
name
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
The hand-off goes through `focusWhenRendered`, the clear reading for itself
that it held focus, and *keeps a held Enter's repeats, as Chrome sends
them, from This Month's toggle once the clear has handed it focus* holds
it. The clear's box is `1.5rem`, 24px at the default text size; Material's 48px touch span carries it to the
40px floor, reaching 12px past each side, 7px past the chip's end, top and
bottom, and over the label's last 10px, where a tap clears the period,
accepted: a span that stopped short of the label would be 28px at most
([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).

## The calendar button says what it opens, and the period chosen

The period selector's calendar button opens a menu of two entries, *Select
Month* and *Select Year*, and a pick, or Escape, hands focus back to it. It
was named *Select Month*, its first entry's words, with a period chosen or
not, and the chip beside it is no live region, so a reader sent back to it
after picking *Oct 2026* heard nothing of the pick. The button is now named
for what it opens in every state, `dashboard.choosePeriod`: *Choose a month
or year*, *月または年を選択*, *選擇月份或年份*. While a month or a year is
chosen it is described by the chip's label, through `aria-describedby` to
the label's span, whose id is the selector's own
(`period-selector-chosen-N`), so two selectors on one page each describe
their own button; with no period chosen the attribute is absent. The name
does not change with the period, so the button reads as one control. Pinned
in `period-selector.component.spec.ts`, under *the calendar button says
what it opens, and the period chosen as its description (real template)*,
in en, ja and tc
([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).

## Announcements

A live-region announcement made before a write settles is a claim, and a
failed write has to correct it — not just show a visual error toast, which a
screen-reader user reading the announcement has no reason to go looking for.

The dashboard layout editor's keyboard move is the instance of this:
pressing **Move up** or **Move down** announces the position it moved to
immediately, optimistically, before the account's preference write has
landed — reading that wait as lag would be worse than the small chance of
being wrong. A write that then fails announces again, once the rows fall
back to the account's last-known order, naming where the card actually
ended up. See [docs/dashboard.md](dashboard.md) for the exact strings and
[ADR 0132](ADR/0132-the-dashboard-is-arranged-by-the-account-and-a-hidden-card-composes-nothing.md)
for the optimistic-write pattern this follows.

The rule generalizes beyond that one control: anywhere an announcement is
made ahead of a write rather than after it, a failure path needs its own
announcement, not only its own visual notification. The dashboard's card
menu is the second instance: its Hide and its moves announce before the
save settles, and a failed save is followed by where the card really is
([docs/dashboard.md](dashboard.md#the-card-menu)).

**One voice per event.** `NotificationService` already announces every
snackbar it shows, so a change a snackbar reports is never announced a second
time beside it.

**A save or a delete that lands says so, and one that fails says that.**
Saving a transaction or a budget, and deleting a budget, a feedback entry
or a saved answer, said nothing, to the eye or to a screen reader. Each now
raises a notice, and the notice is its one voice
([ADR 0222](ADR/0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md)):

| What | The notice | A failure |
|---|---|---|
| A transaction added or edited | *Added {description}* or *Saved {description}* (`transactions.added`, `transactions.saved`), beside one action, **View**; followed by *Its budgets could not be updated.* (`transactions.budgetsNotUpdated`) when the write landed and the recalculation of its budgets failed ([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)) | the form's own error, as before |
| A budget created or edited | *Budget {name} created*, *Budget {name} saved* (`budget.created`, `budget.saved`); followed by *Its spent amount could not be updated.* (`budget.spentNotUpdated`) when the write landed and the recalculation failed | *Couldn't save budget {name}.* (`budget.saveFailed`) |
| A budget deleted | *Budget {name} deleted* (`budget.deleted`) | *Couldn't delete budget {name}.* (`budget.deleteFailed`) |
| A feedback entry deleted | *Feedback of {date} deleted*, or *Feedback deleted* for an entry not yet stamped (`about.feedback.deleted`, `deletedUndated`) | *Couldn't delete your feedback* (`about.feedback.deleteFailed`) |
| A saved answer deleted, in the search history or the search dialog | *Deleted {query}* (`aiSearch.historyDeleted`) | *Couldn't delete {query}* (`aiSearch.historyDeleteFailed`) |
| A typed AI key saved or removed, on each of `/ai`'s three cards that take one | *{provider} API key saved*, *{provider} API key removed* (`aiPage.keySaved`, `aiPage.keyRemoved`) | *Could not save the API key. Try again.* (`aiPage.keySaveFailed`), as before |

The two saves are said in the forms, beside the close, since the add form
opens from more than ten places; the deletes once the delete has landed,
with the row already marked as leaving, so focus is handed on as before. A
transaction's name goes through `quotedTransactionName`, and ja and tc set
a budget's name and a saved answer's question in 「」 in the key.

A typed AI key is said only when what is stored changes. The key fields
save every time focus leaves them, changed or not, and a notice at every
blur would be noise, so the stored key is read before the write and
compared with the field trimmed, as the store trims it. A new or changed
key says *saved*, a stored key emptied, by hand or by the card's remove
button, says *removed*, and each names its provider, since three cards
stand on the page. Nothing is said when focus leaves a field as it was,
when the key differs only by a space after it, or when an empty field is
left with no key stored. A field left a second time while its first write
is still on its way confirms once. Nothing is said either while the stored
keys are not known, since nothing shows what the write changed, or of a
write that lands once the account has changed, which would tell the next
account of a key that is not theirs. A refused write keeps its failure
notice and claims no save
([ai-models.md](ai-models.md#how-a-saved-key-reaches-the-providers),
[ADR 0257](ADR/0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md)).

A saved transaction's notice is a notice with an action. **View** goes to
`/transactions?tx=` with the saved row's id, which brings the row into view
and opens it, and the page answers that parameter while it is already open
([routes.md](routes.md#tx-action-date-and-showall)). What is heard names the
action, since the button is no part of what is read: the words shown, then
*View opens it.* (`transactions.savedActionOpens`, joined by
`joinSentences`). The notice leaves after three seconds, the length of a
success notice, on a clock the service runs, which stands still while the
notice is hovered or holds focus and starts over once it is let go
(`ActionNoticeOptions.durationMs`). It takes the place of an Undo notice
that is up, and that delete is then final, as it is whenever another notice
takes the Undo's place; the owner chose the save's notice over the Undo.

The three seconds are counted from the moment the notice has opened, not
from the call. A notice that takes another's place waits for that one to
leave first, and the wait used to come out of its length, so a save over an
Undo notice showed View for less than its three seconds. A notice that is
down or on its way out by the time it opens starts no clock, nor does a
hold let go before the open. A pointer already resting where the notice
opens holds it too: a `pointerenter` may not have come for a pointer that
did not move, so `:hover` is asked once as the notice opens, and only on a
device whose pointer can hover (`(hover: hover)`), since a tap leaves a
phone's `:hover` where it landed and would pin the notice. A pointer that held it
so can leave with no `pointerleave`, so the notice follows the pointer's
moves until it no longer answers `:hover`, lets go then, and stays its
whole length after
([ADR 0257](ADR/0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md)).

A move is not the only thing that lets such a notice go. A reader at the
keyboard moves no pointer, and a touch or a pen can press elsewhere with
no move first, so for as long as the pointer's moves are followed the
document is also listened to, in the capture phase, for a `pointerdown`
and a `keydown`. A press whose target is outside the notice lets it go,
judged by the target and not by `:hover`; a press on the notice keeps
it. A key lets it go unless it is a repeat of a key held down, as the
Enter that saved the form may be, or Shift, Control, Alt or Meta alone.
Focus is a hold of its own: a Tab onto the action lets the resting
pointer's hold go and the focus takes the notice up at once. A hold the
pointer took by coming over the notice is let go by neither, only by
its leaving.

A browser sends a notice that has come to lie under a resting pointer a
`pointerenter` of its own, with no `pointermove`: as layout puts it
there, or most of a second later. That is the notice arriving, not the
pointer coming over it. So on a device whose pointer can hover, a notice
with a length listens on the document, in the capture phase and outside
Angular, for the pointer's first move since it was raised, and for
nothing after it. A `pointerenter` before that move takes the same hold
as `:hover` at the open and is let go the same ways, whether it comes
before the notice has opened or after; one after it is the pointer
coming over the notice. Once a key or a press elsewhere has let the
notice go, nothing holds it again for a pointer that still has not moved
([ADR 0270](ADR/0270-a-press-elsewhere-or-a-key-lets-go-a-notice-held-where-it-opened.md)).

**View reaches its row through the filters.** Pressed on `/transactions`
under filters that hide the saved row, View used to open the form over a
list that did not show the row. Now, when a filter is set and the filters
are what keep the row out of the list, they are cleared, through the
filters panel, and one notice says so and names the row: *Filters cleared
to show {description}* (`transactions.filtersClearedToShow`, the name
through `quotedTransactionName`). When dates are all that was set, the
month the panel opens on among them, the notice says *Showing all dates to
show {description}* instead (`transactions.datesWidenedToShow`): no reader
chose that month, and *filters cleared* would name a filter they never
set ([ADR 0271](ADR/0271-view-says-the-dates-were-widened-when-only-dates-were-set.md)). A row the filters let through, missing
for another reason, is jumped to by its date, with a filter set or with
none, and nothing is cleared or said; nor is anything for a row already
listed, or while the list's own read has failed. The landing waits for a
read of the list that is out, a save's own refresh among them, before it
looks for the row, so no filter is cleared on rows from before the save;
it looks again after its jump, and clears a search that leaves the row out
once it is in the window; and a search or an amount the panel commits on
its timer just after View no longer costs the row its form
([ADR 0310](ADR/0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md)). The list's scroll to the row is not taken back by
a page that arrives meanwhile. Neither notice is raised while a
delete waits on its Undo, since a notice in the Undo's place makes the
delete real: the sentence is announced in the live region instead, once,
the filters are cleared and the row is opened. *This transaction no longer
exists* is heard the same way, and it is said of a row whose own confirmed
delete is still waiting too: no filter is cleared for it and no form opens.
Nothing is said once the page has been left
([ADR 0284](ADR/0284-five-small-holds.md)). View pressed on `/transactions` replaces the history entry,
so one Back leaves the page, and a transaction form that is already open
is left alone, with whatever is typed in it: the row is scrolled to and
highlighted and no second form opens
([routes.md](routes.md#tx-action-date-and-showall),
[ADR 0258](ADR/0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md)).

**Focus goes to the row once the form *View* opened closes.** The notice that
held the button is gone by then, and focus used to fall to the page. Once the
dialog has closed and the list has settled, since a save can move the row,
`TransactionsComponent` asks the list (`rowOpened`) to give focus to the row's
menu button, or to its checkbox while rows are being selected; where the row is
not listed, focus goes to the page's heading. Focus the reader has put on
another control is left there. It holds for every form a `?tx=` link opens. A
form opened from the row itself hands focus back to the row as it did. Held in
`transactions.component.spec.ts`, under *a form a View opened*
([ADR 0322](ADR/0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md)).

**An offline drain says once what it did.** The receipts a sync hands over
together raise one notice when the last of them ends, or at 30 s, where each
used to raise its own in the place of the one before
([receipt-import.md](receipt-import.md#offline-capture-and-the-queue)). It is
announced assertively where a receipt failed and politely otherwise, and stays
up two seconds longer for each sentence past its first. Where rows need a
second look and no receipt failed it carries **View**, which opens the first of
them, and what is heard goes on *View opens it.* or, over several rows, *View
opens the first of them.* (`import.drainedActionOpensFirst`). A notice that
says a receipt failed has nothing to press but *Close*, and its rows to check
are a count
([ADR 0322](ADR/0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md)).

A save that lands after its waiting form was closed says nothing more:
offline, Cancel has already said the save will land
([page-states.md](page-states.md)), and by then the reader may be on any
page. A save that lands with the waiting form still open closes it and says
what was saved.

**A notice with an action is heard once, and names its action and its
length.** Three notices carry an action in place of Close: a deleted
transaction's *Undo*, described here, and a saved transaction's *View* and an
offline drain's, above. A deleted transaction's notice stays while its delete
waits out its window
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)).
The window is the reader's (WCAG 2.2.1): Settings' *Time to undo a delete*
offers *10 seconds*, the default, *30 seconds*, *2 minutes* and *Until I
leave the page*, read as each delete is asked for
([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md);
*Accessibility settings*). A timed window stands still while the notice is
hovered or holds focus, and while any dialog is open, where the reader is
busy and neither Tab nor the chord reaches Undo, and runs out what was left
once the last dialog closes; nothing
is shown or announced again then. Turned off, no timer runs: the notice,
which has no close control, stays until Undo is pressed, or until another
notice, another delete, or the page hidden or left makes the delete real.
Material's snack bar would read the action's label out with the message in
its own live region, so that region is off for this notice
(`withAction` opens it with `politeness: 'off'`), and the notice is
announced once, politely, through the queue, in words that name the action
and the window: *Deleted {description}. Undo is available for 10 seconds.
It ends sooner if this page is closed or leaves the screen, another
transaction is deleted or another notice takes its place.*
(`transactions.deletedWithUndoFor`, the setting's own label in its
`{{length}}` slot; the second sentence since [ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)), or, with the window off, *Deleted {description}. Undo
stays available while this page is open and on screen.*
(`transactions.deletedWithUndoUntilLeft`). Both carry the translated
`common.undo` in their `{{action}}` slot, so every language names the button
it shows; a case per catalog in `pending-delete.service.spec.ts`, *names the
Undo and its length in what is heard*, opens the notice through en's, ja's
and tc's own words and holds what is heard to name the button, the row and
the length. `transactions.deletedWithUndo`, *… available for a few
seconds.*, is retired. What the notice shows is *Deleted {description}*
beside **Undo**. Undo announces *Restored {description}*
(`transactions.restored`) once, from the service that restores it, and focus
comes back with the row (*Focus stays in the list after a delete*). A delete
that fails brings the row back and opens an error notice, *Couldn't delete
{description}* (`transactions.deleteFailed`), only once no Undo notice is
up, since one opened over the next row's notice would take that Undo away;
with the window off, that wait lasts as long as the next row's notice
stands (*Known gaps*). The single-row confirm no longer says the delete
cannot be undone.

**Ctrl or Cmd+Z takes the waiting delete back** (WCAG 2.1.1). Undo stands
last in the Tab order: on journey 129's list it took 70 presses from the
landing row at 1024 × 768, and 143 at 375 × 812. The shell binds
`control.z` and `meta.z` on the document to
`KeyboardShortcutService.handleUndoHotkey`, which takes back the newest
delete while it waits and claims the key only when a row came back. It
stands down for an IME composition, Shift, which makes the chord redo, a
repeat, an open dialog, any open overlay with a backdrop or an
`aria-modal="true"` element (a menu, a select's panel, a date picker, the
phone's drawer), and a target that keeps typing, a text input, a textarea,
a select or an editable region, where the browser's own undo takes back the
typing (`keepsTypingToUndo`). A checkbox, a button, a closed select's trigger
and the notice's own Undo keep the chord working. Focus stays where the
chord was pressed, and the list scrolls to the row that came back. The
palette's Shortcuts section lists it, *Take back a delete while its Undo is
shown* (`shortcuts.undoDelete`), and `delete-undo.smoke.spec.ts` brings a
row back by Ctrl+Z pressed from the list against the emulators
([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md);
[shortcuts.md](shortcuts.md)).

**One announcement at a time.** `AnnouncerService` queues what it is handed.
Handed straight through, a second message inside the CDK `LiveAnnouncer`'s
delay of about 100 ms would clear the first before it was written. Handing
the second on the moment the first is written would be no better: the CDK
writes a message and resolves its promise in the same task, and begins its
next `announce()` by clearing the region, so the second would replace the
first before a rendering update had exposed it to the accessibility tree.
Each message therefore waits until the one before it has been written and has
stood for `ANNOUNCEMENT_GAP_MS`, 150 ms — a timer, since an animation frame
never fires in a hidden tab — and one with nothing ahead of it goes out at
once. That holds for every announcement made through `AnnouncerService`;
Material's own do not pass through it (see Known gaps).

What a message reports decides how it joins the queue. One that reports
current state — a count, a position — passes `'replace'`, since a later state
makes it stale; one that reports an event — a removal, a notice,
an alert — queues, since nothing said after it does. `'replace'` drops every
waiting message that was itself passed with `'replace'`, whichever surface
raised it, and never one passed with `'queue'`, so a keystroke cannot cost a
waiting alert or error its turn. The
state messages are the command palette's result count, a dashboard card's
position after **Move up** or **Move down**, the transaction list's count and
totals, the count of rows chosen in the transactions select mode (with the
cap's note in the same message when a choice was refused, so a run of refused
choices never piles notes up behind the count), and the household overview's
count of rows shown after **Show more**. The palette's count changes on every
keystroke: while typing continues a count goes out at most once a turn — the
CDK's delay and then the gap — each the latest count at that moment, and when
typing stops the last count is the last count placed. A failed move's
correction leads with the failed save, an event, and queues
([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)).

**The transaction form says what a type change did to the category.** The
category list is per side, so changing the type blanks a category the new
side cannot hold, and the blank alone shows that something went, not what:
*Category cleared: {category} is not offered for this type*. The form holds
the category it blanked, and turning the type back to the side it fits,
while the field is still empty, gives it back: *Category set back to
{category}*. Any category chosen in between ends the hold, and a scan that
moves the type and fills its own category ends it silently, since what the
field then shows is the scan's newer answer. The split's parts the new type
cannot hold were already said the same way
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

### The import review step

The review step says each change below once, naming the row where the
sentence has room for it
([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)). The card's and
the wizard's own announcements are polite; a snackbar's follows its tone, so
the set-aside notice, an error, is assertive.

| Event | Sentence | By |
|---|---|---|
| A duplicate verdict overruled | *{description} is not a duplicate* | the card |
| A tag filed | *Tag {tag} added to {description}* | the card |
| A tag removed | *Tag {tag} removed from {description}* | the card |
| A country withdrawn | *Country removed from {description}* | the card |
| A location removed | *Location removed from {description}* | the card |
| A category moved — to the other side's catch-all by a flip of the row's type or by a merge, whichever side its net lands on, or back to the category an earlier flip moved, by a flip back ([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md), [ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)) | *Category for {description} changed to {category}* | the card |
| Rows already on screen moved to their side's catch-all when the account's categories arrive after them, said once for the batch ([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)) | *Rows filed under the other side's category moved to this side's catch-all now that your categories have loaded* | the card |
| A row removed — after *Remove this row?* when it carries work made on the card | *{description} removed* | the card |
| A re-check flipping verdicts, the edited row's or any other's | *{count} duplicate verdicts updated* | the wizard |
| A currency change that rounds amounts to nothing, one row or the selection | *{count} amounts round to nothing in {currency} — add them again* | the snackbar |
| Rows failing a second time and set aside | *{count} rows failed to save twice and were set aside — reselect them to try again*, as the second sentence of the round's *Imported {success} of {total} transactions — {failed} could not be saved* | the snackbar |
| Rows saved without their photos | the image-quota sentence, the failed-upload sentence or both, after the rest of the round's one notice — the error when a row failed, an info notice otherwise | the snackbar |

A round's one notice stays up for its tone's own duration and two seconds
more for each sentence past the first, so a notice that joins three is still
on screen while its last sentence is read. The sentences are counted in the
joined text by their stops, since one part of a notice can hold two: the
failed-upload part does in en and ja, the set-aside part in ja.

A row with no description yet is named *an untitled row*: the slot sits inside
a sentence, so it takes a noun phrase rather than the edit trigger's *Add a
description*. The stand-in is never quoted: tc puts a filled row's
description in 「」 through `common.quotedName`, and the stand-in bare, so a
blank row's removal is announced as *已移除未命名的項目*. Picking a country
is not announced — the menu it was picked from is where the user is
looking. A failed row's reason stands on its card as
`role="note"` rather than an alert: it happened during the write, before that
render, and interrupts nothing.

### The upload area has one button

The import upload area, empty, is a frame with one native button inside it,
**Browse Files**, in the transaction row's shape
([ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)).
The `.dropzone` carries no role, no tab stop, no `aria-label` and no key
handler. As a `role="button"` wrapped round Browse it made Browse, the hint
and the file types its presentational children (axe's
`nested-interactive`), gave the keyboard two stops that did one thing,
opened the picker twice on Enter and kept Space from Browse
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).

- **Browse is the one keyboard route.** Tab meets one stop on the empty
  zone, and Enter or Space opens the picker once, as a native button does.
  Browse is named by its own words and described by the hint, *Supports
  CSV, PDF, images, and JSON backups*, through `aria-describedby` and the
  zone's own `hintId` (`dropzone-hint-<n>`, from a module-level counter), so
  it never reads another zone's hint. The title, *Drop files here or click
  to upload*, is only a heading, an `h2` one level under the page's `h1`.
- **A pointer click on the empty zone opens the picker once.** The
  component's host answers it (`onZoneClick`), as the transaction row's
  host does, and asks the hidden input once when three guards pass: nothing
  is picked, the click landed inside the `.dropzone`, and it came from no
  button, link or input inside the zone. The input guard is why one click
  asks once: the picker is the input's own click, which bubbles back out
  through the zone. Once a file is listed, adding more is the work of **Add
  more files**, and a click on the rows opens nothing; nor does a click on
  the refusal banner. The twelfth `icon-labels:check` rule fails a file
  input inside an element whose `(click)` reads its reference; it cannot
  see a click bound on a host, so the zone's own guard is what holds it
  there, and its spec counts the requests.
- **The ring goes round the zone.** The zone is never `:focus-visible`
  itself, so `a11y.frame-ring('.dropzone', '.browse-btn', 2px)`
  (`src/theme/_a11y.scss`) draws `.dropzone:has(.browse-btn:focus-visible)`
  2px solid `--color-primary` at a 2px offset, 3px under high contrast, and
  clears Browse's own ring and the focus indicator Browse, a Material
  button, would draw inside itself, so one ring shows
  ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
  The transaction row's ring comes from the same mixin at −2px.
- **The Data page's backup upload area stays one `role="button"`.** Nothing
  inside it is a control, so it nests none. Its hidden input sits just
  before the area rather than inside it, so a press or a click asks the
  input once, and Space's keydown is cancelled before the area asks, so the
  page does not scroll under it. With its input moved inside the area, the
  twelfth rule fails the run
  ([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)).

Pinned in `file-dropzone.component.spec.ts` by "offers Browse as the empty
zone's one control, described by the hint", "keeps one tab stop on the empty
zone, Browse", the cases under *a key pressed on Browse*, "asks the input
once a click, though the input's own click bubbles back out through the
zone", "opens nothing from the refusal banner" and "rings the zone while
Browse has keyboard focus, 3px under high contrast, and clears Browse's
own". The wizard's spec sweeps the empty step with axe and finds nothing in
either scheme (*What is tested*).

### A photo on the upload area is named by its number among the photos

Each row names its buttons by the file they act on, and a photo by its
number among the photos, the number its badge shows: *Remove photo 2
(image.jpg)* and, on the row's menu button, *Move photo 2 (image.jpg)*
(`import.removePhotoLabel`, `import.movePhotoMenuLabel`). The menu's two
items are *Move up* and *Move down* (`common.moveUp`, `common.moveDown`).
The number comes first because two photos from
an iPhone are both `image.jpg`. A file that is no photo is numbered among the
other files and is only ever removed, *Remove file 1 (rows.csv)*
(`import.removeFileLabel`). ja and tc count a photo with 枚目 and 張, a file
with 番目 and 個. A screen reader hears the number a sighted reader sees
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
which amends ADR 0186's place-and-name rule;
[ADR 0261](ADR/0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md),
which puts the two moves in the row's menu).

**Photos stand together above every other file.** A pick lists the photos
it held, then the new photos, then the other files it held, then the new
ones, each kind in the order it came, so `[a.png, rows.csv, b.png]` lists
`[a.png, b.png, rows.csv]`, and `[rows.csv, image.jpg, rows.csv]` reads
*Remove photo 1*, *Remove file 1* and *Remove file 2*. A later pick's photos
join the photos above an earlier pick's CSV, and a photo removed and picked
again goes to the end of the photos. The badges, the menu buttons and the
drag handles stand once two photos are listed, and the badges count the
photos by their rows. A menu's item swaps a photo with the photo beside
it: b's *Move up* gives `[b.png, a.png, rows.csv]`. *Move up* is disabled
at photo 1 and *Move down* at the last photo, and nothing moves past
either end. A row that is no
photo is no drag item at all: inside the list's one `@for`,
`@if (isImageFile(file))` picks between two row templates, and only the
photo's row is a `cdkDrag`, since CDK slides every drag item a drag passes,
a disabled one too, and a photo held over one would take its place; a
drop's indices count the photos alone, and with the photos together a
photo's place among them is its row. CDK slides each photo a drag passes by
the dragged row's height and its gap to the next photo, which is exact only
while the photos stand together: a CSV between two photos widened that gap
by its own row, so a passed photo, or the slot, was drawn over it when two
photos differed in height or the pointer jumped past several rows. With the
photos together no photo and no slot meets the CSV's row
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md),
[ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)).
The wizard reads the photos and the other files apart, each in list order,
so what it processes is unchanged, and hands the reader the photos in badge
order. A mixed pick's history record takes the first file listed, now a
photo, for its name.

A drag shows where the photo will land and what can move. The slot it will
land in is an empty outline, its edge dashed in `--color-primary-text`,
which holds a graphic's 3:1 on the zone it shows through: 6.30:1 in light
and 11.60:1 in dark, high contrast as its base, under a mouse as under a
finger, since only the empty zone repaints under the pointer and a zone
that holds files keeps its resting fill. The photo hint above the list mixes
its 8% tint into that resting fill, so its words stand on one opaque colour,
which its painted case measures. The lifted row is drawn inside the
list (`cdkDragPreviewContainer="parent"`), where the list's width query
still lays it out, so at a phone's width it keeps its two-line layout, at
full strength; it moves only up or down (`cdkDragLockAxis="y"`), keeping up
with the pointer now that the row's `transition: all` is gone, and sets its
own `overflow: visible`, so its badge stands whole past the row's corner
without leaning on CDK's own reset layer, which kept it so. The handle says
`grab`, and `grabbing` once
pressed; while a photo is held the whole list says `grabbing`; a zone that
holds files says `default`, since a click there opens nothing. Only a row
that can move lifts under the pointer, and nothing lifts while a photo is
held. The handle is a 40 by 40 target round its glyph
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)),
and so are the menu button and the remove, each with its touch target held
to its box, so none reaches over another. The two 28px arrows that record
left are gone. The area's hover looks, the zone's border and fill, a
movable row's lift, the handle's glyph and the remove's red, stand under
`@media (hover: hover)`, and the two icon buttons drop Material's hover
layer where no pointer hovers, so a finger's tap leaves none behind
([ADR 0261](ADR/0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md)).

**Focus after a pick.** A pick through Browse takes Browse away with the
empty zone, and a focused button taken off the page drops focus to it. When
focus was inside the zone as the pick landed, on Browse or on **Add more
files**, and the pick listed a file, focus goes to **Add more files**, the
list's own way to pick again, which stands after the list
(`focusWhenRendered` with `onlyIfDropped`, so focus the host moved by the
render stays where the host put it). A key press on Browse hands focus on,
and so does a click in Chromium, which focuses the button it presses. A
click elsewhere on the zone, a click that focuses no button, as WebKit's
and Firefox's on macOS do, a tap, and a pick that finds focus outside the
zone move nothing. A drop never comes through the pick: a drop while Browse
holds focus leaves focus on the page (*Known gaps*). The landing is silent:
nothing says how many files the pick listed
([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)).

**Focus after a move or a remove.** A move is made from the row's menu,
and Material returns focus to the button a menu was opened from as it
closes, for a key, a click and a tap alike. That button moves with its
row, so after a move focus is on the moved photo's menu button. Angular
draws the swap by taking one of the two rows out of the page and putting
it back; when that is the pressed row its button loses focus, and
`swapWithPhoto` asks for it again (`focusWhenRendered` with
`onlyIfDropped`, `shared/utils/focus-when-rendered.ts`), acting only when
the render dropped focus to the page. After a pointer's press the button
is not `:focus-visible`, so a tap draws no indicator (ADR 0261). A drag
moves no focus. A remove takes its own button off the page, and the last
file's takes the list with it. When focus was inside the zone as the remove
was pressed, which a key press or a click in Chrome leaves on the remove
itself, focus goes to the remove of the row that takes the removed file's
place, else of the row before it, and to Browse once the list is empty, and
only if the render finds focus dropped to the page: focus on another row's
menu button stays there. A tap on WebKit, or a click in Safari, presses the remove
without focusing it, and nothing moves; before that, a tap on a remove on
the iPhone simulator drew the focus indicator on the next remove, and its
row as focused, after a tap that asked for neither (device journey D2 in
[e2e.md](e2e.md#device-journeys); ADR 0200). Nothing is
announced: the remove that takes focus reads the file now in that place. An
Enter held down moves a photo one place, or removes one file. Each repeat
used to press the control focus had moved to, so a held Enter on a remove
emptied the list and then opened the picker from Browse;
`focusWhenRendered` drops the repeats where focus lands until the key is
let go or pressed afresh. A move often hands no focus on, the menu's
return having carried it, so `swapWithPhoto` stands the same guard itself
(`dropRepeatsOfHeldKey`): a held Enter on a menu's item moves the photo
once and opens the menu no second time.

The camera dialog's remove works the same way. When focus stood in its
photos (`.image-grid`) as the remove was pressed, and the render dropped it,
focus goes to the remove of the photo that takes the place, else of the one
before it, else to *Take Photo*. A tap that held none there moves none, and
focus on another photo's menu button, or on the dialog's container, stays
(`camera-capture.component.spec.ts`, *after a press that held no focus in
the photos, as a tap on WebKit*;
[ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

Pinned in `file-dropzone.component.spec.ts` by "names each row's remove and
menu buttons by the file's place and name", "renames a row's buttons when its
file moves", the cases under *a photo row's menu* and *hover looks, where
a pointer hovers*, and the cases under *a pick that mixes photos and a CSV*,
*focus after a pick*, *focus after a photo moves* and *focus after a row is
removed*; the sixth `icon-labels:check` rule holds the class (*Accessible
names come from the catalog*). The grouping is held by four cases under *a
pick that mixes photos and a CSV*, among them *lists a pick's photos above a
CSV picked between them, in the order picked, and badges and names each
photo by its row among them*, and three drags under *at a phone's width*
keep every photo and the slot off the CSV's row, a shorter photo dragged
onto a taller one, a taller onto a shorter, and a photo that jumps two rows
in one move. Drags run by mouse through `dragByHandle` and by finger through
`dragByTouch` (`core/services/testing/drag-by-handle.ts`), and *reorders
photos by a touch drag on the handle, the CSV held still* reads the
handle's `touch-action` as `none` and every move of the finger cancelled,
so the page does not pan under it. The slot, the lifted row, the cursors
and the targets are held under *the pointer over the upload area*, *at a
phone's width* and *colours, as painted*. Run 1 in the browser, on 19
November 2026, read the CSV still mid-drag and dragged with the pane's own
pointer. The browser run of 25 November 2026 read photos first, a real Tab
onto Browse and a pick landing on *Add more files*, `:focus-visible`, and a
long-named photo and a two-row jump drawn clear of the CSV at 375px
(journey 126 in [e2e.md](e2e.md)); on the iPhone simulator a finger's drag
in Mobile Safari reordered three photos (device journey D1).

With a photo picked, the upload step asks *What are these images?* above two
chips, *Receipts* and *Statement*. Their listbox is named by that question. It
used to have no name: its `aria-labelledby` named `image-kind-label`, which
the question carried as a class and not as an id. The seventh
`icon-labels:check` rule holds that class
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).
axe cannot score the chips' labels, so `import-wizard.component.spec.ts`
measures them as painted, in the four palettes and with either chip picked:
the picked chip's label and checkmark on its fill, the other's label on the
page ("reads each receipt-or-statement chip's label at AA and the checkmark
at 3:1 in the four palettes, in both states"). At rest, in every palette
and with either chip picked, the picked label reads 7.22:1 on its fill and
its checkmark 7.22:1, and the other label 8.56:1 on the page in light and
14.52:1 in dark; high contrast moves none of the Material roles the chips'
labels, checkmark and fill are painted in (of the `--mat-sys-*` tokens it
moves only `--mat-sys-outline-variant`), so its palettes paint those as their
bases do
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)).
A focused chip paints Material's state layer over its fill, a sibling of
the label the painted walk does not see, so *reads a focused
receipt-or-statement chip's label at AA with its state layer over the fill,
picked or not, in the four palettes* focuses each chip, pins its focus
overlay at Material's 0.12 and lays the overlay's colour at that opacity on
the label: the picked label reads 6.01:1 in light and 5.39:1 in dark, the
other 7.07:1 and 10.95:1. And axe scores the labels itself once the focus
indicator spans Material puts inside them are hidden for that run alone,
which it otherwise leaves `incomplete` for overlapping backgrounds (*scores
the receipt-or-statement chips' labels for contrast with their
focus-indicator spans hidden in the ${scheme} scheme*); the step's full pass
runs on the chips as shown
([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)).
The browser run of 25 November 2026 read the focused chips by real Tab and
ArrowRight, *Receipts* picked at 6.02:1 in light and 5.40:1 in dark,
*Statement* at 7.07:1 and 10.97:1 (journey 126).

A press on the chip already picked, by click, Space or Enter, keeps it
picked. The listbox reported no value after such a press and the binding
wrote back the value it already held, so both chips read
`aria-selected="false"` and lost their fill and checkmark while the photos
were still read as receipts; the pick is now put back whenever the listbox
reports none. Pinned in `import-wizard.component.spec.ts` under *a second
press on the receipt-or-statement chip already picked*
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)).

### A file the import refuses

The import dropzone refuses a file it cannot take, too large or of a type it
does not read, with a banner under the dashed zone: *{name} is larger than
the 10 MB limit*, or that it is not a supported file type. A file shared from
another app that the share gate turned away is named in the same banner, with
two sentences of the gate's own, *{name} is empty* and *{name} is a backup:
pick it here to import it* ([share-import.md](share-import.md)). The banner is
`role="alert"`, because the refusal answers the pick, the drop or the share
the user just made, and its icon is decorative (`aria-hidden="true"`); the
icon reads in the message's own `--color-error-text` (*A glyph at rest is
not faded under its bar*). It used to have no role, so a refused file was
silent to a screen reader: to someone who could not see the banner, the pick
seemed to have done nothing.

Several refusals share the one alert, one sentence a file, joined by the
reader's own stop, `common.sentenceSeparator`: a Latin stop and a space in
en, 。 alone in ja and tc. The alert joins them through `joinSentences`, the
import area's one way to join two sentences
([i18n.md](i18n.md#two-sentences-joined)). None of the four sentences ends in
a stop of its own in any catalog, so none is given up or doubled (pinned in
"the sentences its alert joins", with the rendered "joins the files it
refuses with the reader's own stop"). A share's refusals follow any the
user's own pick left standing.

The banner sits below the zone, not inside it. The zone was once the
`role="button"` that opened the file picker, and ARIA gives a button
presentational children, so an alert inside one is kept only where a browser
chooses to keep it; no `role="button"` stands in the upload area now (*The
upload area has one button*). The drag handlers sit on a frame around the
zone and the banner, so a file dropped on the banner still lands, and a
click on the banner opens nothing. Pinned in
`file-dropzone.component.spec.ts` by "announces an oversized file it
refuses", which also checks that no `role="button"` stands anywhere in the
upload area, and "takes a file dropped on the refusal banner".

Below the zone, the banner can land under the fold: on a 768px-tall window
the zone fills the first screen, so a sighted user who dropped a file saw
nothing change. When the banner appears or what it refuses changes, the
dropzone scrolls it into view with `block: 'nearest'`, after the render that
inserts it, and a fresh pick that refuses the same file again brings it into
view again. A share's refusal is brought into view the same way. The scroll
is never smooth, so reduced motion has nothing to turn off, and it moves no
focus: an alert is announced where it is. Pinned by "brings a refused file's
message into view, and again when the next refusal rewrites it", "brings the
banner into view again when the same file is refused a second time",
"announces a share the gate refused in the same alert, brought into view"
and "scrolls nothing for a file it takes".

The banner keeps the names it refused and the reasons, never the sentences,
and writes the sentences as it renders. So a reader who switches language
with the alert standing reads it in the new language: the switch rewrites it
in place and brings nothing into view. Whether a screen reader announces the
rewritten alert again was not checked. Pinned by "rewrites a standing refusal
in the language the reader switches to" and "brings nothing into view when
the language changes under a standing refusal"
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).

## A page's state is said as well as shown

A page that failed to load, is offline, is waiting on a save or holds
nothing to act on says so in words a screen reader reaches, not by a
colour, a spinner or a greyed control alone.
[page-states.md](page-states.md) has each state whole; what follows is
what each gives a keyboard and a screen reader.

**A failed read is an alert, and its Retry is described by it.**
`app-load-failed` puts its sentence in a `role="alert"` span, so it is
announced as it arrives, and its button names that span with
`aria-describedby`: the button's name stays the one word, *Retry*, and
what would be retried is heard with it. The failed state stands in place
of the page's content, so no empty state and no figure of zero is read
beside it ([ADR 0214](ADR/0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)).
The dashboard's Upcoming Bills and Budget Progress, the note that heads AI
Insights when its summary leaves goals or budgets out, and Monthly's
sentence for last year's figures are the same component, so each is an
alert with a described button
([ADR 0253](ADR/0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md)).
The transaction list's own failed row, in place of the rows, is an alert
whose *Retry* or *Reload page* is described by its sentence too; an edge
row's button holds the sentence in its own words
([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

**Once the client has shut down the button is *Reload page*, or there is
none.** No read can answer then, so the button's name is *Reload page*,
still described by the sentence, and a press reloads. In the native app
there is no page to reload: no button is drawn, and the alert goes on to
say *Close the app and open it again.* The sentence is then the place a
page's hand-off lands, `load-failed-landing`, with `tabindex="-1"`:
focusable from code, out of the tab order. On the web `app-load-failed` and
the household's notice are one button whose name changes under the reader,
so focus on it stays; the transaction list's and its totals' rows and
Spending Patterns' banner swap one button for another, and focus goes from
*Retry* to the *Reload page* in its place. In the native app focus on a
button that leaves goes to the sentence, or for the totals to their group.
Focus anywhere else, or nowhere, is left
([page-states.md](page-states.md#a-client-that-shut-down),
[ADR 0251](ADR/0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md),
[ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md)).

**A household read that fails by itself hands focus to its notice.** The
notice takes the place of the member view or the setup, and the switcher
leaves with it. Focus on a control in any of them goes to the notice's
button, or its sentence where there is none; focus on the page's heading
stays, and a first load that fails moves nothing
([household.md](household.md#flows), ADR 0296).

**The period totals are a named group.** In both placements they are a
`role="group"` named *Period totals* (`transactions.totalsLabel`), whatever
they show. Focus that pressed *Calculate totals* or their *Retry* stands on
the group while the sweep is out, and goes to *Retry* when it fails, which
is announced; a press that held no focus there moves none
([period-totals.md](period-totals.md#retry),
[ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

**A card whose read is out shows a spinner, not an empty state.** Upcoming
Bills and Recent Transactions draw one from the opening of their first read,
and they and Budget Progress after a *Retry*, until the read answers. Each
is named for what loads, *Loading upcoming bills…*
(`dashboard.loadingUpcomingBills`), *Loading recent transactions…*
(`dashboard.loadingRecentTransactions`) and *Loading budgets…*
(`budget.loading`), in words drawn under it. A recent read that ends refused
or aborted lowers the spinner and shows the empty state, not the failed one;
a period change never reopens that read, so it brings no spinner back
([ADR 0282](ADR/0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md),
[ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md)).

**Focus is handed on after Retry.** A press on *Retry* removes the button
as the read opens. Once the read lands the page hands focus, through
`focusWhenRendered` with `onlyIfDropped` and `from:` the heading that held
it meanwhile, to the first control of what
loaded, else to the empty state's button, else to *Retry* again when the
read failed again. On Reports a body with no control of its own takes
focus on its tab's label; the Analysis tab's body has one, the *Show as
table* button under its trend, which takes focus there (*A chart reads as
text*); the dashboard's period *Retry* hands it to the
chosen period, and its Recent Transactions card's own *Retry* to the
first row. On Reports' Monthly tab the answer turns on the table's width:
where the table runs past its container, the container is a scroll region,
the body's first control, and takes focus; where the table fits, the
container is no tab stop, the body has no control, and focus goes to the
tab's label (*A region that scrolls takes focus, a name and its keys*;
[page-states.md](page-states.md#retry-and-focus)). The dashboard's cards
hand it on too: Upcoming Bills to its first row, Budget Progress to
*Manage*, or, when the answer holds no budget and the card leaves, to the
next card's menu or *Customize*; the AI note to the card's refresh button,
or its heading while refresh is disabled. Monthly's own *Retry* for last
year's figures hands it to the table's scroll region or the tab's label,
by the same rule, the table measured with its returned column first
([dashboard.md](dashboard.md#failed-and-not-read)).

**On the dashboard focus stands on a heading while the retried read is
out:** the card's own, or the page's for the period, each with
`tabindex="-1"`, so a slow read leaves the reader a place in the page. When
the read lands, focus goes on from there. Focus the reader has put anywhere
else stays, and so does focus they put on that same heading: the hold
(`holdFocusWhenRendered`) lets go the first time focus leaves the heading
or a pointer is pressed on it, and never stood where the reader held focus
elsewhere at the press, so only focus *Retry* left there is moved on. A
screen reader's cursor taken to the heading moves no focus and cannot be
seen, so that reader is moved on with the rest. This holds for all five headings, the four cards' and
the page's. The page's takes focus without a scroll, since on a phone it
can stand a screen above the figures that are being read again; a card's
heading is right above its card
([ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md),
[ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)).

**A landing out of view leaves the page with the reader.** Where the
landing after a retried read stands outside what is in view, the scroll
container less its `scroll-padding-top`, and the control *Retry* was
pressed from is still in view, focus goes there with `preventScroll`. Once
that control has left the page, what is asked about is the spot it stood
on, its box at the press moved by the scroll since, and not the page left
around it, which meets the viewport wherever the reader has gone. The
dashboard's period selector, the Monthly tab's label and Reports' *Show as
table* were such landings, each a screen from its *Retry*. A reader who has
scrolled away from the press, and any landing in view, get the browser's
own scroll, and 0303's scroll padding is what that scroll clears the
header's band by ([ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)).

**Every other page's *Retry* does the same.** Budgets, Reports, Import
history, the saved answers and the household stand focus on the page's
`h1.page-title`; Reports' comparison with last year on *Monthly Details*'
own heading, which carries `tabindex="-1"` for it; Goals, Recurring,
Forecast and the transaction list's first load on the heading of the page
each is drawn in, which `pageHeadingOf` finds at the press; and the category
manager on the header of the Settings panel it sits in, the one hold that is
a tab stop. Each is taken without a scroll and only when the press held
focus, and the landing after the read moves focus on with `held:` that
hold; every one of them is let go once focus leaves it, so a reader who
comes back to it is left there. A landing
no *Retry* armed, a horizon change that fails or the list's first load,
moves no focus from the heading, and a change of household still leaves
focus on the switcher. A period change on Reports that replaces a retried
read keeps that read's landing for the one that answers, and a household
*Retry* that ends on the notice that the household is not loaded on this
device lands on the notice, a region named by its title that is no tab stop
([page-states.md](page-states.md#where-focus-stands-while-a-retried-read-is-out),
[ADR 0299](ADR/0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md),
[ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)).

**Offline is a status region that is always there.** The shell's
`p.offline-line` carries `role="status"` and is in the page online and
offline alike, empty while online, so the words arrive in a region the
screen reader already knows and their leaving is heard too. Its icon is
hidden from a screen reader. `/household` keeps a status line of its own,
and `/ai`'s line about queued images is a status region
([ADR 0215](ADR/0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md), [pwa.md](pwa.md#the-shells-offline-line)).
*You're offline* is heard once on `/household`: the page's line says only
that household changes need a connection, and the shell's line there
leaves out its promise of a save. The shell's words change inside the same
region when a navigation is made while offline
([ADR 0254](ADR/0254-the-shell-promises-a-saved-change-only-where-one-can-be-saved.md)).

**Rows that stopped updating are said in a second status region, and its
button is outside it.** The shell's `p.stale-line` carries `role="status"`
and is always in the page, empty until a live read that had answered
stops, so *Some of what's shown may be out of date.* arrives in a region
the screen reader already knows. Its icon is hidden. *Refresh* stands
outside the region, so the announcement is the sentence alone, and names
the sentence with `aria-describedby`. While a refresh is out the button
carries `aria-busy` and `aria-disabled` and a press asks for nothing; it
is never `disabled`, so it keeps the focus it holds. A spinner stands in
its icon's slot for as long, hidden from a screen reader and without
Material's `tabindex`, and the button is no wider or taller for it; a fade
was not used, since `opacity:check` passes part strength only on a
natively disabled control. A refresh that failed changes the sentence in
place. Offline the region is empty, so the same thing is not said twice.
When the button leaves while it holds focus, as the mark clears, the
connection goes or, on a device, the client shuts down, focus goes to the
page's `h1` without the page scrolling up to it, and focus the reader had
put elsewhere stays there
([page-states.md](page-states.md#stale),
[ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)).

**A save that waits keeps its button, and says so once.** On the budget
form, the transaction form and the feedback dialog the submit button is
disabled only while the form is invalid and nothing is being saved, so
during a save it stays enabled and focus stays on it; it carries
`aria-busy`, and a second press is turned away. Its name becomes *Saving…*
and, while the write waits for a connection, *Saving… waiting for a
connection* (*Sending…* in the feedback dialog). The waiting words are
announced once, politely, through `AnnouncerService`, the first time a
save turns to waiting, however often the connection comes and goes during
that save. *Cancel* reads *Close* while it waits, and closing shows a
notice, which `NotificationService` announces, that the save will land.

**An action with nothing to act on is reachable, and names its reason.**
Reports' *Export* and the data page's *Full Backup*, *Transactions CSV*,
*Manage receipt images* and *Delete All* are `disabled` with
`disabledInteractive` at a known zero: the control stays in the tab order,
a press does nothing, and its reason is a line of text beside it that the
control names with `aria-describedby`. The line and the attribute are
present only while the control is held ([ADR 0217](ADR/0217-an-action-with-nothing-to-act-on-is-disabled-with-its-reason-and-delete-all-stays-for-a-household-member.md),
[data.md](data.md#actions-with-nothing-to-act-on)).

**A press that holds its own button leaves focus on it.** The offline
queue's *Sync Now* and *Clear Queue* on `/ai` have nothing to do once their
own press has worked, and a button disabled under the focus drops it to the
page. Both are `disabled` with `disabledInteractive` whenever they are
held: the button stays in the tab order, says `aria-disabled`, and its
handler returns first on a press. No reason line is written for them: the
card's figure and lines beside them say what waits, and a held button names
those of them that are drawn with `aria-describedby`, *Sync Now* adding the
page's offline line while offline. A button that can be pressed names none
([ADR 0292](ADR/0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md),
[ADR 0301](ADR/0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md),
[receipt-import.md](receipt-import.md)).

**An empty state offers its action as a button.** Where an empty state
used to give directions (*Create a rule under Budget → Recurring.*) it now
holds a button that does it, so the action is one press away for a
keyboard as for a pointer ([ADR 0216](ADR/0216-an-empty-state-is-a-sentence-case-title-one-sentence-and-a-button-and-a-new-account-is-not-told-to-adjust-filters-or-welcomed-back.md),
[onboarding.md](onboarding.md#empty-states)).

## Accessibility settings

Five preferences under **Settings → Preferences**, in an *Accessibility*
section, headed by its `h2`, below the theme and language controls.
`AccessibilityService` carries the first three from the account to the
document root the way `ThemeService` carries the theme (see [ADR 0070](ADR/0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md)).

| Setting | Stored as | What it does |
|---|---|---|
| Font size | `fontScale?: number` — one of `1`, `1.15`, `1.3` | Sets `--app-font-scale` on `<html>`, which `html { font-size: calc(100% * var(--app-font-scale, 1)) }` reads |
| High contrast | `highContrast?: boolean` | Adds `.high-contrast` to `<html>` |
| Reduce motion | `reducedMotion?: boolean` | Adds `.reduced-motion` to `<html>`, and zeroes the animations CSS cannot reach |
| Single-key shortcuts | `characterShortcuts?: boolean`, absent meaning on | Off, `n` and `?` reach the page instead of adding a transaction and showing the shortcuts ([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)) |
| Time to undo a delete | `undoWindowSeconds?: number` — one of `10`, `30`, `120`, `0` | How long a deleted transaction's Undo is offered, `0` until the page is left; anything else reads as ten seconds; a length just picked applies from the pick, before its save has answered (`effectiveUndoWindowMs`, `UndoWindowService`, [ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)) |

The three switches are named by the words their own label shows and
described by the hint under them (*Accessible names come from the catalog*);
`accessibility-settings.component.spec.ts` holds each name and description
in en, ja and tc, the eleventh `icon-labels:check` rule reads each pointer
where it points, and the emulator walkthrough reads all three. The window is
a `mat-select` named by its label, *Time to undo a delete*, and described by
its hint, *How long Undo is offered after you delete a transaction. Leaving
this page, switching to another tab or app, or locking the screen ends it.*
A save the account refuses puts it back to the length the account holds, and
no change is reported.

**The single-key switch (WCAG 2.1.4).** `n` and `?`, with `Shift+?` as one
of its spellings, are the only document-level shortcuts a single character
key fires, bound on the shell's host. The data page's backup area takes
Space and the household switcher takes typeahead only while they hold
focus, which 2.1.4 exempts. With the switch off, `KeyboardShortcutService`'s
`n` and `?` handlers return before every guard and before
`preventDefault()`, so a stray `n`, as speech input can type, reaches the
page and adds nothing; Ctrl or Cmd+K and Ctrl or Cmd+Z never read the
switch. The palette's Shortcuts section then lists only the chords and says
where to turn the keys back on, and the header's `?` hint stands down. The switch
acts on the device the moment it moves, as *High contrast* does, and a save
that fails puts it back to what the account holds as the refusal arrives,
unless the switch was flipped again since: the newer flip's own save then
decides (`NewestPick`,
[page-states.md](page-states.md#a-setting-that-saves-as-it-is-picked)); a switch made on another device reaches this one
at its next profile read
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md);
[shortcuts.md](shortcuts.md)).

**They ride the account, not the device.** A person who needs larger text needs
it everywhere they sign in, so these sit beside `theme` and `language` on
`UserPreferences` and are written with dotted field paths — only the touched
key is sent.

**Absence resets.** `effectiveFontScale`, `highContrastEnabled` and
`reducedMotionRequested` in `user.model.ts` are total functions over
`UserPreferences | null | undefined`, each returning its default for absent
input (and the font scale also for a value outside the list, which another
build may have written). `AuthService` calls `AccessibilityService.init(prefs)`
*unconditionally* on every preferences sync, so an account switch whose
preferences carry none of these keys resets the previous account's settings
rather than leaving them in force.

**What it stamps it puts back.** `AccessibilityService` records the
`high-contrast` and `reduced-motion` classes and `--app-font-scale` that
`<html>` held as it is made, and puts them back, and takes its listener for
the system's reduced-motion preference off, once its injector goes. In the
app that is inert, since the root injector lasts as long as the page; in the
unit run it keeps one spec's high contrast or text size off the next, and
the test main's page guard fails a run a spec left changed
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md);
[testing.md](testing.md)).

### Font size is a variable, not a class

`--app-font-scale` multiplies whatever the root already is, so it **composes
with the browser font size the user set for themselves** instead of overriding
it. That is also why the type scale is expressed in `rem` and icons in `em`: a
non-16px effective root carries every one of them along with it. At the default
scale the property is *removed* rather than set to `1`, so the CSS fallback
stays in control.

**A glyph beside words follows the text.** A `mat-icon`'s box is `1em`
(`mat-icon.mat-icon` in `src/styles.scss`), so a glyph is as large as the
`font-size` its rule gives it, and a size in px stays put while the words
beside it grow. Sixteen glyphs beside words were sized that way (the audit's
row A27 and its draft
[F7](ui-audit/ledger-2026-11.md#f7-glyph-sizes-set-in-px-stay-put-when-the-text-grows)).
Fifteen now take the step of the type scale that is their size, with
`width: 1em` and `height: 1em` beside it, since a component's own
`width: 18px` outranks the global rule and would hold the box while the font
grew
([ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md)):

| The glyph | Its rule's `font-size` | At Extra large | Which |
|---|---|---|---|
| 14px | `var(--text-sm)` | 18.2px | a stat card's delta arrow |
| 16px | `var(--text-base)` | 20.8px | the transaction form's verify flags on its amount and date fields; in the import review, the verify flags, the duplicate badge's clear, the recurring link's glyph and a chip's remove, change and country buttons |
| 18px | `var(--text-lg)` | 23.4px | Security's lock notice, About's delete on a sent entry, the form's suggestion dismiss, the import history's file-type and engine glyphs and the import review's currency caret |
| 20px | `var(--text-xl)` | 26px | a phone row's swipe actions |
| 22px | `1.375rem` | 28.6px | a Settings panel's glyph, the category form's icon options and the bottom bar's links |

The scale steps from 20px to 24px, so a 22px glyph is written `1.375rem`,
which follows the root as a step does, and the scale gains no step. At the
default text size nothing moved.

**Two boxes grow with their glyph.** Each was sized in px for the glyph it
holds, with 2px to spare above and below it, and would have been outgrown at
Extra large. The bottom bar's pill (`.icon-pill`) is `height: 1.625rem` and
keeps its 48px width: 48 by 26px at the default size and 48 by 33.8px at
Extra large, in a link that stays 52px tall and a bar that stays 64px
([layout.md](layout.md#the-bottom-bar)). The box of the import review's
remove, change and country buttons (`.extra-remove, .extra-country`) is
`1.25rem` tall, so each button is 28 by 20px and then 28 by 26px, and its
`::after` hit area is as it was. The import history's glyph is set on its
line by `vertical-align: -0.2222em`, two ninths of its own size, where the
offset was `-4px`. No other holder changed: a 32px button holds a 23.4px
glyph with 4.3px clear a side, and a chip that is as large as its content
grows with its glyph.

**A glyph no rule sizes follows the root.** It takes the icon font's base,
`%material-icon-base` in `src/theme/_fonts.scss`, which is `1.5rem`: 24px
at the default text size, 27.6px at Large and 31.2px at Extra large
([ADR 0266](ADR/0266-an-unsized-glyph-takes-its-size-from-the-root.md)).
That is the Smart Search title's glyph, the transaction form's two trend
glyphs, a field's suffix and every other bare `mat-icon`. Material sizes
two glyphs from tokens of its own, 24px unless set, and the `html` rule in
`src/styles.scss` sets both to the same `1.5rem`:
`mat.icon-button-overrides((icon-size: 1.5rem))`, for an icon button's
glyph, a drawn `svg` in one, the date picker's toggle and the paginator's
arrows, and `mat.menu-overrides((item-icon-size: 1.5rem))`, for a menu
item's glyph box, which would otherwise cut a 31.2px glyph. An icon
button's box does not grow: it stays 40px, or 48px where a holder sets it,
and its padding is what the glyph leaves, 4.4px a side round 31.2px in
40px. The period chip's clear, a box round a glyph the scale already
sizes, is `1.5rem` too.

The form's type flag is the sixteenth glyph, and takes no size of its own
by decision: it stands in the checked segment in place of that segment's
trend glyph, so it keeps the trend glyph's box at every text size, 24px
and then 31.2px, and its arrival moves neither the group nor the checked
word (the flag is
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)'s;
sized by the scale it was 31.2px at Extra large beside a trend glyph then
24px, and slid the segment's word 7.19px in English).

**Two toggle rows make room on a 320px phone at Extra large.** With its
glyphs grown, the transaction form's *Expense / Income* group needed 303px
of the 286px its row leaves it, in English. In a row under `15rem`, which
of the phones the app is held at is that phone at that text size alone,
the group drops its tick and the room Material keeps for it, pads its
words 8px a side and sets the checked word at weight 600; both glyphs
stay. The goal contribution's *Add / Take back* needed 281px of a 249.6px
row, and in a row under the same `15rem` takes the shared narrow rule: no
glyph, no tick, the checked word at weight 600, words that wrap last. A
320px or a 375px phone at Extra large is under it; every row at the
default text size, and the 400px dialog at Extra large, keep the glyphs
and the tick
([layout.md](layout.md#a-toggle-group-in-a-narrow-row)).

**What still does not follow.** Glyphs Material sizes in px in its own
stylesheets: a chip's remove, trailing and primary icons at 18px and its
avatar at 24px, a stepper's step glyph at 16px and its error's at 24px, an
expansion panel's indicator and a sort header's arrow at 24px, the
select's and the calendar's arrows, a slide toggle's icons at 16px and a
button toggle's tick at 18px. Six large glyphs keep their px too, each an
illustration above its words and not a glyph beside them: the lock
screen's padlock, the import wizard's three and the two upload areas' (the
table below).

Held in `src/app/glyph-size.spec.ts`, the describe *a glyph no rule
sizes*, at the three text sizes under the app's sheet order: a bare glyph,
one in an icon button at 40px and at 48px, a drawn `svg` in an icon
button, one in an open menu's item and one as a field's suffix; and the
two rows in `transaction-form.component.spec.ts` and
`goal-contribute-dialog.component.spec.ts`, in en, ja and tc.

**Check:**

```bash
npm run font-size:check
```

`scripts/check-font-size.mjs` fails a font size set in px, by
[ADR 0145](ADR/0145-a-class-found-by-reading-becomes-a-gate.md)'s rule: such
a size compiles, lints, passes every spec at the default text size and
looks right in a screenshot taken there, and it is readable from one file.
It runs in CI's *Check font sizes* step, in the `static` job, after *Check
resting opacity* and before *Check colour contrast*.

- **What fails.** A `font-size` in a rule, at any depth of nesting; the
  size in a `font` shorthand, read up to its `/`, so `font: 14px/1.5 Roboto`
  fails; Tailwind's arbitrary `text-[18px]`, with its variants, `!` and a
  `length:` hint, and the arbitrary properties `[font-size:…]` and
  `[font:…]`, in a template or a stylesheet's `@apply`; in a template, a
  declaration in a static `style` attribute, `[style.font-size.px]`, a
  style binding to one quoted literal and a `<style>` element, read as a
  stylesheet; and a size token where it is declared, that is, a custom
  property whose name holds the words `font-size`, ends in `text-size` as
  Material's label and title sizes do, or is a step of the type scale,
  `--text-xs` to `--text-9xl`, the same token in an override mixin's map
  included. Every other absolute unit fails as px does, pt, pc, in, cm, mm
  and Q, each a fixed multiple of a px, and so does a px anywhere in the
  size: a term of a `calc()`, a bound of a `clamp()`, `min()` or `max()`, a
  `var()`'s fallback.
- **What passes.** `rem`, `em`, `%`, a keyword, a step of the scale, `0`
  and `0px`, and `vw`, which follows the window and not the reader. A named
  utility (`text-lg`) is a rem from Tailwind's scale. `line-height` and
  `letter-spacing` in px pass, the line height after the shorthand's slash
  with them (`font: 1rem/20px Roboto`, `text-lg/[20px]`), and so do
  `width`, `height` and every other length: the gate reads the font size a
  rule sets and nothing else. A custom property of any other name passes
  (`--mat-icon-button-state-layer-size: 40px` is a box), a px inside any
  other call is not read (`rem(18px)`), and a commented-out declaration is
  not counted.
- **What it reads.** Every `.scss`, `.css` and `.html` under `src`, and
  every `template:` and `styles:` string, quoted or in backticks, in a
  non-spec file that declares a `@Component`, a second component's
  included. Each declaration is read with every selector above it, the way
  `opacity:check` reads a stylesheet.
- **`KEPT`, `DUE_TO_MOVE` and their ratchet.** A size in px that the tree
  holds is recorded by name in one of two tables, each row with its
  reason. `KEPT` holds the six that are in px on purpose, in the table
  below; the icon font's base was a seventh until it moved to rem, and the self-test fails a base written in px. `DUE_TO_MOVE` holds the sizes a repair has yet to reach, and holds
  no row: the sixteen glyphs were recorded there when the gate landed, and
  the commit that converted a rule deleted its row. A row is one rule,
  keyed by its file and its resolved selector, `&` standing for the level
  above and `@media` left out, so it outlives a moved line and a changed
  breakpoint and does not outlive a renamed selector. A count may only go
  down: a px size under a rule with no row fails, as does one more than a
  row's count, and a row whose rule holds fewer, or none, or whose file is
  clean or gone, fails as stale, so a repair edits the table in its own
  commit.
- **What it cannot see**: a glyph Material sizes in px in its own
  stylesheets, above; a size that arrives
  from elsewhere, that is, `font-size: var(--x)` under a name that does not
  say font size, a Sass variable, a mixin's argument, a function's result,
  a unit joined on by interpolation (`#{$n}px`) and Sass's nested
  `font: { size: 18px }`; Material's `icon-size` tokens, some of which size
  a glyph's font with its box and the rest a box alone, and its system
  tokens, whose names end in a bare `size`; a size set from TypeScript,
  which lint holds instead (below), a host binding, `[ngStyle]`, a `[style.font-size]` bound to anything but one quoted
  literal, and a class named in code and not in a template; text that is
  not CSS text, a chart's labels, which Chart.js draws on a canvas, and an
  SVG `font-size` attribute; Tailwind's own scale, since
  `tailwind.config.js` is outside `src`; a `template:` that is not a
  string literal; and a spec's host template.

`font-size:check` reads no TypeScript, so `npm run lint` holds the three ways
code writes a size on a style: an assignment to a member named `fontSize`,
plain or computed (`el.style.fontSize = …`, `style['font-size'] = …`),
whatever it is written on, so a style object held in a variable is read
too; a `setProperty('font-size', …)`; and a `setStyle(el, 'font-size', …)`
or `setStyle(el, 'fontSize', …)`, on a renderer or called bare. All three
are `no-restricted-syntax` selectors in the list every `.ts` file under `src/app` but a spec is held
to. Two populations are exempt, each by a block of `eslint.config.js` that
restates the rest of the list and carries its reason:
`shared/directives/fit-text.directive.ts`, the one place in the app's own
code that fits text to its box, in px from the size it measured and down to
a 12px floor
([ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md));
and the helpers under `core/services/testing`, which only specs compile and
one of which sizes a probe to read what a size token computes to
(`icon-box.ts`). `scripts/check-lint-guards.mjs` holds both exemptions in
both directions and proves, by fixture, that each exempt file is still
under every other selector. Lint does not read a `font` shorthand
(`style.font`, or a canvas context's `font`), `cssText`,
`setAttribute('style', …)`, `Object.assign(el.style, { fontSize })`, a
`setStyle` whose property name is not a string literal, a `setStyle`
reached by a computed name (`renderer['setStyle'](…)`), or a
custom property set from code that a stylesheet then reads as a size.
Chart.js sizes its canvas text from option objects (`font: { size: 12 }`),
which are no style and stay unread by either gate
([ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)).

| File | Rule | Size | What it is |
|---|---|---|---|
| `app-lock.component.scss` | `.lock-icon` | 48px | the lock screen's padlock, above its title |
| `import-wizard.component.scss` | `.ai-icon` | 48px | the wizard's glyph while a file is read |
| `import-wizard.component.scss` | `.success-icon` | 72px | the wizard's tick when a read has finished |
| `import-wizard.component.scss` | `.error-icon` | 72px | the wizard's mark when a read failed or found nothing |
| `file-dropzone.component.scss` | `.upload-icon` | 40px | the import upload area's glyph |
| `data-management.component.scss` | `.import-dropzone mat-icon` | 40px | the data import upload area's glyph |

The run reads *Checked 117 stylesheets and 108 templates, inline ones
included, for font sizes set in px (6 recorded: 6 that stay, none due to
move to the type scale)*; its self-test has 153 cases. A finding names its
file, its line and the rule it stands in, an unquoted `url(…)`'s address
shown in both as the source holds it, and the advice under it is to set
the size in rem or em, or take a step of the scale, and give a glyph a `1em`
box.

### High contrast is not a second theme

It moves no surface and no brand colour, and a `.dark-theme.high-contrast`
block continues the dark-neutral ramp, so contrast and theme multiply rather
than fight. What it moves, all in `src/styles.scss`
([ADR 0246](ADR/0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md),
which amends [ADR 0070](ADR/0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md)'s
*legibility tokens only*):

- **The app's six legibility tokens**, `--border-primary`,
  `--border-secondary`, `--border-strong`, `--text-secondary`, `--text-muted`
  and `--text-disabled`, each further along the ramp its own theme already
  uses. The three borders read at least 3:1 on each of five surfaces
  (`--surface-card`, `--surface-background`, `--surface-muted`,
  `--surface-strong` and `--surface-hover`) in both palettes, and
  `npm run contrast:check` scores those thirty pairings in a table of its
  own, `HIGH_CONTRAST_EDGES`, in `light-hc` and `dark-hc` only (*Colour
  contrast is a property of a pair*). Eight dividers once drawn in
  `--surface-muted`, a surface's colour high contrast never moved, are drawn
  in `--border-secondary`, the same colour outside high contrast.
- **Five of Material's roles, by their own tokens**, in the `.high-contrast`
  block: `--mat-sys-outline-variant` takes `--border-primary` (an outlined
  card's border, `/ai`'s rules, every other Material hairline); the disabled
  label colour of the text, filled, stroked, tonal and raised buttons and the
  icon button's disabled icon colour take `--text-disabled`; a stroked
  button's outline takes `--border-primary`, enabled
  (`--mat-button-outlined-outline-color`) and disabled
  (`--mat-button-outlined-disabled-outline-color`) alike, so that a
  disabled one is told by its words and reads no heavier than an enabled
  one (in the disabled words' colour it read 7.56:1 in light and 11.31:1 in
  dark, against 4.83 and 5.15); and an outlined form field's focus outline
  is 3px (`--mat-form-field-outlined-focus-outline-width`).
- **Every tinted border.** A border that mixes a share of a hue over
  transparent, an error box's, a warning's, an AI card's, is written by
  one mixin, `tinted-edge` in `src/theme/_tinted-edge.scss`, as
  `var(--tinted-edge-firm, color-mix(in srgb, <hue> <share>, transparent))`.
  `.high-contrast` sets `--tinted-edge-firm: var(--border-primary)`, which
  inherits from `<html>`, so all 24 such borders in 12 stylesheets take
  the border's own colour there and compute as they did outside it. The
  lowest the firm edge reads is 3.83:1 in light, on `/data`'s smart-import
  section against its gradient's first stop, and 4.20:1 in dark, on the
  import drop zone's hovered fill. The hue is lost: a box told by the tint
  of its edge is told there by its fill and its words. In the import
  review a selected row keeps its checked checkbox and a duplicate row its
  *Duplicate* badge. Three hover rules take the mixin too, and each also
  changes its fill
  ([ADR 0265](ADR/0265-a-tinted-border-firms-in-high-contrast-through-one-mixin-the-sign-in-card-shows-one-edge-and-a-stroked-buttons-outline-is-one-colour-enabled-or-disabled.md)).
- **Two of Material's transparent lines.** A progress bar's own 1px
  transparent outline takes `--border-primary`
  (`.high-contrast .mdc-linear-progress`), so a track gains an edge and its
  fill is left as Material ships it. Every elevated card's transparent 1px
  `::after` border takes `--border-primary` and the card's own corner
  (`.high-contrast .mat-mdc-card:not(.mat-mdc-card-outlined)::after`). Six
  cards that draw a border of their own, the budget progress card, import
  history, the AI summary, the insight narrative, `/about`'s donate card and
  the sign-in card, set
  `--high-contrast-card-edge: transparent`, which the rule reads first, so
  each shows one edge, its own, held at 3:1. The property is registered
  with `@property` as one that does not inherit, with no initial value so
  the rule's fallback still answers where nothing sets it, and the
  `::after` takes its card's value by `--high-contrast-card-edge: inherit`.
  A `mat-card` nested in one of the six therefore keeps the firm edge its
  holder gave up
  ([ADR 0314](ADR/0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)). The sign-in card's glass
  border takes `--border-primary` there, 4.83:1 in light and 5.15:1 in dark
  against the card's fill; against the brand gradient behind the card it
  reads 1.32 to 2.36:1 in light and 3.39 to 4.94:1 in dark, and the card's
  fill is what tells the card from the page. Both lines are drawn where
  Material already drew them, so no box moves by a pixel in either mode.
- **A 3px focus ring**, and a 3px focus indicator inside a Material button
  (*A focused control shows one indicator*).

A tab strip keeps one line, the app's: `--mat-tab-divider-height: 0` on
`mat-tab-group[appTabStripScroll]` switches Material's faint divider off in
every mode, so high contrast firms one line and not two. Each rule over a
Material selector counts more than the rule it meets, and
`src/app/high-contrast.spec.ts` reads the cards' edges, the outlined card's
border, the tracks, the disabled words, a stroked button's outline enabled
and disabled, the field's focus and the boxes in the four palettes under
the app's sheet order; `src/app/tinted-edge.spec.ts` reads each tinted
border under its component's compiled stylesheet, and
`login.component.spec.ts` the sign-in card's one edge
([testing.md](testing.md)). `npm run colors:check` fails a `color-mix()`
written in a border or an outline outside the mixin, and holds the mixin's
hue to a declared `var()` or `currentColor`. It fails two other ways to
the same edge as well: a Sass variable that holds a `color-mix()` where
a border or an outline reads it, found by Sass's scope, and a ring, a
`box-shadow` layer over a `color-mix()` with no offset and no blur. Either
fails as well when the mix comes from another module or through a custom
property (*Colours come from tokens*)
([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md),
[ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)).
`contrast:check` cannot read a `color-mix()`, so the 3:1 is the painted
cases'.

It is unrelated to forced-colors mode, which replaces author colours with
system ones regardless of this setting.

### Reduced motion has to reach three places

`AccessibilityService.reducedMotion()` is the **OR** of the account preference
and the OS's `prefers-reduced-motion`. Three consumers read that one signal,
because CSS alone cannot reach the last two:

| Consumer | How | Why CSS is not enough |
|---|---|---|
| Stylesheets | `.reduced-motion *` collapses animations and transitions to `0.01ms`, mirroring the `@media (prefers-reduced-motion: reduce)` block above it | A media query cannot be switched on from script, so the in-app override needs its own class |
| Material tab strips | `AccessibilityService.tabAnimationDuration` (`'0ms'` / `'200ms'`) bound to `[animationDuration]` | Material animates through the Web Animations API, driven by an explicit input |
| Charts | `ChartThemeService.animation()` returns `false` instead of `{ duration: 400 }` | Chart.js animates a canvas off the main thread, where no stylesheet reaches |

Both kill-switches collapse durations rather than removing animations, so
animation-end hooks still fire.

The settings toggle for this one reads the account's own half,
`AccessibilityService.reducedMotionPreference`, not `reducedMotion()`. Bound
to the resolved value it would read "on" — unturnable off — for anyone whose
OS already asks for reduced motion, while writing `false` to a preference
that was already false. It reads the service and not the account's stored
value, as font size and high contrast do: a pick whose save is refused stays
applied on this device, and the next save that lands puts the account's look
back, and a switch that follows the service shows the pick while the page
does and goes back with it. *Theme* and *Language* follow their services the
same way, `ThemeService.theme` and `TranslationService.requestedLocale`; the
language select reads what was last asked for, which a catalog that fails to
load puts back to the language on screen
([ADR 0300](ADR/0300-a-settings-control-shows-the-look-the-page-has.md)).

**Adding a new animation?** If it is CSS, both kill-switches already cover it.
If it runs through WAAPI or paints to a canvas, inject `AccessibilityService`
and read `reducedMotion()` — nothing sweeps for the ones that do not.

**Check:**

```bash
npm run motion:check
```

`scripts/check-motion.mjs` holds the CSS half to what is actually checkable: both
kill-switches still exist in `src/styles.scss`, still declare all four properties
with `!important`, and still cover `*`, `*::before` and `*::after` — and no
component stylesheet declares an `!important` duration of its own. That last one
is the way a component gets past them: `*` is specificity zero, so an
`!important` duration in a component rule ties on importance and wins on
specificity, and that component keeps moving for a reader who asked it not to. A
duration of about zero is the kill-switch's own spelling and passes; a
declaration inside the component's **own** `prefers-reduced-motion` block is
cooperating and is skipped. A declaration that has to outrun the kill-switch
would be recorded in the script's `ALLOWED` table with its reason; the table
is empty, and a repair edits it in the same commit.

The check says nothing about `forced-colors`, and there is no rule to write
there: three stylesheets declare it, each because it paints a focus or
selection state of its own. The sidebar and the bottom nav outline their
active item in forced colours, and `src/styles.scss` takes the app's outline
off a Material control only under `forced-colors: none`, so forced colours
keep the outline Material draws there, and draws a sidebar link's focus
indicator 4px inside the link under `forced-colors: active`, clear of the
outline that marks the page's own link. A gate demanding it of the rest
would be a gate that asserts nothing. `npm run test:forced-colors` renders
the buttons' and the link's in a local run (*A focused control shows one
indicator*), and the four state cues' (*A state shows without its colour*).

### A hover look is a mouse's

A touch screen has no pointer at rest, and a browser on one keeps `:hover`
on the last thing tapped until something else is tapped. A hover look
written bare therefore stays on a tapped row, link or button as if it were
chosen. Every hover look the app writes stands under
`@media (hover: hover)`, the query a device answers when its first pointer
can rest over a thing:

```scss
.kind-link {
  @media (hover: hover) {
    &:hover {
      background: var(--surface-hover);
    }
  }
}
```

A hover look that shared its rule with another state is written twice:
`:focus-visible`, or a checked class, keeps the rule on its own, and
`:hover` takes a copy under the query, so a keyboard on a tablet still
sees its focus look. A Tailwind `hover:` utility is a bare `:hover` rule
too, since this build does not set `hoverOnlyWhenSupported`; the one the
app applied, the scan button's border, is the plain utility inside
`&:hover` under the query, and no template writes one.

Material paints a hover layer of its own, which is not the app's rule to
move. Where one lingered after a tap it is taken off under
`@media (hover: none)`: by its token where Material reads one (the upload
area's two icon buttons and the drawer's rows set theirs to 0), and for a
tab, whose layer is a fixed opacity that reads no token, by one rule in
`src/styles.scss`, two classes heavier than Material's (five to its
three), that leaves the
layer of a tab the keyboard or a script focused:

```scss
@media (hover: none) {
  .mat-mdc-tab:hover:not(.cdk-keyboard-focused):not(.cdk-program-focused) .mdc-tab__ripple::before {
    opacity: 0;
  }
}
```

```
npm run hover:check
```

`scripts/check-hover.mjs` holds it, in CI's static job after its own
`--self-test`. It reads every stylesheet under `src`, every inline style
in a component, and every template. It fails a `:hover` rule outside the
query (nesting counted as Sass reads it), a rule that shares its selector
list with a selector that has no `:hover`, such a selector inside the
query, where a touch device would lose it, an `@apply` of a hover utility
outside the query, and a hover utility in a template. A list shared inside
`:is(…)` or `:where(…)` (`:is(:hover, :focus-visible)`) is read as a
shared rule, an `@apply` is read whether a semicolon or its block's brace
ends it, and a utility is read as a class, as the name of a
`[class.hover:…]` binding, behind a named group or peer
(`group-hover/row:`), behind a bracketed variant
(`data-[state=open]:hover:`, `[&_p]:hover:`, `has-[:checked]:hover:`) and
as an arbitrary variant (`[&:hover]:`). `:hover` inside `:not(…)` is the
state at rest and is passed over, in a stylesheet and in an arbitrary
variant (`[&:not(:hover)]:`) alike, and so is a rule under
`@media (hover: none)`, which is written for the touch screen on purpose.
`(any-hover: hover)` does not count as the query: a phone with a mouse
paired answers it while its screen is still tapped. Its allowlist is
empty. It cannot see a hover look laid by script, a selector or a class
name put together at run time, or Material's own layers
([ADR 0314](ADR/0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)).

ChromeHeadless answers `(hover: hover)` on a Mac and `(hover: none)` on the
Linux runner, so no unit case stands on either answer: `tab-hover-layer.spec.ts` and the upload area's and the sidebar's
specs read the `(hover: none)` rules from the stylesheet, and the gate
reads the source.

### Colour contrast is a property of a pair

**Check:**

```bash
npm run contrast:check
```

A stylesheet declares one token at a time, so nothing in it can say whether a
colour reads — contrast exists only between a foreground and a background, and
the author picks the token against whichever background happened to be on
screen. That is how three dark-mode chips shipped at 4.09, 4.10 and 3.00:1: an
income chip, a warning banner and an expense chip, all on the dashboard, all
under AA, with nothing to say so.

`scripts/check-contrast.mjs` scores a **hand-written table** of the pairs the
app paints, in **four** rendered modes — light, dark, light + high contrast,
dark + high contrast. Three things about that are worth knowing:

- There are four modes, not three: `.high-contrast` and
  `.dark-theme.high-contrast` are separate blocks resolving to different
  palettes.
- The two high-contrast blocks declare **zero** `--color-*` tokens — they
  override `--border-*` and `--text-*`, and `.high-contrast`, which holds in
  both palettes, a few of Material's `--mat-*` tokens — so the colour tokens
  are identical there to the ones underneath.
- Pairing cannot be derived from the names. The base token is a **fill**,
  `-light` is a **tinted background**, `-text` is the AA-corrected
  **foreground**. Scoring every token as a foreground on `--surface-card`
  fails 14 of 20 in light, and nearly all of those are false positives: a
  chart bar owes nothing to a card it never sits on.

Rows come in three kinds: **required** (must clear its threshold in every
mode), **exempt** (recorded with the reason it is not a rule — a disabled
control, a divider, a combination nothing paints), and **frozen** (fails
today, pinned at the ratio it measures, may only improve; when one reaches
its threshold the script asks to have it promoted).

A required row's threshold is 4.5:1, the bar for text, unless the row names
3:1, the bar WCAG 1.4.11 sets for a graphic that carries meaning. Eight rows
do, because what they hold is a glyph, a dot or an outline, never a word:

| Pair | What it holds |
|---|---|
| `--color-ai` on `--surface-card` | the AI features' icons |
| `--color-primary-text` on `--surface-background` | the upload area's drop slot, a dashed outline, on the zone's resting fill, under a finger or a mouse: 6.30:1 in light, 11.60:1 in dark ([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md), [ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)); it used to be exempt, painted by nothing |
| `--color-error` on `--surface-card` | the exact-duplicate mark and the dropzone's hovered remove; the data page's danger icon, on its error tint, is measured in the row's reason |
| `--color-error` on `--surface-background` | the import wizard's failure icons, and the low-confidence dot on an unchecked review card |
| `--color-warning-text` on `--surface-background` | the review card's amount and type flags, and the medium-confidence dot |
| `--color-success-text` on `--surface-background` | the wizard's success glyph, and the high-confidence dot |
| `--color-warning-text` on `--color-expense-light` | the transaction form's type flag in the checked Expense segment: 4.11:1 in light, 6.95:1 in dark |
| `--color-warning-text` on `--color-income-light` | the transaction form's type flag in the checked Income segment: 4.57:1 in light, 4.95:1 in dark |

A row at 3:1 says nothing about text in the same colour: `--color-error`
is 3.76:1 on the light card, so error text reads in `--color-error-text`.

`--self-test` asserts that every `--color-*` token the light palette declares
appears in `PAIRS`, `EXEMPT` or `KNOWN_FAILURES`, or in a named `NOT_PAINTED`
list, so a new token cannot be added unaudited. It also runs the frozen-row
ratchet, `frozenRowFinding`, over a synthetic row — at its floor, worse than
it, and clearing its threshold — since the real frozen table is empty.

The first run fixed four pairs — `--text-muted` moved to gray-600 (it measured
4.39 and 4.43 against `--surface-muted` and `--surface-background`), and the
three dark chips' `-text` tokens each moved one step lighter, with
`--color-expense-light` moving one step darker to meet its text — and froze
four more. Those four are fixed: the type toggles paint the income and expense
`-text` tokens that already existed, and two new ones name the foreground on
the error and primary tints, `--color-error-text` and `--color-primary-text`
([ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)).
The frozen table, `KNOWN_FAILURES`, is empty and stays. A pair written into
`PAIRS` that measures under its threshold fails the build, and reaches
`KNOWN_FAILURES` only if someone moves it there by hand, as a row with its
reason and its measured floors. A pair axe's `color-contrast` rule finds on a
route the walkthrough renders fails the smoke walkthrough instead, and is
frozen, if at all, in `axe.ts`'s `KNOWN_VIOLATIONS`, by rule id per route with
its reason — never in `KNOWN_FAILURES`. `--color-income` and `--color-expense`
are named as fills in `NOT_PAINTED`: nothing paints either as text.

**High contrast's edges are scored in a table of their own.**
`HIGH_CONTRAST_EDGES` lists each of `--border-primary`, `--border-secondary`
and `--border-strong` on each of `--surface-card`, `--surface-background`,
`--surface-muted`, `--surface-strong` and `--surface-hover`, fifteen rows,
each with its reason, and `edgeFindings` scores them at 3:1 in `light-hc`
and `dark-hc` only, thirty pairings, on a report line of their own
(*Scored 30 high-contrast edge pairings … at 3:1.*). The table is kept apart
from `PAIRS`, whose rows are scored in all four modes: outside high contrast
a border is a hairline, and the `EXEMPT` rows that say so keep holding. Eight
self-test rows hold the table, among them that an edge under 3:1 is a finding
in a high-contrast mode only and that a row naming an unknown token is one
([ADR 0246](ADR/0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md)).

Dark `--text-muted` is not a Tailwind gray. Gray-400 measured 4.28:1 on
`--surface-hover`, where muted copy sits on the review card's resting chips
and under every hover, so the token is gray-400 lifted towards white along
its own hue to `#a3a9b5`, 4.60:1 there
([ADR 0164](ADR/0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md)).

**A category's colour is not a token.** The category chip paints a
category's icon, and as a pill its label, in the category's own colour on a
tint of it, and that colour is data — picked from the category dialog's
palette, or carried in a backup — so no row in `PAIRS` can score it. Painted
on a translucent tint of itself, a light category measures 1.95:1 in light —
the orange tile, `#ff9800` on `#fff2df` — and a dark one, even lightened 30%,
measures 3.95:1 in dark — `#9C27B0` as `#ba68c8` on `#3e2043`; every default
colour fails in one theme or the other. So the tint is composited over
`--surface-card` and painted opaque, the foreground sits on one known colour
whatever surface holds the chip, and `ensureContrast`
(`core/utils/color-contrast.utils.ts`) mixes the colour towards black in
light and towards white in dark, keeping its hue, until it reads 4.5:1
there. The gate is `category-chip.component.spec.ts`: it measures the
painted tile and pill for every default category's colour and four hostile
ones, in both themes, and holds the composited surface to the stylesheet's
`--surface-card`
([ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)).

A category's colour reaches a template in one of three ways, and
`colors:check` fails any other
([ADR 0169](ADR/0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md)):

- **The chip**, `<app-category-chip>`, wherever a tile or a pill fits. Its
  tile is opaque, so the surface under it does not matter.
- **A glyph through `categoryGlyph`**, named for the surface it sits on:
  `cat.color | categoryGlyph:'panel'`. Anywhere else, a glyph in the
  category's colour sits on whatever is beneath it, and that is rarely one
  colour: a select option is painted at rest, hovered, active and selected.
  `CATEGORY_SURFACES`, beside `ensureContrast` in
  `core/utils/color-contrast.utils.ts`, lists every tone each surface takes
  in each theme. `categoryGlyphColor` moves the colour against the hardest
  of them, the darkest in light and the lightest in dark, the same way the
  chip moves its own glyph, so the glyph clears 4.5:1 on every tone. The
  pipe reads `ThemeService.effectiveTheme()`, so a theme switch repaints
  it. The surfaces are:

  | Key | What the glyph sits on |
  |---|---|
  | `dialog` | a dialog's surface, under a closed select |
  | `panel` | a select panel's option at rest, hovered, active and selected |
  | `menu` | the same four, and a menu's current item on `--surface-menu-current` |
  | `subtle` | `--surface-subtle`, under each budget in the dashboard's Budget Progress widget |
  | `reviewCard` | the import review card checked, unchecked, hovered and flagged as a duplicate, each at rest and under the category button's hover and keyboard-focus layers |
  | `suggestionChip` | the transaction form's suggested category, `--surface-suggestion` and its hover |
  | `iconGrid` | the category dialog's chosen icon, on `--surface-icon-selected` |

- **A fill of the colour itself**, which keeps it: the spending legend's
  tile matches its chart segment, and the category dialog's swatch is the
  colour on offer. Its glyph goes through `readableOn`, black or white,
  whichever contrasts more. One of the two always reaches at least √21,
  about 4.58:1, so the pipe needs no theme. A fill sits inside a
  `colors:allow-start(category-data)` block with its reason. The bars of
  the spending legend and of the reports' category breakdown and spending
  analysis are fills too: graphics beside a printed amount or percentage,
  held to no contrast.

**Adding a site.** Use the chip where a tile fits. Otherwise pipe the
colour through `categoryGlyph` with the key of the surface the glyph sits
on. A surface the table lacks gets a key, its tones in both themes, and a
case in `category-glyph.pipe.spec.ts` that holds those tones to what paints
them. The gate checks that the key exists, not that it names the right
surface, so the site's own spec measures the painted glyph in each state
the site paints and in both themes. A missing category's colour is
`CATEGORY_FALLBACK_COLOR`, `#9E9E9E`, and the category dialog offers
`CATEGORY_PALETTE`; both live in `category.model.ts`.

**The gate is the specs.** `category-glyph.pipe.spec.ts` measures the 31
colours a category can carry (the seeded colours, `CATEGORY_PALETTE` and
the fallback) and fourteen hostile ones on every tone of every surface, and
holds each surface's tones to the stylesheet: Material's own expressions
for the dialog, the select panel and the menu, the named `--surface-*`
tokens, and a rendered stroked button's state layers.
`readable-on.pipe.spec.ts` paints the glyph on every one of the 31 fills.
Each site renders its real template and measures its glyph in both
themes, a select's options through `eachOptionState`
([testing.md](testing.md#colour-as-painted)).

### Colours come from tokens

**Check:**

```bash
npm run colors:check
```

Every colour the app paints is a token declared in `src/styles.scss`, which
the dark theme and the two high-contrast blocks redeclare. A colour written
anywhere else — a hex in a component stylesheet, `text-gray-400` in an
`@apply` or a template, a colour string in a chart dataset — paints the same
in all four rendered modes, so neither dark mode nor high contrast reaches
it, and `contrast:check`, which scores token pairs, never sees it. When
`scripts/check-colors.mjs` landed it counted 612 such colours in 53 files,
many of them under AA in one theme or the other. None is left, apart from
the literals marked below with their reasons
([ADR 0164](ADR/0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md)).

| Where the colour is painted | How it names the colour |
|---|---|
| A component stylesheet | `var(--token)`, or a `color-mix()` of tokens for a tint (below) |
| A template, or a class string in TypeScript | a theme alias from `tailwind.config.js` |
| A Material component | the component's own `--mat-*` token, set to a `var()` (below) |
| A Chart.js canvas | `ChartThemeService.palette()`, re-read when the theme or high contrast changes |
| A category's colour | the category chip, or the `categoryGlyph` and `readableOn` pipes |

**The aliases name roles, not shades**, and each is a `var()`, so it follows
the theme and high contrast, which no `gray-*` or `indigo-*` utility did:

| Aliases | Tokens |
|---|---|
| `fg`, `fg-secondary`, `fg-muted`, `fg-disabled`, `fg-inverse` | `--text-primary`, `-secondary`, `-muted`, `-disabled`, `-inverse` |
| `surface-background`, `surface-card`, `surface-elevated`, `surface-hover`, `surface-hover-active`, `surface-active`, `surface-subtle`, `surface-muted`, `surface-strong`, `surface-sunken` | the `--surface-*` token of the same name |
| `line`, `line-subtle`, `line-strong` | `--border-primary`, `--border-secondary`, `--border-strong` |
| `brand`, `brand-soft`, `brand-text` | `--color-primary`, `--color-primary-light`, `--color-primary-text` |
| `accent`, `accent-light` | `--color-accent`, `--color-accent-light` |
| `error-text`, `warning-text`, `success-text`, `ai` | `--color-error-text`, `--color-warning-text`, `--color-success-text`, `--color-ai` |
| `income`, `expense`, `success`, `error`, `warning`, `info`, each with `-soft`; `income-text`, `expense-text` | the `--color-*` fill, its `-light` tint, its `-text` foreground |

Nineteen of these utilities, `text-fg-disabled` and `bg-surface-card`
among them, are named by no template yet, only by `theme-aliases.spec.ts`,
which Tailwind no longer reads; they stay in the stylesheet through the
`safelist` in `tailwind.config.js`, as the theme's colour API
([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)).

A gray picks a role by what it was for. Text in gray-900 or 800 is `fg`,
gray-700 or 600 is `fg-secondary`, and gray-500 or 400 is `fg-muted`.
`fg-disabled` is for a disabled control only: it is gray-400 in light, which
measures 2.29:1 as running text on the Material card. A mark that says
something, however quiet it looks (a row's receipt or split mark, a summary
icon), is information and reads in `fg-muted`, so nothing paints
`fg-disabled` today. A gray-100 or 200 border is `line`, and a gray-300 one
is `line-strong`.

**No `/alpha` on an alias.** A `var()` cannot be split into channels, so
Tailwind generates nothing for `bg-brand/12`, and says nothing. The gate
flags it. A translucent colour is a `color-mix()` in the component's
stylesheet.

**A tint mixes with what it replaces.** A tint that carries text is
`color-mix(in srgb, var(--color-X) N%, <the background it replaces>)`:
`--surface-card`, `--surface-background`, or a dialog's `--mat-sys-surface`.
It is opaque, so the text on it is a pair of two known colours rather than
of whatever lies underneath. A border or a glow mixes with `transparent`.
The six tints that a category glyph or a review card sits on are named
surfaces in `styles.scss`, mixed the same way: `--surface-suggestion` and
`--surface-suggestion-hover`, `--surface-icon-selected`,
`--surface-review-selected`, `--surface-review-duplicate` and
`--surface-menu-current`.

**A fill token is not a foreground.** Text reads in `-text`. A glyph may
read in the fill only where a 3:1 row in `contrast:check` holds it (above).
A label on solid red sits on `--color-error-strong`, since white on
`--color-error` is 3.76:1.

**A glyph at rest is not faded under its bar.** An icon button rests in a
token that clears 4.5:1 on its surface, at full strength, rather than in a
stronger colour faded with `opacity`. The upload area's menu buttons, drag
handle and remove button rest in `--text-muted`, 7.56:1 on the light card and
7.07:1 on the dark one, where faded they measured 3.18:1, and the handle 2.34
and 2.81:1, under even a graphic's 3:1. Hover, under a pointer that
hovers, takes a colour of its own: `--text-primary` for the handle, and
`--color-error` for remove, held by its 3:1 row above, since axe never
hovers. The
review card's category chip rests its caret in the chip's label colour, 5.94:1
in light and 8.34:1 in dark, where at 70% it read 3.2:1. The bar is text's
4.5:1 rather than a graphic's 3:1 because Karma serves no icon font: axe reads
each ligature as 16 to 18px text and holds it to 4.5:1, and the transaction
form's and the confirm dialog's specs already held their glyphs there
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).
For the same reason the upload area's refusal banner paints its glyph in
the message's own `--color-error-text`, as the review notices' glyphs take
`--color-warning-text`: 5.24:1 in light and 11.41:1 in dark on the banner's
10% error tint, where `--color-error` read 3.04:1 in light. It is
`contrast:check`'s `--color-error-text` row on `--surface-card` that names
it, beside the message, and no longer the 3:1 row above
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).

**Material is coloured through its tokens.** A host `color` or a utility on
a Material element mostly paints nothing. Material colours a menu item's
label and icon, a chip's label, a button's label and edge and a progress
bar's indicator from its own `--mat-*` tokens, in rules that outrank a
component's class or tie with it and win on stylesheet order. Set the token:

| To colour | Set |
|---|---|
| A destructive menu item | the global `.menu-item-destructive` class, which sets `--mat-menu-item-label-text-color` and `--mat-menu-item-icon-color` to `--color-error-text` |
| A destructive button | `color="warn"` on the button, or `confirmColor: 'warn'` on a confirm dialog; one rule in `src/styles.scss` maps it to the error role (below) |
| A chip | `--mat-chip-label-text-color` and `--mat-chip-elevated-container-color` |
| An outlined button's edge | `--mat-button-outlined-outline-color` |
| A text button's label | `--mat-button-text-label-text-color` |
| A progress bar's indicator | `--mat-progress-bar-active-indicator-color`; under `mat.theme()` a `[color]` input stamps a class that paints nothing |

A colour rule nested under a component's own class never reaches a menu
item at all, because the menu renders in the overlay.

**A destructive button paints the error role.** The theme is built with
`mat.theme`, which gives a component's `color` input no rule of its own; the
rules that paint one come only from Material's
`color-variants-backwards-compatibility` mixin, which the app does not
include. So a `color="warn"` button kept the primary colour, and a delete
confirm looked like the page's main action. One rule,
`.mat-mdc-button-base.mat-warn` in `src/styles.scss`, now sets the buttons'
own tokens: a filled button's container to `--mat-sys-error` and its words,
state layer and ripple to `--mat-sys-on-error`; a stroked or text button's
words, state layer and ripple, and an icon button's glyph, to
`--mat-sys-error`. Mark a button warn only when it deletes, clears, leaves or
dissolves something; Insights' *Regenerate* replaces a snapshot and is not
warn ([ADR 0210](ADR/0210-a-destructive-button-takes-the-error-role-mapped-once-in-the-theme.md)).

`contrast:check` scores the app's `--color-*` tokens and cannot read
Material's `--mat-sys-*` ones, so the pairs are held by a spec instead.
`theme-aliases.spec.ts`, *a warn Material button*, paints each kind in the
four palettes, plain, high contrast, dark and dark high contrast, and holds a
filled one's words at 4.5:1 on its error fill, a stroked or text one's words
at 4.5:1 on the surface under them, and an icon button's glyph at 3:1, each
in its token, with a primary filled button beside them still primary.
`confirm-dialog.component.spec.ts` holds the confirm button to the error role
for `warn` and the primary role for the default, in both themes. In forced
colours the system colours replace both roles, so
`focus-indicator.forced-colors.spec.ts`, *a button in forced colours*,
holds a warn button to its primary twin's boundary, words and face: a
stroked one to a solid border, a filled one to an outline. A filled button,
warn or primary, draws no border there; its boundary is the 1px solid
outline Material's own sheet draws round a filled and a raised button in
forced colours, off the button's face, and no border was added inside it
([ADR 0247](ADR/0247-a-filled-buttons-boundary-in-forced-colours.md)).

**A literal that has to stay is marked where it stands**, with
`colors:allow(<kind>) <reason>` on its line, or
`colors:allow-start(<kind>) <reason>` … `colors:allow-end` around a block.
In a template, a marker alone on the line before a tag covers that tag up to
its `>`. An inline template is a string to the script, so it is marked by a
`//` block around its property. A marker counts only inside a comment.

| Kind | For |
|---|---|
| `brand` | the login gradients and glass, the Google logo, the AI provider avatars and the settings link tiles |
| `scrim` | a veil over a photo, which is the same in every theme |
| `category-data` | a category's colour, as the default palette or as a fill: a bar, a swatch, a legend tile |
| `token-mirror` | a TypeScript constant that a spec holds to the stylesheet (`CHIP_SURFACE`, `CATEGORY_SURFACES`) |
| `token-fallback` | the chart palette's values for a canvas drawn before the stylesheet loads |
| `browser-chrome` | the `theme-color` meta, which the browser reads as a literal |

The script's `ALLOWED` table records, per file and kind, how many hits the
markers exempt, and why. The count fails when it is stale in either
direction, and so does a marker that exempts nothing, so a block cannot
quietly widen. Adding, removing or moving a marker edits that row in the
same commit.

**What the gate fails**, over `src/app/**/*.{scss,html,ts}` (specs and
`testing/` helpers aside), `src/styles.scss` (a theme token's own
declaration aside) and every stylesheet under `src/theme`, the partials
the others load. Two of those partials define colour, and each has a row
in the script's `TOKEN_SOURCES` naming the one rule it is let off, how
many hits that is and why: `_theme-colors.scss`, the 106 hexes of the
tonal palettes `mat.theme()` builds Material's system colours from, and
`_tinted-edge.scss`, the one `color-mix()` a tinted edge is written with.
The count is held both ways, so a tone added to a palette or taken from
it edits its row, and every other rule still applies there: a hex in the
mixin, or a mix among the palettes, fails. The eight other partials are
read with no exemption and hold no hit. A component's inline `styles:` is
read as the stylesheet it is, so every rule below applies to it:

- a Tailwind palette utility, in an `@apply`, a stylesheet value, a
  template's class bindings or any TypeScript string, and an alias given an
  `/alpha`;
- a hex, `rgb()`/`hsl()` or named colour in a stylesheet value, or quoted in
  TypeScript or in a template attribute or binding, `bg-[#…]` included; a
  hex or functional colour anywhere in an `@apply`; and a named colour
  inside an arbitrary value, `text-[red]`, in an `@apply` or a class list. A
  system colour such as `CanvasText` passes inside a `forced-colors` block;
- `var(--declared, <colour>)`, a fallback that can never paint, and
  `var(--undeclared, <colour>)`, which always does; and a `color-mix()`
  with an operand that is not a declared `var()`, `transparent` or
  `currentColor`;
- any `color-mix()` in a `border*` or `outline*` declaration, in a custom
  property whose name ends in `outline-color` or `border-color`
  (`--mat-button-outlined-outline-color` for one), or under a key so named
  in a Material override map (`outlined-outline-color` in
  `mat.button-overrides`): a tinted edge is written with the `tinted-edge`
  mixin instead (*High contrast is not a second theme*). And a
  `tinted-edge` include whose hue is not a declared `var()` with no
  fallback or `currentColor`;
- two more ways to a tinted edge
  ([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)).
  A Sass variable that holds a `color-mix()` fails, as `edge-mix`, where a
  `border*` or `outline*` declaration or an edge-named custom property
  reads it, interpolated or not, declared before or after; the same
  variable in a fill passes. Which variable a name is, is read by Sass's
  scope and not by file ([ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)):
  a block's own `$c` is not a sibling block's nor the file's, and shadows
  the file's inside that block and the blocks nested in it, and nowhere
  else; `!global` in a block writes the file's; a declaration under `@if`,
  `@else`, `@each`, `@for` or `@while` writes the variable of the block the
  rule stands in; a declaration in a block nested in one that declares the
  name writes that outer variable, as Sass assigns to a local already in
  scope; and a mixin's or a function's arguments, and a loop's variables,
  are that block's own, an argument holding a mix when its default does.
  Order is not read: a variable holds a mix when any declaration that
  writes it does. And a `box-shadow` or
  `-webkit-box-shadow` layer over a `color-mix()` fails, as `ring-mix`,
  when its offsets and its blur are zero as written and its spread is
  written and is not zero, `inset` or not, since all it paints is a line
  round the box. A shadow that is offset or blurred passes, the bottom
  bar's *Add* button's `0 4px 12px` for one; so does a layer whose offset
  or blur is a `var()` or a `calc()`, which the gate cannot read; and so
  does one with no spread or a spread written as zero, which paints
  nothing. The mix is followed past its own file. A variable another module
  declares is read where an `@use` leads to it (`lines.$edge`, under the
  module's name, an `as` name or none), through an `@forward` and its
  prefix, under `src/theme` or beside the stylesheet. A custom property
  that carries a mix, itself or through another property, fails at the edge
  or the ring that reads it (`border: 1px solid var(--line)`), whichever
  stylesheet declares it; a name the reading stylesheet declares itself is
  read by those declarations. A ring held whole in a custom property fails
  where it is declared, the `--shadow-*` tokens of `src/styles.scss`
  included, where a literal with an alpha in a ring fails too: every other
  literal there is exempt. A mix that reaches an edge out of another mixin
  or a function's result, and a variable set from another of its own file
  (`$line: $edge`), are not followed. The tree holds no hit of any. The only Sass variables that
  hold a colour are the tinted-edge mixin's own `$colour`, which its
  interpolated `#{$border}` property keeps out of the edge rule, and the
  palettes, so the self-test's rows are the variable rule's only proof;
- a colour bound in a template (`[style.color]`, `[style.background]`,
  `[style.background-image]`, `[style.filter]`, `[style]`, `[attr.fill]`,
  …), in any spelling Angular compiles to the same binding:
  `bind-style.color="c"`, an interpolated `style.color="{{ c }}"` or
  `attr.fill="{{ c }}"`, and an interpolated `style="color: {{ c }}"`. It
  passes only as the category chip's own, as a string-literal
  `'var(--token)'`, when `categoryGlyph` or `readableOn` corrects it last
  with nothing joined on before the pipe (a string or a number after a `+`,
  or a template literal that interpolates), or when it is marked.

It counts per file and per matched token, so swapping one colour for
another is a new token and a stale one, and both fail. Its `BASELINE` is
empty and stays so: the answer to a new colour is a token, or a marker with
its reason. What it cannot see is listed in the script's header. The largest
items are a colour assembled at runtime or read from data, a colour set from
code (a host binding, `Renderer2`, a custom property bound as
`[style.--name]`), and whether a token is the right one:
`var(--text-muted)` on a tint passes here and may still fail AA.

The live run ends *Colours are where the baseline says: 0 frozen in 0
file(s), 146 marked in 17, 107 defined in 2 token source(s).*, after
*Checked 106 stylesheets, 97 templates and 376 TypeScript sources*; its
self-test has 234 cases. The script runs through a link to it as it does
by its own path: it resolves both before comparing them, where it used to
print nothing and exit 0.

**How a colour is tested.** A spec that holds a colour renders the real
template and measures what is painted, in both themes, through
`core/services/testing/painted-contrast.ts`. `paintedColor` and
`paintedBackground` composite translucent fills and faded ancestors, and
`ratio` scores the pair. `tokenValue` reads what a token computes to under
the palette on `<html>`, and `expectPainted(node, token, label)` holds a
node to being painted in that token at 4.5:1 or a floor it names, reading
the node's colour once its motion has settled;
`inPalette` runs a check under each of `PALETTES`, the four rendered modes.
These are the only copies: the 37 spec files that kept an `expectPainted`,
`tokenValue` or `tokenColour` of their own read through the shared ones
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).
A value with no ratio to take, an edge's colour, a fill or a size, goes
through `expectToken(node, token, label, property)`, which settles the node
first, refuses one the page does not draw, and holds any longhand to the
token read as that property; `computedAs(value, property)` is the one probe
for what a raw value computes to, and `tokenValue` reads through it. The
private probes specs kept for fills, surfaces and sizes fold onto the two
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
`withTheme` stamps one theme class for a token
probe; anything that reads `ThemeService.effectiveTheme()` is driven
through the service instead, with `withScheme` from `axe.ts`. `hoverValue`
reads a `:hover` rule from the CSSOM, because Karma cannot hover. Read the
element Material paints, not the host: a chip's label is
`.mdc-evolution-chip__text-label`, and a progress bar's indicator is the top
border of `.mdc-linear-progress__bar-inner`. `theme-aliases.spec.ts` holds
every alias to its token in all four modes. [testing.md](testing.md#colour-as-painted)
has the helpers in full, and how a spec puts a select's options or a menu's
items into each state it measures.

### Resting text is a token, and a resting fade fails

**Check:**

```bash
npm run opacity:check
```

Secondary text reads in `--text-muted` at full strength, never in the
colour around it faded with `opacity`. A fade is measured by nothing:
`contrast:check` scores tokens, not what an `opacity` makes of them. Nor can
high contrast reach one: it strengthens the muted token, `#374151` in light
and `#e5e7eb` in dark, and a faded line was never in it. Eleven lines rested
that way, at 0.7, 0.75 or 0.8, and each is now
`color: var(--text-muted)` with no opacity
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)):

| Component | Lines |
|---|---|
| The goal card (`goal-progress-card.component.scss`) | `.goal-date`, whose 14px `event` glyph takes its colour, `.target`, `.linked-breakdown`, `.status`, `.items-count`, `.item-amount` and `.goal-note` |
| The forecast (`forecast.component.scss`) | `.forecast-note`, `.forecast-bucket-note` and `.rate-caption` |
| The Goals tab (`goals.component.scss`) | `.goals-hint` |

`.status.reached-note` reads in the card's own colour (`color: inherit`):
reaching the goal is the card's news. In light, dark and each under high
contrast, the muted lines paint 6.82, 7.27, 9.30 and 13.86 to 1 on the
card's surface and the Goals hint 6.93, 7.94, 9.45 and 15.13 on the page.
Each component's real-template describe holds every line, over `PALETTES`,
to a computed opacity of `'1'`, the colour `tokenValue('--text-muted')` and
4.5:1 as painted (`expectPainted`); the goal card's glyph is held to 4.5:1
too, since axe reads a ligature as text.

`scripts/check-opacity.mjs` keeps a fade off resting text, by
[ADR 0145](ADR/0145-a-class-found-by-reading-becomes-a-gate.md)'s rule: a
resting fade is readable from one file. It runs in CI's *Check resting
opacity* step.

- **What fails.** A stylesheet `opacity` between 0 and 1, as a number or a
  percentage (`0.7`, `.7`, `70%`, with or without `!important`), and a
  Tailwind `opacity-NN` below 100, an arbitrary `opacity-[…]` or the
  arbitrary property `[opacity:…]`, in an `.html` template, an inline
  `template:` or a stylesheet's `@apply`. `opacity: 0` and `opacity: 1`
  pass: hidden and full strength are how a reveal starts and ends. `:hover`
  and `@media` exempt nothing, and `hover:opacity-80` fails as `:hover`
  does.
- **Only a state that ends is exempt.** A declaration in a `@keyframes`
  frame no fill mode holds, prefixed or not, where a pulse is motion and the
  reduced-motion switches end it; under `:disabled` or `[disabled]`, where a
  control owes no contrast (WCAG 1.4.3) and the fade tells it from a live
  one; and in CDK's four moving drag states, `.cdk-drag-preview`,
  `.cdk-drag-placeholder`, `.cdk-drag-animating` and `.cdk-drag-dragging`.
  `.cdk-drag-handle`, `.cdk-drag-disabled` and a bare `.cdk-drag` sit on an
  item at rest and exempt nothing. A state named inside `:not(…)` or
  `:has(…)` is not the subject's own, so `&:hover:not(:disabled)` fails. A
  utility, `[opacity:…]` among them, is exempt only under a `disabled:` or
  `group-disabled:` variant.
- **A frame an animation holds does not end.** The `to` frame, or `from` in
  reverse (`reverse` or `alternate-reverse`), of an animation a rule runs
  with a `forwards` or `both` fill fails like a resting fade: the element
  rests on it, and the reduced-motion switches cut the run to 0.01ms and
  leave the fill mode, so the frame holds from the first paint. A rule's
  `animation-fill-mode` and `animation-direction` longhands join each
  animation the rule names, so a shorthand's fill beside a direction
  longhand, and a shorthand's direction beside a fill longhand, both count.
  A quoted name counts, as do the `-webkit-` forms and the keywords in any
  case. A `from` frame that `both` holds only through a delay passes.
- **A state sits on the faded element or on one around it.** A compound
  joined to the next by `+` or `~` is a sibling, so `.a:disabled + .hint`
  and `.a:disabled ~ .hint` fail, as `.row:has(:disabled) .hint` and
  `peer-disabled:opacity-60` do, while `button:disabled .label` and
  `button:disabled > .icon` pass. A label beside its control
  (`input:disabled + label`) fails like a hint, since the gate cannot tell
  the two apart; it takes `--text-disabled`, not a fade or an `ALLOWED` row.
- **How it reads a stylesheet.** Each declaration is read with every
  selector above it, nested blocks included, since an exempt state almost
  always sits a level above its `opacity` line. The levels resolve as Sass
  resolves them, `&` standing for the level above and a selector with no
  `&` sitting under it, so `.a:disabled { & + .hint {…} }` fades the hint. A
  declaration is exempt only when every selector its levels resolve to is in
  a state that ends, and the arms of an `:is(…)` or `:where(…)` count as a
  list: `.a:disabled, .b` still fades `.b`, and `.a:is(:disabled, :hover)`
  still fades `.a:hover`. One lexer blanks comments and steps past an
  unquoted `url(…)` alike, blanking its address in code alone, so the `//`
  of `url(http://…)` opens no comment, and a `url(` inside a comment stays
  comment. What a finding prints, its statement and the rules above it, is
  cut at the same offsets from a second mask that keeps the address, as the
  five other gates that read stylesheets print theirs:
  `/* url(x */ .a { opacity: .5; } /* ) */` reads the fade between
  the two comments
  ([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)).
- **What it reads.** Every `.scss`, `.css` and `.html` under `src`, and
  every `template:` and `styles:` string, quoted or in backticks, in a
  non-spec file that declares a `@Component`, a second component's
  included; a `template:` in a comment is not read. A `${…}` is blanked in a
  `styles:` string only: a `template:` string keeps its substitutions, and
  a class picked inside one is read.
- **`ALLOWED` and its ratchet.** One row: the sign-in card's tagline at
  `opacity-80` over the translucent glass card, a colour chosen for the fade
  that `login.component.spec.ts` measures through it at every stop of the
  gradient behind the card, in both themes. A row's count must match its
  file's exactly, so a new fade fails, and so does a repair left off the
  table.
- **What it cannot see**: a `[style.opacity]` or `[ngStyle]` binding, a
  static `style="opacity: …"` attribute, and an opacity set from TypeScript;
  `filter: opacity()` and alpha inside a colour; an opacity that is not a
  literal (`var(--x)`, a Sass variable, a `calc()`), in a declaration,
  `opacity-[…]` or `[opacity:…]` alike; the SVG paint opacities; whether
  the faded element holds any text; a keyframe declared in another file,
  that is, a global `@keyframes` (in `src/styles.scss`, or in a component
  with `ViewEncapsulation.None`) run from another stylesheet, or one a Sass
  partial or mixin brings in, since Angular scopes a component's keyframes
  to it under the default emulated encapsulation, which every component
  here keeps, and `src/styles.scss` and the partials declare none; a fill
  mode or a direction set in a rule that does not itself name the
  animation; the order and comma position of a rule's animation
  declarations, so a later `animation-direction: normal`, a shorthand
  written after a direction longhand, or a `normal, reverse` list beside two
  animations moves the held frame unseen; a paused animation, which rests on
  its first frame; an `alternate` or `alternate-reverse` run held after an
  even number of iterations; a `template:` that is not a string literal (a
  constant, or the strings of a concatenation after its first); and a spec's
  host template.

The run reads *Checked 117 stylesheets and 108 templates, inline ones
included, for resting fades (1 recorded)*; its self-test has 158 cases. The
five other gates that read stylesheets, `direction:check`, `grid:check`,
`motion:check`, `colors:check` and `truncation:check`, now step over an
unquoted `url(…)` the same way, each with its own copy of the step
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md));
`font-size:check` is a seventh copy and takes the same step
([ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)). Of
the 24 fractional `opacity` declarations the stylesheets held before the
change, the 13 left were all exempt: four keyframe frames, three disabled
controls and six drag states. Two of those drag states, the upload area's
lifted row at 0.95 and its slot at 0.3, went when the slot became an empty
outline
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)),
so 11 are left, four of them drag states.

## What is tested

- `sidebar.component.spec.ts` and `bottom-nav.component.spec.ts` register real
  routes and navigate for real — `routerLinkActive` tracks router events, so
  nothing short of a navigation exercises it. They assert the mark lands on the
  current link, moves on the next navigation, skips a route no link owns, never
  lands on the centre Add button, and that the accessible name stays the bare
  label.
- `app.smoke.spec.ts` asserts the same invariant inside `expectPage`, so every
  route it visits checks it against the **real route configuration**. It is
  gated on a link for the route being on screen: the surfaces rendered there do
  not carry all nine destinations — `/settings`, `/data`, `/household` and
  `/about` have no link there. The gate tests for the anchor, not the
  attribute, so a regression that drops `aria-current` still fails every route
  that has a link.
- `sidebar.component.spec.ts` ("names its landmark, apart from the bottom
  nav") and `bottom-nav.component.spec.ts` ("names its landmark, apart from
  the sidebar") pin each surface's name. `app.smoke.spec.ts` checks the pair
  in the real shell with `expectLandmarksNamed`, on its first `/dashboard`
  visit. Karma's frame is below the desktop breakpoint, so the sidebar is in
  the overlay drawer: the helper opens it through the header's menu button,
  asserts exactly two `nav` elements in the shell, each named and no two the
  same, and closes it again, so no later axe pass audits a page behind the
  drawer's backdrop. The walkthrough serves no i18n, so "no two the same"
  compares keys; the catalogs are `i18n:check`'s.
- `user.model.spec.ts` pins the three resolvers against absent, null,
  off-list and wrongly-typed input, and `effectiveUndoWindowMs` (*reads an
  offered length, 0 as off, and falls back to ten seconds*).
- `accessibility.service.spec.ts` drives the service against a faked document,
  asserting the variable is removed rather than set at the default scale, that
  each class lands and lifts, and that the resolved reduced-motion value is the
  OR of the preference and the media query; on the real document it holds
  *puts back the classes and the font scale `<html>` had once its injector
  goes* and *stops listening for the system preference once its injector
  goes*.
- `chart-theme.service.spec.ts` asserts the chart animation follows that signal
  rather than the media query.
- `accessibility-settings.component.spec.ts` pins that only the touched
  preference key is written, that the reduced-motion toggle shows the
  service's own preference rather than the resolved one, goes back with the
  service once a later save lands after a refused pick, and stays off when
  only the system asks for reduced motion, that each switch is named by
  the words its own label shows and described by its hint in en, ja and tc,
  that the undo window is saved and reported as `undo_window`, put back to
  the account's length unreported when its save is refused, and that the
  single-key switch acts on the device as it moves and is put back when its
  save fails. `keyboard-shortcut.service.spec.ts` holds the switch at the
  keys (*n and ? do nothing and stay unclaimed when character shortcuts are
  off; Ctrl+K still opens the palette*) and the chord (*Ctrl/Cmd+Z takes
  back the waiting delete, but not in a text field, a composition or under a
  dialog*, *stands down while a real select's panel is open, and acts once
  it has closed*); `pending-delete.service.spec.ts` holds the window
  (*runs the window the account chose*, *arms no timer when the account
  turned it off, and deletes on a flush*, *stands the window still while a
  dialog is open, and runs out what was left once the last closes*) and what
  is heard per catalog.
- `firestore-rules.smoke.spec.ts` pins that the dotted update of all three
  fields is accepted — no rules change was needed, and that is asserted rather
  than assumed.
- `tab-strip-scroll.directive.spec.ts` pins the tab strips' keyboard
  behaviour: the arrow keys walk focus along the strip and each tab they reach
  is scrolled into view, rather than sitting behind a chevron a keyboard user
  has no way to press. Material's header resets the strip's scroll after every
  focus change, so this is the assertion that would fail first if the
  correction were dropped. Both opted-in pages have their own case for a
  `?tab=` deep link opening on its tab in view, and Reports follows a tab
  link while it is open, moving focus to the opened tab when focus was on
  one of the strip's tabs, or inside the tab body the link takes away (*a
  tab link that arrives while focus is on a tab moves focus to the tab it
  opens, so Enter and the arrows start from there*,
  [ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).
  Once the strip has opened,
  the directive spec's cases under *when the labels change after the strip
  opens* keep the tab the strip last revealed whole when a label before it
  widens or the strip narrows, keep the tab the keys walked to rather than
  the selected one, and leave a strip the reader scrolled where they left
  it;
  `budgets.overflow.spec.ts` keeps Goals in view at 343px when the Budgets
  count arrives after the strip opened.
- The 40px tap-target floor is measured where the glyph is smaller than the
  target: `transaction-list.component.spec.ts` reads the note button, the
  receipt icon and the row actions trigger — each a 32px (or unsized) glyph box
  with a 40px hit box through the `::after` overhang — and
  `budget-progress-card.component.spec.ts` reads the card's menu trigger, which
  meets the floor by its own box. See
  [ui-overflow.md](ui-overflow.md) for the idiom. The sharing controls are
  held to the same floor: the select mode's toggle and each row's checkbox
  (`transaction-list.component.spec.ts`), each *Shared with* chip in the form
  (`transaction-form.component.spec.ts`), the household overview's
  *Count toward…* button on one's own shared rows
  (`household-overview.component.spec.ts`) and the plans section's controls
  (`household-plans.component.spec.ts`). So is each search suggestion's
  remove in the filter panel (`transaction-filters.component.spec.ts`): a
  40px button whose touch target is held to its own box, so it neither
  scrolls the panel sideways nor reaches into the rows around it
  ([ui-overflow.md](ui-overflow.md#g4--nothing-is-clipped-that-cannot-be-reached-another-way)).
  Three small boxes that reach the floor only through Material's 48px touch
  span are hit-tested where they stand, through `expectTapsWithin(button,
  px)` (`core/services/testing/hit-target.ts`), which probes nine points of
  a 40px square with `elementFromPoint`: the transaction form's two 32px
  suggestion dismissals, the span reaching 8px past each side (*takes a tap
  20px from the centre of each 32px suggestion dismiss, both offers
  shown*); the period chip's 24px clear (*The period chip's clear hands
  focus to the quick ranges*); and the row actions trigger, whose `::after`
  ends exactly 20px out and whose span carries the right and lower points
  (*takes a tap 20px from the row actions trigger's centre each way, its box
  32, in the page's 24px gutter*). Each was green on arrival, and fails with
  Material's touch span hidden
  ([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).
- `switch-on-choice.directive.spec.ts` pins the household switcher's keys.
  A closed `mat-select` takes an arrow key, Home, End, a page key or a typed
  character as a choice, and on the switcher every choice swaps the page for
  another household and moves focus into it, so arrowing through the closed
  switcher would swap household after household. On the closed switcher those
  keys open the list instead, as a native select does on macOS; an open list
  moves through its choices without picking. `household.component.spec.ts`
  pins where focus lands after a swap — the view that came in — and that it
  moves only when it was on the switcher or had dropped to the document.
- The import wizard's surfaces are swept with axe (WCAG 2.0 A and AA, axe's
  `wcag2a` and `wcag2aa` tags, `color-contrast` included) by their component
  specs, in both schemes. The wizard's sweeps of its steps stand on the
  page's fill (`standOnThePage`, [testing.md](testing.md#shared-stubs)),
  since text below Karma's 413px body box is otherwise left unscored; the
  stepper's tab list needs none, at the top of the wizard, and nor does the
  review card, whose root paints `--surface-card`.
  `import-wizard.component.spec.ts` sweeps:
  - the empty upload step, which finds nothing;
  - the upload step with two photos and a refused `run.exe` dropped on the
    real zone, so the rows, the previews, the receipt-or-statement question
    and the alert all stand;
  - the review step, landed with both notices, the duplicate warning and
    both hints on it (`landReviewStep()`), the review list let out to its
    full height;
  - and the stepper's tab list under the phone rule's declarations (*A name
    hidden for room is clipped, never removed*).

  A pass over a whole step keeps one pass node per rule, so the hidden file
  input alone can hold `color-contrast`. Each word-holder is therefore scored
  by its own nodes of one contrast run (`expectEachContrastScored`): the
  title, the hint, each
  file type with every element inside it hidden, its glyph among them,
  Browse's label (`.browse-btn .mdc-button__label`), each paragraph of each
  notice and hint, the header, the warning's title and Back. A case runs
  axe's best-practice `heading-order` alone over the wizard, empty and with
  photos picked, and finds the order kept (`expectHeadingsInOrder`). The
  receipt-or-statement chips' labels are scored by axe per scheme with
  their focus-indicator spans hidden, and read as painted under a focused
  chip's state layer, picked or not, in the four palettes (*A photo on the
  upload area is named by its number among the photos*); the step header
  Continue focuses is read with no fill and its indicator inside it, in
  every palette (*lays no focus fill on the step header Continue focuses, in
  every palette*).
  `transaction-preview-table.component.spec.ts` sweeps the review card with a
  card of every kind of row — plain, doubted, refund, duplicate, and blank as
  **Add a row** makes one — the list let out to its full height so no card
  falls outside the container (`withEveryCardShown`)
  ([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)),
  and, in each scheme, scores each part's words by its own nodes:
  `.description-text`, `.amount-text`, `.extra-text`, and the date chip's,
  currency chip's and duplicate badge's words, which stand in spans of
  their own (`.date-chip-text`, `.currency-chip-code`, `.duplicate-label`)
  since a bare text node cannot be a part. About's install card is scored
  the same way, its title, its body and its button's label or each of its
  steps
  ([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).
- Headings: the walkthrough runs the page's heading order once on every
  page it sweeps whole, `/login` included, and on each Reports tab, failing a
  page that opens below `h1` (`expectPageHeadingsInOrder`), and each site
  that moved a level holds its outline in its own spec's real-template
  block: each Settings section (*heads its section as an h2*), each card
  title, the welcome's panes and a model's held headings
  (`markdown.utils.spec.ts`'s `holdHeadingsUnder` cases) (*No page skips a
  heading level*). `axe.spec.ts` holds the opening read, among them *fails a
  page that opens at h2 with no h1* and *fails a page whose only h1 is
  hidden, under aria-hidden or inert*.
- The focus indicator: `focus-indicator.spec.ts` reads its rules from the
  stylesheet and measures the rendered line of every button kind, and of
  every other Material control the app focuses, in the four palettes
  (describes *the focus indicator of a Material button* and *the focus
  indicator of other Material controls*); `focus-indicator.forced-colors.spec.ts`
  reads it in forced colours in a local run (*A focused control shows one
  indicator*).
- Every per-item name, the alert slider's, the Auto sync switch's,
  Settings' four switches' and the Accessibility section's three switches'
  names, the household's six buttons and Sign out's are pinned in
  en, ja and tc through the real catalogs (`catalogTranslator`), read by
  `accessibleName`, axe's own name computation, never off `textContent`,
  but for the review card's per-row names, which its spec reads through the
  echo stub and, in tc, through tc's catalog. A name that shows words is
  held to them by `holdsShownWords` in its spec, and every name of catalog
  keys by the eleventh `icon-labels:check` rule as well; each name built in
  TypeScript is held per locale by its component spec, run by run
  (`shownRuns`). The single-choice groups' names are read by each
  component's spec. The review card's tooltips are
  read through the catalogs, in en and ja: under *a tooltip a reader
  reaches on the card*, each tooltip a reader reaches is its control's whole
  name, and `accessibleDescription` reads nothing after it. The keep-date
  and offer names are read in en, ja and tc under *a chip that asks is
  named first by the words it shows*.
- The names a row's controls take beside their row
  ([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)): `goal-form.component.spec.ts` (*names each item's two fields
  by the label each shows and the item's place, six names apart*) and
  `split-parts.component.spec.ts` (*a part's two fields*);
  `receipt-image-manager.component.spec.ts` (*receipts of one shop, day,
  amount and currency, each control naming its row's place among them*);
  `insight-card.component.spec.ts` (*heads each card with its title and what
  it is about, no two alike*) and `insights-tab.component.spec.ts` (*reads
  every h2 on the tab in words of its own*);
  `period-selector.component.spec.ts` (*the calendar button says what it
  opens, and the period chosen as its description*);
  `transaction-preview-table.component.spec.ts` (*the chip's remove says
  whose place it takes away*); and `about.component.spec.ts` (*two entries
  of one category*). Each reads the real template in en, ja and tc.
- The notices of a save and a delete
  ([ADR 0222](ADR/0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md)): the *saying what was saved* describes of
  `transaction-form.component.spec.ts` and `budget-form.component.spec.ts`,
  the *saying what was deleted* describes of `budgets.component.spec.ts`,
  `about.component.spec.ts`, `search-answer-history.component.spec.ts` and
  `ai-search-dialog.component.spec.ts`, each in en, ja and tc;
  `notification.service.spec.ts`, *given a length to stay*;
  `pending-delete.service.spec.ts`, *a saved transaction's notice in the
  Undo's place*; and `transactions.component.spec.ts`, *opens a tx that
  arrives with the page already up where the page stands, and strips it*.
- A notice's clock, a typed key's notices and View's landing
  ([ADR 0257](ADR/0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md),
  [ADR 0258](ADR/0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md)):
  `notification.service.spec.ts`, under *given a length to stay*, *counts
  its length from the moment it has opened, not from the call*, *opened
  under a resting pointer, stays until the pointer leaves it and for its
  whole length after*, *on a device with no hovering pointer never asks
  what it opened under, so a tap there cannot pin it* and their kin;
  `ai-settings-page.component.spec.ts`, *a typed key says when it is saved
  or removed*, on each of the three cards and in en, ja and tc;
  `transactions.component.spec.ts`, *a tx whose row the filters hide*,
  *with a dialog already open* and, through the real filters panel, *a View
  whose row a filter hides*; and `transaction-form.component.spec.ts`,
  *View pressed on … replaces the entry and keeps its query* and *View
  pressed on … adds an entry and merges nothing*. On the emulators,
  `routes-arrival.smoke.spec.ts` types and removes a key and
  `transaction-overflow.smoke.spec.ts` makes View's move under a filter
  and under the opening month
  ([testing.md](testing.md#the-route-table-on-the-emulators)).
- The tag grids: axe's `aria-required-children` is run on each grid with a
  tag in it, and with text typed and no tag, under *the Tags input, which
  stands after its chip grid (real template)* in
  `transaction-form.component.spec.ts` and
  `transaction-filters.component.spec.ts`, beside the keys, the label, the
  click and the field's measurements
  ([ADR 0224](ADR/0224-the-chip-input-stands-after-its-grid.md)).
- The filter dates: `transaction-filters.component.spec.ts`, *on every
  entry, not the first alone*, for From and To in en, ja and tc
  ([ADR 0225](ADR/0225-a-filter-dates-refusal-waits-out-every-entry.md)).
- The dialogs: `dialog-header.component.spec.ts` opens a dialog drawn with
  the shared header under the app's options, titled as the note, the
  receipt viewer and the share dialog are, and reads each dialog's name as
  its title alone, in en, ja and tc; it also pins the header's row (a short
  title midway between the start and the close button on a 40px line, a
  long one wrapping with the close button kept in the row;
  [testing.md](testing.md#karma-serves-no-fonts)).
  `dialog.config.spec.ts` holds `provideAppDialogs()` to Material's defaults
  but its three changes, and a dialog opened under it to the `dialog` role,
  `aria-modal="false"` and its title's name, with focus inside before its
  entrance ends. It also opens a dialog from a menu's entry and finds focus
  on that menu's button once the dialog has gone, beside two pins: a dialog
  told where to return focus keeps it there, and one no menu opened leaves
  focus it dropped on the document for the page's own recovery.
  `transaction-list.component.spec.ts` (*focus after a dialog a row menu
  opened (real template)*) cancels the second row's Delete confirm from the
  desktop actions menu and the phone's trailing menu, both through the
  shared `pressMenuEntry`
  ([testing.md](testing.md#one-helper-per-job)), and from the swipe
  drawer's own Delete, and finds focus on that row's menu button.
  `app.config.spec.ts` holds
  the app to one set of dialog options, the ones `provideAppDialogs()` gives.
  The pickers a menu opens are held in their real templates: the describes
  *hands focus back to Custom once a picker its menu opened closes (real
  template)* in `transaction-filters.component.spec.ts` and *hands focus
  back to the calendar button once a picker its menu opened closes (real
  template)* in `period-selector.component.spec.ts` open each picker from
  its menu by keyboard and close it by Escape and by a pick, ten cases, each
  red on `<body>` before the change. Where each opens is held beside them.
  *where each Custom picker opens, against Custom (real template)* is eight
  cases in the filters' spec. Six open the day, the month and the year
  picker from the menu, in the 712px card a 1024px window leaves and in the
  280px card a 320px window leaves, and hold the calendar's top to
  *Custom*'s foot and its left edge to *Custom*'s, each to half a pixel,
  where the pane had stood at 0, 0. Two hold the anchor and the three
  inputs to *Custom*'s own box, the inputs out of sight and taking no focus
  and no press, a press at *Custom*'s centre landing on *Custom*, and the
  row clean under axe, at the default text size and at Extra large; those
  two are also the only unit hold on the inputs' `visibility: hidden`, for
  both components. *where each picker opens, against the calendar button its
  menu hangs from (real template)* in `period-selector.component.spec.ts`
  holds the selector's two
  ([ADR 0242](ADR/0242-a-picker-opens-against-the-control-its-menu-hangs-from-on-the-filters-too.md)).
- Where focus goes once a press takes the pressed control off the page, or
  disables it, is read as `document.activeElement` after the render the
  press asks for, in the real template: `file-dropzone.component.spec.ts`
  under *focus after a pick*, *focus after a photo moves* and *focus after a
  row is removed*, which reads a remove pressed with no focus held, as a
  WebKit tap leaves it, moving none, and
  `transaction-filters.component.spec.ts` under *focus after Clear all, a
  suggestion or the save-search box takes the pressed control away (real
  template)*, which also reads the box's selected name as it opens, a typed
  name saved in its place and the Enter that saves cancelled (*The filter
  panel hands focus on when its controls go*);
  `transaction-list.component.spec.ts` after a confirmed delete, Undo, a
  failed delete and a failed load (*Focus stays in the list after a
  delete*); and `period-selector.component.spec.ts` after the period chip's
  clear. A held Enter is sent as its repeats (`pressKey`), and each repeat
  after a hand-off presses nothing where focus lands: under the filter
  panel's nested *an Enter held down through the hand-off* and *the
  save-search box, as it opens*, under both of the upload area's describes,
  on the review card, whose editor opens once for an Enter held down on its
  trigger and stays open, on the dashboard layout settings' *Move down*, on
  a household member's *Remove*, on the dashboard's card trigger after a
  move or a hide, the Customize link and the recap (*cancels a held Enter's
  repeats on the moved card's trigger* and its kin), on the totals line, on
  the select toggle after a run, on the list's Retry and on *This Month*
  after the clear. On the review card an Enter that commits a field is
  cancelled too, so its keypress does not open the field again on the
  trigger focus returns to (*an Enter that commits a field on the card*).
  `focus-when-rendered.spec.ts` holds the shared helper itself: where focus
  lands, `onlyIfDropped`, the held key and a component destroyed before its
  render
  ([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)),
  and `household.component.spec.ts` holds the household's last landing
  giving way to a focus a render hook moved first (*leaves focus a render
  hook moved after the household was lost, before its heading rendered*,
  [ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).
- Focus not obscured: `notification.service.spec.ts` and
  `main-layout.component.spec.ts` (*Nothing focused stays under the Undo
  notice*).
- The notice above the bar: `main-layout.component.spec.ts`,
  *MainLayoutComponent, its real bottom nav under a notice on a phone*: a
  tap reaching each of the bar's tabs and Add under a standing notice, on
  a portrait phone and in a window under 600px that is wider than it is
  tall, and a notice that names a long URL inside a 320px window with its
  Undo
  ([ADR 0236](ADR/0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md)).
- Smart Search's question: `ai-search-dialog.component.spec.ts`, *the
  question above the box (real template)*: the box's name, its description
  and no placeholder, and the label whole above the field, in en, ja and tc
  ([ADR 0237](ADR/0237-smart-searchs-question-is-a-label-above-its-box.md)).
- The recurring list's opener: `recurring-list.component.spec.ts`,
  *RecurringListComponent, through its own template*: *opens a row in place
  and closes it again by a click, by Enter and by Space on its text, the
  same button each time*; *names each row's convert by the group's label
  and its opener by its own words in en*, and in ja and tc; and, under *a
  row with payments to show*, the opener held to 40px of height, the app's
  focus outline round it in every palette, and the shared axe pass with a
  row closed and with it open
  ([ADR 0240](ADR/0240-a-recurring-rows-text-opens-its-payments.md)).
- A glyph beside words at both ends of the text size: each of the fifteen
  is drawn through its component's real template and stylesheet, read at
  the default text size and again at Extra large on one render, and held
  to a square of its size, its font size, line box, width and height each
  to a tenth of a pixel; where a button, an option, a chip or a field holds
  it, the glyph is held whole inside that holder, and in the middle of one
  that is a fixed box (`expectGlyphSquare`, `expectIconHeld` and
  `expectIconCentred` in [testing.md](testing.md#one-helper-per-job)). The
  cases are in `settings.component.spec.ts` (*a panel's glyph beside its
  title, as the text size grows (real template)*),
  `category-form-dialog.component.spec.ts`
  (*an icon option's glyph, as the text size grows*, every option read),
  `security-settings.component.spec.ts` (*the lock notice's glyph, as the
  text size grows*), `about.component.spec.ts` (*a sent entry's delete
  glyph, as the text size grows*), `import-history.component.spec.ts`
  (*ImportHistoryComponent, a record's file-type and engine glyphs as the
  text size grows (real template)*), `transaction-form.component.spec.ts`
  and `transaction-preview-table.component.spec.ts` (each under *its glyphs
  beside words, as the text size grows (real template)*),
  `stat-card.component.spec.ts`, `transaction-row.component.spec.ts` and
  `bottom-nav.component.spec.ts` (*draws every link's glyph in a 22px
  square at the default text size and of 28.6px, 1.3 times it, at Extra
  large*). The two boxes that grow are held with them: the import review's
  by *grows a chip's remove, change and country buttons with their glyph:
  20px tall at the default text size, 26px at Extra large, each no smaller
  than its glyph and the glyph whole in its middle*, and the bottom bar's
  pill by the six cases of `bottom-nav.overflow.spec.ts`'s *at the
  narrowest bar the decision promises to hold*, en, ja and tc at the two
  sizes in a 320 by 64px bar ([layout.md](layout.md#the-bottom-bar)). The
  form's type flag is held to the box of the trend glyph it stands in for,
  with no figure in px (*draws the checked type segment's verify flag in
  the box of the glyph it stands in for, which is the other segment's
  glyph's box, at the default text size and at Extra large, whole inside
  its segment*), and four cases of *the type toggle when the scan doubts
  the type* hold the group and the checked label where they stood as the
  flag appears, in the 500px dialog and at a 375px phone, at both sizes.
  `font-size:check` holds every other font size, and its self-test its
  own rules
  ([ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md)).
- The phone header: `header.component.spec.ts` holds the class that marks
  it off screen, its return for keyboard focus and its three tooltips, shut
  while it is away and while it slides back and open below the focused
  button once it rests, eighteen cases for the class and the tooltips (*The
  phone header comes back for keyboard focus, and its tooltips wait for it
  to rest*;
  [ADR 0243](ADR/0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md)).
- A hidden flag's sentence: `open-flag-tooltip.directive.spec.ts` holds the
  directive, 28 cases: opened by a focus that draws an indicator and by no
  other, closed by Escape and as focus leaves, a flag that arrives or leaves
  under a resting focus, the control's name and its missing description, axe
  with the sentence open, and the lift of a long press on the flag, whose
  default is prevented, beside the lifts that keep theirs. The card's and the
  form's specs hold the five sites. `key-press.spec.ts` holds `pressKey`'s
  Escape and ArrowRight (*presses nothing on Escape or ArrowRight, and
  carries their key codes only when asked: an open tooltip closes on the one,
  a toggle group moves on the other*)
  (*A control opens its hidden flag's sentence when the keyboard reaches it*;
  [ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).
- A region that scrolls: `scroll-region.directive.spec.ts` holds the
  directive on a probe, 22 cases. Fourteen are for the three attributes:
  given only while the host overflows, at the first render and after; the
  measure asked for by hand; a
  block that leaves, grows or is added later; a host that grows and
  shrinks; the one pixel of rounding; axe's `scrollable-region-focusable`;
  the hold while focused; the name that follows its id; what is taken off
  on destroy; and the focus outline, cut by nothing while there is room
  round the region. Eight are under *Home and End*: both ends, left to
  right and right to left, each press cancelled; what is left alone, a
  host that overflows downward, a control inside, a modifier, any other
  key and a host that fits; and the overflow read as the key comes.
  `confirm-dialog.component.spec.ts`, *ConfirmDialogComponent, opened
  through MatDialog under the app's options*, is 32 cases on the real
  dialog: the deletion's two confirms in a 288 and a 320px pane 576px
  tall, in en, ja and tc at text sizes 1 and 1.3; four pins, a short
  message with no region, first focus on the first button, first focus on
  the type-to-confirm field, and the outline round a scrolling message in
  every palette; and four on a message that quotes a URL, in both panes,
  its long word broken inside the container and no region made of it.
  `monthly-comparison.component.spec.ts` holds Home and End
  on the real table in a 287px host, a table that fits a 1280px host as no
  tab stop, and the outline, three cases beside the one that held the
  region. `key-press.spec.ts` holds `pressKey`'s Home (*presses nothing on
  Home: it only moves, and whatever takes it on the way can cancel it*)
  (*A region that scrolls takes focus, a name and its keys*;
  [ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)).
- Two targets' sizes
  ([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)).
  `transaction-row.component.spec.ts`, under *TransactionRowComponent's
  category strip, which the keys reach where it scrolls (real template)*:
  *stands a strip that scrolls 24px tall or more, its chips at its middle,
  at text size 1* and at 1.3, and *leaves a strip that shows all it holds
  its line's height, under 24px at text size 1, the floor being the Tab
  stop's alone*. `period-selector.overflow.spec.ts`, *overflow guard: the
  period selector's own buttons take a press 40px across, under the phone
  rule*, with the stylesheet's own phone rules laid on a 343px row:
  *stands every quick range's button 40px or more each way in a 343px
  row, in en at text size 1* and its like in ja and tc and at 1.3, and
  *stands a button whose word is one letter 40px wide, the border its
  segment draws beside it not taken out of it*. On the emulators,
  `app.smoke.spec.ts` holds both on a dashboard stood up at a phone's
  column by hand: *stands every quick range's button 40px wide or more and a
  recent row's scrolling strip 24px tall or more on the dashboard held to a
  375px window's 343px column, its phone rules laid on and its words
  English*.
- A row's tap square
  ([ADR 0276](ADR/0276-a-transaction-row-is-the-pointers-target-and-p3-reads-its-button-by-the-row.md)).
  `transaction-row.component.spec.ts`, under *TransactionRowComponent's
  tap square*, five cases that click what the browser paints on top at a
  point, four of them at each of the nine points of the 40px square round
  the button, the top three 1px inside it, and one at the maps link's
  centre: *opens the row once from a tap at
  each of the nine points of the 40px square round its button*; *does so
  on a row whose strip scrolls, the points that fall on the strip
  included*; *does so beside a projected menu, and leaves a tap on the
  menu to the menu*; *leaves a tap on the maps link to the link*; and
  *opens nothing from any of the nine points on a row that only shows*.
  `audit-probes.spec.ts`, under *on a transaction row, whose host takes
  the press its button's 24px line does not*, holds the two probes to
  it, four cases. On the emulators, `app.smoke.spec.ts`: *opens a recent
  row from a tap at each corner of the 40px square round its 24px button,
  on the dashboard held to a 375px window's 343px column*. The vertical
  arrows on a sideways region gained no case: *takes no other key: the
  arrows, the page keys and Space stay the browser's*, in
  `scroll-region.directive.spec.ts`, already holds them
  ([ADR 0277](ADR/0277-the-vertical-arrows-on-a-region-that-scrolls-sideways-stay-the-browsers.md)).
- A page's states: `load-failed.component.spec.ts` (the alert, the
  description, the labels); `failed-reads.spec.ts` (where focus lands
  after each *Retry*, on Reports' Analysis tab on its table's button, on
  the Monthly tab by whether its table scrolls, and back on *Retry* when
  the read fails again; the same for the dashboard's three cards and for
  Monthly's comparison; and focus on *Reload page*, or on the sentence on
  a device, when a retried read finds the client gone; and the dashboard's
  headings while a retried read is out);
  `load-failed.component.spec.ts`, *once the client has shut down* (the
  button's name, the device's alert and landing, focus handed to the
  sentence, axe);
  `offline-line.component.spec.ts` and `main-layout.component.spec.ts`
  (the region, empty online and filled offline, first in the scroller,
  and its words by route);
  `stale-line.component.spec.ts` (the region, the button outside it and
  described by it, `aria-busy`, the spinner's slot, focus to the heading
  without a scroll, axe in both schemes) and
  `focus-when-rendered.spec.ts`, *prevent scroll*;
  `pending-save.spec.ts` and the *a save that waits for a connection*
  describes of the three forms (the button's name, `aria-busy`, not
  disabled, focus still on it, one announcement);
  `reports.component.spec.ts` and `data-management.component.spec.ts`
  (each held action focusable and described by its reason)
  ([testing.md](testing.md#a-read-that-fails-at-its-listener)).

## Known gaps

The gaps this list held that the records of #557 and #554 closed are gone
from it, each now described where its subject is: the sixth rule's
remaining blind spots, siblings named by their own text, and no gate
holding a name to the words its control shows
([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md));
a photo drawn over the CSV until the drop, the receipt-or-statement chips
left unscored by axe and read at rest only, and focus dropped by a pick in
the upload area
([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md));
the other controls' own focus look, a datepicker a menu's entry opens
dropping focus, a hand-off made outside `focusWhenRendered` passing a held
key on, and focus after a delete waiting behind a failed load or shifting
with a prefetch
([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md));
headings held by nothing that runs, and the sign-in title's utilities that
did nothing in the app
([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md));
and Undo offered for ten seconds, with nothing to lengthen the window or
turn it off and a dialog that let it run out under it
([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
The sweeps that stood below Karma's body and the colour probes outside the
shared helpers are narrowed, not closed
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)),
below. Four more are gone since: the four fields stamped once per item
under a bare `<mat-label>`, two receipts of one shop, day and amount
sharing their names, the calendar button that named no chosen period, and
the two pairs of insight headings that read alike
([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).
And one more: the filters' *Custom* pickers that hung from hidden inputs
and opened at the window's corner
([ADR 0242](ADR/0242-a-picker-opens-against-the-control-its-menu-hangs-from-on-the-filters-too.md)).
And another: the sentence of a doubted type, which opened for a pointer only
([ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).
And these: two busy controls that said their message twice
([ADR 0295](ADR/0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md));
focus that fell to the document when the client shut down under a focused
*Retry*
([ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md));
and focus after *Calculate totals*, on a recap link, after the camera
dialog's remove, after an edge row's Retry and after Monthly's own Retry,
with the totals that had no role or name and the list's Retry that its error
did not describe
([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

### The sweeps and the gates

- **No gate holds a chip grid to hold only rows.** The two tag grids are
  held by their own specs' axe cases; a third built with its input inside
  would pass until a spec ran axe on it with a chip. A grid with text typed
  and no chip is left to axe's review, and the empty grid's gap is taken
  back with `:has()` (ADR 0224).
- **The automated pass is a phone audit of nine routes and `/login`.**
  `app.smoke.spec.ts` runs axe-core (WCAG 2.0 A and AA, axe's `wcag2a` and
  `wcag2aa` tags, `color-contrast` included) inside `expectPage`, so every
  page the walkthrough opens is swept, once in each scheme, forced through
  `ThemeService`: a pair that fails in only one theme fails on any host. Each
  such page also gets one heading run, which fails a page that opens below
  `h1` (*No page skips a heading level*), and the redirect case sweeps
  `/login` at rest the same way. Nothing it has found is frozen any more,
  and every pass refuses one in which axe skipped a rule on an error
  (`runRefusingSkips` in `core/services/testing/axe.ts`): such a pass used to
  read clean everywhere but the plan dialogs
  ([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
  What it cannot see is stated in
  [emulator-blind-spots.md](emulator-blind-spots.md): i18n is not served,
  Karma's window is 756px, eight page-level rules are disabled because the
  run is scoped to the routed element, and `color-contrast` scores nothing
  below the fold of Karma's frame but the nodes the walkthrough scrolls into
  view (the next gap). On `/login` axe scores only the sign-in button's
  words; the title, subtitle, lead line and footer stand on a gradient and
  are left `incomplete`, held by the sign-in spec's reads at each stop of
  the gradient. The walkthrough never visits `/lock`:
  `app-lock.smoke.spec.ts` runs the pass and the heading run over it in the
  PIN state, and the pass alone after a wrong PIN, during the wait and past
  a Face ID prompt that failed or was locked out; its component spec runs
  the pass through four states and the heading run in the last of them, the
  wait
  ([ADR 0312](ADR/0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md)). It opens `/import/history` and `/search-history` only in their empty
  states, and `/ai` only with no provider set up.
  `/import/file` is opened with nothing picked; the import wizard's upload
  step with photos picked and a refusal standing, its review step, its step
  headers under the phone rule and the review card with every kind of row
  are swept by their component specs instead, in both schemes (*What is
  tested*). Nor does it open a dialog, a category select or a menu, so the
  pickers, the import review's category menu and the category dialog are
  held by their component specs alone. axe's `incomplete` results are not
  read, so a one-character text, or a label axe finds overlapped by another
  element, is scored by no pass, and axe scores no punctuation and leaves
  `⌘` undecided. Everything outside that is still a hand-written spec, and
  nothing sweeps for the next instance of a class nobody has met.
- **The axe pass scores only what starts in Karma's frame, and fourteen
  nodes below it.** Every page renders inside the shell's fixed scroller,
  `.main-container`, and axe counts a node under a fixed ancestor as
  offscreen once its top passes the viewport's bottom. An offscreen node is
  skipped outright: it appears in no result, not even `incomplete`. A node
  in plain flow is scored at any depth only where a fill stands behind it,
  its own or one `standOnThePage` paints: below body's box, text with none
  is left `incomplete` (*Other sweeps may stand below Karma's body*, below).
  Karma's frame is 756px wide and 413px tall. `auditInView`
  (`core/services/testing/axe.ts`) scrolls a node into the band between the
  header and the frame's bottom before it audits, and the walkthrough uses
  it, in both schemes, on fourteen nodes: the spending chart's legend list
  and the Budget Progress widget on `/dashboard`, the filter grid on
  `/transactions`, the overview on `/budgets`, the Forecast tab's header and
  summary on `/reports`, the rules grid on the Recurring tab, with an active
  rule and a paused one, Upcoming Bills, the goal card's header, progress,
  items, note and actions on the Goals tab
  ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)),
  and the upload area's contents on `/import/file`. Everything else that starts below the frame is never
  scored. In the run that measured it, that was: on `/dashboard`, Recent
  Transactions (its top at 521px), the chart's card around its legend list
  and AI Insights; on `/settings`, all but the top of the profile section
  and every section after it; on `/data`, everything past the first 413px of
  a page 2687px tall; on `/household`'s member view, the second row of
  figures, the member chips, the shared rows, the plans and the members; and
  on `/about`, every card after the first. A node taller than about 285px
  cannot be centred inside the band, so a tall card is audited as its parts
  ([ADR 0169](ADR/0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md)).
- **Other sweeps may stand below Karma's body.** The wizard's three sweeps
  of its steps (empty, photos picked, the review step), its *colours, as
  painted* cases, the Goals hint's case and the household plans' sweep call
  `standOnThePage`; the command palette's case paints the palette on its
  dialog's surface, and `auditPlanDialog` runs its pass at every
  half-screenful of the plan dialog's scroller
  ([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).
  A sweep added since, of a fixture taller than 413px with no fill of its
  own, may leave its lower text unscored and read clean. Six surfaces axe
  leaves undecided are read as painted instead: the household switcher's
  open panel, whose choices the walkthrough paints in each scheme after the
  panel's pass, the budget form's and the plan dialogs' select values and
  suffixes, a phone row's date, the category form dialog's words and the
  command palette's keys
  ([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
  A dialog open over a scrolled Karma page has the CDK pin `<html>` above the
  viewport, and axe then throws inside `color-contrast` and skips the rule
  for every node of the dialog; every pass now refuses such a skip, so it
  fails rather than reading clean, and `auditPlanDialog` runs from the
  page's top.
- **A few colour reads stay outside the shared helpers.** The private probes
  fold onto `computedAs` and `tokenValue`, and fourteen colour-and-ratio
  pairs onto `expectPainted`; thirteen more pairs are still read by hand,
  three reads stay inline by choice, where `expectPainted` cannot express a
  hovered state layer, and nothing refuses a hand-written
  `.toBe(tokenValue(`, which stands on 98 lines in 44 spec files, most of
  them borders, fills, sizes and hovered values with no ratio to take. A
  case that reads its node's colour inside `expect(…)` before `tokenValue`
  settles motion reads the node unsettled; a node is read settled only where
  the case goes through `expectPainted`, `expectToken` or `paintedVerdict`
  (ADR 0205).
- **Contrast is measured for the pairs somebody listed.** `npm run
  contrast:check` scores a hand-written table of the pairs the app actually
  paints, in all four rendered modes, and every failure it has found is fixed.
  A colour that is not a token can no longer reach the screen unseen:
  `npm run colors:check` fails a hex, a named colour, a palette utility, a
  `var()` fallback or a bound colour outside a reasoned marker (see
  *Colours come from tokens*). What neither script sees is a token on the
  wrong surface. `colors:check` passes any token, and `contrast:check` scores
  only the pairs its table names. It cannot read a pair at all when the
  surface is Material's (the card, a dialog, a menu, a progress track, all
  `light-dark()` pairs that `mat.theme()` emits) or one of the
  `color-mix()` surfaces. Those pairs are held only by the rendered spec of
  the component that paints them, and their ratios are written into the
  table rows' reasons. The sweep that found ten fill tokens painted as
  foregrounds under their bar, after every gate had passed, was a reading,
  and nothing repeats it. A category's own colour is data; the chip's spec
  and the pipes' specs hold it. A token faded with `opacity`, which neither
  script scores, fails `opacity:check` at rest (*Resting text is a token, and
  a resting fade fails*). The axe pass is the other half: it measures
  what a rendered page paints.
- **No gate reads what a dialog's title holds.** `aria-labelledby` takes
  every word under the element it names, so a control inside a
  `mat-dialog-title` puts its name on the end of the dialog's. The shared
  header is held by its spec, and the three titles written by hand (the
  confirm, the currency code, the AI search) hold only words and at most an
  `aria-hidden` glyph. An `icon-labels:check` rule that fails a control
  inside `mat-dialog-title` would close it.
- **No gate fails an `outline: none` with nothing in its place.** A check
  that the same selector has a `:focus-visible` rule or an `a11y.frame-ring`
  include would prove a ring is written, not that it paints, since a
  selector that outranks it passes too. The tree holds four such
  declarations besides the mixin's own, each paired: the filter panel's two
  boxes, through the ring round their pills, which *the two text boxes'
  ring* reads from the CSSOM; the review card's notes field, with a
  `:focus-visible` rule of its own that no spec reads; and the one that
  clears the app's outline from eight Material focus targets under
  `forced-colors: none`, through the focus indicator drawn on each, which
  `focus-indicator.spec.ts` measures.
- **What the quoting gate cannot follow.** tc quotes a description through
  `common.quotedName`, but for the seven keys `translation-keys.spec.ts`
  lists, each with why its caller never hands it a stand-in; any other key
  that quotes `{{description}}` itself, in any catalog, fails. Nothing
  checks that reason once it is written, a listed key handed the quoted name
  would read 「「…」」, and a slot under another name is not read
  ([i18n.md](i18n.md#a-transaction-with-no-description)).
- **What the icon-label gate's rules cannot see** is listed rule by rule
  under *Accessible names come from the catalog*, and in full in the
  script's header. The largest: a name built in TypeScript, which only its
  component spec holds, so a new one needs a per-locale case there; what a
  router outlet, a dialog or an `NgComponentOutlet` puts on one page; and an
  `aria-labelledby` the eleventh rule cannot read where it points. A
  browser's join of two pointed ids is read from the accname specification:
  no control on the tree points at two, and no run has read one
  ([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).

### Names and readers

- **A shared row's chip carries no number.** Two or more nameless members
  read *A member (1)*, *A member (2)* by the members list's order, there, on
  the overview's member lines and on the plans' contribution rows alike
  (`HouseholdService.memberListNumbers`); a shared row's chip on the overview
  still reads *A member* for each, and the numbers move when the list's order
  does. **Two invites from households of one name, sent by accounts with no name, read
  alike** on *Accept* and *Decline*, which name the inviter only where the
  invite carries a name
  ([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
- **Two feedback entries of one category sent on one day read alike**, on
  their deletes and in the notice that says one went, *Feedback of {date}
  deleted* (ADR 0222).
- **Two receipts whose amounts differ by less than a cent** print one
  amount and are not counted alike, so they still share their names; and a
  receipt's place among the rows alike moves when a newer such row arrives
  (ADR 0223).
- **Two declared recurring rules of one description, category and amount**
  still head their insight cards alike, and so can two recurring cards
  stored before a card carried its merchant (ADR 0223).
- **A proposed place the reviewer renamed reads *added*** on the review
  card, though its country may still be the import's (ADR 0223).
- **A placeholder is no shown words to the eleventh rule.** The import
  card's split field and notes box are named in their hints' words, *Split
  amount off {description}* and *Items, details, or notes for
  {description}*, and their specs hold them; the gate would not fail a name
  that left a placeholder's words out
  ([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
- **The spending chart's legend joins its runs with an ASCII comma** in ja
  and tc too
  ([F16](ui-audit/ledger-2026-11.md#f16-lists-and-dates-are-formatted-outside-the-locales-own-rules)).
- **A tooltip is held to its control's name on the review card and the
  receipt manager's thumbnails alone.**
  `receipt-image-manager.component.spec.ts` reads each thumbnail's
  description as its tooltip's own words, *View image*, in en, ja and tc, and
  finds it never says the transaction the name carries; nothing compares
  the two anywhere else. The receipt manager's other image controls keep
  their short words as a tooltip (*Remove image* on *Remove image 2 of
  {description} ({date}, {amount})*), which the CDK reads after the name as
  a description.
- **The import wizard's seal shows its sentence to no keyboard reader.**
  Its icon names itself, so a screen reader reads why a step is sealed, and
  it is stamped into a step header, which is the tab stop, so its tooltip
  opens for a pointer alone. It is no hidden icon inside a control, so
  `appOpenFlagTooltip` was not put to it
  ([ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).
  The category dot, which stood beside it here, is a hidden mark now: the
  category button is described by its sentence and opens its tooltip when
  the keyboard reaches the button. Nobody has heard the description after
  the button's name, and the amount's flag beside an open amount field is
  still a 16 by 16 tab stop of its own
  ([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
- **No native reader has read the new words.** The names of ADR 0199, the
  amount button's name with a signed figure in it, the legend's name and the
  twelve single-choice groups' names, beside ADR 0196's list; the undo
  window, its hint, the two heard sentences and the shortcut's label; and
  the categorizer's sentences in ja and tc: each was captured in place, and
  until a native reader reads them they stand as written.
- **Nobody has listened to a name.** Whether a screen reader also speaks the
  search box's placeholder after its name, and how WebKit and VoiceOver treat
  it once the box holds a query, and what VoiceOver speaks for any name
  here, needs macOS Safari with VoiceOver or an iPhone; the simulator has
  none and the browser pane exposes no speech. Two reads were
  diagnostic-grade: *Try again* after a purge failure made in the page, and
  the two Retries in unavailable states held in the page (ADR 0199).

### Headings

- **An import record stored before 2026-12-29 can head its card in
  English.** A record made from several images now stores their count, and
  its `h2` words it from `import.imagesRecordName`, *3 images (first.jpg and
  others)*, in the reader's language; one stored earlier reads the name it
  was stored under, *3 images (first.jpg, ...)*, and a batch that mixes
  photos with another kind of file is still named by its first file alone
  ([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
- **Two Settings panels have no heading of their own.** The Dashboard
  layout's and the Categories panel's bodies follow Security activity's `h2`
  in the outline; Material's `role="region"` on a panel body softens it.
  Which words head them, and at what level, is not decided.
- **The summary's Financial Tip label and the narrative's note are no
  headings**, and follow the model's `h3`s. Whether the label is one, and
  what sets the note apart from the model's text, are not decided.
- **`holdHeadingsUnder` follows neither SVG nor MathML content.** A `## `
  line between code fences is code now, kept as written in one `<pre
  class="markdown-code">`, and no heading; inline code is not read, so `**`
  between single backticks is still bold
  ([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
- **The walkthrough reads Insights only in its getting-started state.** A
  case of its own in `app.smoke.spec.ts` draws an insight card and the
  narrative on the routed page, over four months of rows and with a
  stand-in for the provider, and holds the page's outline and axe there. No
  browser has read a real model's held headings or the insights titles' new
  look, since no key is typed into a run: their unit outline and look cases
  hold them
  ([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)).
- **What the card-part rule of `material:check` cannot see**: a class bound
  in code, a class of the global sheet's own that Tailwind does not make, or
  a utility that loses to the component's own sheet. Only the sign-in spec
  reads the app's sheet order (ADR 0202).

### Focus

- **Shift+Tab from a Tags input no longer jumps to the last chip.** The
  input stands after its chip grid, so the grid's own key handler does not
  see the key, and focus follows the Tab order. Backspace in the empty
  input still reaches the last chip (ADR 0224).
- **No real key has been held through a hand-off.** The browser pane and the
  simulator cannot hold one; the browser run read the guard by a synthetic
  repeat with the real keyup held back, diagnostic-grade, and WebKit's
  repeat on the Customize link was not read on a device. The select toggle's
  guard after a run is held by its unit case alone.
- **Upcoming Bills' focus stays outside the helper**, by decision, and the
  lint rule does not see it. After a reminder's tap on the device the row
  was in view with no indicator drawn, and whether its focus landed is open
  (device journey D4 in [e2e.md](e2e.md#device-journeys)).
- **What the lint rule cannot see:** a focus a hook reaches through a
  method, through a function held in a variable and passed by its name, or
  through a member destructured first; a focus moved by a method of another
  name (the CDK's `setActiveItem`, `focusInitialElement`); and a hook
  imported under another name. Any function declared as `focusWhenRendered`
  is spared, whatever file it stands in. It refuses one thing that moves
  nothing: a focus context handed, inside a hook, to a function other than
  the helper.
- **A hand-off made inside an Enter `keydown` lands before that press's
  `keypress`**, which then presses the landing. The review card's editors
  were the instances found, and cancel their committing Enter now. Lint
  finds one shape of another: a template binding that moves focus in its
  own expression without cancelling the Enter,
  `(keydown.enter)="next.focus()"`, fails, and passes once the expression
  also calls `preventDefault()`. A handler method that hands focus on is
  not read, and that is the shape every Enter binding in the app has:
  whether `(keydown.enter)="commit($event)"` cancels its Enter is a fact
  about the method's body and the methods it calls, in another file from
  the binding.
- **A recap link followed from the shell's navigation, on a dashboard
  already open, leaves focus there.** Focus outside the dashboard counts as
  standing nowhere on the page, so the recap takes it only from the page's
  heading or the document. Read in the code
  ([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).
- **What arrival and #576 leave.** Sign-in and the lock screen focus no
  heading on arrival; some screen readers say a page's name twice, once
  announced and once from the focused heading; a first transaction the
  filters hide while other rows are listed lands nowhere, and focus stays
  where the add form left it; the budget alert's close lands on the recap's
  dismiss when the recap shows, by choice
  ([ADR 0219](ADR/0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md)). What a screen reader says on arrival
  was read in the DOM, not listened to.
- **The focus indicator's corners were not measured.** The button toggle
  group and the expansion panel clip their overflow with rounded corners,
  and the clip check reads boxes, so a first or last segment's or header's
  corners may be cut. The sidebar's links, the calendar's cells and a
  select's options were not read in a browser since the fix; Karma holds
  each. The sort headers' 1px underline is read from its tokens, not
  rendered.
- **Forced colours are read on macOS alone**, by a run CI never makes, and
  the FAB and the mini FAB were not read in them.
- **The return to a menu's button has shapes it does not cover.** A dialog
  closed before its menu has left the page, a submenu's entry and
  `restoreFocus: false` are outside the dialogs' rule, and the app has none
  of the three. A mouse click on a menu entry is not driven: the cases and
  the run open each picker by keys, and the trigger's focus origin after
  Material's restore was not read.
- **Where a menu's picker opens was not read in a short window.** In a
  real 320px window a 296px calendar has no room from *Custom*'s left
  edge, so no position fits and the CDK pushes the pane inside its 8px
  margin, to rest at left 8px and right 304px with its top on *Custom*'s
  foot. That was read from the CDK's code and the stylesheet, and agrees
  with what the audit read of the period selector's pickers at 320px, each
  opened from 8, 193 under a button that stood from 153 to 193 (its row
  A32). A browser then measured it on the filters
  ([journey 171](e2e.md#171-customs-pickers)), twice, the first time with
  its pane in view: at 1024 by 768 each of the three panes has its top on
  *Custom*'s foot and its left on *Custom*'s left, and at 320 by 640 its
  top on *Custom*'s foot and its left at 8px, under a *Custom* whose left
  stood at 137.4px; Escape and a pick each put focus back on *Custom*. A
  window too short for the control's foot and 370px, a phone held sideways
  for one, has the calendar pushed up over the control or opened above it,
  as Material does for every anchored picker; no browser read one, the
  journey's phone window being 640px tall. *Custom* itself is out of view
  in its row at 320px until the row is scrolled or focus brings it in, which
  is older than the anchor; the row's scroll ends at *Custom*
  ([ADR 0284](ADR/0284-five-small-holds.md)).
  One smoke case holds the three pickers, on the real `/transactions` in
  Karma's own window with the shell lifted until *Custom* stands at the
  window's top
  ([ADR 0242](ADR/0242-a-picker-opens-against-the-control-its-menu-hangs-from-on-the-filters-too.md)).
- **The phone header's slide was read in a browser once at each width,
  and only in view.** The cases place focus through the CDK's focus
  monitor, and one case stands in for the render the app coalesces after a
  `focusin`. A browser read a real Tab into a header a scroll took away,
  and the app's own order of renders, with its pane in view
  ([journey 172](e2e.md#172-the-phone-header)): at 375 by 667 in the
  first run, and at 320 by 640 and under reduced motion on the final code
  tree. No tooltip is seen on any frame until the header's top is back at
  0, the tooltip then stands below its button, and the button answers the
  hit test at its centre, in the catalog's words and the app's face.
  Reduced motion was read from the app's class and not from the system's
  setting, by the cases and by the journey alike; nothing was read in
  WebKit, where whether a 0.01ms slide starts and ends a transition is not
  known. A long press on a phone, which opens a tooltip through the same
  `show()`, was not read. A pointer resting where the header arrives gets
  its tooltip since
  [ADR 0303](ADR/0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md),
  held by cases that answer for the hovered button themselves, no real
  pointer being moved in a spec;
  `transitioncancel` is heard since
  [ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md),
  by a case that takes the transition off the host half-way; a cancel
  caused by the header leaving layout in the middle of its slide, which
  the shell, always rendering the header, does not do, was not verified,
  and that the slide back is already running when the cancel of an
  interrupted leave is heard was read in Chrome alone; and a pane that draws no frames never ends the
  slide, so a browser run that reads the tooltips keeps its pane in view.
  Out of view at 375px, the second run's page drew no frames, the shell's
  scroll handling did not run and the header never left, which is no
  reading of the slide
  ([ADR 0243](ADR/0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md)).
- **An open flag's sentence can cover what stands above its control, and does
  not follow a scroll of the page.** On the review card at 320 by 568 and text
  size 1.3, in en, ja and tc, each sentence stood whole inside the window; the
  date's covered part of the row's description and of its amount, the type's
  part of the amount, and the currency's neither on 26 December and 57 by 8px
  of the amount in en and ja on 30 December. The page scrolls inside
  `.main-container`, which is not registered with the CDK, so the sentence
  stays where it opened while its control moves: journey 223 read that on
  2026-12-30, out of view, by a wheel over the page and by **Page Down**,
  which scrolled the card list. It is not fixed, and no case scrolls the card
  under one. The journey is still owed in view. No arrival by keyboard was
  read in WebKit, where
  whether `:focus-visible` matches after the three hand-offs is not known; the
  specs place focus through the CDK's focus monitor and press no real Tab; and
  the axe pass over an open sentence reads the control and not the sentence,
  which is drawn in the overlay container
  ([journey 223](e2e.md#223-a-doubted-readings-sentence-by-keyboard);
  [ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).
- **The form's type flag can still close its own sentence, at the bottom
  edge.** The place below moves the edge it can cross from the top of the
  form's scroll area to its foot. In one-off readings on the real template in
  Karma, which no kept case repeats, with a scroll area 250px tall and one
  photo queued above the toggle, a sentence below opened and closed itself in
  six readings of six, where one above stayed open. By arithmetic that is a
  window about 440 to 490px tall in English; no browser read it. An open
  sentence stands over the amount field under the toggle. The form's amount
  and date flags, which take focus themselves, still open above, and can meet
  the top edge. One unit case holds the type flag's place, and not that its
  sentence stays open there; the smoke case holds that the sentence opens, and
  passes with either place
  ([ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).
- **A long press on a flag was read on a simulator, not under a finger.** On
  the card's type flag the sentence stood and the type was kept after a press
  of 1.5 s and one of 0.8 s, and on the date's no picker opened. The currency
  flag and the form's were not pressed there. On touch the sentence opens by a
  long press on the icon itself and by nothing else: a press elsewhere is the
  control's, and a tap leaves a focus with no indicator. No browser in the
  lanes sends a click after a scripted touch, so the specs hold that the
  lift's default is prevented, not that the control stays unpressed. The delay
  is counted by the events' own clocks and not by MatTooltip's timer, so a
  lift just past it, before that timer has fired, presses nothing and opens
  nothing; and where MatTooltip takes no touch, on a platform the CDK reads as
  neither iOS nor Android, a long press on a flag opens no sentence and
  presses nothing
  ([ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).
- **Real keys on a region that scrolls were read with the browser's pane
  out of view.** The cases focus the region by script or through the CDK's
  focus monitor and send keys of their own, which scroll nothing and move
  no focus. A browser pressed real ones, on the deletion's two confirms
  and on Monthly Details at 320 by 640
  (journeys [173](e2e.md#173-the-deletions-dialogs) and
  [174](e2e.md#174-monthly-details-keys)), twice, and both times with its
  pane out of view, so the readings are diagnostic-grade and none was
  taken in view. Read: Shift+Tab from a confirm's first button onto its
  region, and Tab from the region onto the button; ArrowDown, End and Home
  scrolling the message, End to its end; on Reports' Monthly tab, the
  shell's `.main-container` staying where it is under a real End and a
  real Home, and ArrowRight still moving the table by the browser's own
  step, 40px; and `:focus-visible` on both regions after a real key. In a
  real window of 320 by 640 the English messages scroll, 360px in 244px
  and 440px in 324px, and at 375 by 667 both fit and are no region. Still
  unread: the second button and the round of the focus trap; Page Up; the
  outline as painted, but for one shot; the region and its name as a
  screen reader says them, a region and the dialog round it being named by
  the same words; and whether the Japanese and Chinese messages scroll in
  a real 320px window, the cases' figures being Karma's, with Verdana
  pinned on the dialog's pane, a face with no Japanese or Chinese glyphs.
  Nothing was read in WebKit or in Firefox: what either does with focus
  when a `tabindex` goes, whether either focuses a scroller by itself, a
  right-to-left `scrollLeft` there, and `behavior: 'instant'`
  ([ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md#known-gaps)).
- **Few of the confirm's calls were opened in a phone's pane.** The cases
  open the deletion's two long ones for every reading, its third for first
  focus, and the transaction list's *Delete Transaction* quoting a URL,
  which the browser run met scrolling sideways before any case opened it.
  The other 24 calls' messages were not opened, *Restore backup?*'s among
  them: each takes the region wherever it scrolls. Every confirm that
  quotes a name breaks a long word through the same paragraph, and only
  the transaction Delete sentence is read with one. The confirm's title
  breaks a long word since
  [ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md):
  the household's *Remove {{name}}?* is read in a 288px and a 320px pane
  with one name of sixty letters, and its plans' two *Delete {{name}}?*
  are held to handing the name on whole. At Extra large
  in a 288px pane the region is a window of a line or two on its message,
  42px on the English backup message and 27px on the Japanese, since the
  title and the stacked buttons take the room: the message can be reached
  there, and is still read through that window. And only the confirm
  dialog and Monthly Details carry the directive; no other dialog and no
  other scroller was given it. The browser run swept *Edit Transaction*,
  *Add Transaction*, Smart Search, the Command Palette and `/transactions`
  with its filters panel open at 320 by 640 for axe's
  `scrollable-region-focusable`, each clean; the budget form, the goal
  form and *Add Category* were not opened for it.
- **What a scroll region's observers miss, and what they follow too
  well.** Content that outgrows its host with no element child changing
  size is not seen (*A region that scrolls takes focus, a name and its
  keys*), and nothing finds a new use that holds such content. A message
  within 20px of its room is a region for one frame: Material marks a
  dialog that has an actions row with a class that lands a pass after the
  first render and takes 20px of bottom padding off the content, so the
  Chinese warning at text size 1 in a 320px pane overflows at its first
  render and fits a frame later, and the directive follows it. First focus
  is not touched, since the button carries `cdkFocusInitial`; a Tab pressed
  in that frame was not read. And the dialog's part rests on Material and
  the CDK as they are at 22.2.7: the focus trap asks for `cdkFocusInitial`
  before it looks for a tab stop, and `MatDialogTitle` exports itself with
  the id that names the dialog. The dialog's cases open Material's real
  dialog, so a release that changed either fails them.
- **Right to left is held by one probe case.** The app ships no
  right-to-left language ([rtl.md](rtl.md)), so nothing but *takes End to
  the left end and Home to the right in a host laid out right to left,
  where the start is 0 and the end lies below it* reads the negated end,
  and no page has shown it.
- **Most dialog specs run Material's options, not the app's.** Twenty-one
  specs provide `provideAppDialogs()`: `dialog.config.spec.ts`,
  `dialog-header.component.spec.ts`, `app.config.spec.ts`,
  `focus-indicator.spec.ts`, `transaction-list.component.spec.ts`,
  `delete-undo.smoke.spec.ts`, the six whose lists hand focus on after a
  delete, the budgets', the recurring rules', the category manager's,
  About's, the saved answers' and the import history's, and nine more:
  `confirm-dialog.component.spec.ts`, `transactions.component.spec.ts`,
  `phrase-breaks.spec.ts`, `failed-reads.spec.ts` and the smoke specs
  `failed-reads`, `page-states`, `routes-arrival`, `dialog-sizes` and
  `phone-rows`. A dialog any other
  spec opens traps focus only once its entrance ends, where the app's does
  as it renders, and leaves focus on the page once a menu's entry that
  opened it has gone, where the app's gives it to the menu's button.
- **An edge row's Retry with no row listed leaves focus on the page while
  its page is out,** and hands it on once it lands (ADR 0297).
- **A suggestion's remove pressed from the keyboard still drops focus.** The
  remove asks Firestore to delete the saved or recent search, and its row
  goes when the listener reports the delete, after the press has been
  handled, so nothing is there yet to hand focus on to and it drops to the
  page with the row.
- **Material's touch target is held to its button in a few places only.**
  An icon button's 48px touch target reaches 4px past its 40px box on every
  side, over any control that close, so a tap near one button's edge can
  press the one beside it: in the filter panel, each suggestion's remove
  reached up over the bottom of the remove above it, and a tap there removed
  the wrong search. The suggestion removes, the household overview's *Count
  toward…* button and the household plans' edit and delete buttons set
  `--mat-icon-button-touch-target-size: 40px`, the upload area's menu
  button, which took the place of two 28px arrows, holds its own to its
  40px box
  ([ADR 0261](ADR/0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md);
  [F23](ui-audit/ledger-2026-11.md#f23-the-imports-photo-arrows-are-28px-targets)),
  each camera photo's menu button and remove are 40px with their touch spans
  clear of each other (the audit's row A23), and the header's shortcuts hint,
  its dismiss now a 40px button, takes the dismiss's touch target away. The
  goal card's Edit and Delete keep Material's target and stand 8px apart,
  the two 4px edges of their touch spans, where the two touched and their
  spans overlapped by 8px
  ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md));
  the header's icon buttons, whose spans reached 4px over each neighbour
  and were once read and left as they were
  ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)),
  now hold theirs to 40px (`.header-toolbar`,
  [ADR 0260](ADR/0260-the-target-probes-read-an-after-by-its-margins-and-five-surfaces-touch-spans-no-longer-overlap.md)).
  The pages round the period chip, the dashboard, Reports and the household
  overview, were not hit-tested in a browser, and could clip the clear's span
  with a container of their own. No other row or scroll container that
  holds an icon button has been checked for it
  ([ui-overflow.md](ui-overflow.md#g4--nothing-is-clipped-that-cannot-be-reached-another-way)).
  Journey 132's second run found the spans of flush neighbours overlapping
  on five more surfaces, the goal checklist, the budget banner, each saved
  answer's pin and delete, the receipt manager's tiles and stacked tag chips
  ([F46](ui-audit/ledger-2026-11.md#f46-neighbouring-controls-on-five-surfaces-share-a-strip-of-their-48px-touch-spans)).
  Each now holds its span to its box or stands its controls apart, and the
  probes that read a chip remove's span read it by its margins too (ADR
  0260; journey 193 in [e2e.md](e2e.md)).
- **A transaction row's first line is a 24px target.** The two dashboard
  rows ADR 0260 left under 24px were both recent rows' scrolling strips,
  21px tall, and stand 24px now; the date-range toggle it named was 39px
  wide at 375, never under 24, and each quick range's own button is held
  to 40px on a phone
  ([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)).
  What is left is the row's own button, `button.row-head.row-activate`,
  279 by 24 on the recent rows: at WCAG's 24 and under the app's 40px
  floor. A press anywhere on the row opens it (*A transaction row is a
  button beside its controls*), so the button's box is the keyboard's.
  That is now the decision, held by cases that tap the 40px square round
  the button, and the probes read the button through its row
  ([ADR 0276](ADR/0276-a-transaction-row-is-the-pointers-target-and-p3-reads-its-button-by-the-row.md)).
  A keyboard's target is still the 24px line.
  The strip's height where a platform draws a classic scrollbar inside it
  was not measured. On the emulators one case holds both targets on a
  dashboard stood up at a phone's column by hand (`app.smoke.spec.ts`).

### The Undo notice and its window

- **With the window off, an earlier delete that failed is not reported**
  while the untimed notice of the next stays up: its row comes back with no
  word until that notice goes. Heard at once, shown late, or both, is a
  decision not yet taken; *waits as long as that Undo has no window, an hour
  on included, and names the failed row once its notice goes* pins the wait.
- **A length picked and reloaded on before its save answered is the
  account's again.** A new length applies from the pick: `UndoWindowService`
  holds it over the account's until the save answers, for the delete's
  reader and the select that shows it ([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)). It holds it in memory, so a reload drops the pick and
  the window is whatever the profile's read then gives. The app lock's
  delay still applies only once its write is
  acknowledged.
- **A notice opened from inside a dialog takes the Undo notice's place**,
  and the delete is made though the dialog is open, timed or off; *still
  makes the delete when a notice opened from inside the dialog takes the
  Undo notice's place, the window timed or off* pins it.
- **Every window ends early** when the page is hidden, when another notice
  takes its place, a saved transaction's among them, or when another row is
  deleted. The hint and the untimed sentence say the first and the timed
  sentence says all three (ADR 0307); the save's notice says nothing of the
  delete it made final (ADR 0222).
- **View stays three seconds.** Hover or focus holds a saved transaction's
  notice, and the three seconds are counted from its own open, but a
  keyboard reader has to reach its action in that time, and nothing
  lengthens it as *Time to undo a delete* lengthens Undo. The row is in the
  list either way (ADR 0222,
  [ADR 0257](ADR/0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md)).
  A mouse parked where the notice opens holds it past that, until the
  mouse moves, something outside the notice is pressed, or a key is
  ([ADR 0270](ADR/0270-a-press-elsewhere-or-a-key-lets-go-a-notice-held-where-it-opened.md)).
- **Undo is last in the Tab order**, and while a dialog is open Tab never
  reaches it, since the dialog's focus trap keeps Tab inside, and the chord
  stands down too. A pointer does reach it over a dialog with an action row,
  which the notice is lifted above; a dialog with none, as the palette is,
  covers it. A screen reader's own cursor is not kept out: Material hides
  the page behind a dialog and not the other overlays, and its dialogs say
  `aria-modal="false"`; no screen reader was driven there. The hold keeps the
  delete waiting until the dialog closes. Safari's own Cmd+Z outside a field, which
  reopens a closed tab, is left to Safari when no delete waits. A real
  Ctrl+Z, an IME composition on a device and the search box's own undo from a
  real key were not driven; journey 129's steps are diagnostic-grade
  ([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
- **A long notice is taller, and the pass-through needs `:has()`.** A
  notice that names a long URL takes four lines and 108px in a 320px
  window, in a spec's pinned face, where it took three and 88px, and
  Material stops a label at half the window's height and scrolls it from
  there; no case reads a notice that long. A browser that does not parse
  `:has()` gets the lift and no pass-through, so the notice's pane covers
  the bar there. Off the phone, where no bar shows, the pane takes taps
  over the notice and Material's 8px margin around it, as before. No spec
  reads a notice at text size 1.3, in ja or tc, or in a real window 568px
  wide and 320px tall: the case for a window wider than tall answers
  Material's query for it in Karma's own window
  ([ADR 0236](ADR/0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md#known-gaps)).
- **The room leaves with the notice.** A page scrolled into the room settles
  back as the notice goes, on a phone 40px for a one-line notice and 100px
  for three.
- **The listener is added once the notice has opened.** With motion on, a
  control that takes focus during the 150 ms enter animation stands under
  the notice until the look at the open moves it. A focused element taller
  than the room above the notice is moved by its whole overlap, so its top
  can leave the view, and a control pinned in place under the notice cannot
  be scrolled clear; none was found near a phone page's foot. WebKit's own
  scroll into view and `focusin` order, and Material's animated enter on a
  device, were not read; the device runs read the notice above the tab bar,
  not where focus stood (ADR 0201).

### Announcements and dialogs

- **Material's own announcements bypass the queue.** A closed single
  `mat-select` whose value an arrow key or typeahead moves calls the CDK
  `LiveAnnouncer` itself with the option's text. The CDK begins every
  `announce()` by clearing its region and cancelling a write still inside its
  delay, so a message the queue handed over less than 100 ms before is never
  placed, and one standing out its gap is replaced early. The snack bar, too,
  moves its text into a live region of its own, beside the announcement
  `NotificationService` makes through the queue
  ([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)), for every
  notice but the one with an action, whose region is off
  ([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)).
- **Only the filters' dates wait out every entry.** The dates of the app's
  forms keep Material's default error state, which follows `touched`;
  whether a second entry there is refused at its first keystroke was not
  driven. In the filters, text that reaches a touched field with no `input`
  event is refused at once (ADR 0225).
- **A save closed while it waited lands without a word.** Cancel said it
  would be saved; nothing says when it has been (ADR 0222).
- **The notices of a save and a delete were not heard on a screen reader.**
  The specs read what is handed to the announcer and the notice's own words.
- **The confirm dialog is a `dialog`, not an `alertdialog`,** and its
  message is not wired as its description. Twenty-eight call sites open it,
  and no shared opener sets either once.

### The upload area

- **A drop while Browse holds focus leaves focus on the page.** A drop hands
  no focus on; letting it hand focus to *Add more files* waits on the next
  gap. **A mouse pick in Chromium hands focus to *Add more files* too**,
  whose state layer then shows; whether `:focus-visible` follows it, and so
  whether the hand-off should wait for keyboard focus, was not read in a
  browser.
- **After a move, focus is read on a device only as an indicator.** The
  simulator has no inspector attached: a finger's tap on a menu's item drew
  no indicator and left no hover look (device journey D5), and where focus
  stands is the spec's. A tap on a remove was not read again on a device
  since the hover rules moved under `(hover: hover)`. A held key was driven
  by a synthetic repeat in the spec alone, and the names in ja and tc were
  not read in a browser (ADR 0261).
- **Where VoiceOver's place goes after a double-tap on a remove** is unread:
  the simulator has no VoiceOver. A press that leaves focus on the page now
  gets no landing, and
  [ADR 0154](ADR/0154-the-household-view-is-a-read-only-aggregate-on-its-own-page-and-the-road-to-shared-writes-is-written-down.md)
  found the iOS build's VoiceOver starting again from the top when focus
  falls to the document; if it does here, the remove's hand-off comes back
  for a double-tap. The camera dialog's remove is the same: a press that
  held no focus in its photos gets no landing (ADR 0297).
- **A pick that refuses some files shows its alert in the render that
  moves focus to *Add more files*.** The rest of what stood here is
  answered: the file list is a `role="list"` named *Files to import* whose
  rows are items, and a pick announces *Files listed: {count}* politely; a
  thumbnail's `alt` is empty in the zone and in the wizard's preview grid,
  since the name stands beside it; the badge is hidden, since every button
  of the row says the number; the multi-image hint names the row's menu and
  its *Move up* and *Move down* beside dragging; and *Add more files* is
  described by a hidden copy of the file-types hint. The camera dialog's
  tiles move by the same menu, *Move image {index}*, one 40px button where
  two arrows stood. The sentence carries the list's total and is passed as
  a state, so two picks in a row say different words; they repeat only
  when a pick follows a remove that brings the total back to the last count
  said, or where the area takes one file, and a screen reader may not
  repeat them then. None of this has been heard
  ([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md);
  [ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
- **The same refusal twice is announced once.** A second refusal of a
  different file changes the banner's text, and the alert says it. Refusing
  the identical file again leaves the text as it was, so there is nothing new
  for the alert to say, though the banner stays on screen and is brought into
  view again.

### What the whole-app audit drafted

- **How selection, structure and change are announced is drafted, not
  fixed.** This page once covered navigation alone. The whole-app audit
  walked every route, and what its size rule allowed it fixed, each fix red
  in a spec first and read again in a browser: the chosen quick filter now
  says it is pressed, the sidebar toggle says whether the sidebar is open,
  a saved answer's row says whether its answer is open, and focus follows
  six more lists after a delete, among others. The rest is drafted under the
  ledger's *To file*, to be filed only on the owner's word after the merge;
  among the drafts that are accessibility's:
  [F2](ui-audit/ledger-2026-11.md#f2-the-forecast-and-analysis-charts-say-nothing-to-a-screen-reader-and-two-charts-tell-their-series-apart-by-colour-alone)
  (the Forecast and Analysis charts said nothing to a screen reader, since
  fixed: *A chart reads as text*),
  [F6](ui-audit/ledger-2026-11.md#f6-pressed-selected-and-saved-show-by-colour-alone)
  (pressed, selected and saved showed by colour alone, since fixed: *A state
  shows without its colour*),
  [F11](ui-audit/ledger-2026-11.md#f11-a-save-or-a-delete-on-several-pages-says-nothing)
  (a save or a delete on several pages says nothing) and
  [F33](ui-audit/ledger-2026-11.md#f33-a-repeated-sign-in-failure-in-the-same-words-may-not-be-heard-again)
  (a repeated sign-in failure in the same words may not be heard again)
  ([ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)).
  The tab strips are audited for reachability and keyboard travel only, not
  for how selection is announced.

### A page's states

- **No spinner stands in a live region.** A page that is loading shows a
  named spinner; nothing announces that the load began or ended. #577
  notes it outside its criteria.
- **The Spending Patterns tab's failed state has no heading.** It was an
  empty state with an `h2`; as `app-load-failed` it is an alert and a
  button, as every other failed state is.
- **A read that failed after it answered is said once, for the whole
  app.** The shell's line does not say which rows are old, and a refusal
  or an abort still says nothing
  ([ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)).
- **A retried read that is replaced before it answers leaves focus on the
  heading *Retry* stood it on** on Forecast, where a horizon change
  replaces it, and on the dashboard, where a period change does. Reports
  keeps the landing for the read that answers. The heading is still on the
  page
  ([ADR 0299](ADR/0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md),
  [ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)).
- **The transaction list's alert in the native app runs two sentences
  together,** *Couldn't load transactions Close the app and open it
  again.*, the first having no stop of its own.
- **`/search-history` after the last answer is deleted** hands focus to
  the empty state's region, not to its *Open Smart Search* button.
- **The forms that hand their write to their page** (goal, recurring,
  category) close at once and say nothing of a save that waits beyond the
  shell's line.
- **Not heard.** What a screen reader says as the offline line or the
  stale line arrives, as a failed state replaces a spinner, or on a held
  control was not
  listened to; the roles, names and descriptions were read in the DOM.

### Colour, motion and layout

- **Material's hover layer stays after a tap on every control but three.**
  The upload area's icon buttons, the drawer's rows and a tab drop theirs
  under `(hover: none)`. A button, a chip, a list item, a menu item and a
  toggle keep Material's layer on the control last tapped; none was
  reported on a device. No hover rule was read on a device after the sweep
  ([ADR 0314](ADR/0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)).
- **A dialog in a box panned at its whole height loses the bottom inset
  from its cap.** The service writes the visible height for a pan with no
  keyboard too, and the cap then takes no bottom inset off, so a tall
  dialog may be 34pt taller and, centred as it is, its bottom about 17pt
  lower, towards the home indicator's strip
  ([ADR 0314](ADR/0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)).
- **The destructive colour is held by a spec, not a gate.** `contrast:check`
  cannot read Material's tokens, so an error role that fell under 4.5:1
  fails in the unit run only, and its forced-colours case runs locally only
  ([ADR 0210](ADR/0210-a-destructive-button-takes-the-error-role-mapped-once-in-the-theme.md)).
- **A narrow toggle row's checked segment is told by weight**, 600 against
  Material's 500, and in forced colours by Material's band; it carries no
  tick, by decision, so outside forced colours a reader who cannot tell 600
  from 500 is left with its colour ([ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)). High
  contrast moves Material's outline-variant role, its disabled words, a
  stroked button's outline and two of its transparent lines, and leaves its
  surfaces and its other roles as they were ([ADR 0246](ADR/0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md)).
- **A tinted border loses its hue under high contrast**, and the sign-in
  card's firm border is faint against the gradient behind it, 1.32 to
  2.36:1 in light
  ([ADR 0265](ADR/0265-a-tinted-border-firms-in-high-contrast-through-one-mixin-the-sign-in-card-shows-one-edge-and-a-stroked-buttons-outline-is-one-colour-enabled-or-disabled.md)).
- **Material's px glyphs stay put when the text grows**: a chip's remove
  at 18px, a stepper's glyph, an expansion panel's indicator, a sort
  header's arrow and the others *Font size is a variable, not a class*
  lists. A glyph no rule sizes follows the root since
  [ADR 0266](ADR/0266-an-unsized-glyph-takes-its-size-from-the-root.md),
  and at Extra large a menu item and a field's suffix are 7.2px wider for
  it; no case measures either on a 320px phone. The six large glyphs keep
  their px by decision, and what `font-size:check` cannot see is listed
  with it.
- **Seven of the fifteen glyphs were read in a browser, and the rest in
  Karma alone.** Karma serves no icon
  font, so a glyph there is its ligature's letters in a clipped box of
  `1em`: the sizes read true, and the drawing is not what a reader sees
  ([testing.md](testing.md#karma-serves-no-fonts)). A browser read seven
  of the fifteen at text size 1 and at Extra large, at 320 by 640, twice,
  with its pane out of view
  ([journey 170](e2e.md#170-glyphs-at-extra-large)): the bottom bar's, a
  phone row's swipe glyph, a stat card's arrow, About's delete glyph, a
  Settings panel's, the category dialog's and `/import/history`'s, each
  1.3 times its size in a square box. It did not reach Security's, the
  transaction form's two or the import review's five. No browser whose own
  default size is not 16px has read any, and none of the cases has run on
  the Linux runner. The
  hit area of the import review's remove, change and country buttons at
  Extra large, 40 by 46px by its rule, was computed and not measured
  ([ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md)).
  The form's type toggle in English at 320px and Extra large holds its row
  since ADR 0266, with 7 to 8px to spare in Verdana.

- **Nothing sweeps for the next animation CSS cannot reach.** Chart.js and the
  Material tab strips were found by reading the code; a new WAAPI duration or
  canvas animation will honour neither kill-switch and no gate will say so.
- **RTL layout is groundwork only** (#86). Direction follows the locale and the
  physical CSS that remains is frozen per file, but no right-to-left locale
  ships and 96 hits in 33 files are still unconverted (#445) — see
  [rtl.md](rtl.md).
