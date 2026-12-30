# 292. Sync Now says what it sent, a receipt that could not be imported says so, and the card counts three states apart

**Status:** Accepted · **Date:** 2026-12-27 · **Issues:** #693

Reference documentation lives in
[../receipt-import.md](../receipt-import.md), [../pwa.md](../pwa.md),
[../i18n.md](../i18n.md), [../ui-overflow.md](../ui-overflow.md) and
[../e2e.md](../e2e.md).

The offline queue said more than it knew, and kept quiet about what it did
know. *Sync Now* raised *Queue synced successfully* once the queued receipts
had been handed to the reader, before one of them was read, and raised it too
when every one then failed. A receipt that failed raised nothing: it went back
into the queue, and the card on *Settings → AI Processing* counted it among
its *pending items*, as if it had yet to be tried. Now *Sync Now* says how
many receipts it sent, how many are out of tries and were not sent, and that
the sync failed where it broke off part-way. A receipt that could not be
imported says so itself, on a reconnect as on a press, and says something else
on the try that was its last. The card shows what waits, what is being read
and what could not be imported apart. And a write to the queue's log that the
browser refuses no longer leaves *Sync Now* disabled for the session. These
are lines of #693.

Closes three gaps of
[0279](0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md):
*Queue synced successfully* shown when every receipt then failed, the card
that counts failed receipts as pending items, and
`aiPage.offlineQueueDescription`, which promised a reconnect and which no
template showed.

Narrows a gap of
[0290](0290-the-drains-notice-asks-about-a-type-its-reader-doubted.md):
a press on *Sync Now* raises the page's own notice as well. It still does,
in other words, and now always before any receipt's, so it cannot take the
place of a receipt's question. What is left is that a receipt's notice takes
the place of the page's.

Leaves standing 0290's drain of several receipts, in which each notice
replaces the one before. A failed receipt now raises one too, so there are
more of them.

Narrows a gap of
[0142](0142-a-queued-receipt-lands-whole-or-says-what-it-dropped.md):
the retry budget that one surface shows. The failure that spends a receipt's
last try now says so wherever the reader is, once, and the page says it
again on *Sync Now*.

Amends
[0142](0142-a-queued-receipt-lands-whole-or-says-what-it-dropped.md),
whose drain says how it went in one notice for a receipt that landed, and
said nothing for one that did not. There is still one notice a receipt; a
failure now has one.

Keeps
[0279](0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md)'s
drain: *Sync Now* drains whatever the switch says, and turning Auto-sync on
over a waiting queue runs the same method, notice included. Keeps the
bounded tries of
[0015](0015-reclaimed-receipts-replay-idempotently.md), the try its launch
sweep charges among them, and the rule of
[0065](0065-an-attempt-is-recorded-where-it-runs.md) that a failed drain is
recorded in Import History and sends no event.

Applies
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
join of two sentences, `joinSentences`, and
[0149](0149-the-review-step-says-what-it-changed.md)'s two seconds more on
screen for each sentence past a notice's first, counted in the joined text
as 0290 counts them.

## Context

Two services share the work. `OfflineQueueService`
(`src/app/core/services/offline-queue.service.ts`) holds the photos on the
device; its `syncQueue()` marks each entry `processing` and dispatches a
`process-queued-image` event for it. `OfflineQueueProcessorService`
(`offline-queue-processor.service.ts`, beside it) hears the event, reads the
photo, writes its rows and marks the entry `completed` or `failed`. The
first cannot wait for the second, so when `syncQueue()` answers, nothing has
been read.

- **The page's notice.** `syncQueue()` answered `{ success, failed }`, where
  `success` counted events dispatched. `AiSettingsPageComponent` read
  neither. It raised `aiPage.queueSynced` as a success notice whenever the
  call came back, for a queue whose every entry was out of tries as well.
- **A sync that broke off.** Where a read or a write of the queue threw
  part-way, `syncQueue()` caught it, wrote it to the console and answered
  its counts as if it had finished. The page said *Queue synced
  successfully* over that too.
- **The order.** Each event went out inside the loop, with further writes to
  the queue and its log still to come. A receipt could answer before the
  sync did, and the page's notice then took the place of the receipt's.
- **A failed receipt.** The processor marked the entry `failed`, and the
  attempt was filed in Import History. No notice was raised, on a press or on
  a reconnect. 0279's own browser run met it: no provider was connected,
  every receipt handed out ended `failed`, and the one thing said was
  *Queue synced successfully*.
