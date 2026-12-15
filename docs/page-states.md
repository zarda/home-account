# Page states: loading, empty, failed, offline and nothing to act on

A page that reads data is in one of four states while it has no rows to
show: it is still loading, the read answered with nothing, the read failed,
or the read never mattered because the action it feeds has nothing to act
on. Around all of them the shell says when the app is offline. Each state
has one component or one pattern, one set of words and one rule for when it
shows, so a failed read never looks like an empty account and an empty
account is never told to adjust its filters.

Why each rule is the rule, and what was turned down, is in four records:
[ADR 0214](ADR/0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)
(failed reads and a client that shut down),
[ADR 0215](ADR/0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md)
(offline and a save that waits),
[ADR 0216](ADR/0216-an-empty-state-is-a-sentence-case-title-one-sentence-and-a-button-and-a-new-account-is-not-told-to-adjust-filters-or-welcomed-back.md)
(empty and loading states) and
[ADR 0217](ADR/0217-an-action-with-nothing-to-act-on-is-disabled-with-its-reason-and-delete-all-stays-for-a-household-member.md)
(actions at zero). How a live read ends quietly is
[one-shot-reads.md](one-shot-reads.md) and
[dashboard.md](dashboard.md#when-a-read-fails); the first-run welcome is
[onboarding.md](onboarding.md); the catalog's rules are [i18n.md](i18n.md).
This document is the part you need when adding a page, a card or an action.

## The five states

| State | Shows when | Component or pattern | Role | Words |
|---|---|---|---|---|
| Loading | the page's read is out and it has nothing to show yet | `app-loading-spinner` with a `message` | the spinner is named by the message | a line that names what is loading, ending in `…` |
| Empty | the read answered and holds no row | `app-empty-state` | `status`, polite | a sentence-case title, one sentence, a button where the action exists |
| Failed | the page's own read stopped before its first answer, and the stop is a failure | `app-load-failed` | `alert` on the sentence | a sentence that names the read, and *Retry* |
| Offline | `PwaService.isOnline()` is false | `app-offline-line`, once, in the shell | `status`, polite | `shell.offline` |
| Nothing to act on | what an action acts on is known to count 0 | `disabled` with `disabledInteractive`, and a reason line | the reason is the control's description | a sentence that says why |

A template tests them in that order, loading first:

```html
@if (isLoading()) {
  <app-loading-spinner [message]="'budget.loading' | translate" />
} @else if (loadFailed() && budgets().length === 0) {
  <app-load-failed [message]="'budget.loadFailed' | translate" (retry)="retry()" />
} @else if (budgets().length === 0) {
  <app-empty-state ... />
} @else {
  ...
}
```

## Loading

`app-loading-spinner` takes a `message`, shows it under the spinner and
names the spinner with it. With no message the spinner is named
`common.loading` and shows no words, so a page passes one that says what is
loading:

| Page | Key | en |
|---|---|---|
| Dashboard | `dashboard.loadingData` | *Loading dashboard data…* |
| Transactions | `transactions.loading` | *Loading transactions…* |
| Budgets | `budget.loading` | *Loading budgets…* |
| Recurring | `settings.loadingRecurring` | *Loading recurring transactions…* |
| Goals | `goal.loading` | *Loading goals…* |
| Reports | `reports.loadingData` | *Loading report data…* |
| Spending Patterns | `insights.computing` | *Looking for patterns…* |
| The category manager | `settings.loadingCategories` | *Loading categories…* |
| Import history | `import.loadingHistory` | *Loading history…* |
| Household | `household.loading` | *Loading your household…* |

Every value writes its ellipsis as the one character `…`; `npm run
i18n:check` fails a catalog value that holds three dots
([i18n.md](i18n.md#how-a-string-gets-checked-260)). No spinner stands in a live
region.

A page that shows a shared list keeps the spinner off while that list
already holds rows: `/search-history` draws it only while
`history.answers()` is empty.

## Empty

`app-empty-state` takes `icon`, `title`, `description`, `headingLevel`,
`size`, and `actionLabel`, `actionIcon` and `(action)` for its button.

- **The title is in sentence case in en**, one capital and a name's own
  (*No recurring transactions*, not *No Recurring Transactions*).
- **The sentence ends with a terminal mark** in en, ja and tc. One that
  opens a list drawn under it ends with a colon.
- **A button stands wherever the action exists**, and reads the word the
  same action carries on the page's header. Budgets' header and empty
  state both read `budget.addBudget`; Recurring's both read
  `settings.addRecurringShort`. The table of buttons is in
  [onboarding.md](onboarding.md#empty-states).
- **An empty state that names no account state needs none.** The states
  left without a button are an offline or a failed read, a period with
  nothing to count, and the insights that need more history.

`empty-state-titles.spec.ts` lists every key a shell template passes as a
title (`EMPTY_TITLE_KEYS`) and as a sentence (`EMPTY_SENTENCE_KEYS`), and
the sentences that open a list (`OPENS_A_LIST`). **A new empty state adds
its keys to those lists**; nothing finds a key that was left out.

### An account with no rows, and a list with none

`/transactions` has two empty states and tells them apart by one fact, the
list's `accountHasRows` input:

| `accountHasRows` | Title | Sentence |
|---|---|---|
| false | `transactions.noneYet`, *No transactions yet* | `transactions.noneYetHint`, *Add your first transaction to get started.* |
| true, the default | `transactions.noTransactions`, *No transactions found* | `transactions.adjustFilters`, *Try adjusting your filters or add a new transaction.* |

No rows at all wins over the filters: an account that holds nothing reads
the first row whatever is set, and an account with rows reads the second
on an empty list, the default month included. The page keeps the fact from
the server's answer to its oldest-row read, an add, a shown row and a
landed delete
([one-shot-reads.md](one-shot-reads.md#the-oldest-row-read-is-also-whether-the-account-holds-a-row)).
While a delete's Undo is offered the row still exists, so the list keeps
the second row's words.

## Failed

`app-load-failed` (`shared/components/load-failed`) takes:

| Input or output | Holds |
|---|---|
| `message` (required) | the sentence, already translated |
| `actionLabel` | the button's words; `common.retry` when left out |
| `actionIcon` | `refresh` by default; null or empty shows none |
| `showAction` | false draws the sentence alone |
| `(retry)` | the button was pressed |

The sentence is a `role="alert"` span, and the button is described by it,
so its name stays *Retry* and a screen reader hears what would be retried.
The host carries the class `load-failed` and the button
`load-failed-retry`.

### When a page shows it

`readFailed(error)` in `core/utils/firebase-error.utils.ts` is the test of
a failure: true unless the error is a refusal (`permission-denied`) or
`aborted`. A page shows the failed state when all of these hold:

1. **its own read never answered**, in this load;
2. **the stop passes `readFailed`**;
3. **it holds no rows to show**, where its list is a shared one.

So:

| The read | The page |
|---|---|
| fails before its first answer | shows the failed state |
| fails after it answered | keeps its rows, shows nothing new; one console warning |
| is refused, or ends `aborted`, at any time | stays as it stood; no word |
| fails, while a shared list already holds rows another door read | shows those rows |

Every load clears the state before it opens the read.

### Two ways to learn of the failure

**A read whose error reaches the page** sets the state in the `error`
callback. Budgets, Reports, the dashboard and import history do:

```ts
private loadBudgets(retried = false): void {
  let answered = false;
  this.isLoading.set(true);
  this.budgetsSub = this.budgetService.getBudgets().subscribe({
    next: () => {
      const first = !answered;
      answered = true;
      this.isLoading.set(false);
      if (first && retried) this.focusAfterRetry();
    },
    error: (error: unknown) => {
      this.loadFailed.set(!answered && readFailed(error));
      this.isLoading.set(false);
      if (!answered && retried) this.focusAfterRetry();
    }
  });
}
```

**A read its service ends quietly** arrives as a completion.
`CategoryService`, `GoalService`, `RecurringService` and
`SearchAnswerHistoryService` catch a stopped listener and answer `EMPTY`,
and each records in that catch whether the stop was a failure, as the
getter `lastStopFailed`. Many pages and dialogs hold those reads at once,
so the getter is one fact for all of them and is true for one instant.
**Read it only inside your own subscription's `complete`, and only when
that subscription never received a `next`:**

```ts
complete: () => {
  this.loadFailed.set(!answered && !!this.goalService.lastStopFailed);
  this.isLoading.set(false);
  if (!answered && retried) this.focusAfterRetry();
}
```

Do not bind a template to the service, and do not read the getter anywhere
else: it may be another caller's stop.

### The dashboard and Reports

Their period rows are `TransactionService`'s one shared list, written only
by an answer, so rule 3 is turned round: after a period's read fails
without answering, a period change included, that list holds another
period's rows or another page's. Each page keeps `periodReadFailed` and
shows the failed state whatever the list holds. Reports draws it in the
bodies of Trends, Categories, Monthly and Forecast, whose actual line is
drawn from those rows, and keeps the tab strip and Patterns; the dashboard
draws it where the totals stand and leaves the
spending chart and the insights card out
([dashboard.md](dashboard.md#when-a-read-fails)).

### Retry and focus

`retry()` clears the state, lets go of the old subscription and runs the
load again with `retried` set. *Retry* leaves the page as the read opens,
so once that read lands the page hands focus on with `focusWhenRendered`
and `onlyIfDropped`: to the first loaded control, else the empty state's
button, else *Retry* again when the read failed again.

```ts
private focusAfterRetry(): void {
  focusWhenRendered(this.focus, ['.budget-grid .menu-btn', 'app-empty-state button', '.load-failed-retry'], {
    onlyIfDropped: true,
  });
}
```

Reports draws a different body under each tab, so it names no control of
its own. Its `focusAfterRetry` looks for the first control in the body of
the tab shown, then for that tab's own label in the strip, then for
*Retry*:

```ts
private focusAfterRetry(): void {
  const control = ':is(button, a[href], input, select, textarea, [tabindex="0"]):not([disabled])';
  focusWhenRendered(
    this.focus,
    [`.mat-mdc-tab-body-active ${control}`, '.mat-mdc-tab[aria-selected="true"]', '.load-failed-retry'],
    { onlyIfDropped: true }
  );
}
```

On the Analysis tab the body's first control is the *Show as table* button
under Spending Analysis's trend, so focus lands there once the read lands;
before that button, the body held no control and focus went to the tab's
label. `failed-reads.spec.ts` holds it, *hands focus to the analysis's table
toggle on Retry, the first control the body it loaded has* ([ADR 0249](ADR/0249-a-chart-has-a-name-a-table-of-its-points-and-a-second-cue-for-each-series.md)).

On the Monthly tab the answer turns on the table's width. The container of
the *Monthly Details* table is a scroll region, with `tabindex="0"`, only
while the table runs past it
([accessibility.md](accessibility.md#a-region-that-scrolls-takes-focus-a-name-and-its-keys)).
Where it does, as on a phone, the container is the body's first control and
takes focus. Where the table fits, the container is no tab stop, the body
has no control, and focus goes to the tab's label, which is the list's own
next choice: the order above is the same at every width.
`failed-reads.spec.ts` holds both, under *A period's read that fails at its
listener (#564)*, *under Reports*: *hands focus to Monthly Details' scroll
region on Retry in a page too narrow for the table, where the region is the
body's first control*, in a page 320px wide, and *hands focus to the Monthly
tab's label on Retry in a page the table fits, where its container is no tab
stop and the body has no control*, in one 1100px wide
([ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)).

### A client that shut down

Clearing the site's storage under an open page shuts the Firestore client
down. `FirestoreService.clientGone` turns true and stays true, and from
then on every `subscribeTo*` read ends at once with `failed-precondition`,
which passes `readFailed`. A page needs nothing more: its failed state
shows, never a spinner. Its *Retry* fails again at once, since only a
reload brings a new client. The Spending Patterns tab alone knows this
(`InsightsService.needsReload`) and offers *Reload page* through
`PAGE_RELOAD`; on a device, where that seam is null, it says to close the
app and open it again and draws no button
([insights.md](insights.md#when-the-tabs-read-stops)).

### Every surface and its failed sentence

| Surface | Sentence key | en | Latched in | Shown |
|---|---|---|---|---|
| Budgets tab | `budget.loadFailed` | *Couldn't load budgets* | `error` | while the shared list is empty |
| Recurring tab | `settings.recurringLoadFailed` | *Couldn't load recurring transactions* | `complete` | in place of the empty state |
| Goals tab | `goal.loadFailed` | *Couldn't load goals* | `complete` | in place of the empty state |
| The category manager | `settings.categoriesLoadFailed` | *Couldn't load categories* | `complete` | above its list, in place of the empty state |
| Reports: Trends, Categories, Monthly, Forecast | `reports.loadFailed` | *Couldn't load report data* | `error` | whatever the shared rows hold; under Forecast, in place of the whole forecast |
| Reports: Forecast | `reports.forecastLoadFailed` | *Couldn't load the forecast* | `complete`, per horizon | in place of the empty state and the projection, once the period's read has answered |
| Reports: Spending Patterns | `insights.errorTitle`, action `insights.retry` | *Could not load your insights*, *Try again* | `InsightsService.hasFailed` | in place of the cards |
| Spending Patterns, client gone | `insights.clientGoneTitle`, action `insights.reload` | *This page lost its connection to your data. Reload to carry on.*, *Reload page* | `InsightsService.needsReload` | in place of the cards |
| Spending Patterns, client gone, on a device | `insights.clientGoneReopen`, no action | *This page lost its connection to your data. Close the app and open it again.* | the same, with `PAGE_RELOAD` null | in place of the cards |
| The dashboard's totals | `dashboard.loadFailed` | *Couldn't load this period's figures* | `error` | where the totals stand; chart and insights not drawn |
| The dashboard's Recent Transactions | `dashboard.recentLoadFailed` | *Couldn't load recent transactions* | `error` | in the card, in place of rows and empty state |
| `/import/history` | `import.historyLoadFailed` | *Couldn't load import history* | `error` | in place of the empty state |
| `/search-history` | `aiSearch.historyLoadFailed` | *Couldn't load saved answers* | `complete` | while the shared list is empty |
| The transaction list | `transactions.loadMoreError`, button named `transactions.retryList` | *Couldn't load transactions* | its own, `windowSource.loadError()` | its own row, not the component |
| `/household` | `household.unavailable` | *Your household couldn't be loaded.* | its own | its own row, not the component |

Surfaces with no failed state of their own: the dashboard's Upcoming
Bills over a failed rules read, its Budget Progress over a failed budgets
read, and the goals its AI Insights card reads.

## Offline

`app-offline-line` is the first element of the shell's scroller on every
route the shell frames. Its `p.offline-line[role="status"]` is always in
the page, empty and taking no room while online, and holds `shell.offline`
while `PwaService.isOnline()` is false. **A page adds no offline line of
its own.** Two pages say something more specific, in a status region of
their own, and keep it: `/household` (`household.offline`) and `/ai`'s line
about queued images (`aiPage.offlineWarning`). [pwa.md](pwa.md#the-shells-offline-line)
has the detail.

### A save that waits

A form that awaits its own write stays open for as long as the device is
offline, since Firestore queues the write and leaves its promise pending.
`pendingSave()` in `core/utils/pending-save.ts` gives it the words. In
short, as the budget form binds it:

```ts
readonly pending = pendingSave({ submitting: this.isSubmitting });
```

```html
<button mat-stroked-button type="button" (click)="onCancel()">
  {{ pending.cancelLabel() }}
</button>
<button mat-flat-button color="primary" type="submit"
        [disabled]="form.invalid && !isSubmitting()"
        [attr.aria-busy]="isSubmitting()">
  {{ pending.buttonLabel('budget.createBudget' | translate) }}
</button>
```

- The submit button is disabled only while the form is invalid and nothing
  is being saved, so focus stays on it during a save; the form's submit
  turns a second press away.
- `buttonLabel` reads the form's own label, *Saving…* online, and *Saving…
  waiting for a connection* while waiting. The waiting words are announced
  once.
- `cancelLabel` reads *Close* while waiting.
- The form's close path calls `pending.closedWhileWaiting(notice)` before
  it closes, with a sentence of its own that says the save will still land
  (`budget.savedWhenOnline`, `transactions.savedWhenOnline`,
  `about.feedback.sentWhenOnline`). A dialog that Escape or the backdrop
  can close calls it from `beforeClosed`.
- A form whose submit does work that is not queued before its write
  (loading rates, uploading a receipt) passes an `issued` signal and sets
  it when the write has been handed to Firestore; until then the form says
  *Saving…* and nothing of a connection.

The budget form, the transaction form and the feedback dialog use it. A
form that closes at once and hands its write to its page (goal, recurring,
category) has nothing pending to say.

**A save that lands says so, once.** The transaction form and the budget
form raise a notice when a save closes them: *Added {description}* or
*Saved {description}* beside **View**, and *Budget {name} created* or
*Budget {name} saved*
([accessibility.md](accessibility.md#announcements)). A save that was
waiting when the form was closed has already been spoken for by
`closedWhileWaiting`, and when it lands the reader may be on any page, so
each form keeps a `closedUnsaved` flag, set by Cancel and the header's
close (and, in the transaction form, by its hand-offs to the long-receipt
capture and to the import page), and a save that finds it set raises no
notice of its own. A failure is still reported, since the save the reader
was told would land did not. A save that lands while the waiting form is
still open closes it and says what was saved, and nothing of waiting
([ADR 0222](ADR/0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md)).

## Nothing to act on

An action whose subject is known to count 0 is disabled, stays reachable,
and carries its reason:

```html
<button
  mat-stroked-button
  [disabled]="noReceiptImages()"
  disabledInteractive
  [attr.aria-describedby]="noReceiptImages() ? imagesReasonId : null"
  (click)="openReceiptImageManager()"
>
  ...
</button>
@if (noReceiptImages()) {
  <p class="action-reason" [id]="imagesReasonId">{{ 'receiptImages.noneYet' | translate }}</p>
}
```

- **`disabledInteractive`** keeps the control in the tab order, so its
  reason can be reached and heard.
- **The reason is a visible line** beside the control, and the control's
  `aria-describedby` names it. Both are present only while held. The id
  is numbered per instance.
- **The handler returns first** when its condition holds: a held control
  still receives a press.
- **Unknown is not zero.** A count still loading, or one the server would
  not give, leaves the action offered. Test `=== 0`, never falsy.
- **A control that is also disabled while it works** (an export running)
  is plainly disabled then: bind `disabledInteractive` to the zero
  condition alone.

| Action | Held when | Reason key |
|---|---|---|
| Reports' *Export* | the period's read is out | `reports.exportLoading` |
| | the period's read failed | `reports.exportLoadFailed` |
| | the period holds no row | `reports.exportNothing` |
| The export dialog's *Export* | it was opened over no transactions | `reports.exportNothing` |
| `/data`'s *Full Backup* | every kind that has a count counts 0 | `settings.nothingToBackUp` |
| `/data`'s *Transactions CSV* | transactions count 0 | `settings.noTransactionsToExport` |
| `/data`'s *Manage receipt images* | the image count is 0 | `receiptImages.noneYet` |
| `/data`'s *Delete All* | transactions count 0 and the index names no household | `settings.noTransactionsToDelete` |

*Delete All* at zero transactions stays enabled for an account whose index
names a household, ended memberships included, or whose index could not be
read, and is then described by `settings.deleteAllHouseholdOnly`
([data.md](data.md#actions-with-nothing-to-act-on)).

## How to add a page

- [ ] **Loading.** Pass `app-loading-spinner` a message that names what is
      loading, from a key in all three catalogs, ending in `…`.
- [ ] **Empty.** A sentence-case title, one sentence with its stop, and a
      button where an action exists, named as the header's button is. Add
      both keys to `empty-state-titles.spec.ts`.
- [ ] **Failed.** A `loadFailed` signal; a per-load `answered` flag; the
      state set in `error` with `readFailed(error)`, or in `complete` from
      the service's `lastStopFailed`; cleared as each load starts.
- [ ] **The template branch** stands after the spinner and before the
      empty state, with a sentence key of the page's own in three
      catalogs.
- [ ] **A shared list.** If the rows are a service's signal other doors
      fill, show the failed state only while it is empty; if the rows are
      one list reused across periods, show it whatever the list holds.
- [ ] **`retry()`** clears the state, unsubscribes and loads again with
      `retried` set.
- [ ] **Focus after Retry** through `focusWhenRendered` with
      `onlyIfDropped`: the first loaded control, the empty state's button,
      then `.load-failed-retry`.
- [ ] **Offline.** Nothing: the shell's line covers the page. Add a line
      of the page's own only for something the shell's sentence does not
      say, in a `role="status"` region.
- [ ] **A form that awaits its write.** `pendingSave`, the four bindings
      above and a notice key.
- [ ] **An action over a count.** `disabled` with `disabledInteractive`,
      `aria-describedby`, the reason line, the handler's early return, and
      unknown left enabled.
- [ ] **Specs.** A surface in `failed-reads.spec.ts` over the page's real
      service; cases for the empty state's words and button; `npm run
      i18n:check`; `npm run build`, which is what type-checks a template.

## Where it is tested

| File | Holds |
|---|---|
| `src/app/failed-reads.spec.ts` | every surface mounted over its real service and a listener that fails: the failed state, silence over a refusal and an abort, rows kept after an answer, Retry and focus, a shared list's rows, a period or horizon change, the dashboard's two Retry buttons |
| `src/app/core/services/testing/failing-listener.ts` | `failingListener()`, the stand-in a spec hands to `subscribeToCollection`: it emits rows as it opens if given any, `emit` delivers a later snapshot and `fail` an error inside the Angular zone ([testing.md](testing.md#a-read-that-fails-at-its-listener)) |
| `src/app/shared/components/load-failed/load-failed.component.spec.ts` | the component: alert, description, output, labels, layout |
| the four services' specs, *a listener that stops* | `lastStopFailed` read inside the subscriber's own `complete` |
| `src/app/core/services/firestore.service.spec.ts`, *clientGone* | both signs of a shutdown, and a read ended at once on a client known gone |
| `src/app/failed-reads.smoke.spec.ts` | on the emulators, a terminated client: Budgets, Goals and the dashboard show their failed state; a read the rules refuse leaves the page on its empty state |
| `src/app/page-states.smoke.spec.ts` | on the emulators, a new account: none yet on `/transactions` before a row and after its delete is past Undo; `/data`'s actions and Reports' *Export* held at zero and offered above it; a budget saved with the network disabled waits, closes with its notice and is stored once the network returns |
| `src/app/shared/components/empty-state/empty-state-titles.spec.ts` | sentence-case titles in en, a title in ja and tc, a terminal mark on every sentence in three languages |
| `src/app/shared/layout/offline-line/offline-line.component.spec.ts`, `main-layout.component.spec.ts`, `app.smoke.spec.ts` | the line, its place in the shell, and the empty region on every route the walk opens |
| `src/app/core/utils/pending-save.spec.ts` and the three forms' specs | the waiting words, the one announcement, *Close*, the one notice |
| `reports.component.spec.ts`, `export-dialog.component.spec.ts`, `data-management.component.spec.ts` | each action at its zero, while loading and unavailable, and *Delete All* in a household |
| [e2e.md](e2e.md) journeys 142 to 147 | the same in a browser against the emulators |
