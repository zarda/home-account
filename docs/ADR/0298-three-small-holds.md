# 298. Three small holds

**Status:** Accepted · **Date:** 2026-12-27 · **Issues:** #693, #621, #678

Reference documentation lives in
[../routes.md](../routes.md),
[../data.md](../data.md),
[../ai-models.md](../ai-models.md),
[../accessibility.md](../accessibility.md),
[../i18n.md](../i18n.md) and [../e2e.md](../e2e.md).

Three small things that earlier records left open, each with one decision
of its own. *View* on a saved transaction needs a read, and when that read
failed the reader was told *Error*, in a notice that also ended a waiting
delete's *Undo*. Now it says that the transaction could not be opened, and
while an *Undo* waits it is said to the live region alone and the delete
can still be undone. Settings read `?panel=` once, so Back and Forward
between two of its addresses changed the address and nothing on the page.
Now the page follows. And an AI key written three times could be called
*saved* twice, and a write refused after the account had changed raised its
error for the next account. Now one change is confirmed once, and the next
account is told nothing. The lines are taken from the three issues above,
which stay open for the rest of what they list.

Closes a gap of
[0284](0284-five-small-holds.md):
a *View* whose read fails still raised an error notice, which ended a
waiting delete. Extends that record's second voice, the live region beside
a standing *Undo*, to the one sentence of *View* it had left out.

Closes a gap of
[0220](0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md):
Settings read `?panel=` once. The rest of that line stands: a panel's link
is no landing, and on arrival focus is the page heading's.

Closes a gap of
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md),
which lists the same line on its own. That record had also turned the
following down, and *Settings follows `?panel=` while it is open* says what
changed.

Closes two gaps of
[0257](0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md):
three writes that could say *saved* twice, and a refused write that still
raised its error after an account change.

Amends 0257's rule for two blurs. A write is no longer compared with what
the write still on its way before it would leave, but with what the last
one to land left. Keeps its notice only for a change of the stored key, and
its silence while the keys are not known.

Keeps the rule of
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)
that a notice which takes the *Undo*'s place makes the delete final.

Applies
[0149](0149-the-review-step-says-what-it-changed.md)'s
two seconds more on screen for each sentence past a notice's first, and the
one focus helper of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md),
`focusWhenRendered`.

## Context

**The failed *View*.** *View* sends `?tx=` to `/transactions`, and
`TransactionsComponent.openLinkedTransaction` reads the row with
`getTransactionOnce`. Two callers catch a failure there: the one for a
`?tx=` that arrives while the page is up, and the one that lands a row once
the filter panel has sent its filters. Both call `sayViewFailed`, which
raised `common.error`: *Error*, 「エラー」, 「錯誤」. The word names neither
what failed nor what to do. 0284 gave every other sentence of *View* to the
live region while a delete waits, through `sayForView`, and spared a failed
read only on a page that had been left. So a reader who deleted one row and
pressed *View* on another lost the *Undo* to that one word.

**The panel.** Settings is an accordion of three panels, Preferences,
Dashboard and Categories. The data hub's *Categories* row links
`?panel=categories`, and the dashboard's *Customize dashboard* links
`?panel=dashboard`
([0132](0132-the-dashboard-is-arranged-by-the-account-and-a-hidden-card-composes-nothing.md)).
`SettingsComponent` read the value from the route's snapshot as it was
built, into three plain booleans bound one way to `[expanded]`. A change of
the parameter alone builds no new page. The shell's own *Settings* links go
to the bare `/settings`: pressed on `/settings?panel=categories`, one takes
the parameter away, and Back brings it again under the same page. The
address named a panel and the page did not move. A panel the reader closed
by hand was closed in Material and still open in the page's own field.

**The keys.** `saveKey` in `ai-settings-page.component.ts` writes a key
field each time focus leaves it, and says so only where the stored key
changed (0257). It compared a write with what the write still on its way
before it would leave, unless that one had been refused, and otherwise with
the key stored when it was asked. Take a new key left three times: write 1
still out, write 2 refused, write 3 asked before write 1 has landed. Write
3 had a refused write before it, so it was compared with a store that held
no key yet, and *saved* was said for write 1 and again for write 3. In the
refused branch nothing asked whose session it was. A write refused after
another account had signed in raised `aiPage.keySaveFailed` for that
account, and a refused clear could put that account's key into a field the
one before had emptied.

