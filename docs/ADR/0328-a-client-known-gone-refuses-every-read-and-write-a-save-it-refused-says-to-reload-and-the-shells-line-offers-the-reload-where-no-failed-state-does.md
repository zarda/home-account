# 328. A client known gone refuses every read and write, a save it refused says to reload, and the shell's line offers the reload where no failed state does

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #675, #708, #716

Reference documentation lives in
[../page-states.md](../page-states.md#a-client-that-shut-down),
[../one-shot-reads.md](../one-shot-reads.md),
[../receipt-import.md](../receipt-import.md) and [../i18n.md](../i18n.md).

Clearing the site's storage under an open page shuts the Firestore client
down, and no read or write of that page can be answered again until it is
reloaded. The failed states of the app knew that and offered the reload. The
rest of the page did not: rows that had loaded stood there with nothing said
about them, and a save sent from them was never answered, or failed with a
sentence that asked the reader to try again. Every call is now refused at
once, a save that was refused says to reload, work that can wait for the
next start is kept for it, and the shell says the same where nothing else on
the page does.

Closes two gaps of
[0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md):
writes and the one-shot reads it had left were not guarded, and a page that
still showed what it had was told nothing.

Closes a gap of
[0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md):
one-shot reads and writes were not guarded.

Amends
[0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md):
the shell's line speaks on a client that shut down with no read marked.

Amends
[0307](0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
the global error handler still says *Error*, but not of a save this client
refused.

Keeps 0251's rule that a one-shot call never sets the flag, and its reload in
every failed state. Keeps the kept record of
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)
and the landed mark of
[0278](0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md),
and the hand-back of
[0301](0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md),
which now has one more reason to be made.

## Context

- **What 0251 guarded was two calls.** `getPage` and `countDocuments`
  refused at once on a client known gone. Every other one-shot read and
  every write still went to the SDK, which on a client whose storage was
  cleared can leave a call unanswered for good: a save's button stayed busy,
  and a delete stayed hidden with nothing said (0278 read one).
- **A page that had loaded was silent (#675).** A shutdown ends each open
  listener with `aborted`, which passes without a word (0204), so no read is
  marked and the stale line had nothing to speak for. The reader learned of it
  from the first press that failed.
- **A failed save named the wrong remedy (#675).** Each notice asked for
  another try or for a look at the connection. Neither helps.
- **The household's ledger check blamed an index.** A missing index and a
  terminated client share the code `failed-precondition`, and the log line
  told a maintainer to deploy an index that was there.
- **A queued receipt would have paid for it.** Each drain on such a page
  fails, and three failures take a receipt out of tries.

## Decision

### Every call asks first

`ClientGoneService.assertRunning()` throws `ClientShutDownError` once the
client is known gone. It opens every call of `FirestoreService` that would
reach the SDK: the document, collection, page, count and aggregate reads, the
two that ask the server, the listeners, each write, the batch, the
transaction and the wait for pending writes. The caller gets a rejected
promise, never a throw, and nothing is queued on the client. `AuthService`
writes the profile without `FirestoreService`, so it asks for itself: before
the read of the profile, again before a new one is written, and before a
field of it is.

The error carries the code the SDK gives, `failed-precondition`, so readers
that judge a failure by its code go on as they did. Code that has to know the
shutdown from a missing index asks `isClientShutDown(error)`
(`core/utils/firebase-error.utils.ts`), which follows `cause` through an
error raised over this one. The SDK's own `failed-precondition` does not
answer to it.

The ledger check names the shutdown in its log and counts nothing. A pass
after the reload compares.

### A save the client refused says to reload

`FailedSaveWordsService.words(error, own)` answers the sentence a save's
notice is raised with: its own, or, where the client refused it, the one
Spending Patterns already had, *This page lost its connection to your data.
Reload to carry on.*, and in the native app *Close the app and open it
again.* in place of the reload. The `catch` of each save passes through it.
The global error handler does too, for the calls nothing catches, with
*Error* as its own words.

Work of several writes that was cut off partway keeps its own words and adds
the sentence after them (`sayCutOff`), up longer for the second: the split
that follows an edit, a restore, *Delete all transactions*. A change of
currency whose amounts were not all recalculated has words for this case
alone, *Your new currency is saved, but not every amount was recalculated,
and reloading won't finish it.*, since nothing takes that work up again.

### Work the next start can do is kept for it

- **A confirmed delete** whose record stands on the device ends `kept`
  when its commit fails on a client that has gone, whatever the error. The
  row stays off the list, the record stays, and a neutral notice says
  *Reload the page to finish deleting …*, or on a device *Close the app and
  open it again to finish deleting …*. The next start makes the delete. With
  no record on the device it is *failed*, as before, and the row comes back.
  A delete that landed with its budget owed is still 0278's.
- **A queued receipt** goes back `pending` with no try spent, wherever in
  its turn the client went: before the read, during it, after the wait for a
  provider, or among its rows, whose count is kept. *Sync Now* marks and
  sends none, leaves the time of the last sync alone, and says the reload
  sentence after whatever it says of receipts out of tries. A reconnect says
  nothing of it.

### The shell's line speaks where no failed state does

The stale line shows, with the connection up, once the client has gone, with
no read marked: *Reload page* on the web, the reopen sentence and no button
on a device. It stands aside while a failed state on the page already carries
that way out.

`ClientGoneService.wayOutOffered` answers that. A component that can carry
it calls `offersWayOut(shown)`: `app-load-failed` while it has an action,
the `/transactions` page for its list and its totals, `/household` for its
notice, Spending Patterns for its failed tab. After each render the service
asks whether one that is shown stands in the document, has a box and is not
hidden. The look starts with the first component that asks to be counted, so
a page with nothing that can fail pays for none. Spending Patterns' banner,
an icon over cards that stay, does not count itself.

### Where it is held

| What | Spec |
|---|---|
| The flag, the refusal and what counts as drawn | `client-gone.service.spec.ts`, *whether the page holds the way out* among them |
| Every call refused, none queued, the flag never set by one | `firestore.service.spec.ts`, *clientGone* |
| The same against the emulators: twelve calls refused and the server's row unchanged | `firestore.service.smoke.spec.ts`, *on a client that shut down* |
| The shutdown told from the SDK's own code | `firebase-error.utils.spec.ts`, `ledger-share.service.spec.ts` |
| The profile | `auth.service.spec.ts`, *on a client known gone*, and `auth.service.smoke.spec.ts` |
| A save's words | `failed-save-words.service.spec.ts`, `global-error-handler.spec.ts`, and a case in the spec of each place that raises them |
| The delete | `pending-delete.service.spec.ts`, *refused by a client known gone (#675)*, and *on a client that has shut down (#675)*, six cases of a delete the next start's finish had taken up as the client went: refused, it ends kept with its record unmarked, or restored with the record gone where Undo was pressed; made but for its budget step, it never ends kept and its record is marked landed; `pending-delete-resume.spec.ts`, *leaves a delete to its page, which keeps it, when the client shuts down as the finish deletes the row (#675)*; `delete-undo.smoke.spec.ts` makes it at the next start |
| The queue | `offline-queue-processor.service.spec.ts`, *on a client known gone (#675)*; `offline-queue.service.spec.ts` and `queue-sync-notice.service.spec.ts`, *on a page whose Firestore client has shut down* |
| The line | `stale-line.component.spec.ts`; `failed-reads.spec.ts`, *under the shell's stale line, on a client that shut down*, over the tabs of `/budgets` and Reports; `dashboard-shutdown.smoke.spec.ts` |

## What was rejected

- **Sending the write and waiting.** It is what the page did. The SDK may
  never answer, and nothing bounds the wait.
- **Telling the refusal by its code.** A missing index has the same one, and
  its reader would be told to reload for good.
- **Asking whether the client has gone, instead of the error, in a save's
  words.** A save can fail for a reason of its own on such a page, and its
  own words are the true ones then.
- **A one-shot call that sets the flag.** 0251 refused it: the code is
  ambiguous there in a way a listener's refusal as it opens is not.
- **Counting a failed state for as long as its component lives.** It was
  built so first. The bodies of `/budgets`' tabs live on out of the document
  while another tab is open, so a tab nobody saw kept the line silent over
  rows that stood on screen. A review found it.
- **The line beside every failed state.** Two offers of one reload, one above
  the other.
- **Calling the delete *failed* and putting the row back.** The device holds
  a record the next start acts on, so the row would leave again by itself.
- **Charging the queue a try.** Three presses of *Sync Now* on one stale page
  would retire a receipt that nothing is wrong with.
- **The reload sentence alone over work cut off partway.** It reads as if
  all of it had landed, or none.

## Consequences

- No save on a client known gone waits for an answer that will not come.
- A new call that reaches the SDK outside `FirestoreService` asks
  `assertRunning()` itself, as `AuthService` does. A new `catch` that raises
  a save's notice passes its error through `words`.
- A page that draws a failed row of its own calls `offersWayOut`, or the
  shell's line will stand over a row that offers the same thing.
- What the shell's line means has widened: *Some of what's shown may be out
  of date* now stands over rows no read was marked for.

## Known gaps

- **A client that goes with no listener open is not known gone** until one is
  opened. A call made before then gets the SDK's own error, if any, and its
  caller's own words.
- **The recalculation of amounts after a change of currency is not taken up
  after a reload.** The rows it had not reached are converted as they are
  read until the currency is changed again.
- **A restore and a CSV import count each row they could not write as
  skipped**, and say so without the reload sentence. A failed export and a
  failed account deletion keep their own sentences too.
- **Pausing a rule, pinning an answer, and keeping, applying or removing a
  search have no words of their own.** The global handler says the reload
  sentence for them, and it raises one notice in ten seconds, so a refusal
  soon after another uncaught error is only logged.
- **The write of `lastLoginAt` has no guard of its own.** It follows a read
  that has one, and nobody waits for it.
- **Read in a browser in part, and on no device.**
  [Journey 261](../e2e.md#261-a-client-that-shut-down-says-to-reload) reads
  the shell's line page by page, a refused setting, a form that stays open
  and a delete finished after the reload, in a window that stayed out of
  view. A second tab that takes the client, a queued receipt, a phone and a
  screen reader are unread there, and the native words are the specs' alone.
- **The Japanese and Chinese sentences** have not been read by a native
  reader.
