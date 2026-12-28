# 203. A confirmed delete outlives its page, the reader sets how long Undo waits, and the count knows what it counted

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #557

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../shortcuts.md](../shortcuts.md), [../period-totals.md](../period-totals.md),
[../insights.md](../insights.md), [../receipt-quota.md](../receipt-quota.md),
[../auth.md](../auth.md), [../account-deletion.md](../account-deletion.md),
[../goals.md](../goals.md), [../analytics.md](../analytics.md),
[../i18n.md](../i18n.md), [../testing.md](../testing.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md),
[../performance.md](../performance.md) and [../e2e.md](../e2e.md).

[0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)
made a confirmed delete wait ten seconds behind an Undo notice, and listed
what it left: a tab closed or an app swiped away inside the window could keep
the row or half-delete it, the ten seconds were nobody's to change, a dialog
let the window run out under it, no keyboard way to Undo was checked, the
insight chips and the header count could still count a row whose delete
waited, and three ways a session ends gave a waiting delete nowhere to go.
#557 gathered them. This record keeps every confirmed delete on the device
until it settles, so the account's next signed-in start there finishes what
its page did not; makes the window's length the reader's, stands it still
under a dialog and gives it Ctrl or Cmd+Z; and has the header count say which
filters and which read it came from, so a waiting row is counted out of
exactly the counts that hold it. The insight chips leave a waiting row out as
the list does.

Closes nine gaps of [0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md):
the tab closed or the app swiped away inside the window, the page killed
after its hide-time flush, the ten-second limit, the dialog over the Undo,
the keyboard way to Undo, the filter change that counted a waiting row one
too high, the reset whose page failed and kept the old count, the goal-linked
row deleted offline, and the sign-out with an offline delete waiting.

Narrows two more of 0197's. The insight chips leave a waiting row out, while
other tabs and the household's members still count it until the delete is
real, which is the deferred delete's premise. A session ended by another
tab's sign-out now keeps its delete for that account's next sign-in, while a
token the SDK revokes is driven by no case.

Amends 0197: the window is the account's to choose, ten seconds by default,
and the sentence a screen reader hears names its length. Two of 0197's
statements are corrected here by record, below: the initial bundle it called
3.96 kB over its warning stood 80 bytes under it at the merge, and the
WebView its notice fix was made for cannot run the app. Applies
[0070](0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md):
the undo window rides the account with the other accessibility preferences.
Applies
[0163](0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md):
its reload on an account change the page did not start freezes the page's
signals on the account that left, which is why a waiting delete asks the SDK
who is signed in before it is sent.

## Context

**What 0197 left, as #557 restates it.** The waiting delete lived in
`PendingDeleteService` alone. The page flushed it as the page was hidden, but
nothing waited for the read, the commit and the steps after it, so a tab
closed inside the window could keep the row; and a page killed after its
flush queued the commit lost the steps the commit's chain would have run,
leaving the row's receipt objects with nothing naming them and its category
budget's stored spent stale. The window was `UNDO_WINDOW_MS`, ten seconds,
for everyone (WCAG 2.2.1). A dialog opened inside it covered the notice and
the window ran on. The notice was reached by Tab only through every row after
the deleted one, and no case or run reached it from the list without a
script. The insight chips counted the row from the month's spending, not
through the page's hidden set. The header count took a waiting row off only
when the window held it or when the filters were the very ones it was
deleted under, so a filter change could count it one too high; a reset whose
page failed kept the previous filters' count; and once a delete settled the
count could rise by one for a moment, because a scroll page publishes the
window without reading a count. A goal-linked row deleted offline came back
with its error, and no spec or run drove it. A sign-out with an offline
delete waiting ended the session with the write queued and nothing after it;
and a session ended another way, by another tab's sign-out or a token the SDK
revokes, gave the delete no door to wait at. The issue proposed a flush on
the auth change, before the reload.

**What a reading of the tree found before any of it was built.**

- The proposed flush cannot work. Another tab's sign-out reaches this one
  through Auth's storage event, which applies the change with its
  before-state callbacks skipped, and `AuthService`'s listener returns at
  `reloadsForForeignChange` before `userId()` moves. A flush there would
  write under the session that replaced the account's and be refused; a token
  the SDK revoked cannot write at all.
- Firestore keeps a write queued offline under the account that left, across
  a sign-out, and sends it at that account's next sign-in. Only the steps
  after the commit are lost with the page.
- The only per-account start work, `armLedgerSweep`, runs once per account
  per session, which would skip a sign-out and a sign-in in the same tab.
- `InsightChipsService` read last month live, in a second listener, though
  its six-month read already held those rows.
- No WebView before iOS 15.4 runs the app. The App target deploys to 15.6,
  and Safari parses `:has()` from 15.4. #559 records the rest: the shipped
  bundle needs iOS 16.4 and the build targets 17.
- The initial bundle stood 80 bytes under its 2.428 MB warning at `6933ef86`
  (2,427,920 bytes), not 3.96 kB over it.

**What 0197 says that was not so, corrected here.** Its record stays as
written; each passage gets a pointer to this one.

- **The initial bundle.** 0197 records the warning as standing 3.96 kB over
  after its commits, and that they do not move it. Its branch's later commit
  `0d59c948`, *perf: the initial budget follows the pending delete and the
  focus indicator*, moved the warning to 2.428 MB in both configurations, and
  at the merge, `6933ef86`, the initial bundle read 2,427,920 bytes: 80 bytes
  under it, as `performance.md` recorded then.
- **The iOS 15 premise.** 0197 keys the notice's lift on a class because
  *iOS 15's WebView before 15.4* drops a rule that holds `:has()`, and its
  second run says the lift was read in the pane's Chromium, not in such a
  WebView. No such WebView runs the app (above). The class-keyed lift stays;
  it is read here in Mobile Safari and in the app's own web view on iOS 26.2.
- **The sign-out wait.** 0197 says a delete confirmed while a sign-out waits,
  left waiting, would meet nobody signed in and never run. It is now kept
  for that account's next signed-in start on the device.
- **The heard sentence** 0197 records, `transactions.deletedWithUndo`, *…
  available for a few seconds.*, is retired; the window's own sentences
  replace it (Decision).

## Decision