## Decision

### A failed *View* has words

`transactions.viewFailed` takes the place of `common.error`:

| en | ja | tc |
|---|---|---|
| *Couldn't open that transaction. Try again.* | 「その取引を開けませんでした。もう一度お試しください。」 | 「無法開啟該筆交易。請再試一次。」 |

It is an error notice, as before. It holds two sentences in each language,
so it stays up 7000 ms: an error's own 5000 and
`NOTICE_MS_PER_EXTRA_SENTENCE`, 2000, for the second. The sentences are
counted in the text by `countSentences`, as the import wizard's and the
offline queue's are, and not written down as two, so a translation that
changes their number changes the time with it.

### A waiting *Undo* outlives a failed *View*

While a delete waits (`deleteAwaitsUndo`), `sayViewFailed` raises no notice
and hands the same words to `AnnouncerService.announce`. The *Undo*'s
notice stands, its window runs on, and pressing it brings the row back.

It is announced `'assertive'`, where `sayForView` is polite. That is how
`NotificationService` announces any error notice, so the sentence is said
with the same urgency whether or not an *Undo* waits. It keeps the queue's
default mode, an event, which no later count can drop. For that difference
in urgency, and in the notice's tone and time, it is a method of its own
and not a call of `sayForView`.

A page that has been left still says nothing, by the look at `destroyRef`
that 0284 put first in the method.

### Settings follows `?panel=` while it is open

The page subscribes to the route's `queryParamMap`, and `followPanel` acts
on a value that differs from the last one read:

| The address comes to name | The page |
|---|---|
| `categories` or `dashboard` | opens that panel and closes Preferences |
| either, with `?section=security-activity` | opens that panel and leaves Preferences as it is |
| no panel, or one the page does not list | moves nothing |

The other listed panel is left as the reader has it. Preferences closes for
the reason it does on arrival: it is long enough to push the named panel
out of view. Security activity stands inside Preferences, so an address
that names it does not close it. `?section=` is read for this from the
address moved to, and not from the one arrived at. A page reached by
`?section=security-activity` and then moved to `?panel=categories` closes
Preferences.

An absent value moves nothing because the reader's panels are theirs by
then. Falling back to the arrival's default shape would close what they had
open for an address that asks for nothing.

0206 turned this down because no link reaches a mounted Settings with a
panel to open, and that is still so: no link on Settings or in the shell
names a panel. Back and Forward do reach it, and an address that says one
thing over a page that shows another is the fault, whoever changed it.

**The parameter stays in the address**, as 0220 and
[data.md](../data.md) have it: it describes a state, and stripping it would
be one more navigation. Budgets and Reports strip `?tab=` so that a second
tap on the same link is a navigation. No link here needs that.

### A panel closed by hand is known

`categoriesExpanded`, `dashboardExpanded` and `preferencesExpanded` are
signals, bound both ways with `[(expanded)]`. The arrival sets them as it
set the booleans, the reader's press writes them, and `followPanel` sets
them. With a one-way binding, a panel the reader had closed would still
have read as open to the page, and setting it open again would have changed
nothing for the template to pass on.

### Focus in the body that closes goes to the panel that opens

A closing panel takes its body out of reach, and focus with it. Where focus
stood in the body of Preferences, it goes to the header of the panel that
opened, through `focusWhenRendered`. Anywhere else it stays, Preferences'
own header included: a header does not leave the page when its panel
closes.

Where focus stood is read before the panels change. The hand-off is
`onlyIfDropped` with `from:` the Preferences panel, because Material
answers the same loss itself: as a panel closes around focus it puts focus
on that panel's own header. With `onlyIfDropped` alone the helper would
find focus on a control, take it for the reader's choice and leave it on
the panel that had just shut.

### A key's change is confirmed once

`saveKey` keeps, per provider, how many writes are out and what the last of
them to land left (`keyOverlaps`), and drops the entry when none is out. A
write that lands is compared with

- what the last to land left, where one has landed since the overlap began
  and was written by the same account;
- otherwise, what was stored when it was asked.

In the case above write 3 finds what write 1 left, the same key, and says
nothing. A refused write leaves nothing behind it and needs no flag.

