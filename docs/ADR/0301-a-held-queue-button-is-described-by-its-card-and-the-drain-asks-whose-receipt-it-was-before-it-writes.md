# 301. A held queue button is described by its card, and the drain asks whose receipt it was before it writes

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #708

Reference documentation lives in
[../receipt-import.md](../receipt-import.md),
[../accessibility.md](../accessibility.md),
[../page-states.md](../page-states.md) and
[../testing.md](../testing.md).

Two things about the offline queue. On the AI settings page a held *Sync
Now* or *Clear Queue* said only that it was unavailable, with the reason
standing beside it and nothing pointing there. Each is now described by
the lines of the queue card that are drawn, and *Sync Now* by the page's
offline line too while the device is offline. And the drain compared a
queued receipt's owner with the account signed in only before the read. A
read that outlasted its owner's session wrote the rows and the photo into
whichever account had signed in meanwhile, and told that account *{n}
transactions imported*; after a plain sign-out the write threw and the
receipt lost a try. The owner is now asked again at every step that would
act for whoever is signed in, and a receipt whose owner has gone is handed
back to wait. These are the third and fourth lines of #708, which stays
open for the rest of what it lists, and rows of tracker #622.

Closes two gaps of
[0292](0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md):
a held *Sync Now* or *Clear Queue* named no reason, and the notice of a
receipt that landed asked nothing about its owner.

Extends
[0217](0217-an-action-with-nothing-to-act-on-is-disabled-with-its-reason-and-delete-all-stays-for-a-household-member.md)'s
held control, reachable and described by its reason, to the queue card's
two buttons. No line is written for the hold here: the card's own lines
are the reason.

Amends
[0142](0142-a-queued-receipt-lands-whole-or-says-what-it-dropped.md)'s
drain: it writes a receipt's rows and photo, marks it done and raises its
notice only while the account that queued it is the one signed in, and
stops between two rows when that ends.

Amends 0292 on a read that finds nothing, and on one that throws, after
the owner has left. That record marked the entry `failed`, charged its try
and said nothing. The entry is now handed back as `pending` with its try
unspent, whichever way the read ended.

Keeps
[0015](0015-reclaimed-receipts-replay-idempotently.md)'s
replay onto the ids a receipt already used, which is what makes a second
read of a receipt half written safe.

## Context

**The buttons.** 0292 left *Sync Now* and *Clear Queue* in the tab order
while they have nothing to do (`disabledInteractive`), so that a press
cannot drop focus. A reader who reached one heard its name and that it was
unavailable. Why was on the card: a count of zero, a line that receipts
are being read, a note that the queue has closed for an upgrade, or the
page's line that the device is offline. 0217 describes a held action by
its reason with `aria-describedby`; 0292 listed the queue's two buttons as
not yet doing so.

**The drain.** `OfflineQueueProcessorService.processQueuedImage` compared
`queued.userId` with `AuthService.userId()` when the entry was peeked and
again after the wait for the providers. Then it called `processReceipt`,
which can take many seconds, and went on to `createTransactions`.
`TransactionService` answers and writes for whoever is signed in at the
moment it is called. So where the account changed while the read was out:

- with another account signed in, the rows and the photo were written into
  that account, the entry was marked `completed`, and that account was
  told how many transactions had been imported;
- with nobody signed in, the first write threw, the entry was marked
  `failed`, and the receipt had spent a try on a read that had succeeded.

0292 had put an owner test in front of the failure notice and recorded
that the success notice had none. The notice was the smaller half: by the
time it was raised the rows were already in the wrong ledger.

## Decision

### A held button names the card's lines that are drawn

Each line of the card carries an id, and so does the page's offline line.
`queueLineIds`, in `ai-settings-page.component.ts`, holds them:

| Id | On | Drawn |
|---|---|---|
| `count` | the card's figure, what waits | always |
| `label` | the words under the figure, `aiPage.pendingItems` | always |
| `reading` | `aiPage.queueBeingRead` | while any receipt is being read |
| `failed` | `aiPage.queueNotImported` | while any receipt is out of tries |
| `closed` | `aiPage.queueClosedReload` | once the queue has closed for an upgrade |
| `offline` | the page's offline line, under the provider cards | while the device is offline |

The count line is two elements, the figure and its label, so it is two ids
and a screen reader is given both, the figure first.

| Button | Held when | Described by |
|---|---|---|
| *Sync Now* | it cannot be pressed (`canSyncNow()` false) | the card's lines that are drawn, in the order drawn, then the offline line while offline |
| *Sync Now* | by its own running sync, online, on a queue still this tab's | the count and the *being read* line only |
| *Clear Queue* | nothing is queued, or the queue has closed (`clearHeld()`) | the card's lines that are drawn |

A button that can be pressed carries no `aria-describedby` at all.

*Sync Now* held by its own sync leaves the *not imported* line out. A
receipt out of tries is not why the button waits; the count and the
receipts being read are.

*Clear Queue* never names the offline line. Being offline does not hold
it, and a reason that is not the reason would be read out as one.

