# 270. A press elsewhere or a key lets go a notice held where it opened

**Status:** Accepted, implemented · **Date:** 2026-12-22 · **Issues:** #678

Reference documentation lives in
[../accessibility.md](../accessibility.md), [../testing.md](../testing.md)
and [../e2e.md](../e2e.md).

A saved transaction's notice that opened under a pointer already resting
there was held until that pointer moved. A reader at the keyboard moves
no pointer, and a touch or a pen that presses elsewhere moves none first,
so the notice stayed for as long as the mouse lay still. Now a press
outside the notice, or a key, lets it go, and it leaves after its whole
length. The `pointerenter` a browser sends such a notice by itself, with
no move, is taken for what it is, the notice arriving under the pointer,
and not for the pointer coming over it. The findings are rows of tracker
#622, from its follow-up bundle #678.

Closes a gap of
[0257](0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md):
a reader who works by keyboard, the mouse parked where notices open,
seeing each *View* notice stay until the mouse was moved.

Amends 0257 on one premise: a `pointerenter` does fire for a pointer that
did not move, late or early, and the service now tells it from an entry.

Keeps 0257's decision that a pointer resting where a notice opens holds
it, its clock from the open, and
[0222](0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md)'s
hold that gives the whole length again on release.

## Context

0257 holds a notice given a length to stay when it opens under a pointer
that was already there: no `pointerenter` fires for a pointer that did
not move, so `NotificationService.withAction` asks `:hover` once as the
notice opens, on a device whose pointer can hover. A pointer that held
the notice so can leave with no `pointerleave`, so the service follows
each `pointermove` on the document and lets the notice go once it no
longer answers `:hover`.

That left the move as the only release. Two readers send none:

- **A reader at the keyboard.** The mouse lies where it was left, often
  at the foot of the page where notices open. Each save's notice stayed
  until the mouse was touched or another notice took its place. 0257
  listed it.
- **A touch or a pen on a device that also hovers**, a touch laptop say.
  A tap where the notice then opens can leave `:hover` on it, and a later
  tap elsewhere may send no `pointermove` first. #678 lists it; 0257's
  own list did not.

A mouse's own click elsewhere was never the problem: the mouse moves
before it presses, and the move already let the notice go.

**The premise did not hold.** Journey 204's first reading, on the tree
at `5c16c018`, met a trusted `pointerenter` on the notice with no
`pointermove` before it: 5ms after the notice arrived where the pane
drew frames, before it had opened, and some 900ms after where frames
were held back, after it had opened. The service's `pointerenter`
listener took it for the pointer coming over the notice, stopped the
following, and left a hold that no key and no press elsewhere lets go.
So by real input the release never worked, and a key that came first
was undone when the event arrived. The specs stubbed `:hover` and sent
no boundary event without a move, so they could not see it.

## Decision

### While the hold at opening is followed, the document also hears a press and a key

When the notice opens under a resting pointer and the service begins to
follow `pointermove`, it also adds a `pointerdown` and a `keydown`
listener to the document, outside Angular's zone with the move listener,
and in the capture phase. A control that stops an event from travelling
on cannot keep a capture-phase listener on the document from hearing it.

- **A `pointerdown` whose target is outside the notice lets it go.** The
  test is `element.contains(event.target)`, not `:hover`: a touch may not
  have moved `:hover` by the time it presses.
- **A press on the notice keeps it.**
- **A `keydown` lets it go**, wherever it is pressed, unless
  `event.repeat` is set or the key is one of `BARE_MODIFIERS`: Shift,
  Control, Alt or Meta going down alone. A repeat is a key still held
  from before, as the Enter that saved the form may be. A bare modifier
  says nothing of where the reader has gone.

Letting go is what the move's release already did: the three listeners
come off, the hold ends, and the clock starts for the notice's whole
length.

### A `pointerenter` before the pointer has moved is the notice arriving

