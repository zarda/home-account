# 204. A read that stops ends quietly at its source and keeps what the page showed, and the server sweeps the receipts nothing names

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #557

Reference documentation lives in [../dashboard.md](../dashboard.md),
[../one-shot-reads.md](../one-shot-reads.md),
[../insights.md](../insights.md), [../household.md](../household.md),
[../receipt-quota.md](../receipt-quota.md),
[../account-deletion.md](../account-deletion.md),
[../deploy.md](../deploy.md), [../testing.md](../testing.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md),
[../performance.md](../performance.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

[0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)
gave the dashboard's five live reads an error path of their own and had the
receipt sweeps ask storage only for the slots that still held an image. It
left, under its Known gaps, thirteen other subscriptions to the same category
and goal streams with nothing to take an error, cards whose kept state the
specs read on signals rather than on the page, no emulator case for a
Firestore that shuts down under a page, and two ways a receipt object could
outlive every slot that named it. #557 gathered them. This record ends a live
read that stops in the service that opens it, so every page that holds it
sees a completion and keeps what it showed; reads the real dashboard through
a real shutdown on the emulators; keeps a read's figures through a shutdown
or a refusal once it has answered, on the dashboard and on four more reads
the first browser run met; and adds two server triggers that delete the
receipt objects a transaction's update emptied or its delete left behind.

Closes four gaps of
[0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md):
the thirteen other consumers of its streams with no error path, the missing
emulator case for the shutdown, the object an emptied slot kept after a
failed sweep, and the object of a slot refilled after a truncating removal.

Narrows one more of 0196's, what a card showed read on its signals: the page
itself is read now through a shutdown, while a refusal and every other
failure are still read on signals, and goals feed no card. Narrows
[0007](0007-transactional-receipt-edits.md)'s gap on the unreferenced
objects failed sweeps leave: an object whose slot a write empties, and every
object of a transaction deleted, now go on the server, while the uploads of
an append that never committed stay for as long as their row lives.

Corrects 0196's ground for rejecting an emulator case, that a shutdown in the
smoke run would break the app every later case shares: a case that owns its
app shuts that app's Firestore down and no other. Applies
[0161](0161-a-deleted-membership-or-household-is-swept-by-server-triggers-as-a-backstop.md):
the triggers are backstops in its shape, their storage calls injected, a
transient failure delivered again and a permanent one logged. Keeps 0007's
order, in which the app deletes an object before it empties the slot; keeps
[0094](0094-the-receipt-quota-is-recounted-from-the-bucket-it-limits.md)'s
recount, which each object a trigger deletes sets off once; and keeps
[0155](0155-journeys-that-need-two-accounts-run-against-the-emulators.md)'s
decision to leave the functions emulator out of `npm run smoke`.

## Context

**What 0196 left, as #557 restates it.**

- **The streams had no error path.** `CategoryService.loadCategories` and
  `GoalService.getGoals` ended in a `map`. `loadCategories()` was subscribed
  with nothing to take an error in nine components and with a `next` alone in
  two more, and `getGoals()` with nothing in two, so a listener that stopped
  there was rethrown by RxJS from a timer in the Angular zone and reached
  `GlobalErrorHandler`: a console error and the *Error* snackbar. `getGoals`
  left `isLoading` true on an error.
- **The cards were read on signals.** The describe *a live read that fails*
  in `dashboard.component.spec.ts` renders the page with `template: ''`, so
  for budgets, goals and categories it read the service-owned signals the
  cards bind.
- **No emulator case.** 0196 rejected one: a shutdown in the smoke run would
  break the app every later case shares. The unit cases and its two browser
  runs held the shutdown.
- **The receipt sweeps.** `removeAllReceipts`, `deleteTransaction` and
  `wipeTransactions` hand `deleteReceiptSlots` the slots that held an image
  when the row was read. `deleteReceiptSlots` is best-effort
  (`Promise.allSettled`), so a delete storage refuses leaves the object while
  `removeAllReceipts` still tombstones the slot, and no later sweep asks for a
  `''` slot again. A delete or a wipe skips a slot that was an interior `''`
  when read, which another device's truncating removal and next append can
  refill before the delete commits. 0007 left the reconciler for such objects
  to the server-side quota work; 0094's recount lists
  `users/{uid}/receipts/` and counts every object there against the quota.

**What a reading of the tree found before any of it was built.**

- **Five more subscribers** held a live read with no error path: the filters'
  saved searches (`SearchHistoryService.loadSearches`), the stored answers on
  `/search-history` and in the search dialog
  (`SearchAnswerHistoryService.loadAnswers`, twice), and the insights tab's
  snapshots (`InsightSnapshotService.watch`) and rules
  (`RecurringService.getRecurring`).
- **Three subscriptions never ended.** The recurring form dialog, the
  transaction form and the budget form each opened the categories listener
  and never closed it, so each open that loaded the categories left one more
  listener running for the rest of the session.
- **The emulators can show a shutdown.** `dashboard-layout.smoke.spec.ts`
  already rendered the real dashboard on an app of its own, and
  `auth.service.smoke.spec.ts` terminated an app its case owns. The SDK's
  `terminate` errors every open listener `aborted`, *Firestore shutting
  down*, which is what deleting the site's IndexedDB under an open page does.
- **A shutdown might change a card after all.** The previous period's read
  cleared `previousPeriodData` on any error, and with it the summary's *vs
  previous period* figures.
- **Goals feed no card.** The dashboard binds them only into
  `app-ai-summary`'s `goals` input, the material of a prompt, so for goals
  nothing on the page shows what a read kept.

## Decision

**A live read that stops ends in the service that opens it, as a
completion, and every page that holds it keeps what it showed. A read that
has answered keeps what it published through a shutdown or a refusal. The
dashboard is read through a real shutdown on the emulators. Two triggers on
`users/{uid}/transactions/{txId}` delete the receipt objects that an update
emptied or a delete left, when they were written before the event.**

### A read that stops ends at its source

`listenerStopped(owner, read)` in `core/utils/firebase-error.utils.ts` is
0196's `readStopped`, moved there and given an owner. It returns without a
word on `aborted`, Firestore shutting down, and on a refusal (`isRefused`,
`permission-denied`), which is what an open listener hears when the account
signs out under it. Anything else logs one warning, `[<owner>] The <read>
read stopped; the page keeps what it last showed:` with the error, in
0196's words.

Six service streams call it in a `catchError` that answers `EMPTY`:

| Stream | Owner, read | Also lowers | Held by |
|---|---|---|---|
| `CategoryService.loadCategories` | Categories, categories | | eleven of 0196's thirteen subscriptions, the three forms below among them; the category manager; the dashboard |
| `GoalService.getGoals` | Goals, goals | `isLoading` | the filters, the transaction form, the goals page, the dashboard |
| `SearchHistoryService.loadSearches` | SearchHistory, saved searches | | the filters |
| `SearchAnswerHistoryService.loadAnswers` | SearchAnswerHistory, saved answers | | `/search-history`, the search dialog |
| `InsightSnapshotService.watch` | InsightSnapshot, snapshots | `isLoading` | the insights tab |
| `RecurringService.getRecurring` | Recurring, recurring rules | | the insights tab, Recurring, and through `getNextOccurrences` and `getUpcomingSchedule` Forecast, the dashboard's Upcoming and the reminder sweep |

The `catchError` sits straight after the listener, before the service's own
projection: a fault in that projection is a defect, and it still reaches the
subscriber and the global handler. The signal keeps the list it last held,
so every page that reads it keeps showing it. Nothing caches a stream, so
the next call opens a new listener.

Each service spec holds it in a describe *a listener that stops*: *a
listener that fails completes quietly*, once for each of `unavailable`,
`aborted` and `permission-denied`, red before the change on the error
reaching the subscriber; *opens a fresh listener when called again after one
stopped*; and *a fault in its own projection still reaches the subscriber,
as a defect and not a stopped read*. Goals add *isLoading falls back to
false*, snapshots *isLoading falls back to false when the listener stops
before its first list*, and the rules *ends the occurrences and the upcoming
schedule read on it quietly too*.

Three pages reset their spinner in `error:`, which a completion never
reaches, and now reset it on `complete:`: the category manager (*lowers the
spinner when the read ends before its first list*), the goals page (*lowers
the spinner when the goals read ends before its first list*) and Recurring
(*lowers the spinner when the rules read ends before its first list*, and on
its real template *shows the empty state, not a spinner, when the rules read
ends before its first list*).

The dashboard's goals, categories and upcoming reads take no error callback
now; their streams end first. Budgets and recent transactions, whose
streams have no end of their own, keep `listenerStopped('Dashboard', …)` as
their callback, and *a live read that fails* holds those two. The goals
and categories cases moved to the service specs. The upcoming cases drive a
stream that completes: *leaves bill links unanswered when the upcoming read
ends before its first emission, since its empty start would answer absent
for every rule* and *answers a bill link from the window it showed when the
upcoming read ends after painting*.

### Three form reads end with their form

The recurring form dialog, the transaction form and the budget form pipe
their categories read through `takeUntilDestroyed`. The two forms also stop
skipping the read when a list is cached: each open holds a read of its own,
so its pickers follow a category another device adds while it is open, and
the read ends with the form. Each case makes the stream a `Subject` and reads
its `observed`: *closes its categories read once it is destroyed* (the
dialog), *closes the categories read it opened once it is destroyed* and
*opens and closes its own categories read when the list is already cached*
(each form). All were red first.

### A read that has answered keeps what it showed

0196 decided that a card keeps what it last showed when its read fails. The
dashboard's period reads did not: their error paths cleared the figures for
every error. Now `keepsWhatItShowed(error)`, a refusal or `aborted`, gates
the previous period's read and the baseline's read, each behind an
`answered` flag of its own: a read that answered and then stops so keeps
what it published, so the summary keeps its *vs previous period* figures and
insights the baseline it was grounded on (`c100016e`). A read that stops
before its first answer still clears them, because a period change opens a
new read without clearing them, so until it answers they belong to the
period left. Any other failure clears them as before. The window read's
error path is unchanged: it touches no figure, and lowers the spinner
whatever the code.

`dashboard.component.spec.ts` holds it for `aborted` and `permission-denied`:
*keeps the comparison it showed when the previous period's read stops with*
the code, *keeps the baseline it held when its read stops with* the code,
*clears the comparison of the period it left when the next period's read
stops with* the code *before answering*, and the baseline's twin. The window
read's *lowers the spinner when the window read stops with* the code and
*leaves the published period alone when the window read stops with* the
code were green on arrival; an early return and a publish in its error path
each turned them red.

The first browser run found four more reads that cleared what they showed
when Firestore shut down, and each takes the same rule, the expression
`isRefused(error) || errorCode(error) === 'aborted'` written at the read:

| Read | Shows | Commit | Pin |
|---|---|---|---|
| Reports' prior-year read | Monthly Comparison's last-year series and *Spending vs last year* column | `89eaaf68` | *keeps last year's figures when the prior-year read stops on a shutdown or a refusal* |
| `InsightsService.load` | the Spending Patterns tab | `753db5ef` | *keeps the patterns it showed when its window read stops on a shutdown or a refusal, and fails only a read that never answered* |
| `InsightChipsService.load` | the chips above the transaction list | `85ff798d` | *keeps the chips it found when its read stops on a shutdown or a refusal* |
| `RowSharingService.memberships` | *Select* and every *Shared · …* mark | `2a85d1fa` | *keeps the households it read when the read stops on a shutdown or a refusal, so Select and the share marks stay* |

The prior-year read keeps no `answered` flag: its clear before each read is
what keeps a read that never answered empty (*ends with no prior-year figures
when the next window's read stops on a shutdown or a refusal before it
answered*). `memberships` answers `EMPTY` on the keep path, so the page's
`toSignal` holds the last list; its `[RowSharing]` warning and its empty
answer stay for a read that never answered or that fails another way. Each
fix's cases also pin where the pass-over ends, a failure of another kind
after an answer, and were turned red by hand.

### The page is read through a real shutdown

`dashboard-shutdown.smoke.spec.ts`, *keeps every card and says nothing to the
global handler when its Firestore shuts down*, runs on
`dashboard-layout.smoke.spec.ts`'s harness with a client of the case's own:
a seeded account, the real `/dashboard` route, focus on a row of Recent
Transactions, and spies on the `ErrorHandler`, `NgZone.onError`,
`console.error` and `LiveAnnouncer`. It terminates the client, waits until a
listener of its own hears `aborted`, and reads Budget Progress, the chart's
legend, the summary's deltas, Recent Transactions, Upcoming and the insights
card before and after: each the same, nothing announced, focus where it was,
no call to the handler or the zone, no error line beyond the SDK's own
transport lines, and no warning in a stopped read's words. Its `afterEach`
deletes the client, since a terminated client takes no further call, and
deletes what the case wrote over REST as the emulator's owner.

Before `c100016e` it failed on the deltas alone, `Expected $.length = 0 to
equal 3`. Clearing the budgets signal after the shutdown fails it on the
Budget Progress card, and clearing the categories on the legend; each was run
once by hand.

`goal.service.smoke.spec.ts` gains a describe of its own, *GoalService when
its Firestore shuts down*, each case on an app it owns: *completes the goals
read and keeps the list it showed, with nothing logged* and *completes a
goals read that had listed nothing yet, and lowers isLoading*. Without
`getGoals`' `catchError` both fail, the error *Firestore shutting down*
reaching the subscriber.

### Two triggers sweep the receipts nothing names

`functions/src/receipt-reconcile-handler.ts` holds the triggers' body with
every storage call injected; `receipt-reconcile-admin-deps.ts` holds the
Admin SDK calls, and `index.ts` wires them, as 0161's cleanups are laid out.

- **`onTransactionUpdated`** (`onDocumentUpdated`). The slots the row named
  before the write and does not name after it, a tombstone, a shortened array
  or the fields deleted with the last image, are the emptied slots; a legacy
  row's `receiptUrl` counts as slot 0 where there is no `receiptUrls`. For
  each it reads that slot's object, and it deletes one only if storage
  created it strictly before the event's time and the row, read once and only
  when such an object is still there, does not name that slot again. An
  update that empties no slot asks storage nothing.
- **`onTransactionDeleted`** (`onDocumentDeleted`). It lists
  `users/{uid}/receipts/{txId}` and keeps only the names the app writes for
  that id, exactly `{txId}` or `{txId}_<n>` with `n` from 1 and no leading
  zero, so another id that starts with this one keeps its objects. It deletes
  each written before the delete. It never reads the deleted document's
  slots, which another device may have refilled after the read that decided
  the delete.
- **A delete names the generation it read** (`ifGenerationMatch`). Storage
  refuses it with 412 once the name holds a newer write, and that object
  stays; a 404 is no error.
- **Only what a retry can outlast is retried.** Both run with
  `retry: true`. A timeout, a rate limit, a server failure or a dropped
  socket is rethrown, so the event is delivered again and the sweep starts
  over from what is left; any other failure is logged with its error and the
  event let go. An event with no snapshots or no readable time asks storage
  nothing and logs one warning.
- **They write nothing to Firestore**, so no run sets off another. Both run
  in asia-east1 under the global options (`maxInstances: 1`, the default
  memory) and bind no secret.
- **Under the Functions emulator** `reconcileBucketName` answers the Admin
  app's default bucket, the demo project's own, which the app's emulator
  build writes to; elsewhere `RECEIPT_BUCKET`.

The app's own sweeps stay, so the quota moves at once; the triggers are the
backstop. Both sides count a missing object as done, so either order ends
with no object left. Each object a trigger deletes sets off 0094's recount
once.

| Event | Storage | Firestore |
|---|---|---|
| A transaction updated, no slot emptied | nothing | nothing |
| A transaction updated, a slot emptied | one object read per emptied slot; a delete per object older than the update | one read of the row, when an emptied slot's object is still there |
| A transaction deleted | one listing of its id; a delete per object named for it | nothing |

Each is one invocation: every edit of a transaction, receipt or not, and
every delete, one per row of a wipe or an account deletion.

The functions tests hold it. `receipt-reconcile-handler.test.ts` (twelve
cases): *deletes the object of a slot this write emptied*, *keeps an object
created after the event*, *keeps an object a later write names again*,
*leaves slots still named*, *reads a legacy receiptUrl as slot 0*, *deletes
every object of a deleted transaction, a refilled slot included*, *leaves
another id sharing the prefix*, *a second delivery of either event deletes
nothing and succeeds*, *keeps an object written again between its read and
its delete*, *an event without its snapshots or a readable time asks storage
nothing*, *a transient failure is rethrown, so the event is delivered again,
and the next delivery finishes* and *a permanent failure is logged with its
error and the event let go*. `receipt-reconcile-admin-deps.test.ts` (eight)
holds the Admin calls, among them *remove deletes only the generation it
read, and deletes nothing of an object gone or written again* and *the
triggers sweep the receipt bucket, and under the emulator the demo project's
own*. `index-wiring.test.ts` holds the wiring: *onTransactionUpdated fires on
the update of a transaction document, beside Firestore, and is retried* and
its delete twin. `receipt-client-mirrors.test.ts`, *the objects the receipt
triggers delete are the ones the app's StorageService names*, rebuilds the
app's object naming from `storage.service.ts`'s source and holds the
server's names and its name filter to it. Each case was red first, the module
missing. Dropping the generation from the Admin delete, run once by hand,
failed two cases.

## What was rejected

- **An error callback at every site, and a lint rule to hold them.** The
  thirteen subscriptions the issue lists, the five the survey added and
  Forecast's would each have needed one, and a page written later would
  have needed to know. The read is the service's; ended there, it ends for
  every page that holds it, those not written yet included.
- **Reading the cards in the unit describe.** It renders `template: ''`, so
  it has no card to read. The page is read in the smoke case instead,
  through the SDK's own shutdown, and the unit cases keep the signals for a
  refusal and the other codes.
- **Letting the deltas clear on a shutdown.** 0196's rule is that a failed
  read leaves the card as it was; the deltas are part of the summary card.
- **Keeping the figures of a read that never answered.** A period change
  opens a new read without clearing them, so they would be the period left's
  figures under the period chosen.
- **Keeping the figures through every failure once a read has answered.**
  Only the two stops a page meets with nothing wrong, a shutdown and a
  sign-out under the read, are passed over; anything else still clears, as
  it did, and is logged.
- **The delete trigger alone.** It would leave the object of a slot that a
  living row emptied, 0196's first receipt gap, for as long as the row lives.
- **A scheduled pass over the bucket.** It would also find the objects left
  before the triggers. But a pass has no event to date an object against: an
  append uploads before its commit names the slot, so a pass needs a margin
  of its own and reads every account's rows and the whole bucket on each run.
  The triggers each have the event's time.
- **Reading the deleted document's slots.** Another device may have refilled
  a slot after the read that decided the delete; the listing finds it.
- **`ignoreNotFound` on the Admin delete.** Catching the 404 does the same
  and keeps the count of deleted objects exact.
- **Dropping the app's own sweeps.** The quota would wait for the trigger,
  and a trigger missing after a deploy would leave every receipt.

## Consequences

- A category, goal, saved-search, stored-answer, snapshot or rules read that
  stops logs one `[<owner>] … read stopped` warning, or nothing for a
  shutdown or a refusal, and raises no *Error* snackbar. Every page keeps the
  list it showed. The category manager, the goals page and Recurring lower
  their spinner; goals and snapshots lower `isLoading`.
- A read that stops before its first list leaves the page's empty state, as
  an account with nothing in it would show (Known gaps).
- The three forms close their categories read with the form; an open over a
  cached list holds a read of its own.
- On a shutdown the dashboard keeps every card, its *vs previous period*
  figures included; Spending Patterns, Monthly Comparison's last-year
  figures, the transaction list's chips, *Select* and the share marks stay
  too. A refusal after an answer keeps them the same way.
- One effect beyond the shutdown, on native only: when Firestore refuses the
  last account's households index after it answered, as when it hears
  another tab's sign-in before the app does, that list now stays until the
  account change reaches the read, where it emptied at the refusal before.
  The web reloads on such a change
  ([0163](0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md)),
  and the rules refuse a share into that household; *keeps the last account's
  households when its index is refused after it answered, and goes on
  following the account* holds it.
- Two error paths no longer run in the app: the dashboard's upcoming
  callback, removed, and the reminder sweep's, whose `complete:` already
  answers the same.
- An object a removal's failed sweep left in the slot it emptied, every
  object of a deleted transaction, and the objects of a row whose delete the
  next signed-in start finishes
  ([0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md))
  go on the server, and the recount stops counting them.
- The project gains two Firestore event triggers. Their first deploy creates
  a Cloud Run service and an Eventarc trigger for each
  ([../deploy.md](../deploy.md#firestore-event-triggers)).
- The functions tests gain 23 cases: twelve for the handler, eight for its
  Admin calls, one mirror and two wiring cases. `goal.service.smoke.spec.ts`
  has four cases (it had two) and `dashboard-shutdown.smoke.spec.ts` one.
- The client half sits in the initial bundle with the services it changes:
  measured at `0c5242d4`, the initial outputs stood 8,200 bytes over the
  warning as it then was, 571 more than before `452dec7a`
  ([../performance.md](../performance.md)).

## What the browser runs found

### Run 1, on 25 November 2026

Emulators only, as Alex, served from this branch's checkout, in a pane that
reported itself hidden; English, light, text size 1. Journey 130 in
[../e2e.md](../e2e.md) has two halves: the first on the emulators the smoke
run uses, the second with the functions emulator, run last. 0196's two runs
had read a shutdown on `/dashboard` alone; this one deleted the origin's
IndexedDB eleven times, under the dashboard, the transaction list and each
tab of Budgets and Reports, which is how four reads that cleared what they
showed came to light.

**The first half** (07:09 to 07:19, at `f5551f29`, the pane's own 1024 ×
768). Each page was loaded, read, its IndexedDB deleted as journey 123's
last step does, and read again five seconds on. On every page Firestore
terminated with its own warnings; no `[GlobalErrorHandler]` line, no
error-level line, no window error and no notice followed, and no page logged
a stopped read's warning.

- **`/dashboard`:** Budget Progress, the legend, the three deltas, the
  summary, Recent Transactions, Upcoming, the insights card and the page's
  whole text (2066 characters) the same. **Pass.**
- **The Recent Transactions share chip** (diagnostic-grade: two shared rows
  set into the card's signal in the page, since the card's own five rows
  were not shared): the chips and the card's household names went. The
  households read answered no household for `aborted`, a gap the first
  commits here had left open; *D130-4* below.
- **`/transactions`:** the 18 rows, the count and the figures the same; the
  insight chips went (*D130-2*), and so did *Select* and both *Shared · Chen
  home* marks (*D130-4*).
- **`/budgets`**, each of its three tabs: the same; Goals' `isLoading` false
  before and after. **Pass.**
- **`/reports`**, each of its five tabs: Spending Analysis, Category
  Breakdown and Cash-flow Forecast the same. Monthly Comparison lost its
  *Spending vs last year* column and both last-year series (*D130-3*).
  Spending Patterns was replaced by *Could not load your insights*, and a
  real click on **Try again** left *Looking for patterns…* for good, the new
  listener on the shut client neither answering nor failing (*D130-1*).
- **After a reload**, every page read as before the deletion. **Pass.**

**Found:** four defects of this record's kind, each the shape the
dashboard's deltas had before `c100016e`, fixed the same day with a failing
case first (Decision, *A read that has answered keeps what it showed*):
D130-1, Spending Patterns (`753db5ef`, `33ec5205`); D130-2, the chips
(`85ff798d`, `47c33796`); D130-3, Monthly Comparison (`89eaaf68`,
`480f33e1`); D130-4, *Select* and the share marks (`2a85d1fa`, `2e696db5`).
The run left the first three to the owner's call, since they carry the rule
past the dashboard; they were taken in this wave (Departures).

**The re-drive** (09:26 to 09:34, at `2e696db5`, 1024 × 768), each after
the IndexedDB deletion: Spending Patterns' text the same character for
character, no error state; Monthly Comparison's page, table and four series
the same; on `/transactions` the chips, *Select*, both share marks and their
names the same, and no `[RowSharing]` line. **Pass.** A **Try again** after
the shutdown was not pressed, since no error state drew; a new load on the
shut client still spins (Known gaps).

**The functions half** (10:01 to 10:11, at `2e696db5`, the pane's own 529 ×
708). The emulators' log named `onTransactionUpdated` and
`onTransactionDeleted` as initialized. Four rows were written over REST in
the app's shape, their objects uploaded first, and every reading was a REST
or Storage listing from a terminal.

1. **A slot emptied:** its object left within 0.87 to 1.49 s of the commit,
   the other slot's stayed with its generation. **Pass.**
2. **A legacy row cleared:** a row with only `receiptUrl` read as slot 0,
   and its object went. **Pass.**
3. **A later append into the emptied slot:** its object, uploaded 37.6 s
   after the emptying write, stayed, and its commit swept nothing. **Pass.**
4. **A race:** an object uploaded into the slot 21 ms, and again 29 ms,
   after the write that emptied it stayed both times, the handler having
   read the newer object and kept it by its time. The same reading bounds
   the emulator's event time: no later than 21 ms after the commit.
   **Pass.**
5. **The generation guard:** a delete naming a generation the object did
   not hold answered 204 and the object was gone. The Storage emulator
   ignores `ifGenerationMatch`, so the guard is shown by the functions tests
   alone.
6. **The row deleted:** both of its objects went, the unnamed `_1` among
   them, while `e2e-130-row2`, whose id starts with the deleted
   `e2e-130-row`, kept its object. **Pass.**
7. **`/transactions` after:** the remaining rows and their receipt marks as
   expected, no notice. **Pass.**

Read as the venue's, not the app's: the receipt quota's recount triggers
are bound to the bucket the deployed app uses and never fire on the
emulators, so the quota document did not move; and the functions emulator
loaded the feedback, invite and household functions beside the receipt
triggers, though no secrets file was present.

### The device runs

D1 to D4 ([../e2e.md](../e2e.md#device-journeys)) did not touch this
record's parts.

### Run 2, on 28 November 2026

Emulators only, as Alex, served from this branch's checkout, in a pane that
reported itself hidden while its page read `visible`; English, light, text
size 1, the pane's own 1024 × 768.

**The first half** (22:54 to 23:05 UTC on 27 November, at `e34a7112`, the
functions emulator not started). On each load the page's whole text and each
named part were read, the origin's IndexedDB deleted with pre-flight check
8's two lines, then the pane's own five-second wait, a flush and a second
read: eleven deletions, under `/dashboard` twice, `/transactions`, the three
Budgets tabs and the five Reports tabs, and every one left the text and the
parts equal. Each load's log held only Firestore's own `versionchange` and
*Terminating* pairs, 59 to 118 of each, and *[OfflineQueue] Closing so a
newer version can open* once: no error-level line, no `[GlobalErrorHandler]`
line, no `[RowSharing]` line, no window error and no notice. Steps 1 and 3
to 6 were driven and step 2 is diagnostic-grade, as the journey allows; after
the reload Alex was still signed in, his session in local storage. **Pass.**

The re-drive at `85f9a75d` (04:45 to 04:48 UTC on 28 November) took again
the Category Breakdown tab, whose log the first pass had given only as a
count: 141 warning lines, 70 `versionchange` and *Terminating* pairs stamped
04:46:51.318Z to .333Z after the deletion at .312Z, *[OfflineQueue] Closing
…* once, no `[GlobalErrorHandler]` line, and at error level only the two
`403` lines that were there before the load; the tab's text, its parts and
the chart's labels and data the same. **Pass.**

**The functions half.** The first pass stopped at pre-flight check 2: no
`functions/.secret.local` in the checkout, and the protocol then gave no way
to write one. The re-drive (05:08 to 05:15 UTC, at `85f9a75d`) ran it on a
placeholder file of the five keys, its host `127.0.0.1` and its port `1`,
mode 600 and gitignored: the log named all eight functions initialized, with
no line on a secret and none on a 403; `onFeedbackCreated` ran twice, on the
audit seed's two entries, each send refused, *connect ECONNREFUSED
127.0.0.1:1*; no invite, household or storage trigger ran, and the receipt
quota stayed at 198 as the seed wrote it.

1. **A slot emptied:** `"deleted":1`, the listing down to `e2e-130-two`'s
   remaining object alone, the other kept with its generation. The listing
   last showed both 1.40 s after the commit and first showed one at 1.61 s,
   the handler having finished, in 152 ms, by about 1.55 s, so whether the
   object went inside 1.5 s is past the poll's resolution. That was the
   trigger's first delivery since the start, which is cold; its later
   deliveries began within about 0.13 s of their commits. Run 1 read 0.87
   to 1.49 s. The journey's *within a second and a half* now reads *within
   two seconds*, and says the first delivery after a start is cold.
   **Pass** on the step's sense.
2. **A legacy row cleared:** its object gone, `"deleted":1`. **Pass.**
3. **A later append into the emptied slot:** kept, no sweep. **Pass.**
4. **A race:** an object uploaded 38.7 ms after the emptying commit, kept.
   **Pass.**
5. **The row deleted:** `"deleted":2` for `e2e-130-two`, then `"deleted":1`
   for `e2e-130-row`, `e2e-130-row2` keeping its object; the first delete a
   cold start too, its listing settled about 1.44 to 1.56 s after the
   `DELETE`. **Pass.**
6. **`/transactions` after**, read from the page's text: the rows left
   listed with their receipt marks and none of the deleted ones; no notice
   at two reads, and no new console error. **Pass**, the notice clause on
   those two reads (*Known gaps*).

**Found:** no defect of the app. A note for the owner: the copy of
`@firebase/firestore` the app runs, 4.8.0, nested under `@angular/fire`,
adds a `versionchange` listener on every `runTransaction`, so the pairs a
deletion logs grow with the page's transactions, 70 here against 59 in the
first pass, and its `close()` lets a transaction still queued open the
database again; the top-level 4.16.0 sets the handler once.

## Departures from the issue

- **Six streams end quietly, not two.** #557 offered an error path on the
  thirteen subscriptions or one in the category and goal streams. The
  streams were chosen, and the end reaches the five readers the survey added
  and Forecast's occurrences, which read through the rules' stream.
- **Three subscriptions the issue does not list end with their form**, and
  the two forms drop the cached-list guard that skipped their read.
- **What a card showed is read on the page through a real shutdown**, and
  the unit cases still read the signals for a refusal and the other codes.
  For goals the gap cannot be met: no card shows them.
- **The period reads keep their figures on a stop** (`c100016e`). The issue
  does not ask it; the shutdown case lost the deltas without it. It changes
  two of the dashboard's three period-scoped error paths: the window read's
  touches no figure and must lower its spinner for every code.
- **The rule reaches four more reads**, past the dashboard and past the
  issue: the four defects the first browser run met, each taken in this
  wave rather than filed.
- **Two triggers, not a reconciler.** The issue asks for a reconciler for
  the objects nothing names. Objects left before the triggers are deployed
  are not swept.
- **Beyond what was asked:** each delete names the generation it read, and
  the update trigger reads the row once before it deletes, so an append that
  names the slot again keeps its object.

## Things that only became apparent while building

- **The deltas did vanish.** The shutdown case's first run failed on the
  summary's three deltas and nothing else, which is why the period reads
  keep their figures.
- **A period read that had not answered must still clear.** Kept through a
  stop before its first answer, the figures would be the period left's under
  the period chosen.
- **The rules' end reached further than the survey saw.** `getNextOccurrences`
  and `getUpcomingSchedule` pipe from `getRecurring`, so Forecast's bare
  subscription, a sixth the survey missed, ends quietly too, and the
  dashboard's upcoming callback became dead and went.
- **A completion stranded Recurring's spinner.** Its reset sat in `error:`,
  which the stream no longer reaches, so a stop before the first list left
  the spinner up for good.
- **The end must come before the projection.** Placed after the service's
  own `map`, the `catchError` would have turned a defect in it into a quiet
  completion.
- **A form over a cached list held no read.** Once each read ended with its
  form, the guard that skipped the read when a list was cached would have
  left a form opened over a cached list with no read of its own, so a
  category another device added while it was open would not reach its
  pickers.
- **The households read answered nothing on a shutdown.** The smoke run
  logged its warning twice per shutdown, and the first browser run showed
  what it cost: *Select* and every share mark.
- **A read opened on a terminated client neither answers nor fails.** Run 1
  read it after **Try again** on Spending Patterns.
- **An append can race the update trigger.** One that read the row before a
  removal emptied its slot uploads before that removal commits and commits
  after it, naming the slot again with an object older than the update. The
  row read keeps that object; only an append committing after the read is
  left (Known gaps).
- **A delete that is not conditional can take a newer write.** Between the
  read of an object and its delete, the same name can be written again;
  `ifGenerationMatch` keeps that write.
- **The Storage emulator ignores `ifGenerationMatch`** on a delete, so the
  journey cannot show the guard.
- **Under the Functions emulator the triggers must sweep the demo project's
  bucket**, which the app's emulator build writes to, not the receipt bucket
  the deployed app uses.

## Known gaps

### Reads

- **A new load after a shutdown spins for good.** **Try again** on Spending
  Patterns, as run 1 read it, or a period change, opens a listener on the
  shut client, which neither answers nor fails, so the page shows its
  loading state until a reload. Drafted for filing as
  [F31](../ui-audit/ledger-2026-11.md#f31-after-firestore-shuts-down-a-new-load-on-spending-patterns-spins-for-good).
  A read opened on a terminated client that fails at once, or a service that
  notices the shutdown, would close it.
  *Closed by
  [0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md):
  once the client is known gone, every live read ends at once with
  `failed-precondition`, so a page shows its failed state, and Spending
  Patterns offers Reload page.*
- **A read that stops before it answered looks like an empty account.** The
  completion tells a page nothing, so the category manager, Goals,
  Recurring, Forecast and `/search-history` show what an account with
  nothing in it shows. Drafted for filing as
  [F1](../ui-audit/ledger-2026-11.md#f1-a-read-that-fails-reads-as-an-empty-account-or-as-zero).
  The services publishing that a read failed, beside the quiet end, would
  close it.
  *Closed by
  [0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md):
  each service records whether the stop was a failure, and the page whose
  read never answered says so, with a Retry.*
- **Nothing finds the next live read with no error path.** No lint rule
  holds it; a read added later is quiet only if its service ends it or its
  page passes `listenerStopped`.
- **A refusal is read on signals.** The smoke case shuts Firestore down; a
  sign-out under an open page, and every code other than `aborted`, are held
  over fakes in the unit specs. Goals feed no card.
  *Narrowed by
  [0312](0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
  a session ended under the open dashboard, every listener refused
  `permission-denied`, is driven on the emulators.*
- **The pass-over is written at each read.** `listenerStopped`,
  `keepsWhatItShowed` and the four reads the run met each test a refusal or
  `aborted` in their own words; a read added later copies it or does not.
  *Narrowed by
  [0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  the share controls' memberships read and the ledger's categories watch
  ask `readFailed`.*
- **Not driven under a shutdown in a browser:** saved searches, stored
  answers, the three form dialogs, `/household`, `/data`, `/settings` and
  `/ai`; a period other than This Month; a refusal instead of a shutdown; a
  read that stops before it answered; and what a screen reader hears.

### Receipts

- **Objects older than the triggers stay.** Nothing passes over the bucket,
  so an orphan left before the first deploy that creates them keeps counting
  against the quota. A pass over each account's prefix, run once with a
  margin for appends in flight, would close it.
- **An append that commits after the update trigger reads the row loses its
  object.** It read the row before a removal emptied its slot, uploaded
  before that removal committed, and commits after the trigger's read: its
  object goes, and the row then names an image that is gone. The handler's
  read narrows the window to that.
- **An append's uploads that no commit names stay while their row lives.**
  0007's sweep of them is best-effort. No write empties their slot, so the
  update trigger never asks for them; the delete trigger takes them with the
  row, unless they were written after the delete.
- **Unread against the deployed project:** the functions' right to delete
  objects in the receipt bucket, where the recount only lists today; an
  event's `time` as its commit's on a live event; and the generation guard
  against Cloud Storage, which the emulator cannot show. The first deploy
  that creates the triggers answers them.
- **The list after the triggers was read for a notice twice, not watched.**
  Run 2's *no notice* on `/transactions` rests on two reads, at
  05:14:30.875Z and 05:14:36.040Z; the load's own time was not recorded, and
  a notice of three or five seconds raised and gone before the first read
  would not be in them. The first half's observer on `body`, armed in the
  first evaluation after the load, would watch it.
- **A first delivery after the functions emulator starts is cold.** On it the
  one timing the journey bounds fell after 1.40 s and by 1.61 s, the handler
  done by about 1.55 s, and later deliveries began within about 0.13 s; a
  deployed trigger's cold start was not read.
- **Not driven in a browser:** the app's own removal and delete with the
  triggers running, an interior slot emptied, a write that empties two slots,
  a transient failure and its redelivery, a wipe or an account deletion
  firing the delete trigger per row, the recount after a trigger's delete,
  and a receipt image opened after its object went.
