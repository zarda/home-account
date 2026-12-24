# 222. A save or a delete that lands says so, and one that fails says that

**Status:** Accepted, implemented · **Date:** 2026-12-09 · **Issues:** #574

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../routes.md](../routes.md), [../page-states.md](../page-states.md),
[../i18n.md](../i18n.md), [../feedback.md](../feedback.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

Saving a transaction or a budget, and deleting a budget, a feedback entry or
a saved answer, now raise a notice that says what was saved or what went,
and the three deletes that discarded a failure now say that they failed. A
saved transaction's notice carries one action, *View*, which opens the
transaction on `/transactions`; it takes the place of an Undo notice that is
up, and leaves after three seconds unless it is hovered or focused. A save
that lands after its waiting form was closed says nothing more. A feedback
entry's delete is named by the day the entry was sent as well as its place
and category. The finding is draft F11 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
read as row A69.

It follows the one-voice rule of
[0149](0149-the-review-step-says-what-it-changed.md), raises the
transaction's notice through the notice with an action of
[0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)
and
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md),
and keeps the waiting save of
[0215](0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md).

## Context

Read in a browser against the emulators at 1024px, light, English, as the
demo account that holds nothing but its first sign-in: saving the
transaction form (*Morning coffee*, $12.50) and the budget form (*Coffee*,
$60) raised no notice and announced nothing. After the transaction the live
announcer still held the list's last line, *0 transactions shown…*, while
the heading read *Transactions (1)*, and focus was on `<body>` after both
saves. At 375px, dark, deleting the account's only budget by keys said
nothing, while deleting its only transaction announced *Deleted Morning
coffee* with its Undo. Saving a goal, a recurring rule or a household budget
each raised a success notice.

In the code, `onSubmit` in `transaction-form.component.ts` and in
`budget-form.component.ts` closed the dialog after a save and raised a
notice only on a failure, and none of their openers did anything with the
close. `confirmDelete` in `budgets.component.ts` notified only in its catch.
`deleteFeedback` in `about.component.ts` and `deleteRecord` in
`search-answer-history.component.ts` and in `ai-search-dialog.component.ts`
ended at `void` and the service call, so a delete that was rejected was
silent too.

Focus already moved on after each of the three deletes. On About it lands on
the next entry's delete, which was named by place and category alone, so
after the second of two bug reports went, focus read *Delete feedback 2
(Bug)*, the words it read before the delete.

#574 offered a success notice or a polite announcement, and a feedback
entry named by its date or its first words.

## Decision

### The notice is the one voice

The owner chose a success notice. `NotificationService` announces every
notice it shows, so nothing is announced beside one: no `AnnouncerService`
call is added at any of the five places.
*Amended by
[0284](0284-five-small-holds.md):
while a delete's Undo waits, what View has to say is announced beside the
Undo's notice.*

### Raised in the form, not in its openers

The two saves are said in the forms' own `onSubmit`, beside
`dialogRef.close(true)`. `QuickAddService.openAddTransaction` opens the
transaction form from more than ten call sites and returns nothing, and the
edit form has a door of its own on the list, so the form is the one place
every door passes through.

### A saved transaction's notice is an action notice

`TransactionFormComponent.saySaved` raises `NotificationService.withAction`:

| | en | ja | tc |
|---|---|---|---|
| `transactions.added` | *Added {{description}}* | *{{description}}を追加しました。* | *已新增{{description}}。* |
| `transactions.saved` | *Saved {{description}}* | *{{description}}を保存しました。* | *已儲存{{description}}。* |
| `common.view`, the action | *View* | *表示* | *查看* |
| `transactions.savedActionOpens`, heard after the message | *{{action}} opens it.* | *「{{action}}」で開けます。* | *按「{{action}}」即可開啟。* |

The description goes through `quotedTransactionName`, so tc quotes it in
「」 and an untitled transaction is named by the catalog's stand-in, bare.
An add says *Added*, an edit *Saved*, with the name as it now reads.

