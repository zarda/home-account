# 284. Five small holds

**Status:** Accepted · **Date:** 2026-12-25 · **Issues:** #675, #678, #671, #645, #621

Reference documentation lives in
[../household.md](../household.md),
[../routes.md](../routes.md),
[../layout.md](../layout.md),
[../goals.md](../goals.md),
[../accessibility.md](../accessibility.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

Five small things that earlier records left open, each with one decision of
its own. A refused household change no longer says the reader is offline.
*View* on a saved transaction is heard while a delete's *Undo* waits, where
it said nothing. A row of date choices ends at the last one it draws. A
goal card's date holds one line, and the goal form's purchase list keeps
its heading apart from its button. And a transaction's date is read into a
`Date` in one place, while the statuses a household cleanup retries have
names. Two more lines of the same issues are recorded as already not so.
All are rows of tracker #622, from the five issues above.

Closes a gap each of
[0242](0242-a-picker-opens-against-the-control-its-menu-hangs-from-on-the-filters-too.md),
[0254](0254-the-shell-promises-a-saved-change-only-where-one-can-be-saved.md),
[0258](0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md)
and
[0271](0271-view-says-the-dates-were-widened-when-only-dates-were-set.md),
and two of
[0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md).

Closes a gap of
[0226](0226-a-share-of-a-total-is-written-one-way-and-a-share-above-nothing-never-reads-0.md)
with no change, since nothing can reach it.

Amends
[0222](0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md),
whose notice was the one voice: under a waiting *Undo* there is now a
second. Keeps the rule of
[0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)
that a notice which takes the *Undo*'s place makes the delete final.

## Decision

### A refused household change says what it needs

`household.errors.offline` loses its first sentence, *You're offline.*, and
reads as `household.offline`, the page's own line, has read since 0254:

| en | ja | tc |
|---|---|---|
| *Household changes need a connection.* | 「世帯の変更には接続が必要です。」 | 「變更家庭需要網路連線。」 |

The sentence was not always true. `HouseholdService` and
`HouseholdPlansService` raise the key for a write the server did not
answer, `unavailable` or `deadline-exceeded`, as well as with no
connection. And where it was true, the shell's line had already said it.

The key stays beside the page's own. Eight places raise it, in the two
services and three components, as the error of an action and not as a line
that stands. So on `/household` offline the notice and the line are one
sentence, said twice. That was accepted: the notice answers a press.

### *View* is heard while an *Undo* waits

A notice that takes an *Undo*'s place makes its delete final, so 0258 and
0271 kept *View* silent while one waits. A reader who pressed *View* on a
transaction that was gone was told nothing at all, and one whose filters
were cleared was not told why the list had changed.

`TransactionsComponent.sayForView` now carries every sentence *View* has.
With no delete waiting it raises the info notice, as before. With one
waiting it hands the same words to the live region alone, through
`AnnouncerService.announce`, as an event. The default mode, `'queue'`, is
what an event takes: the list's count, which follows a moment later as a
state, can neither drop it nor be dropped by it.

This is the second voice 0222 did without. The *Undo*'s notice stands and
was announced, and the region then says something about another
transaction. A sighted reader sees the filters go and the form open, and is
told in no words why. The other choice, a notice that waits for the
*Undo* to end, would say it up to two minutes late.
*Extended by
[0298](0298-three-small-holds.md):
a *View* whose read fails has the second voice too, announced as an error is,
where this record's other sentences are polite.*

**A row that waits on its own *Undo* counts as gone.** *View* on it used to
open its form over a row being deleted. The page's hidden set is asked for
the row three times: after the first read, before any filter is cleared
for it, and just before the scroll and the form. The jump and the refresh
between them leave time to confirm a delete. No filter is cleared for such
a row.

**A page that has been left says nothing.** Every wait inside
`openLinkedTransaction` ends in a look at whether the page still stands.
Left, it raises no notice, announces nothing and opens no form over the
next page, and a read that fails after the page was left raises no error
either (`sayViewFailed`).

### A picker's host takes no room in its row

A `mat-datepicker` draws nothing where it stands, but it is an item of its
flex row, 0px wide, and the row's gap is spent on it. The quick filters had
three, so the row scrolled 12px of nothing past *Custom*. The period
selector had two beside its calendar button, so 16px of nothing stood
there.

One mixin, `host` in `src/theme/_picker-anchor.scss`, gives such a host
`display: none`. The quick filters and the period selector include it for
their own hosts. The calendar opens from its input, so nothing about an
opening changes. The filter panel's *From* and *To* have hosts of their
own, outside the quick row, and are left as they were.

What the 16px hid came out with it. Material lays a 48px span for a finger
over the 40px calendar button, and 4px of it now reaches past the row's
end. It draws nothing, and no page scrolls for it. The household
overview's case allows that row exactly the span's measured reach, and
reads that the button itself ends inside.

### A goal card's date holds one line

At text size 1.3 on a phone the date broke between 月 and 日, in the column
that *Edit* and *Delete* left it. `white-space: nowrap` alone would have
pushed a long date under *Edit*. A container query would have switched at
a guessed width, and whether a date fits turns on the language and the
face.

The title holds a floated spacer, `$actions-reserve` wide, which is the two
buttons, the gap between them and the header's own gap, and as tall as a
button. The buttons are placed over it. The name flows beside the spacer.
The date takes its own width (`max-content`), so it stands beside the
buttons where it fits and drops under them where it does not. The markup,
the reading order and the Tab order are as they were. The cost is that the
stylesheet states the buttons' 40px a second time; the cases with no date,
where the name ends 12px before the buttons, fail if the two part.

In the goal form, *Purchase list* and *Add item* get `gap: 8px` and
`flex-wrap: wrap`. They stood against each other with no gap, each broken
onto two lines, and now keep 8px or take a line each.

### One reading of a transaction's date, and named statuses

`dateOf`, in `transaction-date.utils.ts`, is the one place a transaction's
date becomes a `Date`. `DuplicateDetectionService` did it by hand twice and
threw on a stored date that was neither a `Date` nor a `Timestamp`, so one
such row failed the check for a whole import. `ForecastComponent` held a
copy of the function's body. All three call it now. A stored date that
cannot be read is taken as the epoch, an invalid `Date` included, which
used to be keyed as no day at all.

In `functions/src/household-ledger-cleanup.ts` each of the seven gRPC
statuses in `TRANSIENT_CODES` has a constant, `GRPC_CANCELLED` to
`GRPC_UNAVAILABLE`, and the set is as it was. Five name a failure that
passes. `CANCELLED` and `UNKNOWN` name none, and no record says why they
were first listed. They stay: the Admin SDK's own Firestore client runs a
transaction again on either, as it does on the other five (read in
`@google-cloud/firestore` 8.7.1), and dropping them would let go of a
cleanup that a second delivery could finish.

### Two lines that are no longer so

- **An insight's share that reads *0%*.** 0226 left the share inside an
  insight's sentence as its own rounded number, *0%* for one under one
  percent. The detectors never hand over such a share.
  `category-trend.utils.ts` drops a category under `minWindowShare`, 2%,
  and `small-drip.utils.ts` calls small purchases notable only from
  `minShare`, 8%.
- **A move to `/reports?tab=…` that does not switch the tab.** #675 lists
  it. `ReportsComponent.followTabLink` has switched it since
  [0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md),
  and its cases, *switches from a tab the reader chose* and *switches again
  for the same link*, hold it.

### Where it is held

- **The household's words.** `household.component.spec.ts`: *refuses a
  change in the page line's own words, without saying the reader is
  offline: ${locale}*.
- ***View* under an *Undo*.** `transactions.component.spec.ts`, under
  *while a delete's Undo waits*: *says once, as an event, that the
  transaction is gone, and leaves the Undo and its window*; *keeps the
  sentence for a transaction that is gone when a count is announced before
  its turn*; *says once, as an event, that ${label}, and opens the row*,
  for the filters cleared and for the dates widened; *takes the row that is
  itself waiting for one that is gone: says so, clears no filter and opens
  no form*; *opens the row again once its own delete has been undone*;
  *opens no form over a row confirmed for deletion while ${label}, and says
  it is gone*; *shows the notice that the transaction is gone, and
  announces nothing beside it, once the delete has been undone*. *widens
  the dates and raises neither notice in the place of the Undo* had said
  *says neither sentence* in its title, which is no longer so.
- **A page that was left.** The same file: *says nothing over the page the
  reader went to while the row was read*; *raises no notice for a
  transaction that is gone once the page has been left while it was read*;
  *raises no notice for a read that fails once the page has been left*;
  *opens no form over the next page when the page is left during the jump
  to a row the filters let through*.
- **The rows of date choices.** `transaction-filters.component.spec.ts`:
  *scrolls nothing in the narrowest card that holds every quick filter*;
  *ends its scroll at Custom's end edge in the 280px card a 320px window
  leaves*; *keeps the panel's own From and To calendars' hosts displayed,
  while the row takes its three out of its line*; *leaves the panel's own
  ${field} calendar opening under its field, from its calendar button
  (pin)*. `period-selector.component.spec.ts`: *ends at the calendar button
  with no custom period chosen*; *stands a chosen month's chip one gap
  after the calendar button*. On the emulators, `app.smoke.spec.ts`: *ends
  the scroll of the transactions page's quick filters at Custom, in the
  343px column a 375px window leaves*. That each of *Custom*'s three
  calendars still opens under it is the case
  `transaction-overflow.smoke.spec.ts` already had.
- **The goal card and form.** `goal-progress-card.component.spec.ts`:
  *holds the date of "${name}" on one line, clear of Edit and Delete, on a
  ${width}px card in ${locale}*; *keeps the date beside Edit and Delete,
  right under the name, on a 480px card in ${locale}*; *gives "${name}"
  with no date the icon, the name and the actions on one row, 12px apart,
  on a ${width}px card*. `goal-form.component.spec.ts`: *keeps the heading
  and Add item 8px apart or on two lines, inside the row, in a ${width}px
  dialog at text size 1.3, in ${locale}*.
- **Dates and statuses.** `duplicate-detection.service.spec.ts`: *a stored
  row whose date is neither a Date nor a Timestamp does not fail the
  check*; *a stored row whose date does not read is compared at the epoch*.
  `household-ledger-cleanup.test.ts`: *the retried statuses are exactly
  seven, each under its gRPC number*.
- Journey 219 of [e2e.md](../e2e.md).

Two holds were added beside these, over code that did not change:
`transaction-form.component.spec.ts`, *leaves the amount's and the date's
verify flags heard, each named by its own sentence*, and
`transaction-preview-table.overflow.spec.ts`, *gives the unset place and
country buttons a 40px tap span both ways in a 320px box at text size 1.3*.

## Consequences

- The period strip has 16px more room. Its scroller has room for 232px in a
  280px host and 240px in a 288px one, where
  [0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)
  and [0248](0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)
  read 216 and 224. A custom period's chip stands 8px from the calendar
  button, not 24.
- A sentence *View* gains later goes through `sayForView`, or it ends a
  waiting delete.
- A new picker in a row with a gap takes the `host` mixin.
- A goal card whose date drops keeps the date in line with its name, not
  with the goal's icon.

## What the browser runs found

Journey 219, read on 2026-12-25 on the emulators as the seeded account. The
app's window was off screen for the run, so nothing was read in view: what
is read is the DOM, boxes, the live region and screenshots.

**The household's words**, at 1024. With the app's offline signal set by
hand, a stand-in and so diagnostic-grade, *New goal* opened no dialog, and
the notice and the page's line were the same sentence in all three
languages.

***View* under an *Undo***, on `/transactions` with *Month* chosen. *View*
was sent as the page's own `?tx=`, by the router, while *Deleted Parking
garage* stood with its *Undo*:

| The row *View* named | What was said | The form |
|---|---|---|
| one already deleted | *This transaction no longer exists* | none |
| the row waiting on its *Undo* | *This transaction no longer exists* | none |
| one the month hid | *Showing all dates to show Streaming subscription* | opened |

No notice was raised, the *Undo* stood throughout, and it brought the row
back. Read again with an observer on the region, the third sentence stood
for 257 ms before the list's count took its place.

**The rows of date choices.** The quick filters' row ended at *Custom*
within half a pixel at 375 and at 320. The period selector's ended at its
calendar button on `/dashboard`, `/reports` and `/household` at both
widths. Its scroll width is 265 in a row of 261, which is the touch span,
and no document scrolled sideways: 320 of 320 and 375 of 375. *Custom*'s
three calendars at 320 and the selector's two at 375 opened in view, by
dispatched clicks.

**The goal card and form**, at 320 and text size 1.3. In Japanese and
Traditional Chinese 「2027年12月1日」 stood on one line under the buttons;
in English *Dec 1, 2027* ran from 97 to 175, clear of *Edit* at 192. In
the form *Add item* took a second line in English and Japanese, and in
Traditional Chinese stood 28.8px from *Purchase list* on one.

Not read: whether a screen reader speaks both sentences 257 ms apart; a
household change the server does not answer; the goal card at text size 1;
and a finger.

A second reading the same day, on the tree at `6c8a5fd9`, read the two
rows of date choices at 375, each ending at its last control with its
picker hosts out of the flow, and the goal card: at 320 and text size
1.3 the date on one line under the name and below the buttons, in
Traditional Chinese and in English, and at 1024 and text size 1 the date
straight under a one-line name, with no empty band between the header
and the progress row. Not in view either. The household sentence, *View*
under a waiting *Undo* and the goal form's header were not read again.

## Known gaps

- **Two sentences 257 ms apart were not heard.** The region holds each long
  enough for the app's own queue (`ANNOUNCEMENT_GAP_MS`, 150). Whether a
  screen reader speaks both is not known.
- **Offline, *View* can be heard and not seen.** A delete whose window has
  run out has no *Undo* on screen but is still on its way, and `sayForView`
  counts it as waiting. A sighted reader who presses *View* on that row
  then sees neither a form nor a notice.
- **A form can still open over a row just deleted.** The page lets a row
  leave its hidden set once a count has landed. A delete that is made and
  counted while one jump or refresh of *View*'s is out is not found by the
  last look. Narrow, and as it was.
- **A read that fails still raises an error notice**, which ends a waiting
  delete (0203). Only a page that was left is spared it.
  *Closed by
  [0298](0298-three-small-holds.md):
  while an *Undo* waits the failure is said to the live region alone, and the
  delete can still be undone. With none waiting it is an error notice in words
  of its own.*
- **A dropped date leaves a band under a one-line name**, since it clears
  the buttons and not the name: about 9px at text size 1.3, and by
  estimate about 16px at 1.
- **The goal card was read in Chrome alone.** The iOS app's web view is
  WebKit.
- **The rows' cases read left to right only.**
- **A stored row whose date cannot be read** can match an incoming row
  dated within a day of 1 January 1970, and no other.
- **The two shares are safe by the detectors' floors**, which are options
  with defaults. A caller that lowered one under a percent would bring the
  *0%* back.
