# 309. The stale mark clears on the server's answer, the alert's sentences are joined, and the cards wait for a first read

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #675, #708, #693, #621

Reference documentation lives in
[../page-states.md](../page-states.md), [../pwa.md](../pwa.md),
[../household.md](../household.md), [../dashboard.md](../dashboard.md),
[../forecast.md](../forecast.md), [../weekly-recap.md](../weekly-recap.md),
[../one-shot-reads.md](../one-shot-reads.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md) and
[../testing.md](../testing.md).

Nine things about a read that stopped, a client that shut down and a card
whose first read is still out. The shell's stale line left as soon as a
reopened listener answered, and that answer could be the device's own copy
of the rows; it now leaves only when the server answers. The household's
reads carried no mark and took the household off the page when one failed
late; they are held as every other read is. The line's box, and the offline
line's, had no edge where no fill is painted; each draws one. The native
app's alert on a gone client ran two sentences together; they are joined
with a stop. AI Insights could write its summary twice on a cold load; it
waits for the budgets' first read to end. The recap could call every budget
on track before one was read; it waits too. A refused horizon change left
the Forecast with no live read; the read of the horizon drawn is opened
again, once. A comparison that could not be read left without a word; it
says so, with a *Retry*. And two reads that tested a refusal in their own
words ask `readFailed`. These are lines of #675, #708, #693 and #621, all of
which stay open for the rest of what they list, and rows of tracker #622.

Closes a gap of
[0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md):
the list's alert in the native app read two sentences with no stop between
them.

Closes a gap of
[0296](0296-a-control-that-leaves-by-itself-hands-its-focus-on.md): the same
alert, which that record left as 0251 listed it.

Closes a gap of
[0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md):
the mark cleared on a reopened listener's first snapshot, which may come
from the cache. It narrows another of that record's: the household's four
reads gain the mark, and feedback, the security log and row sharing do not.

Closes a gap of
[0267](0267-a-failed-memberships-read-is-unavailable-not-none.md): a
household on show was replaced by the notice when the memberships read
failed after it answered.

Closes two gaps of
[0253](0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md):
the budgets fingerprint could cost one generation on a cold load, and after
a refused horizon change the Forecast held no live read. It narrows a third:
the *vs previous period* line says so when its read fails, and still leaves
quietly when that read never answers.

Closes a gap of
[0282](0282-upcoming-bills-waits-for-its-first-answer-and-a-cards-spinner-says-what-is-loading.md):
the recap's budgets line did not wait for a first answer.

Narrows what
[0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md)
listed under *Reads*, that the pass-over of a refusal and an abort is
written at each read: two more reads ask `readFailed`.

Amends 0252 in one sentence. That record's service *knows nothing of
Firestore. A read is whatever `open` answers.* It still imports nothing of
Firestore, and a read is now whatever `open` answers **with each value
saying whether the server gave it**. Amends 0267 in one consequence: a
failed read that follows an answer no longer takes the household off the
page. Keeps 0252's rows that stay, its one line in the shell, its silence
beside the offline line and its fifteen-second bound; keeps 0253's rule that
a refusal on a first load is no failure, and its rejection of holding AI
Insights back while goals or budgets are missing; keeps 0251's two buttons
and 0296's hand-offs.

## Context

**The mark.** 0252 holds a live read open through a failure that follows
an answer, marks it, and has the shell say *Some of what's shown may be out
of date.* with a **Refresh**. The mark cleared on the next value the read
gave. A listener the SDK opens over rows it already holds answers first
from the device's own copy and then from the server. So a *Refresh* pressed
while the server still could not be reached took the line away over rows no
newer than before, and the next failure brought it back with its first
sentence. 0252 wrote that down and named the remedy: open the held reads
with metadata.

**The household.** 0252 left the household's reads alone, *which have
states of their own*. Those states cover a read that fails before it
answers and a refusal. For a read that had answered they did three
different things: a failed memberships read replaced the household with the
notice *Your households couldn't be loaded.* (0267, listed there as a gap
against 0252's kept rows); a failed household or members read closed both
listeners and kept the view with nothing said; and a failed own-member read
read as no household at all, and drew the set-up form.

