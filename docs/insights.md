# Spending-pattern insights

The Insights tab (fourth tab under **Reports**) distills a user's own transaction
history into plain-language patterns, and stores one snapshot per closed month so
those patterns stack up over time.

Everything runs on the user's own data. The detectors compare a user only against
their own history, never against other users, and the wording is descriptive
rather than judgmental — "your grocery spending rose 18%", not an opinion about
whether that was wise.

The reasoning behind the detectors and the snapshot model is in
[ADR/0002](ADR/0002-insights-and-monthly-snapshots.md).

## The two layers

**Rule-based detectors** are pure functions in `src/app/core/utils/`. They are
deterministic, unit-tested, and work with no AI provider configured. This layer is
the feature.

**An optional written narrative** sits on top, gated twice (see
[Privacy](#privacy-what-leaves-the-device)). It is never required, never stored,
and the cards read correctly without it.

## Detectors

The single source of truth for thresholds is each detector's `DEFAULT_*_OPTIONS`
constant. Keep this table in sync when they change.

| Detector | File | Key thresholds | Surfaces as |
|---|---|---|---|
| Recurring / subscription creep | [`recurring-pattern.utils.ts`](../src/app/core/utils/recurring-pattern.utils.ts) | 3 occurrences detected / 2 declared; Dice similarity ≥ `0.70`; amount within `15%` of the cluster median; ≥ `70%` of gaps near the median | `recurringPortfolio`, `recurringItem`, plus the recurring list |
| Category trends | [`category-trend.utils.ts`](../src/app/core/utils/category-trend.utils.ts) | ≥ 3 whole months; ≥ 3 active months; ≥ `2%` window share; \|relative slope\| ≥ `0.08` | `categoryTrend` |
| Habit rhythms | [`habit-rhythm.utils.ts`](../src/app/core/utils/habit-rhythm.utils.ts) | ≥ 20 transactions; lean beyond `20%`; month-end ratio ≥ `1.30` with ≥ 6 tail samples; payday ratio ≥ `1.25` with ≥ 5 samples | `habitWeekdayWeekend`, `habitMonthEnd`, `habitPayday` |
| Small-amount drip | [`small-drip.utils.ts`](../src/app/core/utils/small-drip.utils.ts) | threshold = p25 of the window; ≥ 20 transactions **and** ≥ `8%` of spending | `smallDrip` |

Anomaly detection and one-period category deltas already existed in
[`spending-insight.utils.ts`](../src/app/core/utils/spending-insight.utils.ts) and
are left untouched — `RagContextService` and `InsightChipsService` both build on
them.

### Decisions worth not re-litigating

**Recurring detection splits declared from detected.** Occurrences carrying a
`recurringId` were materialised from a rule the user configured, so the detector
only *measures* their cadence; everything else is clustered by merchant
similarity. Merging the two would present the user's own configuration back to
them as a discovery. `isRecurring` is not the discriminator — it is a plain
boolean a user can tick on a one-off, so it only contributes
`userFlaggedCount`.

That split stops one *transaction* being counted twice, which is necessary but
not sufficient. Converting a detected group into a rule never relabels the
charges behind it, so one *subscription* can surface as two groups — a declared
one built by the new rule and a detected one built by its own history. The
active rules are therefore an input to the computation: a covered detected group
is dropped inside `computeRecurringGroups`, before any figure is taken, so the
portfolio card, the notable-item cards, the snapshot comparison, the narrative
and the list all read one filtered set
([ADR 0042](ADR/0042-a-derived-figure-agrees-with-the-set-that-produced-it.md)).
The rule set is part of the computation's cache key for the same reason — over
only the fields coverage reads, so a catch-up posting does not evict it.

**Merchant normalisation keeps every letter and digit in any script.** The
`[^a-z0-9]` strip in `duplicate-detection.service.ts` reduces a Japanese
description to an empty string, which would collapse every CJK merchant into one
cluster. Similarity is Sørensen–Dice over *character* bigrams, which works where
whitespace tokenisation cannot. There is a regression test for this.

**Habit rhythms compare per-day averages, never totals.** A month holds roughly 22
weekdays to 8 weekend days, and 26 non-tail days to 5 month-end days. Comparing
totals would tell essentially every user that they "spend more on weekdays" and
have no month-end spike — two confidently wrong sentences. The calendar day counts
are part of the returned shape rather than derived in a template, so they cannot
be quietly forgotten.

**The drip threshold cannot be absolute, and its count cannot be the signal.** No
fixed amount means "small" for both a JPY and a USD user, so "small" is the 25th
percentile of the user's own window. That bucket holds a quarter of the
transactions by construction, so gating on count would hand every user the same
card; the gate is the bucket's *share of value*.

**A trailing window excludes an incomplete final month.** A partial current month
drags every trend downward and would produce "your groceries are falling 40%" on
the third of the month.

## Determinism

A snapshot has to be reproducible from the same transactions months later, so:

- no detector reads the clock — every temporal bound arrives as a parameter;
- day arithmetic normalises to UTC midnight before subtracting, or a DST
  transition turns a monthly cadence into 29.96 days;
- every sort carries an explicit tiebreaker, because Firestore returns rows
  date-descending with frequent ties;
- money and ratios are rounded at the output boundary;
- ordering uses code-unit comparison, not `localeCompare`, whose collation depends
  on the runtime's ICU data.

Each detector has a shuffled-input test asserting byte-identical output.

The same rules hold for the category lists beyond the detectors:

- the category changes behind the AI summary and the Transactions page's
  new-category chip;
- a search's top categories;
- the Reports page's Categories tab.

Each ranks figures rounded to the cent, larger first, and breaks an exact
tie by category id through `compareIds`. The unusual amounts behind the
summary and the chips hold one row's amount each, and break a tie by the
row's id. Of the lists the AI summary reads, the top expenses alone keep
arrival order on a tie, because a tie there only decides which of two equal
rows is named
([ADR 0176](ADR/0176-every-category-list-breaks-a-tie-by-id-over-cent-rounded-totals.md)).

## Snapshots

One document per closed month at `users/{uid}/insightSnapshots/{yyyy-MM}`, written
by [`InsightSnapshotService`](../src/app/core/services/insight-snapshot.service.ts)
from the same pure functions the live tab uses. Model in
[`insight-snapshot.model.ts`](../src/app/models/insight-snapshot.model.ts).

- **Generation** is triggered from the dashboard's `ngOnInit` and again from the
  Insights tab, sharing one in-flight promise. Not from an app initializer:
  `onAuthStateChanged` resolves asynchronously, so at bootstrap there is no uid to
  build a path from.
- **Empty months are skipped**, and a fresh install backfills at most 12 months.
- **A snapshot looks back from its own month**, not from today.
- **Cards are frozen as computed**, so a past month renders without re-running any
  detector. That is what keeps old history readable as the detectors evolve.
- **Regeneration** is an explicit, confirmed user action that advances `revision`,
  so a rewrite is recorded rather than history being silently amended.
- **A restore never advances `revision`.** It writes the backup's own, and only
  when the stored month is behind it — a month regenerated since the backup was
  taken keeps its newer version, and a month already at that revision is left
  alone rather than reported as a failure. See
  [backup-restore.md](backup-restore.md).

### The month chips

The tab lists each stored month as a chip in a labelled group
(`insights.timelineLabel`), and a chip opens that month's frozen cards; the
same chip again goes back to the live tab. **The chosen chip leads with a
tick**, a `mat-icon` *check* before its month, so the choice does not rest on
its fill alone: the tick is hidden from assistive technology, the chip's name
stays the month as it is when not chosen, and `aria-pressed` still says the
state. Only the chosen chip holds one, and none does while no month is
chosen. The tick is sized by the type scale (`--text-base` in a `1em` box)
and stands in the chip's text colour on its fill. **Every chip is at least
40px tall** (`min-height: 40px`, `display: inline-flex`, centred, a 4px gap
before the month), and the row wraps as it did ([ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md);
[accessibility.md](accessibility.md#a-state-shows-without-its-colour)).

`snapshot-timeline.component.spec.ts` holds one hidden tick before the
chosen month and none on the others or with no month chosen, the chip's
name, the tick and `aria-pressed` moving together, a 40px chip at the
default text size and at Extra large with the tick following the text, the
row wrapping in a 280px host, and the tick at 3:1 or more on the chosen
chip's fill in the four palettes; `state-cues.forced-colors.spec.ts` holds
the tick in forced colours.

### Generation waits for a loaded profile, and asks the server what exists

Beyond a signed-in `userId`, generation also returns early while
`authService.isLoading()` or `authService.profileDegraded()` is true. A boot
running on the in-memory fallback profile (see [docs/auth.md](auth.md))
cannot read its own snapshots, so it defers rather than writing a month the
rules will refuse the moment the real profile lands — the account gets its
backfill at the next open the profile loads cleanly.

**The rows a month is frozen from come from the server too.** Both reads in
`buildAndWrite` — the month being frozen, and the longer window its facts look
back over — go through `TransactionService.getTransactionsInRangeFromServer`,
never a live listener's first emission, because a frozen total is the one
figure here that is never re-derived; the registry entry is in
[docs/one-shot-reads.md](one-shot-reads.md#the-rows-a-snapshot-is-frozen-from-427).

Deciding *which* months are missing is also answered by a server read
(`getCollectionFromServer`), never by `watch()`'s listener: under the
persistent local cache, a listener's first emission is whatever this device
last cached, which can lag another device's writes and make an
already-written month look missing. Reissuing that month would be refused
outright — see [docs/one-shot-reads.md](one-shot-reads.md#the-snapshot-generators-missing-month-check-426)
for the full account of why a cache-served guess is not enough here.

### Generation requires connectivity — a deliberate deviation from #117

The issue suggests generation can read the local Firestore cache. It cannot
safely: a partially warm cache yields an under-counted month, and there is nothing
to detect that against, because `countDocuments` is server-only. Freezing a wrong
month that then looks authoritative is worse than deferring it to the next online
open. *Reading* past snapshots stays fully offline, which is the more valuable half.

### Versions

| Constant | Bump when | Effect on a stored document |
|---|---|---|
| `INSIGHT_DETECTOR_VERSION` | any detector's output for identical input can differ | Informational. A gap shows as a quiet footnote with a regenerate action. |
| `INSIGHT_SNAPSHOT_SCHEMA_VERSION` | the document shape changes | A reader refuses a document whose schema is newer than it understands. |

**A detector-version gap is not staleness.** "Your data changed since this
snapshot" and "our code changed" are different statements. The thresholds above are
first guesses that will be tuned, and lighting up every stored month the first
time one moves would alarm the user about something they did not do.

### Staleness

Computed, never stored — storing it would mean writing to a frozen document. The
fingerprint covers the month's transactions **plus the time zone and base
currency**, because either of those changes every number in the document without
changing a single transaction. Resolved lazily, only for the month the user opens.

### Firestore constraints, as verified against the emulator

These were established by
[`insight-snapshot.service.smoke.spec.ts`](../src/app/core/services/insight-snapshot.service.smoke.spec.ts)
rather than assumed, and two of them contradict what looked obvious:

- `undefined` **is** rejected, and the SDK throws **synchronously** from
  `setDoc` rather than returning a rejected promise. Optional fields must be
  omitted via conditional spread, never assigned `undefined`.
- Nested arrays **are** rejected, likewise synchronously. A per-category month
  series is therefore `{categoryId, values}[]`, never `number[][]`.
- **`NaN` is accepted.** Firestore stores it as a valid double. Nothing at the
  storage layer protects a snapshot from a `0/0` ratio, so `finiteOrNull` in the
  aggregation helpers is the only guard and has to be applied upstream. A stored
  `NaN` would render as "NaN" and poison every comparison drawn from that month.
- A written `Date` comes back as a `Timestamp`, so ISO strings stay strings only
  because they are stored as strings.

`findSerializationIssues` in
[`firestore-value.utils.ts`](../src/app/core/utils/firestore-value.utils.ts) turns
all of that into an assertion a spec can make before anything touches the network.

## The card contract

One shape covers every detector; see `InsightCard` in the model.

- **Money lives in `metrics` as raw numbers, never in `params`.** A formatted
  amount would freeze both a locale and a base currency into a record that may be
  read years later.
- **Category names and cadence words are not stored either** — the card carries
  ids and enum values, and the renderer resolves them.
- **A recurring payment's card carries its `merchant`**, the one string on a
  card that a person typed: the detector's label for the group, which is the
  most recent occurrence's description, trimmed. It is left out for a blank
  label, by a conditional spread, and absent from a card stored before the
  field existed. The snapshot's recurring facts already stored each group's
  label; the card now carries it as well, so two payments of one category
  and amount read apart
  ([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).
- **A frozen month renders in its own `fingerprint.baseCurrency`**, not today's.
- **`InsightCardComponent` falls back to a generic rendering for an unknown
  `kind`**, because a document written by a newer build can name one this version
  has never heard of.

### A card's heading says what it is about

A card's `h2` is `InsightCardComponent.heading`: the card's title, joined
through `insights.titleWithDetail` to its `itemDetail`, what tells it from
another card of its kind, when it has one. The join is *{{title}}:
{{detail}}* in en and takes a full-width colon in ja and tc.

| Card | Its detail | Its heading, in en |
|---|---|---|
| A category trend | its one category | *Falling: Groceries* |
| A recurring payment with a merchant | merchant, category and figure a month (`insights.recurringItemDetailWithMerchant`) | *A new recurring payment: Reelhouse, Subscriptions, USD 9.99 per month* |
| A recurring payment with none, stored before cards carried one or with a blank description | category and figure a month (`insights.recurringItemDetail`) | *A new recurring payment: Subscriptions, USD 9.99 per month* |
| Small purchases in one category | that category | *Small purchases add up: {category}* |
| The recurring portfolio | none, whatever its categories: it stands for every payment | *Recurring payments* |
| A habit, or small purchases over several categories | none: the only card of its kind on the tab | its title |

The card's action names take the same title and detail apart, in a sentence
of their own, *View transactions: {{name}} ({{detail}})*
([accessibility.md](accessibility.md#accessible-names-come-from-the-catalog)).
The recurring list under the cards is titled *All recurring payments*
(`insights.recurringListTitle`; *すべての定期的な支払い*, *所有定期支出*),
so it does not share the portfolio card's *Recurring payments*. Neither key
is one a stored card points at. `insights-tab.component.spec.ts`, *reads
every h2 on the tab in words of its own*, draws the portfolio card, two new
payments of one category and amount, two falling trends and the list
together and reads six different headings in en, ja and tc; two declared
rules of one description, category and amount would still head their cards
alike
([ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).

Neither `INSIGHT_DETECTOR_VERSION` nor `INSIGHT_SNAPSHOT_SCHEMA_VERSION`
moved for the merchant: the field is optional, no detector's output
changed, and a card without it renders as it did.

### i18n keys referenced by a stored card are permanent

`TranslationService.t()` returns the key itself on a miss and there is **no
English fallback**, so a key a stored card points at may be deprecated but never
deleted.

Card keys are consumed through a dynamic `card.titleKey | translate`, which
`scripts/check-i18n.mjs` explicitly skips. `INSIGHT_CARD_KEYS` in
[`insight-card.utils.ts`](../src/app/core/utils/insight-card.utils.ts) lists every
key any detector can emit, and its spec asserts each resolves in en, ja and tc.
That assertion is the only thing standing between a typo and a raw key rendered to
a user. The staleness reason keys have the same treatment in the timeline spec.

### Drill-down honesty

A card advertises a filter only when that filter genuinely selects the
transactions the number came from.

| Mode | Used by | Why |
|---|---|---|
| `filters` | `categoryTrend`, `smallDrip` when every window expense shares the base currency | Exactly expressible; the user gets the full Transactions toolbox |
| `inline` | recurring groups, `habitMonthEnd`, `habitPayday`, unsafe `smallDrip` | A fuzzy cluster's members have different descriptions by construction, and there is no id-list filter |
| `none` | `recurringPortfolio`, any archived card | No single underlying list, or the ids were deliberately never stored |

`habitWeekdayWeekend` opens the whole window and states its count honestly,
because there is no day-of-week filter. One card whose "based on 47 transactions"
opens a list of 180 would discredit every other card on the screen.

The amount filter compares raw native amounts while a threshold is in base
currency, so narrowing by amount is only honest when the two agree — the
`filterSafe` flag.

## The recurring list's row

Under the cards, `RecurringListComponent` lists every recurring group the
summary carries, *All recurring payments*: the ones a rule declares under
*Set up by you*, and the ones the detector found under *Found in your
history*. A row is the category's chip, the group's name over its details
(the cadence, the count of payments, and *went up* where the price rose),
and its figure a month
([ADR 0240](ADR/0240-a-recurring-rows-text-opens-its-payments.md)).

- **The row's text opens its payments.** Where a row has payments to show
  (`canExpand`: the list is live and the group has drill-down ids), its
  name and details are one native button, `button.row-text`, with
  `aria-expanded`. A click, Enter or Space opens the group's payments in
  place under the row, one row at a time, and the same press closes them.
  The button carries no `aria-label`: its name is the words it shows,
  *Rent monthly · 4 payments* (*Rent 毎月 · 4回の支払い*, *Rent 每月 · 4
  次支付*), and its state says whether it is open. It is never under 40px
  tall, looks like the text it holds, takes the app's own focus outline,
  and is tinted `--surface-muted` under a pointer.
- **A chevron stands at the start of the name's line**, inside the button
  and before the name: a decorative glyph, `expand_more` closed and
  `expand_less` open, 1.25 times the name's size. It is inline and takes
  1.5em of the name's first line, so a first word that does not fit beside
  it goes whole to the next line.
- ***Track as recurring* stays on a detected row** of the live list, a
  glyph button named for its group
  ([recurring.md](recurring.md#from-detection-to-a-rule)). It shares the
  amount's line, and the opener comes before it in the Tab order. A
  declared row has no button beside its amount.
- **A group with nothing to show keeps a plain block.** A frozen
  snapshot's row, which keeps no transaction ids, and a live group with no
  ids have no button, no state and no chevron: the name starts at the
  block's edge, and on a frozen snapshot nothing converts either.

The row is a container, `recurring-row`. Under 400px of its own width the
name stands beside its chip and the amount and *Track as recurring* on a
line below; from 400px everything is on one line. With one button on the
amount's line, a 176px row leaves the amount 124px, and an amount wider
than that still sends *Track as recurring* to a third line
([ui-overflow.md](ui-overflow.md#g6--a-trailing-control-group-travels-as-one-flex-item)).
A reading of 2026-12-28 in a browser found the row 192px in a 320px
window and met no third line for figures up to 127px wide at text size
1.3; there the room is about 140px, and the row was left as it is
([ADR 0303](ADR/0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md),
[e2e.md](e2e.md#240-the-phone-headers-pointer-and-padding-and-the-recurring-row)).

The row once ended in a second button, a chevron named *Show transactions
for {name}*. It is gone with its key, `insights.showTransactionsFor`; the
insight card's own `insights.showTransactionsNamed` is untouched.
`recurring-list.component.spec.ts`, *RecurringListComponent, through its
own template*, holds the row: *opens a row in place and closes it again by
a click, by Enter and by Space on its text, the same button each time*,
*sets a group with no payments to show in a plain block, with no button to
open it and no chevron*, *leaves a frozen snapshot row no button at all:
its text is a plain block and nothing converts*, the names in en, ja and
tc, and, under *a row with payments to show*, *holds one button besides
Track as recurring: its name and details, with the chip and the amount
outside it* and *keeps the chevron out of the name: a decorative glyph set
before the label, whose text is the name alone*.

## When the tab's read stops

The tab, *Spending Patterns* in the strip, reads its window through
`InsightsService`, which the tab provides. A window read that has answered
keeps the patterns it showed whatever stops it later, as the dashboard's
period reads do. A shutdown (`aborted`) or a refusal arrives at the
service and is let go without a word. Any other failure never arrives:
the read is held open by `StaleReadsService`, and the shell's line says
that some of what is shown may be out of date, with **Refresh**
([page-states.md](page-states.md#stale)). Only a read that never answered
fails the tab. Before, a shutdown traded the patterns for *Could not load
your insights*, whose *Try again* opened a read on the shut client that
never answers, and any other late failure failed the tab though it had
answered. `insights.service.spec.ts` holds both: *keeps the patterns it
showed when its window read stops on a shutdown or a refusal, and fails
only a read that never answered* and *keeps the patterns of a read that
answered whatever error then reaches it, a late failure being held under
the stale mark*
([ADR 0204](ADR/0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md),
[ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)).

**The failed state.** A failed tab draws the shared `app-load-failed`
([page-states.md](page-states.md#failed)) with the tab's own words: the
sentence `insights.errorTitle`, *Could not load your insights*, in an
alert, and a button reading `insights.retry`, *Try again*, which calls
`retry()`: the tab's own read is opened again, and with it every other read
of the app that stopped
([page-states.md](page-states.md#retry-and-refresh-open-the-same-reads)).
The template holds one `app-load-failed` for this state and
the two a shutdown gives it, below, so the button is the same one through
the change. It has no heading of its own; the offline, young-account and
empty-archive states beside it are still empty states with one.

**After the client has shut down, a load fails at once and the tab offers
a reload (#594).** A listener opened on a client whose storage was cleared
neither answers nor fails, so a period change, the banner's refresh or
*Try again* used to leave the tab on *Looking for patterns…* until the page
was reloaded. `FirestoreService.clientGone` is true once the client is
known gone, and the service reads it:

- `load` and `refresh` with the client gone open no listener. They let go
  of the one a load before the shutdown left open, clear the window's rows
  and the computed state, lower `isLoading` and set `hasFailed`.
- `needsReload` is a computed: the tab has failed and the client is gone.
  A tab that loaded before the shutdown and is asked for nothing new keeps
  its cards and `needsReload` stays false.
- With `needsReload` true the tab draws `insights.clientGoneTitle`, *This
  page lost its connection to your data. Reload to carry on.*, with
  *Reload page*. The button and its words are `app-load-failed`'s own on a
  gone client, `common.reloadPage`, and the press goes through
  `ClientGoneService.reload()` to `PAGE_RELOAD`
  (`core/services/page-reload.ts`), over the label the tab passes. Focus on
  *Try again* as the client goes stays on the button, now *Reload page*.
- On a device that token is null, the app having no page to reload. The tab
  then draws `insights.clientGoneReopen`, *This page lost its connection to
  your data. Close the app and open it again.*, with no button: it passes
  `showAction` false, since the message already says what the component
  would add. Focus on *Try again* as the client goes is handed to that
  sentence. An ordinary failure there still offers *Try again*.
- **The banner's refresh, over cards that loaded before the shutdown,**
  reloads too (#638). A refresh there would open nothing and clear the
  cards, so once `ClientGoneService.gone` is true the banner's button is
  an icon button named *Reload page* (`common.reloadPage`) that reloads,
  and on a device it is not drawn; the cards stay either way. These are two
  buttons, so focus on the refresh as the client goes is handed to the
  reload, or on a device to the banner's sentence, which takes
  `tabindex="-1"` only then; focus anywhere else, or nowhere, is left
  (`focusInPlaceOfRefresh`,
  [ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md)).

Every other page's live read on a gone client ends at once too, at
`FirestoreService`, and every failed state in the app now offers *Reload
page* there as this tab does
([page-states.md](page-states.md#a-client-that-shut-down),
[ADR 0251](ADR/0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md)).
`insights.service.spec.ts`, *a load after the client shut down*, and
`insights-tab.component.spec.ts`, *when the window could not be read*, hold
it, in en, ja and tc, the banner's cases among them (*turns the banner's
refresh into a reload on a tab that had loaded before the shutdown, since a
refresh would only clear its cards* and, on a device, *draws no button in
the banner of a tab that had loaded before the shutdown, and keeps its
cards*), and *when the client goes under a focused control* holds where
focus goes; journey 143 in [e2e.md](e2e.md) reads the tab after a real
shutdown
([ADR 0214](ADR/0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)).

## The insight chips on the transactions page

The chips above the transactions list come from `InsightChipsService`, not
from the detectors above: one live read, `getExpensesInRange` over the six
months before this one and this one, and the anomaly and one-period delta
helpers of `spending-insight.utils.ts` over its rows. Last month's totals per
category, which a new-category chip needs, are folded from that read
(`periodCategoryTotals`), so the chips hold one listener, not two, and
`TransactionService.getPeriodCategoryTotals` has the dashboard as its only
reader.

- **A row whose delete waits is left out.** The page hands the chips
  `periodTotals.exclude()`, the set its totals' fold leaves out
  ([period-totals.md](period-totals.md#a-row-whose-delete-waits)), and the
  chips are a `computed` over the rows read less those ids: a waiting row
  leaves every chip, last month's totals included, at once and with no read,
  and comes back on Undo the same way
  ([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
- **A read that stops after answering keeps the chips.** One that ends on a
  shutdown (`aborted`, as when the site's storage is cleared under the open
  page) or a refusal (the sign-in it was opened under has ended) keeps what
  it answered, as the dashboard's period reads do. Any other failure after
  the answer is held under the stale mark and keeps them too; a failure
  before the answer leaves no chips
  ([ADR 0204](ADR/0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md),
  [ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)).

`insight-chips.service.spec.ts` holds both: *leaves out the rows the page
hides while their delete waits, and counts them again on Undo*, *folds last
month from the six months it reads, with no live read of last month of its
own*, *keeps the chips it found when its read stops on a shutdown or a
refusal*, *finds no chips, and stops loading, when its read stops on a
shutdown or a refusal before it answered*, *keeps the chips of a read that
answered whatever error then reaches it, a late failure being held under
the stale mark* and *finds no chips, and stops loading, when its read fails
before it answered*; and *folds last month from the
six months the chips read to the totals its own live read answers, at each
bound and for each kind of row* holds the fold to the totals that
`getPeriodCategoryTotals`, the read it replaced, answers for the same month.

## Privacy: what leaves the device

The rule-based layer sends nothing anywhere. The narrative is gated on **both** a
configured provider and `effectiveRagLevel(prefs) !== 'off'`: detector output is
grounding data, and the RAG level is the control the user already has over how
much of their financial data reaches a provider.

What is sent, as an explicit allowlist built in
[`insight-narrative.component.ts`](../src/app/features/reports/insights/insight-narrative/insight-narrative.component.ts):
window months, base currency, totals, recurring counts and monthly equivalent,
trend directions and shares, the drip summary, rhythm flags, and category names
resolved locally. At the deep tier, per-month series as well.

Never sent: transaction ids, descriptions, notes, receipt URLs, locations, or
individual transaction dates. `generatePatternNarrative` takes a pre-built string
precisely so no parameter *could* carry any of those. Its spec asserts the outgoing
context contains none of them.

Prose is never stored. Model output cannot be regenerated identically, and storing
it would make the snapshot feature's "identical when regenerated" criterion
impossible to assert.

### The weekly recap borrows this prompt

The dashboard's weekly recap writes up its week through the same
`patternNarrative` prompt, under the same two gates: a configured provider,
and `effectiveRagLevel(prefs) !== 'off'`. Its context follows the same
allowlist rule — the week's dates, the base currency, the totals and counts,
the change against the week before, and the leading categories by locally
resolved name. Nothing a person typed, no transaction id, no individual date,
and deliberately not the live budget and bill lines the card also shows.

The one difference is the cache. The recap's paragraph is generated **once per
week per device** and kept in `localStorage`, keyed on the week, a hash of the
context, the locale and the answering provider — so a figure that moves is a
new key rather than a stale hit, and the card is not paying for a rewrite
every time a live line changes. Closing the gate blanks the paragraph on
screen; the cached entry is left standing rather than cleared.
[weekly-recap.md](weekly-recap.md) is the rest of that feature.

## Adding a detector

1. Write a pure function in `src/app/core/utils/`, taking `toBase` and a window,
   reading no clock, with a `DEFAULT_*_OPTIONS` constant for its thresholds.
2. Add a co-located spec, including a shuffled-input case and each gate boundary.
3. Extend `InsightFacts` and `computeInsightFacts`, stripping any transaction-id
   list out of the persisted shape.
4. Add a `kind` and a card in `buildInsightCards`, choosing a drill-down mode by
   the rule above.
5. Add the title and body keys to `INSIGHT_CARD_KEYS` **and** to all three locale
   files.
6. Bump `INSIGHT_DETECTOR_VERSION`, and update the table above.

## What not to put in a snapshot

- **Anything a person typed** — descriptions, notes, merchant strings. Aggregates
  and detector output only. The one exception is a recurring group's label,
  the description its most recent occurrence carries, which the recurring
  facts store and a recurring payment's card repeats as `merchant` (*The
  card contract*). It stays on the device and in the account: the narrative's
  allowlist is built from the facts and names no label.
- **Transaction ids.** Those rows may not exist when an old snapshot is opened.
- **Model prose.** See above.
- **Formatted money or translated text.** Both freeze a locale into a permanent
  record.
- **A staleness flag.** It is derived; storing it would mean writing to a document
  that is supposed to be frozen.
