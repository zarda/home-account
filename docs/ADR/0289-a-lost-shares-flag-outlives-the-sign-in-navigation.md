# 289. A lost share's flag outlives the sign-in navigation

**Status:** Accepted · **Date:** 2026-12-26 · **Issues:** #538

Reference documentation lives in
[../share-import.md](../share-import.md) and [../e2e.md](../e2e.md).

When the share worker cannot keep the files it was handed, it sends the
reader to the import wizard with `error=1`, and the wizard says *The shared
files couldn't be received. Share them again to import them.* With an
earlier share still waiting, that sentence could go unsaid, and on five
loads of five read before the fix it did. On a cold load the session's
own navigation to the wizard replaced the worker's arrival before the
wizard had read it, and carried `source=share` alone. That navigation now
reads the one still on its way and, where it is a share's arrival saying
files were lost, carries both flags. Two more lines of #538 stand beside
it. A CSV typed `application/vnd.ms-excel` with no `.csv` extension stays
refused at the share door, by decision, and a case pins the refusal. A
share the busy guard defers is left as it is, with the reasons.

Closes a gap of
[0165](0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md),
the sign-in navigation that can drop the lost-share notice, and the gap of
[0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)
that restated it.

Closes one more gap of
[0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)
by decision: the CSV typed `application/vnd.ms-excel` with no `.csv`
extension, refused at the share door though a pick would take it. The
gate is as it was.

Leaves standing 0186's share that waits and is not said, and the 30-minute
claim window it can outlive.

Keeps the rule of
[0082](0082-one-shot-query-params-leave-the-url-once-consumed.md)
that a flag naming something to do once leaves the URL when it is read,
0165's one notice for one lost share, and 0186's wizard that listens to
its query params and drains one share at a time.

## Context

**The worker's redirect.** `public/share-target-sw.js` answers a share's
POST with a `303` to `/import/file?source=share`, and adds `&error=1` when
it could not read the POST or stash its files. Nothing else in the app
made an address with both parameters.

**The wizard's reading.** `ImportWizardComponent` listens to its query
params. With `source=share` it takes both flags off its URL, drains the
stash, and with `error=1` raises `import.shareLost` first (0165, 0186). It
still drains then, since an earlier share may be waiting.

**The guard.** `/import/file` stands behind `authGuard`. On a cold load the
session is still loading, and the guard holds the arrival and looks again
every 50 ms (`LOADING_CHECK_INTERVAL_MS`).

**The sign-in navigation.** `ShareIntakeService` watches the session, for
the share made while the app was closed or signed out. When a user id
appears, `navigateIfPending` counts the stash and, above zero, navigates to
`/import/file` with `source=share`. The count is one transaction on the
stash in IndexedDB, and on a cold load it usually answers while the
worker's redirect is still held at its guard. The new navigation then
replaces the arrival, and the address the wizard is given says nothing of
`error=1`.

So the notice was dropped where a share was lost and an earlier one was
waiting: the wizard opened on the earlier one and said nothing of the
other. With no share waiting the count is zero, nothing replaces the
arrival, and the notice was said.

0165 recorded this beside a gap it read from the code and did not drive,
and worded it as a navigation that passes no `queryParamsHandling`. 0186
closed the bullet beside it and restated this one. The list in #538 has
it first among its web lines. A control on the tree before the fix found
it on every load: of five full loads with a share waiting, none said the
notice (*What the browser runs found*).

**The spreadsheet type.** `shareRefusal` lets a file through by its type,
one of the five in `SHARED_FILE_ACCEPT_TYPES`, or by its name, one of the
six endings in `SHARED_FILE_ACCEPT_EXTENSIONS`. The dropzone also takes
`application/vnd.ms-excel` as a CSV's type, and the share door does not.
0186 recorded the difference, and #538 calls it *the one doable line of
the three refusals*.

**The deferred share.** While a run is under way, an import is being
written or the review holds rows, the wizard strips the flags and does not
drain, and says nothing. 0186 recorded it, and #538 lists it.

## Decision

### The navigation carries the flag of the arrival it replaces

