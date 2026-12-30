# 322. One notice says what a drain did, and View opens the first row it doubted

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #699

Reference documentation lives in [../receipt-import.md](../receipt-import.md),
[../i18n.md](../i18n.md), [../accessibility.md](../accessibility.md) and
[../e2e.md](../e2e.md).

A receipt kept in the offline queue is read and written with nobody asked, and
its notice is the only word on it. Each receipt raised its own, in the one
snackbar the app has, so of several drained together only the last could be
read. A type the reader doubted was asked about; an amount or a date it
doubted landed with nothing said. The receipts handed over together are now
one pass, and one notice says what the pass did: how many transactions landed,
which photos did not, how many rows want a second look, and which receipts
failed. *View* opens the first of the doubted rows.

Closes five gaps of
[0290](0290-the-drains-notice-asks-about-a-type-its-reader-doubted.md): the
notice that replaced the one before in a drain of several receipts, the
doubted amount and date that landed with no word, the doubted expense no case
drained, the notice that ended with no stop, and *the scan* said of a photo a
cloud reader read.

Narrows four more of 0290's: the question that named no row and gave no count,
the notice with nothing to press but *Close*, the replay that asks again, and
the box nobody measured.

Closes a gap of
[0292](0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md):
of three failures in one drain, only the last could be read.

Closes a gap of
[0142](0142-a-queued-receipt-lands-whole-or-says-what-it-dropped.md): the two
figures of the notice, which could exceed the rows of the reading. Narrows
another, the skipped figure, which is a count of rows alone now.

