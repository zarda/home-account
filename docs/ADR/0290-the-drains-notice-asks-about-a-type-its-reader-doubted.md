# 290. The drain's notice asks about a type its reader doubted

**Status:** Accepted · **Date:** 2026-12-26 · **Issues:** #464

Reference documentation lives in
[../receipt-import.md](../receipt-import.md), [../i18n.md](../i18n.md) and
[../e2e.md](../e2e.md).

A receipt kept in the offline queue is read and written with nobody asked.
Every other door that reads a receipt asks which way the money moved where
its reader was not sure
([0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)),
and the queue's drain could not: it has no review card and no form. A
refund the reader could not tell from a purchase landed as income, and the
one notice the drain raises said *1 transaction imported*. 0185 recorded
it, and #464 still lists it. Now the notice goes on to ask. Where a row
that landed carries a type grade under the bar, the imported sentence is
followed by the type question the review card and the form already use,
`import.verifyType`. Nothing else about the drain changes: it still writes
unreviewed, and it writes no grade, no success record and no event.

Narrows a gap of
[0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md):
the drain that writes unreviewed and uncounted. A type the reader doubted
is now said, once, in the receipt's notice. Nobody sees a flag on the row,
the grade never reaches a document, and the type counts reach neither
Import History nor `receipt_confirm`, as before.

Amends
[0142](0142-a-queued-receipt-lands-whole-or-says-what-it-dropped.md),
whose drain says how it went in one snackbar. There is still one notice
a receipt. 0142 kept the losses out of a second toast because one would
arrive with nothing to click and no way to tell which receipt it belonged
to. The sentence added here has both faults, and is taken all the same,
for the reason under *A sentence with the faults 0142 named*.

Keeps the rule of
[0065](0065-an-attempt-is-recorded-where-it-runs.md) that a queued receipt
whose rows land leaves no record, and that the queue door sends no event,
and the replay of
[0015](0015-reclaimed-receipts-replay-idempotently.md), on which the count
below rests.

Applies
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
join of two sentences, `joinSentences`, and
[0149](0149-the-review-step-says-what-it-changed.md)'s two seconds more on
screen for each sentence past a notice's first, as
[0279](0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md)
did for the camera's notice.

Two more lines of #464 are taken beside this one: the refund print that
[0286](0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)
reads, and the flag's sentence that
[0288](0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)
opens to the keyboard. A slip in 0286's print, read on the device, carries
a type grade under the bar on either of its lanes, so one read there in a
drain is among the rows this notice asks about. That is read from the
grades: no case drains that print.

## Context

`OfflineQueueProcessorService.processQueuedImage`, in
`src/app/core/services/offline-queue-processor.service.ts`, runs once for
each queued photo: when the connection comes back with Auto-sync on, on
*Sync Now*, and when Auto-sync is turned on over a waiting queue (0279).
It hands the photo to the reader, on the device or in the cloud, and
writes each row the reader answers through `toCreateTransactionDTO`. There
is no review step, since there may be no one looking, and a receipt held
back for one would wait unread. 0142 lists it among its gaps: a drained
row does not pass back through the review step.

- **The notice.** Each receipt whose rows land raises one:
  `settings.transactionsImported` as a success notice, or
  `settings.transactionsImportedPartial` as an info notice where a row was
  refused or a photo did not attach (0142).
- **The type.** A reader grades the type it filed where it was not sure.
  Every income reading is graded under the bar: 0.5 or 0.6 on the device
  ([0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)),
  and 0.5 from a cloud reader (`MODEL_INCOME_GRADE`, 0185). So is an
  expense the print argued with, at 0.3, among them a purchase the device
  read at or past an aside that nothing marks
  ([0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)).
  A purchase nothing contradicts carries no type grade. On the review card
  and the form a grade under 0.7 (`VERIFY_FIELD_THRESHOLD`) shows the
  type's flag, whose sentence is `import.verifyType`.
- **The drain.** It writes the type as read and drops the grade: the row's
  DTO carries no `fieldConfidence`. So a refund the reader was unsure of
  became income, and a purchase it was unsure of an expense, under
  *1 transaction imported* and nothing more.