**A confirmed delete is kept on the device until it settles, and that
account's next signed-in start there, or its next reconnect, finishes it in a
lazy module; the page that confirmed it holds the row's Web Lock until then.
The window is the account's: 10 seconds, 30 seconds, 2 minutes or until the
page is left. It stands still under any dialog, and Ctrl or Cmd+Z takes the
waiting delete back. The header count names the filters and the read it came
from, so a waiting row is counted out of exactly the counts that hold it, and
the insight chips leave it out.**

### The device keeps a confirmed delete until it settles

`src/app/core/services/pending-delete-store.ts` keeps, under
`localStorage['transactions.pendingDeletes.<uid>']`, one `KeptDelete` per
row: its id, the receipt slots that held an image when the delete was
confirmed (`receiptImageSlots`, tombstones left out), its type and its
category. That is what a finish needs once the row itself is gone, and no
more: no description, amount or note. `PendingDeleteService.defer` now takes
the whole `Transaction`, asks for the row's lock and writes the record before
it returns. It is localStorage, not IndexedDB, because the write must land
before a page that is going away goes; every access is caught, so a private
window, cleared site data or a full storage loses the record and never stops
a delete. A record of another shape, from an older or newer build, is left
out of a read and goes at the next write. The storage helpers follow
`ledger-journal.ts`'s caught pattern and are written again in the store
rather than imported: the journal sits in a lazy chunk, and an import would
have pulled it into the first load.

| How the delete settles | The record | The row's lock |
|---|---|---|
| `'undone'` | forgotten | let go |
| `'deleted'` | forgotten | let go |
| `'failed'` | forgotten: the row is back on screen | let go |
| `'signed-out'` | kept, for that account's next signed-in start | let go |
| still running when the page goes | kept | the browser drops a closed page's locks |
| the app's injector destroyed | kept | let go (`DestroyRef`) |

*Amended by
[0278](0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md):
a delete whose commit landed and whose budget step then failed settles
`'deleted'` and keeps its record, for the budget it still owes.*

The lock is the Web Lock `pending-delete:<uid>:<id>`
(`pendingDeleteLockName`), reached through the `LOCK_MANAGER` token, which is
`navigator.locks` or null. The page that confirmed a delete holds it from the
confirm until the outcome lands, so another tab's start, or a reconnect in
this one, cannot finish a delete whose Undo is still up. Where the browser
has no Web Locks, or the request is refused, throws or waits on another
holder, the delete is still made at the window's end, and nothing is left
unhandled. A lock granted after its delete settled is let go at once. Two
defers of one row while it is unsettled give one record and one request.
`PendingDeleteService.holds(id)` says whether this page still holds a row
unsettled, its delete on its way included.

The account wipe clears the key: `HouseholdService.deleteAll()` calls
`clearKeptDeletes(uid)` beside `clearLedgerDeviceState(uid)`. A sign-out does
not; only the finish and the wipe do.

### The next signed-in start finishes what its page did not

`src/app/core/services/pending-delete-resume.ts`,
`PendingDeleteResume.finishKeptDeletes(uid)`, finishes the account's kept
deletes one at a time and never rejects. For each record it skips a row this
page holds (`holds`), asks for the row's lock with `{ ifAvailable: true }`,
skips the record when the lock is not free, and holds the lock while it
finishes. Under the lock it reads the record again (another tab may have
finished it) and reads the row, where a delete still queued locally reads as
gone:

- **Still stored:** `TransactionService.deleteTransaction(id)`, in full, with
  its household copies, its goal back-out, its receipts and its budget.
- **Already gone**, as a commit queued before its page went leaves it:
  `StorageService.deleteReceiptSlots(uid, id, slots)`,
  `ReceiptQuotaService.invalidateCount()`, and for an expense
  `BudgetService.recalculateBudgetsForCategory(categoryId)`: what the
  commit's chain did not live to do.

Then the record goes, but only while its account is still the one signed in
and the page has not confirmed the row again. It is finished silently: the
reader confirmed the delete, so nothing is shown or announced. A step that
fails, the row's read, its delete or a budget's recalculation, leaves its
record for the next start and is logged with `console.warn` under
`[PendingDeleteResume]`, never handed to the ErrorHandler; each step is safe
to run twice. The receipt sweep is best-effort, as `deleteTransaction`'s own
is: an object storage refuses to delete is left behind and does not keep the
record. Each account keeps its own run chain, so a finish held on a write the
SDK answers only once its account is back never holds up the next account's.

`armPendingDeleteResume()` in `app.config.ts`, its own
`provideAppInitializer` beside `armLedgerSweep`, starts it at each change to
a signed-in account, a sign-out and a sign-in again in the same tab included,
and at each return online with one signed in. It runs online only, from
`whenBrowserIdle`, and the idle task drops itself if the account or the
connection changed meanwhile. `pendingDeleteResumeHooks` spreads the ledger
sweep's hooks and adds a `load` that is the one place the module is named, as
a dynamic import, so the resume stays out of the first load. A kept delete is
finished only on the device that kept it, and never from another.

The hide-time flush stays: a page that is hidden still makes its waiting
delete real at once, and the kept record is what a flush that does not land
in time falls back on.

### A delete whose account has gone sends nothing

There is no flush on the auth change. `PendingDeleteService`'s `finish`
settles `'signed-out'` and sends nothing when nobody is signed in, when
someone else is, or when the SDK's own session no longer names the owner,
`AuthService.stillSignedInAs`, now public. The signals cannot answer that:
after another tab's change `userId()` and `firebaseUser()` stay on the
account that left until the page reloads (0163). The record stays and the
lock goes, so the account's next signed-in start on this device finishes the
delete. A delete still running at a sign-out, offline say, keeps its record
the same way, and Firestore sends its queued write at that account's next
sign-in, where the resume reads the row as gone and runs the steps after it.

A goal-linked row deleted offline still comes back with its error, as 0197
recorded: its delete commits in a transaction with the goal's counter, a
transaction needs the network, and `'failed'` drops the record, so the row is
never deleted later behind the reader's back. It is now pinned by a unit case
and an emulator case.

### The window is the reader's