After the count has answered above zero, `navigateIfPending` reads
`router.currentNavigation()?.extractedUrl.queryParamMap`. Where that holds
`source=share` and `error=1` it navigates to `/import/file` with both.
Otherwise it navigates with `source=share` alone, as before. Nothing else
changed: the method is still private, the wizard is as it was, and no
string was added.

**The arrival is told by its two parameters, not by its path.** Any
navigation on its way that holds both hands the flag on. Only the worker's
redirect makes such an address, and this navigation itself once it has
carried one. No case reads the path either way.

**Any other navigation hands on nothing.** The wizard's own strip of the
flags, a share's arrival that lost nothing, an address that says `error=1`
and is no share's, and no navigation at all each leave `source=share`
alone. So the notice is said once: the strip that follows the wizard's
reading carries nothing back.

**It is read from the navigation in flight, not the settled address.** The
settled address is still empty during a first navigation, which is the
load this is about, so a merge from it would carry nothing. On any other
page a merge would carry that page's parameters into the wizard.

**It is read after the count answers**, outside the sign-in effect's
tracking. The effect runs for a session, and not again for a navigation.

The iOS pipeline has no worker and makes no such address, so nothing is
carried there.

### The replacement takes the arrival's history entry

This follows from carrying both flags. On a cold load the replacing
navigation's address is now the document's own, so the router replaces the
document's history entry where it used to push a second one
(`isCurrentPathEqualTo`, read in `@angular/router` 22.2.7). Before, the
wizard's strip replaced only the pushed entry, and the entry that said
`error=1` stayed behind the wizard, one Back away. Now one entry is left,
and the strip replaces it.

Journey 224 read `history.length` grow by one a full load, the load's own
entry. The two entries before the fix are read from the router, not
driven: the control read no history.

### The spreadsheet type stays refused, by decision

A file typed `application/vnd.ms-excel` is refused at the share door for
its type, unless its name ends in `.csv` or another of the six accepted
endings. Nothing is added to `SHARED_FILE_ACCEPT_TYPES`.

- **No share pipeline delivers a CSV so typed without its extension.** The
  web manifest's share target accepts five types and one extension:
  `text/csv` and `.csv` among them, and not this type. So a CSV a platform
  gives the vendor type is offered to the app by its `.csv`, and the gate
  takes it by its `.csv`. The iOS Share Extension copies an attachment
  only where it conforms to one of four types, JPEG, an image, a PDF or
  comma-separated text, and writes the delivered file's own type and name
  beside it.
- **What does arrive so typed is a binary spreadsheet.** The type is the
  `.xls` file's own. The manifest lists neither the type nor `.xls`, and
  the extension's four types name no spreadsheet, so one reaches the gate
  only where a platform offers the target more widely than those lists
  say. The importer has a reader for an image, a PDF, a CSV and a backup,
  and sends everything else to the CSV reader (`ai-import.service.ts`),
  so a type let through here would hand that reader a binary file.

Both are read from `public/manifest.json`,
`ios/App/ShareExtension/ShareViewController.swift` and the importer. No
share was driven for it.

### A deferred share is left as it is

A share the busy guard defers is still stripped from the URL with nothing
said, as 0186 recorded. It is not taken up here, for four reasons.

- **It is an iOS case, with one narrow path on the web.** A web share
  reaches the app as a full load, from the worker's redirect, and the
  wizard that load builds holds no run and no rows. On iOS the app is
  already open, and a share comes in on its next activation, over whatever
  the wizard holds. The web path is the sign-in navigation on a reload. A
  wizard whose history entry holds a handed-over review reads it again on
  every construction, so a share already waiting at that reload is
  deferred where the stash's count answers after the wizard has landed
  and shown the review. A session changed from another tab is no path of
  its own: the page reloads. Read, not driven, and what would leave a
  share waiting at such a reload was not traced.
- **A sentence that says the share is waiting has to be true.** Today a
  plain visit to the upload step does not drain it. Only a navigation that
  carries the flag does. The honest fix is that drain first, and the
  sentence after it.