**The two boxes.** The stale line and the offline line were a fill with no
border. The fill reads 1.02:1 against the page in the light palette, and
forced colours paint no author fill.

**The alert.** In the native app a failed state on a gone client has no
button, and its sentence goes on with *Close the app and open it again.*
Five surfaces drew the two sentences in two elements with nothing between
them, and the first has no stop of its own, so a screen reader ran them
together.

**The cards.** 0253 and 0282 left four lines open on the dashboard and the
Forecast: the summary's cache key holds a fingerprint of the budgets, so
rows that arrived before the budgets cost a second generation; the recap's
budgets line was held back by a failure alone, so it could say *on track*
while the first read was out; a horizon change that was refused left the
Forecast drawing figures that followed nothing; and the comparison with the
period before left quietly whatever became of its read.

## Decision

### An answer says where it came from

`StaleReadsService.hold` takes a read of `HeldAnswer<T>`:

```ts
interface HeldAnswer<T> {
  value: T;
  fromServer: boolean;
  repeated?: boolean;
}

hold<T>(owner: string, read: string, open: () => Observable<HeldAnswer<T>>): Observable<T>
```

The subscriber still receives `T`. The service imports nothing of
Firestore; what a snapshot's metadata means is decided where the read is
opened.

- **Every value is delivered,** the server's or the device's own. A page
  offline goes on being given what the device holds.
- **Any value makes the read held.** A failure after one, from the cache or
  not, is warned of once, marks the read and ends nothing, as 0252 has it:
  the page holds rows, and a failed state would take them away.
- **Only a value from the server clears the mark,** and only that ends a
  refresh's wait for the read.
- **A value marked `repeated` is not delivered.** It says that where the
  rows came from changed and the rows did not. A repeat from the server
  clears the mark; the page is told nothing and runs nothing again.

Nothing but a failure raises a mark, so a device that is offline, where
every answer is its own copy, raises none by that. A mark that stands when
the connection goes stays, unseen: the stale line is empty beside the
offline line (0252), and is back with the connection.

A failure on a read that is already marked is a refresh that failed, and
raises `refreshFailed` with no second warning. One on a read that is not
marked is a new stop, warned of. The service used to tell the two apart by
whether the listener in hand had answered; a reopened listener that answers
from the cache and then fails has answered and is still a failed refresh,
so it now asks the mark.

### A server that never answers ends the refresh at the bound

`refreshing` stays up until each read the refresh opened is answered by the
server, fails, or is let go. A reopened listener that hears only the
device's own copy is still waited for, and `REFRESH_BOUND_MS`, 0252's
fifteen seconds, ends it: the listener is closed, the mark stays,
`refreshFailed` rises and the line reads *Couldn't refresh. Some of what's
shown may still be out of date.* Before this record that refresh ended at
the cache's answer and reported success.

### The collection read that can say

`FirestoreService.subscribeToCollectionAnswers(path, options)` is
`subscribeToCollection` for a held read. It listens with
`includeMetadataChanges`, and answers:

- `fromServer`: the snapshot's `fromCache` turned round. It is true of a
  listener in sync with the server while a local write is still pending.
- `repeated`: true of any snapshot after the listener's first in which
  `docChanges()` is empty, that is, no document was added, changed or
  removed. Such an answer carries the rows already given, the same array,
  and maps nothing again. A listener's first snapshot is never a repeat,
  empty or not.

So the rows reach a page at the moments they always did. The metadata
changes the listener now hears, a pending write confirmed or the cache
giving way to the server, reach the service as repeats and go no further.

The fourteen reads 0252 held open this read:
`TransactionService`'s six, and one each in `CategoryService`,
`BudgetService`, `GoalService`, `RecurringService`,
`SearchAnswerHistoryService`, `SearchHistoryService`,
`ImportHistoryService` and `InsightSnapshotService`.

