# 277. The vertical arrows on a region that scrolls sideways stay the browser's

**Status:** Accepted · **Date:** 2026-12-23 · **Issues:** #685

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

With focus on the Monthly Details table's region at a phone's width, a
real ArrowUp or ArrowDown moves the page by 40px. The region scrolls
sideways only, so the browser gives a vertical arrow to the page, as it
does from any focused element. That is left as it is: the region takes
Home and End, and no other key. This record decides it and corrects an
earlier reading. No code changes, and no case is added. The finding is a
row of tracker #622, from its follow-up bundle #685.

Corrects a reading of
[0244](0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md):
its browser runs had Up and Down on that region moving nothing. They move
the page.

Keeps 0244's decision whole: Home and End taken where the browser would
spend them elsewhere, and the arrows, the page keys and Space the
browser's.

## Context

0244 gave a region that scrolls a tab stop, a role and a name, and took
two keys on a host that overflows sideways and not downward: Home and
End. The browser would spend those on the page's far ends, since it finds
nothing in the region for them to scroll. Every other key was left to the
browser, by that record's own words: *No other key is taken.*

Journey 174 reads the Monthly Details table on `/reports?tab=monthly`,
where the region is 216px wide at 320px and scrolls 284px sideways and
nothing downward. Its first readings, taken with the pane out of view,
had step 3 say that Up and Down move nothing, the page being at its own
end. The reading in view of 2026-12-23 found otherwise: a real ArrowUp
and ArrowDown moved `.main-container` by 40px.

#685 lists it as the page moving *behind the open dialog*. Journey 174
has no dialog. The region is the table's, on the page.

## Decision

### The vertical arrows are not taken

On a region that scrolls sideways only, ArrowUp and ArrowDown stay the
browser's. The browser scrolls the page for them, by its own step, as it
does from any focused element.

Taking them would leave a keyboard reader whose focus is on the region
unable to move the page a line. The directive takes Home and End for
another reason, 0244's: the browser would spend them on the page's far
ends.

### The reading is corrected, not the code

Journey 174's step 3 now says what a real key does: End and Home hold the
page and are prevented; a real ArrowUp moves `.main-container` by 40px
and ArrowDown brings it back, neither prevented, with the region's
`scrollLeft` unchanged.

### Where it is held

No case is added. `scroll-region.directive.spec.ts`, under
*ScrollRegionDirective*, *Home and End*, already holds it: *takes no
other key: the arrows, the page keys and Space stay the browser's*
presses ArrowUp, ArrowDown, PageUp, PageDown and Space, among others, on
a host that overflows sideways only, and reads each keydown unprevented
and the host's `scrollLeft` unmoved.

A spec's key scrolls nothing and moves no page, so the page's own move
under a real key is journey 174's to read.

## Consequences

- Nothing changes for a reader. On the Monthly tab at a phone's width,
  Left and Right move the table, Home and End take it to its ends with
  the page still, and Up and Down move the page.
- Journey 174's step 3 reads as the browser behaves.

## What the browser runs found

Journey 174's step 3 of [e2e.md](../e2e.md), read again on 2026-12-23 on
the tree at `abb450a5`, at 320 by 640 on `/reports?tab=monthly`, on the
emulators, by real keys. The app reported the session's window off
screen, so it was not read in view; each key was read 0.7 s after the
press, the frames slow. The region carried `tabindex="0"` and
`role="region"`, 216px wide, and `.main-container` stood at 914 of 914.

| Key | Prevented | Read |
|---|---|---|
| End | yes | the region's `scrollLeft` 284, the page at 914 |
| ArrowUp | no | the page from 914 to 874, seen by the next reading |
| ArrowDown | no | the page back at 914 |
| Home | yes | the region's `scrollLeft` 0, the page at 914 |

It agrees with the reading in view of the same day, made over tree
`c328c1ba`.

Not read: the region's `scrollLeft` after each arrow; PageUp, PageDown
and Space by a real key; 375px; a screen reader; WebKit and Firefox.

## Known gaps

- **The page's move under a real vertical arrow is held by no case**,
  only that the directive does not take the key. A spec's key moves no
  page.
- **The page keys and Space were not pressed by a real key** on the
  region; the case holds them unprevented.
- **Not read in a second engine, nor with a screen reader.**