- **The claim window can break the sentence.** Every iOS share is
  ownerless, and one that waits past 30 minutes (`SHARE_CLAIM_WINDOW_MS`)
  is dropped unread.
- **Its proof needs the Share Extension driven on the simulator**, which
  no journey of [e2e.md](../e2e.md) has done.

### Where it is held

`src/app/core/services/share-intake.service.spec.ts`, 21 cases where it
held 17:

- *carries the lost flag of a share arrival it replaces while that arrival
  is still on its way*, over the Router stand-in, which gains the
  navigation signal the service now reads.
- *carries no lost flag when the navigation on its way is the wizard's own
  strip, or none is*, in four rows: the wizard's own strip, a share
  arrival that lost nothing, an address that says `error=1` and is no
  share's, and no navigation.
- Under a describe of its own, *ShareIntakeService over a real router*:
  *leaves the wizard's address with error=1 when the stash's count answers
  while the worker's redirect is still held at its guard*. The arrival is
  held at a guard the case keeps closed, the count answers and the session
  signs in, the arrival resolves false, and the address left when the
  guard opens is `/import/file?source=share&error=1`.
- *refuses a binary spreadsheet typed application/vnd.ms-excel for its
  type, with or without an .xls extension*, a pin over code that did not
  change. It also holds that a file so typed and named `.csv` is let
  through, by the extension and never the type.
- *navigates to the wizard when a signed-in session finds a stash* stands
  as it was: with no navigation on its way, `source=share` alone.

Before the fix the first and the third failed, 2 of 21, the third with
*Expected '/import/file?source=share' to be
'/import/file?source=share&error=1'*. The second and the fourth passed
before it, as pins of what must not change. They were proved guards by
mutation. With the carried flag dropped, the first and the third fail.
With the test for `error=1` dropped, the second fails on *a share arrival
that lost nothing*, and with the test for `source=share` dropped, on *an
address that says error=1 and is no share's*. With the type added to
`SHARED_FILE_ACCEPT_TYPES`, the fourth fails.

On the emulators, `import-wizard.smoke.spec.ts`: *says once that shared
files were lost when the sign-in navigation replaces the arrival that says
so, held at its guard until the stash's count has answered, and still lists
the earlier share*. The wizard stands on a route of the case's own, behind
a guard that holds whatever reaches it until the sign-in navigation has
been issued, and the stash's count is answered only once the arrival
stands at that guard. That is the order of a cold load, given by the case
and not found by it. The case reads four steps in order: the arrival at
the guard with both flags, the count answering one, the sign-in navigation
issued with both flags, and that navigation at the guard. Then the notice
raised once, one error notice on screen, the earlier share's row and the
selection, one drain, the address `/import/file` and the stash empty. With
`navigateIfPending` as it stood before the fix the case fails: the
navigation is issued with `source=share` alone, the notice is never raised,
and the count of error notices on screen reads *Expected 0 to be 1*. The
earlier share's row and the one drain hold either way.

What the carry rests on was held already. `src/app/share-target-sw.spec.ts`:
*pin: sends a share whose form cannot be read to the wizard with error=1*.
`import-wizard.component.spec.ts`: *says the share was lost when the
worker could not keep it*. On the emulators, in the file above: *says a
lost share and takes the worker's flags off the URL*, which stashes no
share and has no guard, and so never reaches the replacement; and *puts a
stashed share on the dropzone and in the selection, and names the ones the
gate refused*, which pins two drains for one arrival on a route with no
guard.

Journey 224 of [e2e.md](../e2e.md).

## What was rejected

- **`queryParamsHandling` on the navigation**, which is how 0165 and 0186
  worded the gap. It merges from the settled address. On the cold load in
  question no navigation has settled, and that address holds no
  parameters: the case over a real router reads `/` there while the
  arrival is held. From any other page it would bring that page's
  parameters into the wizard.
