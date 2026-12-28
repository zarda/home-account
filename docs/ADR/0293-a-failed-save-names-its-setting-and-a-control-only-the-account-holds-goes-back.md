# 293. A failed save names its setting, and a control only the account holds goes back

**Status:** Accepted · **Date:** 2026-12-27 · **Issues:** #693

Reference documentation lives in
[../page-states.md](../page-states.md),
[../accessibility.md](../accessibility.md), [../app-lock.md](../app-lock.md),
[../locale-formatting.md](../locale-formatting.md),
[../ai-models.md](../ai-models.md), [../rag-insights.md](../rag-insights.md),
[../analytics.md](../analytics.md) and [../i18n.md](../i18n.md).

A setting whose save failed was answered with one word, *Error*, on seven
panels of Settings. It did not say which setting, or that it was a save that
had failed. Several controls then went on showing a value the account had
never taken: the app lock's switch and timeout, the base currency, the date
format, and six selects on *AI Processing*. *Remove PIN* with a refused save
showed *PIN removed* over the failure. Now one sentence carries the
control's own words: *Couldn't save “Date Format” to your account.* A
control whose value only the account holds goes back to the stored value. A
look already applied on this device stays as picked. *Remove PIN* says both
things in one notice. It takes one line of #693.

Closes a gap of
[0279](0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md):
a failed save of the usage switch says only *Error*, as the reminder and
recap switches do. All three now name themselves, and so does every other
preference the seven panels save.

Extends 0279's put-back of the usage switch, which sets the switch itself to
the stored choice when its save fails, to the app lock's switch and timeout,
the base currency, the date format, the five provider selects and the
insights-detail select. 0279 did not list those controls as a gap.

Keeps
[0070](0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md)'s
three accessibility preferences, which the account stores and
`AccessibilityService` applies to the root from signals its setters move,
and
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)'s
single-key switch, which acts on the device as *High contrast* does and goes
back when its save fails. Neither record says what a refused save leaves of
a look. That was written only in the JSDoc of
`accessibility-settings.component.ts`; this record states it, for theme and
language as well.

Applies
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
join of two sentences, `joinSentences`, and
[0149](0149-the-review-step-says-what-it-changed.md)'s two seconds more on
screen for each sentence past a notice's first, to the notice of *Remove
PIN*.

## Context

Seven components under `src/app/features/settings/` save a preference
through `AuthService`: the analytics, reminder, weekly-recap, accessibility,
security and profile settings, and the AI settings page. Each caught a
refused save and raised `common.error`, which is *Error*, 「エラー」 and
「錯誤」. 0279 listed that for three of them.

**What the controls showed.** `AuthService.updateUserPreferences` writes to
the account first and moves the `currentUser` signal only once the write has
landed, so a refused save changes nothing the app reads.

- **Already put back.** The usage, reminder and recap switches, the
  single-key switch, the undo-window select and the display name.
- **Left as picked, with nothing behind them.** The app lock's switch and
  timeout, the base currency, the date format, the five provider selects and
  the insights-detail select. Each held the pick in a field or a signal of
  its page. The services went on reading the profile: a switch could stand
  on for a lock that would never engage, or a date format over dates written
  in another.
- **Left as picked, with the look behind them.** Theme, language, text size,
  high contrast and reduced motion, which are applied on the device before
  the save is sent.

**Two things beside the value.** Turning the app lock on with no PIN opens
the PIN form, and did so after a refused save too. And *Remove PIN* cleared
the PIN, asked the account to turn the lock off, and raised *PIN removed*
whatever the answer. A second snackbar replaces the first, so the failure
was gone before it could be read.

## Decision

### One sentence, with the control's own words in it

`settings.saveFailed` is one entry for every setting:

| Language | The sentence |
|---|---|
| en | *Couldn't save “{{setting}}” to your account.* |
| ja | 「{{setting}}」をアカウントに保存できませんでした。 |
| tc | 無法將「{{setting}}」儲存到帳戶。 |

What goes in it is the catalog entry the control draws as its label, so the
notice and the page cannot drift apart:

