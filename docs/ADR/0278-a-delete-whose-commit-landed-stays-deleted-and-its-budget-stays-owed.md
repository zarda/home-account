# 278. A delete whose commit landed stays deleted, and its budget stays owed

**Status:** Accepted · **Date:** 2026-12-25 · **Issues:** #621

Reference documentation lives in
[../period-totals.md](../period-totals.md),
[../receipt-quota.md](../receipt-quota.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

Deleting an expense ends with a recalculation of its category's budgets,
after the commit. When that last step failed, the whole delete was taken
for a failed one: the row was drawn again though the server no longer held
it, a notice said it could not be deleted, and the recalculation was lost
with the device's record of the delete. Now such a delete is a made one.
The row stays gone, the reader is told nothing, and the device keeps the
record, marked `landed`, as a debt: the account's next signed-in start or
reconnect recalculates the budget and forgets it. A `landed` record is
never an instruction to delete, nor to sweep a receipt. The finding is a
criterion of #621, a row of tracker #622.

Closes a gap of
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md):
a delete whose commit landed but whose budget step then failed settled
`'failed'`.

Amends 0203's settle table, where `'deleted'` always forgot the record.

Keeps the rest of 0203: the record written at the confirm, the row's lock,
the finish at the account's own start on the device that kept it, and its
rejection of telling the reader that a kept delete was finished.

## Context

`TransactionService.deleteTransaction` commits the row's delete, with its
household copies and, for a linked row, its goal's back-out. It then sweeps
the row's receipt objects and, for an expense, awaits
`BudgetService.recalculateBudgetsForCategory`. The sweep never rejects
(`StorageService.deleteReceiptSlots` is best-effort), so the budget step is
the one step after the commit that can.

Its rejection left the method as any other does.
`PendingDeleteService.finish` read every rejection as a delete that had not
been made: it settled `'failed'`, forgot the device record, and named the
row in *Couldn't delete …*. `lastMutation`, the signal that starts the
page's count read, was never set. So the page showed a row that was not
stored, and nothing was left that knew a budget was owed.

0203 listed it and said what closing it needs: the method saying that its
commit landed, and a decision on what the reader is told.

## Decision

### The service says the commit landed

A rejection of the budget step is rethrown as `DeleteLandedError`, which
carries the row's `id` and the failure as its `cause`, on the shape of
`CopiesNotPurgedError` in the same file. `noteMutation('delete', id)` fires
before the throw. The page lets a settled row leave its hidden set once a
count read started after the delete has landed, and that read starts from
this signal.

Any other rejection came before the commit and left the row as it was. It
settles `'failed'`, with the row back and the error notice, as before.

### The delete settles as made, and its record becomes a debt

`finish` settles a `DeleteLandedError` `'deleted'`. The public
`PendingDeleteOutcome` gains no value, so no page branches on a new one.
The private `settle` callback takes a second argument, `budgetOwed`, which
decides the record:

| How the delete settles | The record |
|---|---|
| `'deleted'` | forgotten |
| `'deleted'`, its budget owed | kept, marked `landed: true` |

The other rows of 0203's table stand. The row's lock is let go either way,
and `holds(id)` is false, so the next start or reconnect may take the
record. The failure is logged with `console.warn` under `[PendingDelete]`.

`KeptDelete.landed` in `pending-delete-store.ts` is `true` or absent, and
`markKeptDeleteLanded(uid, id)` is what writes it. A mark that is anything
but `true` is dropped, and the record is read without one.

### A landed record is recalculated, never deleted again

A kept record had been an instruction to delete:
`PendingDeleteResume.finishOne` deletes whenever the row is still stored. A
backup restored under the same id before the next start would have been
deleted a second time. So for a `landed` record the row is not read. The
cached receipt count is dropped (`ReceiptQuotaService.invalidateCount`), an
expense's budgets are recalculated, and the record goes, whether or not a
row of that id stands again. The recalculation sums the budget's rows
afresh, so it is safe to run twice, and it counts a restored row. The
goal's counter was settled in the commit and is not touched.

