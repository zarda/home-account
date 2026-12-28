# 303. A resting pointer gets its tooltip, a wide figure keeps its button, and the scroll padding stays

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #671

Reference documentation lives in
[../layout.md](../layout.md),
[../routes.md](../routes.md),
[../accessibility.md](../accessibility.md) and
[../testing.md](../testing.md).

Three lines #671 lists first, as what a reader can meet. On a phone-width
window the header leaves on a downward scroll and comes back on an upward
one, and its three tooltips are held shut until it is back and still. A
pointer that rested where a header button arrived then got no tooltip
until it left the button and came back. It now gets one. The page's
scroll padding, the header's height, stands whether or not the header is
on screen, so focus on a control near the top of the window scrolls the
page further than an absent header needs. That is kept, with its reason,
and a case now holds it. The third line, a wide figure in a recurring row
that sends *Track as recurring* to a line of its own, is not decided in
this record yet (below). #671 stays open for the rest of what it lists;
these are rows of tracker #622.

Closes a gap of
[0243](0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md):
a pointer resting where the header arrives got no tooltip from the slide
back.

Keeps 0243's hold of the three tooltips while the header is away or
sliding, and its tooltip for the button that holds keyboard focus, which
still comes first.

Keeps the scroll padding
[0220](0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md)
gave `.main-container`, at the header's height at all times. #671 lists
under 0243 that it stands while the header is away; this record accepts
that and says why.

## Context

**The pointer.** `HeaderComponent` disables the tooltips of *Toggle
sidebar*, *Command Palette* and *Smart Search* from the moment the header
leaves until its slide back has ended (0243). At rest, `rest()` let them
go and opened the one whose button held keyboard focus, through Material's
`show()`. A pointer was given nothing. Material opens a tooltip on
`mouseenter`, a disabled tooltip does not open for a pointer that enters
it, and a pointer that does not move sends no second `mouseenter` when the
tooltip is enabled again. The header leaves only under 600px. A phone has
no hover there; a desktop window that narrow has, and its mouse met this.
0243 recorded it and did not read it.

**The padding.** `.main-container` carries `scroll-padding-top: calc(64px
+ var(--safe-top))`, so that a section brought to the top of the view
(`landOnSection`), or a control scrolled to by focus, stops under the
fixed header and not behind it. The rule does not know whether the header
is on screen. With the header scrolled away, focus on a control lying in
the top 64px of the window still scrolls the page to bring it below a band
that nothing covers.

## Decision

### At rest, the button the pointer stands on is handed a `mouseenter`

`showFocusedTooltip()` runs after the render that enables the three
tooltips again. It opens the tooltip of the button that holds keyboard
focus, as before. With no such focus, it looks for the tooltip button the
pointer rests on, and dispatches a `mouseenter` on that button.

The event is the one the still pointer never sent, and Material's own
handler answers it. So the tooltip:

- opens after Material's show delay, below its button, as on any hover;
- closes after its hide delay when the pointer leaves, because that same
  handler begins to listen for the leaving, once for the button;
- stays open while the pointer crosses from the button onto the tooltip;
- gains no second listener when the header comes to rest twice under the
  same pointer.

Calling `show()` for the pointer, as for keyboard focus, would open a
tooltip that nothing closes: Material arms its leave listeners in the
handler for the pointer's entering, not in `show()`.

### Keyboard focus wins, and a touch screen gets nothing

One tooltip is what a reader follows. Where a button holds keyboard focus
and the pointer rests on another, the focused button's opens and the
pointer's does not.

`restingPointer()` answers a button only where the device's pointer can
hover (`(hover: hover)`). A touch screen answers `(hover: none)`: a finger
rests nowhere, and a `:hover` left behind by a tap is no pointer.

The button itself is the one of the three that matches `:hover`, read by
`hoveredButton()`. It is a method of its own, and protected, so a spec can
answer for it: a test runner moves no real pointer, and nothing there ever
matches `:hover`.

### The scroll padding stays as it is

`scroll-padding-top` is not made to follow the header.

