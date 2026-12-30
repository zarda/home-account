# Share-sheet import

Sharing a receipt image, PDF, or CSV from another app lands it on the import
wizard's upload area, with its row and its preview, ready for the normal
review flow; a shared file the app will not take is named there instead.
There are two pipelines — one per platform — and both end at the same place:
the dropzone's own list, through the dropzone's own gate, exactly as if the
file had been dropped on it
(see [ADR 0019](ADR/0019-share-intake-lands-through-a-stash.md) and
[ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).

## Web (installed PWA)

1. `public/manifest.json` declares a `share_target`: a `POST` of
   `multipart/form-data` to `/share-target`, accepting the dropzone's types
   (png/jpeg/webp, PDF, CSV).
2. **`public/share-target-sw.js` catches that POST.** Firebase Hosting
   rewrites apply only to GET/HEAD, so without a service worker the share
   would 404 before the app loads. This is the first — and only — service
   worker the app registers, and it has two jobs and no more:
   - It handles `POST /share-target`, and it raises the app's reminders:
     `ReminderService` calls this registration's `showNotification` once its
     worker is active, because Android Chrome and Firefox refuse the page's
     `Notification` constructor and a second worker registered at the same
     scope would replace this one
     ([ADR 0104](ADR/0104-a-web-reminder-is-raised-through-the-worker-the-app-already-registers.md)).
     Its `notificationclick` handler reads the route the reminder carries in
     `data.route`, admitting it only through a copy of the app's
     `safeAppRoute` and falling back to `/`. It focuses the first open tab
     and posts it `{ type: 'notification-route', route }`, which the page's
     `NotificationTapService` opens with the router; with no open tab, or
     when `focus()` is refused, it opens a new one at the route
     ([reminders.md](reminders.md#where-a-tap-lands),
     [ADR 0167](ADR/0167-a-notification-carries-its-route-and-a-tap-lands-on-it-and-the-recap-nudge-needs-a-week-with-news.md)).
     It never navigates an open tab itself, which would reload the app.
   - Every other fetch passes through untouched; there is no caching and no
     offline shell. The build emits no other worker. The Angular `ngsw` one
     was built for production and never registered, and registering it at
     `/` would have replaced this one, so it is gone
     ([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)).
     So is the hand-written caching worker that once sat dead in `src/`
     ([ADR 0105](ADR/0105-the-cache-size-card-is-removed-and-the-dead-worker-with-it.md)).
   - It has no `sync` handler, and the app registers no sync tag. The
     offline queue drains on the browser's `online` event while *Auto-sync
     when online* is on, as that switch is turned on with receipts waiting,
     and on **Sync Now**, never on a worker wake-up
     ([receipt-import.md](receipt-import.md#offline-capture-and-the-queue)).
3. The worker stashes the files into IndexedDB (`homeaccount-share-intake` /
   `pending` — schema duplicated in `ShareStashStore`, which the worker
   cannot import; the two must ship together, since a worker pinned at an
   older version than the database cannot open it) and answers with a `303`
   redirect to `/import/file?source=share`. When it could not read the
   POST or stash its files, it adds `&error=1`. Each row is stamped with the
   signed-in account, read from the `session` store the app publishes on
   every auth change; with nobody signed in the row is written ownerless.
4. The wizard, arriving with `?source=share`, drains the stash through
   `ShareIntakeService.consumeAll()`, which clears it and hands back the
   files the share gate accepts and the ones it refuses, each with its
   reason. `shareRefusal` asks, in order: larger than
   `IMPORT_FILE_MAX_BYTES` (10 MB); a JSON backup, by its type or its
   extension; neither an accepted type nor an accepted extension; no bytes.
   Size before type is the dropzone's own order, so a file both gates
   refuse gets the reason the dropzone would give. A share past the claim
   window (below) is in neither list and only counted.
   - **The accepted files land on the upload area.** The dropzone's
     `adopt()` puts each through the same gate, row, preview and banner as
     its own pick, takes a file already listed, or repeated in the batch,
     once, and emits nothing. The wizard then writes its selection from the
     dropzone's whole list, so a later pick or remove keeps the shared file,
     and a file picked while the stash was read stays.
   - **Two files of one name each keep their own row and preview**, as two
     photos from an iPhone, both `image.jpg`, must. The dropzone keys its
     rows and previews by the file, and the wizard its tiles by the
     preview's URL, never by a name. `npm run lint` fails a template `@for`
     that tracks by `.name`, and one that tracks by `.preview`, a key read
     from a photo's bytes that two picks of one picture share, as the
     transaction form's queued photos once were; `lint-guards:check` holds
     that rule with fixtures of its own
     ([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md),
     [ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).
   - **The refused are named in the dropzone's own alert**, one sentence a
     file, after any refusal the user's own pick left standing there:
     *{name} is larger than the 10 MB limit*, *{name} is a backup: pick it
     here to import it*, *{name} is not a supported file type* and *{name}
     is empty*. A backup has a sentence of its own, sending the reader to
     the upload area, which takes one: *not a supported file type* would
     give the wrong reason.
   - The wizard's dropzone reads the same constant, so a file is held to
     one ceiling whichever way it arrives. It bounds the original. A receipt
     photo's stored copy has its own 2 MB ceiling, `MAX_RECEIPT_BYTES`, met
     by compression on upload and mirrored in `storage.rules`
     ([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md)).
5. **The wizard takes both flags off its URL as it reads them**, so a
   reload or Back does not enter the share path again. Its own
   `stripShareParams` navigates with `replaceUrl`, keeping every other
   param, in the shape
   [ADR 0082](ADR/0082-one-shot-query-params-leave-the-url-once-consumed.md)
   gave the transactions page. It listens to its query params rather than
   reading them once: on iOS a share made while the wizard is open
   navigates to the same route with new params, and the router reuses the
   wizard.
   - **Every turn at the source goes through one queue**: an arrival with
     the flag, a plain visit's one turn, and a deferred share's. They run
     one at a time, so a queued one reads the stash the one before it
     emptied, and one that throws is handed to the `ErrorHandler`, so the
     next still runs. The plain visit's finds a share left by an earlier
     page without a flag. Nobody promised it a share, so a source it cannot
     read is not called lost. A visit that opens on a handed-over review
     takes no turn unless a lost share is noted.
   - With `error=1` it says the share was lost (`import.shareLost`: *The
     shared files couldn't be received. Share them again to import them.*)
     and still drains the stash, since an earlier share may be waiting. The
     loss is noted as it arrives ([below](#a-lost-share-is-said-once)) and
     said as the turn ends, in one notice with a waiting or an expired
     share's sentence where the turn has one. A source that has not answered
     in 4 s (`LOST_SHARE_WAIT_MS`) has the loss said alone.
   - A stash that a flagged arrival or a deferred share cannot read raises
     the same notice, and a visit that has already said it does not say it
     twice
     ([ADR 0165](ADR/0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md)).
   - A file the gate refused is not a lost share: it arrived, and the
     upload area's alert names it. The lost-share notice is for a share
     that never did, and no snackbar repeats a refusal.
   - **While a run is under way, an import is being written or the review
     holds rows, a share waits**: a change of selection empties the rows, so
     a drain would reset the run. The wizard strips the flags, leaves the
     share where it was staged (the web stash is not consumed, the iOS
     folder not completed), stops its claim window
     ([below](#who-a-stashed-share-belongs-to)) and says once *A shared file
     is waiting. It will be added after this import.*, or how many where
     several wait, *3 shared files are waiting. They will be added after this
     import.* (`import.shareWaiting`). iOS offers the same share again at every
     activation, and the notice is raised again only when more wait. A share
     the count finds expired is said in the same notice, after the waiting
     ones, or alone where nothing else is to be said.
   - **The share is taken when nothing holds it off.** On the open wizard
     that is at the upload step: after a re-pick, which it joins, or once
     the reader has left the card of a run that failed or found nothing. A
     further share that arrives with its flag over such a card does not wait
     for that, as below. When the wizard closes with a share still waiting,
     `ngOnDestroy` waits for the navigation that closed it to end and
     `openIfPending()` opens a fresh wizard on it. That is so after an
     import, confirmed or refused, and however else the reader leaves, so
     after an import Transactions is seen in passing. The one exception is a
     notice's **View**, which ends on Transactions with a row to open
     (`?tx=`): the wizard opens once the reader leaves `/transactions`, since
     opened at once it would take the page away while it still reads the row
     ([ADR 0321](ADR/0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md)).
   - While the stash is read, **Process with AI** waits, as it does on a
     run: the guard above is read before the stash answers, so a run
     started then would read a selection the drain is about to change, and
     the drain would empty the rows the run had appended. The error card's
     **Try again** waits too: pressed then, it would clear the error and
     start nothing, and the card would claim nothing was found.
   - A share drained while a run's own card stands (an error, photos queued
     for later, nothing found) sends the stepper back to the upload step,
     where the file or its refusal is, so neither a card's **Done** nor the
     error card's **Go to settings** leaves the wizard over a share nobody
     saw.

## Who a stashed share belongs to

The stash is one device-global database, so every read is scoped to the
session (ADR 0039, mirroring the offline queue's #164 fix): a row stamped
with another account's uid is invisible — it stays put for its owner — and
`consume()` deletes exactly the rows it returned. **An ownerless share is
claimable by the next session to sign in only while it is fresher than 30
minutes** (`SHARE_CLAIM_WINDOW_MS`); past that it is deleted unconsumed.
Ownerless rows are a fact of both pipelines, not an error: the service
worker and the iOS extension cannot see auth state, so a share made while
signed out (web) and every iOS share arrives without an owner. The window
keeps the ordinary share-then-sign-in flow working while bounding what a
shared device can disclose.

**The window stops while a review holds the share.** As the wizard defers
one, `holdPending()` has the stash store note the account and the time
(`holdClaimWindow`), and until the hold ends both pipelines measure a
share's age to that time (`claimClock`). A share inside the window then is
still claimable however long the review takes; one already past it is not
brought back. A drain that has read the source ends the hold, as does a
count that finds nothing waiting, a sign-out or another account. It is held
in memory only: closed and opened again, the app goes by the window itself.
The window guards against another account claiming the file, and a session
signed in the whole time is not one
([ADR 0321](ADR/0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md)).

**An expired share is said once, without its name**, which may be another
account's to read: *A shared file waited too long and wasn't taken. Share it
again to import it.*, or how many where there are several, *3 shared files
waited too long and weren't taken. Share them again to import them.*
(`import.shareExpired`). Both pipelines count what they let go, and
`takeExpired()` hands the count to one caller. The iOS files past the window
are completed as they are counted, beside one that waits too. The wizard says
it at the end of its turn, after the lost and the waiting ones. Where nothing
else waits no wizard is opened, and `ShareIntakeService` says it on the page
the reader is on, or on the first page past the sign-in and the lock.

**Nothing is read or deleted without a session.** Counting deletes what is
expired, and at the sign-in there is nobody to tell, so `navigateIfPending`
returns first where nobody is signed in and the sign-in asks again. A read
whose session ends before it answers deletes, hands over and counts nothing;
a web stash that has already given its files up is the exception (Known
gaps).

A share can arrive while nobody is signed in — the wizard route is
auth-guarded, so `ShareIntakeService` also watches the session: whenever a
user signs in (or the app starts signed in) with a visible stash, it
navigates to the wizard. Where the wizard is already the page shown, that
navigation takes its own history entry, so one Back leaves it however many
shares arrived, unless a Back is already on its way out. Within the claim
window nothing is lost in between; the account-deletion cascade's
`shareStash` step erases the whole stash, both pipelines, as device-scoped
cleanup.

**That navigation carries a lost share's flag.** On a cold load the route's
guard holds the worker's redirect while the session loads, looking again
every 50 ms, and the stash's count, taken once a user is there, usually
answers while it is still held. So the navigation replaces the redirect
before the wizard has read it. Once the count has answered above
zero, `navigateIfPending` reads the navigation still on its way
(`router.currentNavigation()`): where its address holds `source=share` and
`error=1`, it goes to the wizard with both, and the wizard says the share was
lost and lists the earlier one. Any other navigation on its way, the wizard's
own strip of the flags among them, hands on nothing, so the notice is said
once. The settled address is not merged from, since it is still empty during
a first navigation. The iOS pipeline has no worker and makes no such address,
so nothing is carried there
([ADR 0289](ADR/0289-a-lost-shares-flag-outlives-the-sign-in-navigation.md)).
The wizard then takes the place of the address that said `error=1` in the
browser's history, so Back does not say it again.
Where the count answers late, after the wizard has drained the stash and
stripped its URL, the wizard strips the flag again and drains the emptied
stash
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).

### A lost share is said once

An arrival with `error=1` can be turned away before the wizard reads it, by
the sign-in or the app lock. The fact is kept rather than the address:
`homeaccount_share_lost` in `sessionStorage`
(`core/utils/lost-share.utils.ts`), whose value is the uid signed in as the
share was lost, or empty for nobody.

- **Written** by `authGuard` as it turns the arrival away, by
  `AppLockService` where the lock's own redirect overtakes the arrival, and
  by the wizard as it strips the flags, so that a reload still says it. It
  lasts through a sign-in that reloads the page and ends with the tab.
- **Said** by the first page past the sign-in and the lock (`onLanding`), or
  by the wizard where that is the page, and cleared as it is said.
- **Kept out of the history.** For such an arrival, and until the note has
  been said, `/login` and `/lock` replace the entry they cover, so Back never
  finds `error=1`. Any other turn-away pushes as it did
  ([app-lock.md](app-lock.md#relocking-and-a-tap-that-races-it)).
- **Never said to another account.** A sign-out or a change of account drops
  it with the expired count. A switch in another tab reloads this one, so a
  note that names another account is dropped as a session starts and at each
  landing too. A note with no owner is said to whoever signs in next in that
  tab ([ADR 0321](ADR/0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md)).

## iOS (Share Extension)

WKWebView has no service workers, so iOS gets a native pipeline:

1. The **ShareExtension** target (`ios/App/ShareExtension/`) appears in the
   system share sheet for images and files (up to 10). It copies each
   accepted attachment into the App Group container
   (`group.com.homeaccount.app/SharedImports/`) as a `<uuid>.payload` blob
   plus a `<uuid>.json` sidecar (`{name, mimeType, payload, receivedAt}`),
   shows "Saved — open Home Account", and dismisses. The MIME type is the
   **delivered file's concrete type** — the matched accepted type is
   abstract (`public.image` declares no MIME at all), which is how every
   shared photo once arrived as `application/octet-stream`. `.jpeg` leads
   the accepted types so the provider transcodes what it can: an iPhone
   camera HEIC arrives as JPEG.
   The host app is **not** auto-opened: the responder-chain `openURL`
   workaround is private-API-adjacent and an App Review risk, so the
   handoff is passive.
2. **`ShareIntakePlugin`** (`ios/App/App/Plugins/ShareIntakePlugin.swift`,
   registered manually in `MainViewController.capacitorDidLoad` like every
   app-target plugin) counts the folder and emits `pendingSharesChanged`
   on every app activation — the first moment a share made in another app
   can be noticed. Consumption is two-step: `consumePendingShares` hands
   the files over **without deleting**, and the web layer names what it is
   done with to `completePendingShares` — so a share nobody may claim yet
   is not destroyed on the way past, and a failed handoff re-offers the
   same files next activation instead of losing them.
3. `ShareIntakeService` listens, navigates to the wizard, and
   `consumeAll()` decodes the base64 payloads back into `File`s — claiming
   only shares inside the 30-minute window above (iOS shares are always
   ownerless; the extension runs in another process and cannot see the
   session) — and sorts them through the same gate. Same upload area, same
   refusals named in its alert, same review flow.
4. The container can list its files but not their ages, so counting what
   waits reads them, whole. The answer is kept while the number of files and
   the claim clock stand, so during a review a further activation reads none.
   A container of nothing but expired files is completed as it is counted
   and said, with no wizard opened. One that can be listed and not read
   opens the wizard, which says the share was lost.

The App Group id, folder name, and sidecar shape are duplicated between the
two Swift files — the extension and the app share no code. Change them
together.

## Verifying changes

The stash store, the intake service, and the wizard handoff are unit-tested
(`share-stash.store.spec.ts` runs against the browser's real IndexedDB).
The handoff to the upload area is driven through the wizard's rendering
describe with the real dropzone (*a shared file, on the zone*, in
`import-wizard.component.spec.ts`). `import-wizard.smoke.spec.ts` drains a
real IndexedDB stash through the real router: one case puts a stashed share
on the dropzone and in the selection and names the ones the gate refused,
and the next drains a second share into the wizard already open, beside the
first. Journey 109 in [e2e.md](e2e.md) drives the same in a browser, from a
stash written in the worker's row shape.
A share that waits is held in the wizard's spec, and on the emulators by
*says a share stashed during a held review waits, and lands it in the upload
area once the review is* confirmed, refused and left. The hold is held in
`share-stash.store.spec.ts` (*the claim window, held while a review holds the
share*), and the iOS count and the expired share in
`share-intake.service.spec.ts`, over a stand-in plugin. Journeys 254 and 255
drive a waiting and an expired share, and 256 a share lost at the sign-in and
behind the lock, each in a hidden pane.
The lost share's flag is held in `share-intake.service.spec.ts` (*carries the
lost flag of a share arrival it replaces while that arrival is still on its
way*, and over a real router with the redirect held at its guard), and on the
emulators by *says once that shared files were lost when the sign-in
navigation replaces the arrival that says so, held at its guard until the
stash's count has answered, and still lists the earlier share*. Journey 224
loads the worker's `error=1` address in a browser five times with an earlier
share waiting; each load said the notice, where none of five did before the
flag was carried. Neither reading was made in view. The note is held over the
real guards, lock and router in the same spec (*ShareIntakeService after a
lost share was turned away, over the real guards, lock and router*), and on
the emulators by *says a share lost while signed out once, on the first page
after the sign-in, and not again on a move or Back*
(`routes-arrival.smoke.spec.ts`).
The Swift half — the extension's sidecar writer, the App Group store behind
the plugin, and the OCR data-URL strip — is covered by
`npm run test:ios` (`ios/App/AppTests/ShareSeamsTests.swift`, run in the
iOS Simulator; local only, CI never builds iOS — see ADR 0040).
**The service worker's POST path is tested only in part.**
`share-target-sw.spec.ts` runs the real worker script against a fake `self`:
it pins that a share whose form cannot be read is sent to the wizard with
`error=1`, and that a request to an analytics host, by GET or POST, is left
to the network. The stash into IndexedDB and the redirect on a good share
are not covered — Karma cannot install a share target — so after touching
them, verify by hand:

1. `npm run build:prod`, serve `dist/home-account/browser` over HTTPS or
   localhost, and install the PWA in Chrome.
2. Share an image to "Home Account" from another app (or use Chrome's
   share-target testing in devtools).
3. The browser opens `/import/file?source=share`, the upload area lists the
   file with its row and preview, **Process with AI** is enabled, and the
   address settles on `/import/file`.
4. Share an empty CSV, and the upload area's alert says *{name} is empty*,
   with no row for it.

For iOS: build in Xcode, share a photo from Photos to Home Account, open
the app, and the upload area should list the file with its preview; share
a second photo with the wizard still open, switch back, and it should join
the list. Share a third with a review on screen: a notice should say it
is waiting, and it should be listed once the review is imported or left. **After any local Xcode build, revert `ios/App/App/Info.plist`**
— a build phase injects the gitignored Google client id into it.

## Known gaps

- The worker's POST handling is covered only where the share's form cannot
  be read (`error=1`) and where an analytics beacon is left to the network;
  the stash and the redirect on a good share are verified by hand (and kept
  minimal for exactly that reason). The extension's sidecar writer and the
  plugin's store are XCTested (`npm run test:ios`), but nothing enforces
  that suite — CI never builds iOS — and the provider loop ahead of the
  writer is still manual-only. No browser journey drives the POST or the
  iOS extension and plugin lane either: journeys 109, 224, 254 and 255 write
  the stash in the worker's row shape and drive everything after it. A real
  iOS share waiting, held or expired has been run on no device or simulator
  ([ADR 0321](ADR/0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md)).
- Android native share intents are out of scope; the installed PWA's
  `share_target` covers Android Chrome.
- The extension accepts what the share sheet offers as images/files; the
  size and type gate (`IMPORT_FILE_MAX_BYTES`, 10 MB) is applied at
  consumption, not in the extension. A raw HEIC shared from the Files app
  (no JPEG representation requested) is stashed as `image/heic`, refused at
  that gate for its type, named in the upload area's alert, and completed —
  only Photos-style shares transcode, and neither gate takes HEIC.
- The share gate is stricter than the dropzone. A backup is refused at the
  share door by design, and its sentence sends the reader to pick it in the
  upload area. A file typed `application/vnd.ms-excel` with none of the
  accepted extensions is refused there too, for its type, though a pick would
  take it as a CSV. That is by decision: neither pipeline delivers a CSV so
  typed without its `.csv`, since the manifest accepts `text/csv` and `.csv`
  and the extension takes only an attachment that is an image, a PDF or
  comma-separated text. What is typed so is a binary `.xls`, which the
  importer would hand to its CSV reader. `share-intake.service.spec.ts`
  pins it: *refuses a binary spreadsheet typed application/vnd.ms-excel for
  its type, with or without an .xls extension*. The rest is read from the
  manifest, the extension and the importer; no share was driven for it
  ([ADR 0289](ADR/0289-a-lost-shares-flag-outlives-the-sign-in-navigation.md)).
- A share drained while the wizard is leaving is consumed and not
  imported: the dropzone takes nothing once it is destroyed, and the stash
  is already cleared. A plain visit's turn and a deferred share's can meet
  this as well as an arrival's. What the drain has to say, a lost or an
  expired share, is said on the next page. Web files are lost the same way
  where the session ends just after the stash gave them up; the iOS
  container keeps its own.
- The count of expired shares is in memory, and the files are deleted as they
  are counted. An app killed, or a tab reloaded, on the lock screen says
  nothing of them afterwards.
- An expired share found where no turn follows, by a drain whose wizard had
  closed or beside a handed-over review with nothing else arriving, is said on
  the next page the reader lands on.
- The worker and the stash schema are version-locked: a stale cached
  worker still pinned at v1 cannot open the v2 database, and that share is
  lost. The worker redirects with `error=1`, and the wizard says the share
  was lost and asks for it again; the files themselves cannot be recovered.
  The window lasts until the browser re-fetches the worker, roughly one
  navigation.
- A browser that refuses `sessionStorage` keeps no note, so a share lost at
  the sign-in or the lock is unsaid there. A note with no owner has no time
  limit: it is said to whoever signs in next in that tab.
- A source that answers just after the 4 s raises its own sentence over the
  lost one said alone. Read from the code, not driven.
- Nobody has listened to the three notices with a screen reader, and the
  Japanese and Traditional Chinese sentences await a native reader
  ([ADR 0321](ADR/0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md)).