- **Not navigating while a share's arrival is on its way.** The arrival
  would then land with its own flags, and nothing would need carrying. It
  was turned down for the wizard's drains, which are counted by the
  navigations that reach it. On a route with no guard the arrival lands
  first and the sign-in navigation brings a second, which finds the stash
  emptied: *puts a stashed share on the dropzone and in the selection, and
  names the ones the gate refused* pins two drains there, and 0186 closed
  the returned flag on that second arrival reaching a listening wizard.
  Behind a guard the arrival is replaced before it lands, and the emulator
  case of *Where it is held* pins one. Carrying the flag adds no
  navigation and takes none away, so the first count is where it was. The
  other way was not built and no run counted its drains, so whether it
  would have moved either count is not known.
- **Taking `application/vnd.ms-excel` at the share door, and refusing
  `.xls` and `.xlsx` by their names.** Taking the type is #538's line, and
  the refusal by name is what it would then need. It admits a file no
  pipeline delivers as a CSV, and a binary spreadsheet whose name lost its
  extension would pass the guard by name and reach the CSV reader.

## Consequences

- A share lost beside an earlier one still waiting says so, once, and the
  earlier share is listed in the upload area.
- A share lost while signed out still brings no notice, and one lost
  behind the app lock beside an earlier share can still bring none
  (*Known gaps*).
- With a share waiting, a cold load of the worker's `error=1` address
  leaves one history entry: journey 224 read `history.length` grow by one
  a load. That it left two before is read from the router, not driven.
- A navigation that some later code sends with both parameters would hand
  the flag on too. Today the worker's redirect is the only one, beside
  this navigation's own.
- A spec that builds the real `ShareIntakeService` over a Router stand-in
  must give the stand-in `currentNavigation`, or `navigateIfPending`
  throws once a signed-in session finds a share waiting. None but this
  file's does today: the others stub the service or use a real router.
- `navigateIfPending`'s JSDoc names this record by its number.
- The share gate takes what it took.

## What the browser runs found

Two readings, both on 2026-12-26, on the emulators as the seeded account,
served from this branch's checkout with the bundle naming the demo project
alone. Neither was made in view. Each load followed the write of one
stash row as journey 109 writes it, a 64px PNG owned by the account, and
was a full load of `/import/file?source=share&error=1`, the address the
worker redirects to when it has lost a share. One load of the control cut
its write short, and has a row of its own below.

**The control, before the fix**, on the tree at `7d2c36e1`, whose
`navigateIfPending` was `origin/main`'s. The pane was shown, but the app's
window was out of view: a frame probe counted no animation frame in
403 ms, with timers on time. What is read is the page's text, the address,
the dropzone's rows and the stash. Each load waited up to 6 s on the
page's text for *couldn't be received*.

| Loads | The stash before | The notice | The address after | The dropzone | The stash after |
|---|---|---|---|---|---|
| Five | one row | none in 6 s | `/import/file` | the earlier share, listed | empty |
| One, made by accident | no row: the load cut the write | said, at 0.6 s | `/import/file` | no row | empty |

**None of the five loads with a share waiting said the notice.** The one
load with nothing waiting said it. The flag was lost only where the
sign-in navigation replaced the arrival. On one of the five the write's
own flag still read *writing* when the load was made; the row had landed,
and the dropzone listed it. The live announcer read empty on all six.

**Journey 224, after it**, on the tree at `c53d258c`, not in view either.
What is read is the snackbar's text, polled every 100 ms for up to 6 s,
the live announcer, the address, the dropzone's rows and the selection,
the stash and `history.length`.

| Loads | The stash before | The notice | The live announcer | The address after | The dropzone and the selection | The stash after |
|---|---|---|---|---|---|---|
| Five | one row | said | the same sentence | `/import/file` | the earlier share | empty |

**All five loads with a share waiting said the notice**, *The shared files
couldn't be received. Share them again to import them.*, where the control
read none of five. On the first load it stood at the first poll, in one
snackbar; how many snackbars the other four showed was not noted. Each
load listed the share stashed before it, in the dropzone and in the
selection, and left both flags off the address and the stash empty.

`history.length` read 22 before the first load and 23, 24, 25, 26 and 27
after the five: one entry a full load, the load's own. The replacing
navigation and the wizard's strip added none.