On a device whose pointer hovers, `(hover: hover)` asked once per notice
as it is raised, a notice given a length adds one more listener to the
document as it is raised: a `pointermove` listener in the capture phase,
outside Angular's zone, which sets a `moved` flag and takes itself off.
It waits for the pointer's first move since the notice was raised and
for nothing else.

- **A `pointerenter` while `moved` is unset is the notice arriving under
  a resting pointer.** It takes the same hold as `:hover` answering at
  the open, and is followed the same way, by the move, the press and the
  key, whether it comes before the notice has opened or after. Whichever
  of the two comes first takes the hold; the other adds nothing and
  stops no following.
- **A release is final for a pointer that still has not moved.** Once a
  key or a press elsewhere has let the notice go, neither the browser's
  late `pointerenter` nor `:hover` at the open holds it again.
- **A `pointerenter` once `moved` is set is the pointer coming over the
  notice**, as before.

### The three listeners live and die together

`unfollow()` removes all three. It runs at a `pointerenter` that follows
a move, at the notice's first `pointerleave`, when any one of the three
lets the notice go, and at the notice's end, dismissed or replaced. A
notice that opens clear of the pointer and is sent no `pointerenter`, or
one on a device with no hovering pointer, adds none of them. The
first-move listener is apart from the three: it comes off at the first
move or at the notice's end, and a device with no hovering pointer, or a
notice with no length, never adds it.

### A hold the pointer took by coming over the notice is untouched

Once the pointer has moved and then entered the notice the following has
stopped, and neither a press elsewhere nor a key lets the notice go.
Only its `pointerleave` does, as before.

### Focus is a hold of its own

A Tab that moves focus onto the notice's action is a key: its `keydown`
lets the resting pointer's hold go, and the `focusin` that follows holds
the notice again at once. A key pressed with focus inside the notice is
not treated apart: it lets the resting pointer's hold go like any other,
and the focus hold keeps the notice up. Once focus leaves, the resting
pointer no longer holds it, and it goes by its clock.

### Nothing else has a length

Of the notices with an action, only the saved transaction's passes
`durationMs` (`transaction-form.component.ts`). The Undo notice passes
none, is asked nothing and hears none of this. A plain notice can pass
one too, but Material runs its clock and none of this is its.

### Where it is held

`notification.service.spec.ts`, *given a length to stay*, over the real
`MatSnackBar`, thirty-four cases:

- **The press.** *opened under a resting pointer, is let go by a press
  elsewhere and stays its whole length after*; *opened under a resting
  pointer, is kept by a press on it*.
- **The key.** *opened under a resting pointer, is let go by a key and
  stays its whole length after*; *opened under a resting pointer, is kept
  through the repeats of a key held down, as the Enter that saved the
  form is*; and *opened under a resting pointer, is kept through Shift
  pressed alone*, with *Control*, *Alt* and *Meta* in Shift's place.
- **A control that stops the event.** *opened under a resting pointer, is
  let go by a press on a control that stops it from travelling on*, and
  by a key there.
- **The other hold.** *held by the pointer coming over it, is let go by
  no press elsewhere and no key*; *opened clear of the pointer and then
  held by the pointer coming over it, is let go by no press elsewhere and
  no key*; *entered before it has opened by a pointer that has moved
  since it was raised, is let go by no press elsewhere and no key*. Each
  sends a `pointermove` on the document and then the `pointerenter`.
- **The browser's own `pointerenter`**, sent with no `pointermove`
  before it. *sent the browser's own pointerenter before it has opened,
  the pointer never having moved, is held as it opens, is let go by a
  key and stays its whole length after*, and with *a press elsewhere* in
  the key's place; *opened under a resting pointer and then sent the
  browser's own pointerenter, the pointer never having moved, is still
  let go by a key and stays its whole length after*, and by *a press
  elsewhere*; *opened under a resting pointer and let go by a key, is
  not held again by the browser's own pointerenter coming after, the
  pointer still not having moved, and leaves on its clock*, and *let go
  by a press elsewhere*; *sent the browser's own pointerenter and let go
  by a key before it has opened, is not held again as it opens under the
  pointer still resting there*; *opened clear of the pointer by what
  :hover answers and then sent the browser's own pointerenter, the
  pointer never having moved, is held, is let go by a key and stays its
  whole length after*.