- **The last failure.** An entry gets three tries (`MAX_RETRY_COUNT`), and
  after them no sync hands it over. Nothing said that it had come to that,
  or that the receipt had to be scanned again.
- **The card.** Its figure was `pendingCount`, the entries waiting and the
  entries failed added together, over the words *pending items*. An entry
  being read was in no count at all, and *Clear Queue* was disabled while
  the figure was 0. So an entry whose read hung could not be seen, and could
  not be cleared until the next launch swept it back.
- **The log.** `syncQueue()` raised its busy flags and then awaited a write
  to the `sync-log` store outside its `try`. A browser that refused that
  write, for want of room say, rejected the sync with the flags still up.
  The page said *Failed to sync queue*, *Sync Now* stayed disabled, and
  every later sync answered that one was already running, until a reload.
  The write in the `catch` could reject as well, and the reconnect handler
  calls `syncQueue()` with nothing to catch it.

## Decision

### A sync answers what it sent, and the page says that and no more

`syncQueue()` answers `{ sent, failed, brokeOff }`. `sent` is what `success`
always counted: the entries marked and handed to the reader. The name says
what is known at that moment. `failed` counts the entries found already out
of tries, which no sync sends. `brokeOff` is true when a read or a write of
the queue threw and ended the sync before it had gone through every entry;
the two counts then hold what it had done by that point.

The call answers a failure and never rejects. A rejection would lose the
counts of what had already been sent, and the reconnect handler has nothing
to catch it with. So the page's `try` round the call is gone, and
`aiPage.queueSyncFailed`, which it raised for a rejection, is now raised for
`brokeOff`.

The page makes one notice of the three, in `reportSync`, always in the order
sent, out of tries, failed:

| What the sync did | Tone | The notice, in en | On screen |
|---|---|---|---|
| sent some | info | *Reading 3 queued receipts.* | 3000 ms |
| found some out of tries | error | *2 queued receipts couldn't be imported after 3 tries. Scan them again.* | 7000 ms |
| sent some, found some out of tries | error | *Reading 3 queued receipts. 2 queued receipts couldn't be imported after 3 tries. Scan them again.* | 9000 ms |
| broke off with nothing sent | error | *Failed to sync queue.* | 5000 ms |
| sent some, then broke off | error | *Reading 3 queued receipts. Failed to sync queue.* | 7000 ms |
| found some out of tries, then broke off | error | *2 queued receipts couldn't be imported after 3 tries. Scan them again. Failed to sync queue.* | 9000 ms |
| all three | error | *Reading 3 queued receipts. 2 queued receipts couldn't be imported after 3 tries. Scan them again. Failed to sync queue.* | 11000 ms |
| none of the three | none | nothing | |

The sentences are `aiPage.queueSent`, `aiPage.queueOutOfTries` and
`aiPage.queueSyncFailed`. In Japanese they are 「キューの領収書{{count}}件を読み取っています。」,
「キューの領収書{{count}}件は{{tries}}回試しても取り込めませんでした。もう一度スキャンしてください。」
and 「キューの同期に失敗しました。」, in Traditional Chinese
「正在讀取佇列中的 {{count}} 張收據。」,
「佇列中的 {{count}} 張收據試了 {{tries}} 次仍無法匯入。請重新掃描。」 and
「同步佇列失敗。」. The last was already in the catalogs and gains its closing
stop in the three, since it now stands after other sentences.
`aiPage.queueSynced` leaves the three catalogs.

*Reading* is an info notice and not a success: nothing has succeeded yet.
What became of each receipt is the receipt's own to say, below. A sync that
sent nothing, found nothing out of tries and did not break off, because one
is already running, the device is offline, nobody is signed in or nothing is
queued, raises no notice, since there is nothing true to say about receipts.
The notice is an info one only where the first sentence stands alone. Either
of the others makes it an error: one reports a loss and asks the reader to
scan again, the other says that receipts may not have been sent.

Turning Auto-sync on over a waiting queue says the same, a sync that breaks
off included, since it runs the page's same method.

### The hand-over is the last thing a sync does

The loop now only marks entries and collects their ids. The events go out
after the last write to the queue and its log, after the busy flags are down
and the counts retaken, with no `await` between the first of them and the
`return`. The page's sentence is therefore up before any receipt can answer,
since the processor's first act is a read of the device's database. A
receipt's notice replaces the page's, and never the other way about: the
receipt's is the later news.

