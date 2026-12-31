# 296. A control that leaves by itself hands its focus on

**Status:** Accepted · **Date:** 2026-12-27 · **Issues:** #675, #685

Reference documentation lives in [../page-states.md](../page-states.md),
[../household.md](../household.md), [../insights.md](../insights.md),
[../accessibility.md](../accessibility.md) and [../e2e.md](../e2e.md).

A control can leave the page with nobody pressing anything, and take focus
with it. Two cases of that are taken here. When the browser drops the app's
local database, a failed state's *Retry* gives way to *Reload page*, or in
the native app to no button at all, and a reader whose focus stood on that
*Retry* was left on the document. Focus now goes to the *Reload page* that
took the button's place, or to the sentence where there is no page to
reload. And when the read of an account's households fails while the page
shows one, the member view, the setup and the switcher leave for a notice,
and focus on a control in any of them fell to the document too. It now goes
to the notice's *Retry*, or to what stands in for it. In both cases focus
moves only where the change dropped it: focus standing anywhere else, or
nowhere, is left as it is.

Closes two gaps of
[0251](0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md):
the transaction list's and the totals' rows dropping focus when the client
goes under a focused *Retry*, and `app-load-failed` removing the button
under focus in the native app with nothing moving focus to its sentence.

Amends 0251 on a state with no action. That record left `showAction` false
as the sentence alone and no landing. In the native app on a gone client
that sentence is now the landing too, with an action or without.

Keeps 0251's rejection of one button with two names on the list's and the
totals' rows. *Retry* and *Reload page* stay two buttons there, and focus is
handed from one to the other.

Takes up what the browser runs of
[0269](0269-a-memberships-read-refused-while-signed-in-is-unavailable.md)
found and that record did not list among what it left: a refusal that takes
the member view from under a focused control leaves focus on the body. The
landing on *Retry* was an action's, it says, and a failure that arrives on
its own had none.

Applies
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)'s
one focus helper: every hand-off here is a call of `focusWhenRendered` with
`onlyIfDropped`, and lands on `.load-failed-landing` wherever the surface has
one.

## Context

**A client that shut down.** `ClientGoneService.gone` turns true once, when
`FirestoreService` learns that the client has shut down, and never turns
false. Every failed state reads it (0251). `canReload` is false in the native
app, which has no page to reload. The change arrives with no press: a reader
can be standing on *Retry* when it does.

What became of focus depended on how each surface drew the swap:

| Surface | On the web | In the native app |
|---|---|---|
| `app-load-failed` | one button, its words changed: focus stayed | the button left: focus fell |
| `/household`'s notice | one button: focus stayed | the button left: focus fell |
| The transaction list's three failed rows | another button: focus fell | the button left: focus fell |
| The totals on `/transactions`, desktop and phone | another button: focus fell | the button left: focus fell |
| Insights' failed state | another `app-load-failed`: focus fell | another `app-load-failed`: focus fell |
| Insights' banner, over cards that had loaded | another button: focus fell | the button left: focus fell |

0251 recorded the list, the totals and `app-load-failed`. It did not record
Insights. That tab's template held three `app-load-failed`, one for a failure
on a running client and two for a gone one, so the component's own care for
its button did not help there: the whole state was replaced.

The place to land was there already. `.load-failed-landing` marks where a
page hands focus after a retry that failed again: the button while there is
one, else the sentence with `tabindex="-1"` (0251). Nothing moved focus to it
at the moment the button left. The transaction list had the shape of an
answer: `focusRetryInPlaceOfRows` hands focus to its *Retry* when a load that
fails takes the rows away from under focus.

**A household read that fails.** When the memberships read,
`users/<uid>/households`, fails, `HouseholdComponent.view` reads
`unavailable` whatever the page showed. The member view or the setup leaves
for the notice, and the switcher leaves in the same render, being drawn only
while `membershipsFailed()` is false
([0267](0267-a-failed-memberships-read-is-unavailable-not-none.md)). The page
moved focus for a swap that something had asked for through
`HouseholdPageFocus`: an action, a switch, or its own handling of a lost
household. A failure asks for nothing, so nothing was armed. 0269's journey
read the result twice: focus on the body after the refusal, the second time
from *Rename*.