No sentence was written for a hold. The lines that already stand on the
page are what a sighted reader takes for the reason, and the description
hands the same lines to a reader who hears the page. So no catalog
changed.

### The ids are one page's alone

A counter in the module numbers each page built (`queueCardSeq`), and the
six ids carry that number. Two pages in one document, as a spec mounts
them, each describe their buttons by their own lines.

### The drain asks for the owner at every step that acts for whoever is signed in

| Step | The owner has gone |
|---|---|
| the entry is peeked | handed back `pending`, as before |
| after the wait for the providers | handed back `pending`, as before |
| the read has answered, with rows or with none | handed back `pending`; the ledger is asked nothing |
| before each row's check (`hasTransaction`) | the loop stops; handed back `pending` |
| before each row's write, which is also its photo's upload | the same |
| before the bare rewrite of a row whose photo was refused | the same |
| after the last row, before the `completed` mark | the same |
| after the `completed` mark is written | the mark stands; no notice |
| the read threw, or anything else the try did | handed back `pending`; no notice; no failure record |

`createTransactions` takes the owner with the entry and answers `null`
once the owner differs from the account signed in. Nothing more is asked
or written after that, and `processQueuedImage` hands the entry back.

**A hand-back is `pending`, with nothing said and no try spent.** It is
what the two older checks already did. The receipt is read again on its
owner's next drain.

**The attempt is left unsettled.** `ReceiptAttemptService` files a
success or a failure under the account signed in. For an entry handed
back neither is filed: there is nobody to record it for. A read that
throws after its owner left is handed back like any other, so
`attempt.failed` is not called, for the same reason.

**A throw after the owner left is a hand-back too.** The inner `catch`
withholds the failure record and rethrows, and the outer one asks about
the owner before it marks anything: with the owner it recorded at the peek
no longer the account signed in, it writes `pending` and returns, ahead of
`markNotImported`. The `failed` mark spends one of the entry's three
tries, and the read was first left marked `failed` there, which let three
sign-outs during reads that threw put a receipt out of tries though its
owner saw none of them. An entry that was never peeked has no owner
recorded and is marked `failed` as before.

**Rows that landed before the owner left stay.** They were written into
the owner's ledger while the owner was signed in. On the owner's next
drain the receipt is read again, and each row already there is found by
its id and skipped (0015), so nothing is written twice.

### Where it is held

- **The buttons.** `ai-settings-page.component.spec.ts`, under *a held
  button, described by the card's own lines*: *names ${…} for Sync Now and
  ${…} for Clear Queue when ${when}*, over nine standings of the queue:
  nothing queued; receipts waiting, online and offline; the queue closed
  for an upgrade; a sync running; a sync running beside a receipt that
  could not be imported; nothing waiting while receipts are being read;
  every line drawn, offline, on a closed queue; and only receipts that
  could not be imported left. Each reads whether the button is held, and
  the words of every element it names, in order, failing on an id the page
  does not hold exactly once. And *gives two pages on one document ids of
  their own*.
- **The owner after the read.** `offline-queue-processor.service.spec.ts`,
  under *account ownership*, *asked again once the read has answered,
  before anything is written*: *hands the entry back pending, with no row,
  no photo, no notice and no try spent, when ${what} during the read*, for
  another account signed in and for the owner signed out; *writes the rows
  and raises the notice as before while the owner is still signed in*.
- **The owner between the writes.** The same file, under *asked again
  before each row, before the photo, before the completed mark and before
  the notice*: *writes no further row and no photo, says nothing and hands
  the entry back pending when ${what} after the first row landed*, for the
  same two; *writes no row when the account changes while the ledger is
  asked whether the row is there*; *does not write the row bare when the
  account changes while its photo is refused*; *hands the entry back
  pending and says nothing when the account changes as the last row
  lands*; *raises no notice when the account changes while the completed
  mark is written*; *hands the entry back pending, with no try spent, no
  failure filed and no notice, when ${what} during a read that then
  throws*; *files the failure of a read that throws while its owner is
  still signed in, and spends a try on it*.
- **What 0292's case now reads.** Under *account ownership*, the case that
  had read *marks the entry failed and says nothing when ${who} while the
  read was out and the read ${how}* is *${outcome} and says nothing when
  ${who} while the read was out and the read ${how}*: *hands the entry
  back pending, its try unspent,* for a read that throws and for one that
  finds nothing.
- **On the emulators.** `offline-queue-processor.service.smoke.spec.ts`,
  under *a second account signing in while a receipt is being read*:
  *writes no row and no photo under the account that signed in on the Auth
  emulator while the stand-in provider was answering, raises no notice,
  and leaves the receipt pending for its owner*.

## What was rejected

- **A sentence for each hold.** New keys in three languages would say
  again what the card says beside the button, and the two would have to be
  kept in step.
- **Describing a button that can be pressed.** The card's lines would be
  read out after the name of every press, as a reason for nothing.
- **One owner test, after the read.** It was built so first. It closes the
  longest window and leaves every `await` between two rows open, and a
  receipt of several rows with a photo is several writes.
