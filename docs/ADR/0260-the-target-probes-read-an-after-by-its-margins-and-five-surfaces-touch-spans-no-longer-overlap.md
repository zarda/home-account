# 260. The target probes read an ::after by its margins, and five surfaces' touch spans no longer overlap

**Status:** Accepted, implemented · **Date:** 2026-12-20 · **Issues:** #610, #609

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../ui-audit/tools/README.md](../ui-audit/tools/README.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

The audit's two target probes, P3 and P4, placed a control's `::after` from
its insets alone, so they read Material's chip remove as 34 by 24 where a
press reaches it over 48px. And on five surfaces two controls stood so
close that Material's 48px touch spans overlapped, and a press in the
shared strip went to one of them: the goal card's checklist, the dashboard's
budget banner, each saved answer's pin and delete, the receipt manager's
tiles, and stacked tag chips. The probes now add the pseudo-element's
margins, and the five surfaces' spans end where their neighbour's begin or
before. Reading the result found a sixth such place, the header's three
icon buttons, and it is fixed here too. Both findings are rows of tracker
#622.

Follows
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
whose drafts F46 and F47 these were. Amends
[0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
which read the header's three icon buttons overlapping by 4px each way and
left them as Material's own layout: they now hold their spans to their
boxes. Applies the 8px between two 40px buttons that
[0192](0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)
gave the goal card's Edit and Delete.

## Context

**The probes.** `p3-targets.js` and `p4-overlap.js` build the area a press
can land in from a control's box, Material's touch-target span, and an
absolutely placed `::after` that reaches past the box. `afterBox`, which
each file carries, worked the pseudo-element's rectangle from `left`,
`top`, `right` and `bottom`, falling back on `width` and `height` where an
inset is `auto`. Material's chip remove draws its target another way:
insets of 5px and −3px, `padding: 12px` and `margin: -12px`, a 48px square
round the glyph. With the margin left out the probes read *after 24x24,
area 34x24, under 40* on every tag remove, while `elementFromPoint` 20px
above, beside and below the remove's centre answered the remove. The same
short area kept P4 from seeing a stacked remove reach the next line's.

**The spans.** Material wraps a 40px icon button and a checkbox in a 48px
touch target, 4px past the box on every side. Two such controls closer than
8px share a strip, and a press there goes to one of them.
Journey 132's second run read the five surfaces
([the ledger's F46](../ui-audit/ledger-2026-11.md#f46-neighbouring-controls-on-five-surfaces-share-a-strip-of-their-48px-touch-spans)):
the checklist's rows flush at 40px with an overlap of 48 by 8, a click
level with one row toggling the row under it; *View budgets* and the
banner's dismissal sharing 4 by 48; a saved answer's pin and delete the
same; a receipt tile's *Convert* and remove sharing 6 by 48, both reaching
2px over the 72px thumbnail; and a tag remove answering 20px below the
centre of the remove on the line above.

The app already had both remedies. The filters' suggestion removes and the
household's buttons hold their span to the box with
`--mat-icon-button-touch-target-size: 40px`, and the goal card's Edit and
Delete stand 8px apart.

## Decision

### `afterBox` adds the four margins, in both probes

The pseudo-element's rectangle is its inset rectangle grown by its
computed margins: `left` plus `margin-left`, `right` less `margin-right`,
and the same on the block axis, so a negative margin grows the area and a
positive one shrinks it. Where an inset is `auto` the far edge is still
worked from `width` or `height`, now past the margin on that side. A
pseudo-element placed by insets alone, as the review card's chip removals
are, has no margin and reads as it did.

### P4 says how many of an area's edges reach its control

P3 already asks `elementFromPoint` at five points of each area, four of
them 1px inside its edges. P4 now asks the same four for each control and
prints the answer on a pair's row as `firstEdges` and `secondEdges`, `n/4`
of the points inside the window, and its summary counts every control with
an edge that does not reach it as `shortEdges`. An area read larger than
the browser gives the control shows there.

### The two copies stay, and a spec holds them equal

Each probe is one file pasted into a page's console, so `afterBox` stays
in both. `src/app/shared/audit-probes.spec.ts` imports each file's source
as text (`with { loader: 'text' }`, typed by `src/probe-text.d.ts`),
evaluates it over fixtures as the console would, and reads its rows; one
case compares the two files' `afterBox` text.

### A held span where the row has no room, a gap where it has

| Surface | Change |
|---|---|
| The goal checklist | `--mat-checkbox-touch-target-size: 40px` on `.goal-items mat-checkbox`: the rows stay flush, and each span is its row |
| The budget banner | `.banner-actions { gap: 8px }` between *View budgets* and the dismissal |
| Saved answers | `.history-pin` and `.history-delete` take `--mat-icon-button-touch-target-size: 40px`; the 4px between them stays |
| Receipt tiles | `.tile-actions` takes the same 40px token for *Convert* and remove |
| Tag chips, in the form and the filters | `.tags-field .mat-mdc-chip-remove::after` takes `padding-inline-start: 5px` and `margin-inline-start: -5px` |

The checklist is a list, and a gap between its rows would loosen it; the
owner chose held spans there. A 320px row of saved answers has no 4px to
give, and a 72px tile cannot hold two 48px spans, so both hold theirs. The
banner has the room, and takes the gap.

### A chip's remove stops at the button's own edge

Material gives the remove's `::after` no token. In Material 22.2.7, as installed, a chip
carries 8px above and below, so stacked chips stand 48px apart and a
remove's 48px press area already ends where the next line's begins:
nothing is changed on the block axis. On the inline axis the area reached
past the button's start, over the chip's own words, where the chip took
the press. The rule above cancels the 5px inset on that side, so the area
starts at the button's edge. It reads 41 by 48.

### The header's icon buttons hold their spans too

Reading journey 193 with the corrected probes, P4 listed two pairs of 8 by
48 among the header's palette button, Smart Search and the account menu at
every width, and P3 two of them as covered at four hits of five: three 40px
boxes flush in a row under 48px spans. 0196 had read the same and left it.
`.header-toolbar` now sets `--mat-icon-button-touch-target-size: 40px`
(`c4edcbbb`), so every icon button in the toolbar, the menu button among
them, is pressed over its own box.

### Where it is held

- **The probes.** `audit-probes.spec.ts`: P3 reads an `::after` shaped as
  the chip remove's as 48 by 48, and P4 joins the same area; an `::after`
  placed by insets alone reads as it did; a positive margin shrinks the
  box; P4 reads `4/4` on a control no neighbour covers and fewer on one a
  neighbour covers; on a real `mat-chip-row` P3 reads the remove's area as
  40 by 40 or more after clipping, and P4 joins that same area; and *both
  files carry one afterBox*.
- **The five surfaces**, each through its real template, laid out in the
  document. `goal-progress-card.component.spec.ts`: each item's span is its
  40px box, clear of the next, and a press 2px inside a row's top and
  bottom edge reaches that row, at text size 1 and 1.3.
  `budget-alert-banner.component.spec.ts` and
  `search-answer-history.component.spec.ts`: the spans clear of each other
  and of the next row's, each control taking a press across its own, in
  320 and 1024px hosts. `receipt-image-manager.component.spec.ts`: a
  tile's two spans clear of each other, of the thumbnail above and of the
  next tile. `transaction-form.component.spec.ts` and
  `transaction-filters.component.spec.ts`: two tags on two lines in a 300px
  field, each remove's press area starting at the button's edge, 40px or
  more each way, no taller than the lines stand apart, and a press 1px
  inside each of its four edges reaching the remove.
- **The header.** `header.component.spec.ts`, *holds each one's touch span
  to its 40px box, clear of the next one's, each taking a press across its
  box*, in 320 and 1024px hosts (`c9739091`).
- **On the emulators.** `app.smoke.spec.ts` reads the seeded goal's two
  checklist rows in its main-pages case, and
  `search-answer-history.component.smoke.spec.ts` a stored answer's pin and
  delete; both failed on the spans' size with the tokens taken out.
- **In a browser.** Journey 193 in [../e2e.md](../e2e.md).

## What was rejected

- **A shared module for `afterBox`.** The probes are pasted into a console
  one file at a time, and the harness README's rule is that each stands
  alone. A spec that compares the two copies costs less than a loader.
- **A gap between the checklist's rows.** 8px between every row of a list
  for the sake of a 4px strip at each edge; the owner chose the held span.
- **`padding-block` and `margin-block` on the chip's `::after`**, to make
  a 40px-tall target on a 40px line pitch. That was the plan, drawn from a
  reading that took the chips' lines for 40px apart; in Material 22.2.7,
  as installed, they stand 48px apart, and on that pitch it would only shrink a target that already clears its neighbour.
- **Leaving the header as Material lays it out.** 0196's reason was that
  three flush 40px buttons are Material's own arrangement. The same
  arrangement is what #609 names on five other surfaces.
- **A sweep of every flush pair in the app.** The probes list them page
  by page; this record fixes the five the issue names and the one its
  reading met.

## Consequences

- P3 no longer lists a tag remove under 40px, and P4 pairs a control with
  what its `::after` really covers. A reading made with the older probes
  is not comparable on any control whose `::after` carries a margin.
- On the five surfaces and in the header a press 4px outside a 40px box
  no longer reaches its control: the span is the box. Each stays at the
  app's 40px floor.
- A chip's remove is pressed from its own edge; the chip's words take a
  press on them.
- A new probe that reads an `::after` needs `afterBox` copied a third
  time, and the spec's comparison widened to it.

## Departures from the issues and the plan

- **The chip rule is on the inline axis, not the block axis.** The plan
  held the target to 40px tall. Material 22.2.7's chips stand 48px apart,
  so the block axis needed nothing, and the overlap left was the 6.5px the
  area reached over the chip's label.
- **P4's edges figure is two fields a pair, and a count.** The plan named
  one `edges n/4`; a pair has two controls, so the row carries
  `firstEdges` and `secondEdges`, and the summary `shortEdges`.
- **The header's buttons are not in #609 or the plan.** Journey 193's
  first reading met them.
- **#609 asks for P4 at 320, 375, 1024 and 1440.** No width was read on
  both sides of the header's fix: 1024 and 320 before it, 1440 and 375
  after it.

## What the browser runs found

Journey 193 of [e2e.md](../e2e.md), on 2026-12-20 against the emulators as
Alex in English. The first reading, at 1024 and at 320: the checklist's
spans 40 by 40 and 40px apart, top to top; *View budgets* and the dismissal
8px apart; a saved answer's pin and delete in 40px boxes 4px apart, at 320; and no
P3 or P4 row for any of them. Five tags typed into *Add Transaction* stood
on three lines 48px apart, each remove read by P3 as box 34 by 18, area 41
by 48, five hits of five; the point 20px below a remove's centre answered
that remove, and the points 24 and 30px below the lower chip, not its
remove. In the filters at 320, 20px below the upper remove answered the
upper and 28px below the lower. The same reading listed the header's two
pairs, fixed that day. The second reading, over the final tree at 1440 and
375, read `overlapping` 0 on the Goals tab, the dashboard with its banner
and `/search-history`, and the header's pairs gone.

A third reading, on 2026-12-20 over the merged tree, read the receipt
tiles, which stand in the Data page's *Manage receipt images* dialog and
not on a transaction's edit form, where the earlier readings looked for
them. With the audit seed's 198 photos on 48 rows, at 320, 375, 1024 and
1440: each tile's *Convert* and remove 40 by 40 under spans of 40 by 40,
2px apart, below a 72px thumbnail, and P4 listing no pair between a tile's
controls or between two tiles. P4 listed none at 375, one at 320 and two
at 1024 and at 1440, each a row scrolled under the dialog's *Close*, the
false pairs of the gap below.

Not read in a browser: the review card's `.extra-remove`; the tag chips at
375 and 1440; and the checklist's side strips by a real click.

## Known gaps

- **The review card's chip removals were not read in a browser.** Their
  spec stands for them.
- **The probes count what is scrolled under a fixed bar as one layer with
  it.** Page content under the fixed header or the bottom bar is paired
  with the buttons there, and a field scrolled out of a dialog's content
  with the dialog's close and actions. Each such pair is a false one, and
  is read past by hand.
  *Closed by
  [0315](0315-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md):
  a fixed bar is a layer of its own, and a control is read by the part its
  scroller shows.*
- **Two rows on the dashboard read under 24px**, a date-range toggle and
  the recent rows' `.row-category` beside `.row-head.row-activate`, at 375
  and 1440. They are older than this change.
  *Closed by
  [0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
  a strip that scrolls stands 24px or more. That record read the two rows
  again and found both to be recent rows' strips, 21px tall; the
  date-range toggle was never under 24px. Its button stood 39px wide at
  375, 1px under the 40px floor, and is held to 40px there too.*
- **A candidate was seen and not read:** at 320 on `/transactions`, a
  quick-filter button, `button.quick-btn.custom-btn`, listed under the
  filter toggle at 40 by 30, as if the quick-filter row scrolled under
  it.
- **No other flush pair was looked for.** Only the routes journey 193
  opens were read by the corrected P4.
- **The smoke cases' press probes never failed.** With the tokens taken
  out the cases failed on the spans' size and their neighbours, not on
  where a press landed; the saved answers are read in a 320px host alone.
- **`afterBox` is still two copies**, held equal by text.