The two are one fault: the reader pressed nothing, and the control they
stood on was gone with nothing said of where they stood now.

## Decision

### Focus is read before the render, and moved only when the change dropped it

Each hand-off is an effect in the component's constructor, and each does the
same two things.

- **It reads where focus stands as the change is first seen,** before the
  render that takes the control away. After that render
  `document.activeElement` is the body, and says nothing of where focus had
  been. Unless focus was on the control that leaves, or for the household
  inside the page, nothing is armed.
- **It lands through `focusWhenRendered` with `onlyIfDropped`,** once the
  render has settled. A control that stayed keeps its focus, and so does one
  the reader has moved to by then.

The first test is what keeps a reader whose focus was nowhere from being
moved. `onlyIfDropped` alone cannot tell them from a reader whose control has
just left: both stand on the body.

### Where focus lands when the client goes

| Surface | On the web | In the native app |
|---|---|---|
| The list's first-load row | its *Reload page* | the sentence |
| The list's edge rows, above and below | the row's *Reload page* | the sentence |
| The totals, desktop and phone | their *Reload page* | the totals' own group |
| `app-load-failed` | the same button, which never left | its sentence |
| `/household`'s notice | the same button | its sentence |
| Insights' failed state | the same button | its sentence |
| Insights' banner | its *Reload page* | the banner's sentence |

- **The list** (`focusInPlaceOfRetry`) finds the failed row that holds the
  focused button and lands in a row of the same kind:
  `.initial-error .load-failed-landing` for the first load's,
  `.edge-row:not(.initial-error) .load-failed-landing` for an edge's.
  `loadError` holds one value, so one failed row is on screen at a time, and
  the edges above and below need no selector each.
- **The totals** (`focusInPlaceOfRetryTotals`) try the reload button, then
  the slot or the line, which is where focus stands while a recount is out.
  The group is focusable from code and named, so on a device the totals need
  no landing of their own.
- **`app-load-failed`** (`focusSentenceInPlaceOfButton`) arms on a device
  alone. A page that uses it adds nothing.
- **The household notice** (`focusSentenceInPlaceOfRetry`) does the same for
  its own row, on a device alone.

### On a device the sentence is the landing, with an action or without

`app-load-failed` now asks two questions where it asked one. `unreachable`,
the client gone and no page to reload, puts `load-failed-landing` and
`tabindex="-1"` on the sentence. `reopens`, the same where the page also
offered an action, takes the button away and adds *Close the app and open it
again.* The words still follow `showAction`; the landing does not.

Insights needs the difference. On a device its message is
`insights.clientGoneReopen`, *This page lost its connection to your data.
Close the app and open it again.*, so it passes `showAction` false, or the
component would say the last sentence a second time. The page takes its
action away in the same turn as the client goes, and the focus that stood on
the button still needs a sentence to land on.

The other page that passes `showAction` is the dashboard, for the note that
heads AI Insights when the summary leaves a read out. On a gone client in the
native app its sentence is a landing without an action as well. Tab still
passes it by.

### Insights draws one failed state

The three `app-load-failed` of `insights-tab.component.html` are one. Its
message is bound to the three keys they had, `insights.errorTitle`,
`insights.clientGoneTitle` and `insights.clientGoneReopen`; its label is
*Try again* (`insights.retry`), which the component replaces with *Reload
page* on a gone client; and `showAction` is
`!needsReload() || canReload`. Every state reads as it did. On the web the
button now stays through the change, so there is no focus to hand on, and on
a device the component's own hand-off serves.

The banner over cards that loaded before the shutdown still draws its refresh
and its reload as two buttons, and `focusInPlaceOfRefresh` hands focus from
one to the other. On a device, where the banner draws neither, its sentence,
the months and the count the cards are based on, takes `load-failed-landing`
and `tabindex="-1"` once the client has gone, and only then.

### A household failure that arrives by itself lands like an action's

`HouseholdComponent` gains one effect on `view()`. It keeps the view it saw
last, and where that was the member view or the setup and the view is now
`unavailable`, `focusNoticeInPlaceOf` hands focus to
`.household-unavailable .load-failed-landing`, the landing an action's swap
to the notice already had. That is *Retry*, *Reload page* on a client that
shut down, or the sentence on a device.