| Panel | Control, in English | Key |
|---|---|---|
| Usage statistics | *Share anonymous usage statistics* | `analytics.enable` |
| Reminders | *Send reminders* | `settings.reminderNotificationsEnable` |
| Weekly recap | *Show the weekly recap* | `settings.weeklyRecapEnable` |
| Accessibility | *Font size* | `settings.fontScale` |
| Accessibility | *High contrast* | `settings.highContrast` |
| Accessibility | *Reduce motion* | `settings.reducedMotion` |
| Accessibility | *Single-key shortcuts* | `settings.characterShortcuts` |
| Accessibility | *Time to undo a delete* | `settings.undoWindow` |
| App lock | *Require a PIN*, and *Remove PIN*'s save | `appLock.enable` |
| App lock | *Lock after* | `appLock.timeoutLabel` |
| Profile | *Display Name* | `settings.displayName` |
| Profile | *Currency* | `settings.currency` |
| Profile | *Date Format* | `settings.dateFormat` |
| Profile | *Language* | `settings.language` |
| Profile | *Theme* | `settings.theme` |
| AI | *Receipt Scanning* | `settings.receiptScanningProvider` |
| AI | *Categorization* | `settings.categorizationProvider` |
| AI | *Insights & Summaries* | `settings.insightsProvider` |
| AI | *Smart Search* | `settings.searchProvider` |
| AI | *Note Translation* | `settings.translationProvider` |
| AI | *Detail level* | `aiPage.ragLevelLabel` |

*Remove PIN* names *Require a PIN* because that is the preference it tried
to save. The panels' `persist` and `savePreference` methods take the label's
key where they serve more than one control. The five provider selects share
one handler, which takes the preference's key and finds the label in
`PROVIDER_PREFERENCE_LABELS`.

### A control only the account holds goes back

For ten controls the profile is the only place the value counts, and
something reads it from there:

| Control | What reads the stored value |
|---|---|
| App lock switch, and its timeout | `AppLockService`, to decide whether and when to lock |
| Base currency | every conversion |
| Date format | `DateFormatService`, to write and read dates |
| The five provider selects | `CloudLLMProviderService`, to pick who serves each feature |
| Insights detail | `effectiveRagLevel`'s callers, the dashboard's insights among them |

Left on the pick, such a control claims something nothing in the app does.
So a refused save puts it back, with what hangs from it: the date format's
example, the insights detail's hint, and the warning that no PIN is set. A
refused app-lock save opens no PIN form, and a refused currency recalculates
nothing. Of the five provider selects only the one that was changed moves.

The value is read from the account **when the refusal arrives**, not kept
from before the pick, so a profile that moved meanwhile is what the control
shows.

The handler writes **the control itself** as well as the field or signal
behind it, through the change event's `source`. A refusal can arrive before
the page has drawn the pick. The binding then ends where it began, change
detection finds nothing to write, and a field put back alone leaves the
control on the pick.

### A look applied on this device stays

Theme, language, text size, high contrast and reduced motion keep the pick
after a refused save, and the notice says it did not reach the account. The
reader can see that the look holds, on the page they are reading. Putting it
back would take away something that worked, a larger text among them, because
a request failed.

The single-key switch is applied on the device too, and still goes back, as
0206 decided. Nothing on the page shows whether the keys act, so the switch
is the only word on it.

### *Remove PIN* says both things in one notice

The PIN leaves this device whatever the account answers. When the account
refuses to turn the lock off, one error notice holds two sentences:

| Language | The notice |
|---|---|
| en | *PIN removed. Couldn't save “Require a PIN” to your account.* |
| ja | PINを削除しました。「PINを要求する」をアカウントに保存できませんでした。 |
| tc | 已移除 PIN 碼。無法將「要求輸入 PIN 碼」儲存到帳戶。 |

They are joined by `joinSentences`, and the notice stays up 7000 ms: the
error tone's 5000 and `NOTICE_MS_PER_EXTRA_SENTENCE` for the second
sentence, counted in the joined text by `countSentences`. No success notice
follows.

