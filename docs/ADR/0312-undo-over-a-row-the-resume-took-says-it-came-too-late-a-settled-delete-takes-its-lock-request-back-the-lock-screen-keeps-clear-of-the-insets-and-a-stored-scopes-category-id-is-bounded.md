# 312. Undo over a row the resume took says it came too late, a settled delete takes its lock request back, the lock screen keeps clear of the insets, and a stored scope's category id is bounded

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #621, #693

Reference documentation lives in [../app-lock.md](../app-lock.md),
[../testing.md](../testing.md), [../auth.md](../auth.md),
[../period-totals.md](../period-totals.md),
[../dashboard.md](../dashboard.md), [../smart-search.md](../smart-search.md),
[../accessibility.md](../accessibility.md) and
[../emulator-blind-spots.md](../emulator-blind-spots.md).

Nine lines the whole-app audit and one follow-up list left on the kept
delete, the lock screen, the theme and the rules. A row confirmed again
while the kept deletes' finish was deleting it was deleted under the page's
Undo, and the Undo said it was restored. A delete's request for its row's
lock stayed queued behind another holder after the delete had settled. The
theme service never took its system-preference listener off. The lock
screen padded a flat 24px on a device with a notch. No case ran the line
that hands the kept deletes' finish to the app, none finished a landed
delete from a second client, no axe pass read `/lock`, and no emulator case
ended a session under an open page and read what the page kept. A stored
answer's scope took a category id of any length. These are lines of #621
and #693, which stay open for the rest of what they list, and rows of
tracker #622.

Closes three gaps of
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md):
a row confirmed again while the resume deleted it was announced restored,
the lock request carried no abort signal, and no case pinned the
`provideAppInitializer` line.

Closes a gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
`ThemeService`'s system-preference listener was never taken off. Narrows
one more: the lock screen is read by axe in a smoke spec of its own; the
walkthrough itself still opens no `/lock`.

Closes a gap of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md):
row A13, the lock screen's flat 24px padding, was neither fixed nor filed.

