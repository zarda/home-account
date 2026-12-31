# The session, and what may be written on its behalf

Firebase owns the session; this app owns a profile document that hangs off it.
Those are two different things with two different lifetimes, and most of what
is subtle here comes from the gap between them — a Firebase session can be
valid while the profile read fails, and a profile read can come back after the
session it belonged to has ended.

The decision behind the identity rule below is
[ADR 0052](ADR/0052-a-profile-read-may-only-write-to-the-session-that-started-it.md).
The one behind reloading a page on an account change it did not start, and
behind where the web keeps the session, is
[ADR 0163](ADR/0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md).

## Three signals, three different claims

`AuthService` publishes the session as signals, and they do not all mean the
same thing or change at the same time.

| Signal | Means | Written by |
|---|---|---|
| `firebaseUser` | the session the auth-state listener last installed; once the page has asked to reload, it stops moving | the listener, and only the listener |
| `currentUser` | the profile the app is running on — stored, or an in-memory fallback | the listener, the retry effect, and the profile writers |
| `profileDegraded` | that profile is the fallback, not the stored document | the listener and the retry effect |

`isAuthenticated` is `!!currentUser()`, and it is what the guards read.
`userId` comes from the same place, and it is what every account-scoped
service keys its caches on. Both are therefore downstream of `currentUser`
rather than of the Firebase session — which is exactly why writing the wrong
thing into `currentUser` is not a cosmetic bug.

**None of these is the live session.** The SDK's own `auth.currentUser` is,
and it leads all three: it is nulled before `firebaseSignOut` resolves and
before the listener is notified. That ordering is the whole basis of the
identity rule below.

## The listener