A load of `/import/file` after the five said nothing in 4 s: no snackbar,
the live announcer empty, no row in the dropzone and the stash empty.

Not read: the notice in Japanese or Traditional Chinese; the worker's own
POST and its redirect, since each stash row is written from the page; a
load behind the app lock or signed out; `history.length` before the fix;
and anything in view.

## Departures from the issue

- **The spreadsheet line is closed with no change.** #538 calls it the one
  doable line of the three refusals. Read against the manifest and the
  extension, the file it describes is not delivered, and the file that is
  typed so should be refused.
- **The deferred share is not taken.** #538 lists it beside the dropped
  flag as web, small and shown on the real page. By the reading above it
  arises on iOS, and on the web only on a reload over a held review.
- **One thing #538 does not ask for**: the arrival's history entry is
  replaced.

## Known gaps

- **A share lost while signed out brings no notice.** The guard sends the
  arrival to `/login` and keeps no address. After sign-in the session is
  sent to the wizard for an earlier share with `source=share` alone, and
  with none waiting it is not sent there at all.
  *Closed by
  [0321](0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md):
  the guard notes the lost share as it turns the arrival away, and the first
  page after the sign-in says it.*
- **A share lost behind the app lock, beside an earlier share, can bring
  none.** The guard remembers the address whole and sends the reader to
  `/lock`. Where that redirect is made before the stash's count answers,
  no share's arrival is on its way to read, the sign-in navigation carries
  `source=share` alone, and the guard remembers that address in the place
  of the first. Where the count answers first, the flag is carried and
  remembered. The lock makes a redirect of its own when it engages, beside
  the guard's, so the arrival's held guard can still look after it. A look
  that comes after the sign-in navigation has been turned back to `/lock`
  remembers the arrival's address whole in its place, and the flag is
  back. Read, not driven, and the order of the lock's redirect, the held
  guard's look and the count was not measured.
  *Closed by
  [0321](0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md):
  the note does not depend on which navigation wins, and a case over the real
  guards and lock holds each order.*
- **Behind the lock with no share waiting, the flag is kept.** The guard
  remembers the address whole and the unlock replays it. Read, not driven,
  and held by no case.
  *Closed by
  [0321](0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md):
  a case holds it, and journey 256 drove it.*
- **A share that waits is not said**, as 0186 recorded: one the busy guard
  defers, which on iOS can outlive the 30-minute claim window and be
  dropped unread.
  *Closed by
  [0321](0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md),
  which also replaces* A deferred share is left as it is, *above.*
- **The path of the arrival is not read**, and no case pins it either way.
- **The case over a real router holds a stand-in guard and a stub page**,
  not `authGuard` and the wizard. It shows that the replacement is not
  taken for a duplicate of the arrival it replaces, and that the address
  keeps its flag.
- **The emulator case is given its order.** Its guard is the case's own,
  not `authGuard`, and the stash's count is held back until the arrival
  stands at that guard. No service worker runs in it, no load is cold, the
  stash row is written by hand and the session is the suite's stand-in. It
  shows that, given that order, the flag is carried and the notice is said
  once. That the order occurs on a cold load is what the control and
  journey 224 read, on five loads each.
- **The two history entries before the fix are read from the router's
  code**, in one version, and were not counted. Journey 224 counted one a
  load after it, and no case counts the entries.
- **Neither browser reading was made in view.**
- **Journey 224 wrote the stash from the page**, as journey 109 does. The
  worker's POST and its redirect were not driven, and the notice was read
  in English only.
- **Whether the notice is heard was not read.** Journey 224 read the
  sentence in the live announcer on each of its five loads. The control
  read the announcer empty on every load, the one that showed the notice
  among them, and records no reason. No screen reader was run.
- **The spreadsheet decision rests on a reading of the manifest and the
  extension.** The share target's POST and the iOS extension are driven by
  no journey, as 0186 recorded, so what a platform hands over under that
  type was not seen.
- **The two gates still differ.** A pick takes `application/vnd.ms-excel`
  as a CSV's type, whatever the file's name.