Narrows a gap of
[0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
the drain that writes unreviewed: the notice now leads to a row it doubts.

Amends 0142's one snackbar a receipt, and the notices
[0292](0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md)
and
[0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md)
gave a receipt that failed. Both rejected waiting for the reads and then
saying how the sync went: a sync cannot await its receipts, a reconnect has
no page to report to, and a read can hang. Here the drain speaks and not the
sync, which answers the first two, and a cap on the wait answers the third,
for the drain's notice alone.

Keeps [0301](0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md)'s
owner, who alone is told; [0065](0065-an-attempt-is-recorded-where-it-runs.md)'s
drain that waits for no review and leaves no success record; and
[0149](0149-the-review-step-says-what-it-changed.md)'s two seconds more on
screen for each sentence past a notice's first.

## Context

`OfflineQueueService.syncQueue()` marks the receipts and hands each over by an
event, all in one synchronous loop. `OfflineQueueProcessorService` answers
each event, and the reads run side by side.

- **One snackbar, several notices.** A second notice takes the first one's
  place at once. 0290 and 0292 each listed it: a question about a refund, or a
  failure, was gone as soon as the receipt beside it answered.
- **Two doubts of three unsaid.** The drain drops every grade, since there is
  no review surface to show one on. Only the type's was read before it went. A
  date under the bar is written as the moment of the drain, and nothing said
  so.
- **Nothing to press.** A reader told that something wanted checking had to
  find the row.
- **A photo counted as a transaction.** The skipped figure of
  `settings.transactionsImportedPartial` was rows and photos together. Two
  rows landed without their photos read *2 transactions imported, 2 skipped*.

## Decision

### A pass is the receipts handed over together

The event handler counts a receipt into the open pass before anything is
awaited, so the pass knows of every receipt of the loop before the first can
end, and counts it out as its try settles, however it settles. The first
receipt opens the pass; the last to end closes it and has it said. A second
sync that hands receipts over while a pass is open joins that pass.

The owner is not known at the event. It is read from the entry, so what a try
did is filed under the account that queued the receipt once the entry has
been peeked.

**What is filed is one outcome a receipt, not one a try.** A second sync takes
a receipt that failed over again while the pass still waits for another. The
later try then replaces how the earlier one ended, and the rows the earlier
one wrote and doubted stay counted, by row id. A receipt that failed and then
landed is said only as landed, one that failed twice is one receipt, and no
row is counted twice.

**Only the owner is told, and is compared at the flush.** The tally of the
account signed in as the pass is said is read, and every other account's is
dropped. An account that left and is back before the pass ends is told. *View*
asks once more, and opens nothing for another account.

### What it says, always in one order

| Part | Key |
|---|---|
| the rows imported, and how many rows were skipped | `settings.transactionsImported`, `settings.transactionsImportedPartial` |
| the photos past the image limit | `import.importPhotosSkipped` |
| the photos whose upload was refused | `import.importPhotosFailed` |
| the photos whose only rows were skipped | `import.drainedPhotosNoRow` |
| the rows that need a second look | `import.drainedRowsToCheck` |
| the receipts that stay in the queue | `import.drainedReceiptsStay`, `import.drainedReceiptsPartlyStay`, or `import.drainedReceiptsUnfinishedStay` where there are both kinds |
| the receipts out of tries, with nothing in | `aiPage.queueOutOfTries` |
| the receipts out of tries, partly in | `aiPage.queuePartlyOutOfTries` |

- **Imported.** A receipt that landed counts every row it has in the ledger,
  a row an earlier drain wrote among them, as before. A failed one counts only
  the rows written in this pass. Its own sentence already says that it is
  partly in, and rows of an earlier drain would be claimed again on every try.
  The entry still stores 0306's larger count.
- **Skipped is rows alone**, the ones the ledger refuses for an amount that
  rounds to nothing. A photo is said as a photo, a sentence for each reason,
  since the transaction it belongs to did land.
- **To check** is each landed row whose type the reader flagged, whose amount
  it graded under the bar, or whose date was set to the moment of the drain. A
  row doubted three ways is one row.
- **Those that stay are one sentence pair.** Neither kind asks anything of the
  reader. Those out of tries stay apart, because *Scan it again* over a
  receipt that is partly in would write its rows twice (0306).
- **Nothing is said to stay in a queue that holds nothing.** Clear Queue can
  be pressed while a read is out. Where the queue counts neither a waiting,
  a failed nor a reading entry as the notice is made, the sentence is left
  out, and with nothing else to say there is no notice. A queue closed for an
  upgrade counts 0 over entries still on disk, so there it stands.

### The tone, the action and the time

| What the pass did | Tone | Action |
|---|---|---|
| a receipt that failed is said | error, announced assertively | none |
| no failure said, a row needs a second look | info | **View** |
| no failure said and no row doubted, a row or a photo was left out | info | none |
| otherwise | success | none |

A pass that only skipped something stays an info notice, as it was: a loss
should not read as a clean success. Each stays up its tone's length and
`NOTICE_MS_PER_EXTRA_SENTENCE` for each sentence past the first, counted in
the joined text. Two sentences with *View* are up 5000 ms, and that clock
stands still while the notice is hovered or holds focus.

**View goes to `/transactions?tx=` with the first doubted row's id**, the way
of a saved transaction's *View*. A screen reader is told what it opens:
*View opens it.*, or *View opens the first of them.*
(`import.drainedActionOpensFirst`) over several rows. The first is the first
receipt filed, not the first queued. Pressed over a review in the import wizard
that holds a waiting share, it opens the row all the same, and the wizard comes
back for the share once the reader leaves Transactions
([0321](0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md)).

**Focus returns to the row once the form closes.** The notice, which held the
button, is gone by then, and focus fell to the page. The list is asked to
give it to the row's menu button, or its checkbox while rows are being
selected, once the list has settled, since a save can move the row; where the
row is not listed, to the page's heading. Focus the reader has put on another
control is left alone. It holds for every form a `?tx=` link opens, a saved
transaction's *View* among them.

### Thirty seconds, then what is in is said

`DRAIN_NOTICE_CAP_MS` is 30,000. A pass still open then is said as far as it
has come and takes no more receipts, so a read that hangs holds up neither the
receipts beside it nor the next sync. The receipts still out stay with the
closed pass. The last of them to end has the late results said in a second
notice; where one never ends, a late result waits at most one more cap. A pass
with nothing filed at its cap says nothing then.

### A receipt that lands asks again; one that keeps failing asks once

The rows asked about are remembered, by id, until the app is reloaded.

- **Of a receipt that landed**, every doubted row is counted, on a replay
  again. That is 0290's rule, kept: the notice of an earlier failed try had no
  *View*, so this is the first time the row can be opened from one.
- **Of a receipt that failed**, a row is counted where this pass wrote it or
  is the first to doubt it. Otherwise a half-landed receipt that keeps failing
  would ask about the same row at every try.

### The page still speaks first

0292's rule holds. *Sync Now* says what it sent as soon as it has sent it, and
a reconnect what it found out of tries (0306), and neither waits for a read.
The drain's notice comes after and is the one left standing.

### Where it is held

- **`offline-queue-processor.service.spec.ts`**, under *one notice a pass*,
  169 cases in the file. Among them: *says nothing while a receipt of the pass
  is still being read, then one notice for the two*; *counts a row … whose
  reader doubted its …*, for a refund's and an expense's type, the amount, the
  date and a date nothing read, each written now and found by a replay; *says
  each way a photo was lost beside the rows skipped, before the rows to
  check*; *is an error notice with nothing to press once any receipt of the
  pass failed, the rows to check and each way of failing folded in*; and the
  describes *whose receipts they were*, *over a queue cleared while a read is
  out*, *while a read hangs*, *and a second sync hands a receipt that failed
  over again* and *over a doubted row that a later pass finds in the ledger*.
- **`ai-settings-page.queue.spec.ts`**, the page over the real queue and the
  real drain: *says what Sync Now sent before any receipt can answer, so the
  notice that asks for a second look is the one left standing*.
- **`transactions.component.spec.ts`**, under *a form a View opened*: five
  cases, over a stand-in form and a button taken away by hand.
- **On the emulators**, `offline-queue-processor.service.smoke.spec.ts`:
  *raises one notice when a drain lands two receipts, one with a doubted type,
  and its View opens the doubted row by the id the ledger holds*, and *raises
  one notice when one drain lands one receipt and fails another, saying both,
  and counts only the failed one*.
- **Journey 257** of [../e2e.md](../e2e.md).

## What the browser run read

Journey 257, on 2026-12-30, on the tree at `d7f52467`, in a hidden pane, so
every reading is of the DOM; the provider, the queueing and the `online`
event were staged. Four receipts, two of them doubted, raised *4 transactions
imported. 2 rows need a second look.* with *View*, up 5000 ms. Three with one
refused raised one error notice, up 11000 ms.

At 320 by 700 and text size 1.3 every box stood from 8 to 312 across and ended
at 628, 8px above the bottom bar, its button whole:

| Notice | en | ja | tc |
|---|---|---|---|
| two doubted, *View* | 80px high | 106px | 80px |
| one refused | 158px | 236px | 158px |
| eight sentences, raised by hand | 350px, the label scrolling | 350px, the label scrolling | 340px, no scroll |

Two faults it met were fixed after it: the photos counted as transactions
(`c413600e`), and the focus that *View*'s form dropped (`0d5458c7`). A second
run the same day, on the tree at `afd09ccb`, read both fixes, not in view.

## What was rejected

- **Holding a receipt with a doubted row for review.** #699 names it as the
  other road and as a decision. It reverses 0065's drain for those receipts,
  which would then wait unread for a reader who may not come.
- **A view of every row a pass landed**, which #699 asks *View* for. The page
  opens one row by its id and has no filter for a set of them. *View* goes to
  the first doubted row and the count says how many there are.
- **Waiting for every read with no cap.** Of the reasons 0292 and 0306 gave
  against waiting, one stands against this: one read that hangs would keep
  the word on all the others.
- **Counting the tries instead of the receipts.** Built first. A receipt that
  failed and then landed in the same pass was said to stay in the queue.
- **Asking once about a row, whatever the receipt did next.** Built, and taken
  back for a receipt that lands: where the earlier notice was a failure's, the
  reader would never have been offered *View*.
- **The type question kept beside the count.** `import.verifyType` asks one
  thing of one row. The card and the form still ask it.

## Departures

- **From 0142.** One snackbar a receipt becomes one a pass, and it has
  something to press. Photos leave the skipped figure.
- **From 0290.** The question about income or expense is no longer asked by
  the drain. It says how many rows want a second look, and not on which field.
- **From 0292 and 0306.** `import.queuedReceiptNotImported`,
  `import.queuedReceiptGivenUp`, `import.queuedReceiptPartlyImported` and
  `import.queuedReceiptPartlyGivenUp` leave the three catalogs. The number of
  a failed receipt's own rows is no longer in its sentence; the rows the pass
  wrote are in the imported count.
- **From #699.** *Sync Now*'s notice does not give way where a row is doubted.
  It is raised before any receipt can answer, and the drain's replaces it.

## Consequences

- A waiting *Undo* is still ended by a drain's notice, which makes that delete
  at once
  ([0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
  It happens once a pass and not once a receipt, and twice where the cap came.
- A reader waits for the slowest receipt of a pass, up to 30 s, before hearing
  of the others.
- Every income row a drain lands is a row to check, since a reader's income is
  always graded under the bar (0290).
- A notice can be long. All its parts together are twelve sentences in
  English, up 27 s by the arithmetic of the durations. That takes three
  receipts that failed, each in a way of its own, and photos lost for all
  three reasons beside them.

## Known gaps

- **Only the image limit's photo sentence was measured.** On the tree at
  `afd09ccb`, at 320 by 700 and text size 1.3, a notice with it stood from 8
  to 312 across and ended at 628 in the three languages, 106 to 236px high,
  and 288px in English with a refused receipt too. The sentences for a refused
  upload and for a skipped transaction were not read in a browser. A label
  stops at half the window's height and scrolls from there.
- **Nothing was read in view.** The window was hidden, and *Sync Now*, the 30 s
  cap, *View* in Japanese and Traditional Chinese and the longest message out
  of a real drain were not driven in a browser.
- **The notice covers the selection bar on a small phone.** At 320 by 700 and
  text size 1.3, on `/transactions` with rows being selected and the page at
  its top, it lay over most of the bar's three buttons (513 to 589) until it
  left or the page was scrolled. Not changed: the bar is sticky at the top of
  the page and not fixed at its foot, so clearing it would take the list
  registering its bar with the notification service, a notice that follows it
  on scroll, and a rule for when not to lift, since a tall notice would be
  pushed up the page. Scrolling the bar to its place as selecting starts is
  the smaller alternative. Either is a decision.
- **Nobody has heard it.** What the live announcer is given was read; no run
  with VoiceOver was made.
- **The Japanese and Traditional Chinese sentences await a native reader**
  ([../i18n.md](../i18n.md)).
- **After a failure there is no *View*.** An error notice has nothing to
  press, so its rows to check are a count, until the receipt lands.
- **Only the first row can be opened**, and nothing on the ledger marks the
  others: no grade is written.
- **A queue cleared and filled again before the notice** still says that the
  failed receipt stays. By reading, and not reproduced, an owner who returns
  while the queue's counts are being retaken could find them at 0 and lose
  that sentence.
- **The memory of what was asked ends with a reload**, after which a receipt
  that keeps failing asks once more.
- **What a pass did for an account that has left is not kept.** It is dropped
  at the flush, and that account is not told on its return.
- **A photo an earlier pass dropped is not counted again on a replay**, as
  0142 records.
- **The sentence *The transactions were saved, but* can stand twice**, for two
  reasons a photo was lost, after a first sentence that already says they
  were imported.