- **View opens the transaction.** Its action navigates to
  `/transactions?tx=<id>`, the page's landing for one row: the page widens
  its filters to all dates, brings the row into view and opens its edit
  form. The id is the one `addTransaction` answers with, the edited row's
  own, or the first row of a split purchase. A transaction deleted in
  between is said by the landing's own notice
  (`import.linkedTransactionGone`).
- **The page answers a `?tx=` that arrives while it is up.** The page read
  `tx` once, from the route's snapshot as it was built, so View pressed on
  `/transactions` itself changed the address and nothing else. The page's
  `queryParams` subscription now strips a `tx` that arrives later and opens
  it where the page stands, since the window is seeded by then. The `tx` the
  page was built with is still opened once, after the first window seed
  (`arrivalTxId`). A later one that cannot be read raises `common.error`.
  *Amended by
  [0258](0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md):
  a later `tx` whose row the filters hide clears them and says so, View
  pressed on the page replaces its history entry, and no form is opened
  over a transaction form that is open.*
- **It takes an Undo notice's place.** The owner decided that a save made
  while a deleted row's Undo is up shows its own notice in the Undo's place.
  A snack bar opened over another dismisses it, and `PendingDeleteService`
  makes the waiting delete final when its notice leaves other than by its
  action, as it does for any notice that takes the Undo's place (0203).
  Nothing was added for this; a case holds it.
- **It leaves on its own timer.** Material is given no duration for a
  notice with an action, since Material's would run out under the pointer
  or with focus on the action. `ActionNoticeOptions` gains `durationMs`:
  the service runs the clock itself, outside Angular so no page waiting to
  be stable waits it out, stops it while the notice is hovered or holds
  focus, and starts it again for its whole length once the notice is let
  go. The form passes `NOTIFICATION_DURATION_MS.success`, three seconds.
  The Undo notice passes none and stays until its caller takes it down.
  *Amended by
  [0257](0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md):
  the clock starts when the notice has opened, not when it is asked for,
  and a pointer already resting where the notice opens holds it too.*
- **What is heard names the action.** An action notice's own live region is
  off, and it is announced once through the queue (0197), so the action's
  button is no part of what is read. The form passes an `announcement`: the
  words shown, joined by `joinSentences` to `transactions.savedActionOpens`
  with the translated `common.view` in its slot, *Added Morning coffee. View
  opens it.* The words shown stay *Added Morning coffee* beside **View**.

### A budget's notices are plain

The budget form raises `NotificationService.success` with `budget.created`
on an add and `budget.saved` on an edit, and Budgets' `confirmDelete` raises
`budget.deleted` once the delete has landed, each with the budget's own
name, as its delete confirm already names it: *Budget {{name}} created*,
*Budget {{name}} saved*, *Budget {{name}} deleted*. ja and tc set the name
in 「」 in the key, as their `budget.deleteConfirmMessage` does. A failed
save or delete keeps `common.error`.

### Silent after a waiting form was closed

Offline, a save stays out and the form may be closed while it waits (0215):
Cancel, which reads *Close* then, says the save will land when the
connection is back (`transactions.savedWhenOnline`,
`budget.savedWhenOnline`). When the write lands later the reader may be on
any page. Each form keeps a `closedUnsaved` flag, set by Cancel and the
header's close, and in the transaction form by its two hand-offs as well,
to the long-receipt capture and to the import page after a scan. A save
that finds the flag set raises no notice of its own; a failure is still
reported. A save that lands with the waiting form still open closes it and
says what was saved.

### The three deletes, and their failures

Each delete is awaited inside the confirm's `afterClosed`, in a `try` and
`catch`, where About and the two saved-answer doors discarded the promise:

| Delete | Lands | Fails |
|---|---|---|
| A budget (`budgets.component.ts`) | `budget.deleted`, *Budget {{name}} deleted* | `common.error`, as before |
| A feedback entry (`about.component.ts`) | `about.feedback.deleted`, *Feedback of {{date}} deleted*; `about.feedback.deletedUndated`, *Feedback deleted*, for an entry not yet stamped | `about.feedback.deleteFailed`, *Couldn't delete your feedback* |
| A saved answer, in the search history and in the search dialog | `aiSearch.historyDeleted`, *Deleted {{query}}* | `aiSearch.historyDeleteFailed`, *Couldn't delete {{query}}* |

The success is raised only once the delete has landed. The row is still
marked as leaving before the delete is awaited, so focus is handed on as
the row goes, as before. ja and tc quote the query in 「」 in the key, as their
`aiSearch.historyDeleteLabel` does. A declined confirm says nothing.

### A feedback entry's delete names its day

An entry with a date is named by `about.feedback.deleteLabelDated`, *Delete
feedback {{position}} ({{category}}, {{date}})*, the date being the one its
row shows (`feedbackSentOn`). An entry whose local write is still queued has
no date yet and keeps `about.feedback.deleteLabel`, by place and category.
Two bug reports sent on different days now read apart, before a delete and
after it.

### Where it is held

- **The transaction's notice.** `transaction-form.component.spec.ts`,
  *saying what was saved*: one notice, *Added* with the quoted name and no
  plain success; *Saved* with the name as it now reads; the notice, its
  action and what is heard read from the catalog in en, ja and tc, the words
  shown unchanged; an untitled transaction named bare; View to the row an
  add wrote, to a split purchase's first row and to the row an edit saved;
  no notice for a failed save, a refused share or Cancel; nothing more for a
  save that lands after Cancel closed the waiting form or after a hand-off
  to the long-receipt capture; and the notice for a save that lands with the
  waiting form still open.
- **The notice's length.** `notification.service.spec.ts`, *given a length
  to stay*: Material still given no duration, the notice down once its
  length has passed, held under the pointer or with focus in it and given
  its whole length again once let go, nothing asked of Material once it is
  down, and no end with no length given; *runs the clock of a length to stay
  outside Angular, so a page waiting to be stable does not wait it out*.
- **In the Undo's place.** `pending-delete.service.spec.ts`, *a saved
  transaction's notice in the Undo's place*, under the real notices: the
  save's notice shows, and the delete the Undo held is made final.
- **The landing.** `transactions.component.spec.ts`: a `tx` that arrives
  with the page up is opened where the page stands and stripped; the
  arrival's `tx` is left to the first window seed and opened again if it
  arrives later; and one that cannot be read says so.
- **The budget.** `budget-form.component.spec.ts`, *saying what was saved*,
  and `budgets.component.spec.ts`, *saying what was deleted*, each in en, ja
  and tc: the budget's own name, the error alone on a failure, nothing on
  Cancel or a declined confirm, nothing more after Cancel closed a waiting
  form, and focus still handed on after the delete.
- **The feedback entry and the saved answer.** `about.component.spec.ts`,
  *saying what was deleted* and *two entries of one category*;
  `search-answer-history.component.spec.ts` and
  `ai-search-dialog.component.spec.ts`, *saying what was deleted*: one
  success once the delete has landed, the error and no success on a
  rejection, nothing on a declined confirm, in en, ja and tc.
- **The catalogs.** `npm run i18n:check` resolves each key in all three.
- **On the emulators.** `page-states.smoke.spec.ts`,
  `transaction-form.smoke.spec.ts` and
  `search-answer-history.component.smoke.spec.ts`: the notices raised by
  the real write paths, after the write has landed.
- **In a browser.** Journey 153 in [../e2e.md](../e2e.md).

## What was rejected

- **An announcement with no notice.** A sighted reader saw nothing either,
  and goals and recurring rules already say a save with a notice.
- **Raising the notice in the openers.** The add form's opener has more
  than ten callers and returns nothing to hang a notice on, and a new door
  would be silent until someone remembered.
- **A second announcement beside the notice.** The service announces what it
  shows; a change a notice reports is said once.