- **What arms it is focus inside the page,** not focus inside the view. The
  switcher stands in the header, outside the view, and leaves in the same
  render, so focus on it is handed on as well.
- **Focus on the page's heading stays there.** The heading does not leave, so
  the change drops nothing, and `onlyIfDropped` answers it.
- **A first load that fails moves nothing.** It comes from the wait, which is
  neither view.
- **It asks nothing about a swap being waited for.** Only *Retry* names the
  notice as a view to land on, and a retry goes through the wait, so `land()`
  moves focus for it and this effect does not. A leave that is still waiting
  when the read fails names the setup, which is not what came in, and the
  focus it dropped is handed on here.

The rule is not kept in `HouseholdPageFocus`. That service holds a swap to
wait for, and here the notice is on screen in the render that takes the view
away: there is nothing to wait for. Its JSDoc names the failure as the fourth
thing that sets a landing, and says that it stores none.

### Where it is held

The cases for the client flip `ClientGoneService` under a focused button,
and beside each hand-off read that focus put elsewhere stays and that focus
nowhere moves nothing.

- **The component.** `load-failed.component.spec.ts`, under *on a device,
  under focus*: *hands focus from the button that leaves to the sentence*;
  *hands it to the sentence as well where the page takes its action away in
  the same turn*; *hands it on within the state whose button held it, and
  leaves another one on the page alone*; *leaves focus put elsewhere where it
  is*; *moves no focus where it stood nowhere*. Under *once the client has
  shut down*: *leaves a state with no action the sentence alone: no landing
  place on the web, and the landing place itself on a device*, and *swaps the
  retry for the reload in place when the client goes while the state is up*,
  which holds the web's one button and stood already.
- **The list.** `transaction-list.component.spec.ts`, under *once the client
  has shut down*, for the `initial`, `prev` and `next` rows: *hands focus
  from the ${error} row's Retry to ${replacement} when the client goes under
  it, ${where}*; *leaves focus put elsewhere where it is when the client goes
  with the ${error} row up, ${where}*; *moves no focus when the client goes
  with the ${error} row up and focus nowhere, ${where}*.
- **The totals.** `transactions.component.spec.ts`, under *Retry on
  unavailable totals (${placement})*, for the desktop and the phone: *hands
  focus from Retry to ${replacement} when the client goes under it,
  ${where}*, with the same two cases beside it.
- **The household notice.** `household.component.spec.ts`, under
  *unavailable, once the client has shut down*: *hands focus from the button
  that leaves to the sentence on a device when the client goes under it*. The
  web's button is held by a case that stood already, *keeps the button the
  reader is on when the client goes under it, so focus stays and it reads
  Reload page*.
- **Insights.** `insights-tab.component.spec.ts`, under *when the client goes
  under a focused control*: *keeps the failed state and its button through
  the change on the web, so focus stays and it reads Reload page*; *hands
  focus from the failed state's button to its sentence on a device, which
  says to open the app again once*; *hands focus from the banner's refresh to
  its reload on the web*; *hands focus from the banner's refresh to the
  banner's sentence on a device, focusable from code only then*.
- **The failed household read.** `household.component.spec.ts`, under *with
  the memberships read failed*:
  - *hands focus from a control in the member view to the notice's retry when
    the read fails by itself*, and the same from *a control in the setup* and
    from *the switcher, which leaves with the view*;
  - *hands focus to the notice's sentence on a device whose client has shut
    down, where there is no button*;
  - *leaves focus on the page heading, which stays, when the read fails by
    itself*; *leaves focus outside the page, or nowhere, as it is when the
    read fails by itself*; *moves nothing when the first load is what fails*;
  - *lands once on the retry that came back, when the retry of a read that
    failed by itself fails again*, which counts the calls of `focus` after
    the press and finds one;
  - *hands focus on when the read fails after a leave that landed on another
    household*, and *hands focus on when the read fails while a leave still
    waits for its swap*.

