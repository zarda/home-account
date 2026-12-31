# 307. Only the newest pick puts a control back, a provider is saved by itself, a failed catalog saves no language, and a new undo length applies from the pick

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #708, #710, #621, #664

Reference documentation lives in
[../page-states.md](../page-states.md), [../i18n.md](../i18n.md),
[../app-lock.md](../app-lock.md),
[../locale-formatting.md](../locale-formatting.md),
[../ai-models.md](../ai-models.md),
[../accessibility.md](../accessibility.md) and
[../testing.md](../testing.md).

Seven things about a setting that saves as it is picked, and about the
sentences said when something outside Settings fails. Two picks on one
control are two saves out at once; a refusal of the older one put the
control back under the newer save, and nothing moved it when that save
landed. Now only the newest pick puts a control back. The five provider
selects wrote their whole map, so a pick on one carried another's to the
account; each now writes its own field. A language whose catalog failed to
load was saved all the same; it is no longer saved, while a pick the
account's sync overtook is. A new time to undo a
delete applied only once the account had acknowledged it, offline not
before the reconnect; it now applies from the pick. The sentence heard for
a timed Undo named none of the things that end it early; it names all
three. Nine notices outside Settings said *Error*; each says what failed,
and the two forms among them say it only of a write that did not land: a
save whose write landed while the budget step after it failed closes the
form as saved.
And `settings.saveFailed`, built at seven sites and copied into seven
specs, is built by one function and expected through one helper. With them,
the cases the earlier records said nobody had staged. These are lines of
#708, #710, #621 and #664, all of which stay open for the rest of what they
list, and rows of tracker #622.

Closes two gaps of
[0293](0293-a-failed-save-names-its-setting-and-a-control-only-the-account-holds-goes-back.md):
two overlapping picks on one control could leave it on the older value,
and the provider map was saved whole. It narrows a third of that record's:
the memory clears and the sites outside Settings name what failed, and the
global error handler still says *Error*.

Closes three gaps of
[0300](0300-a-settings-control-shows-the-look-the-page-has.md): a language
whose catalog fails was still saved, no case failed a real catalog request
under the page, and no case staged two picks with the first refused late.

Closes two gaps of
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md):
a new length applied once the profile write was acknowledged, and the
timed sentences said nothing of what ends a window early.

Narrows what
[0227](0227-the-last-language-asked-for-is-the-one-shown.md) left about
three requests: cases now stage three of which the newest fails and pin
what the service answers. Which catalog ought to be kept is still not
decided, and nothing in the service changed.

Keeps 0293's put-back to the value the account holds as the refusal
arrives, never one kept from before the pick, and its looks that stay on
this device. Keeps 0300's controls that read the services which draw the
page. Keeps 0227's refusal to hold the app's start for an older request.

## Context

**Two saves out at once.** A select in Settings saves each pick as it is
made and disables nothing meanwhile, so a second pick can be made before
the first has answered. 0293 put a control back to the stored value on any
refusal. With the first pick refused while the second was still out, the
control showed the stored value; the second save then landed, the account
held the second pick, and the control went on showing the older value
until the page was opened again. It held for the app lock's switch and
timeout, the currency, the date format, the provider selects and the
insights detail, whose bound value is the page's own field or signal. A
switch needs three flips to show it, since two flips end where they began.

**The provider map.** `onProviderPreferenceChange` handed
`updateUserPreferences` a copy of the whole map, which wrote
`preferences.llmProviderPreferences` whole. A pick on *Smart Search* made
while *Categorization*'s save was out carried the categorization pick with
it. If the first was refused and the second landed, the account held the
first pick while its select had gone back.

**The language.** `onLanguageChange` awaited `setLocale`, put the select
back when the page had not ended on the pick, and then saved the pick
regardless. A catalog that failed left the page in English and the account
on the failed language, which the next sync asked for again. Two picks made
while the first catalog was out were both saved, the older one last.

**The undo window.** `PendingDeleteService` read the length off
`currentUser()`, which takes a preference only when its write is
acknowledged. Offline that is the reconnect. A reader who picked two
minutes and went to delete a row was given ten seconds. 0203 named an
optimistic merge in `AuthService` as the way to close it.

**The timed sentence.** Every window ends early when the page is hidden or
left, when another row is deleted, or when another notice takes the Undo's
place. The setting's hint and the untimed sentence said the first. *Deleted
Coffee. Undo is available for 10 seconds.* said none.