- **Focus.** *opened under a resting pointer, let go by the Tab that
  moves focus onto its action, is held by the focus and stays its whole
  length once focus has left*; *opened under a resting pointer with focus
  on its action, stays held by the focus through a key pressed there, and
  goes by its clock once focus has left*.
- **The listeners.** *opened under a resting pointer, listens for the
  move, the press and the key that let it go outside Angular*; *opened
  under a resting pointer, stops listening for the move, the press and
  the key once a press elsewhere has let it go*, and once *a key has let
  it go*, *it is taken down* and *a notice has opened in its place*; *on
  a device with no hovering pointer, listens for no move, no press and
  no key*; and *opened clear of the pointer, listens for no press and no
  key, and for no move but the pointer's first*.
- **The first move's listener.** *on a device with a hovering pointer,
  listens outside Angular for the pointer's first move from the moment
  it is raised, and no longer once the pointer has moved*; *stops
  listening for the pointer's first move once it is taken down, the
  pointer never having moved*, and once *a notice has opened in its
  place*; *with no length given, listens for no first move of the
  pointer*.

0257's cases for the move's release and for `:hover` asked once stand,
with one change: where a case means the pointer coming over the notice,
it now sends a `pointermove` on the document before the `pointerenter`,
as a pointer that comes over it does. The helpers that list the
following listeners leave the first move's out, told apart by its
capture phase.

## What was rejected

- **Taking the hold at opening away.** 0257 decided it, and a notice that
  leaves from under a mouse resting on it is the fault that record fixed.
- **Asking `:hover` at the press.** A touch may not have moved it yet,
  and the notice would be kept by a tap that landed elsewhere.
- **Bubble-phase listeners.** A control that calls `stopPropagation`
  would keep the release from the document.
- **Releasing on every `keydown`.** The Enter that saved the form can
  still be repeating as the notice opens, and a Shift on its way to
  Shift+Tab is not yet a move anywhere.
- **Keeping the hold for a key pressed inside the notice.** Focus already
  holds it there; a second rule would say the same thing.
- **Taking every `pointerenter` for an entry**, as 0257 and the first cut
  of this record did. The browser sends one to a notice that arrives
  under a pointer at rest, and the release then never works by real
  input.
- **Dropping the `pointerenter` listener and asking `:hover` alone.** A
  pointer that comes over the notice later has to hold it, and nothing
  but the boundary event says when.
- **Holding again at a late `pointerenter` after a release.** The reader
  has gone on by key or by press; the pointer has not moved, and says
  nothing new.

## Consequences

- A reader at the keyboard sees a saved notice leave three seconds after
  their next key, wherever the mouse lies.
- On a device that hovers and takes touch, a tap outside the notice lets
  it go.
- A press on the notice, or focus in it, keeps it, as a hover does.
- While a notice is held where it opened, the document carries three
  listeners in place of one; all are added outside Angular and none
  outlives the notice.
- On a device whose pointer hovers, each notice given a length puts one
  capture-phase `pointermove` listener on the document from the moment
  it is raised until the pointer first moves or the notice ends.
- A notice let go by a key or a press stays let go while the pointer
  lies still on it, and leaves from under it after its length.

## Departures from the issue and the plan

- **Focus was not in the plan.** The plan let any key release. Read
  against a Tab onto the action, that is still so, and the `focusin`
  takes the notice up; the two focus cases hold what was found.
- **Two cases for the other hold.** The plan named one; a notice that
  opened clear of the pointer and was entered later is held apart from
  one entered while it was followed.