An entry marked before a sync broke off is handed over too. It already reads
`processing`, and nothing else would take it up before the next launch.

### A log write that is refused costs the log entry

`logSync` catches its own failure and writes it to the console. The log is a
record of the work: it must not hold the busy flags up, and must not reject
a sync the reconnect handler calls bare. The recount that closes a sync is
caught in the same way. With the hand-over now after it, a recount that
rejected would have left entries marked `processing` and never handed over.

### A receipt that could not be imported says so, once

`markNotImported`, in the processor, marks the entry `failed` and then
raises an error notice:

| When | Key | The notice, in en |
|---|---|---|
| tries are left | `import.queuedReceiptNotImported` | *A queued receipt couldn't be imported. It stays in the queue for another try.* |
| the failure spent the last try | `import.queuedReceiptGivenUp` | *A queued receipt couldn't be imported after 3 tries. Scan it again.* |

In Japanese they are
「キューの領収書を取り込めませんでした。もう一度試せるよう、キューに残ります。」 and
「キューの領収書は{{tries}}回試しても取り込めませんでした。もう一度スキャンしてください。」,
in Traditional Chinese 「佇列中的收據無法匯入。它會留在佇列中，等待再試一次。」 and
「佇列中的收據試了 {{tries}} 次仍無法匯入。請重新掃描。」. Each is two sentences in the
three languages, so each is up for 7000 ms.