0185 listed it under Known gaps: a queued refund lands as income, nobody
sees its flag, the grade never reaches a document, and the drain writes no
success record, so its flags reach neither Import History nor
`receipt_confirm`.

## Decision

### The notice goes on to ask

`createTransactions` also answers `typesFlagged`, and `processQueuedImage`
reads it. Where it is above zero, the receipt's notice is the imported
sentence followed by `import.verifyType`, joined by `joinSentences`, so
each language keeps its own stop:

| Language | The notice, for one transaction | Sentences | On screen |
|---|---|---|---|
| en | *1 transaction imported. Double-check income or expense — the scan could not tell a purchase from a refund for certain* | 2 | 5000 ms |
| ja | 「1件の取引をインポートしました。収入か支出かを確認してください。スキャンでは購入か返金か確定できませんでした」 | 3 | 7000 ms |
| tc | 「已匯入 1 筆交易。請再確認是收入還是支出，掃描無法確定這是消費還是退款」 | 2 | 5000 ms |

No string was added. The question is the catalogs' own, word for word what
the card's and the form's flags say. The catalogs end it with no stop, and
the join closes the sentence before it and leaves the one after as it was
written (0187), so the notice ends with none in the three languages. The
drain writes as it did: the type as the reader filed it, no grade, no
success record and no event.

Where a row was refused or a photo did not attach, the question follows
the skipped count: *1 transaction imported, 1 skipped. Double-check income
or expense — …*, in Japanese
「1件の取引をインポートしました（1件スキップ）。収入か支出かを確認してください。…」
and in Traditional Chinese 「已匯入 1 筆交易，略過 1 筆。請再確認是收入還是支出，…」.

Where no landed row's type was doubted, the notice is as it was, in its
words, its tone and its time on screen.

