# 255. An arrival waits for a dialog that is closing, and a late landing yields to the reader

**Status:** Accepted, implemented · **Date:** 2026-12-19 · **Issues:** #647, #649

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../routes.md](../routes.md), [../smart-search.md](../smart-search.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

A move to another page that a dialog's own control starts now ends with
focus on the new page's heading. *See all* in Smart Search closes the
dialog and opens `/search-history`; the page's name was said, and focus
ended on the header's Smart Search button, because Material gives focus
back to a dialog's opener when its exit ends, after the arrival had run.
The arrival now tells a dialog that is closing from one that stays, and
waits for the first. And `/ai`, which lands on a section only once its
keys have been read, now leaves focus alone when the reader has placed it
during a slow read, and leaves the page unscrolled with it. The findings
are rows of tracker #622.

Closes a gap of
[0219](0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md):
the smoke read no page in Traditional Chinese.

Amends 0219, whose arrival moved no focus under any open dialog, and
[0220](0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md),
whose `/ai` landing moved focus wherever it was. It keeps 0219's hand-off
after the welcome dialog and goes through the focus helper of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md).

## Context

`PageArrivalService` focuses `h1.page-title` on the render after a
navigation ends, unless a dialog is open or focus is in the overlay
container. A dialog that a control inside it has just closed is still in
`MatDialog.openDialogs` while its exit plays, 75 ms with motion on. So the
arrival found a dialog open and moved nothing, and when the exit ended
Material returned focus to the control that had opened the dialog. Read on
7 December 2026 at 1024px: after *See all*, Tab started in the header, not
in the page. With motion off the dialog is gone before the page arrives,
which is why no spec and no smoke case had met it.

`/ai?section=…` claims its arrival and calls `landOnSection` once
`loadApiKeys` has answered, so that the key fields filling in do not push
the section out of view (0220). The call passed no `onlyIfDropped`. On a
slow read a reader who had already moved focus to a control on the page
lost it to the section's heading, and the page scrolled under them. Found
in the review of PR #646, not seen in a browser.

Two things held the arrival less firmly than the records said. The arrival
smoke walked the twelve shell pages in English and Japanese only. And the
Reports case for a tab link that arrives with focus inside the tab it
leaves focused a placeholder `app-forecast`, since the spec renders no tab
body.

## Decision

### A dialog that is closing is not one that stays

As the page renders, the service asks each open dialog its state
(`MatDialogRef.getState()`). When dialogs are open and every one of them
is closing, focus is left for now and the hand-off is put off:

1. it waits for `MatDialog.afterAllClosed`, once;
2. it is given up if a dialog opens in the meantime
   (`takeUntil(afterOpened)`), however that dialog later closes, and when
   the service is destroyed;
3. on the render after the close it focuses the heading, unless by then a
   newer arrival has taken over, the page has claimed the arrival, a
   dialog is open again, or focus rests in the overlay container.

Material returns focus to the opener before `afterAllClosed` emits, so the
heading is placed after it and keeps focus. Where focus rests is not asked
on the first pass: it is inside the closing dialog then.

A dialog that stays open keeps focus as before, and nothing moves when it
is closed later: the arrival is over by then. The page's name is said as
the page arrives, once, and not again when the dialog has closed.

### Every close-and-navigate site, with no edit to any

The rule is the service's, so it covers each control that closes its
dialog and moves the page:

- Smart Search's *See all*, to `/search-history`;
- Smart Search's *apply filters*, to `/transactions`, which navigates
  before it closes;
- the camera capture's and the transaction form's hand-offs to
  `/import/file`.

### A late landing moves nothing the reader placed

`/ai` now passes `onlyIfDropped: true` and `from:` the page's `h1` to
`landOnSection`. The landing moves focus only from where the arrival left
it, on the document or on the page's own heading. Focus placed on a
control stays there.

The scroll is dropped with the focus. #649 allowed keeping it; a page that
scrolls under a reader who is already using it is as bad as one that takes
their focus, and `focusWhenRendered` decides both in one place, before it
scrolls. The landing after a key read that failed yields the same way.
Settings', About's and Transactions' landings run on arrival, before a
reader can have moved, and are unchanged.

### Where it is held

- **The wait.** `page-arrival.service.spec.ts`, *an arrival a closing
  dialog started*: no focus while the dialog is closing and the heading
  once it has closed; the name said once; every dialog waited for when
  more than one is closing; a move started before the close, as *apply
  filters* does; nothing under a dialog that stays open, before it closes
  or after, nor under one closing over another that stays; only the newer
  heading when a second arrival comes while it waits, that arrival's claim
  left standing; nothing on a claimed arrival; the hand-off given up when
  a dialog opens while it waits; nothing when focus rests in an overlay or
  a dialog is open again by the render after the close; and the wait
  dropped with the service.