Settings, in the Preferences card's Accessibility section, offers *Time to
undo a delete* (`settings.undoWindow`): *10 seconds*, *30 seconds*,
*2 minutes* and *Until I leave the page*, stored as
`preferences.undoWindowSeconds` 10, 30, 120 or 0 (`UNDO_WINDOW_SECONDS`). It
is a `mat-select` like the app lock's delay, saved through the section's
`persist`, reported as the setting `undo_window` once the account has saved
it, and described by a hint, `settings.undoWindowHint`: *How long Undo is
offered after you delete a transaction. Leaving this page, switching to
another tab or app, or locking the screen ends it.* `effectiveUndoWindowMs`
reads an offered length, 0 as off, and anything else as the default ten
seconds. A save the account refuses puts the select back to the length the
account holds, as the single-key switch is put back, and reports nothing:
its `[value]` never moved, so change detection would write nothing back.

`defer` reads the length once, as the delete is asked for, from
`auth.currentUser()`; a change made while a delete waits does not move that
delete. Off, no timer is armed: the notice, which has no duration and no
close control, stays until Undo, another notice, another delete or a flush,
and a flush still comes on hiding the page, on leaving it and at every
sign-out door. What a screen reader hears names the length:
`transactions.deletedWithUndoFor`, *Deleted {{description}}. {{action}} is
available for {{length}}.*, with the setting's own label in `{{length}}`,
and, off, `transactions.deletedWithUndoUntilLeft`, *Deleted
{{description}}. {{action}} stays available while this page is open and on
screen.* The ten-second default is heard as *available for 10 seconds* too.
`transactions.deletedWithUndo`, *… available for a few seconds.*, which 0197
recorded as the heard sentence, is read by no code and is retired from en,
ja and tc.

### The window stands still under a dialog

`PendingDeleteService` subscribes once to `MatDialog.afterOpened`, which
pauses the waiting delete, and to `afterAllClosed`, which runs it again; both
end with the service's `DestroyRef`. The service arms a timed window's timer
only while its notice is not held and `MatDialog.openDialogs` is empty, so a
delete asked for under a dialog starts held with its whole window. What is
left is the deadline less the moment the dialog opened. The confirm that
asked for the delete has already left
`openDialogs` when `defer` runs, so its window starts at once. Nothing is
shown or announced again when the last dialog closes: the notice stayed up
under it, unchanged.

### Ctrl or Cmd+Z takes back the waiting delete

`MainLayoutComponent`'s host binds `(document:keydown.control.z)` and
`(document:keydown.meta.z)` to `KeyboardShortcutService.handleUndoHotkey`. It
stands down for an IME composition, Shift (which makes the chord redo), a
repeat, an open dialog, any `.cdk-overlay-backdrop` or `[aria-modal="true"]`
in the document (a menu, a select's panel, a date picker, the phone's
drawer), and a target that keeps typing: a text input, a textarea, a select
or an editable region, where the browser's own undo takes back the typing
(`keepsTypingToUndo`). A checkbox, a button, a closed select's trigger and
the notice's own Undo keep the key working. It then calls
`PendingDeleteService.undoWaiting()`, found through the injector only as the
key is pressed, and claims the event only when a delete came back. Only the
newest delete can wait, since a second `defer` makes the first real. The
palette's Shortcuts section lists it as `shortcuts.undoDelete`, *Take back a
delete while its Undo is shown*.

### The header count says which filters and which read it came from

`TransactionWindowService` publishes `countBasis`, `{ seq, filters }`: the
number of the count read and the filters it was read under. It moves only
when a count lands with its page (a reset, a refresh, a jump) or with a
reset's failed page, never with a scroll page, and `countReadsStarted()`
says the number of the newest read started. `matchesTransactionWhere(row,
filters)` in `transaction-query.utils.ts` holds a row against the very
clauses `buildTransactionWhere` sends: `==`, and `>=` and `<=` on Timestamps
by seconds and then nanoseconds, dotted paths read inside a map. An op it
does not read holds no row, so a waiting row under it stays in the count, as
every other tab counts it.

The page keeps each hidden row as `{ row, settledAt }`. A settled delete is
stamped with `countReadsStarted()`. `hiddenCounted` takes a hidden row off
the count when the filters of the published basis hold it and either its
delete still waits or the count was read before the delete settled; a
settled row is let go once a count read started after it has landed and the
window no longer holds it. Under a filter no count can read (the amount
bounds, tags, a search) the header counts the listed rows instead.

A reset whose first page fails now waits for the count read beside it and
publishes it with the error in one step, so the banner shows the new filters'
count less only the waiting rows they hold. While the first page has failed
and no count stands, the header shows no count at all.

### The insight chips leave out a waiting row

`InsightChipsComponent` takes `exclude`, bound to the page's
`periodTotals.exclude()`, the same set the totals use. `findings` is a
`computed` over the rows of the chips' one read less those ids, so a waiting
row leaves every chip at once and comes back on Undo with no read. Last
month's totals, which a new-category chip needs, are folded from the six
months the chips already read (`periodCategoryTotals`), and the second live
listener, `getPeriodCategoryTotals`, goes; the dashboard is now its only
reader.

### What the first load carries

The initial bundle had 80 bytes of headroom. The store, the lock, the dialog
hold, the shortcut and the matcher are in the first load, because the header
injects `PendingDeleteService` and `TransactionService` already brings
`transaction-query.utils.ts`. The resume is a lazy chunk. Measured as each
part landed, against the warning:

| Part | Over the warning, before → after | Growth |
|---|---|---|
| The count (`27aa2eec` to `f4610331`) | 796 B → 1,259 B | +463 B: the matcher |
| The kept delete (`f225bcec` to `4b3cce0b`) | 1,259 B → 3,673 B | +2,414 B: the store and the lock, then the arming and `holds`, then the session check |
| The window, the dialog hold and the shortcut (`c08d14d5` to `7040ed01`) | 3,673 B → 5,855 B | +2,182 B |

