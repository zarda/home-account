# 321. A share that waits, expires or is lost says so once, and a review stops its claim window

**Status:** Accepted · **Date:** 2026-12-30 · **Issues:** #696, #697

Reference documentation lives in
[../share-import.md](../share-import.md), [../routes.md](../routes.md),
[../app-lock.md](../app-lock.md) and [../e2e.md](../e2e.md).

A file shared to the app could go three ways with nothing said. One that
arrived while the import wizard held a review was set aside, and on iOS
could be deleted unread while it waited. One past the 30-minute claim
window was deleted unread. One the share worker could not keep was said to
be lost only to a reader who was signed in and past the app lock. Each now
brings one notice. A share that waits is also taken, as soon as the review
that held it has ended, and its claim window does not run meanwhile.

Closes a gap of
[0039](0039-a-share-arrives-typed-and-the-stash-answers-to-its-owner.md),
the empty wizard a container of expired files opened, a gap of
[0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md),
the share that waits and is not said, and four gaps of
[0289](0289-a-lost-shares-flag-outlives-the-sign-in-navigation.md): that
same one, the share lost while signed out, the share lost behind the app
lock beside an earlier one, and the flag kept behind the lock that no case
held.

Amends 0039's claim window, which stops while a review holds the share,
and replaces 0289's *A deferred share is left as it is*.

Keeps 0039's 30 minutes, its owned rows that only their owner sees, and
its two-step native completion; 0186's rule that an expired file is not
named; 0289's flag carried by the navigation that replaces an arrival; and
the rule of
[0082](0082-one-shot-query-params-leave-the-url-once-consumed.md) that a
flag naming something to do once leaves the address when it is read.

## Context