### The household's four reads are held

`HouseholdService` holds, under the owner `HouseholdService`:

| Read | Words in the warning | Opened with |
|---|---|---|
| the account's memberships, `users/<uid>/households` | `memberships` | `subscribeToCollectionAnswers` |
| the account's own member document | `membership` | `subscribeToDocumentWithMetadata` |
| the household document | `household` | `subscribeToDocumentWithMetadata` |
| the household's members | `members` | `subscribeToCollectionAnswers` |

The two document reads hand the snapshot on whole, with `fromServer` read
off its `fromCache`: the service reads the flags itself, to tell a
confirmed absence from *nothing cached*, so their metadata-only snapshots
are still delivered.

A failed read that follows an answer now keeps the household on show with
its other listeners open, under the shell's stale line, and **Refresh**
opens that read again. Everything else reaches the service's own error
paths as before: a failure before the first answer, a refusal at any time,
and an abort, which is how a client that shut down ends a listener. So
`unavailable` and its notice, *Retry* or *Reload page*, stand where 0267,
0269 and 0251 put them, and 0296's hand-off of focus from the member view
to the notice is reached by a refusal or a shutdown.

The mark leaves with the listener it stood over: on a disconnect, a retry,
an account change, a move to another household, and when the service closes
the household's listeners over a failure of its own.

**A write that landed opens the held reads again.** The selection moves
only to a household the memberships read lists, and a read held stale lists
nothing new. So `create()` and `accept()`, once they have selected the
household they wrote, and `leave()` and `dissolve()`, once the membership
has ended (a `HouseholdCleanupError` included), call
`StaleReadsService.refresh()`. It does nothing with no read marked or while
a refresh is out. Without it the *created* toast stood over the set-up
form, and a second press formed a second household.

**A shutdown heard by the own-member read alone.** With the memberships
read held, that read has no listener left to end when the client shuts
down. The own-member listener's ending on a gone client is therefore read
as the memberships read's would be: `unavailable`, with the selected
household's listeners closed, and not as a membership that is over.

**The page's notices and the line.** The memberships notice, *Your
households couldn't be loaded.*, comes from an error that reached the
service on the memberships read, which closes the selected household's
listeners and with them their marks, so that notice does not stand beside
a mark of the household's own. The rule goes no further than that. A
household or members read that fails before its first answer, while the
memberships or the own-member read stands marked, draws the page's notice
with its *Retry* beside the shell's line with its *Refresh*; and a mark
raised by any other service's read shows over either notice.
`.household-offline` shows offline, where the stale line is empty. `.household-lost` can stand
with the line: it says access was lost, and stays until it is answered; the
line says a read stopped.

### An edge on both boxes

`.stale-line-box` and `.offline-line` draw `1px solid
var(--color-warning-text)`, the colour of their words, and their padding is
a pixel less each way, `11px 15px`, so each box is the size it was.

### The native alert's two sentences are joined

`sentenceLead` (`core/utils/import-review.utils.ts`) is the first sentence
as `joinSentences` leaves it: with the catalog's stop when it has none, and
the space the language puts after one. Five sites draw it in the first
element and keep the second sentence in its own, on its own line: the
transaction list's three failed rows, `app-load-failed` and the household's
notice. The period totals' two parts are not an alert and are unchanged.

### The summary waits for the budgets' first read to end

`AiSummaryComponent` takes `budgetsFirstReadOut`. While it is true the
component asks for nothing and shows its spinner; when the read ends, by an
answer, a failure, a refusal, an abort or a completion, it asks once, with
0253's note when the read failed. The refresh button is not held. It is a
wait for a read to end and never for budgets to exist. The dashboard's
`budgetsFirstReadOut` mirrors the fact it already kept for the bills.

### The recap says nothing of budgets until their first read ends

The recap reads `recapBudgetsNotRead`: true while the first budgets read is
out and after it failed. A read that is out over budgets held from another
page keeps its line, as before.

