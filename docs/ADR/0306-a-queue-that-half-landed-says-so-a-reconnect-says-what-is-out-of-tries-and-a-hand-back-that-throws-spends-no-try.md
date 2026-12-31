# 306. A queue that half landed says so, a reconnect says what is out of tries, and a hand-back that throws spends no try

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #708, #710

Reference documentation lives in
[../receipt-import.md](../receipt-import.md), [../pwa.md](../pwa.md),
[../page-states.md](../page-states.md), [../ai-models.md](../ai-models.md)
and [../i18n.md](../i18n.md).

Five things about the offline queue and one about the key fields beside
it. A queued receipt that failed after some of its rows were written said
it *couldn't be imported*; it now says how many of its transactions are
in. A connection that came back drained the queue and read nothing of what
the sync answered; it now says how many receipts are out of tries and
whether the sync broke off. A write that hands a receipt back to wait
could throw, and the throw was taken for a failure of the receipt, or left
a rejection nobody handled; it is now logged and stops there. A failure
whose error carried no message was charged no try; it is charged one. And
on the AI settings page, what a key write left behind was remembered by
provider alone, so one account's write that never settled kept it for the
next account; it is kept by account and provider. With them, the cases
0292 and 0301 said no spec held. These are lines of #708 and one of #710,
both of which stay open for the rest of what they list, and rows of
tracker #622.

Closes five gaps of
[0292](0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md):
a failure after some rows landed said the same sentence, a reconnect did
not say how many receipts were out of tries, a hand-back that throws was
taken for a failure, an error with an empty message charged no try, and
two things no case read.

Closes a gap of
[0301](0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md),
the same hand-back, which that record repeated, and narrows another: the
buttons' cases ran over a stand-in queue, and one spec now reads them over
the real one in five standings.

Closes a gap of
[0298](0298-three-small-holds.md): a key write that never settles could
blur a later account's notices.

Keeps 0292's refusal to wait for the reads before a sync speaks. The
reconnect's notice is raised on the sync's own answer, as the page's is,
and awaits no receipt.

Keeps
[0015](0015-reclaimed-receipts-replay-idempotently.md)'s
bounded tries and its replay onto the ids a receipt already used, which is
what lets a half-landed receipt's next try write only the rest.

Applies
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
join of two sentences and
[0149](0149-the-review-step-says-what-it-changed.md)'s
time on screen for a notice's extra sentence.

## Context

**A failure after some rows landed.** `createTransactions` writes a
receipt's rows one at a time. A row that meets a network error fails the
whole image, so that the queue's bounded retries bring it back, and the
next pass skips what is already in the ledger. The rows that had landed
were counted in a local the throw discarded, and `markNotImported` had two
sentences: *It stays in the queue for another try* and, on the last try,
*Scan it again*. A reader told that a receipt of five rows *couldn't be
imported* had no reason to look for three of them in the ledger, and on
the last try was told to scan again, which queues a new entry whose rows
get ids of their own and writes those three a second time.

**A reconnect.** The queue's `online` handler called `syncQueue()` and
dropped its answer. The sentences for that answer lived in a private
method of the AI settings page, `reportSync`. A receipt found out of tries
is marked and never handed to the reader, so nothing downstream speaks for
it either. For a receipt that failed its last try on a drain, the drain
had said so then. For one whose last try the launch's sweep charged, an
entry found half read three times, nothing was said until somebody opened
the page and pressed *Sync Now*. A sync that broke off on a reconnect went
unsaid the same way.

**A hand-back that throws.** The drain returns an entry to `pending` in
five places: for another account's entry, for providers that are not up,
and for an owner who has gone, after the read, after the rows and in the
outer catch. Each was a bare `await queue.updateImageStatus(id,
'pending')`. Where that write threw with the owner still signed in, the
outer catch marked the entry `failed`, charged a try on no read and told
the owner the receipt couldn't be imported. Where the owner had gone, the
catch tried the same hand-back again; its throw left the method, which the
event handler starts with `void`, as a rejection nobody handled. 0301
closed the half in which another account was told of the receipt and left
these two.

**An empty message.** `updateImageStatus` charged a try under `if
(error)`. The drain's reason for a failure is the thrown error's message,
and an `Error` built with none has `''`. Such a failure was marked
`failed` with no try charged. On what the drain took for the last try the
notice said *Scan it again*, and the next sync handed the entry over once
more.

**The key overlaps.** 0298 has a key write compared with what the last
write to land left, while writes of one provider overlap, and forgets it
when none is out. The record was `keyOverlaps[provider]`. One account's
write that never settled held the count above zero for good, so the next
account's writes shared the entry and it was never dropped: a key saved
over one that had been changed by another path was compared with what the
account's own earlier write had left, matched it, and said nothing.

**What no case read.** 0292 recorded that the order case of
`offline-queue.service.spec.ts` logs writes to the database, so an `await`
that wrote nothing, put between the hand-over and the return, would pass
it; and that the English singular of `aiPage.queueOutOfTries` was never
rendered. #708 added that the overflow spec's `syncQueue` stand-in
answered nothing. 0301 recorded that the held buttons' cases set their
counts on a stand-in queue.