`setupAuthStateListener` registers one `onAuthStateChanged` callback. It
first asks whether it has been handed an account change this page did not
start ([below](#an-account-change-this-page-did-not-start)); if so, the page
reloads and the callback returns having written nothing. Otherwise it takes
three branches. With a user, it reads the profile document and installs it,
clearing `profileDegraded`. If that read throws, it installs a fallback
profile built from the Firebase user and raises `profileDegraded` with a
notification. With no user, it clears both. Every branch it runs ends by
settling `isLoading`, which `waitForAuthLoading` in the route guards waits on
for up to ten seconds. The one early return never strands the flag: a first
delivery never takes it, and the first delivery's own callback is the one
that settles `isLoading`, even when a change overtakes its profile read. The
listener is released when the injector that registered it is destroyed, as
[ADR 0089](ADR/0089-the-auth-listener-dies-with-the-injector-that-registered-it.md) records.

## An account change this page did not start

Every tab of an origin shares one stored session. When another tab signs in,
signs out or moves to another account, the SDK hands that change to this
page's listener like a change of its own, straight from one account to the
next when the other tab moved that way. Nothing on the page would follow it:
the per-account services reset only on the signed-out edge
([ADR 0009](ADR/0009-shared-state-publishing-and-lifecycle.md)), the
listeners a page holds itself never reset at all, and the guards only run on
a navigation. So **once the listener has delivered its first state, a page
reloads on any account change it did not start**:

| Change | Where the reloaded page lands |
|---|---|
| another account (A→B) | the address it was on, as B |
| a sign-out from elsewhere (A→null) | `/login`, through `authGuard` |
| a sign-in from elsewhere (null→B) | the dashboard, through `publicGuard` |

A real switch in another tab usually reloads this one twice, because the
other tab signs out before its sign-in screen will open: to `/login` at the
sign-out, then onto B's dashboard at the sign-in.

**What never reloads:** the page's own sign-in (the popup on the web, the
plugin's credential on a device), its own sign-out and its own account
deletion; the first state the listener is handed; and the same uid arriving
again, which only the registration's first emit can do, repeating a change
that landed before it.

**The baseline is private.** `reloadsForForeignChange` compares the incoming
uid with `deliveredUid`, the last uid the listener was handed, undefined until
the first delivery. Not with the `firebaseUser` signal, which specs write by
hand and which stops moving once a reload has been asked for, and not with
`isLoading`, which stays true across the first callback's read.

**The page's own changes are marked.** `ownAccountChange` counts the page's
SDK calls that move its account while they are in flight, around the SDK call
alone: `signInWithPopup`, `signInWithCredential`, `firebaseSignOut` and
`deleteUser`. Each of them hands its change to the listener before its own
promise settles, so the marker is up when the listener asks; one that fails
never reaches the listener, and a deletion the SDK refuses because the
session is no longer valid signs out first, still under the marker. A count
rather than a flag, so two sign-outs in flight cannot lower it for each
other. `reauthenticate` is not marked: it cannot move the session to another
account, and a session the SDK finds no longer valid there is ended by the
SDK, which reloads the page to `/login` before anything has been deleted. A
new SDK call that signs in, signs out or deletes the account goes through
`ownAccountChange`, or the page will reload on its own change.

**Once, and nothing after.** The page asks to reload at most once. From then
on every delivery is refused: no `firebaseUser` write, no profile read for the
incoming account, no `lastLoginAt` bump aimed at it. The signals stay as
they stood, naming the account the page is leaving, or nobody, until it
unloads.

**Never on a device.** `PAGE_RELOAD` (`core/services/page-reload.ts`) is null
there. A native app has no other tabs, so its only change from elsewhere is
the SDK ending a session, on a disabled account or a revoked or expired
token, and that runs the null branch as before, so `ReminderService` still
sees the account leave and cancels its OS-booked reminders.

**Specs provide the reload.** A real reload aborts a whole Karma run, so every
TestBed that builds the real `AuthService` provides a `PAGE_RELOAD` double
([testing.md](testing.md#a-real-reload-aborts-the-whole-run)).

### Where the web keeps the session

`appAuthFactory` (`app.config.ts`) keeps the web's session in local storage,
with IndexedDB second: `[browserLocalPersistence, indexedDBLocalPersistence]`,
and the popup resolver passed by hand, since `initializeAuth` adds none. The
order is about timing. Another tab's change reaches this one by a storage
event, the channel Firestore's multi-tab cache uses to report the refusals
that change causes, so the page hears it is leaving the account ahead of
them. IndexedDB raises no event and is polled every 800 ms, and with the
session there a sign-out from another tab put three `[GlobalErrorHandler]`
refusals, and the *Error* snackbar, on the departing page about 550 ms before
its reload; with local storage first the same sign-out logged none. IndexedDB
stays in the list because the SDK carries a session it finds there into local
storage and removes the IndexedDB key, so the first load of this build keeps
whoever was signed in. The device keeps local storage alone, as it always
has.

The browser check is [e2e.md](e2e.md)'s journey 80: two tabs of one origin
on `/transactions`, another tab's swap, sign-out and sign-in, and nothing
reported on the way out.

## The degraded profile

**A failed profile read is not "not signed in."** Nulling the user on a read
failure bounced a valid Firebase session to the login page with no message and
no retry, so the listener keeps the session and runs on an in-memory profile
instead: the same shape a new account would get, built from the Firebase user,
and **never written to Firestore**. The create path only ever runs after a
successful read reported the document absent, so a transient failure cannot
overwrite a real profile with defaults.

`profileDegraded` says the session is in that state, and `auth.profileLoadDegraded`
is the string the user sees.

Two readers wait on this rather than pressing ahead against the fallback.
The home-screen widget's signed-out effect gates on `isLoading`, and
`publish()` writes nothing while there is no user, so a cold start with no
user yet never overwrites a signed-in account's last figures with a
signed-out state. Closed-month snapshot generation
([docs/insights.md](insights.md)) gates on both `isLoading` and
`profileDegraded`: a boot running on the fallback profile cannot read its
own snapshots, so it defers rather than writing something the rules will
only refuse — see
[ADR 0137](ADR/0137-a-closed-month-is-generated-only-against-a-loaded-profile-and-the-servers-own-list.md).

Three things read `profileDegraded` itself: onboarding
([ADR 0072](ADR/0072-onboarding-runs-once-and-never-against-a-fallback-profile.md)),
closed-month generation, and `AppLockService.canEngage()`. The first two
wait for the real profile; the lock does not wait, it fails closed. The
fallback never names a lock, so
`canEngage()` treats a degraded profile as asking for one wherever this
device holds the account's PIN, and the real profile settles it when the
retry brings it in
([docs/app-lock.md](app-lock.md#a-profile-that-could-not-be-read),
[ADR 0184](ADR/0184-the-lock-fails-closed-while-the-profile-is-unknown.md)).

## The retry

`setupProfileRetryEffect` re-reads the profile when connectivity returns.
It is event-driven rather than counted: `PwaService` already probes
reachability, and a failed re-read is harmless because the session simply
stays on the fallback until the next flip.

`profileRetryInFlight` is a plain boolean rather than a signal, deliberately —
as a signal it would become a dependency of the effect that sets it.

`retryArm` beside it is the opposite choice for the opposite reason: a counter
the effect reads at the top, precisely so that bumping it re-runs the effect.
Exactly one event bumps it — a read whose answer was abandoned because the
session that started it had been replaced. Nothing else covers that case: the
in-flight flag is held for as long as the old read is out, so the effect
returns early for the new session, and dropping the flag re-runs nothing by
itself.

**A read that failed never bumps it.** Whatever refused it is usually still
refusing on the next pass, so re-arming on a failure would loop the effect
against something that is not going away. Waiting for the next connectivity
flip at least waits for something to change.

Both halves are pinned by unit fixtures rather than by the emulator suite:
holding a read open across a session swap is not expressible against a real
Firestore read without a timer, so the spec substitutes a promise it resolves
by hand and decides the ordering itself.

## The identity rule

> **A read may only write to the session that started it.**

Both the listener and the retry effect await a Firestore read and then write
signals. The session can end, or move to another account, while that read is
in flight — and with the persistent local cache it does not even fail: a
cached profile document resolves perfectly well after a sign-out. Writing that
answer back left the app holding a signed-in identity with no Firebase session
behind it: the shell rendered the departed user's name, `publicGuard` refused
to let them reach `/login`, and every Firestore call was denied by the rules.
The same write cleared `profileDegraded`, and with `firebaseUser` null the
retry could never fire again, so the session stayed wedged until reload.

So every write across an await names the session it started in, and abandons
silently if that session is gone. Two details are load-bearing:

**Ask the SDK, not the signals.** `this.auth.currentUser?.uid` — never
`firebaseUser()` or `userId()`. The signal is written from the listener, so in
the window that matters it still names the user who has just left and would
agree with exactly the case being refused. And `userId()` is worse: it derives
from `currentUser`, which is null while a fresh session is still loading its
first profile, so a guard keyed on it would abandon every legitimate sign-in.
This is where the rule differs from `ProviderKeyService`, which compares
`userId()` because it is a *consumer* of the identity rather than its owner.
The check is `stillSignedInAs(uid)`, and it is public: `PendingDeleteService`
asks it too ([below](#a-delete-waiting-across-an-account-change)), and so
does `HouseholdService`, when the rules refuse the account's memberships
index: a refusal that reaches an account the SDK still names is a failed
read, and one that follows a sign-out is the sign-out
([household.md](household.md#flows),
[ADR 0269](ADR/0269-a-memberships-read-refused-while-signed-in-is-unavailable.md)).

**Compare uids, not objects.** A token refresh hands over a fresh
`FirebaseUser` for the same person; that is the session continuing, not a
switch away from it.

On a bail, `profileDegraded` is left exactly as it stands. Clearing it on
behalf of a session that has ended would hand the next sign-in to that account
a not-degraded flag over a fallback profile — and `firebaseUser === null` is
an absorbing state for the retry effect, so nothing would ever raise it again.
Stated positively: **`profileDegraded: true` is only ever written together
with a fallback profile for the live session.**

## The guarded sites

| Site | Compared against | On a bail |
|---|---|---|
| retry effect, before starting | the uid the signal named | no read is issued |
| retry effect, in `.then` | the uid the read started for | nothing written; degraded left alone |
| listener, after a successful read | the uid that callback was handed | nothing written; `isLoading` still settles |
| listener, after a failed read | the uid that callback was handed | nothing written, and **no toast** |
| `getOrCreateUser`, before `setDoc` | the uid being created | the profile is returned but not stored |

The last one is not about signals. Account deletion removes `users/{uid}` and
only then deletes the Firebase user, so a retry landing between the two finds
nothing and would recreate the profile that was being erased — and the signal
guards above would then hide it. An orphan document surviving account deletion
is worse than the ghost session they catch, because nothing on screen says it
happened.

The listener's two guards are written as `if`s rather than early returns on
purpose: `isLoading` must still settle, or the route guards poll for their
full ten seconds. The callback's one early return comes before either of
them, for an account change the page did not start, and a first delivery
never takes it ([above](#an-account-change-this-page-did-not-start)).

## Sign-out

`signOut()` awaits `firebaseSignOut`, inside the own-change marker so the
page does not reload for it, and clears `currentUser`. It does **not**
clear `firebaseUser` or `profileDegraded` — the listener's null branch owns
those, so that one transition has one owner. This follows the convention
[ADR 0039](ADR/0039-a-share-arrives-typed-and-the-stash-answers-to-its-owner.md)
records: per-account
state is cleared from the service that owns it, on the null edge, not from
`signOut()`.

It also means tightening `signOut()` would not have been a fix. Sign-out is
not the only way a session ends — a revoked token and another tab's sign-out
both arrive through the listener — and none of them help a read that is
already in flight. On the web neither runs the null branch any more: each is
an account change the page did not start, and the page reloads instead. On a
device a revoked token still runs it.

### A delete waiting across an account change

A deleted transaction waits for its *Undo*, and this device keeps a record of
it until it settles
([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
Nothing flushes it on an auth change. When its window ends, or the page's
hide-time flush runs, `PendingDeleteService`'s `finish` sends nothing and
settles `'signed-out'` when nobody is signed in, when someone else is, or when
`stillSignedInAs(owner)` says the SDK's session no longer names the owner.
The signals cannot answer that: after another tab's sign-out, `userId()` and
`firebaseUser()` stay on the departing account until the reload, and a delete
sent then would go under the next session, where the rules refuse it. The
kept record stays and the row's lock goes, so that account's next signed-in
start on this device finishes the delete
(`PendingDeleteResume.finishKeptDeletes`). A delete already on its way at a
sign-out, queued offline say, keeps its record the same way: Firestore sends
its queued write at that account's next sign-in, and the resume reads the row
as gone and runs the steps after it, the receipt sweep and the budget,
marking the record `landed` between the two.

A delete whose commit landed and whose budget step then failed also keeps
its record, marked `landed`. The reader is told nothing, since the row is
gone. For such a record the resume neither reads nor deletes the row, and
sweeps no receipts: it drops the cached receipt count, recalculates the
category's budgets and forgets the record. Until then the budget's stored
*spent* still counts the row
([ADR 0278](ADR/0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md)).

**An Undo over a row the resume is deleting.** The resume leaves a row
alone while a page holds its lock, but a reader can restore a row and
confirm its delete again while the resume is already deleting it. The
resume tells the page of each delete it makes
(`PendingDeleteService.finishingKept`), and an Undo pressed over such a row
waits for that delete: made, or landed with its budget owed, the row stays
gone and an error notice says *Couldn't restore {{description}}: it was
already deleted* (`transactions.undoTooLate`), the delete ends `too-late`,
and the page refreshes its window so the header's count is read again and
hands focus on from the notice; failed, the row is restored as ever, for
the account that asked while it is still signed in by the signal and by the
SDK's session; failed with it no longer signed in, another tab's sign-out
included, nothing is announced, the delete ends `signed-out` and its record
is forgotten, its reader having taken it back. A window that ends, or a flush, waits for that
delete too and sends none of its own unless it failed: made, the page's
delete ends `deleted-before`, carried out with no delete of the page's own,
and the page refreshes its window as it does for `too-late`, since no
mutation follows to start the count read that lets the hidden row go; with
its budget owed, the same, its record marked `landed`. Made by the time the
account that asked is no longer signed in, under an Undo or a window's end
alike, the delete ends `signed-out` with nothing said and its record kept
for that account's next start. The resume tells the page the same of a row it
finds already gone, deleted before the resume began, so an Undo over that
row is too late as well; a record that came marked `landed` tells the page
nothing, since its row is not read. The page's request for a row's lock carries an abort signal, so a
request still queued behind another holder when the delete settles leaves
the queue, and another tab's start no longer skips the row for it
([ADR 0312](ADR/0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md)).

The resume is armed at each change to a signed-in account, a sign-out and a
sign-in again in the same tab included, and at each return online
(`armPendingDeleteResume` in `app.config.ts`). Each account keeps its own run
chain, so a finish held on a write the SDK answers only once its account is
back never holds up the next account's. A sign-out clears no kept record;
only the finish and the account wipe do. The pins are
`auth.service.spec.ts`'s "answers stillSignedInAs from the SDK's session once
another tab moves it, while the signals stay on the account it left", and on
the emulators `delete-undo.smoke.spec.ts`'s "finishes at the next sign-in a
delete queued offline at sign-out" and "keeps a waiting delete through a
sign-out the page did not start, sends nothing, and makes it at the next
sign-in".

## The guard runs on every page change inside the shell

`authGuard` stands on the shell route twice, as its `canActivate`, which runs
on entering the shell, and as its `canActivateChild`, which runs on every move
between the shell's pages ([ADR 0218](ADR/0218-the-sign-in-guard-runs-on-every-page-change-inside-the-shell.md)). Before, only the
first stood there, so a reader whose session had ended while a shell page was
open could keep moving between the shell's pages signed out. Now each move
checks again: a signed-out reader is sent to `/login`, and a locked one has
the target remembered and is sent to `/lock`, which returns there after the
unlock. The guard is unchanged: it still calls `router.navigate` and returns
`false`, and its type says it serves both hooks. A navigation that changes
the query alone, as the pages' own `?tab=` strips do, does not run it again,
which is the router's default.

The app's own sign-outs move the reader themselves: Settings' Sign Out, the
header menu's and the lock screen's each navigate to `/login` once
`signOut()` has settled, since `signOut()` navigates nowhere.

**A session that ends under an open page**, by another tab's sign-out, a
revoked or expired token or a disabled account:

- **On the web the page reloads at once**, the reload on an account change
  the page did not start ([above](#an-account-change-this-page-did-not-start)),
  and the reloaded page lands on `/login` through `authGuard`. The guard's
  move between pages covers only the moment before that reload; the browser
  run of 2026-12-07 ended a session through the SDK under an open page and saw
  the page reload to `/login` before a page change issued in the same moment
  had drawn anything.
- **In the iOS app nothing reloads** (`PAGE_RELOAD` is null there). The reader
  stays on the page they are on until their next page change, which now lands
  on `/login`. Until then the page keeps what it showed and says nothing:
  each of its listeners is refused `permission-denied` and ends quietly,
  which `dashboard-shutdown.smoke.spec.ts` drives on the emulators under
  `/dashboard`
  ([ADR 0312](ADR/0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md)). Nothing watches the session between navigations: a page that
  left at once would race the three sign-out paths, and ADR 0218 names it as
  left open.

Pinned in `auth.guard.spec.ts`, in `app.routes.spec.ts`, which runs the real
route table with stub pages (a reader signed out since the last page lands on
`/login`, a locked one on `/lock` with the target remembered), and against the
emulators in `routes-arrival.smoke.spec.ts`, which signs out on the real
`AuthService` while on `/dashboard`, moves to `/budgets` and finds `/login`
with no Budgets drawn.

## The sign-in page names no document the app does not show

The notice under *Sign in with Google* used to read *By signing in, you agree
to our Terms of Service and Privacy Policy.*, and the app shows neither
document: there is no `/terms` or `/privacy` route. It now says what the app
does, under a key renamed to match, `auth.signInNotice` in place of
`auth.termsNotice` ([ADR 0221](ADR/0221-the-sign-in-page-names-no-document-the-app-does-not-show.md)): *Your records are kept
in your own account and are never sold or shared. Anonymous usage statistics
are part of the free plan.* Japanese and Traditional Chinese say the same, in
the voice of About's privacy card, which already states both halves. No
catalog holds `auth.termsNotice` any more. `login.component.spec.ts` holds the
words in all three languages; the browser run of 2026-12-07 read the notice at
320px wide in English, and at text size 1.3 in all three with each catalog's
words swapped in by hand, diagnostic-grade, with no overflow and no clipping
(journey 151 in [e2e.md](e2e.md)).

## The AI providers across an account change

The cloud provider clients are root singletons as well, and they hold a key,
not an account. `AIStrategyService` brings them up once per account and
connectivity state, and on the signed-out edge tears them down through
`CloudLLMProviderService.resetProviders()`: `ProviderKeyService`'s cache
forgotten, Gemini cleared, OpenAI and Claude reinitialised with no key. That
is the owner's null-edge reset
([ADR 0009](ADR/0009-shared-state-publishing-and-lifecycle.md)).

A reset alone cancels nothing in flight. A bring-up reads the account's keys,
then awaits each provider's arm, and each provider loads its SDK on demand and
builds its client only after that import. Any of those awaits can outlast a
sign-out and the next sign-in, and what landed afterwards used to arm the
departing account's key under the next one. So every write a provider client
takes after one of those awaits checks a count first
([ADR 0179](ADR/0179-a-provider-arm-applies-only-if-nothing-superseded-it.md)):

| Count | Kept by | Moved by | Read, never moved, by | A continuation that finds it moved |
|---|---|---|---|---|
| arm generation | each provider (`CloudLLMProviderBase.supersedeArms`) | every `reinitialize`, keyed or not; Gemini's `clear()` and its constructor | — | builds no client and writes nothing, on success or failure |
| bring-up generation | `CloudLLMProviderService` | `initializeProviders`, on entry; `resetProviders` | `reinitializeGemini`, a model switch | makes no further arm call after the key read, Gemini's arm or OpenAI's |

A superseded bring-up still resolves: resolved does not mean armed. The
readiness wait a queued receipt makes compares bring-ups by identity, so it
never answers for one a newer bring-up superseded
([ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md)).
Nothing clears what a superseded continuation armed, because by then the
provider may hold the next account's own arm.

These are counts, not uids, for two reasons. A provider has no account to
compare: it is handed a key. And a uid passes a sign-out and a sign-in back as
the same account, where a bring-up that read the keys before the sign-out
would go on beside the one the new sign-in starts. Refusing it loses nothing,
because every sign-in starts a bring-up of its own, which reads the keys
afresh. That is the difference from the profile read above, which is guarded
by uid because the read a count would refuse there is the one that recovers
the session
([ADR 0052](ADR/0052-a-profile-read-may-only-write-to-the-session-that-started-it.md)).

`ProviderKeyService`'s `load` and `setKey` compare `userId()` after every
await their writes cross. `load` checks once, right before it writes the
cache, which is after its read and after the preference migration it awaits,
whose own writes are awaited too; it checks again first in its failure
branch. `setKey` checks after its write is acknowledged. A read or a write
that lands once another account is signed in resolves without touching the
cache, the read in flight or the failure flag. `deleteAll`, which only the
account-deletion cascade calls, clears the cache after its delete with no
check; that only forgets, and the Firestore SDK settles a departed account's
delete only once that account is current again
([ADR 0179](ADR/0179-a-provider-arm-applies-only-if-nothing-superseded-it.md),
Known gaps).

With no stored Gemini key, every path clears Gemini: a bring-up, a model
switch, a cleared key. None calls `reinitialize` with no key, which falls back
to the build's environment key. That fallback is reached only by
`GeminiService`'s constructor. The first bring-up to reach Gemini supersedes
that arm, or clears or replaces its client when its SDK has already landed.

## What this does not cover

The guard protects `AuthService`'s own writes. Every other account-scoped
service is protected transitively, by being keyed on `userId()`, which no
longer takes a value from a dead session — except where a service does its own
post-await write. `ProviderKeyService` checks for itself after every await in
`load` and `setKey`, the provider clients, which hold a key rather than an
account, are held by the counts
[above](#the-ai-providers-across-an-account-change), and a waiting delete asks
`stillSignedInAs` before it sends
([above](#a-delete-waiting-across-an-account-change)). `HouseholdService`
asks it for another reason, to read a refusal and not to guard a write: it
is how a refused memberships index is told from a sign-out
([ADR 0269](ADR/0269-a-memberships-read-refused-while-signed-in-is-unavailable.md)).

A cross-session bail is the case that now re-arms: the abandoned read bumps
the counter on its way out, so a session that degraded while its predecessor's
read was still in flight gets its own read straight away. What is left
uncovered is the plain failure. A retry whose read rejects arms nothing and
waits for the next connectivity flip — the deliberate price of not looping
against a failure that has not changed, and still a wait.

The reload on an account change the page did not start leaves these open
([ADR 0163](ADR/0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md)):

- **Nothing orders a departing page's refusals after its reload.** Firestore
  hears a new token one notification before `AuthService`; the browser run
  logged no departing error once the session moved to local storage, but no
  code guarantees the order.
- **A phone's browser polls.** On iOS and Android the SDK reads local storage
  once a second instead of listening for the event, so a phone's tab can
  still hear another tab's change after the refusals it causes.
- **A tab still on the previous build** watches IndexedDB, hears the carried
  session's key go, and shows nobody signed in until it reloads.
- **A change that lands during the page's own sign-in, sign-out or deletion**
  counts as the page's own.
- **An account deleted elsewhere** reaches a page only at its next token
  refresh, when the SDK ends the session.
- **On a device, a session the SDK ends leaves the page mounted**, as it
  always has, for the reminders' sake, until the reader's next page change,
  which the shell's guard now sends to `/login`
  ([above](#the-guard-runs-on-every-page-change-inside-the-shell)).
- **A `beforeunload` prompt** that cancelled the reload would leave the page
  refusing every later change. None exists today.

## When you write another write that crosses an await

Three questions.

**Does it touch `currentUser`, `profileDegraded`, or a document keyed by uid?**
Then capture the uid before the await and check `this.auth.currentUser?.uid`
against it before writing. Bail silently — no throw, no log, no notification;
the session that would have seen the message is gone.

**Does it arm a provider client?** Take an arm generation before the await. A
client holds a key, not an account, so there is no uid to compare: take
`supersedeArms()` in a provider, or the façade's generation in a bring-up,
before the await, and write nothing after it once the count has moved — on
success or on failure, and with no clear of what was armed, which by then may
be the next account's. Code that is not a bring-up, such as a model switch,
reads the façade's count and never moves it, or it would stop the bring-up in
flight ([above](#the-ai-providers-across-an-account-change)).

**Does the bail leave a flag half-set?** Signals that only make sense together
have to be written together. `profileDegraded` without a fallback profile, or
a fallback profile without `profileDegraded`, is a state with no way out.