The switch goes back on, because the account still asks for a lock. Under it
stands the page's own warning, `appLock.noCredentialWarning`: *No PIN is set
on this device, so the app will not lock. Set one below.* That is what a
reload would show. When the save lands, *PIN removed* is said alone, as
before.

### What a save hands over is what was picked

Two changes keep the stored value worth going back to.

- **The provider map is saved as a copy.** `AuthService` merges the object
  it was handed into the profile once a save lands. The page handed over the
  map its selects write into, so after one landed save a later pick changed
  the profile before anything had saved it, and the stored value read back
  after a refusal would have been the pick.
- **The currency recalculates into the value that was saved**, not into the
  field. The refusal of an earlier pick can put the field back while a later
  save is on its way, and the amounts would have been rewritten in a
  currency the account does not hold.

### Where it is held

Each put-back, and each look that stays, is held twice: *before the page has
drawn the pick* and *once the page has drawn the pick*, `${moment}` below.
Each case picks on the drawn control and reads the control's own state.

- `security-settings.component.spec.ts`, under *a failed save, in the words
  of its control*: *names Require a PIN when the switch cannot be saved*;
  *names Lock after when the timeout cannot be saved*; *names Require a PIN
  when Remove PIN cannot turn the lock off on the account*. Under *a refused
  save, on the control itself*: *turns the lock's switch back on when the
  refusal arrives ${moment}*; *turns the switch back off and opens no PIN
  form when turning the lock on is refused ${moment}*; *puts the timeout
  back to the account's when the refusal arrives ${moment}*; *says PIN
  removed and the failure in one notice, the switch back on, when the
  refusal arrives ${moment}*, which also reads the warning; *says only that
  the PIN is removed when the account takes the change*.
- `profile-settings.component.spec.ts`: *names Date Format*, *names Theme*
  and *names Language*; *puts Currency back to the account's when the
  refusal arrives ${moment}*; *puts Date Format and its example back to the
  account's when the refusal arrives ${moment}*; *leaves Theme as picked
  when the refusal arrives ${moment}*; *leaves Language as picked when the
  refusal arrives ${moment}*; *recalculates into the currency that was saved
  when an earlier pick is refused after it*. The words of *Currency* and
  *Display Name* are in *should announce the error assertively when saving
  fails* and *should show error notification and revert when save fails*.
- `ai-settings-page.component.spec.ts`: *names ${label}*, for the six
  selects, each driven through the template's own event; *puts only the
  provider select that changed back to the account's when the refusal
  arrives ${moment}*, which lands a save first and reads the next save's
  map, so it holds the copy too; *puts the insights detail and its hint back
  to the account's when the refusal arrives ${moment}*.
- `accessibility-settings.component.spec.ts`, under *a refused save of a
  look this device already shows*: *leaves Font size as picked when the
  refusal arrives ${moment}*, and *leaves ${name} as picked when the refusal
  arrives ${moment}* for *High contrast* and *Reduce motion*. The words are
  in the cases that already covered a failed save of each of the five
  controls.
- `analytics-settings.component.spec.ts`, `reminder-settings.component.spec.ts`
  and `weekly-recap-settings.component.spec.ts`: their cases of a failed
  save now read the control's words, in *should report a failed save and
  keep showing the stored value* and *should report the failure and leave
  the stored value showing*.
- The catalogs: `translation-keys.spec.ts` holds the three to the same keys,
  and `npm run i18n:check` fails a statically written key that any of them
  lacks.

Seventeen cases failed before the put-backs were written. The cases of the
five looks that stay passed before and after: they pin what was already so.

On the emulators, two cases shut down a client of their own under a drawn
switch, so that the save is refused by the real client and not by a double.
The real `AuthService` holds a profile the emulator answered with, and the
stored choice is read back from the server afterwards.

- `security-settings.component.smoke.spec.ts`: *puts the app lock switch back
  to the stored choice when its save fails, and names Require a PIN in one
  notice*, over the real `AppLockService`. With the two lines that put the
  switch back taken out, it stayed off and the case failed; with the setting's
  name dropped from the notice, the case failed on the notice.
