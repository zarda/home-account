# Period totals: the transactions header's money figures

The Transactions header shows what the active filter set **cost** and what it
**netted** — figures that are either exact or absent, never approximate. They
come from `PeriodTotalsService` sweeping the *whole* filtered set page by
page, not from the rows on screen: the visible list is a trimmed sliding
window, and a sum over it would shrink while scrolling toward more spending.
The window's cap is 100 rows shown: under a filter that runs on the device
it holds every fetched row between the first and the last it shows
([ADR 0320](ADR/0320-the-windows-cap-counts-the-rows-the-list-shows-the-date-header-never-reads-none-and-a-rows-maps-link-is-a-24px-target.md)).
The reasoning and the rejected alternatives are in
[ADR 0061](ADR/0061-a-period-total-is-swept-exact-or-shown-absent.md).

## Which figures render

| Active type filter | Figures | Labels |
|---|---|---|
| none | Spent and Net | `common.totalExpenses`, `common.netBalance` |
| `expense` | Spent only | `common.totalExpenses` |
| `income` | Income only | `common.totalIncome` |

Net under an expense filter is identically minus Spent, and Spent under an
income filter is a zero over salary rows — the redundant figure is dropped
rather than explained. `common.balance` is deliberately not used: its 残高 /
餘額 reads as an account balance, which a negative period figure would turn
into an apparent overdraft.

A net that would round to zero at the base currency's display precision is
snapped unsigned first (`snapDisplayZero`), so JPY −0.4 renders as ¥0, not
−¥0. Rendered values pass through `pinLeadingMinus`, which welds a WORD
JOINER after a leading minus so a wrapped negative amount cannot strand its
sign on its own line.

At 600px and wider the figures sit in the page-header actions area, label over
value, before the add FAB. Every state but hidden renders inside one
`.period-totals-slot`, the single flex item beside the FAB, which gives way
before the button does. The figures and the FAB are behind the same viewport
gate, `injectIsMobileViewport()` over `APP_BREAKPOINTS.mobile`. That is the
query the bottom nav binds to as well, so the figures and the add affordance
are each in exactly one place at every width. The user-agent gate this
replaced put the FAB and the bottom-nav "+" on different questions and left a
phone in landscape with neither. Below 600px there is no header actions row,
so the figures ride a subtitle line under the title, prefixed with the range
they describe via `DateFormatService.formatRange`, its two dates as the
filters' From and To write them (*11/01/2026 – 11/30/2026* on *MM/DD/YYYY*)
and rendered only when the filter carries both date bounds
([ADR 0229](ADR/0229-a-numeric-date-follows-the-date-format-wherever-it-stands.md)).