- **A share that met a review was set aside in silence** (#696). While a run
  is under way, an import is being written or the review holds rows, taking
  a file would empty the rows, so the wizard strips `source=share` off its
  address and leaves the file at its source. Nothing said so, and only
  another navigation with the flag drained it: a later share, a reload, or
  on iOS the next activation. A plain visit to the upload step did not.
- **It could be deleted while it waited** (#696). Every iOS share is
  ownerless, since the extension cannot see the session, and so is a web
  share made signed out. 0039 lets the next session claim such a file for
  30 minutes. A review can take longer, and the drain after it then
  completed the file unread.
- **An expired share was let go unsaid** (#696), whatever the app was doing.
  0186 keeps its name out of every list, since it may be another account's,
  and nothing was said in the name's place.
- **A lost share was not said past the sign-in or the lock** (#697). The
  worker's word that it could not keep the files is an address,
  `/import/file?source=share&error=1`. Signed out, `authGuard` sent the
  arrival to `/login` and kept nothing. Behind the lock the address was
  remembered, and an earlier share's own navigation could take its place.

## Decision

### The claim window stops while a review holds the share

When the wizard cannot take a share it calls
`ShareIntakeService.holdPending()`, which stops the window
(`ShareStashStore.holdClaimWindow`) and then counts what waits. While the
hold stands, a share's age is measured to the moment it began, by both
pipelines (`claimClock`). A drain that has read the source ends the hold,
and so does a count that finds nothing waiting.

The window guards against another account claiming the file. A session that
was signed in the whole time it reviewed is not that account, and the time
was the app's to spend, not the reader's. Three bounds keep it to that case:

- **The same session only.** The hold carries the account that took it. A
  sign-out or another account ends it, and the first account's return does
  not bring it back.
- **In memory only.** Nothing is written to the file or beside it. An app
  that is closed while a share waits falls back to the window itself.
- **It revives nothing.** It begins as the wizard defers, not as the share
  was made, so a file already past the window then is expired. A later
  share does not move a hold that stands.

0039 rejected two wider claims, and this is neither. *Claim by stamping on
first sight* would write an owner into the file, so that a session which
only glanced at it owned it from then on. *Unlimited claim* would let any
later session take a file of any age. The hold gives a share to nobody: it
is claimed when it is drained, as before, by a session that could already
have claimed it when the hold began.

### A share that waits is said once and taken when the review ends

- **One notice for each count.** *A shared file is waiting. It will be added
  after this import.*, or *3 shared files are waiting. They will be added
  after this import.* (`import.shareWaiting`; the Japanese and Traditional
  Chinese sentences always name the count). iOS offers the same files again
  at every activation, so the notice is raised again only when more shares
  wait than the last one spoke for. A share found expired beside those that
  wait is said in the same notice: the lost one's sentence first, where there
  is one, then the waiting ones', then the expired ones'. Where the waiting
  ones were said before, the expired is said alone.
- **On the open wizard**, a share waits until nothing holds it off and the
  reader is at the upload step: after a re-pick, or a run that failed or
  found nothing, once its card has been left. It joins what is listed.
- **When the wizard closes** with a share still waiting, a fresh wizard opens
  on it as soon as the navigation that closed the first one has ended. That
  holds however the wizard was left: an import confirmed, one that was
  refused, the page's arrow, the browser's Back or any link. It takes the
  reader off the page they went to, Transactions after an import, once. The
  alternative was a share that waits for a reload, which is the defect.
- **A notice's *View* is let through first.** Where the closing navigation
  ends on Transactions with a row to open (`?tx=`), the wizard opens on the
  share once the reader leaves that page. Opened at once, it would take the
  page away while it still reads the row.
- **A plain visit takes its turn at the source too**, so a share left there
  by an earlier page is found without a flag. Nobody promised that visit a
  share, so a source it cannot read is not called lost. A visit that opens
  on a handed-over review takes no turn, unless a lost share is noted.

### Every drain goes through one queue

An arrival with the flag, a plain visit and a deferred share each ask for a
turn, and one `concatMap` in `ImportWizardComponent.ngOnInit` serves them in
order. Two reads of the source at once could each take the same native file,
since the container gives its files up only when they are completed.

### An expired share is counted, and said once with no name

`import.shareExpired`: *A shared file waited too long and wasn't taken.
Share it again to import it.*, or *3 shared files waited too long and weren't
taken. Share them again to import them.* The Japanese and Traditional Chinese
sentences always name the count. Both pipelines count what they let go and
hand the count to one caller (`takeExpired`), so a file met by two reads is
said once. The sentence names no file: 0186's reason stands, that it may be
another account's.

A container that holds only expired files is completed and said on the page
the reader is on, and no wizard opens on it. Expired files beside one that
waits are completed as the waiting ones are counted. Left to the drain after
the import, they would be said over what became of that import. Where that
completion fails, the waiting ones are still counted and the drain completes
the expired. The files have to be read whole to learn their age, so the answer
is kept while the hold's clock and the number of files stand, and a further
activation during a review reads nothing.

### A lost share is noted as it is turned away

The fact is kept, not the address. `homeaccount_share_lost` in
`sessionStorage` (`core/utils/lost-share.utils.ts`) says that a share was
lost and whose it was: the uid of the account signed in as it arrived, or an
empty string for nobody. `sessionStorage` lasts through a sign-in that
reloads the page and ends with the tab.

- **Who writes it.** `authGuard`, as it turns such an arrival away; the app
  lock, whose redirect can overtake the arrival before its guard runs; and
  the wizard as the arrival lands, since the flag leaves the address at once
  and a reload would find neither. A wizard that closes first leaves it, too.
- **Who says it.** The first page past the sign-in and the lock
  (`onLanding`), or the wizard where that is the page, so that it goes in
  one notice with what the wizard's own turn finds.
- **It waits 4 s at most** (`LOST_SHARE_WAIT_MS`). The wizard holds the
  sentence for its turn to end, because a second notice would take the first
  off the screen and a joined one said later would be heard twice. A source
  that has not answered by then may never answer, so the loss is said alone.
- **The address leaves the history.** For a lost share, and until its note
  has been said, `/login` and `/lock` take the place of the entry they cover
  (`replaceUrl`), and so does the wizard. Back would otherwise reach
  `error=1` and say it again. Every other turn-away pushes as it did: an
  ordinary relock leaves the page it covers in the history, where Back
  reaches it and the unlock opens it.
- **It is said to nobody else.** A sign-out and a change of account drop the
  note and the expired count. A switch made in another tab reloads this one
  ([0163](0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md)), and the
  note outlives that, so a note that names another account is dropped as a
  session starts and at each landing. One noted signed out has no owner and
  is said to whoever signs in next in that tab.

### Nothing is read or deleted without a session

`navigateIfPending` returns before it reads anything where nobody is signed
in. Counting deletes what is expired, and on `/login` there is nobody to
tell. The files stay, and the sign-in asks again. A read whose session ends
before it answers completes, hands over, counts and calls lost nothing.

### A share that arrives on the open wizard takes its history entry

`navigateIfPending` replaces the entry where the page shown is already
`/import/file`. Pushed, each arrival left one more entry of the same page,
and the first Back of each changed nothing. A Back on its way out of the
wizard is not written over: the browser has already moved to the entry
before.

## Where it is held

- `share-stash.store.spec.ts`: *the claim window, held while a review holds
  the share*, seven cases, among them *brings no share back that was past the
  window when the hold began* and *runs again for another account, and is not
  held again when the first returns*; and the tally of what each read deletes.
- `share-intake.service.spec.ts`: *a share past its window, with nothing left
  to open the wizard on*; *what is still to be said of a share, as the
  account changes*; *holdPending*; *while a review holds a share*; *for a
  session that ends while the container is being read*; and *leaves a
  container of expired shares alone while signed out, and says them once
  after the sign-in*.
- The same file, *ShareIntakeService after a lost share was turned away, over
  the real guards, lock and router*: the sign-in, the lock, both orders of
  the stash's count and the lock's redirect, a second account, a note that
  outlived a reload, Back, and *takes one entry of the history for the wizard
  however many shares arrive on it, so one Back leaves it*. Its pages are
  stand-ins, the wizard's among them.
- `auth.guard.spec.ts`, *a lost share turned away*, and
  `app-lock.service.spec.ts`, *notes a lost share whose arrival it overtakes,
  and no other target*.
- `import-wizard.component.spec.ts`: the notices, the queue, the 4 s and the
  closing wizard, among them *says once that the share waits … however often
  the app sends the same share again* in three catalogs, *opens a fresh
  wizard on the share once the navigation that closed this one has ended, and
  once only* and *has a screen reader hear a lost share beside an earlier one
  that waits once, both sentences together*, over the app's own notification
  and announcer services; *says a lost share, one that waits and one that
  expired together, as one notice*; and, over a real router, *View pressed on
  a notice over a review that holds a share*.
- On the emulators, `import-wizard.smoke.spec.ts`, *says a share stashed
  during a held review waits, and lands it in the upload area once the review
  is* confirmed, refused and left; and `routes-arrival.smoke.spec.ts`, *says a
  share lost while signed out once, on the first page after the sign-in, and
  not again on a move or Back* and *opens a stored row's form from a drain's
  View pressed on a wizard whose review holds a share, and the wizard on that
  share only once the reader leaves /transactions*.

Journeys 254, 255 and 256 of [../e2e.md](../e2e.md) were run on 2026-12-30 on
the tree at `d7f52467`, in a hidden pane, so what they read is the DOM. All
three held. 254 found the further history entry each arrival pushed, which
was fixed after it in `c8f0b6d3`. A second run the same day, on the tree at
`afd09ccb`, read the fix by real presses, not in view: three arrivals added
no entry and one Back left the wizard.

## What was rejected

- **A window that runs whatever the app is doing.** The app would delete a
  file because its own review took too long, and the waiting notice would
  promise what the window could break.
- **A longer window.** It widens what a shared device can disclose to every
  next session, for the sake of one that never left.
- **Saying the lost share as it arrives, and the rest after.** That was built
  first. The second notice took the first off the screen, and a screen
  reader heard the lost sentence twice.
- **Replacing the history entry on every relock.** Also built first. Back on
  the lock screen then reached the page before the covered one, and the
  unlock opened that.
- **Remembering the turned-away address.** Two navigations can compete for
  the one remembered address behind the lock. A note does not depend on
  which wins.
- **A file name in the expired notice**, for 0186's reason.

## Departures

- **From 0039**: its window ran from the share alone. It now stops under the
  three bounds above. A container of nothing but expired files is completed
  when it is counted, where 0039 left it for the next drain.
- **From 0289**: it gave four reasons for leaving a deferred share. The
  first, that it is an iOS case with one narrow path on the web, stands and
  is no longer taken as a reason to leave it. The second and third, that the
  sentence had to be true first and that the window could break it, are
  answered by the drain after a review and the stopped window. The fourth,
  the extension driven on the simulator, is still owed.
- **From #697**: the lost share is also noted by the app lock and by the
  wizard, which the issue did not ask for. The guard alone lost it where the
  lock's redirect came first.

## Consequences

- After an import, a reader with a share waiting sees Transactions only in
  passing. Leaving by the error card's **Go to settings** brings the wizard
  back once too. Leaving by a notice's *View* does not: the row opens, and the
  wizard comes when the reader goes on to another page.
- The lost-share notice comes when the source has answered, or after 4 s, and
  no longer at the moment of arrival.
- The first activation of a review reads every waiting iOS file twice, once
  for each clock. Later ones read none until the container changes.

## Known gaps

- **Files taken by a drain whose wizard has closed are lost.** The source has
  given them up and no upload area is left to list them, as 0186 recorded. A
  plain visit and a deferred share drain too now, so more turns can meet it.
  What such a drain has to say is said on the next page; the files are not
  brought back. Web files are lost the same way where the session ends just
  after the stash gave them up. A native container keeps them.
- **An expired share can still go unsaid.** The count is in memory, and the
  files are deleted as they are counted. An app killed, or a tab reloaded, on
  the lock screen says nothing afterwards.
- **An expired share found while no turn follows waits for a landing.** One a
  closed wizard's drain counted, or one found beside a handed-over review with
  nothing else arriving, is said on the next page the reader lands on, not on
  the page they are standing on.
- **A browser that refuses `sessionStorage` keeps no note**, so a share lost
  at the sign-in or the lock is unsaid there, as before.
- **A note with no owner has no time limit.** It is said to whoever signs in
  next in that tab, however much later. It names no file.
- **A duplicated tab copies the note** and could say it a second time. Read
  from how `sessionStorage` behaves, not driven.
- **A source that answers just after the 4 s can take the lost notice off the
  screen.** Its own sentence is raised then, over the one said alone. Read,
  not driven.
- **The unlock still pushes over `/lock`**, so Back from the page it opens
  meets the lock's guard and goes to the dashboard. That is older than this
  record.
- **The Share Extension was not run.** No device or simulator was driven for
  this record, so a real iOS share waiting, held or expired is held by specs
  over a stand-in plugin. #696 asks for that run or for the reason it was not
  made.
- **Nobody has listened to the notices.** The live announcer was read; no run
  with VoiceOver was made.
- **The Japanese and Traditional Chinese sentences await a native reader.**
- **The share target's POST and the worker's redirect** are driven by no
  journey, as before: the stash rows of 254 and 255 were written from the
  page.
