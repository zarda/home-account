# 333. A read that replaces a retried one lands in its place, a refused switch shows what the account holds, a memberships read that fails while a household loads lands on Retry, and a wordless spinner keeps a name

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #710, #716, #708, #683

Reference documentation lives in [../page-states.md](../page-states.md),
[../household.md](../household.md) and
[../accessibility.md](../accessibility.md).

Four places where the page lost what the reader was holding. A *Retry* on the
dashboard or on Forecast whose read another read replaced left focus on the
heading it had been stood on; the read that answers in its place now lands it,
as Reports' does. The single-key shortcuts' switch, refused by the account,
went back to the opposite of its own flip; it goes back to what the account
holds, and only for the newest flip. A memberships read that failed while a
household was loading dropped focus from the switcher to the document; it goes
to *Retry*. And a spinner in a busy control hid its arc though its bound
message was empty, which left the control with no name; the arc then keeps the
loading word. With them, five things earlier records said no case had staged.

Closes a gap of
[0299](0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)
and one of
[0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
Forecast and the dashboard keep the landing of a retried read that was
replaced.

Closes a gap of
[0307](0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
the single-key switch takes a ticket.

Closes a gap of
[0295](0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md):
a bound message that is empty when drawn leaves the control a name.

Closes a gap of
[0306](0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md):
the two standings of the queue that were set on a stand-in are read over the
real one.

Closes a gap of
[0268](0268-four-small-holds-and-what-two-width-cases-assumed.md): a slide
back cancelled by the header leaving layout is staged.

Narrows a gap of
[0294](0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md):
three cards are read in a scroll port shorter than the card. Narrows a gap of
[0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
the gate still passes a message that is empty when drawn, and the spinner no
longer leaves its control nameless for it.

Departs from one line of
[0296](0296-a-control-that-leaves-by-itself-hands-its-focus-on.md), below.
Keeps every landing 0294, 0299 and 0308 chose, 0299's wait that is no landing
of a swap, and 0296's failure that is stored as none.

## Context

- **A landing that belonged to a read.** The landing after a *Retry* was run
  by the read that *Retry* opened. A period change opens another and lets
  that one go, so nobody ran it. 0308 gave Reports a landing that is owed
  until some read runs it, and left the other two.
- **A put-back that guessed.** The switch acts on the device as it moves. A
  refusal set it to the opposite of its own flip, which is the stored value
  only when no other flip was made meanwhile. Two flips both refused left it
  on the first.
- **A notice that asked where it came from.** 0296 moved focus to the notice
  when the view it replaced was the member view or the setup. A reader who
  had just chosen another household stands on the switcher while the page
  shows the wait, and the switcher leaves with it.
- **A name that was promised.** Inside a control the shared spinner hides its
  arc because the words beside it name the control. While the message is
  empty there are none.

## Decision

### A landing is owed until a read runs it

`landingOwed` in the dashboard and in Forecast is set as a *Retry*'s read
opens, kept by a read that replaces it, and cleared as the landing is queued,
whether that read answers or fails.

On the dashboard it says whose landing it is. A period change that replaces
the comparison's retried read opens both reads anew, so what is owed from then
on is the period's landing, and the comparison's hold goes with it. A *Retry*
of the period pressed while the comparison's retried read is still out keeps
the hold it has just made: taking over the older one, already let go when
focus moved, left focus on the page's heading. The other way round, the
comparison's *Retry* pressed while a period's owed read is still out makes the
comparison's landing the one owed: the period's read, landing first, leaves it
owed, and a further period change takes it over.

The comparison's *Retry* can also leave by itself. The comparison is drawn
with the totals, so where it fails first and the period's own read fails after
it, the period's failed state takes the place of both. Focus standing on the
comparison's *Retry*, whether the reader tabbed to it or a retried read that
failed again landed it there, goes to the period's *Retry*. It ended on the
document. Focus anywhere else stays.

The rules of 0308 hold in both places. Focus the reader put on the heading
stays there, and a period change after a retried read has answered owes
nothing.

### A refused flip shows the account's value

The switch takes a ticket from `NewestPick`, as the settings panels' selects
do. A refusal of the newest flip sets the switch and the keys to what the
profile holds as the refusal arrives. A refusal of an older one is said, and
moves neither.

### The notice takes focus whatever it replaced

`focusNotice` replaces `focusNoticeInPlaceOf` in `household.component.ts`. It
runs whenever the memberships read has failed or the view is unavailable, and
no longer asks which view came before. `onlyIfDropped` does the rest: focus
that left with its control goes to the notice's *Retry*, or to its sentence
on a client that has shut down, and focus standing anywhere else is left. So
focus on the switcher moves when the memberships read fails, which takes the
switcher away, and stays when one household alone fails, which does not.

### A spinner with no words is not hidden

`arcHidden` is true in a control while the message has words, or while the
control names itself: by an `aria-label` with words, or by an
`aria-labelledby` that lists at least one element on the page with words in
it. Otherwise the arc is named `common.loading`, and by it the control. A
blank message counts as none.

### Where it is held

- `failed-reads.spec.ts`. For Forecast, *with the retried read replaced by a
  horizon change before it answered*, two cases. For the dashboard, *hands
  focus on from its heading once the read that replaced the retried one
  answers*, its failing twin, the two in which nothing is owed or the reader
  chose the heading, *takes over the comparison's landing when a period change
  replaces its retried read* for an answer and for a failure, and *hands
  focus on from its own hold when it is pressed while the comparison's
  retried read is still out*, and *keeps the comparison's landing owed when
  the period's read, owed one of its own, lands first, so a further period
  change takes it over*. There too, *as the chosen period's own read fails
  under it*, three cases: focus tabbed to the comparison's *Retry*, focus
  landed on it by a retried read that failed again, and focus the reader holds
  anywhere else.
- `accessibility-settings.component.spec.ts`, *flipped again while a save is
  out*, three cases.
- `household.component.spec.ts`: five cases, over a household chosen in the
  switcher, one nobody chose, one that had failed already, one not loaded on
  this device, and one that fails alone, which leaves focus where it is.
- `loading-spinner.component.spec.ts`, *in a control whose bound message is
  empty when drawn*.
- What earlier records left unstaged: *in a page whose scroll port is shorter
  than the card retried* in `failed-reads.spec.ts`, six cases over Recent
  Transactions, Upcoming Bills and Budget Progress in a port 120px tall; the
  header taken out of layout half-way through its slide in
  `header.component.spec.ts`; and in `ai-settings-page.queue.spec.ts` the real
  queue with its sync still running and closed for a newer version. All were
  green when written.

## What was rejected

- **A landing for the household's wait**, so that a swap could end on it.
  0299 turned it down: the wait announces itself, and the swap goes on
  waiting for the household's own view.
- **Storing the failure as a swap.** 0296 turned it down, and a retry's swap
  already lands through the wait.
- **Keeping the comparison's landing when a period change takes its read.**
  The reader has asked for another period, and the comparison is drawn under
  that period's figures.
- **Putting the switch back to the value from before the flip.** It is kept
  from a moment that may have passed; 0293 refused the same for the selects.
- **Naming the arc whenever it stands in a control.** The control would say
  its words and *Loading…* both, which is what 0295 mended.

## Departures

- **0296 says a first load that fails moves nothing.** A reader who stands on
  the switcher while the first household loads is now moved to *Retry* when
  the memberships read fails, since the switcher leaves with it. With focus on
  the page's heading, in the header or nowhere, a first load that fails still
  moves nothing.

## Consequences

- A read a *Retry* opened can be replaced any number of times, and focus goes
  on from the heading once.
- The single-key switch and the keys never disagree with the account once the
  newest save has answered, bar the order in *Known gaps*.
- A control that binds its spinner's message to something that may be empty
  still has a name.

## Known gaps

- **No press replaces Forecast's retried read today.** Its horizon toggle is
  off the page while that read is out. The case calls the component.
- **A period change on Reports takes Forecast off the page.** If Forecast's
  *Retry* is out then, nothing is owed for it. Read in the code; no case
  stages it.
- **A newer flip refused before the older one lands** leaves the switch on
  the value from before both. 0307 records that order for every ticket; the
  switch follows the account's answer, so the older landing moves it then.
- **An older flip that lands under a newer one still out can move the switch
  for a moment**, since the account's answer is what it follows. It was so
  before.
- **The switch reports its change to analytics though the save failed.** It
  was so before.
- **The spinner reads its control's label as it is checked.** A label bound
  later is seen at the next check.
- **A real upgrade in two tabs is not exercised.** The queue's own handle is
  sent the `versionchange` event the browser would send.
- **The memberships read that fails under a loading household is held in the
  component's spec**, over a stand-in for the service. The emulator case fails
  that read with no switch out.
- **The header's case is pending where motion is reduced**, as its siblings
  are.
- **No screen reader was run and no device was used.** Journeys
  [267](../e2e.md#267-a-refused-switch-goes-back-to-what-the-account-holds) and
  [268](../e2e.md#268-memberships-that-fail-while-a-household-loads) read the
  refused switch and the memberships landing in a browser, from the page's own
  boxes in a pane out of view.