The last row's growth was, as its three commits first measured it: the
resolver and the window, +504 B (`user.model.ts` +336, the service +206, the
taxonomy +18, the minifier's renames −56); the dialog hold, +526 B, of which
+231 B is Material's dialog chunk split in two, the confirm dialog getting an
initial chunk of its own; and the shortcut, +1,154 B (the shortcut service
+648, the palette's row +352, the layout +215, the delete service +79, the
rest of `main` −137 and other chunks −3). The resume's chunk measured
1,838 B at `4b3cce0b`, and no string of it is in an initial file. The
warning moved once for the whole wave, by the house rule, in both
configurations: to 2.442 MB at `26.11.187`, over 2,441,415 bytes, 2,441,474
since the fix that keys the sign-in card's alert by a field, 2,441,568
since the alert slider's focus indicator, and 2,441,750 since the phone
header's hold on keyboard focus, 182 bytes of JavaScript, 250 under the
warning.
[../performance.md](../performance.md#the-budget) records the figure and its
inputs against a clean build of `6933ef86`: there `pending-delete-store.ts`
brought 1,565 B in a chunk of its own, and `pending-delete.service.ts` took
1,230 B, `keyboard-shortcut.service.ts` 1,212 B, the palette 1,523 B,
`transaction-query.utils.ts` 560 B and `user.model.ts` 396 B, each for this
record's parts and #554's beside them.

## What was rejected

- **A flush on the auth change**, before the reload, as the issue proposed.
  The change arrives after the session has moved; the write would be refused.
- **The signing-out tab taking the other tabs' locks** and finishing their
  kept deletes before its own sign-out. The kept record already reaches that
  account's next sign-in, and another tab's Undo may still be up.
- **IndexedDB, or a field on the row, for the kept delete.** IndexedDB is
  asynchronous and may not land before the page goes; a field is itself a
  queued write, and another device could finish a delete whose Undo still
  shows there.
- **A `TransactionService` method for the steps after the commit.** Every
  step is public already, and a method there would have been initial bytes;
  the lazy resume calls them instead.
- **Telling the reader that a kept delete was finished.** They confirmed it.
- **Finishing a kept delete from another device**, or at any start but the
  account's own on the device that kept it.
- **Dropping the hide-time flush** now that a kill is covered, so an Undo
  would outlive a brief switch of tab or app. A delete would then wait for
  that account's next start on that device, which may never come.
- **Keeping an offline goal-linked delete hidden and finishing it at the
  reconnect.** It stays as 0197 recorded it: the row comes back with its
  error.
- **A toggle group for the window.** Four labels do not fit one row at
  320px; the app lock's delay is a select.
- **Showing and announcing the notice again when a dialog closes.** It stayed
  up under the dialog, unchanged, and was announced once already.
- **A key that moves focus into the notice** instead of Ctrl or Cmd+Z, and
  **`ownsTypedKey`** as its field guard: it matches every input, checkboxes
  included, and every overlay pane, the notice's own among them.
- **Keeping the chips' live read of last month**, which would let a waiting
  row of last month still shape the new-category chip.
- **Telling other tabs which rows are hidden.** Each would hide a row that
  Undo in one tab then brings back.

## Consequences

- A confirmed delete leaves a record on the device until it settles. A
  second account on a shared browser profile can read it through the
  browser's developer tools, never through the app: the account's uid, each
  kept row's id, its slot numbers, its type and its category id, which for a
  built-in category names itself. A record a `'signed-out'` settle leaves
  lasts until that account's next signed-in start on that device.
- Every confirmed delete holds a Web Lock while it waits and runs, and every
  signed-in start and reconnect looks for kept deletes at idle, loading one
  lazy chunk.
- `AuthService.stillSignedInAs` is public, and the shared `MockAuthService`
  carries one that follows `userId()`.
- A new account preference, `undoWindowSeconds`; a new value of `setting`,
  `undo_window`, which the settings case holds by running the real
  `validateAnalyticsParams` over it; five new settings keys, two heard
  sentences and `shortcuts.undoDelete` in en, ja and tc;
  `transactions.deletedWithUndo` retired.
- Four global shortcuts where there were three, and a fourth row in the
  palette's Shortcuts section.
- Every `MatDialog` double in a spec that builds the real
  `PendingDeleteService` needs `openDialogs`, `afterOpened` and
  `afterAllClosed`, since the service subscribes to both streams as it is
  made. Two specs do: `transactions.component.spec.ts` and
  `add-affordance.spec.ts`.
- The chips hold one live read instead of two, and follow a change of base
  currency or rates at once rather than at their read's next answer.
- A failed reset's banner waits for its count read, which a slow count
  delays as it already delays a successful reset.
- The date run takes `insight-chips.service.spec.ts` and
  `transaction-query.utils.spec.ts` (`ec81e566`), whose cases hang on a time
  zone: the chips' fold of last month and an `endDate` clause's end of day.
- Bisecting: `fix: a reset whose page fails still shows its own count`
  (`bf6dbcd9`) also carries the empty header count while the first page has
  failed, which its body does not name; and `keeps a delete whose account was
  signed out elsewhere, for that account's next start` arrives with
  `fix: a delete whose account has gone sends nothing and waits for that
  account's next sign-in` (`a629109f`), not with the record's first commit.

What holds it, with the mutations run once by hand as each part landed:

- `pending-delete.service.spec.ts`: `'keeps a confirmed delete under its
  account's key, with its slots, type and category, until it settles'`,
  `'forgets it on Undo, once made and once failed, but keeps it when signed
  out'`, `'keeps a delete still running at sign-out for that account's next
  start'`, `'keeps a delete whose account was signed out elsewhere, for that
  account's next start'`, `'holds the row's lock from confirm until its
  delete settles'`, `'sends nothing when another tab signed the account out
  before this page reloaded'`, `'runs the window the account chose'`, `'arms
  no timer when the account turned it off, and deletes on a flush'`, `'stands
  the window still while a dialog is open, and runs out what was left once
  the last closes'`, `'undoWaiting takes back the waiting delete, false with
  none'` and, per catalog, `` `names the Undo and its length in what is
  heard, in ${locale}` ``. With the record forgotten on `'signed-out'`, three
  cases failed; with the dialog listeners kept past the service's end, one.
- `pending-delete-store.spec.ts`: `'keeps a row's id, the slots that still
  hold a receipt, its type and its category'`, which also reads the raw
  stored text and finds no description or note in it.
- `pending-delete-resume.spec.ts`: `'deletes in full a kept row still
  stored'`, `'sweeps the kept slots, drops the cached quota and recalculates
  the category budget when the row is already gone'`, `'leaves a record
  another tab's lock holds'`, `'finishes nothing whose Undo is still up when
  a reconnect comes inside the window'` and `'finishes the next account's
  kept deletes while the finish of an account that signed out never
  settles'`. A resume that recalculated an income's budget failed one case.
- `app.config.spec.ts`: `'arms the kept-delete finish at each sign-in and
  reconnect, online only'`.
- `auth.service.spec.ts`: `'answers stillSignedInAs from the SDK's session
  once another tab moves it, while the signals stay on the account it
  left'`; `transaction.service.spec.ts`: `'rejects a goal-linked delete
  offline, deleting nothing and backing nothing out'`, green on arrival;
  `household.service.spec.ts`: `'erases the deletes this device kept for the
  account, and only the account's'`.
- `user.model.spec.ts`: `'effectiveUndoWindowMs reads an offered length, 0
  as off, and falls back to ten seconds'`;
  `accessibility-settings.component.spec.ts`: `'saves the undo window chosen
  and reports undo_window'` and `'shows the length the account holds again
  when its save is refused, and reports no change'`, which, before the
  select was put back, failed on the length shown, the select's value and
  the report.
- `keyboard-shortcut.service.spec.ts`: `'Ctrl/Cmd+Z takes back the waiting
  delete, but not in a text field, a composition or under a dialog'` and
  `'stands down while a real select's panel is open, and acts once it has
  closed'`; with the Shift and repeat guard taken out, two cases failed.
  `main-layout.component.spec.ts`: `` `reaches the service on ${chord}, and
  only that handler` ``.
- `transaction-window.service.spec.ts`: `'names the filters and the read its
  count came from, and no scroll page moves it'` and `'takes its own count
  when the first page of a reset fails'`.
  `transaction-query.utils.spec.ts`: `'matches a row exactly as the where
  clauses it builds'`, a case per field, and `'holds no row under a clause op
  it does not read, so a waiting row stays in the count as every other tab
  counts it'`; a matcher whose fallback held every row failed one case.
- `transactions.component.spec.ts`: `'counts a waiting row out of a new
  filter that holds it beyond the first page'`, `'does not count a settled
  row back in before a count read after its delete lands'`, `'leaves the
  count out beside the title while the first page has failed and no count
  stands'` and `'hands the insight chips the rows it hides'`; without the
  page's return while the first page has failed, three cases failed.
- `insight-chips.service.spec.ts`: `'leaves out the rows the page hides while
  their delete waits, and counts them again on Undo'` and `'folds last month
  from the six months the chips read to the totals its own live read
  answers, at each bound and for each kind of row'`, which built the real
  `TransactionService` and was green in three time zones before the listener
  went.
- `src/app/features/transactions/delete-undo.smoke.spec.ts`, under the
  emulators, nine cases where 0197 left one: `'header equals the filtered
  server count less the waiting row after a filter change inside the
  window'`, `'holds the header steady from confirm through the delete's
  refresh, with the row trimmed by a scroll'`, `'keeps the row stored while
  the palette covers the notice past the window'`, `'brings the row back by
  Ctrl+Z pressed from the list, with no focus set by script'`, and, in
  `'a delete its page did not live to settle'`, `'makes, at the next start,
  a delete a killed page kept'`, `'sweeps the receipts and recalculates the
  budget of a kept delete whose commit landed'`, `'finishes at the next
  sign-in a delete queued offline at sign-out'` and `'keeps a waiting delete
  through a sign-out the page did not start, sends nothing, and makes it at
  the next sign-in'`. A page that counted a hidden row only while the window
  held it read `(57)` for `(56)` and `(130)` for `(129)`; a resume that left
  a stored row failed the killed page's and the sign-out's cases; one with no
  receipt sweep failed the landed commit's and the offline sign-out's; a
  `finish` without the session check failed the sign-out's; the dialog's
  pause taken out failed the palette's; the `control.z` binding taken out
  failed the Ctrl+Z case.
- `src/app/core/services/goal-link.smoke.spec.ts`: `"brings a linked row
  deleted offline back with the error, deleting nothing and backing nothing
  out of its goal"`, which a linked delete sent down the plain path fails.

## What the browser runs found

### Run 1, on 25 November 2026

Emulators only, as Alex, served from this branch's checkout, on the pane's
own size, 529 × 708 (the phone layout), unless a step names an emulated one;
light, English, text size 1. Journey 129 in [../e2e.md](../e2e.md) was
driven three times that day, and journey 123's delete and Undo steps were
driven again as a regression.

**Journey 129, first attempt** (09:40 to 09:57, at `2e696db5`). The pane
reported itself displayed while its page read `visibilityState` `'hidden'`,
and every screenshot, every two seconds of its wait and some keys turned the
page visible and hidden again within 1 to 49 ms. Each flip ended hidden,
which is the page's own hide-time flush: it made a waiting delete real at
once, as it should, and ended the window. Read:

- **A delete writes its record.** With real keys, the record
  `{"id":…,"slots":[],"type":"expense","categoryId":"family"}` was in the key
  at the confirm, beside *Deleted … Undo is available for 10 seconds.* The
  pane's next flip made the delete real: the record went and the row read
  404. **Pass** for the record; a second delete from the console, then
  **Undo**, emptied it (diagnostic-grade).
- **The resume of a stored row.** A record written for a stored row, then a
  load: 404 1.3 s after the load began, the key gone, no notice, no log line.
  **Pass.**
- **A row already gone, with a receipt.** A record written for a row whose
  document had been deleted over REST, its budget's spent raised by $10.00
  as a stand-in for the app's own add: 0.6 s later the spent was back down by
  the row's $10.00 and Storage listed nothing of the row. **Pass.**
- **The top category's chip** (three rows, the month's largest): one deleted,
  the chip gone and `periodTotals.exclude()` holding the row; Undo, the chip
  back
  (diagnostic-grade: the confirm and Undo by `click()`).
- The eight steps that need a window to hold across several actions (the tab
  close, *30 seconds*, *Until I leave the page*, `n` and the dialog's hold,
  Cmd+Z, the Tab counts, the Expense switch through a scroll, the two-tab
  sign-out) were not driven.

**Journey 129, simulated** (13:28 to 13:49, at `9a0c5bf7`). On the owner's
word the eight steps ran in the same pane behind a page-only shim that held
`visibilityState` at `'visible'` and stopped `visibilitychange`, `pagehide`,
`freeze` and the window's `blur` before the app heard them. **Every step is
diagnostic-grade.**

- **The page gone inside a 2-minute window:** the tab reloaded with the
  delete waiting; 200 for 5 s, then 404 with the key gone, silently.
- **30 seconds:** 200 at 12.18 s, 404 at 31.20 s; the delete called 30.002 s
  after the sentence was heard.
- **Until I leave the page:** heard *… Undo stays available while this page
  is open and on screen.*; no timer; the notice up and the row 200 at 31.2 s;
  404 0.36 s after **Return** on the bottom navigation's *Dashboard*. A real
  tap on it first did nothing: **D129-1**, below.
- **`n` inside the window:** the window stood at 9,915 ms under *Add
  Transaction* and the row read 200 at 15.08 s. Escape left the quick add
  open, as its `disableClose` means; its **Cancel** closed it, the window ran
  again with 9,914 ms left, and **Undo** brought the row back.
- **Cmd+Z** (a real key from the pane, on this Mac; Ctrl+Z was not
  pressed): from the row, *Restored …*; in the search box,
  `defaultPrevented` `false`, the
  record kept and the notice up. The box's own undo of the typing was shown
  only by `execCommand('undo')`, since the pane's key carries no editing
  command.
- **The Expense switch:** the header read `(71)` where the server held 72
  expense rows with the waiting one among them; through ten scrolls that
  loaded the rest of the list it never read `(72)`, and only Cmd+Z brought
  `(72)` back.
- **Two tabs:** a sign-out in the second tab inside the first's window
  reloaded the first onto `/login` with the record kept and its lock let go;
  the row read 200 through it. After the sign-in the row read 404, and 0.7 s
  later Storage listed neither of its receipt objects. The shim held the
  first tab visible behind the second; a tab put behind another is hidden,
  and its hide-time flush makes the delete real at once, so the reading
  stands for two windows side by side, not for two tabs of one.

A second reading doubted two of them, the tab close (a reload, not a close)
and the Tab count (a list still loading), and they were driven again.

**Journey 129, two steps again** (14:06 to 14:29, at `9a0c5bf7`), behind a
narrower shim that let `pagehide` and `freeze` through.
**Diagnostic-grade.**

- **A real tab close, twice:** the row read 200 at once after each close, so
  no flush landed. The next page's idle task ran about half a second after
  its load; the row read 404 0.95 s and 0.57 s after the load, and the key
  went 0.92 s and 0.87 s after it. On the second close the resume's own
  `deleteTransaction` was logged from its stored-row branch, 0.51 s after
  the load.
- **The Tab count, on a list that had reached its end:** 70 presses from the
  landing row to Undo at 1024 × 768 and 143 at 375 × 812, every press one
  stop, Undo last, `:focus-visible` on it. A phone row holds two stops, its
  menu button and its own button, and the bottom navigation five more. Focus
  resting on Undo held the window: `remainingMs` read the same twice, seconds
  apart.

**Journey 123's delete and Undo, again** (from 07:25, at `f5551f29`): the
desktop menu by keys, Undo, a window waited out with an emptied slot (one
Storage delete, for the slot that held an image; 200 at 9.25 s, 404 from
10.31 s), a window cut short by leaving, the phone's menu in dark (the notice
from 692 to 740, the bottom navigation's top at 748), the swipe door, a
reload, and a sign-out inside the window: **Pass** at each. The heard
sentence now reads *… Undo is available for 10 seconds.* where the journey
was written with *for a few seconds*.

**Found:**

- **D129-1. On a phone, a notice's overlay pane covered the bottom
  navigation**, so no tab and not *+* took a tap while any notice was up:
  after a delete, the whole window, and with *Until I leave the page* as long
  as the page stood. The lift above the bar is a margin inside the notice's
  pane, and the pane took pointer events; on `origin/main` since `77ceb1d2`
  and kept by `fe8855f0`, not this branch's. Fixed by `bf4ae10c`, *fix: the
  bottom nav takes a tap while a notice stands above it*: the phone's pane
  lets taps through and the notice takes them back, the lift unchanged.
  Its case, in `7015ba0c`, is `main-layout.component.spec.ts`'s `"lets a tap
  on each of the bar's tabs and on Add reach it while a notice with an action
  stands above the bar on a portrait phone, where Material marks the
  notice's pane as a handset's, the notice's own Undo still taking one"`.
  Read again that evening (20:13 to 20:35): `elementFromPoint` at each of
  the five bar items answered the item, a real tap on *Transactions* reached
  it, and a real tap on *Undo* brought the row back. Read again from 23:22
  to 23:38: a real tap on *Dashboard* under a standing notice navigated.
  **Pass**. What it leaves is under Known gaps.

The rest the journeys read held. The venue's own readings, a page the pane
turned hidden at a screenshot and a first tab whose close reached no
listener, are the pane's, not the app's.

### The device runs, on 26 November 2026

Recorded in [../e2e.md](../e2e.md#device-journeys), on an iPhone 17
simulator, iOS 26.2.

- **D3, Mobile Safari against the emulators.** With *2 minutes* chosen, a
  row deleted at phone width: the notice's bottom at about 704pt, the tab
  bar's top at about 712pt. Safari's tab closed from its overview inside the
  window: 200 at each read after the close; the page opened again: 200, then
  404 within about five seconds. **Pass**, for the resume. No flush on hiding
  the page landed, and whether one ran is not read without Web Inspector.
- **D4, step 3, the app's own web view, signed in to production.** A row
  added for the read and deleted at phone width: the notice's bottom at about
  768pt, the tab bar's top at about 777pt, no overlap; **Undo** inside the
  window brought it back. This is the lift read in a WKWebView, which
  0197's second run could read only in the pane's Chromium.

### Run 2, on 28 November 2026

The same venue, at `e34a7112`, journey 129 after the regressions. The pane
reported itself hidden throughout, and its page turned
`hidden` between evaluations, so every step of journey 129 that holds an
Undo window, 1, 2 and 5 to 12, ran behind the journey's narrower page-only
shim, laid after each load, and is diagnostic-grade; steps 3 and 4 hold no
window and ran without it.

- **Step 1.** Undo by a real Enter, which run 1 could not read: the record
  `null`, the row back in its place.
- **Step 2.** The row stayed 200 after a real tab close, the closing page
  hearing `pagehide` and then `visibilitychange`, which the shim stopped;
  404 0.95 s after the second tab loaded.
- **Step 3.** 404 0.71 s after the load, where run 1 read about 1.3 s; the
  step now reads *within two seconds*.
- **Step 4.** The budget's `spent` from 70.49 to 60.49 and the row's
  Storage object gone by 0.66 s.
- **Step 5.** 200 at 12 s, 404 at 30.16 s, the delete called 30.006 s after
  the announcement.
- **Step 6.** *… stays available while this page is open* heard; a real
  click on the bottom navigation at the mobile preset, 404 0.39 s after it.
- **Step 7.** `remainingMs` held at 9742 while *Add Transaction* was open,
  the row 200 at 15 s, and *Cancel*, then Undo, brought it back. In the
  first try the `n` reached the page while the confirm was still closing,
  the shortcut's open-dialog guard ignored it, and that row's window ran out.
- **Step 8.** Cmd+Z prevented from the list and from a menu button, and not
  in the search box.
- **Step 9.** 42 presses to Undo at 1024 and 49 at 375, one stop each, Undo
  last and `:focus-visible`, focus on Undo holding the window. Run 1's 70
  and 143 were made on another row: the count follows where the deleted row
  stood, which the step did not name and now says.
- **Step 10.** The header read *(68)* against 69 stored, never *(69)*
  through ten wheel scrolls, and *(69)* again after Cmd+Z.
- **Step 11.** The sign-out in tab B reloaded tab A onto `/login`, the
  record kept, the lock released and the row 200 throughout; signed in
  again, 404 at 1.34 s and both objects gone at 1.85 s.
- **Step 12.** The chip gone with the row left out and the header one
  lower; Undo brought both back.

**Journey 123 again, under *When it runs*.** Its steps held what they
prove. The re-drive at `85f9a75d` timed step 9's sign-out inside the window,
which the first pass had not: the delete deferred at 05:01:29.354Z with its
timer due at 05:01:39.360Z; *Sign Out* clicked at 30.073 and
`flushBeforeSignOut` calling the finish at 30.074; the row 200 at 30.138 and
404 from 30.251, 9.1 s before the timer was due; `/login` at 30.539.
Journey 132's seventh step read D129-1's fix again at 529 × 708, a notice
raised in the page (diagnostic-grade): `elementFromPoint` answered
*Dashboard*, *Transactions*, *Add*, *Budgets*, *Reports* and *Undo*, and a
real click on *Dashboard* reached `/dashboard` within 100 ms.

**The first load.** With the fixes the first pass asked for, the initial bundle
read 2,441,750 bytes (JavaScript 2,409,347, stylesheet 32,403, in 63
initial files), 250 under the 2.442 MB warning: the phone header's focus
listener and its guard, the one fix in the first load, took 182 bytes over
2,441,568, all JavaScript.

**Found:** no defect of this record's. Two of journey 129's written
figures were run 1's, and its steps 3 and 9 now say what holds.

## Departures from the issue

- **The finish is proved on the resume module's spec, not on
  `PendingDeleteService`.** The criterion asks for a spec on the service.
  The finish lives in `pending-delete-resume.ts` so that it stays lazy, and
  `pending-delete-resume.spec.ts`, with the four emulator cases of `'a delete
  its page did not live to settle'`, holds it; the service's spec holds the
  record it keeps.
- **No flush on the auth change.** The issue proposes one; it cannot work
  (Context), and the kept record finishes the delete at that account's next
  sign-in instead.
- **The goal-linked row deleted offline still comes back.** The issue lists
  it as a gap; it is kept as it was, and pinned.
- **The heard sentence names the length, the ten-second default included**,
  and *Until I leave the page* is heard as *while this page is open and on
  screen*, since hiding the page ends it too. The issue asks for the length
  to be the reader's, not for new words.
- **The chips fold last month from the rows they already hold**, one live
  read fewer. The issue asks only that they be fed the hidden set.
- **While a reset's first page has failed and no count stands, the header
  shows no count.** The issue asks for the new filters' count above the
  error banner, which it shows whenever the count landed.
- **The notice was not read in an iOS 15 WebView.** None before 15.4 runs
  the app, and the floor is #559's to settle; the lift was read in Mobile
  Safari and in the app's own web view on iOS 26.2 instead.

## Things that only became apparent while building

- **`disableNetwork` does not stop a Firestore transaction.** With it on, a
  linked delete's transaction still reached the emulator and committed. The
  offline case reads instead through a second client of the same app name,
  over the persistent cache the first filled, pointed at a port the browser
  refuses (10080); its delete fails `'unavailable'` after five attempts.
- **What a killed page is in Karma.** The page's injector destroyed, which
  lets its locks go, its client deleted, and its window held so no timer is
  left; the next start a second client signed in as the same account, over
  the same localStorage and IndexedDB. A real tab close is journey 129's and
  D3's.
- **A page whose lock was refused still runs its window**, so the resume
  skips every row this page holds, not only where the browser has no Web
  Locks.
- **A row can be confirmed again while the resume reads it.** The resume
  checks `holds` again after its read and before it forgets the record.
- **The SDK answers a write only while its account is signed in.** One run
  chain for all accounts let a finish held on an offline sign-out's write
  hold up the next account's; each account now has its own.
- **A same-tab sign-out and sign-in is a new start.** Hence the arming on
  every change to a signed-in account, not once per session.
- **A read started before a delete can land after it.** Event coalescing can
  put off change detection, and with it the delete's refresh, so a settled
  delete is stamped with the reads started, not with the basis published.
- **A narrower filter never moves a row further down a date-ordered list.**
  The emulator case starts narrow, deletes, and widens inside the window, so
  the row lands 56th of 57, past the first page.
- **The window trims only past 125 rows** (`MAX_WINDOW` plus `BATCH_SIZE`),
  so the scroll case seeds 130 rows; at 60 the window never trims.
- **A local named `hidden` shipped a rule.** Tailwind read `!hidden` in
  `markDeleted` as a class and built `.\!hidden`; the local is `entry` now.
- **The quick add is `disableClose`.** Escape leaves it open; Cancel is its
  exit, as the run found.
- **Material splices the confirm out of `openDialogs` before its
  `afterClosed` subscribers run**, so a delete starts its window as the
  confirm closes without a branch of its own.
- **The overlay guard reads the document, not the event's target.** Focus
  stays on a select's trigger while its panel is open. It reads
  `.cdk-overlay-backdrop` rather than `-showing`, which the CDK adds in an
  animation frame a hidden page never runs.
- **The palette case waits a real ten seconds.** `effectiveUndoWindowMs`
  offers nothing shorter, and a faked clock would fake the SDK's timers too.
- **D129-1 was on `main` before this branch**, met only once a window could
  stand long enough to try the bar under it.

## Known gaps

### The kept delete

- **A delete whose commit landed but whose budget step then failed settles
  `'failed'`.** `deleteTransaction` commits and sweeps the receipts, then
  awaits the budget's recalculation; if that rejects, the row is shown again
  though it is gone, the record is dropped and the recalculation is lost.
  Closing it needs `deleteTransaction` to say its commit landed, and a
  decision on what the reader is told.
  *Closed by
  [0278](0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md):
  the service says its commit landed, the row stays gone, the record is
  kept as a recalculation owed, and the reader is told nothing.*
- **A row confirmed again while the resume's own `deleteTransaction` reads
  it** is deleted under the page's Undo, which then announces the row
  restored; the record stays for the page.
  *Closed by
  [0310](0310-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
  the finish tells the page of its delete, and an Undo over such a row says
  it came too late.*
- **The finish is per device.** A delete kept on a device is finished only
  when that account next starts signed in there; until then the row stays on
  the server, and every other device and tab shows it.
- **The resume checks `userId()`, not the SDK's session.** If another tab
  moves the session in the middle of a finish, a refused budget write keeps
  the record, but a kept income's refused receipt sweep is swallowed and its
  record forgotten. Reasoned, not run.
- **A token the SDK revokes** inside the window is driven by no case.
- **The receipt sweep is best-effort.** An object storage refuses to delete
  is left behind, as 0007's Known gaps record; the server sweeps of ADR 0204
  take what the client leaves.
- **The lock request carries no abort signal.** A request another holder
  keeps stays queued until it is granted and then let go; meanwhile another
  tab's start skips that row.
  *Closed by
  [0310](0310-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
  the request carries a signal, and letting go aborts it.*
- **No case pins the `provideAppInitializer` line** that hands
  `armPendingDeleteResume` to the app, as none pins `armLedgerSweep`'s; the
  arming itself is pinned.
  *Closed by
  [0310](0310-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
  `app.config.spec.ts` runs `appConfig`'s initializers, and three arm.*
- **`'locks' in navigator` in the app's own web view** was not read; Web
  Inspector would. Mobile Safari on iOS 26.2 ran the resume in D3.

### The window

- **With the window off, an earlier delete that failed is not reported**
  while the untimed notice of the next stays up: its row comes back with no
  word until that notice goes. Heard at once, shown late, or both, is a
  decision not yet taken. `'waits as long as that Undo has no window, an
  hour on included, and names the failed row once its notice goes'` pins the
  wait.
- **A new length applies once the profile write is acknowledged**, and
  offline only at the reconnect, since the preference reaches
  `currentUser()` after the write. The app lock's delay behaves the same. An
  optimistic merge in `AuthService` would close it.
  *Closed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)
  for the window: the delete's reader is given the pick from the moment it
  is made, with no merge into the profile. The app lock's delay is as it
  was.*
- **A notice opened from inside a dialog takes the Undo notice's place**,
  and the delete is made though the dialog is open, timed or off. `'still
  makes the delete when a notice opened from inside the dialog takes the Undo
  notice's place, the window timed or off'` pins it. Keeping the delete
  waiting and showing the notice again once the dialog closes would close
  it, at the price of a second announcement.
- **Every window ends early** when the page is hidden, when another notice
  takes its place, or when another row is deleted. The hint and the untimed
  sentence say the first; the timed sentences say none of them.
  *Closed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
  the timed sentence names all three.*
- **Undo is last in the Tab order**: 70 presses at 1024 and 143 at 375 on
  journey 129's list in run 1, and 42 and 49 from another row in run 2.
  Ctrl or Cmd+Z is the short path. Under a modal dialog
  neither a pointer nor Tab reaches Undo; the hold keeps the delete waiting,
  and the chord stands down there too.
- **Safari's own Cmd+Z outside a field**, which reopens a closed tab, is left
  to Safari when no delete waits.

### What still counts the row

- **Other tabs and the household's members count the row until the delete is
  real.** It is the deferred delete's premise: only the page that confirmed
  it holds the hidden set.
- **A row edited on another device after the page loaded it** is matched on
  the page's copy, so the header can be one off either way until Undo or a
  count read after its settled delete.
- **A count read started while the delete was in flight** leaves the header
  one low until the next count lands.
- **A device whose time zone changes between a count read and the match**
  could move the end-of-day bound the matcher reads; no case or run has done
  it.

### Runs and readers

- **Journey 129 is diagnostic-grade.** No step ran with the page in view;
  the hide-time flush winning a real tab close was shown only by the first
  attempt's flips, and a real Ctrl+Z, an IME composition on a device and
  the search box's own undo from a real key were not driven.
- **What a screen reader says** was read only from the app's announcer, and
  **no native reader has read the ja and tc words** of the window, its hint,
  the two heard sentences or the shortcut's label.
- **D129-1's remainder:** the pass-through answers only where Material marks
  the notice's pane a handset's, a portrait window under 600px, so a narrow
  window that is not portrait still has the pane over the bar, and the case
  rests on a breakpoint double that answers every query true. The audit
  drafts it with a notice whose long label holds Undo off a 320px screen, as
  [F12](../ui-audit/ledger-2026-11.md#f12-a-notice-on-a-phone-can-hold-undo-off-the-screen-and-in-a-narrow-window-that-is-not-portrait-it-still-covers-the-bottom-bar).
  *Closed by
  [0236](0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md):
  the pass-through is keyed on the shell's mark and the notice's own pane,
  so it answers wherever the bar shows; a second case holds a window under
  600px that is wider than it is tall, with Material's query answered
  false; and a long word in a notice breaks, so Undo stays inside a 320px
  window.*
- **Nothing has run on iOS 15.** This Mac runs only iOS 26.2, and whether
  iOS 15 can run the app at all waits on the floor #559 asks to be settled.
  `notification.service.spec.ts` still names the premise in a case title,
  `"keys its lift over the bottom nav on a class, not on :has(), which iOS
  15's first WebViews drop"`.
