# 218. The sign-in guard runs on every page change inside the shell

**Status:** Accepted, implemented · **Date:** 2026-12-07 · **Issues:** #607

Reference documentation lives in [../routes.md](../routes.md),
[../auth.md](../auth.md), [../app-lock.md](../app-lock.md),
[../testing.md](../testing.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

`authGuard` now stands on the shell route twice: as its `canActivate`, which
runs when the shell is entered, and as its `canActivateChild`, which runs on
every move from one of its pages to another. A reader whose session ended
while a shell page was open is sent to `/login` by their next page change,
and a reader whose app locked in the meantime is sent to `/lock`, where the
page they asked for is remembered. The finding is draft F44 of the whole-app
walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

It keeps the guard as it was written: it navigates and returns `false`, and
it waits on `isLoading` as before. It keeps the reload of
[0163](0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md),
which on the web already takes a page whose session ended elsewhere to
`/login`.

## Context

Every signed-in page is a child of the `''` route, whose component is
`MainLayoutComponent`, the shell with its header, sidebar and bottom bar.
`authGuard` stood on that route as `canActivate` alone, and the router runs
a parent's `canActivate` only when the route is entered, not on a navigation
between its children. Once the shell was up, nothing checked the session
again until the reader left it.

Read on the emulators on 2026-11-28 as the seeded account *Alex Chen*, on
`/settings` at 320px in light, before Settings learned to leave for
`/login` itself: after a confirmed *Sign Out* the address still read
`/settings` at 2.5 s and at 4 s, no `firebase:authUser:` key was left in
storage and `isAuthenticated()` read `false`, while the shell still showed
*Alex Chen* in the Display Name field. A navigation to `/dashboard` through
the app's router then opened the dashboard signed out, its totals at
*USD $0.00* over *No transactions found*.

Settings' and the header menu's *Sign Out* each navigate to `/login`
themselves now. What was left is every other way a session ends under an
open page. On the web, a sign-out in another tab is an account change this
page did not start, and the page reloads at once (0163), which runs the
guard on the way in. In the iOS app nothing reloads, since
`pageReloadFactory` answers null on a device, so a session the SDK ends by
itself, on a revoked or expired token, left the reader where they were and
let every later page change inside the shell through.

## Decision

### One guard, two places

`app.routes.ts` gives the shell route `canActivateChild: [authGuard]` beside
its `canActivate: [authGuard]`. The guard's type is now
`CanActivateFn & CanActivateChildFn`; its body is unchanged. On each move
between shell pages it answers, in order:

| The session | Where the move ends |
|---|---|
| signed out | `/login`, through `router.navigate`, and the move is refused |
| signed in and locked | `/lock`, with the asked-for URL kept by `AppLockService.rememberRedirect` |
| signed in and unlocked | the page asked for |
| still loading | the same answers, once `waitForAuthLoading` sees `isLoading` settle, or after its 10 s limit |

The two redirects inside the shell, `settings/import` and
`settings/import/history`, end on a shell page and are guarded there. The
wildcard sends an unknown address to `''`, which enters the shell through
its `canActivate` when the shell is not up and through the child guard when
it is.

### What does not re-run it

A change of the query alone, such as a page taking its own `?tab=` off the
address, reuses the same child route, and the router runs no guard for it.
That is the router's default and nothing here changes it.

`/household` to `/household/:hid` is a move to a child route with nothing
of its own; the child guard runs for it, as for any other move.

### The guard stays a guard

The guard keeps calling `router.navigate(['/login'])` or `['/lock']` and
returning `false`. It is not rewritten to return a `UrlTree`. Its spec pins
that shape case by case, and the lock's remembered redirect is set beside
the navigation.

### The web's reload is the first line there

On the web a session that ends under an open page, by another tab's
sign-out or the SDK's own, is an account change the page did not start, and
0163 reloads the page at once. The reload enters the shell afresh, so
`canActivate` sends the reader to `/login` before any page change of theirs.
The child guard covers the iOS app, where nothing reloads, and on the web
the short window before the reload starts.

### Where it is held

- **The guard.** `auth.guard.spec.ts`, *authGuard as a child guard*: it
  answers as a `CanActivateChildFn` on a move between children; the cases
  beside it hold the signed-out, locked, loading and remembered-redirect
  answers.
- **The route table.** `app.routes.spec.ts`, *a move between shell pages*,
  over the real table with stub pages: `authGuard` held on the shell for
  its children as well as for entering it; a reader signed out since the
  last page lands on `/login`; a signed-in, unlocked reader is let through;
  a locked reader is sent to `/lock` with the page remembered; and a change
  of the query alone runs no guard.
- **On the emulators.** `routes-arrival.smoke.spec.ts`, its first case:
  through the real `AuthService`, an anonymous account opens `/dashboard`,
  signs out, is still on `/dashboard`, since the service navigates nowhere,
  and a move to `/budgets` then lands on `/login` with no Budgets page
  drawn.
- **In a browser.** Journey 148 in [../e2e.md](../e2e.md).

## What was rejected

- **Returning a `UrlTree`.** It is the router's newer form and reads more
  cleanly, but it would rewrite a guard whose answers are pinned and right
  for a finding about where it stands, not what it says.
- **A guard on each page's route.** Twelve copies of one line, and a new
  page that forgot it would be open to a signed-out reader again.
- **An effect that leaves the moment the session ends.** It would move a
  signed-out reader at once rather than on their next page change, but it
  is not in #607's criteria and it would race the three paths that already
  move a reader on a sign-out: Settings, the header menu and 0163's reload.

## Consequences

- No page inside the shell opens for a reader who is signed out or locked,
  however the move is made: a link, the browser's Back, a reminder's tap or
  the router from code.
- A page added as a child of the shell is guarded with no line of its own.
- Every move between shell pages waits on the guard, which answers at once
  unless the session is still loading.

## Departures from the issue and the plan

None. The issue's proposed fix is what landed.

## What the browser runs found

One run on 2026-12-07 against the emulators (journey 148 in
[../e2e.md](../e2e.md)):

- Settings' *Sign Out*, confirmed with a real Enter, and the header menu's
  *Sign Out* each landed on `/login`, titled *Sign in · Home Account*.
- A session ended under an open page, by removing the stored session and
  sending the storage event and by the SDK's own `signOut` called in the
  page, reloaded the page at once, which landed on `/login`. A router move
  issued in the same tick never drew Budgets. On the web the guard's own
  move cannot be reached by hand; the smoke and the unit specs hold it.
- A relock moves to `/lock` by itself, and after the unlock the reader is
  back on the page they were going to.

## Known gaps

- **Nothing watches the session between navigations in the iOS app.** A
  session the SDK ends there leaves the reader on the page they are on,
  showing what it showed, until their next page change, which now lands on
  `/login`.
- **A change of the query alone does not re-run the guard,** so a page that
  takes a parameter off its address, or a link that changes only the query
  of the page already open, is let through on a session that has ended. It
  shows nothing new; the next page change is guarded.
- **The guard is not a `UrlTree` guard.** It navigates and returns `false`,
  so the refused navigation and the redirect are two navigations, not one.
- **Not driven in a browser:** the child guard's own move to `/login` on
  the web, which the reload of 0163 always reaches first, and anything on a
  device. The smoke and the unit specs hold the move.