Before the change 18 of the cases for a client that goes failed: three of the
component's, six of the list's, four of the totals', one of the household
notice's and four of Insights'. Most found focus on the body, and the two of
Insights' failed state found another `app-load-failed` where the first had
stood. Of the ten for the failed household read, seven failed. The cases that
pin focus staying where it was passed before and after: they hold against a
landing that moves too much.

No catalog changed. `icon-labels:check` still reads the names of the list's
and the totals' buttons from their templates, which is why they stay two.

On the emulators, three cases of `failed-reads.smoke.spec.ts` read
`document.activeElement` on the real pages, opened through the real routes,
each on a client of its own:

- *hands focus from the member view's email field to the notice's Reload page
  when the client shuts down under the open household* terminates the client
  under a household it had made and drawn.
- *hands focus from the member view's email field to the notice's Retry when a
  stand-in stops the memberships listener of a running client* fails a
  listener that had answered from the emulator. The failure is the case's own:
  the rules never refuse an owner their own index, and the emulator ends no
  one listener of a healthy client.
- *hands focus from the transaction list's Retry, its first page failed by a
  stand-in on getPage, to the Reload page that takes its place when the client
  shuts down* has a double refuse the page read, and then a real shutdown,
  heard by a listener the page holds.

Each failed with its hand-off taken out, with focus on the body. The session
is a double in all three. The edge rows, the totals, Insights and everything
that differs on a device are held by the unit cases alone.

## What was rejected

- **One button for the list's rows and the totals'.** It would keep focus
  with no hand-off, as the household notice's does. 0251 turned it down
  because `icon-labels:check` reads a button's name from its template and
  cannot follow a name that is one of two keys across the list and its page.
  That still stands.
- **Moving focus whenever a state changes.** A reader in the filters, or one
  who has pressed nothing yet, would be taken to a failed row they were not
  using. The sentence is an alert, and that is what tells them.
- **`onlyIfDropped` with no reading beforehand.** It moves a reader whose
  focus was nowhere, on a page they had only opened.
- **Keeping three failed states on Insights and handing focus between
  them.** The component already keeps its button through the change on the
  web. One state lets it, and leaves the tab one hand-off to write and not
  two.
- **Letting the reopen words follow the landing.** On Insights the component
  would then say *Close the app and open it again.* after a message that ends
  with it.
- **Storing the failure as a swap in `HouseholdPageFocus`.** A swap waits for
  a view, and the notice is the view the page is already drawing.
- **Skipping the household's hand-off while a swap is awaited.** A read that
  failed during a leave would then leave focus on the body, the notice being
  no view that leave waits for.

## Consequences

- A reader on *Retry* when the client goes presses Enter on *Reload page*, or
  in the native app stands on the sentence that says what to do. A reader on
  a control of the household page when its read fails stands on the notice's
  *Retry*.
- A client that shuts down while `/household` shows a household ends its
  memberships read, so on the web focus lands on *Reload page*.
- **A change made elsewhere can now move focus on `/household`,** where it
  ends in a failed read. A change made on another device that brings no
  failure moves nothing, as before.
- A page that uses `app-load-failed` gets the hand-off with it. A page that
  draws a failed row of its own writes one, as it already writes the reload
  (0251).
- The reading before the render is written out in each component:
  `app-load-failed`, the household notice, the totals and Insights' banner
  each compare `document.activeElement` with the button that leaves, and the
  list looks for its row. No helper holds the test, so the next surface
  writes it again.
- On a gone client in the native app, `.load-failed-landing` is on every
  `app-load-failed`, whatever `showAction` says. A page's hand-off list that
  ends there always finds a place.

## What the browser runs found

Journeys 231 and 232, read on 2026-12-27 on the emulators as the seeded
account, at 1024 by 768 and at 375 by 812, in English. The app's window was
off screen for the run, so nothing was read in view: what is read is
`document.activeElement`, each button's name and description, and the
page's text.

**The client goes under a focused *Retry*** (journey 231). Each read was
failed first by a stand-in on `FirestoreService`
(`subscribeToCollection`, `getPage` and `countDocuments`), so that a
*Retry* stood on screen, and the client was then marked gone by
`ClientGoneService.mark()`, as journey 202's fifth step calls it: both
diagnostic-grade. The mark stands for the session, so each case was a fresh
load.