**The word *Error*.** 0293 left `common.error` at nine sites that are not a
setting's save: the AI page's two memory clears, the transaction form's
save and its stored image's removal, the receipt images dialog's read and
two removals, a budget's delete and a budget's save.

## Decision

**A control counts its picks, and only the newest puts it back.**
`NewestPick` (`core/utils/newest-pick.utils.ts`) is a count per control.
A handler takes a ticket before it saves and asks, once the save has
answered, whether a pick was made on that control since.

| The older pick's save | The newer pick's save | The control shows |
|---|---|---|
| refused first | then lands | the newer pick, which the account took |
| refused late | landed already | the newer pick: the stored value read at the refusal is that pick |
| refused | refused after it | the account's value, put back by the newer refusal |
| lands first | then refused | the account's value, which is the older pick |

The last row is read in the order written. One Firestore client
acknowledges its writes in the order it sent them, so the older save
answers before the newer, and the newer refusal reads a profile that
already holds the older pick. The rows are not a claim about any order:
the newer save refused before the older one lands is listed under Known
gaps.

The switch's flip on, when its save lands on a device with no PIN, opens
the PIN form only if it is still the newest flip: one that landed after
the switch was turned off again asks for nothing.

A refused save still raises its notice, newest or not, since the reader
picked it and the account did not take it. The ticket is taken by the app
lock's switch and its timeout (`'enabled'`, `'timeout'`; *Remove PIN*'s
save takes the switch's), the currency and the date format, each of the
five provider selects by its own key, and the insights detail. What a
put-back reads is unchanged: the profile, as the refusal arrives.

**A provider select writes its own field.**
`AuthService.updatePreferenceFields('llmProviderPreferences', { [key]: {
set } })` writes `preferences.llmProviderPreferences.<key>` and merges the
one field into the profile's map when it lands. Nothing changed in the
rules, which already held a dotted update of one provider field. Readers
lay the map over the defaults, so an account whose map did not exist ends
with a map of one field and reads the same.

**A language is saved when its own catalog arrived and no later pick
followed it.** `setLocale` answers whether the catalog of this request
arrived, and `onLanguageChange` takes a `'language'` ticket before it asks.
After `setLocale` resolves, which is once the newest request has settled,
the handler returns before the save and before the analytics event when a
later pick was made, and puts the select back and returns when its own
catalog failed. The later pick's handler saves its own, so three picks made
while the catalogs are out are one save and one event.

Whether `requestedLocale` reads the language picked is not the test. The
preferences sync runs on every move of the profile and asks for the
language the profile still holds, which overtakes a catalog in flight: a
theme whose save lands while `ja.json` is out moves the profile, the sync
asks for English, and the page ends in English with the pick neither
failed nor followed by another. Such a pick is saved all the same. Its
save moves the profile to the language picked, and the sync that follows
brings the page over.

| The pick's own catalog | A later pick | What overtook it | The pick is |
|---|---|---|---|
| arrived | none | nothing | saved |
| arrived | none | the account's sync | saved; the sync after its save shows it |
| arrived or failed | made | that pick | not saved; the later pick decides |
| failed | none | nothing, or the sync | not saved; the select goes back |

**The window's reader sees a pick before the account does.**
`UndoWindowService` answers `windowMs()`: a length held since a pick, on
the account it was picked on, or else the account's
(`effectiveUndoWindowMs`). The accessibility panel calls `hold(seconds)`
before it saves and the function that answers once the save has answered,
landed or refused. A landed save has put the length in the profile by
then; a refused one leaves the account's length, which is what the select
goes back to. A pick made since is left standing for its own save to drop.
`PendingDeleteService` asks `windowMs()` as each delete is asked for.
`windowMs` is a signal, and the select of the panel is bound to it, in
seconds, and not to the profile: a panel opened again while a save is out
shows the length a delete is given, and choosing there the length the
profile still holds is a pick, which a select already showing it would not
have fired. `currentUser` is not moved before its write.

**The timed sentence says what ends the window sooner.**