- **0257's premise about `pointerenter` was wrong, and the plan built on
  it.** Both took a `pointerenter` to mean the pointer had come over the
  notice, since none was thought to fire for a pointer that did not
  move. Journey 204's first reading found the browser sending one by
  itself. The `moved` flag, the resting entry and the release that is
  final were added after that reading, in a second cut; neither the
  issue nor the plan names them.

## What the browser runs found

Journey 204 of [e2e.md](../e2e.md), read on 2026-12-22 at 1024 by 768
on the tree at `5c16c018`, with the browser pane out of view.

**By real input the release did not pass.** With the real pointer
resting at 512 by 736 and a save by a real Enter, the notice matched
`:hover` and stayed, as 0257 decided. A real Down arrow 51 seconds in
left it up six seconds later, and so did a touch-type `pointerdown`
dispatched on the body; it left 3,210ms after the pointer was moved off.

The log laid in the page shows why. The browser sends the notice a
trusted `pointerenter`, with no `pointermove`, once the notice lies
under the resting pointer: 911ms and 913ms after the notice arrived in
two saves, and 5ms after, before the notice had opened, where
screenshots made the pane draw. The service's own `pointerenter`
listener stops the following and takes the hold as the pointer's coming
over the notice, which by this record nothing but a `pointerleave` lets
go. A real key 13ms after the notice had opened let the resting hold go,
and the `pointerenter` 697ms later held the notice again. The premise
0257 gave for asking `:hover`, that no `pointerenter` fires for a
pointer that did not move, did not hold in this browser: the event comes
late, not never. Whether a browser in view on a screen sends it is not
read; the delay followed the pane's frames, shorter where frames were
forced.

**Behind a stand-in the release reads as decided**, diagnostic-grade: a
capture listener on `window` stopped that one trusted `pointerenter`, so
the hold stayed the one taken at opening. A `keydown` of Shift left the
notice up five seconds later; a real Down arrow let it go, gone 3,209ms
after. A touch-type `pointerdown` on the notice kept it five seconds,
and one on the body let it go, gone 3,118ms after. A real Tab landed on
*View* and focus held the notice six seconds; a real Shift+Tab took
focus away and it was gone 3,111ms later, the pointer still resting on
it. Clear of the pointer, a saved notice left 3,407ms after it arrived.

Not read: a bare modifier by a real key, a finger's tap, the pane in
view, and a second browser.

That was the reading of the first cut. The service was then changed as
the Decision now says, and the journey was read again late on
2026-12-22, on the tree at `2f26f3e5`, with the pane reported out of
view and nothing stopped.

**By real input the release now passes.** The browser's trusted
`pointerenter` still came, with no `pointermove`, in each of seven
saves: 754ms to 955ms after the notice arrived, 558ms to 768ms after
`afterOpened` where that was stamped. The notice was held, up 9.9
seconds after it arrived. A `keydown` of Shift dispatched in the page
left it up five seconds later; a real Down arrow let it go, gone 3,208ms
and 3,095ms after the key in two saves, and 3,208ms after one pressed
483ms after the `pointerenter`. No `pointerenter` followed a release. A
touch-type `pointerdown` on the notice kept it five seconds and one on
the body let it go, gone 3,089ms after. A real Tab landed on *View* and
focus held the notice six seconds; a real Shift+Tab took focus away and
it was gone 3,085ms later, `:hover` still true. A pointer moved once
elsewhere and then onto the notice held it through a real Down arrow,
six seconds, and it was gone 3,209ms after the pointer left. Clear of
the pointer, a saved notice left 3,405ms after it arrived.

**The gap below was read as written.** A pointer whose first move since
the save carried it onto the notice was sent its `pointerenter` 1ms
ahead of its `pointermove`; the notice was held, and a real Down arrow
let it go, gone 3,125ms after, the pointer over it.