- **Keeping the Undo and holding the save's notice back.** The owner chose
  the save's notice in the Undo's place. Queued behind an Undo with the
  window turned off, the save would say nothing for as long as the page
  stayed open.
- **An Undo on the save's notice.** A save is taken back by editing or
  deleting the row, which View opens.
- **Material's own duration for the action notice.** It runs out while the
  pointer is on the notice or focus is on View.
- **A feedback entry named by its first words.** The message can run to
  paragraphs, and the date already stands in the row beside the delete.
- **Leaving the three failures silent.** The row stays, and nothing said
  why.

## Consequences

- Each of the five saves and deletes says what happened, to the eye and to
  a screen reader, in the reader's language.
- A notice with an action can now end by itself. A caller that passes
  `durationMs` runs no window of its own; one that passes none still takes
  the notice down itself.
- A save made while an Undo is up ends that Undo's window, and the delete
  is final.
- `/transactions` follows `?tx=` while it is open, as it follows
  `action=add`.
- View on an edit's notice opens the edit form that has just closed.
- A new form that saves through `pendingSave` needs its own
  `closedUnsaved`, or a save that lands after Cancel says so on whatever
  page the reader has reached.

## Departures from the issue and the plan

- **A failed delete is said.** The issue asked for the successes alone;
  the three discarded promises were the other half of the same lines.
- **The saved answer has two doors.** The issue names the search history;
  the search dialog's preview deleted the same record the same way, and
  both now say so.
- **The transaction's notice carries an action.** The plan had a plain
  success for both forms. The owner's decision on a save made under an Undo
  gave the transaction's notice its link, and it carries View on every add
  and edit, not only when an Undo was up, so a save looks one way.
- **The timer is the service's.** The plan had the form take the notice
  down after the success length; the form is gone by then, so
  `withAction` takes the length and runs the clock.
- **The page answers `?tx=` while open.** The plan reused the landing as it
  was. Read through the real router, View pressed on `/transactions`
  stripped nothing and opened nothing.
- **What is heard was written after the notice.** The first cut announced
  the message alone, so a screen reader was told a transaction was added and
  not that it could be opened. `transactions.savedActionOpens` came in a
  second pair of commits.

## What the browser runs found

Two readings on 2026-12-09 against the emulators (journey 153 in
[../e2e.md](../e2e.md)), in English at 1024px and in Japanese at 375px:
each save and delete raised its notice once and put the same
words in the live region; *View* opened the saved transaction's form and
left the address clean; a save made while an Undo notice stood took its
place, and the deleted row stayed gone. No defect was met.

## Known gaps

- **Saving or removing a typed AI key says nothing**, on the three cards
  that take a key.
  [0208](0208-a-fourth-provider-reaches-the-app-through-openrouter-and-every-provider-is-named-in-one-list.md)
  kept it for filing with #574; it is a different page and was not in
  #574's criteria, and is drafted as a follow-up.
  *Closed by
  [0257](0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md):
  a write that changes the stored key raises one notice that names the
  provider, saved or removed.*
- **Two feedback entries of one category sent on one day still read
  alike**, on their deletes and in the notice, *Feedback of {{date}}
  deleted*. The notice is what says an entry went.
- **View stays three seconds.** Hover or focus holds it, but a keyboard
  reader has to reach it in that time, and it stands last in the Tab order
  as Undo does. Nothing lengthens it as Settings' *Time to undo a delete*
  lengthens Undo. The row is in the list either way.
- **A save closed while waiting lands without a word.** Cancel said it
  would be saved; nothing says when it has been.
- **An Undo cut short by a save says nothing of the delete.** The save's
  notice names the saved transaction alone.
- **A budget's failures name nothing.** A failed save or delete reads
  `common.error`, with no budget in it.
- **Nothing was heard on a screen reader.** The specs read what is handed
  to the announcer and the notice's own words, not what VoiceOver, TalkBack
  or NVDA say.
