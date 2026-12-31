# 269. A memberships read refused while signed in is unavailable

**Status:** Accepted, implemented · **Date:** 2026-12-22 · **Issues:** #683

Reference documentation lives in [../household.md](../household.md),
[../page-states.md](../page-states.md), [../auth.md](../auth.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

When the rules refused the read of an account's memberships,
`users/<uid>/households`, while that account was still signed in,
`/household` showed its set-up form, *Start a household*, to someone who
may well be in one. Now such a refusal is a failed read: the page says
*Your households couldn't be loaded.* with *Retry*, as it does for any
other failed memberships read. A refusal that follows a sign-out reads as
no household, as before. The finding is a row of tracker #622, from its
follow-up bundle #683.

Closes a gap of
[0267](0267-a-failed-memberships-read-is-unavailable-not-none.md): a rules
refusal of the index on an account still signed in reading as no
household.

Amends 0267 on a refusal: that record kept
[0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md)'s
pass-over of a refusal whole for the index listener. The refusal is still
not warned about, and is passed over only once the account has gone. It
keeps 0267's status, its sentence, its *Retry* and everything the page
does under them.

## Context

0267 told a failed memberships read from a sign-out by the error's code
and the client's state: any code but a refusal or an abort, or any ending
on a client that shut down, was a failed read; a refusal on a client that
stands was the account signing out under the listener, and wrote an empty
index. The status then read `none` and the page drew its set-up form.
0267 listed the other refusal, the one that reaches an account that has
not signed out, as a known gap: the error alone does not say which of the
two it is.

`firestore.rules` gives the index one read rule, `allow read: if
isOwner(userId)`, with no other condition, an account being deleted
included. An owner is therefore never refused their own index by the
rules as they stand. A refusal that reaches a signed-in account is a
fault in the rules or behind them, and says nothing about whether the
account is in a household.

## Decision

### A refusal asks the session, and only a refusal does

`indexListenerFailed` in `household.service.ts` takes the `indexFailed`
path when `readFailed(error) || client.gone()`, as before, or when a new
private test, `refusedWhileSignedIn(error)`, holds:

`isRefused(error) && this.uid !== null && this.auth.stillSignedInAs(this.uid)`

The order matters: the session is asked only for a refusal. A failed read
and an abort are decided without it.

| The index listener ends with | The account | Reads |
|---|---|---|
| a refusal | still signed in | `unavailable`, by `indexFailed` |
| a refusal | gone | `none`, as before |
| an abort, on a client that stands | either | `none`, as before |
| any other code, or any ending on a client that shut down | either | `unavailable`, as 0267 decided |

### The session is the SDK's, not the signals'

`AuthService.stillSignedInAs(uid)` reads the SDK's own `currentUser`.
`firebaseSignOut` clears it before its promise resolves, and the service's
signals are written later, from the auth-state listener. A test on the
signals would answer *signed in* in exactly the window a sign-out's
refusal can arrive in. `PendingDeleteService` asks the same question for
the same reason before it sends a waiting delete
([../auth.md](../auth.md#a-delete-waiting-across-an-account-change)); the
household service is its second reader outside `AuthService`.

### Why a sign-out cannot show the row

Two things stand between a sign-out and the notice. The SDK's user is
cleared before any refusal the sign-out causes can reach the listener, so
`stillSignedInAs` answers false for it. And the service's account effect
closes the listeners when the account changes, so in the ordinary course
the index listener hears no ending at all.

### No new status, no new string, no new warning

The refusal takes the path 0267 built: `indexFailed` set, the followed
household's listeners closed, the index left as it last answered, the
status `unavailable`, `membershipsFailed` true, and on the page
`household.membershipsUnavailable` with *Retry*, or *Reload page* on a
client that shut down. *Retry* repeats the read; `closeListeners` clears
the signal, so a retry and an account change both start clean.

`quietly()` is unchanged. A refusal is still not written to the console,
signed in or not.

### Where it is held

`household.service.spec.ts`, under *listeners*, with the double's
`stillSignedInAs` a spy:

- *reads as unavailable, without a word and never as none, when the rules
  refuse the index listener of an account still signed in*.
- *keeps the answered memberships and closes the household it followed
  when the rules refuse the index listener of an account still signed in*.
- *never asks whether the account is still signed in over an index
  listener that failed or was aborted*.
- *starts clean on a retry after an index read refused while signed in:
  the wait, then the household*.
- *starts clean for the next account after an index read refused while
  signed in*.
- *still reads as none, without a word, when the rules refuse the index
  listener of an account that has signed out*, which was *still reads as
  none, without a word, when the rules refuse the index listener*. It now
  answers the session's question with *no*, and reads that the question
  was asked once, for the account the listeners serve.

On the emulators, `routes-arrival.smoke.spec.ts`, with the real
`AuthService` and a real sign-out: *never says the households could not
be loaded across a sign-out on /household, through the real AuthService*.
It opens `/household` for a signed-in account in no household, signs out,
and reads that no listener ending read as a failed read, that
`stillSignedInAs` never answered *yes* once the account had gone, and
that the notice's row was not drawn at any moment, a `MutationObserver`
watching the page throughout.

`failed-reads.smoke.spec.ts` carries a refusal the rules themselves send
to the page: *carries the rules' own permission-denied on a memberships
index to the household page as the notice and a Retry, never the set-up
form, for an account the auth double says is signed in*. The rules never
refuse an owner their own index, so the case reads another account's, and
its auth double names that account as the one signed in. It holds the
road from the rules' `permission-denied` to the notice, not the session's
question.

What the sign-out case can and cannot show: in the runs made, the index
listener heard no ending across the sign-out, the account effect having
closed the listeners first. The case would therefore not fail if the
session's question were taken out of the service. It holds that a real
sign-out on the page does not draw the row. The branch that reads a
refusal after a sign-out as `none` is held by the unit case alone.

The literal `AuthService` doubles of the specs that run the real
`HouseholdService` gained `stillSignedInAs`, answered from the SDK's
session of the spec's own client: `household.service.smoke.spec.ts`,
`household-ledger.service.smoke.spec.ts`,
`household-plans.service.smoke.spec.ts` and
`account-deletion.smoke.spec.ts`. `MockAuthService` already answered it.

`household.component.spec.ts` gained nothing. It fakes the service's
signals, and to the page this state is the one its *with the memberships
read failed* cases already hold.

## What was rejected

- **A sixth status** for a refusal while signed in. `unavailable` and
  `membershipsFailed` already draw the right row with the right button,
  as 0267 found for the failed read.
- **Reading the auth signals.** They lag a sign-out, and would call the
  departing account signed in at the moment its refusal arrives.
- **Treating every refusal as a failed read.** A sign-out whose refusal
  did reach the listener would then show *Your households couldn't be
  loaded.* on the way out.
- **Warning about the refusal.** 0204's quiet for a refusal stands; the
  page's notice is what says it.

## Consequences

- A member whose memberships read is refused while they are signed in is
  told the households could not be loaded and can retry. Nobody is
  offered a set-up form over memberships that were never heard.
- An account in no household reads the same notice for such a refusal,
  and its set-up form once a read answers.
- A household already shown is taken off the page by such a refusal, as
  by any failed memberships read (0267).
- A sign-out is as quiet as it was, and reads as no household.
- `HouseholdService` now calls `AuthService.stillSignedInAs`. A spec that
  runs the real service over a literal auth double must answer it.

## Departures from the issue and the plan

- **No page case was added.** The plan asked for one in
  `household.component.spec.ts`. The page reads the service's signals,
  which that spec fakes, and the state is the existing failed one.
- **Five service cases, not a split of one.** The plan split the refused
  case in two. The signed-out half is the old case re-pinned; the
  signed-in half is five cases, the session's question never being asked
  for other endings among them.
- **The sign-out smoke case asserts more than the row.** Beside the row
  it reads every listener ending and every answer the session gave, since
  the row alone would pass for any reason.

## What the browser runs found

Journey 203 of [e2e.md](../e2e.md), read on 2026-12-22 at 1024 by 768
on the tree at `5c16c018`, with the browser pane out of view;
diagnostic-grade, the refusal a stand-in in the page, made through the
read and on the listener, with Alex signed in and `stillSignedInAs`
answering true. The page showed one box with *Your households couldn't
be loaded.* and *Retry*, the only button, 720 of 720px, in English,
Japanese and Traditional Chinese; no set-up form, no switcher, and
nothing in the console. A real Enter on *Retry* kept the box and focus on
the button while the read was still refused, and showed the member view
with focus on the overview's heading once it was let through.

It also made three readings
[0267](0267-a-failed-memberships-read-is-unavailable-not-none.md) lists
as not made. `/household/chen-home` was kept through the refusal and
through *Retry*, `history.length` unchanged. A set-up the viewer had
opened from the switcher gave way to the box and came back on *Retry*.
And with two households, Alex having accepted the seed's invite to *Trip
fund*, the box stood with no switcher, the index still holding both, the
address `/household/trip-fund`, and *Retry* returned that household.

A real sign-out through the header's menu, from `/household`: the page
left for `/login`, an observer on the body saw seven batches and the box
in none, no listener ending was heard and the session was never asked,
as *Why a sign-out cannot show the row* says of the ordinary course.

One thing met on the way: a refusal that takes the member view from
under a focused control leaves focus on the body. The landing on *Retry*
is an action's; a failure that arrives on its own has none.
*Taken up by
[0296](0296-a-control-that-leaves-by-itself-hands-its-focus-on.md):
focus the refusal drops goes to the notice's *Retry*, or to what stands in for
it. Focus standing anywhere else is left as it is.*

Not read: a refusal made by the emulator's rules, a refusal that reaches
the listener after a sign-out, *Reload page* under a refusal, and the
native app.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms at 1024 by 768: the nine steps again with the same
stand-ins, *Retry* pressed by a real Tab and Enter in the first refusal
and by a real click under `/household/chen-home`, over the opened set-up
and with two households. The box read 720px by 64 in the three languages,
the language set through the account's preference; each address was kept,
the first in the same history entry; the set-up came back with focus on
its first heading; *Trip fund* came back with its switcher, and was left
again. The real sign-out, by keys and last in the run: `/login`, ten
batches seen and the box in none, no listener ending heard and the session
never asked. Focus fell to the body again where the refusal took the
member view from under *Rename*. Not read: what the paragraph above lists,
and 320px.

## Known gaps

- **The own-member listener's refusal still reads as no household.** A
  member removed from a household is rightly refused there, and telling
  that refusal from a fault needs more than the auth state. It is left as
  it was, by decision.
- **What Firestore reports when a token refresh fails while the session
  stands is not known.** If it ends the listener with a refusal, the page
  now says the read failed; if with another code, it already did. Neither
  was driven.
  *Narrowed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  it was driven for a refresh that fails for want of a network. The note at
  the end has what was heard.*
- **The emulator cannot refuse an owner their own index.** The rules
  never do, so the smoke case refuses another account's index and has
  its auth double call that account signed in. No emulator case drives a
  refusal on a signed-in account's own index with the real `AuthService`;
  the unit cases refuse it by a double.
- **The sign-out smoke case does not prove the session's question**, as
  said above: the listeners are closed before any ending is heard.
- **Not driven on a device.**

*2026-12-31:* what a listener hears while the token cannot be refreshed and
the session stands was tried on the emulators
([0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md)).
With the token expired, every refresh failing as a network error and the
stream reopened, the SDK asked for a token again and again and ended no
listener, with a refusal or with any other code. A plain listener's last
answer came from the cache; the household and its members stood as last
answered, so the page has no failure to say. Once a refresh succeeded the
listeners heard what had changed meanwhile. A refresh the server itself
refuses, for a revoked or a disabled account, was not driven.