*Amended by
[0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
both keys are gone. The receipts that failed are counted in the one notice of
their drain, and those out of tries read `aiPage.queueOutOfTries`. *Sync Now*
still speaks first and waits for no read.*

- **It comes from the drain, not the page.** The drain runs on a reconnect
  as well, with the page closed, and it alone knows how a receipt ended.
- **It says *imported*, not *read*.** The same path takes a read that found
  nothing, a read that threw, and rows the ledger refused after a good read.
  *Imported* is true of all three.
- **Which sentence** is decided by the count the entry held before the try,
  read off the record the drain had already fetched. `MAX_RETRY_COUNT` is
  exported for it, and fills `{{tries}}` in the page's sentence too.
- **Only when the failed mark landed.** `updateImageStatus` answers `false`
  for an entry *Clear Queue* took while it was being read, or a queue closed
  for an upgrade. *It stays in the queue* would be untrue of the first and
  unknown of the second.
- **Not for an entry handed back.** One that belongs to another account, or
  whose providers are not up, goes back to `pending` with its try unspent.
  Nothing failed.
- **Only to the receipt's owner.** A read takes its time, and the account
  can change under it. So the owner is compared with the account signed in
  once more, after the mark is recorded. With nobody signed in by then,
  or another account, the entry is marked `failed` and its try charged all
  the same, and nothing is said: the notice would tell whoever is on the
  page of a receipt that is not theirs.
  *Amended by
  [0301](0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md):
  a read that finds nothing after its owner has left is handed back as
  `pending`, its try unspent, since the owner is asked again as the read
  answers. A read that throws is marked `failed` as here.*

The notice has the two faults 0142 would not raise a second toast for: only
*Close* to press, and no receipt named. It is taken as 0290 took its
question, for what it is about. It is the receipt's only notice and not a
second one, and what it reports is a whole receipt that is not in the
ledger, on a path where the paper may be gone by the next day.

### The card's figure is what waits, and two lines say the rest

The queue publishes `waitingCount`, `readingCount` and `failedCount`, all
set from one read of the signed-in account's entries, so no entry is counted
twice or missed between two of them. `pendingCount` keeps its meaning,
waiting and failed together, and is now computed from the other two: it is
what a drain looks at, and what enables *Sync Now* and the drain on a
reconnect.

The card's figure and its *pending items* show `waitingCount`. Under them,
each only while it is not zero:

| Key | en | ja | tc |
|---|---|---|---|
| `aiPage.queueBeingRead` | *2 being read* | 「2件を読み取り中」 | 「2 張讀取中」 |
| `aiPage.queueNotImported` | *1 couldn't be imported* | 「1件は取り込めませんでした」 | 「1 張無法匯入」 |

*Sync Now* stays enabled over failed entries alone, since a sync does take
them again until their tries run out.

### *Clear Queue* takes anything in the queue

It is enabled while any of the three counts is above zero, a receipt being
read included. `clearAll()` always deleted such an entry; only the button
stood in the way. An entry whose read hangs would otherwise be shown as
*being read* for the session with nothing to be done about it.

### The unread promise leaves the catalogs

`aiPage.offlineQueueDescription` said that images captured offline are
processed on coming back online, which the switch may forbid. No template
showed it, so it is removed rather than reworded.

### Where it is held

- **What a sync answers.** `offline-queue.service.spec.ts`, under *syncQueue*:
  *answers sent for each receipt handed over and failed for each already out
  of tries*; *hands receipts over only after its last queue write, so no
  receipt answers before the sync does*; *still hands over the receipts it had
  marked when a later one cannot be written*; *answers that it broke off, with
  nothing sent, when the queue cannot be read, and never rejects*; *answers
  that it broke off and hands over what it had marked, counted beside the ones
  out of tries*; *does not say a sync that ran clean broke off*; *still hands
  over when the closing recount is refused, so no receipt is left marked and
  unread*; *answers its counts, lowers its busy flags and lets the next sync
  run when the log write is refused*.
- **The counts.** The same file, under *waiting, being read and failed,
  counted apart*: *follows an entry through a queue, a hand-over, a failure
  and a landing*; *counts all three for the account that signs in after the
  database opened*; *counts a receipt being read for its own account only*;
  *clears a receipt being read with the rest of the queue (pin)*.
- **The page's notice.** `ai-settings-page.component.spec.ts`, under *saying
  what a sync sent*, in the English catalog's words: *says how many receipts
  were sent: ${words}*, for one and for three; *raises no notice of any kind
  when nothing was sent and nothing is out of tries*; *says the out-of-tries
  sentences alone as an error, timed for both*; *joins both in one error
  notice timed for its three sentences*; *says a sync that broke off with
  nothing sent failed, alone, as an error*; *says what a sync sent before it
  broke off, then that it failed, in one error notice*; *says sent, out of
  tries and failed in that order, timed for all their sentences*; *raises no
  failure sentence for a sync that ran clean*; *says the sync failed when
  turning Auto-sync on over a queue whose sync breaks off*; *says what it
  sent when turning Auto-sync on over a waiting queue*.
- **The card.** The same file, under *the card's counts*: *counts what waits
  in the figure, and draws being read and couldn't be imported only while
  there are any, in ${locale}*, for the three languages; *leaves Sync Now
  enabled with only failed entries (pin)*; *leaves Clear Queue enabled with
  only a receipt being read, so a read that hangs has a way out*; *disables
  Clear Queue over an empty queue*. `ai-settings-page.overflow.spec.ts`:
  *holds the Offline Queue card's figure and both lines inside the card at
  320 px and text size 1.3, in ${locale}*, for the three.
- **The receipt's notice.** `offline-queue-processor.service.spec.ts`, under
  *a receipt that could not be imported*. For a read that finds nothing, a
  read that throws and a ledger that refuses the rows: *says so in an error
  notice that stays up for its second sentence when ${when}*; *says to scan
  it again on the failure that spends the last try, when ${when}*; *says
  nothing when the failed mark did not land and ${when}*. Then *still says it
  stays for another try on the failure before the last*; *says so in
  ${locale}, up for its second sentence* and *names the try count in
  ${locale} on the last try*, for ja and tc; *says nothing for an entry that
  ${which}*, for one not in the queue, one that could not be read out of it,
  another account's, and one whose providers are not up; *leaves a receipt
  that lands beside one that fails to raise its own notice*; *marks the
  entry failed and says nothing when ${who} while the read was out and the
  read ${how}*, for an owner who signed out and for another account signed
  in, over a read that throws and one that finds nothing.
- **The catalogs.** `npm run i18n:check` reads that every key the code
  writes out resolves in every catalog. `translation-keys.spec.ts` holds the
  three to one key set and one set of placeholders: *keeps the same key set
  in ${name} as in ${REFERENCE}* and *fills the same placeholders in ${name}
  as in ${REFERENCE}*.

On the emulators, `offline-queue-processor.service.smoke.spec.ts` holds the
receipt's notice and the three counts. The queue's store in the browser, the
drain and the writes under the rules are real. The reader is a stand-in that
refuses or answers, and so are the session, the translator, which answers in
the English catalog's words, and the notification service, so the cases read
the words asked for and no notice on screen.

- *says a queued receipt its provider refused was not imported and counts it
  failed, not waiting, and says it is given up on the try that spends the
  last* syncs one receipt three times, and reads the one error notice of each
  try, the stored entry and the counts.
- *raises both notices when one drain lands one receipt and fails another, and
  counts only the failed one* reads one success notice, one error notice, the
  entries *completed* and *failed*, and the landed row in the ledger.

Both timed out waiting for the notice with the notice taken out, and both
failed on the counts with failed entries counted as waiting. With the last try
never recognised, the first failed at its third try. Both also read what each
sync answered, `brokeOff` false among it. An older case that said *the card's
count* is now *a failed drain leaves the queue's pending count at 1, and a
reload counts it again once signed in*, since the card's figure no longer
counts a failed entry. No emulator case presses *Sync Now*, reads the card's
lines or breaks a sync off: the page's notice, its card and `brokeOff` true
are held by the unit cases above.

## What was rejected

- **Waiting for the reads and then saying how the sync went.** One notice
  with the true totals is what *synced* seemed to promise. A sync hands its
  receipts over by an event and cannot await them, a read can hang, and the
  same drain runs on a reconnect with no page to report to. Each receipt
  already spoke for itself when it landed; it now does when it does not.
- **The count alone, with failures left to the card.** *Reading 3 queued
  receipts.* is true whatever follows, so the notice for a failure could
  have been left out. Then a receipt that failed on a reconnect would still
  have said nothing to anyone who did not open the page, and the last try
  would have gone by unsaid.
- **One sentence for every failure.** *It stays in the queue for another
  try* is untrue once the tries are spent. That is the one failure the
  reader has to act on.
- **Two figures, waiting and failed, with nothing said of a read in
  progress.** After *Sync Now* the card would show 0 while three receipts
  were out, and an entry whose read hung would have stayed as invisible as
  it was.
- **Making `pendingCount` count only what waits.** A failed entry is still
  taken by the next sync, so *Sync Now* and the reconnect would have stopped
  trying a queue that held only failures.
- **Letting a sync carry on past a refused log write at each place it
  writes.** There are several such places in one method. The rule belongs to
  the log, so it is held in `logSync`, once.

## Consequences

- *Sync Now* claims nothing about a receipt that has not been read.
- A sync that breaks off says so, after what it had already sent.
- A queued receipt that fails says so wherever the reader is in the app, and
  a queue that keeps failing says so at each drain, up to the last try.
- A receipt out of tries is said on every *Sync Now* until it is cleared,
  since the sync finds it there each time.
- The card's figure is lower than it was for the same queue where entries
  have failed: they have moved to their own line.
- The page's sentence can be short-lived. A receipt that is answered at once
  puts its own notice in its place.
- Every new notice but *Reading* standing alone is an error notice, which the
  live region is given as assertive, where the old one was a polite success.
- A caller of `syncQueue()` reads `sent`, not `success`, and learns of a sync
  that failed from `brokeOff` alone: there is no rejection to catch. A
  stand-in for the queue in a spec of this page answers all three fields,
  and needs the three counts beside `pendingCount`.
- The drain's two timed notices, the type question and the failure, take
  their length from one method, `noticeDurationMs`. The type question's is
  what it was.

## What the browser runs found

Journey 227, read on 2026-12-27 on the emulators as the seeded account, on
`/ai` at 1024 by 768, and at 320 by 800 with the text size at 1.3. The
app's window was off screen for the run, so nothing was read in view: what
is read is each notice as the app's `NotificationService` was handed it,
the snackbar's text and class, the live region, the card's text and boxes,
and the queue's own entries.

All of it is diagnostic-grade. The reader was a stand-in laid on
`AIStrategyService` from the page, which held each read until the run
answered it with a refusal, an empty reading or one row. Each photo was put
in the queue by a call to `queueImage`, as in journey 214, and the reconnect
was an `online` event dispatched by hand. The presses on *Sync Now*, *Clear
Queue* and the *Auto-sync* switch were real.

| What was done | What was said | The card after it |
|---|---|---|
| three receipts queued, *Sync Now* | one info notice, *Reading 3 queued receipts.*, before any receipt's own | 0 *pending items*, *3 being read* |
| the first read refused | an error notice, 7000 ms: *A queued receipt couldn't be imported. It stays in the queue for another try.* | *2 being read*, *1 couldn't be imported* |
| the second read lands one row | a success notice, *1 transaction imported* | *1 being read*, *1 couldn't be imported* |
| the third read finds nothing | the same error notice | *2 couldn't be imported* |
| *Sync Now* twice more, both reads refused each time | *Reading 2 queued receipts.*, then the receipt's notice twice; on the third try, *A queued receipt couldn't be imported after 3 tries. Scan it again.* twice | *2 couldn't be imported* |
| *Sync Now* with both out of tries | one error notice, 7000 ms: *2 queued receipts couldn't be imported after 3 tries. Scan them again.*; nothing handed to the reader | unchanged |
| a fourth queued, *Sync Now* | one error notice of three sentences, 9000 ms: *Reading 1 queued receipt. 2 queued receipts couldn't be imported after 3 tries. Scan them again.* | with a fifth queued: 1 *pending items*, *1 being read*, *2 couldn't be imported* |
| the queue's own read made to reject once, *Sync Now* | one error notice, *Failed to sync queue.*; the next sync ran | unchanged |
| *Clear Queue* with one being read | *Queue cleared*; the held read, refused after it, said nothing | 0 *pending items*, no lines |
| *Auto-sync* turned off, one queued, then turned on | *Reading 1 queued receipt.*, handed out once; refused, the receipt's own notice | *1 couldn't be imported* |
| an `online` event with one failed entry | nothing from the page; then the refused read's own notice | not read; the entry stood failed with two tries spent |

Where two receipts failed in one drain the second notice took the first's
place on screen, the gap restated below.

With all three lines drawn, at 320 by 800 and text size 1.3, the card held
every part inside itself in English, Japanese and Traditional Chinese,
nothing was cut, and the page did not scroll sideways.

**Found and fixed: a press that dropped focus.** *Sync Now*, once its press
had left nothing waiting, and *Clear Queue*, once its press had emptied the
queue, were disabled under the focus, which fell to the page. Both buttons
now carry `disabledInteractive`, as the transaction list's bulk buttons do:
a held button stays in the tab order with `aria-disabled="true"` and keeps
focus. Material lets a press through to a button held this way, so each
handler returns first when its button is held (*fix(ai): Sync Now and Clear
Queue keep focus when a press holds them*).
`ai-settings-page.component.spec.ts` holds it under *a press that holds its
own button*: *keeps focus on Sync Now when the sync leaves nothing
waiting*, *keeps focus on Clear Queue when the clear leaves nothing
queued*, and a press on each held button, which asks for nothing and says
nothing. Read again on the fixed page with real keys: after Enter on *Sync
Now* over two queued receipts, *Reading 2 queued receipts.*, the button
held and focus on it, and a second Enter handed nothing out and said
nothing; the same on *Clear Queue*, after *Queue cleared*.

Not read: a real provider; a real loss of connection and its return; a try
charged by the launch's own sweep; one notice taking another's place as
painted; a screen reader.

## Things that only became apparent while building

- **Moving the hand-over last put a recount in front of it.** The recount in
  the `finally` could reject, which before had cost only the answer: the
  events had gone. With the events after it, the same rejection would have
  left every entry marked and none handed over. It is caught now, and has
  its own case.
- **A renamed field hides what a failing case shows.** With `success` still
  in the service the new cases did not compile, which says nothing about
  behaviour. Run again with the field renamed and nothing else changed, they
  failed for their reasons: hand-overs among the writes, a refused log write
  rejecting the sync, and the page still raising `queueSynced`.
- **The cases of silence pass before the change.** *Says nothing for an
  entry that …* and its neighbours held while the drain raised no failure
  notice at all. What they guard is the notice that now exists, so each
  waits for the status write and a little longer before it looks.
- **A case that fails the second of two writes must not name which is
  second.** Two photos queued in one millisecond have no fixed order between
  them. The case that breaks a sync off part-way records whichever entry was
  marked first and expects that one handed over.
- **The owner was asked about before the read and not after it.** Both of
  the drain's checks stand ahead of `processReceipt`, which was enough while
  a failure said nothing. The notice is raised after the read, when the
  account may have changed, and the first draft of it asked nobody. Found
  reading the finished code against the rule above, *not for another
  account's*; the four cases failed before the comparison went in.

## Known gaps

- **Receipts drained together still show one notice at a time.** Each raises
  its own and each replaces the one before, so of three failures a reader may
  see only the last. 0290 lists it for its question. The card's count is what
  stays.
  *Closed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  a drain raises one notice, which counts the receipts that failed.*
- **A notice nobody pressed for ends a waiting *Undo*.** Another notice in
  the *Undo* notice's place makes the delete at once
  ([0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
  A receipt that landed on a reconnect already did this; one that fails now
  does too.
- **A failure after some rows landed says the same sentence.** A receipt of
  which one row was written and another met a network error *couldn't be
  imported*, though part of it is in the ledger. The next try writes only the
  rest (0015). A last write to the queue that throws after every row landed
  reads the same.
  *Closed by
  [0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
  the failure's notice says how many of the receipt's transactions are in
  the ledger, and on the last try says to add what is missing and not to
  scan again.*
- **A try spent by the launch sweep counts among the three.** An entry found
  half read at launch is charged one (0015), so *after 3 tries* can cover
  tries that were interrupted and never answered.
- **A reconnect does not say how many receipts are out of tries.** The
  handler for `online` reads nothing of what `syncQueue()` answers. An entry
  that failed its last try was told of then, but one whose last try the
  launch sweep charged raises no notice until *Sync Now*. The card counts it
  as failed once a sync has met it, and as waiting before. A sync that breaks
  off on a reconnect goes unsaid for the same reason.
  *Closed by
  [0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
  the handler passes what the sync answered to a root service, which says
  how many are out of tries and that the sync broke off, and leaves unsaid
  how many it sent.*
- **An entry marked just before a recount throws waits for the next
  launch.** `updateImageStatus` recounts the queue after its write. If that
  recount throws inside the sync's loop, the entry is already marked and not
  yet among those to hand over, so it stands as *being read* with nobody
  reading it until the next launch sweeps it back. The sync does say that it
  failed. Handing over by the write and not by the whole call would close it.
- **`sent` can count an entry that was gone.** The sync does not read what
  `updateImageStatus` answers for an entry it marks, as 0142 records. One
  cleared mid-sync is still handed over; the drain finds no record of it and
  says nothing.
- **Clearing a receipt that is being read does not stop the read.** The entry
  goes, and rows the reader then answers are still written to the ledger,
  with their notice.
- **A hand-back that throws is taken for a failure.** Where the write that
  returns an entry to `pending` itself fails, the drain marks the entry
  `failed` and charges it a try on no read. Its owner, if still signed in,
  is told it could not be imported; another account is told nothing.
  *Closed by
  [0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
  the throw is logged and goes no further, with no mark, no try and no
  notice.*
- **The notice of a receipt that landed asks nothing about its owner.** The
  drain's older sentence, *{n} transactions imported*, is raised as it was
  before this record: a receipt whose read ends after its owner signed out
  says it to whoever is on the page. Read in the code, not run.
  *Closed by
  [0301](0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md):
  the owner is asked again once the read has answered, before each row, before
  the `completed` mark and before the notice. A receipt whose owner has gone
  is handed back to wait, with nothing written for another account and
  nothing said.*
- **An error with an empty message charges no try.** `updateImageStatus`
  counts a try only when it is given a reason. On the last try such a failure
  says *Scan it again* though the entry would be handed over once more.
  *Closed by
  [0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
  a reason that is empty is charged like any other and stored as `Unknown
  error`.*
- **The three counts are not reset when the queue closes for an upgrade.**
  They keep their last values beside the note that asks for a reload, as
  `pendingCount` did.
- **Two things no case reads.** The order case records writes to the
  database, so an `await` that wrote nothing, put between the hand-over and
  the return, would pass it. And the English singular of
  `aiPage.queueOutOfTries` is never rendered in a case.
  *Closed by
  [0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
  a case starts a read of the queue at each hand-over and expects the sync
  to answer first, and the singular is rendered through the page and the
  notice service.*
- **The drain still writes no success record** (0065), so what it imported is
  said in its notice and nowhere else.
- **A held *Sync Now* or *Clear Queue* names no reason.** Each stays in the
  tab order while it has nothing to do, so that a press cannot drop focus,
  and says only that it is unavailable. The card's figure and lines beside
  it are the reason; the button does not point at them, as an action over a
  count does elsewhere
  ([0217](0217-an-action-with-nothing-to-act-on-is-disabled-with-its-reason-and-delete-all-stays-for-a-household-member.md)).
  *Closed by
  [0301](0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md):
  each is described, while held, by the card's lines that are drawn, and
  *Sync Now* by the page's offline line too while offline.*
- **No native reader has read the ja and tc words**, those of
  `aiPage.queueSyncFailed` with their new stop among them, and no screen
  reader has been heard reading the notices.