**The phone's line never starts a wrapped line with a dot.** The line wraps
between its parts, never inside an amount, and each part (the range, each
figure, the placeholder, the unavailable note with its Retry, Calculate)
leads with its `·`: a 0.5em box and the 8px gap after it. The parts' start
margin, `calc(-0.5em - 8px)`, takes that room back, so the dot of whichever
part starts a line stands outside the line's box, where the line's
`clip-path: inset(-24px -6px)` cuts it, and no dot is left at a line's end.
The clip stands 6px out at either end, room for the focus outline (2px out,
3px wide under high contrast) of an action that starts or ends a line, and
24px out above and below, past the 20px at most that the actions' 40px tap
overhang reaches. `overflow-x: clip` would cut at the box itself: Chrome
applies `overflow-clip-margin` only where both axes clip, and a WebView that
knows no `clip` value, as iOS 15's does, would show every dot. At 320px the
second line read *· Net Balance* before
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
Whether an iOS 15 WebView runs the app at all is open: the native targets
deploy to 15.6, but the bundle the iOS build ships holds class static blocks,
which WebKit parses from iOS 16.4, and with no browser list the build
targets Safari 17 and up. No iOS 15 run is made until #559 settles the floor
([ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md#nothing-runs-on-ios-15-until-the-floor-is-decided)).

## What each state renders

| State | Meaning | Rendering (either placement) |
|---|---|---|
| `idle` | no reset yet (e.g. signed out) | nothing |
| `computing` | count or sweep in flight | a neutral placeholder block — never `NT$0` |
| `ready` | sweep complete; figures exact | the figures |
| `unavailable` | count or sweep failed after retries | "Totals unavailable" as visible text in the reading order, and a **Retry** button beside it |
| `over-cap` | server count exceeds 1000 | a real "Calculate totals" `<button>` |

In both placements the totals are a `role="group"` named
`transactions.totalsLabel`, *Period totals* (期間の合計, 期間總計), whatever
they show, with `tabindex="-1"`: focusable from code, and no tab stop
([ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

`NT$0` therefore always means the filtered set is genuinely empty — the
zero-count answer is exact and costs no page reads.

## Retry

`unavailable` is not the last word. **Retry** recounts in place, under the
filters already set
([ADR 0165](ADR/0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md)).
It shows `common.retry` and is named `transactions.retryTotals`, *Retry
loading totals* (合計の取得を再試行, 重試取得總計), which holds the shown word
and says what it loads again: the list's first-load Retry on the same page
shows the same word and is named `transactions.retryList`, *Retry loading
transactions*
([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)).
On desktop it is a `mat-button` beside the note. On the phone it is a
button in the subtitle line, drawn as a link like *Calculate totals*.

`PeriodTotalsService.retry()` runs the same recount a mutation's `refresh()`
runs:

- it resolves false and reads nothing unless the status is `unavailable`;
- it keeps an over-cap consent already given, so Calculate, then a failed
  refresh, then Retry sweeps rather than asking again;
- it resolves true once its recount settles, whether ready, over-cap or
  unavailable again, and false when a newer reset, refresh or calculate has
  superseded it.

The press goes through `StaleReadsService.reopenStopped`, so it opens every
other read of the app that stopped as well, save a page of the list that
failed at an edge, which its own *Retry* opens. A press of *Refresh* or of
another *Retry* recounts totals that stand unavailable; that recount is not
announced by itself and moves no focus. Where the same press opened the
list's failed first load, the result's one announcement waits for the
recount and speaks its totals with the count of rows
([page-states.md](page-states.md#retry-and-refresh-open-the-same-reads)).

`calculate()` answers the same way: true once its sweep settles, ready or
unavailable, and false when something newer has superseded it. A caller
reads `status` for which.

**Focus through a Retry or a Calculate.** The pressed button leaves with the
state it sat in. `onRetryTotals()` and `onCalculateTotals()` share one path,
`TransactionsComponent.followTotals()`:

1. It reads whether focus stands in the totals, before the sweep opens.
2. If it does, focus goes to the totals' group, `.period-totals-slot` on
   desktop or `.period-totals-line` on the phone, and stands there while the
   sweep is out.
3. Once the sweep settles it announces the settled line (see the contract
   below), so one that fails says *Totals unavailable*, each time.
4. If it settled unavailable, focus goes from the group to the Retry now
   drawn. Otherwise it stays on the group.

A press that held no focus in the totals, as a click in a browser that does
not focus the button it presses, moves none at any step. A viewer who went
elsewhere while the sweep was out stays where they went. A superseded sweep,
or a page left before it settles, says and moves nothing more. Each move
goes through the app's one `focusWhenRendered` with `onlyIfDropped`, so an
Enter or Space held through it presses nothing on the line until the key
comes up
([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md),
[ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)).

**When the client shuts down under a focused Retry,** focus goes to the
*Reload page* that takes its place, or in the native app, where there is no
button, to the group. Focus anywhere else is left
(`focusInPlaceOfRetryTotals`,
[page-states.md](page-states.md#a-client-that-shut-down),
[ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md)).

**The phone's two links are words in the line.** Their box is the text's,
about 21px tall, and each reaches the 40px tap floor through an `::after`
overhang without growing the line, the transaction list's idiom
([ui-overflow.md](ui-overflow.md)).

## How the sweep works

1. `reset(filters)` (from `onFiltersChanged`) runs the service's **own**
   `countDocuments` over `buildTransactionWhere(filters)`. The window's
   `totalCount()` is not consulted: it is stale between a reset and its
   aggregation resolving, and its `null` means the count *failed*, not zero.
2. Count 0 → `ready` with exact zeros, no reads. Count ≤ 1000 → sweep. Count
   over the cap → `over-cap` until the user clicks Calculate; that consent
   survives mutation refreshes and dies with new filters.
3. The sweep awaits `CurrencyService.ensureRatesLoaded()` before reading
   anything — `getExchangeRate` answers 1 for every pair before the table
   loads — then pages `FirestoreService.getPage` at 200 rows per page,
   `orderBy('date', 'desc')` regardless of the list's sort. Sums are
   order-independent, and the fixed direction keeps the sweep on the same
   composite indexes the list already requires: `indexes:check` covers it
   with no new entries.
4. Transient page failures retry three times with backoff;
   `failed-precondition` (a missing index — a deploy defect) never retries.
   Every async step checks a generation counter and discards itself when a
   newer reset, refresh, or calculate has superseded it.
5. The fold: the rows of the `exclude` set out first
   ([below](#a-row-whose-delete-waits)), then
   `applyClientTransactionFilters` **once over the rest of the swept set**
   (the fuzzy search fallback fires on an empty array — applied per page it
   would sum rows no view shows), then `sumByType` through
   `CurrencyService.amountInBase` — the dashboard's own fold, so the two
   surfaces agree to the cent by construction.

## A row whose delete waits

A transaction deleted from the list is not deleted at once: the row leaves
the screen, a notice offers **Undo** for the window the account chose (ten
seconds unless Settings says 30 seconds, 2 minutes or until the page is
left), and only when that window ends does the delete run
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md),
[ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
The server still holds the row through the window, so a sweep would still
count it. `PeriodTotalsService.exclude`, a set of row ids, is what the fold
leaves out. The transactions page writes it from its own map of hidden rows
on every change to that map, so:

- **a confirmed delete** takes the row out of the figures at once, by a
  refold, at zero reads;
- **Undo**, or a delete that fails, puts it back the same way;
- **the delete made real** is a mutation like any other, a recount and a
  resweep. The page stamps the row with the number of the newest count read
  started (`countReadsStarted()`), and lets the id go only once a count read
  started after that has landed and the loaded window no longer holds the
  row, since a refresh can fail without a word; its leaving the set refolds
  again;
- **leaving the page** clears the set with the page, which provides the
  service.

The set outlives every reset and refresh, and an id no swept row carries
changes nothing. The header's count takes off the hidden rows that the
filters of the count it shows hold, while their delete waits or when that
count was read before the delete settled (`countBasis`, ADR 0203). A filter
holds a row by the same clauses `buildTransactionWhere` sends
(`matchesTransactionWhere`); a clause op the matcher does not read holds no
row, so a waiting row under one stays in the count and the header reads one
high, as every other tab counts it. A refold for the set is not a reset, so
it announces nothing; the notice says what happened to the row.

The same set is handed to the insight chips above the list
(`[exclude]="periodTotals.exclude()"`), so a waiting row leaves every chip
at once and comes back on Undo, with no read
([insights.md](insights.md#the-insight-chips-on-the-transactions-page)).

A delete whose page was closed or killed inside the window is kept on the
device and finished at that account's next signed-in start there. When the
row is already gone, its queued commit having landed, that start recalculates
the budget of a kept expense's category, the step the commit's own chain did
not live to run (ADR 0203).

## What refolds and what re-reads

The fold is a `computed` over the cached swept rows; the sweep is imperative.

| Change | Reaction | Firestore reads |
|---|---|---|
| exchange rates land or refresh | refold | none |
| base currency change | refold | none |
| language switch / late category load (search matches translated names) | refold | none |
| client-only filter change (amounts, tags, search) | refold — the where-key over the built server constraints is unchanged | none |
| server filter change (type, category, dates, currency, goal) | recount + resweep | 1 count + up to 5 pages |
| any transaction mutation, a waiting delete included once it is made real | recount + resweep (stale figures blank to the placeholder first) | 1 count + up to 5 pages |
| a delete confirmed from the list, its Undo, or its failure (the `exclude` set changes) | refold | none |
| list sort flip | nothing | none |

## The announcement contract

The page's existing result-count live region announces **one combined
message per reset** — count plus totals — once the sweep for that reset
settles, whichever of the two lands first. Later refolds do not re-announce.
Over-cap and unavailable announce their state in place of figures; the
explicit Calculate and a Retry each announce the line their sweep settled
on, a failed one included. All of them are current state,
which the next filter or sort change makes stale, so all are announced in
`'replace'` mode: a run of changes does not queue a backlog of
figures a later change has already replaced
([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)). Announced
amounts are words, not glyphs: no '−', no WORD JOINER — a negative value is
spoken through `transactions.negativeAmount`.

## Where the pins live

| Claim | Spec |
|---|---|
| cap, guards, rates gate, single client-filter pass, refold-vs-reread | `period-totals.service.spec.ts` |
| Retry declines unless unavailable, recounts under the same filters, keeps the consent, loses to a newer reset | `period-totals.service.spec.ts` (`describe('retry')`) |
| figure fork, signed zero, window independence, announcement contract | `transactions.component.spec.ts` |
| `calculate()` resolves true when its sweep fails and false when superseded | `period-totals.service.spec.ts` ("resolves calculate() true when its sweep fails, settling unavailable" and "resolves calculate() false when a reset supersedes its sweep, whatever the newer one settles to") |
| the group's name in en, ja and tc, and focus through a Calculate and a Retry: on the group while the sweep is out, to Retry when it fails, left where the viewer put it, and never moved for a press that held none | `transactions.component.spec.ts` (the `focus through a calculation of the totals` describes, desktop and phone) |
| focus from Retry to Reload page, or on a device to the group, when the client goes under it | `transactions.component.spec.ts` (the `Retry on unavailable totals` describes) |
| Retry in both placements: rendered, announced once, focus on the totals line or left where the viewer put it, silent when superseded; a recount that fails again says so; a page gone before it lands neither announces nor throws; a held Enter's repeats pressing nothing on the line | `transactions.component.spec.ts` (the `Retry on unavailable totals` describes, desktop and phone, and the cases after them, "cancels a held Enter's repeats on the totals line it focused" among them) |
| the phone's Retry and Calculate links reach 40px without growing the line | `transactions.component.spec.ts` ("gives the phone's … a 40 px tap target without growing the line") |
| the phone's line starts no line with a dot, at 320px in en, ja and tc, and keeps the whole focus outline and tap overhang of an action at either end | `transactions.component.spec.ts` (`describe("the phone's totals line, wrapped")`); each case brings its line inside the window before it hit-tests, and one dot case and the outline cases run again with 3000px of page above the fixture |
| the fold leaves an excluded row out at zero reads, takes it back once the set clears, and passes over an id no swept row carries | `period-totals.service.spec.ts` (`describe('exclude')`) |
| a confirmed delete leaves the list, the count and the totals at once and comes back on Undo or a failed delete; a hidden row is let go only once a count read started after its delete has landed and the window lacks it; a waiting row is counted out of a new filter that holds it beyond the first page | `transactions.component.spec.ts` (`describe('a deleted row')`, among them "does not count a settled row back in before a count read after its delete lands" and "counts a waiting row out of a new filter that holds it beyond the first page") |
| a filter holds a row exactly as the where clauses it builds, and no row under a clause op it does not read | `transaction-query.utils.spec.ts` |
| the page hands the insight chips the ids it hides | `transactions.component.spec.ts` ("hands the insight chips the rows it hides") |
| the Retry pair: the totals' Retry named by what it loads again, holding its shown word, apart from the list's | `transactions.component.spec.ts` ("names Retry by the totals it loads again, holding the word it shows, apart from the list's Retry, in ${locale}") |
| the page's `exclude` set empties once the delete's refresh lands and the window no longer holds the deleted row; the header equals the filtered server count less the waiting row after a filter change inside the window, and holds steady from confirm through the delete's refresh with the row trimmed by a scroll | `delete-undo.smoke.spec.ts` (emulators) |
| a kept expense whose row is already gone has its category's budget recalculated at the next start | `pending-delete-resume.spec.ts` ("sweeps the kept slots, drops the cached quota and recalculates the category budget when the row is already gone"), and `delete-undo.smoke.spec.ts` ("sweeps the receipts and recalculates the budget of a kept delete whose commit landed") |
| a delete whose commit landed and whose budget step failed stays deleted, says nothing, and has its category's budget recalculated at the next start | `transactions.component.spec.ts` ("stays gone when its commit landed and only its budget step failed, with no error notice, until the count its mutation starts lands"), `pending-delete.service.spec.ts`, `pending-delete-resume.spec.ts`, and `delete-undo.smoke.spec.ts` ("says nothing of a delete whose budget could not be recalculated after its commit, and takes the row out of the budget at the next start") |
| that budget is recalculated by a second client of the account, which shares only the device's record with the page | `delete-undo.smoke.spec.ts` ("finishes a landed delete from a second client of the account, another tab's on this device, which shares nothing of the page's but the record", [ADR 0312](ADR/0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md)) |
| real cursors, real rules, corrupt-snapshot repair, scroll-and-trim independence, dashboard-equal fold, a recount after a failed count | `period-totals.service.smoke.spec.ts` (emulators) |
| dashboard rounds at the shared fold boundary | `dashboard.component.spec.ts` |
| range caption follows the chosen language | `locale-format.service.spec.ts` (runs under both CI timezones) |

Related: [money-snapshots.md](money-snapshots.md) for what `amountInBase`
repairs and why; [dates.md](dates.md) for the period-window conventions the
filter bar feeds this; [emulator-blind-spots.md](emulator-blind-spots.md) for
why the index contract is checked from the files.