*Amended by
[0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
the drain no longer asks the question. The one notice of a drain counts the rows
whose type, amount or date the reader doubted, *2 rows need a second look*, and
*View* opens the first.*

### What is counted is the rows that landed

`typesFlagged` is `countTypeAnswers`, the count the review step files, over
the rows `landed` counts.

- **A row an earlier pass wrote is counted.** A drain is replayable (0015):
  a pass that fails after some rows landed raises no notice, and the next
  pass finds those rows by their ids and writes only the rest. Counting
  only what this pass wrote would leave a doubted row of the failed pass
  never asked about. The cost is that a replay of a receipt whose notice
  was raised asks again.
- **The grade is this pass's.** The ledger keeps none, so the count is read
  off what the reader answered on the pass that raises the notice.
- **A row the ledger refused is not counted.** Its amount rounded to
  nothing in its currency (`INVALID_AMOUNT_ERROR`), nothing was written,
  and there is nothing to look at.
- **A grade at the bar, a confident grade and no grade are no doubt**
  (`gradeNeedsVerification`), on either side: a doubted expense asks as a
  doubted income does.
- **One question, however many rows.** The sentence is said once and gives
  no count.

### An info notice, up for every sentence it holds

A notice that asks is an info notice, since it wants something of whoever
reads it, where *imported* alone is a success. It stays up
`NOTIFICATION_DURATION_MS.info`, 3000 ms, and
`NOTICE_MS_PER_EXTRA_SENTENCE`, 2000 ms, for each sentence past its first.

The sentences are counted in the joined text, by `countSentences`. That
was the import wizard's own function for its round notice; it moves, as it
stood, to `src/app/core/utils/import-review.utils.ts` beside
`joinSentences`, and both callers read it. The parts cannot be counted in
its place: `import.verifyType` is one sentence in English and Traditional
Chinese and two in Japanese, so the Japanese notice holds three. The
wizard's own durations do not move.

### A sentence with the faults 0142 named

0142 would not raise a second toast for what a drain lost: it fires
unattended, with nothing to click and no way to tell which receipt it
belonged to. The question has the same two faults. Its notice's one button
is *Close*, and it names neither the receipt nor the row.

It is taken because of what it is about. What 0142 counted is a loss: a
row that is not in the ledger, or a photo missing from a row that is
otherwise right, and the count already says so. A type that is wrong puts
the amount on the other side of the ledger, in every total the row enters,
and until now no word anywhere said the receipt's reader had been unsure.
At every other door that doubt is asked about before the row is written.
Here it can only be asked after, and the notice is the one thing the drain
shows.

It is a second sentence and not a second notice, since a second snackbar
takes the first one's place before it can be read.

### Where it is held

- **The notice.** `offline-queue-processor.service.spec.ts`, under *a type
  the reader doubted*, through the catalogs' own words: *follows the
  imported notice with the type question when a landed row's type was
  doubted, as one info notice that stays up for its second sentence*,
  which also reads that the row's DTO carries no grade; *joins the two
  sentences with the language's own stop in ${locale}*, for ja and tc.
- **The rows counted.** The same file: *says only that it imported when no
  landed row's type was doubted*, over a confident grade, a grade at the
  bar and a row with none; *asks nothing about a doubted row the ledger
  refused*; *asks again on a replay that finds the doubted row already
  landed*; *puts the question after the skipped count when a photo did not
  land*; *raises a notice for each of two receipts drained together, and
  only the doubted one carries the question*.
- **The time on screen.** The same file: *stays up ${durationMs} ms for
  the ${sentences} sentences the notice holds in ${locale}*, for the three
  languages; *counts the sentences of the whole notice in ja, the skipped
  count before the question included*. `import-review.utils.spec.ts`,
  under *countSentences*: *ends a sentence at an ASCII stop only before
  white space or the end of the text*; *ends a sentence at a full-width
  stop wherever it stands, with no space after it*; *counts a last
  sentence that carries no stop, and nothing for an empty tail*; *counts
  nothing in a text that holds no words*; *counts ${sentences} in the
  imported line joined to the type question as the ${locale} catalog
  writes them*.
- On the emulators, `offline-queue-processor.service.smoke.spec.ts`: *a
  drained refund's one notice says it landed and asks about its type, and
  the row is stored as income with no grades*, through the real strategy
  over a cloud reader's answer, in the English catalog's words.
- Journey 225 of [e2e.md](../e2e.md).

Before the change, six of the eight cases first written for the notice
failed, and the two that pin a silence passed. With the count taken over
every row the reader answered, and not over those that landed, *asks
nothing about a doubted row the ledger refused* failed alone. The cases of
the time on screen came after; their run against the first time is under
*Things that only became apparent while building*.

The processor's JSDoc, the caller lists of `joinSentences` and
`countSentences`, and the JSDoc of `NOTICE_MS_PER_EXTRA_SENTENCE` in
`src/app/core/services/notification.service.ts` say the same.

## What was rejected

- **A success record for a drained receipt**, carrying the type counts, so
  that Import History and `receipt_confirm` would count a drained flag as
  they count a reviewed one. It reverses 0065, under which a queued receipt
  whose rows land leaves no record, its transactions being the record, and
  the queue door sends no event, the photo having been counted when it was
  queued. It needs a record id a replay can find: a drained row lands on an
  id its pass can work out again, and an `imports` record is saved under an
  id of the store's making, so a replayed receipt would be recorded twice.
  And it is a count nobody is asked through. It would say afterwards that a
  type had been doubted, on a page that may never be opened, and the refund
  would still have landed with nobody told.
- **One flat sentence's time**, as the camera's queued notice adds. That
  notice is two sentences in every language. This one is three in
  Japanese, which had 5000 ms where the wizard gives a notice of three
  sentences 7000. It is what the notice was first given, and what the
  count replaced.

## Consequences

- A refund that drains from the queue with its type in doubt says so,
  once. The row is changed in the ledger, as any other row is.
- **Every income row a drained receipt lands asks.** A reader's income
  reading is always graded under the bar (0162, 0185), whatever backed
  it, so the question is not kept for the refunds with least behind them.
- **A purchase whose type was doubted asks too.** A purchase the device
  reads at or past an aside that nothing marks has carried a type grade of
  0.3 since 0189, so one read there in a drain raises the question over a
  row that may be right as it was filed.
- A notice that asks is an info notice. Where the receipt lost nothing it
  was a success before; where a row or a photo was skipped it was an info
  notice already.
- A sentence joined to the asking notice later is counted with the rest,
  and its time on screen follows. The two notices that do not ask name no
  time of their own, and are one sentence each.
- A notice that joins catalog entries counts its sentences in the joined
  text. The camera's does not, and is right only while its two entries
  hold one sentence each in every language.

## What the browser runs found

Journey 225, read on 2026-12-26 on the emulators as the seeded account, at
1024 by 768, on the tree at `c53d258c`. The app's window was off screen for
the run, so nothing was read in view: what is read is each notice as the
app's `NotificationService` was handed it, the snackbar's text, the queue,
and the rows the emulator holds.

All of it is diagnostic-grade. A cloud reader answered from the page, as in
journey 108. Each photo was put in the queue by a call to the queue itself,
as in journey 214, not through the upload area, and the reconnect is an
`online` event dispatched by hand: the machine's connection was not taken
down. Auto-sync was on. Before each event the entry stood *pending* and no
notice had been raised; after it the queue was empty within 1.3 s, on one
request to the reader.

| Language | What the reader answered | Tone | The notice | On screen |
|---|---|---|---|---|
| en | a refund, as income | info | *1 transaction imported. Double-check income or expense — the scan could not tell a purchase from a refund for certain* | 5000 ms |
| en | a purchase, as an expense | success | *1 transaction imported* | none named: the tone's own |
| ja | a refund, as income | info | 「1件の取引をインポートしました（1件スキップ）。収入か支出かを確認してください。スキャンでは購入か返金か確定できませんでした」 | 7000 ms |
| tc | a refund, as income | info | 「已匯入 1 筆交易，略過 1 筆。請再確認是收入還是支出，掃描無法確定這是消費還是退款」 | 5000 ms |
| ja | a refund, as income, the quota answered from the page | info | 「1件の取引をインポートしました。収入か支出かを確認してください。スキャンでは購入か返金か確定できませんでした」 | 7000 ms |
| tc | a refund, as income, the quota answered from the page | info | 「已匯入 1 筆交易。請再確認是收入還是支出，掃描無法確定這是消費還是退款」 | 5000 ms |

Each drain raised one snackbar, and its text was the notice's.

The skipped count in the third and fourth rows was the venue's doing. The
seeded account stood two images under the free tier's limit of 200, the two
English drains took them, and the next two photos were refused
(`RECEIPT_IMAGE_LIMIT_REACHED`), each row written without its photo. So
the question after the skipped count was read as it is, in Japanese and
Traditional Chinese. The plain form was then read in both with the quota's
answer given from the page, a stand-in that was put back after.

Past the rules, the emulator held the rows of the first four drains, none
with a `fieldConfidence`: the English refund as income on `other_income`
and the purchase as an expense on `food_groceries`, each with its photo,
and the Japanese and Traditional Chinese refunds as income on
`other_income` with none. The rows of the last two drains were not read
back.

Not read: *Sync Now* was not pressed and `/ai` was not opened, so the
page's own notice beside the drain's is still unread; a drain of more than
one receipt; the notice's box; the live region; and a real loss of
connection.

## Things that only became apparent while building

- **The question is two sentences in Japanese.** The notice was first
  given one sentence's time more, flat, whatever it held: 5000 ms in every
  language. `import.verifyType` is one sentence in English and Traditional
  Chinese and two in Japanese, so the Japanese notice held three and was
  gone as soon as a notice of two. Run against that first time, *stays up
  7000 ms for the three sentences the notice holds in ja* and *counts the
  sentences of the whole notice in ja, the skipped count before the
  question included* failed, and the English and Traditional Chinese cases
  passed. The count under *An info notice, up for every sentence it holds*
  followed. One case moved with it: the Japanese case of *joins the two
  sentences with the language's own stop in ${locale}* expects 7000 ms
  where it had expected 5000.
- **A drain that counts its notice's sentences needs a translator that
  answers.** The emulator suite's stand-in for the translation service
  answered nothing, which a drain that only joined the notice's parts did
  not mind. One that counts the sentences of the text it raises failed on
  it. Run on the emulators over that stand-in, the two cases the suite
  then held whose row carries a doubted type, *stores a queued on-device
  refund as income on the income catch-all, its grades unwritten* and
  *drains a refund the cloud read off one photo as income through the real
  strategy, its type grade unwritten*, each timed out waiting for the
  queue to empty. The stand-in now answers each key with the key, as the
  service does before a catalog loads, and no case of that suite moved.

## Known gaps

- **In a drain of several receipts each notice replaces the one before.**
  The receipts are read side by side and each raises its own, so a
  question can be gone before it is read. The cases hold that each receipt
  raises its notice and that only the doubted one asks, and nothing of the
  order. Each notice is also handed to the live region as it is raised,
  where an event is queued and never dropped; none was heard.
  *Closed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  the receipts handed over together are said in one notice when the last of
  them ends, and one still being read after 30 s in a second.*
- **A press on *Sync Now* raises the page's own notice as well**, *Queue
  synced successfully* (`aiPage.queueSynced`), which 0279 lists as a gap
  for what it says, and so does turning Auto-sync on over a waiting
  queue. The two share the one snackbar, so on that path the question can
  be replaced. Which of the two is left standing was not read. The drain
  on reconnect raises the drain's notices alone, and it is the path
  journey 225 reads.
  *Narrowed by
  [0292](0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md):
  the page's notice says what was sent, and always goes up before any
  receipt's, so it cannot replace the question. A receipt's notice still takes
  the place of the page's.*
- **The question names no row and gives no count.** A receipt of several
  rows says that a type wants a second look, not which row's or how many.
  *Narrowed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  the notice counts the rows, and *View* opens the first.*
- **Its notice has nothing to press but *Close*.** Nothing in it leads to
  the row.
  *Narrowed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  it carries *View*, unless a receipt of the pass failed.*
- **A replay asks again**, of a row that may have been put right in the
  ledger since: the ledger's row is not read, only what the receipt's
  reader answers on this pass. The case replays a receipt whose first pass
  raised its notice. A pass that failed part-way and is then replayed is
  read from the code, and no case drains one with a doubted row.
  *Narrowed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  cases drain such a pass. A receipt that lands asks again, by decision, and
  one that keeps failing asks once.*
- **No case drains a doubted expense.** Every doubted row in the drain's
  cases is an income. That an expense asks too is read from
  `readerFlaggedType`, which reads the grade and not the side.
  *Closed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  a case counts a doubted expense, written now and found by a replay.*
- **The notice ends with no stop.** Its first sentence closes on the
  join's stop and its last on none, in the three languages.
  `import.verifyType` is written without one, as `import.verifyAmount` and
  `import.verifyDate` beside it are, and it is also the flag's sentence on
  the card and the form, where it stands alone.
  *Closed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  the sentence that counts the rows ends with its language's stop.*
- **A doubted amount still lands with no word**, and so does a date the
  reader doubted, which is resolved to the time of the drain. The type is
  the one doubt said.
  *Closed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  a doubted type, amount or date counts its row alike.*
- **The type counts still reach neither Import History nor
  `receipt_confirm`.** The drain writes no success record and sends no
  event (0065), so a drained flag is counted nowhere.
- **The sentence says *the scan*** for a photo a cloud reader read, as it
  does on the review card.
  *Closed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  the drain no longer says it.*
- **The notice's box was not measured.** The English notice is 117
  characters and the Japanese three sentences, in a snackbar on a phone.
  *Narrowed by
  [0322](0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md):
  the notice that took its place was measured at 320 by 700 and text size
  1.3 in the three languages, with and without the image limit's photo
  sentence, not in view.*