- `analytics.service.smoke.spec.ts`: *goes back to the stored choice when its
  save fails, and says so once*, which stood already and now expects the
  notice that names the usage switch where it expected `common.error`.

The translator and the notification service are stand-ins in both, so what is
read is the sentence's key with the label's key in it, and not the words. The
failure is a client that has shut down, not a refusal by the server. The
timeout, *Remove PIN*, the selects and the looks that stay have no case there:
the unit cases above hold them.

## What was rejected

- **A sentence for each setting.** Twenty-one entries in three languages
  that differ by a name the catalogs already hold, and one more to forget
  with each new control.
- **Putting every control back**, the looks included. One rule is simpler to
  state, and it would undo a text size the reader is reading by.
- **Leaving every control as picked**, and letting the notice carry the
  news. The notice goes after five seconds and the control stays.
- **Putting back only the field or the signal.** It is right once the page
  has drawn the pick and does nothing before.
- **The value held before the pick**, kept by the handler. The account can
  have moved while the save was out.
- **Two notices for *Remove PIN*.** The second replaces the first.
- **Keeping the switch off after *Remove PIN***, as the reader meant. The
  account still asks for a lock, and a reload would show it on.
- **The other sites of `common.error`.** The two memory clears of the AI
  page delete something rather than save a setting, and the rest stand
  outside Settings. They need words of their own.

## Consequences

- A reader whose save fails is told which setting, in the words they
  pressed, in their language.
- After a refused save, a control that only the account gives meaning to
  shows what the app is acting on.
- *Remove PIN* can no longer hide that the account kept the lock on.
- **The notice of a failed save is longer**, and stays up the error tone's
  5000 ms as *Error* did.
- **A new setting on these panels** passes its label's key, and has to be
  put on one side or the other: does the device show it, or does only the
  account hold it.
- The handlers of the switches and selects that go back take the control's
  change event, not its value, so a spec that calls one directly has to pass
  an event with a `source`.

## What the browser runs found

Journey 228, read on 2026-12-27 on the emulators as the seeded account, on
`/ai` and `/settings` at 1024 by 768, in English, then in Traditional
Chinese and Japanese. The app's window was off screen for the run, so
nothing was read in view: what is read is each notice as the app's
`NotificationService` was handed it, each control's own state, the root
element's classes and font size, and what the account holds.

The refusal is diagnostic-grade, made as journey 215 makes it: the
account's `updateUserPreferences` and `updateUserProfile` were replaced in
the page by ones that reject while a flag is up, so no request left the
page. The tier that draws the recap and reminder switches was set as
journey 215 sets it, and the Claude and OpenAI cards were made available as
journey 96 makes them, with no request to a vendor. Every pick and press was
real.

Twenty-two saves were refused. Each raised one error notice in
`settings.saveFailed`'s words with the control's own words in it, and none
said *Error*.

| Control | After the refusal |
|---|---|
| *Receipt Scanning* on `/ai`, Claude picked | *Google Gemini* again, the other four selects untouched, focus on the select |
| *Detail level*, *Standard* picked | *Off* again, with *Off*'s hint under it |
| *Share anonymous usage statistics*, *Show the weekly recap*, *Send reminders* | each switch off again |
| *Require a PIN*, pressed on with no PIN set | off again, no PIN form, focus on the switch |
| *Single-key shortcuts* | on again |
| *Currency*, *Date Format*, *Time to undo a delete* | *$ US Dollar (USD)*, *MM/DD/YYYY* with its example, and *10 seconds* again |
| *Lock after*, with a PIN set | *5 minutes* again |
| the display name, typed and left | *Alex Chen* again |
| *Reduce motion*, *High contrast* | each stays on, its class on the root |
| *Language*, 繁體中文 picked | the page turns Traditional Chinese and says 「無法將「語言」儲存到帳戶。」 |
| *Theme*, dark picked | the page turns dark and says 「無法將「主題」儲存到帳戶。」 |
| *Font size*, large picked | the root's font is 18.4px, and the notice 「無法將「文字大小」儲存到帳戶。」 |

