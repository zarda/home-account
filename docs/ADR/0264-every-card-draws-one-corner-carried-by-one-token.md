# 264. Every card draws one corner, carried by one token

**Status:** Accepted, implemented · **Date:** 2026-12-21 · **Issues:** #673

Reference documentation lives in
[../layout.md](../layout.md), [../dashboard.md](../dashboard.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

The app's cards drew three corners: 8px on Budgets, 12px on most pages and
16px on the dashboard, the stat cards and Insights. Which one a card drew
depended on the page it stood on and on whether its stylesheet had a rule
of its own. Now every card draws 16px, and takes it from one token,
`--radius-card`. The finding is a row of tracker #622, from its follow-up
bundle #673.

Closes two gaps of
[0245](0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md):
the three radii its cards carried, and the unused `.mat-elevation-soft`
rule left in the global sheet.

Keeps the edge
[0246](0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md)
draws round a card under high contrast, which follows the card's corner.

## Context

`--radius-card` stood at `var(--radius-md)`, 12px, and little read it. A
`mat-card` with no rule of its own drew Material's own container shape. The
dashboard's five content cards, the stat card, the AI summary, an insight
card, the insight narrative and the Patterns tab's recurring list each set
`border-radius: var(--radius-lg)`, 16px. About's six cards and the `div`
cards of Settings, the household page, `/data`, Reports' tab container and
Transactions' table and filters set `var(--radius-md)`, 12px. Two Budgets
stylesheets applied Tailwind's `rounded-lg`, 8px. On Transactions the
phone's list drew 16px and the table beside it 12px.

0245 recorded the three radii as its first known gap and left the choice of
one to a decision across the app. The owner's decision of 2026-12-21 was
16px everywhere.

## Decision

### The token is 16px, and Material's card takes it

`--radius-card` is `var(--radius-lg)`. In `src/styles.scss`, the `html`
block that includes `mat.theme` now also includes `mat.card-overrides` with
the elevated, outlined and filled `container-shape` set to
`var(--radius-card)`. A `mat-card` of any appearance with no rule of its
own draws the token. The corner is carried by a token, so no global rule
ties a Material rule (0245).

### A `mat-card` declares no radius, and a `div` card declares the token

The per-feature radius rules on `mat-card` classes are deleted: the five
dashboard cards', the stat card's, the AI summary's, the insight card's,
the insight narrative's, the recurring list's and About's six. The two
Budgets stylesheets drop `rounded-lg`; the budget progress card is a
`mat-card` and takes the token, and the recurring card, a `div`, declares
it.

A `div` a page draws as a card sets `border-radius: var(--radius-card)`:
Budgets' `.budget-summary` and `.recurring-card`, Settings' `.user-card`
and `.settings-link-card`, the household page's `.household-not-loaded`,
`.members`, `.plan-card`, `.overview-card` and `.setup-card`, `/data`'s
`.smart-import-section` and `.danger-zone`, Reports' `.reports-tabs`, and
Transactions' `.desktop-view`, `.mobile-list` and `.filters-container`.

### What is a card, and what is not

A card is every `mat-card` and every `div` in the list above. Four things
are not, and keep what they drew:

- **The sign-in card keeps 24px** (`--radius-xl`). It is the one card a
  signed-out reader sees, on the brand gradient, and its radius was chosen
  apart.
- **A panel inside a card or a dialog keeps 12px**, the import review's
  `.transaction-card` for one. An inner corner stays tighter than the
  corner around it.
- **The expansion panels of Settings and of the category breakdown keep
  12px**, each by a rule that carries `!important`. They are rows of a
  list, not cards.
- **A card nested in a card draws 12px.** There is one: the outlined stat
  card an insight card shows its headline figure in. It drew 16px inside a
  16px card, and now takes `var(--radius-md)` by
  `:host-context(.mat-mdc-card) .stat-card`. A stat card on a page of its
  own draws the token.

### `.mat-elevation-soft` leaves the global sheet

The one-class `box-shadow` rule no template used is deleted in the same
commit.

### A component's card is read from its compiled stylesheet

Rendering each component to read one corner would need each one's whole
set-up. A new helper,
`src/app/core/services/testing/component-sheet.ts`, reads a component's
compiled stylesheets off its definition without rendering it:
`componentCss` gives the text, `componentRules` its style rules with media
blocks walked into, and `mountUnderSheet` lays markup on the page under
that sheet, scoped as the renderer scopes it. The card cases use
`componentRules`.

### Where it is held

`src/app/card-shape.spec.ts`, the describe *one corner for every card*:

- *holds --radius-card at the 16px of --radius-lg in every palette*.
- *draws an elevated mat-card with no rule of its own at --radius-card,
  under the app's sheet order*, and the same for an outlined and a filled
  card.
- *carries a high-contrast card's edge round the same corner*.
- *draws a stat card at --radius-card on a page and at the tighter
  --radius-md inside another card*.
- Twenty-nine cases, one a class, of the form *leaves
  app-budget-progress-card's mat-card .budget-card to the token: its
  template writes the class and its stylesheet declares no radius for
  it*. The template's half was added after the review (`5e851472`):
  without it an entry for a class no template writes passed, having no
  radius to declare.
- Sixteen cases, one a class, of the form *draws app-settings's
  .user-card at --radius-card*: the stylesheet names the class and
  declares `var(--radius-card)` for it and nothing else. Fourteen came
  with the decision; the lock card's and the import summary's were added
  on 2026-12-23 (`a1c643a9`).
- *keeps the sign-in card at its own 24px* and *keeps the import review's
  row panel, a box inside a dialog, at 12px*.

Four existing cases that read a card's corner against `--radius-lg` now
read it against `--radius-card`: the dashboard's budget progress, recent
transactions and upcoming bills cards, and the stat card. Two of their
titles end *rounds its corners at --radius-card*.

On the emulators, `phone-rows.smoke.spec.ts`: *draws a budget card, a goal
card, Reports' tab strip and chart card and /data's Danger Zone, a card
each on a page of its own, with the one 16px corner of --radius-card on
all four corners*.

## What was rejected

- **8px or 12px everywhere**, the other two corners the app drew. The
  owner chose 16px.
- **A global rule on `.mat-mdc-card`.** It would tie Material's own rule
  and win or lose by stylesheet order, which differs between Karma and the
  built app (0245). The token has no such tie.
- **24px on the sign-in card brought down to 16px.** It stands alone on
  its page and was left as chosen.
- **16px on a nested card.** An inner corner stays tighter than its
  card's.

## Consequences

- A card draws the same corner on every page, and a new `mat-card` draws
  it with no rule written.
- Budgets' cards grew from 8px to 16px, and About's, `/ai`'s, Goals',
  import history's, Reports', Settings', the household page's, `/data`'s
  and Transactions' from 12px to 16px. The dashboard, the stat cards on a
  page and Insights did not move.
- The corner can be changed in one line, the token's.
- A `div` card that sets another radius, or a `mat-card` class that sets
  one, is not caught by a gate, only by the lists in the spec.

## Departures from the issues and the plan

- **`.mobile-list` took the token in a later commit** (`b34db538`), with
  the stroked outline's fix. It drew `--radius-lg`, the same 16px, so
  nothing moved on the page.
- **The lock card and the import summary's cards took the token two days
  later** (`eca38897`). The lock page's `.lock-card` and the import
  wizard's `.summary-card` are `div`s a page draws as a card, on the
  page's own ground and inside no card or dialog, and the list above
  missed them: each declared `--radius-lg`, the same 16px, so nothing
  moved on the page. Both are cards as the others are, and stand in
  `DRAWN_CARDS` with them (`a1c643a9`).
- **The insight card's stat card moved from 16px to 12px.** The plan
  listed nested cards to be given an explicit 12px; the code does it with
  one `:host-context` rule in the stat card's own stylesheet, which covers
  any `mat-card` it is put in.

## What the browser runs found

Journey 197 of [e2e.md](../e2e.md), read once on 2026-12-21 at 1024px
wide in light, with the browser pane out of view. Every visible card on
`/dashboard`, `/transactions`, `/budgets` and its Goals and Recurring
tabs, `/reports` and its Trends, Forecast and Patterns tabs, `/household`,
`/ai`, `/data`, `/settings`, `/about` and `/import/history` read 16px, the
history card's `::after` edge with it; the stat card inside an insight
card read 12px, and the sign-in card 24px in the four palettes. Not read:
375 and 1440px, dark on most pages, the household set-up card and the
not-loaded note, the lock card and the import wizard's summary card.

Read on 2026-12-23, out of view, on the tree at `88970142`: the same
cards at 375 and at 1440px in light and at 1024px in dark, 16px each,
`.mobile-list` with them at 375px and the stat card inside an insight
card 12px; the sign-in card 24px at 375 and 1440px in light and in dark;
the two household set-up cards, the lock card and the wizard's four
summary cards 16px, and the review's row panel 12px. The lock card and
the summary cards declared `--radius-lg` then, which is the token's
value today, and not `--radius-card`; both take the token since
`eca38897` (see the departures above). Not read: the not-loaded note,
and any of it with the pane in view.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms: the same cards at 375 and at 1440px in light and at
1024px in dark, 16px each, `.mobile-list` with them at 375px and the stat
card inside an insight card 12px; the sign-in card 24px in the four
palettes at 1024px; the two household set-up cards 16px; the lock card
16px on its four corners, 360px wide at 1024px and 327px at 375px, its
stylesheet declaring `--radius-card`; and the wizard's summary cards,
three of them, 16px under a rule that names `--radius-card`. Not read:
the not-loaded note, and the two high-contrast palettes at these widths.

## Known gaps

- **Reports' cards are as round as the card they stand in.** The chart,
  table, forecast and breakdown cards sit inside `.reports-tabs`, itself a
  card, and all draw 16px. The tab container is a `div`, so the stat
  card's `:host-context(.mat-mdc-card)` rule does not see it either, and
  Reports' stat cards draw 16px inside it.
- **`.mobile-list` is in no list of the spec.** It declares the token; no
  case holds it there.
  Read on 2026-12-23, out of view: 16px on its four corners on
  `/transactions` at 375px, in journey 197's further reading. It is
  still in no list of the spec.
  Read in view on 2026-12-23: 16px on its four corners at 375px again.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  it is in the list of drawn cards.*
- **The spec's two lists are written by hand.** A new card's class has to
  be added to one of them to be held.
- **`.select-bar.selecting` on Transactions draws `--radius-lg`.** It is a
  bar and not a card, the same 16px, and was left.
- **The expansion panels' `!important`** was not removed. A sweep of what
  it overrides is its own work.