### A refused horizon change reopens the read of the horizon drawn

When the read a horizon press opened is refused, the Forecast keeps its
figures (0253) and opens the read of the horizon it still draws, once. If
that is refused too, nothing more is opened.

### A comparison that failed says so

`previousPeriodFailed` is raised by a read of the period before that fails
before it answers. The dashboard draws
`app-load-failed.previous-period-failed` under the totals, which stay, with
`dashboard.previousPeriodLoadFailed` and a *Retry* that calls
`retryPreviousPeriod()`. A refused first read stays quiet. A reopened read
that stops unanswered stands failed again.

| Key | en | ja | tc |
|---|---|---|---|
| `dashboard.previousPeriodLoadFailed` | *Couldn't load the period before to compare with* | 比較する前の期間を読み込めませんでした | 無法載入用來比較的上一期 |

### Two reads ask `readFailed`

`RowSharingService`'s memberships read and `LedgerShareService`'s
categories watch tested *not a refusal and not an abort* in their own
words. Both call `readFailed`. The logic is unchanged.

### Where it is held

- **The service.** `stale-reads.service.spec.ts`, *an answer says where it
  came from*: a cached value delivered, and a failure after it marked; no
  mark over a read that only ever answers from the cache; the mark kept
  over a reopened read's cached answer and cleared on the server's; a
  repeat from the server clearing the mark and delivering nothing; a repeat
  from the cache delivering nothing and leaving the mark; a failed refresh,
  with no second warning, after only a cached answer; and one read's mark
  kept while another is answered. Under *a refresh that is never answered*:
  *gives up after the bound on a server that never answers, though the
  cache did*, and the bound dropped once the server answers after the cache
  did.
- **Each held read.** `expectHeldUntilTheServerAnswers`
  (`core/services/testing/held-read.ts`) replaces
  `expectHeldThroughALateStop` in the nine services' specs. After the
  refresh it gives the first rows again from the cache, a repeat of them,
  the newer rows from the server and a repeat of those, and expects two
  deliveries, the mark standing until the server's.
- **The read.** `firestore.service.spec.ts` adds the read to the listeners
  that end at once on a gone client. On the emulators,
  `firestore.service.smoke.spec.ts`: rows given once from the cache with
  the network off, the server's confirmation answered as a repeat carrying
  the same array, a written row given once and its confirmation a repeat,
  an empty collection answered once and not as a repeat, and a rules denial
  passed on.
- **The line.** `stale-line.component.spec.ts`, *gives up on a refresh that
  is never answered*, goes on through a press answered by the cache alone,
  the failed sentence at the bound, and the line leaving on the server's
  answer; and reads the edge in both high-contrast palettes, as
  `offline-line.component.spec.ts` does. In forced colours,
  `shell-lines.forced-colors.spec.ts`: each box stands on the page's own
  colour, no fill painted, with a solid edge on four sides in a colour that
  is not the page's, and the stale line's *Refresh* outlined.
- **The household.** `household.service.spec.ts`: the household kept, its
  listeners open and the mark up, through a late failure of each of the
  four reads; a *Refresh* that opens the read again and a mark that
  outlasts the cache's answer for the memberships, the household and the
  own-member reads, and a *Refresh* answered by the server for the members
  read; the mark dropped on a move to another household, on a disconnect
  and when another account signs in; no mark over a household whose four
  reads the cache alone answered; a second memberships listener opened by a
  `create`, an `accept`, a `leave` and a `dissolve` under a held read, none
  by a refused leave or with no read marked; and the own-member listener
  aborted on a gone client reading `unavailable`.
- **Over the real shell, on the emulators.** `failed-reads.smoke.spec.ts`:
  *keeps the stale line through a Refresh that hears only the device's own
  copy, hides it under the offline line, says the refresh failed at the
  bound, and clears it when the server answers*; and *keeps the household
  on show and focus in its email field when a stand-in stops the
  memberships listener after it answered*. The case that hands focus to the
  notice's *Retry* on a running client now refuses the read.
