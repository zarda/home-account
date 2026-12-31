# The app lock

A second gate in front of an already signed-in session. The account asks for
it; the **device** satisfies it, with a six-digit PIN and — on an iPhone that
offers one and has been opted in — Face ID or Touch ID.

It is not encryption. Stored data is protected by Firestore rules and by the
session, exactly as it is without a lock; this stops someone who picks up an
unlocked phone from reading the ledger on it. The disclaimer under the switch
says so in as many words.

Why biometry never replaces the PIN, why the opt-in is a device flag, and what
the simulator did and did not prove is in
[ADR 0130](ADR/0130-biometry-unlocks-the-app-and-the-pin-is-still-the-credential.md).
This document is the part you need when using the lock, working out why it did
or did not engage, or changing it.

## The pieces

| Piece | File |
|---|---|
| The gate, the method ladder, the backoff | `core/services/app-lock.service.ts` |
| Storage reads and writes, the backoff curve | `core/utils/app-lock.utils.ts` |
| PBKDF2 derivation and verification | `core/utils/pin-hash.utils.ts` |
| The biometric wrapper | `core/services/biometric-auth.service.ts` |
| The plugin interface and its injection token | `core/plugins/biometric-auth.plugin.ts` |
| The native plugin and its error mapping | `ios/App/App/Plugins/BiometricAuthPlugin.swift`, `BiometricOutcome.swift` |
| The lock screen (`/lock`) | `features/auth/app-lock/` |
| The settings panel | `features/settings/security-settings/` |