The writes should land in the order they were asked: `applyProviderKey`
settles each save only after its own write and the bring-up before it, and
for a save still out that bring-up ends with it. The rule does not lean on
that. A key written twice whose second write lands first is said once, and
so is a new key put back to the stored one whose second write lands first.

**The record is kept only while a write is out.** Kept longer, it would
answer for a key changed since by some other path. A write asked with none
out reads the stored key again.

**It carries the account that wrote it.** An overlap can outlast its
session, and the next account's write is not compared with a key that is
not theirs.

### A refused write says nothing to another account

In the refused branch the account is looked at first. Once it has changed,
no error is raised and the field is left as it is, as 0257 already withheld
the success. The refusal still goes to the console. For the same account a
refusal is as it was: the error, and a cleared field that shows the stored
key again.

### Where it is held

- **The failed *View*.** `transactions.component.spec.ts`: *says the
  transaction could not be opened when the linked-transaction fetch
  rejects*; *says so when a tx that arrives later cannot be read*; *says so
  when the landing after the clear cannot read the row*; *reads "${words}"
  in ${locale} for a tx that cannot be read, up long enough for its two
  sentences*, for the three languages. The first had read *toasts a generic
  error when the linked-transaction fetch rejects*.
- **Under an *Undo*.** The same file, under *while a delete's Undo waits*:
  *says assertively that a row could not be read, raising no notice, so the
  delete can still be undone*. It presses the *Undo* after the failure, and
  reads that the row comes back and nothing is deleted.
- **The followed panel.** `settings.component.spec.ts`, under *?panel=
  changing under the open page (real template)*: *opens ${panel} and closes
  Preferences when the address changes to it*, for both panels; *leaves the
  other listed panel as the reader has it*; *keeps Preferences open while
  the address also names Security activity, as arrival does*; *closes
  Preferences once the address names a panel and no longer the section it
  arrived with*; *changes nothing for ${name}*, for an absent panel and one
  the page does not have; *keeps a panel closed by hand closed until the
  address changes to it again*, for Categories, and *keeps Dashboard closed
  by hand closed until the address names it again*; *closes a Preferences
  opened by hand when the address changes to another panel*. Those three
  are what fails with a panel's `expanded` bound one way. The arrival's own
  cases, under *?panel=* and *?section=*, hold what they held.
- **Its focus.** The same describe: *hands focus from inside Preferences to
  the header of the panel it opens*; *leaves focus on Preferences' own
  header, which stays on the page*; *leaves focus on the header of a
  Preferences that was already closed*; *leaves focus that stands outside
  Preferences where it is*; *leaves focus inside Preferences while Security
  activity holds it open*.
- **The key's notice.** `ai-settings-page.component.spec.ts`, under *a
  typed key says when it is saved or removed*, on each of the three cards:
  *says one save once over three writes, the second refused*, in its three
  orders, *the first landing before the third is asked*, *the first landing
  after the third is asked* and *the third landing before the first*; *says
  one save once when the same new value is written twice and the second
  lands first*; *says one save once when a value reverted to the stored one
  lands before the write it reverts*; *forgets what an overlap left once no
  write is out, so a key changed elsewhere and saved over says so*;
  *compares one account's save with nothing another account's write left,
  though that write's overlap is still open*.
- **Another account.** The same describe: *raises no error for a save
  refused after the account has changed*; *leaves the field as the next
  account has it when a clear is refused after the account has changed*.
- **The catalogs.** `npm run i18n:check` resolves `transactions.viewFailed`
  in en, ja and tc.

On the emulators, `routes-arrival.smoke.spec.ts` holds the followed panel:
*opens the panel each address names as /settings moves from ?panel=categories
to ?panel=dashboard under the open page, and Back opens a Categories the
reader had closed*. The page, the route table and the router are real, over a
client of the case's own. The session is a double, the location behind the
router is the test bed's, and the address is moved by the router and not by a
link. The case closes *Categories* by hand before it goes Back, since a
followed change leaves the other panel as the reader has it and it would have
been open anyway. It also reads that the settings page is the same element
throughout, so no new arrival set the panels. With the page following nothing,
it failed at the move and again after Back. It does not see *Preferences*
close, which the arrival had closed already, and does not read focus.

No emulator case holds the other two. None fails the read behind a *View*, and
the one that types a key on `/ai` saves it once and removes it once, with no
writes that overlap and no change of account.

## What was rejected

