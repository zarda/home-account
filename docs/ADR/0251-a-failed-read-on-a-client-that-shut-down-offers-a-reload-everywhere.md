# 251. A failed read on a client that shut down offers a reload, everywhere

**Status:** Accepted, implemented · **Date:** 2026-12-18 · **Issues:** #638

Reference documentation lives in [../page-states.md](../page-states.md),
[../insights.md](../insights.md), [../one-shot-reads.md](../one-shot-reads.md),
[../household.md](../household.md), [../accessibility.md](../accessibility.md),
[../i18n.md](../i18n.md), [../testing.md](../testing.md) and
[../e2e.md](../e2e.md).

Once the browser has dropped the app's local database, no read can answer
until the page is reloaded. Every failed state in the app now knows that:
its button reads *Reload page* and reloads, where it used to read *Retry*
and fail again as often as it was pressed. In the native app, which has no
page to reload, the button is not drawn and the sentence goes on to say
*Close the app and open it again.* The transaction list and its totals,
which are built on one-shot reads, now fail at once on such a client too.
The finding is a row of tracker #622.

One page is not covered. `/household` never reaches its failed state when
the read of the account's memberships fails: it shows its set-up form,
*Start a household*, to a member, with no *Reload page*
([Known gaps](#known-gaps)).

Closes a gap of
[0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md):
on a gone client every failed state but the Patterns tab's offered a
*Retry* that could only fail again.

It narrows another of that record's, that one-shot reads on a gone client
are not guarded: the page read and the count now are, and the rest are
not.

## Context

0214 made every live read on a gone client end at once with
`failed-precondition`, so a page shows its failed state and never a
spinner. It taught one surface what to offer then: the Spending Patterns
tab read `FirestoreService.clientGone` and drew *Reload page* through the
`PAGE_RELOAD` seam, or, on a device, a sentence with no button.

Everything else was left as it was and written down:

- **`app-load-failed` had one action.** Budgets, Recurring, Goals, the
  category manager, Reports, Forecast, the dashboard's totals and its
  Recent Transactions card, import history and the saved answers all drew
  *Retry* on a gone client. A press opened a read on the same client and
  drew the same state.
- **Three surfaces draw a failed row of their own,** not the component:
  the transaction list (its first load and each edge), the period totals
  on `/transactions` (the desktop block and the phone line) and the
  household page's notice. Each offered *Retry*.
- **The Patterns banner's refresh** stands over cards that loaded before
  the shutdown. On a gone client it opened nothing and cleared them.
- **`/transactions` is not built on a listener.** Its list reads pages
  with `getPage` and its totals count first with `countDocuments`. Neither
  was guarded, and a read asked of a client whose storage was cleared is
  the question 0214 found a listener never gets an answer to.

The issue left one thing to decide: offer the reload in each failed state,
or once in the shell. The owner chose every failed state. A page that
still shows the rows it had gains nothing new from this record.

## Decision

### One small service knows the client is gone

`ClientGoneService` (`core/services/client-gone.service.ts`), provided in
root, holds:

| Member | What it is |
|---|---|
| `gone` | a read-only signal, true once the client has shut down and never false again |
| `canReload` | false in the native app, where `PAGE_RELOAD` is null |
| `mark()` | records the shutdown |
| `reload()` | calls `PAGE_RELOAD`; does nothing on a device |

`FirestoreService` calls `mark()` on the two signs 0214 named, an open
listener ending `aborted` and a listener refused as it opens with
`failed-precondition`, and its `clientGone` is now this service's `gone`.
The flag stands apart from `FirestoreService` so that reading it builds no
Firestore client: a spec that mounts a failed state needs no Firestore
double.

### `app-load-failed` reads it, so every caller is covered at once

- **On the web, gone:** the button reads `common.reloadPage`, *Reload
  page*, under the same icon and described by the same sentence. It says
  so over an `actionLabel` the page passed for its retry. A press reloads
  and emits no `retry`.
- **In the native app, gone:** no button. The alert goes on, on a line of
  its own, with `common.reopenApp`, *Close the app and open it again.*
- **`showAction` false** is unchanged either way: the sentence alone.
  *Amended by
  [0296](0296-a-control-that-leaves-by-itself-hands-its-focus-on.md):
  in the native app on a gone client that sentence is the landing too. It is
  still drawn alone.*
- **A client that goes while the state is up** swaps the button in place.

The page's own sentence stays. A reader is still told which read failed,
and the action beside it is the one that can work.

### Focus lands on `.load-failed-landing`

A page hands focus back to the failed state when a retried read fails
again (0214, *Focus after Retry*). That landing was the class
`load-failed-retry`. In the native app on a gone client there is no button
to carry it, so the landing has a class of its own:
`load-failed-landing` is on the button while there is one, and otherwise
on the sentence, which then takes `tabindex="-1"` so that code can focus
it and Tab still passes it by. Every page's hand-off list ends at
`.load-failed-landing`: Budgets, Recurring, Goals, the category manager,
import history, the saved answers, Reports, Forecast, the dashboard's
period and its cards, the transaction list and the household page. The
button keeps `load-failed-retry` for its layout and for specs.

### The words

`common.reloadPage` and `common.reopenApp` are new in the three catalogs,
and `insights.reload` leaves all three. The Patterns tab keeps its fuller
sentences, `insights.clientGoneTitle` and `insights.clientGoneReopen`,
since they say what happened to the whole tab; its failed state passes no
label any more and takes the component's *Reload page*.

### The rows that are not the component

| Surface | On the web, gone | In the native app, gone |
|---|---|---|
| The transaction list's first-load row | *Reload page* in place of *Retry* | the alert goes on with the reopen words, no button |
| The list's two edge rows | *Couldn't load transactions · Reload page* | the sentence and the reopen words, as an alert, no button |
| The period totals, desktop and phone | *Reload page* in place of *Retry* | the reopen words as a second note |
| `/household`'s notice | the one button reads *Reload page* and reloads | the alert goes on with the reopen words, no button |
| The Patterns banner's refresh | an icon button named *Reload page*, which reloads | not drawn; the cards stay |

The list emits `reloadPage` and its page reloads, by the handler its own
totals use. The household notice is **one** button whose words and press
follow the client, so focus resting on it stays on it when the client goes
under it. The notice is drawn only where the memberships have answered and
the household's own read then fails; a page entered after the shutdown
does not get that far ([Known gaps](#known-gaps)). The list's three rows
and the totals' two draw *Retry* and *Reload page* as two buttons, one or
the other.

### `getPage` and `countDocuments` refuse at once

On a client known gone both reject with the listeners'
`failed-precondition` before they ask the SDK. `/transactions` then shows
its failed row, and `PeriodTotalsService` reaches *unavailable* where it
would have stayed *computing*. Neither read ever **sets** the flag: a
`failed-precondition` the SDK answers a query with can mean a missing
index, and marking the client gone on it would send a reader to a reload
that mends nothing.

### Where it is held

- **The service.** `client-gone.service.spec.ts`: false at first and true
  for good, a signal nothing outside can write, and the reload on the web
  and on a device.
- **The seam.** `firestore.service.spec.ts`, *clientGone*: the flag is
  the service's; `getPage` and `countDocuments` reject on a client known
  gone and ask the SDK for nothing, are still handed to the SDK on a
  running client, and leave the flag down over a `failed-precondition` of
  their own. `period-totals.service.spec.ts`, *PeriodTotalsService over
  the real FirestoreService, on a client that shut down*: *unavailable* at
  once, and again after its Retry.
- **The component.** `load-failed.component.spec.ts`, *once the client
  has shut down*: the button's words in en, ja and tc, the reload with no
  `retry`, the page's own label overridden, the swap in place, a state
  with no action left alone, the device's sentence and landing, a 240px
  host at text size 1.3, and axe.
- **The rows.** *once the client has shut down* in
  `transaction-list.component.spec.ts` and
  `transactions.component.spec.ts`; *unavailable, once the client has
  shut down* in `household.component.spec.ts`, with the button kept under
  focus; `insights-tab.component.spec.ts`, *turns the banner's refresh
  into a reload on a tab that had loaded before the shutdown, since a
  refresh would only clear its cards*.
- **The pages.** `failed-reads.spec.ts`, over each of its six surfaces:
  *offers Reload page, with focus on it, when the retried read finds the
  client gone, and the reload opens no listener* and *hands focus to the
  sentence, which says to open the app again, when the retried read finds
  the client gone on a device*.
- **On the emulators.** `failed-reads.smoke.spec.ts` terminates the real
  client under Budgets, Goals, the dashboard and `/transactions`: each
  offers *Reload page* and no *Retry*, and a press reaches the
  `PAGE_RELOAD` double once. A real reload would abort the Karma run, so
  every spec that can press the button provides that double.
- **In a browser.** Journey 182 in [../e2e.md](../e2e.md), run on the
  emulators in the desktop browser pane, out of view, and read from the
  DOM. Steps 1 to 3 passed: every page opened after the shutdown read
  its sentence with *Reload page* and no *Retry*; a page that was open
  kept its rows; and a real reload on `/budgets` drew the budgets again.
  Step 4 did not: `/household` showed its set-up form
  ([Known gaps](#known-gaps)). Not read: the Spending Patterns tab,
  Reports' other tabs one by one, and the native app.

## What was rejected

- **One line in the shell and the failed states left alone.** The issue's
  second option, and the owner's to turn down. It would leave a *Retry*
  that cannot work on every page, beside a line that says to do something
  else.
- **Letting `getPage` or `countDocuments` set the flag.** Their
  `failed-precondition` is ambiguous in a way a listener's refusal as it
  opens is not.
- **One button with a ternary on the list's and the totals' rows,** as
  the household notice has. `icon-labels:check` reads a button's name
  from its template, and cannot follow a name that is one of two keys
  across the list and its page. Two buttons keep each name where the gate
  reads it.

## Consequences

- On a gone client no failed state offers an action that cannot succeed.
  That is not yet true of every surface, which is what #638 asks:
  `/household`, entered on such a client, draws no failed state and
  offers *Create household* ([Known gaps](#known-gaps)).
- A new page that uses `app-load-failed` needs nothing for this. A page
  that draws a failed row of its own reads `ClientGoneService` and offers
  the reload itself.
- Focus hand-offs name `.load-failed-landing`, not the button.
- The shell's stale line takes the same swap
  ([0252](0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)).

## Departures from the issue and the plan

- **The household notice is one button, not two.** The first build drew
  two, and a review found focus falling to the document when the client
  went under a focused *Retry*.
- **`/transactions` is covered,** which the issue's criteria did not
  name: its reads are one-shot, and the guard on them is what gives the
  page a failed row to offer the reload from.
- **The smoke holds four pages,** `/transactions` beside the three the
  issue asked for.

## Known gaps

- **`/household` shows its set-up form to a member whose memberships
  read failed.** `HouseholdService.open` answers an error on the index
  read, `users/<uid>/households`, by setting the index to an empty list.
  The status is then `none`, the word for an account with no household,
  and the page draws *Start a household* over *Create household*, with no
  failed state and no *Reload page*. The page's failed notice belongs to
  the status `unavailable`, which is reached only when the index answered
  and the household's own read then failed. Journey 182 read it on a
  client that shut down, and again on a client that runs with that one
  read refused by a stand-in. It is older than this record, which left
  the household's reads as they were, and it needs a status of its own
  for a memberships read that failed; it is left for a follow-up issue.
  The error path does not ask whether the index had answered, so by the
  code a failure after an answer ends the same way; no browser run read
  that.
  *Closed by
  [0267](0267-a-failed-memberships-read-is-unavailable-not-none.md):
  a failed memberships read reads `unavailable`, with no status of its
  own, and the page says so with a *Retry* or a *Reload page*.*
- **The list's and the totals' rows drop focus if the client goes under a
  focused *Retry*.** The button under focus is removed and its
  replacement is another element, so focus falls to the document. The
  household notice does not, being one button.
  *Closed by
  [0296](0296-a-control-that-leaves-by-itself-hands-its-focus-on.md):
  focus goes from *Retry* to the *Reload page* that takes its place. In the
  native app it goes to the list's sentence, or to the totals' own group.*
- **The list's alert in the native app reads two sentences with no stop
  between them:** *Couldn't load transactions Close the app and open it
  again.* The first has no terminal mark of its own.
  *Closed by
  [0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  the first sentence is drawn as `joinSentences` leaves it, with the
  catalog's stop, at all five sites that draw the pair.*
- **In the native app `app-load-failed` removes the button under focus**
  when the client goes while the state is up. The sentence becomes the
  landing, and nothing moves focus to it at that moment.
  *Closed by
  [0296](0296-a-control-that-leaves-by-itself-hands-its-focus-on.md):
  the component hands focus to the sentence when the button that held it
  leaves.*
- **Writes on a gone client are not guarded,** and neither is any
  one-shot read but the page read and the count.
  *Closed by
  [0328](0328-a-client-known-gone-refuses-every-read-and-write-a-save-it-refused-says-to-reload-and-the-shells-line-offers-the-reload-where-no-failed-state-does.md):
  every read and write asks whether the client has gone and is refused at once
  where it has.*
- **A page that still shows what it had is told nothing** until a read of
  its own fails, or one of its held reads goes stale (0252).
  *Closed by
  [0328](0328-a-client-known-gone-refuses-every-read-and-write-a-save-it-refused-says-to-reload-and-the-shells-line-offers-the-reload-where-no-failed-state-does.md):
  the shell's line says it, with the reload, wherever no failed state on the
  page already does.*
- **Not driven on a device.** The native words and the missing button are
  the specs'; no simulator run was made.

*2026-12-31:* One button with two names is still rejected.
[0329](0329-a-retry-and-the-shells-refresh-open-the-same-reads-the-failed-and-the-stale-alike-and-focus-follows-the-one-that-was-pressed.md)
joins what the page's *Retry* and the shell's *Refresh* do, not the buttons:
each keeps its word and its place. On a client that has shut down the page's
still reads *Reload page*, as here.