The header comes back on any upward scroll, however small
(`computeVisibility`), and on focus entering it. A landing above the
viewport is reached by scrolling up. Computed with a smaller padding
because the header was away as the scroll began, it would bring the
header back over the very thing it had just placed at the top of the view.
`landOnSection` sets a section `block: 'start'` and relies on the padding
to keep it clear.

So the cost that stands is the smaller one: with the header away, focus on
a control in the top band scrolls the page by up to the header's height
more than it needs. Nothing is hidden by it.

### A wide figure and its button

**Not decided here yet.** Whether a recurring row's wide figure still
sends *Track as recurring* to a line of its own
([0240](0240-a-recurring-rows-text-opens-its-payments.md))
is to be read in a browser at 320px before any rule changes, and that
reading decides whether the row changes or the line is struck. Nothing
about the row changed with this record.

### Where it is held

- **The pointer.** `header.component.spec.ts`, under *and the tooltip of
  the control focus lands on*, *and of the control a pointer rests on, the
  header brought back by an upward scroll*: *opens the tooltip of ${name}
  below its button once the header rests under a pointer standing on it*,
  for each of the three buttons; *closes that tooltip as the pointer
  leaves the button*; *keeps that tooltip open as the pointer moves from
  the button onto the tooltip itself*; *listens once for the pointer
  leaving a button the header came to rest under twice, and one leaving
  closes the tooltip*; *opens the tooltip of the button that holds
  keyboard focus, not the one the pointer rests on, when both exist*;
  *opens nothing on a device whose pointer cannot hover, whatever the
  header reads as hovered*; *opens nothing when the pointer rests on none
  of the three*; *reads the hovered button from the page, which holds none
  under a test runner that moves no pointer*.
- **The padding.** `main-layout.component.spec.ts`: *keeps the page's
  scroll padding at the header's height while the phone header is away,
  since any upward scroll brings it back over a landing*. It reads the
  computed `scroll-padding-top` with the header on screen, equal to the
  container's top padding and at least 64px, and reads the same value with
  the header's `scrolled-away` class set.

## What was rejected

- **`show()` for the pointer, with a leave listener of the header's own.**
  It was built so first. The listener hid the tooltip as the pointer left
  the button, which is also when the pointer crosses onto the tooltip,
  where Material keeps it open; and each rest under the same pointer added
  another. Material's handler does both already.
- **A padding that shrinks while the header is away.** As above: the
  first upward scroll brings the header back over the landing.

## Consequences

- In a desktop window under 600px, a mouse left where a header button
  comes back shows that button's tooltip without being moved.
- The pointer's tooltip opens after Material's show delay, as a hover's
  does.
- A synthetic event is sent to a button of the header. Anything else that
  listens for `mouseenter` on those three buttons hears it too; nothing
  does today.
- `scroll-padding-top` is one value at all times, and a case fails if it
  is made to follow the header.
- A fourth tooltip button in the header joins both rules by being among
  `tooltipButtons()`.

## Known gaps

- **No real pointer was moved in a spec.** The cases answer
  `hoveredButton()` themselves and stand in for `matchMedia`. One case
  reads that the real method finds no hovered button under the runner. A
  mouse resting on a button as the header returns is a browser's to show.
- **The fix rests on Material as it is installed:** a `mouseenter` on the
  tooltip's host shows it and arms the leave listeners once. The cases
  open Material's real tooltip, so a release that changed either fails
  them.
- **`:hover` is taken at the browser's word.** Whether a browser still
  matches it for a pointer that has since left the window was not read.
- **Focus near the top still scrolls further than it needs** while the
  header is away, by up to the header's height. Accepted above.
- **The padding's case reads a class set by hand** on the header's host,
  in Karma's window, and reads the computed value. It scrolls nothing and
  makes no landing.
- **A long press on a phone, WebKit and the system's own reduced-motion
  setting** are as 0243 left them, not read.
- **The recurring row is undecided**, as above.

## Browser run

To be recorded after journeys 236 to 240.
