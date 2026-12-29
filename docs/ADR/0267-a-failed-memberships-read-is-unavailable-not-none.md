# 267. A failed memberships read is unavailable, not none

**Status:** Accepted, implemented · **Date:** 2026-12-21 · **Issues:** #675

Reference documentation lives in [../household.md](../household.md),
[../page-states.md](../page-states.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

When the read of an account's memberships, `users/<uid>/households`,
failed, `/household` showed its set-up form, *Start a household*, to a
member, with no *Retry* and no *Reload page*. Now the page says *Your
households couldn't be loaded.*, with the *Retry* or *Reload page* every
other failed read has, and offers no set-up over memberships it never
heard. The finding is a row of tracker #622, from its follow-up bundle
#675.

Closes a gap of
[0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md):
`/household` showing its set-up form to a member whose memberships read
failed.

Keeps
[0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md)'s
pass-over of a refusal and of a sign-out's abort, 0251's *Reload page* on a
client that shut down, and
[0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)'s
focus after *Retry*.

## Context

`HouseholdService.open` answered any error on the index listener by
writing an empty index. The status then read `none`, the word for an
account in no household, and the page drew its set-up. The page's failed
notice belonged to the status `unavailable`, reached only when the index
had answered and the selected household's own read then failed. 0251 read
both the client that shut down and a refused read ending in the set-up
form, and left it for a follow-up. The error path did not ask whether the
index had answered, so a failure after an answer ended the same way.

## Decision

### The index's error path tells a failed read from a sign-out

`indexListenerFailed` in `household.service.ts` warns as before, then asks
`readFailed(error) || client.gone()`:

- **A failed read**, any code but a refusal or an abort, **or any ending
  on a client that shut down**, sets a private `indexFailed` signal, closes
  the selected household's listeners and leaves the index as it last
  answered, or unanswered. A gone client's listeners end `aborted`, or
  `failed-precondition` as they open; an abort alone would pass for a
  sign-out, so the client's own state is asked.
- **A rules refusal** on a client that stands reads `none` and warns
  nothing, as before.
  *Amended by
  [0269](0269-a-memberships-read-refused-while-signed-in-is-unavailable.md):
  a refusal that reaches an account still signed in is a failed read and
  reads `unavailable`; one that follows a sign-out reads `none`.*
- **An abort on a client that stands**, the shape of a sign-out, warns
  once and reads `none`, as before.

### No sixth status: `unavailable` covers it

`status` returns `unavailable` while `indexFailed` is set, before it asks
anything of the index. The signal is public, read-only, as
`membershipsFailed`. Only `closeListeners` clears it, so a retry and an
account change both start clean.

### Nothing opens while the index stands failed

The error path resets `followed`, the household the listeners were
pointed at, and `followSelection` returns at once while the signal is set.
A selection made meanwhile opens no listener; a retry opens every listener
afresh.

### After an error that follows an answer

`memberships()` and `selectedHouseholdId()` keep their values.
`household()` reads null and `members()` empty, their listeners closed. The received-invites listener is its own read and
stays open. `lostAccess()` stays false.

*Amended by
[0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
this is what a refusal while signed in and an ending on a client that shut
down still do. A failed read that follows an answer is held and never
reaches the error path.*

### The page

- **The notice wins.** `view` returns `unavailable` whenever
  `membershipsFailed()` is set, before it considers a set-up the viewer
  had opened from the switcher: the set-up judges its limit by memberships
  nobody can vouch for then.
- **The words are the memberships' own.** The notice's row reads
  `household.membershipsUnavailable` where it read `household.unavailable`:
  *Your household couldn't be loaded.* would be wrong to an account that
  has none.
- **The address is kept.** When the read failed with nothing selected,
  the page hands its address follower and its selection follower `loading`
  in the status's place, the index unheard. `/household/<id>` is then not
  replaced by `/household`, and *Retry* lands on the household asked for.
  The address falls back only once a retried index answers without that
  household.
- **No switcher.** The header's switcher is drawn only while
  `membershipsFailed()` is false. The index keeps what it last answered,
  so the switcher would otherwise stand above the notice with those
  households and *Start or join another household* in it. A choice there
  opened a set-up behind the notice, or asked the service for a household
  while its listeners were closed, and left a request for focus that
  could not complete. The switcher comes back once the read is heard. It
  stood there at first; the review found it, and `3f82b43e` took it away.
- **No tidy.** The page's once-a-visit tidy of lost memberships is handed
  a failed read as it is handed *offline*: nothing is asked, and the
  visit's tidy is not spent. It runs once a retried read answers.

### The page is not the only reader, and the others cannot be reached

`household-setup`, `household-members` and `household-plans` read the
service's signals too. They mount only under the page's `setup` and
`member` views, and neither is drawn while the memberships read stands
failed, so none of them sees the failed state.

### The words

| Key | en | ja | tc |
|---|---|---|---|
| `household.membershipsUnavailable` | *Your households couldn't be loaded.* | 世帯の一覧を読み込めませんでした。 | 無法載入家庭清單。 |

English tells the two sentences apart by the plural. Japanese and
Traditional Chinese mark no plural, and *世帯を読み込めませんでした。* and
*無法載入家庭。* are already `household.unavailable`, so the new sentence
says *the list of households*.

### Where it is held

`household.service.spec.ts`:

- *reads as unavailable, with one warning and never as none, when the
  index listener fails before it answered*, which replaces *reads as none,
  quietly, when the index listener fails*.
- *keeps the answered memberships, closes the household it followed and
  reads as unavailable when the index listener fails after an answer*.
- *opens no household listener for a selection made while the index read
  stands failed*.
- *reads an index listener aborted on a client that shut down as
  unavailable, where the abort alone would pass for a sign-out*.
- *reads an index listener refused as it opens on a client that shut down
  as unavailable*, with `failed-precondition`.
- *still reads as none, without a word, when the rules refuse the index
  listener* and *still reads as none when the index listener is aborted on
  a client that stands, as a sign-out aborts it*.
- *starts clean on a retry after a failed index read: the wait, then the
  household* and *starts clean for the next account after a failed index
  read*.

`household.component.spec.ts`:

- Under *with the memberships read failed*: *says the households could not
  be loaded, with a retry, and never offers the setup*; *keeps the
  sentence for one household when that household is what failed*; *shows
  the notice, not the setup, over a setup the viewer had opened beside a
  household*; *leaves a setup the viewer had opened open through a
  retried read that fails unheard and a second retry that answers*;
  *offers no switcher while the read stands failed after it answered, so
  neither another household nor the setup is chosen from memberships
  nobody can vouch for, and offers it again once the read is heard*; the
  catalog's words with *Retry* and then *Reload page*, and the device's
  sentence, in en, ja and tc; *reconnects on Retry, and lands
  focus on the household that comes in*; *lands focus on the retry that
  came back when the memberships read fails again*; and *reads Reload page
  on a client that shut down, which reloads and reconnects nothing*.
- Under *with the memberships read failed before it answered*: *keeps the
  address: an index never heard says nothing against the household asked
  for*; *lands a retry on the household the address asked for*; and *falls
  back to /household only once a retried index answers without that
  household*.
- *leaves the address alone when the memberships read fails after it
  answered: the selection still stands, as it did before a failed read was
  told from an empty index*, a pin of what already held; and, under
  *through a retry*, *keeps the address when the retried memberships read
  fails before it answers: nothing selected under a failed read is no
  move*, which holds the line that hands such a read to the two followers
  as unheard.
- *is not looked for on a failed memberships read, which does not spend
  the visit's tidy: it runs once a retried read answers*, and *is not
  looked for when the memberships read fails after a household was shown
  offline, nor for a loss seen before it*.

On the emulators, `failed-reads.smoke.spec.ts`:

- *says the households could not be loaded, with a Retry and no set-up
  form, when the memberships read fails, and shows the household after the
  Retry*: the read is refused by a stand-in before it reaches the SDK, and
  the *Retry* opens one listener on it.
- *says the households could not be loaded, with a Reload page, no Retry
  and no set-up form, on a client that shut down*: the client is
  terminated.

`npm run i18n:check`.

## What was rejected

- **A sixth status** for a memberships read that failed, as 0251's gap
  proposed. `unavailable` already draws the notice, its button and its
  focus; one signal beside it says which sentence.
- **The set-up left open over the notice.** It judges the limit on
  households by memberships nobody can vouch for then.
- **The switcher left above the notice.** Built first; a choice made from
  it acted on memberships nobody can vouch for, behind the notice.

## Consequences

- A member whose memberships read fails is told so and can retry, or
  reload on a client that shut down.
- An account with no household reads *Your households couldn't be loaded.*
  when its read fails, and its set-up form only once a read answers.
- A household already shown is taken off the page when the index listener
  fails after it: the notice stands in its place until a retry.
- Under the notice a member of two households cannot switch, nor open the
  set-up, until a retry is heard.
- A sign-out and a rules refusal are as quiet as they were.

## Departures from the issues and the plan

- **The page is not the only reader of the signals.** The plan said it
  was; three child components read the service too, and are unreachable
  in the failed state.
- **The notice wins over an opened set-up.** The plan did not name the
  case.
- **`followSelection` in the service is guarded, and the error path
  resets `followed`,** so that a selection made under a failed index
  opens no listener. The plan closed the listeners and named neither.
- **The page hands its two followers `loading`** when the read failed
  with nothing selected. The plan gave `followAddress` the signal to read
  for itself.
- **No tidy at all on a failed read.** The plan held back the tidy's
  question; the code hands the tidy the failed read as it hands it
  *offline*, so a loss seen before the failure is not tidied either.
- **`failed-precondition` on a gone client is pinned** by a case of its
  own, beside the abort.

## What the browser runs found

Journey 202 of [e2e.md](../e2e.md), read on 2026-12-21 at 320 by
700 with the browser pane out of view; diagnostic-grade, the read failed
by a stand-in in the page and the client that shut down by
`ClientGoneService.mark()`. The page showed one box with *Your households
couldn't be loaded.* and *Retry*, no set-up form, the address still
`/household`, in English, Japanese and Traditional Chinese, 288 of 288px
in each. A real click on *Retry* kept the box and focus on the button
while the read still failed, and showed the member view with focus on the
overview's heading once it was let through; on the marked client the
button read *Reload page* and the reload landed in the member view.

A second reading followed `3f82b43e`, on the tree at `6ee3c261` with the
same stand-in: the status `unavailable`, the box with its sentence,
*Retry* the only button in the page, no set-up form, no member view and
no switcher; and on *Retry* with the read let through, the member view,
focus on `h2.overview-title` and the address `/household`. Alex has one
household, so no switcher stood there before the fix either; its absence
with two households is held by the spec only.

Not read: a client shut down by clearing the site's storage,
`/household/<id>` kept through a retry, a failure after an answer with
two households, and the native app's words.

Journey 203 has since read `/household/<id>` kept through a retry and a
failure with two households. Read on 2026-12-23, out of view, on the
tree at `88970142`: a client that really shut down, the origin's
Firestore database deleted from under the open page with no stand-in.
The page showed the same sentence with *Reload page* alone, no set-up
form and no switcher, and the reload landed in the member view. Not
read: the native app's words, and any of it with the pane in view.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms: the five steps of journey 202, the first four with
the stand-in and real clicks on *Retry*, the fifth with the origin's
Firestore database deleted from under the open page. The box stood 52 ms
after the request, with *Reload page* alone, in Japanese and Traditional
Chinese too, and a real click on *Reload page* landed in the member view
by a navigation of type `reload`. Not read: the native app's words.

## Known gaps

- **A household on show is replaced by the notice** when the index
  listener fails after an answer. The household's own listeners are
  closed with it, where
  [0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)
  keeps a list's rows after such a failure and marks them old.
  *Closed by
  [0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  the memberships read and the household's three are held, so a failed
  read that follows an answer keeps the household under the shell's stale
  line. A refusal while signed in and a shutdown still draw the notice.*
- **The received invites are still listened for** under the notice.
- **A rules refusal of the index on an account still signed in reads as
  no household**, and the page draws its set-up. That is by decision, 0204's
  pass-over of a refusal kept; it is listed for a follow-up.
  *Closed by
  [0269](0269-a-memberships-read-refused-while-signed-in-is-unavailable.md):
  the index's error path asks the SDK's session for a refusal, and one
  that reaches an account still signed in reads `unavailable`, with
  *Retry*.*
- **The smoke case refuses the read by a stand-in**, before the SDK. A
  failure the server itself sends was not driven.
- **Not driven on a device.** The device's sentence, *Close the app and
  open it again.*, is the spec's.
