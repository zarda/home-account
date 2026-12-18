# 215. The shell says offline once, and a save that waits says so and may be closed

**Status:** Accepted, implemented · **Date:** 2026-12-06 · **Issues:** #588

Reference documentation lives in [../page-states.md](../page-states.md),
[../pwa.md](../pwa.md), [../accessibility.md](../accessibility.md),
[../testing.md](../testing.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

While the app is offline the shell now shows one line above every page it
frames, in a polite status region, saying so and what it means for the
reader. A form whose write is queued for the connection says that it is
waiting, in its button and in one announcement, keeps that button reachable,
and turns its *Cancel* into *Close*; closing it tells the reader the save
will still land. The finding came from the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and is a row of tracker #622.

## Context

Read in a browser against the emulators on 2026-11-21 and 2026-11-28, the
browser's `offline` event dispatched in the page while Firestore stayed
connected, and again on the unfixed tree on 2026-12-06:

- **Most pages said nothing.** `/dashboard`, `/transactions`, `/budgets`
  with its three tabs, Reports' five tabs, `/settings`, the category
  manager, `/about`, `/data`, `/search-history`, `/import/file` and
  `/import/history` read word for word the same before and after the
  event. Nothing in the shell read `PwaService.isOnline()`.
- **Two pages spoke for themselves.** `/household` showed
  `household.offline` in a `role="status"` paragraph. `/ai` showed
  *Offline* twice, in its status line and in a badge, and *You are offline.
  Images will be queued for processing when back online.*, none of them in
  a live region.
- **A save that waited said nothing.** With the budget form's write held
  pending, as Firestore holds a write's promise offline until the server
  answers, *Create Budget* turned disabled beside a spinner hidden from
  screen readers, with no word that it was waiting, no `aria-busy` and no
  announcement, and focus was left on the disabled button. *Cancel* and the
  header's close stayed enabled, and either closed the form on a budget
  that was still written once the connection returned.

## Decision

### One line, in the shell

`OfflineLineComponent` (`shared/layout/offline-line`) is the first element
of the shell's scroller, straight before the routed page, in the docked
and the overlay layout alike. Its paragraph, `p.offline-line`, carries
`role="status"` and is always in the page. Online it is empty and takes no
room. Offline it holds a `cloud_off` icon, hidden from a screen reader, and
`shell.offline`: *You're offline. What's shown may be out of date, and
changes are saved when the connection returns.*

The words arrive in a region the screen reader already knows, because a
region that arrives with its words in it can be missed. The component reads
`PwaService.isOnline()` and nothing else. The host carries
`offline-line-shown` only while offline; its look, and the shell's padding
that stands it off the header, hang on that class. The line shares the
page's column: its inline padding, its width cap and its centring. It looks
as the household page's own line does.

### The household page keeps its own line

`/household` keeps `household.offline`, which says that household changes
need a connection, a thing the shell's sentence does not say. Offline that
page shows both lines.

### `/ai` gives way

The status card's *Offline* badge is removed with its styles: the shell
says it. The line under the provider cards, `aiPage.offlineWarning`, gains
`role="status"`, since it says what offline means for a queued image, which
the shell's sentence does not. The status line, which reads *Offline* when
neither on-device reading nor a provider can run, stays as the AI card's
own reading.

### A save that waits

`pendingSave()` in `core/utils/pending-save.ts` gives a form what it shows
while its write waits. It takes the form's `submitting` signal and,
optionally, an `issued` signal and the form's own catalog keys, and
answers:

- `waiting`: submitting, issued when the form tracks that, and offline;
- `buttonLabel(idle)`: the form's own label at rest, `common.saving`
  (*Saving…*) while a save is pending online, and `common.savingWaiting`
  (*Saving… waiting for a connection*) while it waits;
- `cancelLabel`: `common.close` while waiting, `common.cancel` otherwise;
- `closedWhileWaiting(notice)`: shows the notice once for the save in
  progress, and only while waiting.

The waiting words are announced once, politely, through `AnnouncerService`,
the first time a save turns to waiting, however often the connection comes
and goes during that save, and again for the next save.

The owner chose the words, that they are announced once, that *Cancel*
becomes *Close*, and that closing shows a notice.

A form that uses it changes its submit button the same way: the button is
disabled only while the form is invalid **and** nothing is being saved, so
during a save it stays enabled and focusable and focus is not dropped from
it; it carries `aria-busy`; and a second press is turned away at the top of
the form's submit.

### Three forms

The words go on the forms that await their own write:

- **The budget form.** Its first step is the write, so it passes no
  `issued` signal. Closing while waiting says `budget.savedWhenOnline`,
  *Your budget will be saved when you're back online.*
- **The transaction form.** It tracks `issued`, reset at each submit and
  set from the service's `onIssued`. An edit already reported that moment;
  `TransactionService.addTransaction` gains the same option, called once
  the new row's write has been handed to Firestore, after the rates are
  loaded and every receipt uploaded. Before that point an add may be
  loading rates or uploading a receipt, and an edit may be unsharing, none
  of which is queued offline, so the form says *Saving…* and nothing of a
  connection. A goal-linked add commits in a Firestore transaction, which
  offline is never answered, and never reports the point; a split is
  refused offline before any write. Closing while waiting says
  `transactions.savedWhenOnline`.
- **The feedback dialog.** `FeedbackService.add` hands the entry to
  Firestore before its first await. The dialog passes its own keys:
  `about.feedback.sending` and `about.feedback.sendingWaiting` (*Sending…
  waiting for a connection*). Its *Cancel*, which used to be disabled while
  it sent, stays enabled. It is not opened with `disableClose`, so Escape
  and the backdrop close it without its `cancel` being called: the notice,
  `about.feedback.sentWhenOnline`, is shown from `beforeClosed` for every
  close but the one a landed send makes.

The goal, recurring and category forms close at once and hand the write to
their page, so they hold nothing pending and say nothing.

A write that lands, or fails, after its form was closed still reports: the
budget form's failure notice and the feedback dialog's thanks or failure
are shown with the form gone.

### Where it is held

- **The line.** `offline-line.component.spec.ts`: the region empty and
  taking no room online, filled and emptied in the same region in en, ja
  and tc, the icon hidden, and the words wrapping in a 280px host at text
  size 1.3. `main-layout.component.spec.ts`, *the offline line*: first in
  the scroller before the routed page in both layouts, in the page's
  column, and off the header by the page's padding once shown.
  `ai-settings-page.component.spec.ts`, *offline (real template)*: no
  badge, and the queue line a status region.
- **The helper.** `pending-save.spec.ts`: `waiting` over every combination
  of its inputs, the labels, the three catalogs, the one announcement and
  the one notice.
- **The forms.** The *a save that waits for a connection* describes of
  `budget-form.component.spec.ts`, `transaction-form.component.spec.ts`
  and `feedback-dialog.component.spec.ts`: the button's name, `aria-busy`,
  not disabled, focus still on it, no second write, one announcement,
  *Close*, the notice once from *Cancel* and from the header's close, the
  online case unchanged, and the waiting words whole in a 320px dialog in
  three languages for the budget and transaction forms.
  `transaction.service.spec.ts`, *its issued point*.
- **On the emulators.** `app.smoke.spec.ts` reads the empty status region
  as the first element of the scroller on every route it walks.
  `page-states.smoke.spec.ts` saves a budget with the SDK's network
  disabled: the form reads as waiting, *Close* leaves the notice, and the
  budget is in Firestore once the network is enabled.
- **In a browser.** Journey 144 in [../e2e.md](../e2e.md).

## What was rejected

- **A snackbar when the connection goes.** It leaves after a few seconds;
  the state it reports does not.
- **A line on each page.** Every route would hold the same sentence, and
  the next route added would forget it.
- **Moving `/ai`'s lines into the shell's region.** The queue line says
  something the shell's does not, and belongs beside the queue.
- **Disabling Cancel until the write lands.** Offline that is a dialog that
  cannot be left until the connection returns.
- **Taking the write back on Cancel.** Firestore offers no way to withdraw
  a queued write, so *Cancel* would promise what it cannot do.
- **Saying *waiting* from the first press on the transaction form.** Until
  the row's write is issued nothing is queued, so *it will be saved* would
  be false.

## Consequences

- Offline is said once on every shell route, and a screen reader hears it
  arrive and leave.
- A pending save's button stays the focused control, and its name says
  what it is doing.
- A form that awaits its own write and wants the words calls
  `pendingSave` and binds four things; a form that hands its write to its
  page needs none.

## Departures from the issue and the plan

- **`/ai`'s lines neither all join the shell's region nor all give way.**
  The issue offered either; the badge gives way, the queue line gets a
  region of its own, and the status line stays.
- **The feedback dialog has words of its own,** *Sending… waiting for a
  connection*, where the plan gave one pair of words to all three forms,
  and its notice comes from `beforeClosed`, since it can be closed by
  Escape and the backdrop.
- **The transaction form's button is enabled through the whole submit,**
  named *Saving…* by `aria-label` beside its spinner, and shows the waiting
  words only once the write is issued.

## Known gaps

- **Offline, `/household` shows two lines** that open with the same
  sentence, the shell's and its own.
  *Closed by
  [0254](0254-the-shell-promises-a-saved-change-only-where-one-can-be-saved.md):
  the page's line says only that household changes need a connection, and
  on that route the shell's line leaves out its promise of a save.*
- **The line reads the app's online state, not Firestore's.** A browser
  that reports itself online over a connection Firestore cannot use shows
  no line, and `PwaService`'s reachability check can turn the state back
  while a write still waits.
- **Stale data carries no other mark.** The line covers a lost connection;
  a listener that stopped for another reason says nothing
  ([0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)).
  *Closed by
  [0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md):
  a second line in the shell, after this one and empty while this one
  speaks, says that some of what is shown may be out of date.*
- **The forms that hand their write to their page say nothing of it.** A
  goal, a recurring rule or a category saved offline closes its form at
  once and is queued without a word beyond the shell's line.
- **A goal-linked add offline never says waiting,** and is never answered
  until the connection returns; the form reads *Saving…* meanwhile.
- **The transaction form's waiting words in its phone layout** are held
  whole at 320px by the spec; the browser run did not measure that layout.
- **No spinner stands in a live region.** #577 notes it and its criteria do
  not ask for it.
- **Not heard:** what a screen reader says as the line arrives. The region
  and its contents are read in the DOM.