- **The alert.** `import-review.utils.spec.ts`, *sentenceLead*; the
  transaction list's, `load-failed`'s and the household page's specs read
  the two sentences with the catalog's stop between them in three
  languages.
- **The cards.** `ai-summary.component.spec.ts`, *while the budgets' first
  read is out*; `dashboard.component.spec.ts`, *the budgets' first read*;
  `forecast.component.spec.ts`, *after a new horizon's read is refused*;
  `failed-reads.spec.ts`, the summary's one request for each ending and *in
  its comparison with the period before*; `app.smoke.spec.ts`, the recap
  drawing no budgets line while the first budgets read is held.

### What the smoke does and does not show

The emulator ends no one listener of a healthy client, so the stop is the
case's own, an `unavailable` delivered by a stand-in between the service
and the SDK, as in 0252. The server out of reach is the client's own
network switched off (`disableNetwork`): the SDK then answers a new
listener from its cache with `fromCache` true, which is the state the rule
is about, and the window stays online, so the offline line stays empty
until the case sends the window's `offline` event. It is not a server that
accepts a connection and never answers; no case stages that. The case's
client keeps rows in memory only while a listener holds them, so the case
keeps a listener of its own on the budgets for the rows to be in the cache
at all; the app's persistent cache is not what answered.

The read's own cache-then-server case, in `firestore.service.smoke.spec.ts`,
runs on a client it signs in and deletes itself. On the file's shared
client, which another case already switches off and on, it left the full
run stalled two files later, at the household ledger's second case. Which
requests stayed open was not established; the stall has the shape of the
lane's six connections to the emulator running out
([testing.md](../testing.md#six-connections-to-the-emulator)), and that is
a reading of it, not a finding.

## What was rejected

- **Reading a snapshot's metadata in the service.** It would import
  Firestore's types into the one place 0252 kept free of them, and the
  household's document reads mean something else by the same flags.
- **Clearing only on a confirmed snapshot,** `fromCache` and
  `hasPendingWrites` both false. A reader's own pending write would hold
  the line up over a listener that is in sync.
- **Keeping a cached answer from the page** until the server's arrives. A
  page offline would be given nothing, and a held read would differ from
  every other.
- **Passing a failure after a cached answer on as a failed state.** The
  page holds rows by then.
- **Telling a repeat by comparing rows** in the service or at each site. It
  costs a comparison of every row on every snapshot, and the SDK already
  knows which documents changed.
- **`includeMetadataChanges` on `subscribeToCollection` itself.** Every
  reader that is not held would run again on a pending write's
  confirmation.
- **A second bound, or a signal for *answered from the cache*.** The bound
  and `refreshFailed` already say that the refresh did not reach the
  server.
- **The household's notice kept for a late failure of the memberships
  read.** #675 asks that the household's reads be held as the others are,
  and a page that takes its rows away on the failure a list survives is the
  gap 0267 wrote down.
- **Holding the two invite reads.** They answer an error with an empty
  list and feed no state.
- **One joined string in the alert.** It loses the second sentence's own
  line and the hooks the specs and the focus hand-off read.
- **A stop added to the catalog strings.** The buttons reuse them, joined
  by a middle dot.
- **`--border-primary`, `--border-secondary` or the tinted-edge mixin for
  the edge.** Each is under 3:1 on the dark warning fill, and the mixin is
  mixed with transparent outside high contrast.
- **Waiting for the goals too, or for budgets to exist.** 0253 turned the
  second down. A timeout on the summary's wait: every ending of the read
  lowers the flag.
- **Reopening after every refusal on the Forecast.** It loops under a
  sign-out.
- **A spinner while the comparison's *Retry* is out,** and a failed line
  for a refused first read of the comparison.

## Departures

- **A *Refresh* can stay busy for the full fifteen seconds** where it used
  to end at the cache's answer. It ends as soon as the server answers.
- **A household is no longer taken off the page by a failed memberships
  read that follows an answer.** 0267's consequence of that name now holds
  for a refusal and a shutdown alone, and the cases that staged it with
  `unavailable` stage it with a refusal or fail the read before it answers.
- **An own-member read that fails late no longer reads as no household.**
- **The household's held reads are warned of in 0252's words,** *The
  memberships read stopped; the page keeps what it last showed:*, and not
  in the service's own *listener stopped* line, which stays for the
  failures that still reach it.
- **The plan counted fifteen held sites; there are fourteen,** as 0252
  lists them.
- **The sites moved in three commits,** behind a method that took every
  value as the server's and was removed with the last of them.
- **The stand-in listener's first rows are the server's.**
  `failingListener` answers both collection reads from one listener, and
  `tell` gives an answer from the cache or a repeat.

## Known gaps

- **A read that is not marked is still not marked by a server out of
  reach.** The SDK raises no error (0252). Only a refresh learns of it, at
  the bound.
- **The device's own copy replaces the rows on the page while the mark
  stays.** It is usually the same rows. Where the cache holds fewer, the
  page shows fewer until the server answers.
- **`fromServer` is true while a local write is pending** on a listener in
  sync.
- **Four collection reads in the held services are not held:**
  `getPeriodTotals`, `getTransactionsWithReceipts`, `getBudgetsByCategory`
  and `getRecentImportHistory`. Nor are feedback, the security log, row
  sharing and the household's two invite reads.
- **An own-member read whose only answer was *nothing cached*, and which
  then fails, is held:** the page waits under the stale line until a
  *Refresh* is answered, where it used to draw the set-up form.
- **A memberships read whose only answer was an empty cache, and which
  then fails, now reads `none`:** the set-up form under the stale line,
  where it used to read `unavailable` with the notice. A household formed
  there is selected once the reopened read lists it.
- **A landed create or join still waits on the reopened read.** With the
  server out of reach the refresh ends at the bound, the selection has not
  moved and the set-up form is still on screen; a second press in that
  time forms a second household. The refresh also opens every other marked
  read in the app, not the household's alone.
- **The page's *Retry* can stand beside the shell's *Refresh*,** as *The
  page's notices and the line* says, and another service's mark shows over
  the memberships notice.
- **`.household-lost` can stand with the stale line.**
- **A page's *Retry* and the shell's *Refresh* still reach different
  reads** (0252). #675's one control for both is not taken.
  *Closed by
  [0329](0329-a-retry-and-the-shells-refresh-open-the-same-reads-the-failed-and-the-stale-alike-and-focus-follows-the-one-that-was-pressed.md):
  the one control for both is taken. A press of either opens the failed reads
  and the marked ones, save the transaction list's own *Retry*; the two
  buttons keep their names.*
- **What a held read costs in metadata callbacks was not measured.** Each
  pending write and each move between the cache and the server is one more
  callback that maps no rows.
- **No smoke stages a server that accepts a connection and never
  answers,** nor the app's persistent cache; see above.
- **The forced-colours cases run locally only,** in ChromeHeadless with
  `--force-high-contrast`. The household's own notes have no edge.
- **The transactions totals' two parts carry no stop** for assistive tech.
- **The goals fingerprint can still cost one generation** on a cold load.
- **A refused first budgets read puts the recap's *on track* line back,**
  by 0253's rule.
- **Nothing is drawn while the comparison's *Retry* is out,** and a refused
  or never-answering comparison read still leaves quietly.
- **The Forecast holds no live read if the one reopen is refused too;** a
  refused first read or *Retry* reopens nothing.
- **The summary's wait is not bounded by time.**
- **No device, screen reader or browser run was made.** The journeys are
  written and read by a later task of the same branch.

*2026-12-31:* The gap that says a page's *Retry* can stand beside the shell's
*Refresh* still holds of what is drawn. It no longer costs a second press
([0329](0329-a-retry-and-the-shells-refresh-open-the-same-reads-the-failed-and-the-stale-alike-and-focus-follows-the-one-that-was-pressed.md)).