| Language | `transactions.deletedWithUndoFor` |
|---|---|
| en | *Deleted {{description}}. {{action}} is available for {{length}}. It ends sooner if this page is closed or leaves the screen, another transaction is deleted or another notice takes its place.* |
| ja | {{description}}を削除しました。{{length}}間は「{{action}}」で削除を取り消せます。このページを閉じるか画面に表示されなくなったとき、別の取引を削除したとき、別の通知に置き換わったときは、その前に終わります。 |
| tc | 已刪除{{description}}。{{length}}內仍可按「{{action}}」取消刪除；若關閉此頁面或頁面不再顯示在螢幕上、刪除另一筆交易，或有其他通知取代此通知，則會提前結束。 |

It is heard, not shown: the notice on screen still reads *Deleted Coffee*
beside *Undo*.

**Nine notices name what failed.**

| Where | Key | en |
|---|---|---|
| The transaction form's save, where no nearer sentence applies | `transactions.saveFailed` | *Couldn't save the transaction.* |
| The budget form's save | `budget.saveFailed` | *Couldn't save budget {{name}}.* |
| A budget's delete | `budget.deleteFailed` | *Couldn't delete budget {{name}}.* |
| The receipt images dialog's read | `receiptImages.loadFailed` | *Couldn't load your receipt images.* |
| One image's removal, there and in the transaction form | `receiptImages.removeFailed` | *Couldn't remove the receipt image.* |
| A whole group's removal | `receiptImages.removeAllFailed` | *Couldn't remove the {{count}} receipt images.* |
| *Forget all* under *Remembered categories* | `aiPage.categoryMemoryClearFailed` | *Couldn't clear the remembered categories.* |
| *Forget all* under *Remembered tags* | `aiPage.tagMemoryClearFailed` | *Couldn't clear the remembered tags.* |

ja and tc quote a budget's name in 「」 in the key, as their success
sentences do; en sets it bare, as *Budget {{name}} saved* does. The global
error handler keeps `common.error`.

**The two forms say it only of a write that did not land.** A
transaction's write is followed by the recalculation of its category's
budgets, and a budget's by the recalculation of its `spent`. Either can
fail with the write made. The form then stayed open under *Couldn't
save …*, and a second press of Save on an add wrote a second row.
`TransactionService.addTransaction`, `addSplitTransaction`,
`updateTransaction` and `splitTransaction`, and `BudgetService.createBudget`
and `updateBudget`, now reject such a write with `SaveLandedError`, which
carries the document's id and the failure as its `cause`, as a delete does
with `DeleteLandedError`
([0278](0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md)).
A transaction's write is told (`lastMutation`) before it rejects. Any other
rejection came before the write.

| What rejected | The form | What is said |
|---|---|---|
| the write itself | stays open | *Couldn't save the transaction.*, *Couldn't save budget {{name}}.* |
| `SaveLandedError`, from an add, an edit or the split after an edit | closes as saved; the add is counted | *Added …* or *Saved …*, then *Its budgets could not be updated.* (`transactions.budgetsNotUpdated`), beside **View**, a sentence longer on screen |
| `SaveLandedError`, from a budget created or edited | closes as saved; a created budget is counted | *Budget … created* or *saved*, then *Its spent amount could not be updated.* (`budget.spentNotUpdated`), a sentence longer on screen |
| the split after an edit that landed, for any other reason | stays open on the saved edit | *Couldn't split this purchase* (`transactions.splitFailed`), as a refused split says |

The other callers of those methods take the error as a write made. The
offline queue counts the row landed and does not write it again bare. The
receipt-to-note conversion removes the image, since a second run would
append the details to the note twice. A restore counts the budget
restored. The import, the CSV import and a restore's rows pass
`skipBudgetRecalc` and recalculate afterwards under their own catch, so
they never see it.

**One function builds the failed-save notice, and one helper expects it.**
`saveFailedNotice(labelKey, t)` in `core/utils/save-failed.utils.ts` is
called by the seven panels. `saveFailed(setting)` and
`saveFailedKeyed(labelKey)` in `core/services/testing/save-failed.ts` are
what the seven specs and two smoke files expect.

**The cases.**

- `newest-pick.utils.spec.ts`: the newest of two, a count per control, a
  count per instance.
- `ai-settings-page.component.spec.ts`, under *a refused save, on the
  select itself*: a second select's pick written as its own field while the
  first one's save is out, the first refused and not carried; *two picks on
  one select, both saves out at once* in the three orders above, and the
  detail level refused late. The stand-in merges a landed field into a copy
  of the stored map, as `AuthService` does.