- **The late landing.** `ai-settings-page.component.spec.ts`, *a link that
  names one of its sections (real template)*: for each of the three
  sections, focus the reader placed on a control is left there and the
  page is not scrolled when the keys answer late; the section still lands,
  in view and in focus, from the page's own heading; and placed focus is
  left alone when the keys cannot be read.
- **Reports' tab link (#651).** `reports.component.spec.ts`, *with focus
  inside the body of the tab the link leaves*: the spec imports
  `LoadFailedComponent` and fails the period's read, so the Forecast tab
  draws the real *Retry* of `app-load-failed` in a rendered tab body. The
  case focuses that button, follows `?tab=insights` and reads focus on the
  opened tab, never on the page.
- **On the emulators (#650).** `src/app/routes-arrival.smoke.spec.ts` now
  walks the twelve shell pages in English, Japanese and Traditional
  Chinese, with its clients deleted per case. In the same file one case
  runs over the real `MatDialog` with Material's motion left on: *See all*
  ends on `/search-history` with its `h1` focused and the name said once.
  Every other case keeps motion off, where the dialog is gone before the
  page arrives and the case would pass without the wait.
- **In a browser.** Journeys 187 and 189 in [../e2e.md](../e2e.md).

## What was rejected

- **Waiting whenever a dialog is open.** A dialog that stays, such as a
  form left open across a move, would hand focus to the heading when the
  reader closed it minutes later, from the control Material had just
  returned it to.
- **A fixed delay as long as the exit.** The length is Material's and
  changes with reduced motion; `afterAllClosed` is the event itself.
- **Each site focusing the heading after its own close.** Four sites today,
  and the next would be silent until someone read it in a browser.
- **Turning off Material's return of focus on those dialogs.** The same
  dialogs close without a move, on Escape or Cancel, and focus must go
  back to the opener then.
- **Keeping the scroll and dropping only the focus.** The reader is
  already reading somewhere else on the page.

## Consequences

- A control that closes a dialog and moves the page needs nothing of its
  own: the reader starts at the new page's heading.
- With motion on, the heading takes focus one render after the dialog's
  exit, about 75 ms later than it does with motion off.
- A page that lands on a section after a read passes `onlyIfDropped` with
  the page's `h1` as `from`, or it can take focus the reader has placed.
- A reader who Tabs into `/ai` during a slow key read is not taken to the
  section the link named. The address still names it.

## Departures from the issue and the plan

- **The heading takes focus from the dialog's opener, whatever the reader
  did meanwhile outside an overlay.** #647 asked for the heading *unless
  the reader has placed focus elsewhere*. Between the close and the render
  after it focus is where Material put it, on the opener, and nothing
  tells that from a reader's own move in those 75 ms. An open dialog and
  focus in an overlay are respected.
- **Reports' real control is a failed read's *Retry*.** #651 asked for a
  control in a rendered tab body. Reports' tab bodies hold no button of
  their own, so the case fails the period's read and stands on the button
  the failed state draws.

## What the browser runs found

Journeys 187 and 189 of [e2e.md](../e2e.md), run on 2026-12-19 against the emulators.
With motion on, *See all* pressed by a real Enter ended on
`/search-history` with focus on the page's heading and the name said
once, at 1024 and at 375px. `/ai?section=api-keys` loaded whole landed on
its section's heading, 64px from the top. The late landing over focus the
reader had placed was not judged: the emulator answers too fast to hold
the key read open by hand, and the component spec holds it. Not read: the
camera's and the form's hand-offs to `/import/file`, and Smart Search's
*apply filters*, which needs a provider the emulators do not have.

## Known gaps

- **A move started from a dialog stacked over one that stays open gets no
  hand-off.** The rule waits only when every open dialog is closing. With
  one staying, the arrival moves nothing, as under any open dialog, and
  focus ends where Material returns it.
  *2026-12-29: accepted, since no move starts so (#678).* The openers
  were read again: 57 calls in 27 files open a dialog, and ten of them
  open one over a dialog that stays open: from the transaction form its
  receipt-limit notice, its currency code, its two confirms and its
  receipt viewer; the receipt manager the limit notice hands on to, over
  the form; the manager's two confirms and its viewer; and Smart Search's
  confirm. The five components those ten open hold no router and no
  link. The dialogs that do move the page, the transaction form, the
  camera and Smart Search, are opened over no other: a shortcut opens
  nothing while a dialog is open, and the form closes before the camera
  it hands on to opens.
- **The arrival spec's dialogs are a stub.** Its `MatDialog` answers
  `openDialogs`, `getState`, `afterAllClosed` and `afterOpened` by hand.
  The real order, focus returned to the opener and then all closed, is
  held by the smoke case with motion on and by journey 187.
- **Not heard on a screen reader.** The specs and the smoke read the
  focused element and the live region, not what VoiceOver or NVDA say when
  focus goes to the opener and then to the heading.