`AppLockService.init()` runs from an app initializer, before the first guarded
navigation. `authGuard` sends a locked session to `/lock` and remembers where
it was going; `lockGuard` sends anyone with nothing to unlock back out again,
so `/lock` is never a dead end. When the real profile arrives asking for no
lock, `AppLockService` takes a lock screen that is showing down itself
([below](#the-lock-screen-stands-down)).

## The method ladder, and the fail-open rule

`method()` answers one of three values, recomputed whenever the credential,
the signed-in user or the biometric probe moves:

```
no PIN record on this device                        → 'none'
PIN record + device opt-in + probe says available   → 'biometric'
otherwise                                           → 'pin'
```

**`'none'` means the app stays open.** The account asked for a lock and this
device has nothing to satisfy it with, so locking would strand the user with
no way in. Settings shows a warning instead, naming the missing PIN. This is
the oldest rule here and biometry did not change it.

Biometry is therefore never a credential of its own: `'biometric'` requires a
PIN record to exist. *Remove PIN* clears the record, the attempt state **and**
the biometric opt-in together.

`isLocked()` is `canEngage() && unlockedAt() === null`. The unlocked timestamp
lives in memory and starts null, so a cold start is locked by construction —
there is no "locked" flag on disk to keep in sync or to edit. That holds
on a profile that could not be read too, which counts as asking for the lock
([below](#a-profile-that-could-not-be-read)).

`canEngage()` alone — a lock configured on this device, not whether the app
happens to be locked right now — is also what the iOS home-screen widget
reads before it will write a figure to disk; a process that can only read a
file has no way to see `isLocked()`'s in-memory timestamp at all. See
[widget.md](widget.md).

## A profile that could not be read

When the profile read fails, `AuthService` keeps the session on an in-memory
fallback profile and raises `profileDegraded`
([auth.md](auth.md#the-degraded-profile)). The fallback is built from the
defaults, so it never names a lock. Read as the account's answer, it opened
the app with no PIN and let the widget write the month's figures until the
retry swapped the real profile in. While the profile is degraded, nobody
knows whether the account asked for a lock, so `canEngage()` treats it as
asked:

```
canEngage = (isEnabled() || profileDegraded()) && method() !== 'none'
```

- **The device rule still decides.** With no PIN record for the account on
  this device, `method()` is `'none'` and the app opens, exactly as it does
  on a loaded profile. A PIN here is the only evidence the device has that a
  lock was wanted.
- **`isEnabled()` is unchanged.** It still reports what the account asked
  for, which is what the settings switch and its missing-PIN warning read.
- **The real profile settles it.** The retry swaps the stored profile in
  under the same uid, so an unlock made in the meantime holds. If the
  account asks for a lock, nothing else moves. If it does not, `canEngage()`
  falls, and a lock screen that is showing
  [stands down](#the-lock-screen-stands-down).

The cost lands on one kind of account: one that switched the lock off but
kept its PIN sees the lock screen on a degraded start, until the PIN is
entered or the real profile arrives. The retry runs at once while online
and again on each connectivity flip, and a failed retry waits for the next
flip. So a refusal that persists (a rules or quota error) holds that screen
until the PIN, or until a flip after the refusal has cleared; a device that
stays online waits for the PIN. Why this rule and not a remembered setting
is in [ADR 0184](ADR/0184-the-lock-fails-closed-while-the-profile-is-unknown.md).

### The lock screen stands down

`lockGuard` runs only on a navigation, and nothing navigates when the real
profile arrives. So a second effect in `AppLockService`, beside the relock
effect below, does what the relock effect does the other way round. When
`profileDegraded` settles from true to false while the real profile asks
for no lock (`isEnabled()` is false), the lock no longer holds, the session
is live, the router is on `/lock` and no other navigation is under way, it
goes to the remembered page (`consumeRedirect()`). Asking `isEnabled()` and
not only `isLocked()` matters: a sign-out from the lock screen clears the
PIN before the session ends, and a retry landing in between brings a real
profile that asks for the lock while the lock is down.

It is keyed on the profile settling and on nothing else. Every other way the
lock falls brings its own navigation or reload: an unlock navigates, a
sign-out goes to `/login`, and a PIN removed in another tab is usually a
sign-out or an account deletion there, whose reload places this page. A
screen that left on any fall of the lock would open the account before that
navigation or reload lands; [ADR 0184](ADR/0184-the-lock-fails-closed-while-the-profile-is-unknown.md) records why. A
settle that meets a navigation under way, such as a cold start still loading
`/lock`, waits for it to end and is decided once against where it landed.

## Relocking, and a tap that races it

The app locks again on its return from the background once it has been
away longer than the account's `appLockTimeoutMinutes`. `visibilitychange`
is the clock: going hidden stamps the time, coming back compares it with
the timeout (`shouldRelock`) and calls `lockNow()`, which clears the
unlocked timestamp. One handler covers the web build and the iOS app, where
WKWebView fires the event on Home and on an app switch, though not on a
screen lock (see [Known gaps](#known-gaps)).

Nothing is navigating at that moment for `authGuard` to intercept, so an
effect in `AppLockService` does it: when `isLocked()` turns true, it sends
the app to `/lock` and remembers the page to come back to. That page is
`relockTarget()`:

- the navigation in flight, when there is one: its `extractedUrl`,
  serialized with `router.serializeUrl` and passed through `safeAppRoute`;
- otherwise, or when `safeAppRoute` refuses it, `router.url`.

A tap on the widget or on a reminder that arrives as the app comes back
starts a navigation that has not committed yet. `router.url` still names
the page it is leaving, and `/lock` cancels the tap's navigation, so
remembering `router.url` sent the unlock back to that page; remembering the
navigation in flight sends it where the tap was going
([ADR 0183](ADR/0183-the-widget-reaches-the-lock-screen-opens-the-dashboard-names-itself-in-the-devices-language-and-follows-the-accounts-language-currency-and-hidden-cards.md)).
The early return for `/lock` and `/login` applies to the chosen URL. The
router is read untracked, so the effect runs on a lock transition only,
never on a navigation starting or ending.

The redirect pushes `/lock` over the page it covers. Back from the lock
screen reaches that page, the guard turns it away and remembers it again, and
the unlock opens it. **A lost share is the exception.** Where the target is
the share worker's `/import/file?source=share&error=1`, or while such a share
is noted and not yet said, `/lock` replaces the entry (`replaceUrl`), as
`authGuard` does by the same rule, or Back would say the share was lost
again. The effect also writes the note, since an arrival it overtakes never
reaches its guard. The note holds the account's uid and no address, and is
said after the unlock, never on the lock screen
([share-import.md](share-import.md#a-lost-share-is-said-once),
[ADR 0321](ADR/0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md)).

A tap on a locked app, cold or warm, takes the guard's path: `authGuard`
sends it to `/lock` and remembers its route (`/dashboard` for the widget),
and the unlock lands there. While the lock can engage, the widget itself
shows only the locked sentence ([above](#the-method-ladder-and-the-fail-open-rule)).

## What is stored, and where

All of it in `localStorage`, all of it per device, all of it namespaced by the
signed-in user id:

| Key | Holds |
|---|---|
| `homeaccount.app-lock.<uid>` | The PIN record: `{ v, salt, hash, iterations }` |
| `homeaccount.app-lock.<uid>.attempts` | `{ failed, blockedUntil }` |
| `homeaccount.app-lock.<uid>.biometric` | `'1'` when this device may use biometry; absent otherwise |

On the account document there are exactly two fields — `enableAppLock` and
`appLockTimeoutMinutes` (0, 1, 5, 15 or 60; default 5) — and biometry added
neither. There is no `biometricUnlock` preference: biometry is a property of
one device, and a synced flag would carry a Face ID phone's answer to a laptop
that has no sensor.

**Every read degrades to "no credential" rather than throwing.** These are
read during bootstrap, and an exception there white-screens the app, so a
corrupt or partially written record reads as absent and a failed write is
reported as "could not save the PIN" rather than as a lock that will not hold.

A `storage` event on any key under the prefix bumps a credential version. That
event fires only in the app's *other* tabs, and without it a tab sitting on
the lock screen would keep a memoized method after the credential was removed
elsewhere and stay stuck until reload. With it the lock falls, so the next
navigation passes the guards, but the screen itself stays until then (see
[Known gaps](#known-gaps)).

## The backoff, and what does not spend it

A wrong PIN costs nothing twice, then time:

```
wrong PINs  1  2  3    4     5     6+
delay       0  0  5s   10s   20s   30s (capped)
```

The counter and the deadline are **persisted**, because a reload or an app
relaunch is a control the person holding the device already has — without
persistence the whole rate limit would be bypassable with no tooling at all.
A successful unlock clears them.

Three things deliberately do **not** spend an attempt:

- **A cancelled, failed or locked-out biometric prompt.** The operating system
  owns biometric lockout; a thumb slipping off a sensor must not cost one of
  ten PIN attempts. `unlockWithBiometrics` never touches `failedAttempts` or
  `blockedUntil`, and it is equally blind to them on the way in — an exhausted
  PIN state does not disable the face.
- **A wrong PIN entered while the backoff is running.** `unlockWithPin`
  returns false before reading the record at all.
- **Backgrounding the app.** Re-locking on return is a timeout, not a failure.

At ten (`MAX_PIN_ATTEMPTS`) the error copy changes to name the way out —
*Too many incorrect attempts. Sign out to clear the PIN on this device* — and
that is all it changes. The field is not disabled and the count is not a
ceiling: a correct PIN still opens the app once the 30-second backoff has run
down. The escalating delay is the rate limit; the sentence is advice.

*Sign out instead* is always available. It clears the credential **first** and
signs out second, so a sign-out that fails still leaves the device
recoverable. That order matters: neither the stored PIN nor `enableAppLock` is
touched by signing out, so without it the user signs back in and lands
straight back on the lock screen with the same forgotten PIN — behind which
sits the only settings screen that could remove it.

## Biometry

### The plugin trio

- **`BiometricAuthPlugin.swift`** — two methods, `isAvailable` and
  `authenticate`, registered from `MainViewController.capacitorDidLoad`
  alongside the other app-target plugins (auto-registration never sees them;
  see [share-import.md](share-import.md)). The policy is
  `deviceOwnerAuthenticationWithBiometrics` and
  `localizedFallbackTitle` is blanked to `""`, so the system sheet offers
  **no** device passcode — the app's own PIN is the fallback, and it is
  already on the screen behind the sheet.
  Every call builds a fresh `LAContext`: a context answers a second
  `evaluatePolicy` from its own cached result without showing a sheet, so a
  shared one would wave a locked app through on an unlock from minutes ago.
- **`BiometricOutcome.swift`** — a pure Foundation/LocalAuthentication enum
  collapsing `LAError` to four strings (`cancelled`, `lockedOut`,
  `unavailable`, `failed`) and `LABiometryType` to `faceId` / `touchId` /
  `none`. It links no Capacitor
  because it is compiled into the `AppTests` logic bundle as well as the app
  ([ADR 0040](ADR/0040-the-native-seams-answer-to-xctest.md)). The strings are
  the contract across the bridge — renaming one breaks the web layer silently.
- **`biometric-auth.plugin.ts`** — the TypeScript interface, the
  `registerPlugin` call, and `BIOMETRIC_AUTH_PLUGIN`, an `InjectionToken` that
  everything else injects instead of the proxy. The proxy cannot be spied: its
  `get` trap never consults its target, so a spec has nothing to intercept.

**The token's factory returns a plain two-method adapter, not the proxy**, and
that matters beyond tidiness. Angular's injector probes every provided value
for `typeof value.ngOnDestroy === 'function'` at teardown, and the proxy
answers *every* property name with a callable plugin-method wrapper — so DI
registered `ngOnDestroy` as a lifecycle hook, called it, reached the bridge
and got "BiometricAuth plugin is not implemented on web". Once per TestBed
reset, in a suite run, on specs that had nothing to do with the lock.
Production never destroys the root injector, so it was only ever visible in
the test output.

### The probe, and its deadline

`init()` fires `detectAvailability()` and does not await it. The lock state is
settled synchronously from storage; the probe only decides whether the
biometric rung is offered, and the PIN is on screen either way.

- On **web** it returns before touching the plugin, so no `Unimplemented`
  rejection ever reaches a console or a spec.
- On **native** it races `isAvailable()` against **1500 ms**. A rejection and
  a timeout both set `available` to false — the deadline is the
  "bridge went away" case, and a stale `true` from an earlier probe must not
  survive it.

`isAvailable` reports `biometry` even when `available` is false — a device
enrolled for Face ID but currently locked out is exactly that shape — so read
`available` to decide and `biometry` only for the label.

The probe can therefore resolve up to 1.5 s **after** the lock screen has
painted, flipping `method()` from `'pin'` to `'biometric'` under it. That is
handled rather than avoided: the screen's auto-prompt effect waits on the same
`isChecking` flag a PIN submit holds, and `unlockWithBiometrics` re-reads
`method()` instead of trusting what the caller saw.

### The lock screen

With `method() === 'biometric'`, the screen raises the prompt **once** on its
own as it renders — the iOS convention on cold start — and the
*Unlock with {Face ID|Touch ID}* button raises it again on request. Once, not
once per change-detection pass: a flag on the component guards it, or the
250 ms backoff countdown would re-raise the sheet on every tick.

Outcomes on screen:

| Outcome | What the screen does |
|---|---|
| success | Navigates to the remembered destination |
| cancelled | **Nothing.** The PIN field is already the answer |
| unavailable | Nothing |
| lockedOut | *{biometry} is locked. Enter your PIN.* |
| failed | *{biometry} didn't recognise you. Try again or enter your PIN.* |

**The screen keeps clear of the device's insets.** `.app-lock` pads each
edge by `max(24px, var(--safe-<edge>))`, the larger of its gutter and that
edge's inset and never their sum, and is at least `100dvh` tall, so in the
installed iOS app the card stands below the status bar and above the home
indicator. With no inset it pads 24px, as it always did
([ADR 0312](ADR/0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md)).
`app-lock.component.spec.ts` sets the four `--safe-*` values on the
screen's host and reads each padding and the card's top; the same spec runs
axe over the screen as it opens, with Face ID offered, after a wrong PIN
and during the wait, in both schemes, and `app-lock.smoke.spec.ts` runs the
pass and a heading run on the screen the guard opened.

`src/app/features/auth/app-lock.smoke.spec.ts` also reads the routed screen
in its refused states on the emulators, axe over it in both schemes in each.
A wrong PIN is said in an alert and clears the field. The third in a row
starts the wait: the field and *Unlock* are held, *Sign out* is not, and
even the right PIN is refused until the wait ends, after which it unlocks
and the count goes back to none. A prompt that answers `failed` and one that
answers `lockedOut` each say their own sentence in an alert, count no wrong
PIN and leave the PIN field open, and pressing the button raises a second
prompt, which unlocks when it succeeds.

`lastBiometricOutcome` exists only so that sentence can be worded. It is
cleared on account change and on `lockNow()`, so one account's lockout never
greets the next.

### The settings toggle

Settings → Profile → **App Lock**. The *Unlock with {biometry}* switch renders
only when the lock is on, this device has a PIN, and the probe reported
biometry — so it never appears on web and never appears on a device with no
enrolment. Its hint says the PIN stays set and still works: a switch that read
like a replacement is one people turn on and then cannot get past.

The toggle writes the device flag and bumps the credential version; nothing
reaches the account document.

### A save the account refuses

*Require a PIN* and *Lock after* are account preferences, and
`AppLockService` reads both from the profile, so neither control may go on
showing a value the account never took. A refused save raises
`settings.saveFailed` with the control's own words, *Couldn't save “Require a
PIN” to your account.* or *Couldn't save “Lock after” to your account.*, and
puts the control back to what the profile holds as the refusal arrives. The
handler writes the switch or the select itself as well as the signal behind
it, since a refusal that lands before the page has drawn the pick leaves the
binding nothing to change. A refused *Require a PIN* opens no PIN form, and neither does one that
lands after the switch was turned off again: only the newest flip opens it.

Only the newest pick puts its control back. Two flips of the switch, or two
picks of the timeout, made one after the other are two saves out at once.
One Firestore client acknowledges its writes in the order sent, so the
older save answers first; the other order, a newer pick refused before the
older one lands, would leave the control on the value from before both, and
is a known gap of the record. Each control counts its picks (`NewestPick` in
`core/utils/newest-pick.utils.ts`), and a refused save moves the control
only when no pick was made on it since: an older pick refused while a newer
save is out raises its notice and leaves the control to that save, which
either lands, and the control already shows it, or is refused and puts the
control back itself. *Remove PIN*'s save counts as a flip of the switch.
Held under *picks made one after the other, their saves out at once*
([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)).

*Remove PIN* clears the device first, so the PIN is gone whatever the account
answers. When the account refuses to turn the lock off, one error notice says
both, *PIN removed. Couldn't save “Require a PIN” to your account.*, up for
7 s; *PIN removed* alone is said only once the save has landed. The switch
goes back on, since the account still asks for a lock, over the page's
warning that no PIN is set on this device and the app will not lock, which is
what a reload would show. Held in `security-settings.component.spec.ts` under
*a failed save, in the words of its control* and *a refused save, on the
control itself*
([ADR 0293](ADR/0293-a-failed-save-names-its-setting-and-a-control-only-the-account-holds-goes-back.md)).

## The PIN form in Settings

**Set a PIN** and **Change PIN** open two fields, *New PIN* and *Confirm
PIN*, in the button's place. They stand in a `<form>` whose submit is
`savePin()`, as the lock screen's field does, so Enter in either field
saves the PIN when **Save PIN** is enabled, that is when the two match and
the PIN is valid. *Save PIN* is the form's submit button and Cancel a plain
one. A submit with the button disabled saves nothing and leaves the form
open with what was typed. A save in flight is not repeated: Enter, or its
key repeat, can submit the form again before the first save has answered,
and a disabled button does not stop a submit that lands before the render
that disables it, so `savePin()` returns at once while a save is on its
way (`saving`), and *Save PIN* is off meanwhile. One PIN is saved and
*PIN saved* is said once; a save that fails or throws leaves the form open
to be submitted again
([ADR 0256](ADR/0256-enter-in-the-pin-form-saves-the-pin.md)).
Pinned in `security-settings.component.spec.ts` under *the PIN form,
submitted as Enter in one of its fields submits it*. A synthetic key press
submits no form under Karma, so the cases raise the form's submit event and
ask the browser for its own submission.

## Verifying on the simulator

`npm run test:ios` covers the outcome mapping and nothing else — the plugin
shell, the bridge and `LAContext` are only exercised by hand. On an iPhone 17
simulator:

1. **Boot with no enrolment.** The native log shows
   `canEvaluatePolicy:1 returned Code=-7 'No identities are enrolled'` — which
   is itself the proof that the plugin is registered and reaching
   LocalAuthentication rather than rejecting with `Unimplemented`.
2. **Enrol** (Features → Face ID → Enrolled; the BiometricKit enrolment
   notification does it) and relaunch. The log reads `canEvaluatePolicy:1
   returned YES, biometryType: 2`.
3. **Set a PIN**, switch *Require a PIN* on, unlock, then switch
   *Unlock with Face ID* on. The lock engages immediately when the preference
   is turned on, and the first lock screen is PIN-only — the opt-in does not
   exist yet, so `method()` is `'pin'`.
4. **Cold start.** The lock screen shows the Face ID button above the PIN
   field, and the log shows `evaluatePolicy:1` about three quarters of a
   second after the probe: one automatic prompt, not two.
5. **Matching face** (Features → Face ID → Matching Face) unlocks.
6. **Non-matching face** raises *Face Not Recognized* with *Try Face ID Again*
   and *Cancel* — and nothing else, which is the biometrics-only policy on
   screen. Cancel logs `Code=-2 'Canceled by user'`, leaves the lock screen
   with **no** error line, and the PIN still works.
7. **The button** raises a second prompt in the same boot.
8. **Enrolment off, cold start.** `Code=-7` again, no `evaluatePolicy`, and
   the screen is PIN-only with no prompt and no error.
9. **A tap that races the relock.** With the lock on, press Home on any page
   other than the dashboard, wait past the relock timeout, and tap a widget
   ([widget.md](widget.md#verifying-on-the-simulator) places one): `/lock`,
   then the PIN lands on `/dashboard`, not the page the app was left on.
   Leave the app with Home, never by locking the screen, which does not
   start the clock (below).

Restore afterwards: *Remove PIN* clears the record and the opt-in on the
device and switches `enableAppLock` back off on the account. If the notice
says the setting could not be saved, the switch is back on: turn it off once
the account can be reached.

## Known gaps

- **The insets were never read on a device.** The cases set `--safe-*` by
  hand; no device with a notch has opened `/lock` since the padding
  followed them.
- **A screen lock is not counted.** With the app in front, locking the
  device fires no `visibilitychange` in the installed iOS app (WebKit logs
  `isSuspendedUnderLock`), and neither does the return from the Lock
  Screen. The relock clock never runs while the phone is locked, so a phone
  locked with the app open and unlocked an hour later shows the app
  unlocked, and a tap on a Lock Screen widget opens it the same way. Home
  and an app switch do fire the event, which is why every earlier run
  looked right. Found on the simulator on 2026-10-22, during the widget's
  session ([ADR 0183](ADR/0183-the-widget-reaches-the-lock-screen-opens-the-dashboard-names-itself-in-the-devices-language-and-follows-the-accounts-language-currency-and-hidden-cards.md));
  it is older than that work and not fixed there. A follow-up is for the
  owner, #503.
- **The unlock leaves `/lock` in the history.** It pushes the page it opens,
  so Back from there meets `lockGuard`, whose remembered page is spent, and
  goes to the dashboard. Older than
  [ADR 0321](ADR/0321-a-share-that-waits-expires-or-is-lost-says-so-once-and-a-review-stops-its-claim-window.md),
  and read from the code.
- **A degraded session relocks after the default delay.** The fallback
  profile has no `appLockTimeoutMinutes`, so an account set to *Immediately*
  or 1 minute relocks only after 5 minutes until the real profile arrives
  ([ADR 0184](ADR/0184-the-lock-fails-closed-while-the-profile-is-unknown.md)).
- **Settings shows the fallback's switch.** On a degraded session *Require a
  PIN* reads off even while the lock is engaged, as every other control on
  the page shows the fallback's value.
- **A new *Lock after* applies once the profile write is acknowledged**,
  and offline only at the reconnect, since `AppLockService` reads the delay
  off the profile. The time to undo a delete had the same wait and no longer
  has ([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)); the lock's delay was left as it is.
- **A lock screen whose PIN was removed in another tab stays.** *Remove PIN*
  in an unlocked tab clears the record, and a tab sitting on `/lock` hears
  it: its lock falls, but nothing navigates, and its PIN field can no longer
  pass. *Sign out instead* or any navigation gets it out. A sign-out or an
  account deletion in the other tab reloads it instead. This predates
  [ADR 0184](ADR/0184-the-lock-fails-closed-while-the-profile-is-unknown.md).
- **An unlock under way as the profile settles lands on the dashboard.**
  The stand-down consumes the remembered page, and an unlock that was
  already running then navigates to the default page; the later navigation
  wins. A PIN check takes milliseconds, but a Face ID or Touch ID sheet
  raised by the lock screen stays up over the app that has already opened,
  for as long as the person takes to answer it.
- **The degraded path has no device run.** It was proved against the
  Firebase emulators (`degraded-profile-lock.smoke.spec.ts`). A simulator
  start offline with an empty Firestore cache was not produced.
- **No real-device run is on record.** Everything above except the
  degraded path (emulators only, above) was proved on a simulator, which does not exercise the Secure Enclave, an enrolment change
  invalidating anything, or a real sensor.
- **No privacy screen on resign-active** (#447). iOS screenshots the app
  when it goes to the background, so the last screen is visible in the app
  switcher even while the app is locked. Deferred deliberately.
- **Optic ID reports as `'none'`** (#447). There is no prompt copy for it,
  and a biometry the app cannot name is worth no more to it than none.
- **`test:ios` is local only** and the `AppTests` scheme is unshared, so no CI
  job compiles any of this Swift (ADR 0040's gap, unchanged).
- **The bridge payload is not validated** (#447). `isAvailable()`'s result is
  read as the declared shape; a plugin answering something else would read as
  `available: undefined`, which is falsy by luck rather than by a check.
- **Outcomes are matched by string** on both sides of the bridge (#447),
  because a Capacitor rejection carries nothing else. Nothing enforces that the
  two vocabularies stay equal.
- **The lock is per device, and so is recovery.** Nothing on the account can
  clear a forgotten PIN from another device; the only route is *Sign out
  instead* on the device itself.