## Decision

**The drain keeps the count of rows in the ledger, and the failure's
notice says it.** `processQueuedImage` owns a `progress` object and hands
it to `createTransactions`, which sets `progress.landed` as each row lands
or is found already there. The throw still carries the ledger's own error
and nothing else, so what is filed for the attempt and stored as the
entry's reason is unchanged.

A try counts only once it reaches the ledger, so the count is also stored.
`QueuedImage` has an optional `landed`, written by `updateImageStatus`
when it is handed one: with the `failed` mark, and with a hand-back made
after rows landed. The entry keeps the larger of what it held and what it
is handed, so the count only grows. It is a field on the record and no
index, so the queue's database version is unchanged, and an entry an
earlier build queued reads as none. `markNotImported` takes the larger of
this try's count and the one the entry held when it was peeked, on every
path to it: rows the ledger refused, a read that threw and a read that
found nothing. Without the stored count a receipt whose first try landed
two rows of three and whose next two tries failed at the read would be
told *couldn't be imported after 3 tries. Scan it again*, and the new
scan, an entry with ids of its own, would write the two rows a second
time.

| Rows in the ledger | Tries left | The notice |
|---|---|---|
| none | yes | `import.queuedReceiptNotImported`, as before |
| none | no | `import.queuedReceiptGivenUp`, as before |
| some | yes | `import.queuedReceiptPartlyImported`: *2 transactions from a queued receipt were imported, but the receipt couldn't be finished. It stays in the queue for another try.* |
| some | no | `import.queuedReceiptPartlyGivenUp`: *2 transactions from a queued receipt were imported, but the receipt couldn't be finished after 3 tries. Check them against the receipt and add what is missing.* |

Both new keys are plural in English and plain in ja and tc, and both are
two sentences in all three, so each is an error notice up 7 s. The count
is the receipt's, not the pass's: a row an earlier try wrote is counted,
as it is in the success notice. *Couldn't be finished* is chosen to be
true of the second way to arrive here as well, a `completed` mark that
throws after every row landed, since `progress` still holds the count
then. The rules 0292 and 0301 set for the failure notice are untouched:
only when the `failed` mark landed, and only to the owner.