**The pane's modifier keys carry no name.** Its real Shift, Control and
Alt each arrive as a `keydown` whose `key` and `code` are empty, which
the service does not take for a bare modifier: each let the notice go,
gone 3,077ms and 3,211ms after. A keyboard's own Shift names itself;
the bare modifier is read by the dispatched key and by the specs.

Not read: a `pointerenter` that comes before the notice has opened,
which two screenshots after a save did not bring about this time; a bare
modifier by a real key; a finger's tap; the pane in view; and a second
browser.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms, by a real mouse and real keys with nothing dispatched
and nothing stopped, at 1024 by 768 and in a window 596 wide, the phone's
layout. The browser's `pointerenter` for a notice that opened under a
resting pointer came 3 to 8ms after the notice arrived in each of seven
saves, before the notice had opened, its entering animation ending 164 to
190ms after: the case left unread above, and the notice was held and let
go as decided. The real Shift, Control and Alt arrived named, `"Shift"`
and `"ShiftLeft"` and the like, and each left the notice up 5.5 seconds
later; a real Down arrow let it go, gone 3,082 and 3,090ms after. A real
click on the notice's words kept it 5.5 seconds; a real click on the
header bar let it go, gone 3,078 and 3,088ms after the press, the
pointer's `pointerleave` 1 to 3ms ahead of the `pointerdown`, so a mouse
does not tell the press from the leaving. A real Tab landed on *View* and
focus held the notice six seconds; it was gone 3,093 and 3,110ms after a
real Shift+Tab, `:hover` still true. Moved elsewhere and then onto the
notice, the pointer held it through a real Down arrow, gone 3,081 and
3,085ms after it left; a first move onto the notice, its `pointerenter`
1ms ahead of the `pointermove` or in the same millisecond, held it until a
real Down arrow, gone 3,077 and 3,115ms after. Clear of the pointer a
saved notice left 3,265ms after it arrived. Not read: Meta, a finger's
tap, a second browser and a screen reader.

## Known gaps

- **A `pointerenter` the browser sends by itself ended the release, in
  this record's first cut.** Journey 204 met a trusted `pointerenter` on
  a notice that opened under a resting pointer, with no move. The
  service took it for the pointer coming over the notice, so from then
  on neither a press elsewhere nor a key let the notice go, and a reader
  at the keyboard was where 0257 left them. The specs sent no such
  event. Closed since: a `pointerenter` before the pointer has moved is
  now the notice arriving, and the specs send it. Journey 204's second
  reading passed by real input. Still unread there: the event coming
  before the notice has opened.
  Read in view on 2026-12-23: the event came 3 to 8ms after the notice
  arrived, before it had opened, in each of seven saves, and the release
  passed by a real mouse and real keys.
- **A pointer whose very first move carries it onto the notice is held
  as one at rest.** The browser sends the `pointerenter` of a move ahead
  of its `pointermove`, so `moved` is still unset when it arrives. The
  notice is held and followed, and leaves when the pointer does, but a
  key or a press elsewhere lets it go with the pointer over it. A
  pointer that had already moved since the notice was raised is not
  affected.
- **A notice let go by a key leaves from under a pointer still lying on
  it**, even if that pointer then moves within the notice: no boundary
  event comes for a pointer already inside.
- **The specs send the `pointerenter` alone.** A browser sends
  `pointerover`, `mouseover` and `mouseenter` with it, which the service
  does not listen for.
- **A mouse parked where notices open still holds each timed notice until
  something is pressed or it moves.** That is by decision: 0257's hold
  stands, and a reader who only watches sees the notice stay.
- ***View* still stays three seconds.** 0222's gap stands: nothing
  lengthens it.
- **Not heard on a screen reader.**
- **A finger's tap is not sent by the browser pane.** Its clicks arrive
  as a mouse's, which moves first. The journey dispatches a touch-type
  `pointerdown` in the page; a real tap is a device's to read.
- **`:hover` and `(hover: hover)` are still stubbed in the specs**, as in
  0257.
