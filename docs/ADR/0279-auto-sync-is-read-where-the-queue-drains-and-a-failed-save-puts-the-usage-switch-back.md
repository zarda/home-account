# 279. Auto-sync is read where the queue drains, and a failed save puts the usage switch back

**Status:** Accepted · **Date:** 2026-12-25 · **Issues:** #621

Reference documentation lives in
[../receipt-import.md](../receipt-import.md), [../pwa.md](../pwa.md),
[../i18n.md](../i18n.md), [../analytics.md](../analytics.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

Two switches did not do what they said. *Auto-sync when online*, on
*Settings → AI Processing*, was stored and read by nothing: the offline
queue drained at every reconnect, whatever it said. And the usage-analytics
switch stayed where a press had put it when the save failed, so it showed a
choice the account did not hold. Now the queue reads Auto-sync at the
moment the connection comes back, and with it off the queued receipts wait
for *Sync Now*; the sentences that promise a reconnect say so. The usage
switch goes back to the stored choice when its save fails. Both findings
are criteria of #621, a row of tracker #622.

Closes two gaps of
[0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md):
the Auto-sync switch that did nothing, and the usage-analytics switch that
stayed where a failed save left it.

Applies
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
join of two sentences, `joinSentences`, and
[0149](0149-the-review-step-says-what-it-changed.md)'s two seconds more on
screen for each sentence past a notice's first.

## Context

**Auto-sync.** `AiSettingsPageComponent` stored the switch with the AI
preferences (`AIPreferences.autoSync`, on by default), and nothing else
read it. `OfflineQueueService`'s `online` handler called `syncQueue()`
whenever the device was online with items waiting. 0198 found it while its
comments were read, and named two ways to close it: read the preference
there, or remove the switch.

**The sentences.** Six shown strings, under five keys, say that a queued
receipt is processed once the device is online. With the switch honoured
and off, that is no longer true.

**The usage switch.** `AnalyticsSettingsComponent.enabled()` is computed
from the profile, which changes only once a save has landed. After a failed
save it had not changed, so the `[checked]` binding had nothing to write,
and the switch kept the position the press had given it. The case that
covered a failed save read `enabled()`, never the switch, and passed. The
reminder and weekly-recap switches already put theirs back.

## Decision

### The switch is honoured, and read at the event

`OfflineQueueService`'s `online` handler drains only while
`AIStrategyService.preferences().autoSync` is on. It is read when the event
arrives, not when the queue is made, and from the signal the settings page
writes, not the stored blob, so the switch and the queue agree even where
the browser refused to store the choice.

Removing the switch was the other road. It says something a reader may
want, to choose when a batch of photos is sent, and *Sync Now* was already
there for them to choose with.

### *Sync Now* drains whatever the switch says

`syncQueue()` does not read the switch. With Auto-sync off it is the way a
queued receipt is processed.

### Turning the switch on drains what waits

`onAutoSyncChange(true)` runs the page's own `syncQueue()`, with its
notice, where *Sync Now* could run: receipts wait, the device is online, no
drain is running and the queue is still this tab's (`canSyncNow()`, which
the button's `disabled` reads too). The connection is already there, so no
`online` event is coming for the receipts that waited while it was off.
Turning it off starts and stops nothing.

### A sentence that promises a reconnect says what it waits for

With the switch off, each of the six is followed by one new sentence,
`import.waitsForSyncNow`:

| Language | The sentence |
|---|---|
| en | *Auto-sync is off: press Sync Now in Settings → AI Processing to process what is queued.* |
| ja | 「自動同期がオフのため、設定 → AI処理 の「今すぐ同期」を押すまで処理されません。」 |
| tc | 「自動同步已關閉，需在「設定 → AI 處理」按「立即同步」才會處理。」 |

It names the page as the page and the app's other sentences do. The plan's
draft said *AI settings*, which is no page's name. A case holds the button
and the page in it to the words the catalogs show there. With the switch
on, nothing a reader sees changes.

| String | Where it is shown |
|---|---|
| `import.offlineMode` | the camera's mode line |
| `import.queuedForLater`, one and other | the camera's notice; the wizard's three cards: a run that only queued, a run that also read another file, and another file's error |
| `import.errorQueuedOffline` | the camera's error line; the wizard's error card, which in practice shows the queued card for this failure |
| `import.errorQueueWritePartial` | the camera's error line; the wizard's error card |
| `aiPage.offlineWarning` | the line under the provider cards, which follows the switch as it is turned |

`queuedReceiptLine(t, line, autoSync)`, in `import-review.utils.ts`, adds
the sentence by `joinSentences`, so each language keeps its own stop.
`aiFailureLine(t, key, autoSync)` is for a failure that arrives as a key:
it sends the two in `QUEUED_RECEIPT_KEYS` through `queuedReceiptLine` and
leaves every other as it is.

The camera's notice stays up two seconds longer when it carries the second
sentence. The figure was the import wizard's own constant; it is now
`NOTICE_MS_PER_EXTRA_SENTENCE`, beside `NOTIFICATION_DURATION_MS` in
`notification.service.ts`, and both read it. 0149 and 0187 name it
`ROUND_NOTICE_MS_PER_EXTRA_SENTENCE`.

Leaving the six as they were, with the promise listed as a gap, was
considered. A reader who turned the switch off would have gone on waiting
for a reconnect that does nothing.

### A failed save puts the usage switch back

`onEnabledChange` now takes the `MatSlideToggleChange`. When the save
fails it raises the error notice as before and sets
`event.source.checked = this.enabled()`, as `ReminderSettingsComponent`
does.
*Extended by
[0293](0293-a-failed-save-names-its-setting-and-a-control-only-the-account-holds-goes-back.md):
the app lock's switch and timeout, the base currency, the date format, the
five provider selects and the insights-detail select go back to the stored
value too. A look already applied on the device stays as picked.*

### Where it is held

- `offline-queue.service.spec.ts`: *drains nothing when the connection
  comes back while Auto-sync is off, and the receipts stay pending*; *reads
  the switch as the connection comes back, not as the queue is made*;
  *drains when it is asked to by hand while Auto-sync is off*.
- `ai-settings-page.component.spec.ts`: *drains the waiting receipts once
  when it is turned on online, and says so*; *drains nothing and says
  nothing when it is turned on ${when}*, for offline, no receipt waiting, a
  sync running and a queue closed for an upgrade; *drains nothing when it is
  turned off*; *leaves Sync Now working while it is off*; and the line
  under the cards, *drops the wait for Sync Now as the switch is turned on,
  and takes it back as it is turned off*.
- `import-review.utils.spec.ts`: *follows the line with the wait for Sync
  Now while Auto-sync is off, in each language's own stop*; *quotes the
  button and names the page it stands on by the words the catalogs show
  there*; *follows only a failure that left photos in the queue, and only
  while Auto-sync is off*.
- `import-wizard.component.spec.ts`: *follows it with the wait for Sync Now
  only while the switch is off, on ${card}*, for the three cards; *follows
  ${key} with the wait for Sync Now only while the switch is off*.
- `camera-capture.component.spec.ts`: *says the queued images wait for Sync
  Now while Auto-sync is off, and stays up for its second sentence*.
- The two sentences wrap inside their boxes at a 320px phone's width and
  text size 1.3 in the three languages, held by cases in the wizard's and
  the camera's specs and in `ai-settings-page.overflow.spec.ts`.
- `analytics-settings.component.spec.ts`, by a real click on the switch:
  *should report a failed save and keep showing the stored value*, which
  now reads the switch; *puts the switch back on when the opt-out cannot be
  saved*; *leaves the switch where the press put it when the save
  succeeds*.
- On the emulators, `offline-queue-processor.service.smoke.spec.ts`:
  *leaves a queued receipt pending when the device comes online with
  Auto-sync off, until a sync is asked for by hand*, and *drains a queued
  receipt when the device comes online with Auto-sync on, as the switch
  stands at that moment*. `analytics.service.smoke.spec.ts`: *goes back to
  the stored choice when its save fails, and says so once*, over a client
  that has shut down.
- Journeys 214 and 215 of [e2e.md](../e2e.md).

## Consequences

- An account that had turned Auto-sync off, and whose queue drained all the
  same, now has it honoured: its receipts wait for *Sync Now*.
- The default is on, and with it on the queue drains as it did.
- The usage switch shows the stored choice after a failed save, beside the
  notice.
- A new screen that says a receipt is queued goes through
  `queuedReceiptLine`.

## What the browser runs found

Journeys 214 and 215, read on 2026-12-25 on the emulators as the seeded
account. The app's window was off screen for the run, so neither was read
in view: what is read is the DOM, the model and screenshots.

**Auto-sync (214), on `/ai` at 1024 by 768.** A receipt was put in the
queue by a call to the queue itself, not through the upload area, and the
reconnect is an `online` event dispatched by hand: the machine's connection
was not taken down.

| Step | Read |
|---|---|
| the switch turned off by a real click, then `online` | nothing dispatched; the receipt *pending*; no notice |
| *Sync Now* by a real click | the receipt handed out once; the switch still off |
| a second receipt queued, the switch turned on by a real click | one drain at once, of both; the stored choice on |
| the switch turned on while the online signal was held false | nothing dispatched |

The line under the provider cards was read in the three languages with the
switch on and off, the online signal held false by a stand-in, so
diagnostic-grade: the one sentence with it on, the two with it off, in the
words above.

No provider is connected on the emulators, so each receipt handed out
ended *failed*. That showed the first two gaps below.

**The usage switch (215), on `/settings`.** The account was made premium on
the emulator, since the free tier's switch is disabled, and the first save
was refused by a stand-in on `AuthService.updateUserPreferences`, so
diagnostic-grade. A real click with the save refused: the notice shown
once, `aria-checked` false again, nothing stored, focus still on the
switch. A second real click with the save let through: `aria-checked` true,
the choice stored, no notice.

Not read: the wizard's and the camera's lines with the switch off, which
the cases hold, and a real loss of connection.

A second reading the same day, on the tree at `6c8a5fd9`: with the
switch off, `online` dispatched nothing and the queued receipt stayed
`pending`; *Sync Now* took it; the switch turned on with a receipt in the
queue drained at once. The usage switch went back to `false` under a
refused save and kept `true` under one that landed. Not in view either.

## Known gaps

The first three go to a follow-up issue.

- ***Queue synced successfully* is shown when every receipt then failed.**
  The notice says the drain ran, not what came of it. It was so before;
  turning the switch on now raises it too.
  *Closed by
  [0292](0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md):
  the notice says how many receipts were sent, and how many are out of tries
  and were not. A receipt that could not be imported raises its own notice.*
- **The card counts failed receipts as pending items.** A drain does take
  a failed receipt again, until its retries run out, so the count is of
  what a drain would look at, and the words say otherwise.
  *Closed by
  [0292](0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md):
  the figure counts what waits, and what is being read and what could not be
  imported stand on lines of their own.*
- **A failed save of the usage switch says only *Error*** (`common.error`),
  as the reminder and recap switches do.
  *Closed by
  [0293](0293-a-failed-save-names-its-setting-and-a-control-only-the-account-holds-goes-back.md):
  the three name themselves in the notice, as does every other preference
  Settings' panels save.*
- **A switch changed in another tab reaches this one at its next load.**
  The preferences are read from the device once, as the app starts.
- **When the reachability probe restores the connection, nothing drains.**
  `PwaService` then moves its signal and fires no `online` event, so the
  queue waits for the next one, for *Sync Now*, switch on or off, or for the
  switch being turned on. The handler listened to the event before this record
  too.
- **Import History shows `import.errorQueueWritePartial` without the
  sentence.** Its line is the record of a past attempt, whose photos may
  have been processed since, so what the switch says today is not added.
- **`aiPage.offlineQueueDescription` makes the same promise** and no
  template shows it.
  *Closed by
  [0292](0292-sync-now-says-what-it-sent-a-receipt-that-could-not-be-imported-says-so-and-the-card-counts-three-states-apart.md):
  the key is gone from the three catalogs.*
- **The snackbar's width was not measured** with the camera's two
  sentences.
- **No native reader has read the ja and tc words.**