*Amended by
[0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
the four keys are gone, and a drain says its receipts in one notice. A receipt
partly in is told apart from one with nothing in, as here, and only the rows the
pass wrote are counted. The door a reconnect has, and its two sentences, stand.*

**The sync's sentences live in a root service with a door for each
caller.** `QueueSyncNoticeService` takes over `reportSync` whole.
`afterSyncNow` is the page's, with the three sentences 0292 decided.
`afterReconnect` is the queue's: the out-of-tries and broke-off sentences
only, an error notice, and nothing where a sync only sent receipts. The
out-of-tries sentence is two for both doors. `syncQueue()` answers
`partly`, how many of its `failed` entries hold a `landed` count above
zero, and leaves it out when there are none; those are said in
`aiPage.queuePartlyOutOfTries`, *1 queued receipt was partly imported and
couldn't be finished after 3 tries. Check its transactions against the
receipt and add what is missing.*, and only the rest in
`aiPage.queueOutOfTries`, which ends *Scan it again*. The
service is handed the count of tries by its caller and asks nothing of the
queue, so the queue can hold it without the two files importing each
other. The `online` handler now runs `syncOnReconnect`, which awaits the
sync's answer and passes it on. `syncQueue()` hands its receipts over as
its last act, so the notice is up before any receipt can be read. Where
the account signed in changed while the sync ran, nothing is said: the
counts were made for the account that left.

**Every hand-back goes through `handBack`, which logs a throw and stops.**
The five writes are one helper. A throw in it is written to
`console.error` with the entry's id and goes no further: no `failed` mark,
no try, no notice, no failure filed for the attempt, no rejection. The
`failed` mark's own write is caught the same way in `markNotImported`,
which then says nothing, since the entry did not move. That catch is for
the write alone: `updateImageStatus` catches and logs a throw from the
recount of the badge that follows its `put`, as `syncQueue`'s `finally`
does, and answers true, so a mark that landed is never logged as not
written and its notice is raised.

**Any write handed a reason charges a try.** `updateImageStatus` tests
`error !== undefined` and stores an empty reason as `Unknown error`. The
drain's `errorMessage` also answers `Unknown error` for an `Error` whose
message is empty, so the reason it hands on is never empty. Either alone
would close the gap; the queue's test is the contract, and the drain's
name is what a reader of the entry's `lastError` sees.

**The key overlaps are kept by account and provider.** `keyOverlaps` is a
map keyed by the pair. The account stored beside what the last write left
goes, since the key now says it. A write that never settles holds open
only its own account's entry.

**The cases.**

- `offline-queue.service.spec.ts`: a case starts a read of the queue at
  each hand-over and expects the sync to answer before either read does. It
  fails with an `await` of a queue read put before the return, which the
  write-logging case passes. A describe *on a reconnect* holds what the
  handler passes on, the same order against a read, the changed account
  and a sync by hand that raises nothing of its own.
- `queue-sync-notice.service.spec.ts`: every row of both doors over the
  real catalogs, the English singular of `aiPage.queueOutOfTries` among
  them, and the joined sentences in ja and tc.
- `ai-settings-page.component.spec.ts`: the singular through the page, and
  the two accounts' overlaps.
- `ai-settings-page.overflow.spec.ts`: `syncQueue` and `clearAll` answer
  what the real ones do.
- `ai-settings-page.queue.spec.ts`, new: the page over the real
  `OfflineQueueService` on the browser's IndexedDB. One entry is walked
  through nothing queued, one waiting, one being read after a real press,
  one failed, and one failed while offline, and both buttons' hold and
  description are read at each.
- `offline-queue-processor.service.spec.ts`: *after some of its rows
  landed*, with a last try whose read throws and one whose read finds
  nothing after an earlier try landed rows, *a hand-back that throws* and
  *an error that carries no message*.
- `offline-queue.service.spec.ts`: the stored count that never falls, a
  mark that answers true when the recount after it throws, and `partly`.
- `queue-sync-notice.service.spec.ts`: the two out-of-tries sentences
  apart, at both doors and in all three languages.
- `offline-queue-processor.service.smoke.spec.ts`: over the emulators, a
  receipt of two rows whose second is refused twice and then lands, one
  whose first try lands a row and whose last two fail at the read, and a
  reconnect over an entry the launch's sweep took to its last try.

## What was rejected

- **Wrapping the ledger's error in one that carries the count.** The
  attempt's failure record and the entry's stored reason are both read off
  the thrown error. A wrapper would change what is filed, or every reader
  of the error would have to unwrap it.
- **Telling a half-landed receipt's reader to scan it again on the last
  try.** It is what the plain sentence says, and here it would write the
  landed rows twice.
- **Saying how many receipts a reconnect sent to the reader.** *Reading 3
  queued receipts* is an answer to a press. Unasked, it is one more notice
  in the place of whatever the reader was looking at, and each receipt
  speaks when it is read.
- **Waiting for the reads on a reconnect and then saying how it went.**
  0292 rejected it for *Sync Now*, and the reasons hold here: a sync
  cannot await its receipts, and a read can hang.
- **Raising the reconnect's notice from the AI settings page.** A
  reconnect drains with any page open.
- **Marking the entry `failed` when its hand-back throws.** That is what
  happened. It charges a try for a failure of the queue's own store.
- **Retrying the hand-back.** A write to IndexedDB that throws is most
  often a closed or failing database, and the next write meets the same.
  The launch's sweep already brings such an entry back.
- **Importing the queue's `MAX_RETRY_COUNT` into the notice service.** The
  queue injects that service, so the two files would import each other.

## Departures

- **A hand-back that throws leaves the entry `processing`.** Nothing reads
  it and no sync takes it until the next launch sweeps it back, and that
  sweep charges it a try (0015). The try is no longer spent at the throw;
  it can still be spent at the launch.
- **`syncQueue()` raises nothing itself.** Only the `online` handler
  reports. A third caller added later has to report for itself, as the
  page does.
- **The reconnect's notice is an error notice nobody pressed for.** Like
  the drain's own, it takes the place of a waiting *Undo* notice and so
  makes that delete at once
  ([0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).

## Known gaps

- **A receipt out of tries is said on every reconnect until it is
  cleared**, as 0292 records for every *Sync Now*: the sync finds it there
  each time.
- **The stored count is what a try saw, not what the ledger holds now.**
  A row the reader deleted after it landed is still counted, and an entry
  queued by an earlier build, or one whose rows landed before this count
  was stored, reads as none until a try reaches the ledger again.
- **A sync's notice can run to six sentences.** One for the receipts
  read, two for those that could not be imported (the count, and *Scan*
  them again), two for those partly imported (the count, and *Check* them),
  and one for a sync that broke off are said together, each extra sentence
  adding its 2 s.
- **The count is of rows, not of what is missing.** The notice does not
  say how many rows the receipt had, or which of them are in.
- **The page's *Sync Now* does not ask whether the account changed while
  the sync ran**, as the reconnect does. It is a press by whoever is on
  the page, and the sync is short.
- **The failed mark that throws is logged and nothing is said.** The
  entry stays `processing` until the next launch, as a hand-back's does,
  and its owner is told nothing of a receipt that did fail.
- **The real-queue spec holds five standings, not nine.** A queue closed
  for an upgrade and a sync still running are set on the stand-in only.
  *Closed by
  [0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md):
  both are read over the real queue, the upgrade by the event the browser
  sends its handle.*
- **Nothing reads the receipts in the real-queue spec.** An entry handed
  over stays as marked until the case moves it; the drain over a real
  queue is in the emulator cases.
- **The emulator case refuses its second row through a spy on
  `TransactionService.addTransaction`.** The first row's write, the check
  that finds it on the next try, and the rest are the real ledger under
  the real rules; the refusal is not a network that failed.
- **The reconnect in the emulator case is an `online` event dispatched by
  hand**, as in every case before it.
- **No native reader has read the new ja and tc sentences**, and no
  screen reader has been heard reading any of these notices.
- **No device was used, and no browser journey was run for this record.**