- **Marking a receipt `failed` when its owner has gone.** It charges the
  owner a try for signing out, and three sign-outs would put a good
  receipt out of tries.

## Consequences

- A reader who reaches a held *Sync Now* or *Clear Queue* hears the count
  and the lines beside it.
- A line added to the queue card needs an id in `queueLineIds` and a place
  in `queueLinesDrawn`, or a held button will not name it.
- A queued receipt is never written into an account that did not queue it,
  and no account is told of a receipt that is not its own.
- A sign-out or a switch of account while a receipt is being read costs
  that receipt no try, whether its read answers or throws.
- `createTransactions` can answer `null`. A caller added later has to
  treat that as *stop, and hand back*.
- An entry can be read more than once without a failure between the
  reads. A reader on a metered provider pays for each.

## Known gaps

- **An owner who leaves after the last row has landed, and before the
  `completed` mark, costs a second read.** Every row is in the ledger, the
  entry goes back to `pending`, and the owner's next drain reads the
  receipt again to find each row already there. No notice was raised for
  the first pass, so the second one's is the only one.
- **A read that throws after its owner left is read again, for nothing
  if it throws for a reason of its own.** The hand-back spends no try, so
  a receipt whose read always throws is counted only on the drains its
  owner stays signed in for.
- **A hand-back that throws is taken for a failure**, as 0292 lists. There
  are now more hand-backs for it to happen to.
  *Closed by
  [0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
  every hand-back goes through one helper, which logs a throw and stops.*
- **An owner who leaves while the `completed` mark is being written keeps
  the mark and is told nothing.** The rows are theirs and in their ledger;
  the notice that would have said so is not raised later.
- **The window inside one write is not closed.** The owner is asked before
  each call to the ledger, not inside it. An account that changes while
  `addTransaction` is on its way is met by that call's own session and
  rules, not by the drain.
  *2026-12-29, read again for #710:* `addTransaction` takes the
  account's id before its awaits and composes the row with it, and
  `userTransactionsPath` reads the session again at the write. An
  account that changes between the two sends the first account's row to
  the second's path, and the rules refuse it, `txCreateValid` asking
  that the row's `userId` be the path's: `firestore-rules.smoke.spec.ts`,
  *rejects writing another user's id into an owned document*, holds that
  on the emulators. A photo goes to the path of the id taken first,
  which `storage.rules` let only that account write
  (`storage.service.smoke.spec.ts`). No unit case stages the change
  inside the call: it could only hold the two reads apart, which is what
  stays open, and what follows from them is already held.
  *Narrowed by
  [0334](0334-nameless-members-go-by-one-number-in-the-members-list-the-overviews-member-lines-and-the-plans-a-new-row-is-written-to-the-account-that-started-it-and-the-setup-choice-clears-its-contrast-with-room.md):*
  for `addTransaction` the paragraph above no longer holds. The row, its id,
  its path and its goal's are all of the account taken first, and five unit
  cases change the account inside the call. The other writes still take their
  paths from the session, and the drain still asks before the call, not inside
  it.
- **The owner is compared by id with the session's signal.** A sign-out
  and sign-in of the same account between two checks reads as the owner
  never having left.
- **A held button's description was read as ids and their text.** The
  cases resolve each id to one element and read its words. What a screen
  reader says for a button described by five lines was not heard.
- **The description is long on a full card.** With every line drawn and
  the device offline, *Sync Now* names six elements.
- **The buttons' cases run over a stand-in queue**, whose counts the case
  sets. No case holds a real queue in one of the nine standings. The
  browser run below read four of them over the page's real queue.
  *Narrowed by
  [0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
  `ai-settings-page.queue.spec.ts` reads both buttons over the real queue
  in five standings; a closed queue and a running sync are still set on
  the stand-in.*
- **No device was used.**

## Browser run

[Journey 238](../e2e.md#238-a-held-queue-buttons-reason-and-a-receipt-whose-owner-left),
read on 2026-12-28 on the tree at `ee31da47`, against the emulators as
Alex on `/ai` at 1024 by 768. The window was reported off screen, so
nothing was read in view: what was read is each button's `aria-disabled`,
the text of every element its `aria-describedby` names, and the queue's
own database. Every id named existed in every state.

With nothing waiting both buttons were held, still in the tab order, and
described by *0* and *pending items*. With one receipt queued both could
be pressed and neither carried a description. Offline, by an event
dispatched by hand, *Sync Now* was held and described by *1*, *pending
items* and the page's offline line, and *Clear Queue* could be pressed.
Back online the drain began by itself over a read held in the page: *Sync
Now* was held and described by *0*, *pending items* and *1 being read*,
and the entry read `processing` with `retryCount` 0.

With that read still held the account was signed out through the page's
own `signOut()`, and the read then answered with one row. The entry read
`pending` with `retryCount` 0, no notice was raised and nothing was
written.

Not read: the *not imported* and *closed* lines; a second account signing
in during the read, which the emulator case has; the owner leaving between
two rows; and how a screen reader speaks the description.