- **A notice for the failed *View* that waits for the *Undo* to end.** 0284
  turned it down for *View*'s other sentences, and it is no better here: it
  would come up to two minutes late, asking the reader to try again at
  something they had left.
- **Sending the failure through `sayForView`.** It raises an info notice
  and announces politely. A failure is an error in both.
- **Stripping `?panel=` once it is read.** It would let a second link to
  the same panel open it again, at the price of an address that no longer
  says what the page shows and of one more navigation. No link needs it.
- **Reopening Preferences when the address comes to name the section.** A
  fresh arrival at `?section=security-activity` shows it open. Under an
  open page the reader may have closed it, and nothing in Back or Forward
  asks for it again.
- **Handing on focus from Preferences' header too.** It was built so first.
  The header is still there after its panel has closed, so nothing was
  lost, and moving focus off it moves a reader who was not displaced.
- **Keeping the comparison with the write before.** Where writes land in
  the order asked, what the last to land left already gives the answer.
  Where they do not, it is wrong: the same key written twice, the second
  landing first, said nothing at all, and a key put back, the second
  landing first, was said twice.
- **Clearing the record when the newest write settles.** The newest can be
  refused while an older one is still out, and the record would go before
  the write that needs it. Hence a count.

## Consequences

- A failed *View* tells the reader what failed and to try again, and never
  takes a waiting *Undo* away.
- Every sentence *View* has now asks whether a delete waits. One added
  later goes through `sayForView`, or through `sayViewFailed` for a
  failure.
- On Settings the address and the panel it names agree after Back and
  Forward, until the reader opens or closes a panel by hand.
- A panel added to Settings needs a signal, a place in `followPanel` and a
  class `<name>-panel`, by which its header is found.
- Code and specs read the three fields as calls, `categoriesExpanded()`. A
  spec that builds `SettingsComponent` over a stand-in route must give it
  `queryParamMap` as a stream beside the snapshot; `routeAt` in the page's
  spec does.
- A key changed twice in quick succession is still two notices, since it
  is two changes.
- `keyWrites` and its `refused` flag are gone, with `keyOverlaps` in their
  place.

## What the browser runs found

Journey 235, read on 2026-12-27 on the emulators as the seeded account, at
1024 by 768 in English. The app's window was off screen for the run, so
nothing was read in view: what is read is each notice, every live region
through an observer, the panels' state, `document.activeElement` and the
address.

**A failed *View*.** The read was failed by a stand-in on
`FirestoreService.getDocument`, and *View* sent as the page's own `?tx=`,
by the router, as journey 219 sends it: both diagnostic-grade.

| A delete's *Undo* waiting | On screen | Said |
|---|---|---|
| no | one error notice, *Couldn't open that transaction. Try again.*; no form | the same, assertively |
| yes, *Deleted Parking garage* | the *Undo* notice still, 1.9 s after the delete; no error notice, no form | *Couldn't open that transaction. Try again.*, assertively |

*Undo* then said *Restored Parking garage* and the row was listed again.

**`?panel=`.** The Categories header and the sidebar's *Settings* were
pressed with a real Enter, Back and Forward went through the history, and
the moves to another panel were made by the page's own router, which is
diagnostic-grade since no link makes them.

| Step | What was read |
|---|---|
| a full load of `/settings?panel=categories` | Categories open, Preferences and Dashboard closed |
| Enter on the Categories header | closed, the address unchanged |
| Enter on the sidebar's *Settings* | the same page, the address `/settings`, no panel moved |
| Back | `?panel=categories`, and Categories open again |
| Forward | `/settings`, no panel moved |
| the router to `?panel=dashboard` | Dashboard open, Categories left open, Preferences closed |
| Preferences opened by hand, focus on an input in its body, the router to `?panel=categories` | Preferences closed, focus on the Categories header |
| Preferences opened by hand, focus on its header, the router to `?panel=dashboard` | Preferences closed, focus on its header still |
| `?panel=nope` | no panel moved |
| Preferences open, Categories closed by hand, the router to `?panel=categories&section=security-activity` | Categories open, Preferences open still |

**A key's notice.** On `/ai` a made-up key was typed into the Gemini field
and the field left three times by real keys, with
`ProviderKeyService.setKey` held by a stand-in so the three writes
overlapped: diagnostic-grade. The first was let through, *Gemini API key
saved*; the second refused, *Could not save the API key. Try again.*, the
field keeping the typing; the third let through, and nothing more was
said. The key was then removed by the card's own button, *Gemini API key
removed*, and after a reload the field was empty and nothing was stored.