| Where the *Retry* stood | After the client went |
|---|---|
| the list's first-load row | *Reload page* in its place, described by *Couldn't load transactions*, focus on it |
| an edge row under 100 rows | *Couldn't load transactions · Reload page*, focus on it |
| the totals in the header's slot, at 1024 | *Totals unavailable* and *Reload page*, focus on it |
| the totals in the phone's line, at 375 | the same, inside the group *Period totals*, focus on it, and no sideways scroll |
| Insights' failed state | the same `app-load-failed` and the same button, now *Reload page* under *This page lost its connection to your data. Reload to carry on.*; focus never left it |
| Insights' banner, with the cards read | a button named *Reload page* in the refresh button's place, focus on it, the cards still drawn |

With focus on the *Month* filter instead, the totals' line turned to
*Reload page* and focus stayed on *Month*.

**A client that really shut down.** With the list's *Retry* focused, the
origin's Firestore database was deleted in IndexedDB from the page, as
journey 182 does. The page heard it in the same document: *Reload page*
stood in the button's place and focus was on it. A real Enter on it
reloaded the page, a navigation of type `reload`; the list was read again
and the account was still signed in.

**A household read that fails by itself** (journey 232). The refusal is
diagnostic-grade, made as journey 203 makes it on the listener:
`HouseholdService.indexListenerFailed` called with a `permission-denied`
error while its listeners stand.

| Focus when the read failed | After |
|---|---|
| *New budget*, in the member view | the notice's *Retry* |
| the household switcher's select | *Retry*: the switcher leaves with the view |
| the page's `h1` | the `h1` still |
| nowhere, the body | the body still |

A real Enter on *Retry* brought the member view back each time, focus on
the overview's heading as before.

Not read: the native app's sentences, where there is no page to reload,
which the specs hold; the household notice on a device; Japanese and
Traditional Chinese; a failure after a leave that landed on another
household; and the set-up view.

## Things that only became apparent while building

- **Insights lost its button on the web too.** `app-load-failed` keeps one
  button through the change, and a case holds it. The tab around it drew a
  second component for the gone client, so the button that was kept was never
  the one the reader stood on. The failure read as a different element, and
  not as focus alone.
- **The landing had to part from the reopen words.** They were one test, so a
  state whose page takes its action away as the client goes had no landing in
  the native app. The case that held a state with no action pinned that, over
  both platforms; it now holds a landing on a device and none on the web.
- **The dashboard's note is reached by the same change,** being the one other
  caller of `showAction`. Its cases passed as they were.
- **A retry's own landing did not fail before the change, but its case did.**
  *Lands once on the retry that came back* failed at its first step, the
  failure that arrives by itself, before *Retry* was pressed. It is kept
  whole because what it holds is the pair: this hand-off and `land()`'s do
  not both fire.

## Known gaps

- **The list's alert in the native app still reads two sentences with no stop
  between them:** *Couldn't load transactions Close the app and open it
  again.* 0251 lists it, and it is not taken here. Focus now lands on that
  text when it stands in the place of a focused *Retry*.
  *Closed by
  [0309](0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md):
  the first sentence carries the catalog's stop.*
- **A *Retry* the reader presses still leaves focus on the page while its
  read is out,** on the pages that let go of the failed state as the read
  opens. That button leaves by a press and not by itself. The page hands
  focus on once the read lands, as before.
- **No case fails a first household load with focus inside the page.** The
  case that holds a first load starts with focus on the body, which the test
  of where focus stands would let by alone. That such a failure moves nothing
  with focus on a control in the header is read from the code.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  a case fails the first load with focus on the page's heading.*
- **Writes, and one-shot reads other than the page read and the count, are
  still not guarded on a gone client** (0251).
- **Not driven on a device, and no screen reader was heard.** The native
  sentence is an alert that also takes focus, and what is said of it, once or
  twice, is not known.

*2026-12-31:* *A first load that fails moves nothing* no longer holds for a
reader on the switcher
([0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md)).
The notice takes focus whatever view it replaced, so when the memberships read
fails while a household is loading, the first one or one just chosen, focus
that stood on the switcher goes to the notice's *Retry* and not to the
document. Focus the change did not drop still stays, and the failure is still
no swap.