The resume's own `deleteTransaction` can land and leave its budget owed
too. It then marks the record before it passes the failure on to its log,
under the account that asked for the delete, whoever is signed in by then.

The resume can also find a row already gone under an unmarked record, as
a page that went between the commit and the end of its budget step leaves
it. The row then reads as gone, which a delete still queued on this
device does too, and the record is marked once the kept slots are swept
and before the budget step. If that step fails, what is left is a debt,
and a row restored under the id afterwards is kept. The sweep comes first
because a `landed` record's slots are not swept again.

So three places mark a record: the page's `finish`, the resume's own
delete, and the resume's row found gone. In the resume, a record the page
has written since, by confirming the same row again, is left as it is.

### No receipt slot is swept for a landed record

The plan had the resume sweep the kept slots as it does for a row already
gone. It does not, for two reasons. They were swept before the record was
marked, by the delete itself or by the start that found the row gone. And
a row restored under the same id can be given a new image, which may take
a kept slot number: a second sweep would delete it.

### The reader is told nothing

There is no notice and no announcement. The reader confirmed the delete
and the row is gone, as they asked. What is still owed is a figure the app
puts right by itself. A notice, *Deleted …* and a word on the budget
catching up, was weighed and not taken: it would tell the reader of a step
they did not ask for and cannot act on.

### Where it is held

- `transaction.service.spec.ts`: *says the delete of ${row} landed when
  only its budget step fails, with the failure as the cause* and *rejects
  with the plain error and tells no delete when the commit of ${row} is
  refused*, each for a private row, a goal-linked row and a row with
  household copies; *never reaches the budget step for an income row, so
  nothing after its commit can fail*.
- `pending-delete.service.spec.ts`: *settles a delete whose commit landed
  as deleted when its budget step fails, keeps its record marked landed,
  tells nobody and logs why*. *forgets it on Undo, once made and once
  failed, but keeps it when signed out* gained the owed delete.
- `pending-delete-store.spec.ts`: *marks the row named as landed, through a
  write and a read and the next delete kept, and leaves the rest as they
  were*; *keeps a delete confirmed again without the mark of the one
  before*; *drops a landed mark it did not write and keeps the record, as
  one without a mark*.
- `pending-delete-resume.spec.ts`: *recounts, recalculates and forgets a
  landed delete, and deletes and sweeps nothing, when its row ${stands}*,
  for a row that is gone and one that stands again; *leaves the receipt
  slots of a row standing again under a landed record's id alone, since a
  new image may hold a kept slot number*; *marks a record landed when only
  the budget step of its own delete fails, tells nobody, and recalculates
  without deleting at the next start*; *marks the record of the account
  that asked for a landed delete when another has signed in by the time its
  budget step fails, and forgets nothing*; *leaves a record unmarked when
  its own delete is refused before the commit*; *leaves unmarked the record
  of a row its page confirmed again before the finish's own delete landed
  with its budget owed*; *marks a record landed once its row is found gone
  and its slots are swept, so a row standing again after a failed
  recalculation is not deleted*; *leaves unmarked the record of a row its
  page confirmed again while the slots of the row found gone were swept*.
- `transactions.component.spec.ts`: *stays gone when its commit landed and
  only its budget step failed, with no error notice, until the count its
  mutation starts lands*.
- On the emulators, `delete-undo.smoke.spec.ts`, on the real page with the
  real ten-second window: *says nothing of a delete whose budget could not
  be recalculated after its commit, and takes the row out of the budget at
  the next start*, and *leaves a row restored under the id of a landed
  delete stored, and counts it in the budget at the next start*. Beside
  them, with no page and no window, *leaves a row restored under the id of
  a kept delete stored, once a start that found the row gone could not
  recalculate its budget*.
- Journey 213 of [e2e.md](../e2e.md).

## Consequences

- A deleted row is not drawn again unless the server still holds it.
- A budget whose recalculation failed is put right at the account's next
  signed-in start on that device, or its next reconnect.