- `profile-settings.component.spec.ts`: the same three orders for the
  currency and for the date format with its example; *saves no language
  whose catalog did not load, and reports no change of setting*; *saves the
  language once its catalog has loaded*; *saves only the newer of two
  languages picked while the first catalog is out*.
- `profile-settings.language-sync.spec.ts`, over the real
  `TranslationService` with the sync run on every move of the profile as
  `AuthService` runs it: a theme's save landing while the picked catalog is
  out, the save of an earlier language landing while a newer catalog is
  out, a catalog that fails after the sync overtook it, and Japanese,
  English and Japanese again saved once. `translation.service.spec.ts`,
  under *what a request answers about its own catalog*, holds the answer
  for a request overtaken by a sync, one that fell back, and one that
  failed after it was overtaken.
- `transaction.service.spec.ts`, under *a save whose write landed while
  its budget step failed*, and `budget.service.spec.ts`, under *a save
  whose write landed while its recalculation failed*: the landed error for
  each of the six methods with its id and cause, and the plain error for a
  refused write. `transaction-form.component.spec.ts`, under *a write that
  landed while its budget step failed*: an add, a split purchase, an edit
  and the split after an edit closed as saved, the split that fails for
  another reason named as the split, and both sentences in en, ja and tc.
  `budget-form.component.spec.ts` holds the same for a budget created and
  edited, and the name read before the write.
  `offline-queue-processor.service.spec.ts`,
  `receipt-to-note.service.spec.ts` and `backup-restore.service.spec.ts`
  hold their callers.
- `accessibility-settings.component.spec.ts`, under *on a panel opened
  again while the save is still out*: the select showing the length picked,
  the stored length saved when chosen there, and the account's length shown
  once the save is refused.
- `security-settings.component.spec.ts`, under *picks made one after the
  other, their saves out at once*: three flips of the switch with the first
  refused while the third is out, and the timeout in the three orders.
- `undo-window.service.spec.ts`: the account's length, a pick before the
  profile has it, a refusal, two picks in both orders of answer, another
  account, and a length this build does not offer.
- `pending-delete.service.spec.ts`: a delete given two minutes, in what is
  heard and in the wait, while the profile holds ten seconds, and ten again
  once the pick is dropped; and the three early ends in the timed sentence
  of each catalog, absent from the untimed one.
- `accessibility-settings.component.spec.ts`, under *for the next delete,
  from the pick*: the window while the save is out, once it has landed and
  once it is refused.
- `translation.service.spec.ts`, under *three overlapping requests of
  which the newest fails, as it stands today*: four cases, described in
  [i18n.md](../i18n.md).
- The specs of the budget form, the budgets page, the receipt images
  dialog, the transaction form and the AI page: each failure's key, and
  the budget's, the images' and the memory clears' words in the three
  catalogs.
- `save-failed.utils.spec.ts`: the notice in three catalogs, and both spec
  helpers against it.
- `profile-settings.component.smoke.spec.ts`, over the emulators and the
  real `AuthService`: *Date Format* picked on a profile the rules refuse an
  update to, the write back `permission-denied`, the select and its example
  at the account's and the server unchanged; and the Japanese catalog's
  request failed under the page, the select back on English and no profile
  write sent.

The first-refused-while-the-second-is-out case failed on each of the six
kinds of control before the ticket, and both smoke cases failed with their
fix taken out. The refused-late cases passed before and after: the stored
value read at the refusal is already the newer pick, and they pin that.

## What was rejected

- **An optimistic merge in `AuthService`**, as 0203 proposed for the
  window. Moving `currentUser` before the write makes the stored value a
  put-back reads the pick itself (0293), and re-runs the preferences sync,
  which applies the account's language, theme and accessibility again on
  every move of the profile (0300). One reader needed the pick early, so
  one reader is given it.
- **Holding a control disabled while its save is out.** No second pick
  could then be made. Offline a save stays out until the reconnect, and the
  control would be held with it, focus on a control that no longer answers.
- **Sending a control's saves one after the other.** The orders would be
  one, at the price of a queue for each control and of a pick that waits on
  a save that may never answer.
- **Dropping the notice of an older pick that was refused.** The reader
  made that pick, and the account refused it.
- **One ticket for the five provider selects.** They no longer share a
  write, so a refusal on one says nothing about another.
- **Saving the language and saying it was not applied.** The account would
  still hold a language the page is not drawn in, and the next sync would
  ask for the failed catalog again.