In Japanese the language select and the usage switch were refused once
more: 「「言語」をアカウントに保存できませんでした。」 and
「「匿名の利用状況を共有する」をアカウントに保存できませんでした。」.

***Remove PIN* with its save refused** raised one error notice, up for
7000 ms: *PIN removed. Couldn't save “Require a PIN” to your account.* The
switch stood on, the page's alert *No PIN is set on this device, so the app
will not lock. Set one below.* was drawn, no PIN form opened, and focus was
on *Set a PIN*.

**The look after the next save that lands**, the first gap below, read
control by control. With the language, the theme and the text size picked
and refused as above, a save of *Single-key shortcuts* was let through. The
root went back to the light theme, 16px and English. *Font size* then read
*Default* and *High contrast* off, since each reads the service that had
just applied the account's value. *Theme* still showed *Dark*, *Language*
繁體中文 and *Reduce motion* on, each over a page that was light, English and
moving. Not fixed here.

Not read: a save the server itself refuses, since the stand-in rejects
before any request; the notice as painted; and a screen reader's reading of
the notice and the no-PIN alert together.

## Things that only became apparent while building

- **The stored provider map was not the stored map.** The selects had been
  editing the profile's own object since the first save that landed, so
  reading the account back after a refusal answered with the pick. The case
  for the provider selects lands a save before it refuses one, with a
  stand-in that merges the patch's own objects as `AuthService` does.
- **Three put-backs had to ask for a render.** The currency, the date format
  and the provider map are plain fields bound by `ngModel` on components
  that check with `OnPush`. They change after an `await`, which marks
  nothing, so each put-back calls `markForCheck()`. The security panel's
  values and the insights detail are signals and need none.
- **`whenStable()` was too early.** It could resolve before the refusal had
  travelled through the handler to the put-back, so the cases wait one timer
  turn before they read the control.
- ***Remove PIN* needs no control written.** The switch was never pressed
  there: only the binding had moved it, so the binding can move it back.

## Known gaps

- **A look kept after a failed save lasts only until the next save that
  lands.** `AuthService` applies the account's language, theme and
  accessibility preferences again each time the profile's signal moves,
  which any landed save does. The page then goes back to what the account
  stored. *Font size* and *High contrast* read the service's signals and go
  back with it; *Theme*, *Language* and *Reduce motion* go on showing the
  pick. A reload does the same to the look and seeds the controls afresh.
  *Closed by
  [0300](0300-a-settings-control-shows-the-look-the-page-has.md):
  the three controls read the services that draw the page, so each goes back
  with it. The look itself still lasts only until the next save that lands.*
- **Two overlapping picks on one control can leave it on the older value.**
  When an earlier pick is refused while a later one is still out, the
  control goes back to the stored value, and nothing moves it when the later
  save lands. It holds for the app lock's switch and timeout, the currency,
  the date format, the provider selects and the insights detail, until the
  page is opened again.
  *Closed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
  each of those controls counts its picks, and only the newest puts it
  back.*
- **The provider map is saved whole.** A pick on a second select, made while
  the first one's save is out, carries the first pick with it. If the first
  is refused and the second lands, the account holds the first pick while
  its select has gone back.
  *Closed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
  each select writes its own field of the map.*
- **After a refused *Remove PIN* a screen reader is given two alerts**: the
  notice, announced assertively, and the page's no-PIN warning, whose role
  is `alert`. Neither was heard on a screen reader.
- **The two memory clears on the AI page still say *Error***, and so do the
  sites outside Settings: the budgets page and its form, the transaction
  form, the receipt images and the global error handler.
  *Narrowed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
  nine of them name what failed; the global error handler, which has no
  action to name, keeps the one word.*
- **The *Reduce motion* case that pins the look reads the switch alone.** Its
  stand-in moves only the high-contrast signal, so it does not hold that the
  motion setting itself stays applied.
- **No native reader has read the ja and tc sentences.**
