# 252. A live read that stops after it answered keeps its rows, and the shell says they may be old

**Status:** Accepted, implemented · **Date:** 2026-12-18 · **Issues:** #642

Reference documentation lives in [../page-states.md](../page-states.md),
[../one-shot-reads.md](../one-shot-reads.md), [../pwa.md](../pwa.md),
[../dashboard.md](../dashboard.md), [../insights.md](../insights.md),
[../accessibility.md](../accessibility.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

A page that already shows its rows keeps them when its listener later
fails. Until now nothing said that they had stopped updating: one console
warning, and rows that read as live for as long as the page stayed open.
Now the read is held open under a mark, and the shell says once, under the
header of every page it frames, *Some of what's shown may be out of
date.*, with a **Refresh** that opens the stopped reads again. The mark
leaves when a reopened read answers. The finding is a row of tracker #622.

Closes two gaps of
[0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md):
a page that goes stale carried no mark, and the pass-over of a refusal and
an abort was written a second time in the dashboard.

Closes a gap of
[0215](0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md):
stale data carried no mark but the offline line.

It changes one rule those records kept from
[0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
a failure after an answer no longer ends the read. A refusal and an
`aborted` still pass without a word and leave the page as it stood.

## Context

0204 ended every stopped read quietly and kept what the page showed. 0214
gave a read that failed **before** its first answer a state of its own,
and left the other half written down: a listener that stops after it
answered keeps its rows, with one console warning and no notice.

- **Four services ended the read.** `CategoryService`, `GoalService`,
  `RecurringService` and `SearchAnswerHistoryService` caught the stop and
  answered `EMPTY`. The page's subscription completed, and nothing opened
  the read again until the page was left and reopened.
- **The other pages kept what they showed** in an `error` callback:
  Budgets, Reports, the dashboard and import history.
- **Three readers cleared their figures instead.** The dashboard's *vs
  previous period* comparison and AI baseline, the insight chips on
  `/transactions` and the Spending Patterns tab kept what they had only
  through a refusal or an abort. Any other late failure emptied them, or
  failed the tab, though the read had answered. The dashboard tested the
  pass-over in its own words, `keepsWhatItShowed`, beside `readFailed`.
- **The offline line covers one cause.** A lost connection is said in the
  shell (0215). A listener that stops for any other reason was said
  nowhere.

The issue left one thing to decide: whether the page or the shell owns the
mark. The owner chose the shell, once, giving way to the offline line.

## Decision

### Under the services, not page by page

`StaleReadsService` (`core/services/stale-reads.service.ts`), provided in
root, wraps a live read:

```ts
hold<T>(owner: string, read: string, open: () => Observable<T>): Observable<T>
```

Subscribing opens `open()`, and its answers flow through.

- **Before the first answer the read is not held at all.** An error or a
  completion reaches the subscriber as it is, with no warning from here.
  Every failed state of 0214, and each service's `lastStopFailed`, works
  as it did.
- **After an answer, a failure** (`readFailed`) is warned of once through
  `listenerStopped(owner, read)`, marks the read and ends nothing. The
  subscriber hears neither an error nor a completion and keeps what it
  has.
- **A refusal or an `aborted`,** at any time, still reaches the
  subscriber as an error and leaves no mark. So does a completion, as a
  completion.
- **Unsubscribing** closes whichever listener is open and clears the
  read's mark. A caller that takes one answer leaves nothing behind.

`refresh()` opens every marked read again, once each, on the same
subscription. A read's mark clears on its own first answer. One that fails
again keeps its mark and raises `refreshFailed`, with no second warning
for a stop already warned of. A reopened read that is refused or aborted
passes that on and loses its mark. While a refresh is out a second call
opens nothing.

The service knows nothing of Firestore. A read is whatever `open` answers,
and a failure is judged by `readFailed` alone.
*Amended by
[0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
the service still imports nothing of Firestore, and each value `open`
answers says whether the server gave it. Only one that did clears a mark.* Its three signals, `stale`,
`refreshing` and `refreshFailed`, are written outside any reactive
context, since a listener may answer or fail inside its own `subscribe`.

No page needed code of its own for this. That is why the hold sits under
the services: a mark kept page by page would have been one more signal,
one more template branch and one more spec on every surface, and the next
page added would have forgotten it.

### The reads that are held

Fourteen, each wrapped where its service opens the listener:

| Service | Read | Owner in the warning |
|---|---|---|
| `BudgetService` | `getBudgets` | `Budgets` |
| `GoalService` | `getGoals` | `Goals` |
| `CategoryService` | `loadCategories` | `Categories` |
| `RecurringService` | the rules, which the occurrences and the upcoming window pipe from | `Recurring` |
| `SearchAnswerHistoryService` | the saved answers | `SearchAnswerHistory` |
| `SearchHistoryService` | `loadSearches` | `SearchHistory` |
| `ImportHistoryService` | the import history | `ImportHistory` |
| `InsightSnapshotService` | the snapshots | `InsightSnapshot` |
| `TransactionService` | `getTransactions` (and `getByDateRange` over it), `getTransactionsInRange`, `getPeriodCategoryTotals`, `getExpensesInRange`, `getRecentTransactions`, `getTransactionDatesForMonth` | `Transactions` |

In the services that end a stopped read quietly, the hold sits inside the
`catchError` that was already there. A stop before the answer, a refusal
and an abort still reach that catch and end as a completion; a late
failure no longer reaches it.

**Not held:** the household's reads, which have states of their own;
feedback; the security log; row sharing.

### Three readers keep what they showed

The dashboard's comparison and baseline, the insight chips and the
Patterns tab now keep their figures through any stop after an answer.
Their error paths shrink to *answered: keep*: a refusal or an abort
arrives and is let go, and any other failure never arrives, being held.
`keepsWhatItShowed` is gone.

A late failure's console line now names the service that holds the read,
`[Budgets]` or `[Transactions]`, where the dashboard's own callback used
to print `[Dashboard]`. A stop before the answer still reaches the page
and is warned of there.

### One line, in the shell

`StaleLineComponent` (`shared/layout/stale-line`) stands straight after
`app-offline-line` and before the routed page, in the page's column, with
the offline line's look.

- **The paragraph,** `p.stale-line`, is a polite status region that is
  always in the page and empty while nothing is marked, as the offline
  line's is and for the same reason. Marked, it holds a `sync_problem`
  icon, hidden from a screen reader, and `shell.stale`: *Some of what's
  shown may be out of date.*
- **The button** stands outside the region, so the announcement is the
  sentence alone, and is described by it. It reads `common.refresh`,
  *Refresh*, and calls `refresh()`.
- **A refresh that came back failed** changes the sentence to
  `shell.staleStill`: *Couldn't refresh. Some of what's shown may still be
  out of date.*
- **Offline it is empty.** The offline line already says what is shown
  may be out of date, and a refresh could not answer. It is back with the
  connection if the mark still stands.
- **On a client that shut down** the button reads *Reload page* and
  reloads; in the native app there is no button and the sentence goes on,
  on a line of its own, with *Close the app and open it again.*
  ([0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md)).

The host carries `stale-line-shown` only while it speaks. Its look, and
the shell's padding that stands it off the header, hang on that class.

### While a refresh is out

The button carries `aria-busy` and `aria-disabled`, and a press asks for
nothing. It is never disabled outright, which would drop the focus it
holds. A 16px spinner stands where its `refresh` icon stood, in a slot of
the icon's size, so the wait shows and the button is no wider or taller.
The spinner is hidden from a screen reader and loses Material's
`tabindex`, which would nest a focusable thing in the button.

On a gone client the button is never busy: it is the reload.

### A refresh that is never answered gives up

A listener opened on a client whose storage was cleared neither answers
nor fails (0214). Without a bound a refresh opened then would stay out for
good, with a button that does nothing. `REFRESH_BOUND_MS`, 15 seconds
after a refresh starts, closes the listener it opened on every read still
waited for. Those reads keep their marks, `refreshFailed` rises and
`refreshing` falls, so the line says the refresh failed and a later press
can try again. A refresh that settles sooner drops the bound.

### Focus when the button leaves

When the button leaves while it holds focus, focus goes to the page's
heading, `h1.page-title` or else the first `h1`, through
`focusWhenRendered` with `onlyIfDropped`
([0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md))
and a new option, `preventScroll`: focus has to stand somewhere, and the
reader did not ask to be taken to the top of the page. A heading that
cannot take focus is made able to from code. Focus the reader had put
anywhere else stays there.

### Where it is held

- **The service.** `stale-reads.service.spec.ts`: a stop before an answer
  passed through as an error or a completion; one after an answer marked,
  warned of once and ending nothing; a refusal and `aborted` passed
  through with no mark; a refresh opening every marked read once, each
  clearing on its own answer; a failed refresh; a second press opening
  nothing; the mark cleared as the subscriber leaves; reads that answer
  or fail as they open; a caller that takes one answer; and, under *a
  refresh that is never answered*, the bound.
- **Each held read.** The describe *a read held through a late stop* in
  the nine services' specs drives every read through
  `expectHeldThroughALateStop` (`core/services/testing/held-read.ts`):
  the subscriber hears neither an error nor a completion, the signal
  keeps the value it held, the stop is warned of once under the service's
  name and marked, a refresh opens a second listener, and its answer
  clears the mark.
- **The three readers.** *keeps the comparison of a read that answered
  whatever error then reaches it, a late failure being held under the
  stale mark* in `dashboard.component.spec.ts`, and its twins for the
  patterns in `insights.service.spec.ts` and the chips in
  `insight-chips.service.spec.ts`.
- **The line.** `stale-line.component.spec.ts`: the region empty and
  taking no room at rest; the words and *Refresh* in en, ja and tc; the
  button outside the region and described by it; busy while a refresh is
  out, with the spinner in the icon's slot and the button no larger; the
  bound over the held reads themselves; empty offline and back online;
  *Reload page* and the device's words; focus to the heading without a
  scroll, and left alone where the reader moved it; a 280px host at text
  size 1.3; axe. `main-layout.component.spec.ts`, *the stale line*: after
  the offline line and before the routed page in both layouts, in the
  page's column, and off the header by the page's padding once shown.
  `focus-when-rendered.spec.ts`, *prevent scroll*.
- **On the emulators.** `app.smoke.spec.ts` reads the region empty, with
  no button, on every route it walks. `failed-reads.smoke.spec.ts`,
  *keeps the budgets shown when their listener stops after it answered,
  says so in the shell, and a Refresh brings a budget added since*: the
  budgets are read from the emulator, the case fails that listener, a
  budget is added on the server, and *Refresh* opens a real listener that
  brings it. The emulator cannot itself produce the `unavailable` stop,
  so the case injects it.
- **In a browser.** Journey 186 in [../e2e.md](../e2e.md), run on the
  emulators in the desktop browser pane, out of view, and read from the
  DOM, with a stand-in failing every open read but the household's. Its
  ten steps passed, over six routes, four palettes and three languages.
  Not read: the line following a reader from page to page, focus the
  reader had put elsewhere as the line leaves, the fifteen-second bound,
  and the saved searches' and the form's date reads on `/transactions`.

## What was rejected

- **A mark on each page.** Above, under *Under the services*.
- **A fade on the busy button.** `opacity:check` passes part strength
  only on a natively disabled control, and this button stays focusable.
- **Disabling the button while a refresh is out.** Focus would fall to
  the document from the control the reader had just pressed.
- **Showing the line beside the offline line.** The two would say the
  same thing twice, and the second would offer a refresh that cannot
  answer.

## Consequences

- A stopped read is said once, on every page the shell frames, and a
  screen reader hears the words arrive and leave.
- The mark is the app's, not the page's. A stale read of a list the page
  on screen does not show still draws the line there; the sentence says
  *some of what's shown*, which is as much as the shell knows.
- A service that adds a live read wraps it in `hold` with its owner and
  the read's words. A page adds nothing.
- A late failure no longer ends a quiet service's stream, so a page's
  `complete` callback is reached only by a stop before the answer, a
  refusal or an abort.
- A page's *Retry* and the shell's *Refresh* do not reach the same reads.
  *Retry* opens again only the reads that stand failed, the ones that
  stopped before they answered; *Refresh* opens again only the reads
  under a mark, the ones that answered and then stopped. One page can
  hold both at once, as the dashboard does with a failed bills read
  beside a stale budgets read, and a reader there may need both buttons.

## Departures from the issue and the plan

- **The busy cue is a spinner in the button's icon slot.** The plan had
  the button busy by `aria-busy` alone, which showed nothing for up to 15
  seconds.
- **The refresh has a bound.** The plan had none, and a review found
  that a refresh opened on a client whose storage was cleared would never
  settle.
- **Focus goes to the heading whenever the focused button leaves,** not
  only when the line leaves: as the connection goes, and on a device as
  the client shuts down, too. It does not scroll.
- **The reopen words stand on a line of their own.** After a half-width
  space they read wrongly behind a full-width stop in ja and tc.

## Known gaps

- **The mark clears on a reopened listener's first snapshot, and that
  snapshot may come from the cache.** A refresh opened while the server
  still cannot be reached can answer from what the device already holds,
  and the line leaves over rows no newer than before.
  *Closed by
  [0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  each answer of a held read says whether the server gave it, and only
  one that did clears the mark; a refresh the server never answers ends at
  the bound as failed.*
- **A server that cannot be reached raises no error.** The SDK keeps the
  listener open and waits, so only a real stop is marked. The offline
  line covers a connection the app knows is lost; a connection that is up
  and reaches no server is said nowhere.
- **Nothing refreshes by itself,** when a read goes stale or when the
  connection returns. The reader presses *Refresh*.
- **The household's own reads gain no mark,** nor do feedback, the
  security log and row sharing.
  *Narrowed by
  [0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  the household's memberships, own member, household and members reads are
  held. Feedback, the security log and row sharing are not.*
- **One line for every read.** It does not say which rows are old.
- **Not heard:** what a screen reader says as the line arrives. The
  region and its contents are read in the DOM.

*2026-12-31:* on a client that shut down the line no longer waits for a mark.
A shutdown ends a held read with `aborted`, which marks nothing, so a page
that had loaded said nothing at all. With the connection up the line now shows
as soon as the client is known gone, with the same *Reload page* or reopen
sentence, unless a failed state drawn on the page already carries it
([0328](0328-a-client-known-gone-refuses-every-read-and-write-a-save-it-refused-says-to-reload-and-the-shells-line-offers-the-reload-where-no-failed-state-does.md)).
On a client that is running it speaks for a marked read alone, as before.