- **Changing which catalog is kept of three, or making `init()` wait for
  an older request.** The first is undecided, and 0227 rejected a wait at
  the start. Only cases were added.
- **One sentence with a slot for the action**, *Couldn't {{action}}*. The
  verb does not come out of a slot in ja or tc.
- **Saying nothing of a save whose budget step failed**, as 0278 does for
  a delete. A landed delete keeps a record, and the next start pays the
  debt; a save keeps none, and the figure stays as it was until the next
  write in that category or the budget's own stale check. So the notice
  says it.
- **Keeping the form open on a save that landed, with a sentence of its
  own.** On an add the Save button would still write a second row.
- **Naming the transaction in `transactions.saveFailed`.** The form is
  still open on it.
- **A sentence for the global error handler.** It catches what no handler
  caught, and has no action to name.
- **The select of the window left bound to the profile.** On the panel the
  pick was made on, the select shows the pick as its own state. A panel
  opened again while the save is out has no such state: it showed the
  stored length while a delete was given the picked one, and choosing the
  stored one there did nothing. The select reads the held length, so there
  is one source for the control and the window.

## Departures

- **A language that was not applied is said by nothing but the select
  going back.** The failed catalog is logged to the console; the reader is
  shown no notice.
- **A pick the account's sync overtook is not on screen until its save
  lands.** Between the two the page and the select read the language the
  profile holds. A save that is refused leaves them there, under the
  notice that names *Language*.
- **A refused older pick raises a notice and moves nothing.** For a moment
  the notice says a setting was not saved while its control shows a newer
  pick whose own answer is still out.
- **The timed sentence is two sentences**, and longer to hear than the
  untimed one.
- **A provider map that did not exist is created with one field.** Every
  reader lays it over the defaults; a reader added later has to as well.
- **The select of the undo window takes no ticket.** Its value is bound to
  the length `UndoWindowService` answers, which keeps the newest pick until
  that pick's own save answers, so an older refusal leaves the select on
  the newer pick and a save that lands moves the binding with the profile.

## Known gaps

- **A newer pick refused before the older one lands leaves the control on
  the value from before both.** The newer refusal puts the control back to
  what the profile holds then, the older pick not yet in it; the older save
  then lands, the account holds it, and nothing moves the control again
  until the page is opened anew. One Firestore client answers its writes in
  the order sent, so the app's own saves do not arrive this way; a save
  path that answered out of order would.
- **The single-key switch takes no ticket.** A refusal puts it back to the
  opposite of its own pick, which is the stored value only when no other
  flip landed meanwhile. The usage, reminder and weekly recap switches are
  bound to the profile and follow it.
  *Closed by
  [0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md):
  it takes one, and goes back to what the account holds.*
- **The app lock's delay still applies once the profile write is
  acknowledged**, as 0203 noted beside the window. `AppLockService` reads
  the profile.
- **The held length is in memory.** A reload drops it, and the window is
  then whatever the profile's read gives.
- **A look kept after a failed save still lasts only until the next save
  that lands**, as 0293 and 0300 record.
- **A budget figure left behind by a save that landed is not put right by
  a record**, as a landed delete's is (0278). The next write in the
  category recalculates it, and a budget whose period has rolled over is
  recalculated when it is read; until then the notice is the only sign.
- **`SaveLandedError` is raised and handled in unit specs only.** No
  emulator case fails a budget read after a row's commit.
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  an added row, an edited row and a budget's edit each land on the emulators
  and have the budget step after them refused.*
- **Recurring entries and a household plan's budget write their own rows**
  and were not changed.
- **The tickets are held in unit specs only.** No emulator case sends two
  saves of one control and refuses the first.
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  two Date Format picks are out at once and the older one is refused first.*
- **The emulator's refusal is of the whole profile, not of the value.** The
  rules hold no preference's value, so the case makes the profile one they
  accept no update to. A rule that refused one preference would be read by
  the same case unchanged.
- **The catalog request is failed through `HttpTestingController`**, not by
  a network that dropped.
- **Which catalog is kept of three is pinned, not decided** (0227).
- **`aiPage.queueOutOfTries` and the other sentences 0306 lists are
  untouched.**
- **No native reader has read the new ja and tc sentences**, the reworded
  timed sentence among them, and no screen reader has been heard reading
  it at its new length.
- **No device was used, and no browser journey was run for this record.**