- `KeptDelete` has a fifth, optional field. A record without it reads as
  before.
- The smoke lane is about 25 s longer: two of the emulator cases wait out
  the real window.

## What the browser runs found

Journey 213, read on 2026-12-25 on the emulators as the seeded account, at
1024 by 768 on `/transactions`. The app's window was off screen for the
run, so nothing was read in view: what is read is the DOM, the model, the
device record and the server. The deletes were confirmed by real clicks.
Both failures are stand-ins, set on the running services, so the readings
are diagnostic-grade.

**The budget step refused once**, by a stand-in for
`recalculateBudgetsForCategory`. The budget stood at 60.49 of 50 over two
rows, and *Expansion pack*, 27.99, was deleted. After the window:

| Read | Value |
|---|---|
| the row | not drawn; 404 on the server |
| notices | none, of any tone |
| the device record | the row's, with `landed: true` |
| the budget's spent | 60.49, still counting the row |
| the page's hidden set | empty |
| focus | the next row's *More actions* button |

After a reload the record was gone, the budget read 32.50, the row was not
drawn and no notice stood.

**The commit refused once**, by a stand-in on the first commit call. The
row, *Farmers market*, was drawn again after the window, *Couldn't delete
Farmers market* was shown and announced once, the record was gone and the
server still held the row. A first try at this step had its stand-in on
one of the three commit calls only; the delete went through another and
was made.

**A client that had shut down is neither.** The plan's words for the
refused commit were *the client shut down*. With the Firestore database
deleted under the open page, a confirmed delete stayed hidden with no
error, its record kept without the mark, and the server still held the row
20 s later. The next load finished it. That is 0203's kept delete, still
on its way, and not a failed one.

A second reading the same day, on the tree at `6c8a5fd9` with the
emulators seeded again, deleted *Expansion pack* with the recalculation
refused once and read the same: the record marked `landed`, the row gone
with no notice, and after a load no record and the budget's *spent* at
32.50, from 60.49. Not in view either.

## Known gaps

- **Until the next start or reconnect the budget still counts the row.**
  The reader is not told, by decision. Any other recalculation of that
  category repairs it sooner.
- **An owed recalculation can be lost when the page confirms the same row
  again.** While the resume's own delete of the row runs, the page's newer
  record is left unmarked; and on a row restored under a landed record's
  id, `keepDelete` replaces that record, and an *Undo* then forgets it.
  Any later recalculation of the category repairs the figure, so it is
  left.
- **A page that goes between the commit and the end of the budget step
  keeps an unmarked record.** The next start finds the row gone, marks
  the record and does what is owed. A row restored under that id after
  that start is kept, even where its budget step failed. One restored
  before a start has read the row gone is still deleted; that was read in
  the code, not run. The emulator case *leaves a row restored under the
  id of a kept delete stored, once a start that found the row gone could
  not recalculate its budget* runs a row restored after such a start.
- **A row can read as gone while its delete is only queued.** The
  resume's read is a plain `getDoc`, which reads a row as gone while a
  delete of it is still queued on this device. The record is then marked,
  and if the budget step fails and the server later refuses the queued
  delete, the row stands and no later start deletes it. Before this
  change the same read already forgot the record on its success path.
  Read in the code, not run.
- **The debt is this device's.** It is kept in localStorage, as every kept
  delete is, so another device does not know of it, and cleared site data
  loses it.
- **Focus is held by contract, not on a rendered list.** The component's
  case reads that the list is told of neither a failure nor an *Undo*; the
  browser run read the focus itself.
- **The emulator cases finish the record over the page's own Firebase
  client**, through a fresh injector. A landed record finished from a
  second client is not proved there, nor is it proved there that no slot
  is swept; unit cases hold the second.
  *Narrowed by
  [0310](0310-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
  a second client of the account finishes a landed record on the emulators;
  the slot sweep is still read by unit cases only.*
- **The two cases on the real page stand under the describe *a delete its
  page did not live to settle***, which is not true of them. Its helpers are
  local to it.