Not read: *View* from a save's notice on another page; a write refused
after the account changed, which needs another account signed in under an
open page and which the page's spec holds; the OpenAI and Claude cards;
Japanese and Traditional Chinese.

## Things that only became apparent while building

- **The failure's words are two sentences in every language.** At an
  error's plain 5000 ms the second, which says what to do, would have had
  no time of its own. The transactions page joins the callers that count,
  and the lists of them in the JSDoc of `NOTICE_MS_PER_EXTRA_SENTENCE` and
  `countSentences` name it.
- **With the header left out, one guard had nothing to do.** The hand-off
  first asked whether Preferences was open. The body of a closed panel is
  inert and cannot hold focus, so once only the body counts the question is
  always answered. The guard was dropped. *leaves focus on the header of a
  Preferences that was already closed* had failed without it while the
  header counted, and stays as a pin.
- **Four of the followed panel's first cases passed before the change.** An
  absent panel, an unlisted one, focus outside Preferences and focus kept
  by the section all read that nothing moves, which a page that follows
  nothing also gives. They are guards on the new code, not proof of it.
- **The old key rule failed in an order the store should never give.** It
  was kept through the first build, beside the new record. Two cases then
  staged the second write landing first, and both failed on it on each
  card. With the rule gone they pass, and no older case moved.
- **The account on the record is not decoration.** With it taken off,
  *compares one account's save with nothing another account's write left,
  though that write's overlap is still open* fails on all three cards: the
  next account saves the same key and is told nothing.
- **An OpenRouter sign-in cannot stage a key changed elsewhere.** It writes
  its own provider's key, which has no field to save over. The case changes
  the stored key directly.

## Known gaps

- **Under a waiting *Undo* a failed *View* is heard and not seen.** A
  sighted reader sees the *Undo*'s notice stand, no form open, and no word
  why. 0284 accepted the same for *View*'s other sentences.
- **A delete whose window has run out still counts as waiting** until it
  has been carried out, as in 0284. Offline that can be long: no *Undo* is
  on screen, and a *View* that fails then says nothing a reader can see.
- **The landing after a filter clear is held for its notice only.** That it
  too gives way to a waiting *Undo* follows from the one method both
  callers share. No case stages the two together.
- **Whether the assertive sentence is heard was not read.** It waits its
  turn in the app's own queue like any other, and no screen reader was run.
- ***Error* is still the whole notice elsewhere**: the transaction and
  budget forms, a budget's delete, the receipt images, the AI page's two
  memory clears and the global handler raise `common.error`.
- **A second link to the panel already in the address opens nothing.** A
  reader who closed the panel by hand would press it and see no change. No
  link on Settings or in the shell names a panel today, so nobody meets it
  yet. Taking the parameter off the address once read would close it.
- **A Preferences closed by hand is not reopened** by a followed change
  while the address names `?section=security-activity`. A fresh arrival at
  that address shows it open.
- **The section itself is not followed.** `?section=` lands on arrival
  alone. A change to it under the open page moves nothing, and is read only
  to decide whether Preferences may close.
- **An address that stops naming a panel leaves that panel open**, where a
  fresh arrival at the bare `/settings` shows Preferences.
- **The unit cases press no Back.** They push the parameters through a
  stand-in route, over the page's real template.
- **A write that never settles can blur a later account's notices.** The
  count of writes out is kept per provider and not per account. A write of
  one account that hangs keeps the entry alive, so the next account's
  writes, though they do not overlap, are compared with what that account's
  own last one left and not with the stored key. It takes a hung write, a
  change of account and a key changed by another path. Keeping the count
  per account would close it.
  *Closed by
  [0304](0304-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
  the count and what the last write left are kept by account and
  provider.*
- **The stored key is this tab's copy.** `ProviderKeyService` reads the
  keys once a session and listens to nothing, so a key changed in another
  tab or on another device is not seen, and a write over it is compared
  with what this tab last knew.
- **OpenRouter's card asks nothing about the account.** Its connect and
  disconnect do not go through `saveKey`, and one refused after an account
  change still raises its error.
- ***View*'s own notice still stays three seconds**, as 0257 and 0222 left
  it.