Narrows a gap of
[0278](0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md):
a landed record is finished from a second client on the emulators; that no
receipt slot is swept there is still held by unit cases only. Narrows a gap
of
[0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
a session ended under the open dashboard is driven on the emulators; every
other page, and every code but `aborted` and `permission-denied`, is still
held over fakes.

Keeps what [0146](0146-an-icon-that-carries-a-label-is-not-hidden-and-a-category-id-is-never-empty.md)
rejected, a non-empty bound on the stored scope's category id, and what
[0157](0157-a-transaction-is-private-until-its-owner-shares-it-and-a-household-sees-a-faithful-copy.md)
decided, that a household copy's category id is bounded as its row's is.
Keeps 0203's kept record, its lock names and its silence over a finished
delete, and 0278's landed mark.

## Context

- **Undo over a row already deleted.** `PendingDeleteResume.finishOne`
  leaves a row alone while a page holds its lock. A reader who restores a
  row and confirms its delete again while the finish is already inside
  `deleteTransaction` for that id gets an Undo over a row that is being
  deleted. Pressing it unhid the row and announced it restored; the next
  read took the row away.
- **A lock request nobody took back.** `holdLock` asked
  `navigator.locks.request(name, callback)` and let go only once granted.
  While another holder kept the name the request stayed queued after the
  delete had settled, and was granted and let go in turn only when that
  holder finished; meanwhile a third tab's start saw the name wanted and
  skipped the row.
- **A listener left on.** `ThemeService` added a `change` listener to
  `matchMedia('(prefers-color-scheme: dark)')` and never removed it;
  `AccessibilityService` removes its own. Each spec that built the service
  left one more on the page's media query.
- **`/lock` on a notched device.** `.app-lock` set `padding: 24px` and
  `min-height: 100dvh`. In the installed iOS app the web view runs under the
  status bar and the home indicator, and every other full-page surface pads
  by `max(<gutter>, var(--safe-*))`.
- **Lines no case ran.** `app.config.spec.ts` held what
  `armPendingDeleteResume` arms and not that `appConfig` calls it. The
  emulator cases finished a landed record over the page's own Firebase
  client. `app.smoke.spec.ts` never opens `/lock`, and its component spec
  ran no pass. `dashboard-shutdown.smoke.spec.ts` shut Firestore down; a
  sign-out under the page was a fake's `permission-denied`.
- **An unbounded id.** `answerScopeValid` asked only that
  `scope.categoryId` be a string. #454 asked for `size() > 0` on every
  category id; 0146 gave the row's and the plans' ids that bound and
  rejected it for the stored scope.

## Decision

### Undo asks what the finish made of the row

`finishOne` hands the promise of its own `deleteTransaction` to
`PendingDeleteService.finishingKept(id, made)` before it awaits it. The
service keeps what that delete came to, by row id: `made`, `owed` for a
`DeleteLandedError`, or `failed`. `takeBack` waits for it when one is kept
for the row:

| The finish's delete | Undo |
|---|---|
| made, or landed with its budget owed | the row stays hidden and the delete settles as `too-late`; an error notice says *Couldn't restore {description}: it was already deleted* (`transactions.undoTooLate`) |
| made, with the account that asked no longer the one signed in by then | nothing is said; the delete settles `signed-out` and its record is kept for that account's next start |
| failed | the row is restored, as before, while the account that asked is still the one signed in; with it no longer signed in by then nothing is announced, the delete settles `signed-out` and its record is forgotten, since its reader took it back |
| none kept for the row | the row is restored, as before |

Signed in is asked one way in both tables (`signedInFor`): the page's
signal names the account that asked and the SDK's session still does
(`AuthService.stillSignedInAs`), so nobody signed in, another account, and
another tab's sign-out that this page's signal has yet to follow all count
as no longer signed in. The failed row of this table first read the signal
alone, and an Undo under another tab's sign-out announced the row restored
(2026-12-29).

The window ending, or a flush, asks the same question before it deletes
(`finish`):

| The finish's delete | The page's own delete |
|---|---|
| made | none is sent; the delete settles as `deleted-before` and its record goes |
| made, with the account that asked no longer signed in by then | none is sent; the delete settles `signed-out` and its record is kept for that account's next start |
| landed with its budget owed | none is sent; the delete settles as `deleted-before` and its record ends marked landed, for the next start to recalculate (0278) |
| failed | the row still stands and is deleted here, for the account still signed in |
| none kept for the row | deleted, as before |

The wait for the finish's delete stands among the deletes a flush waits on,
so a sign-out door still signs out after it. A second
`deleteTransaction` over the row would have read it as gone, recalculated
nothing and forgotten the record a budget step still owed.

`too-late` is an outcome of its own because the row left the server before
it, not with it. The page marks a deleted row against the count reads
started so far and lets it go once a later read lands
(`hiddenCounted`, 0203); after a too-late Undo the published count already
lacked the row and no mutation followed to start another, so the header
stayed one too low. The page now refreshes the window on `too-late`, and
tells the list (`deleteTooLate`), which hands on the focus the Undo notice
drops as it leaves: to the neighbours of the place the row left from, as a
row leaving does (`focusAfterDelete`), and only focus that dropped or was
in that notice.

`deleted-before` is the window's own end over the same row. It first
settled as `deleted`, which the page read as a delete of its own with a
mutation behind it: none followed, and the header stayed one too low just
as it had after the late Undo. The outcome is told apart, the page
refreshes the window on it as on `too-late`, and nothing is said or
handed on, the Undo notice having left on its own.

The sentence goes through `reportFailures`, as a failed delete's does, so
it waits while another row's Undo is up and never takes that Undo down. An
entry is forgotten when the finish's delete fails, when it ends with no
delete of this page waiting on the row, and when the page's own delete of
the row settles.

### A settled delete takes its lock request back

`holdLock` passes an `AbortSignal` with the request, and letting go aborts
it. A request still queued when the delete settles, by Undo, by its
window's end or by the app going, leaves the queue at once; a request
already granted is let go as before. The abort's rejection is caught by the
same release.

### ThemeService takes its listener off

`initSystemPreferenceListener` registers a named listener and removes it in
`DestroyRef.onDestroy`.

### The lock screen pads by the larger of its gutter and the inset

`.app-lock` pads each edge `max(24px, var(--safe-<edge>))` and is at least
`100dvh` tall, as it was, with a `100vh` declaration added before it for a
browser with no `dvh`. With no inset it draws as it did.

### A stored scope's category id is held to 64 characters

`answerScopeValid` asks `s.categoryId.size() <= 64`, the length
`planCategoryAt` holds a plan's category ids to. An empty id still passes:
it names no category. The scope is frozen on update, so a record stored
before the bound keeps its pin and its refresh.
`SearchAnswerHistoryService.recordAnswer` and `recordFilter` create no
record when the scope's id is longer than
`SEARCH_SCOPE_CATEGORY_ID_MAX_LENGTH` (`search-answer.model.ts`); the
question is answered all the same and takes no slot in the history. The
length is asked only before a create, after the lookup of a record of the
same question and scope: one already stored with a longer id is refreshed
when its question is asked again, as the rules allow.

### Where it is held

| Line | Spec | Case |
|---|---|---|
| Undo too late | `pending-delete.service.spec.ts`, *a row whose kept delete the resume makes real under its Undo* | sixteen cases: made, still running at the press, failed, failed with another account or nobody signed in by then, failed after another tab signed out, landed with its budget owed, *owed, then the window ends*, *made, then the window ends*, made after the reader signed out or another tab did with the Undo pressed before, made after the reader signed out with the window ended before, a flush that waits for a delete still running, another row's Undo up, a row confirmed after the finish's delete failed or never touched by it, and a delete forgotten with no Undo over it |
| | `pending-delete-resume.spec.ts` | the finish hands its delete to the service before it awaits it; a row confirmed again while the finish deletes it is deleted once |
| The count after a too-late Undo | `transactions.component.spec.ts`, *a deleted row* | the count read before the press already lacked the row; the press refreshes the window and the header reads right |
| Focus after a too-late Undo | `transaction-list.component.spec.ts` | focus in the leaving notice goes to the row that followed; focus the reader moved stays |
| The request taken back | `pending-delete.service.spec.ts` | a `FakeLocks` that heeds the signal; two cases on the browser's own `navigator.locks`, read through `query()` |
| The listener | `theme.service.spec.ts` | *follows the system preference while it lives, and takes its listener off once its injector goes* |
| The insets | `app-lock.component.spec.ts` | each edge's padding with `--safe-*` set, the larger and never the sum, and the card's top below a notch |
| The initializer line | `app.config.spec.ts` | `appConfig`'s initializers run in an injector that gives out only `Injector`; three arm |
| A second client | `delete-undo.smoke.spec.ts` | a second Firebase app of the same account finishes the landed record and recalculates the budget |
| `/lock` under axe | `app-lock.component.spec.ts` | as it opens, with Face ID offered, after a wrong PIN and during the wait, in both schemes |
| | `app-lock.smoke.spec.ts` | the screen the guard opened, in both schemes, its headings in order |
| A session ended under a page | `dashboard-shutdown.smoke.spec.ts` | the shutdown case run a second time with `signOut` on the SDK: every listener ends `permission-denied`, the cards read as before, no notice, stale line or failed state is drawn at any moment |
| The bound | `firestore-rules.smoke.spec.ts`, *the scope's category id* | 64 allowed, 65 denied, for an answer and a filter; a list denied; empty and absent allowed; a longer stored id still pinned and refreshed |
| | `search-answer-history.service.spec.ts` | the constant is 64; an id at the bound is stored; one longer is not sent; a record already stored with a longer id is refreshed |

`transactions.component.spec.ts` also clears the account's kept deletes
after every case, where one describe did: the case that leaves the page
with a delete still running kept its record, and in a seed that ran it just
before *stays gone when its commit landed and only its budget step failed*
that case counted two records.

## What was rejected

- **Having the finish skip a row whose id is hidden on any page.** The
  finish cannot see another tab's page, and the lock already answers for
  this one; the race is the moment between the finish's read of the lock
  and the reader's second confirm.
- **Restoring the row by writing it back.** The delete took its receipt
  objects and its goal link with it; a write of the row's fields would
  bring back less than the reader had.
- **Raising the too-late sentence at once, over another row's Undo.** A
  notice in an Undo's place makes that delete final (0203).
- **`ifAvailable` on the page's own request.** The page must queue behind
  a finish that holds the name for a moment, or a row confirmed during a
  finish would go unlocked for its whole window.
- **A non-empty bound on the scope's category id.** 0146 rejected it: a
  scope with an empty id is a stored search over every category.
- **A bound on the household copy's category id.** The copy holds what its
  row holds (`copyFaithful`); the row's rule asks only for a non-empty id,
  and a tighter one on the copy would leave a restored row with a long id
  unshareable, as 0157 records for the description.
- **Cutting a long id to 64 characters before storing.** The stored scope
  would name a category the figures were not computed over.
- **Opening `/lock` in the walkthrough.** The walkthrough's account has no
  PIN; setting one would lock every page opened after it. The lock's own
  smoke spec already stands on `/lock`.

## Departures

- **The sign-out case is the dashboard's.** The line asked for a sign-out
  under an open page. The case ends the session through the SDK while the
  page's signals still hold the account, which is the state another tab's
  sign-out leaves before the reload and the state the iOS app stays in.
  `AuthService.signOut()` in the same tab clears the signals first and the
  services drop their rows by design; `routes-arrival.smoke.spec.ts` holds
  that door.
- **The bound is an upper one only**, where #454 asked for `size() > 0`.

## Known gaps

- **An Undo pressed while the finish is still running does not survive the
  page closing.** The press waits for the finish's delete to say how it
  went, and the device keeps the record meanwhile. A page closed before
  that commit leaves the record, and the next start deletes a row its
  reader took back.
- **A row the finish found already gone tells the page nothing.**
  `finishOne` clears such a record without a delete of its own, so an Undo
  over it still says the row was restored.
  *Closed by
  [0332](0332-a-notice-already-up-comes-over-the-dialog-that-opens-and-the-dialog-makes-room-for-it-every-page-has-room-under-a-notice-with-an-action-and-undo-over-a-row-already-gone-says-it-came-too-late.md):
  the page is told of it as of a delete made, and Undo says it came too late.*
- **The finish in another tab tells this page nothing.** `finishingKept`
  is a call within one app. Another tab's finish leaves a row this page
  holds alone by its lock; a row it deleted a moment before the lock was
  asked for is restored in words only.
- **`AbortSignal` on a lock request** is in every browser that has Web
  Locks; the app's own web view was not read for it.
- **The lock screen's insets are still faked.** The cases set `--safe-*` on
  the screen's host; no device with a notch has opened `/lock`.
- **The walkthrough opens no `/lock`.** The pass over it lives in
  `app-lock.smoke.spec.ts`, in the PIN state the guard opens; the Face ID,
  wrong-PIN and waiting states are read in the component spec only.
  *Narrowed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  a wrong PIN, the wait after the third and a Face ID prompt that failed or
  was locked out are read there too, on the routed screen. The walkthrough
  still opens none.*
- **A session ended under any page but the dashboard** is held over fakes,
  as is every listener code other than `aborted` and `permission-denied`.
- **No slot sweep is read on the second client's finish.** Unit cases hold
  it.
- **A stored record with a longer category id** stays as it is: readable,
  pinnable and refreshable, never rewritten. None is known; only a restored
  backup could have brought one.
- **A question scoped to a category whose id is longer than 64** is
  answered and never listed in the history, with no word about why.
- **The household copy's category id** has no upper bound, as its row's
  has none.
