# 317. The audit probes read a control by the part its scroller shows, a fixed bar as a layer, and a row without its swipe drawer

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #671, #680, #685, #690

Reference documentation lives in
[the audit harness's README](../ui-audit/tools/README.md) and
[../testing.md](../testing.md).

Four of the audit's probes listed things no reader can meet, and four
follow-up lists carried the same lines: a control scrolled part way out of
a strip read as covered by the button past the strip's end, a row under
the bottom bar read as covered by the bar's buttons, a field scrolled out
of a dialog's body read at all, and every phone row on `/transactions`
failing the overflow and clipped-text probes on its own drawer of swipe
actions. Each was read past by hand on every sweep. This change corrects
the four probe files and holds each correction by cases. No screen of the
app changes.

Closes a gap of
[0260](0260-the-target-probes-read-an-after-by-its-margins-and-five-surfaces-touch-spans-no-longer-overlap.md):
content under a fixed bar is no longer one layer with it, and a field
scrolled out of a dialog's body is left out.

Closes two gaps of
[0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
the false pair past a scroller's clip, and what is scrolled under a fixed
bar.

Closes two gaps of
[0276](0276-a-transaction-row-is-the-pointers-target-and-p3-reads-its-button-by-the-row.md):
a row under the bottom bar, and a control partly scrolled out of a strip.

Narrows a gap of
[0241](0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md):
P1 and P2 no longer name a phone row for its swipe actions; the browser
run that record lacks is still not made.

Extends the two target probes of 0260 and the spec that holds their
copies equal. Keeps 0276's row for its `.row-activate` button, and the
drawer of
[0017](0017-the-row-stacks-and-actions-ride-behind-a-swipe.md) where it
stands.

## Context

- **A control in a strip that scrolls (#680, #685, #690).** P3 and P4 cut a
  touch span and an `::after` to the ancestors that clip them, and not the
  control's own box. On `/transactions` at 320 and 375 the quick filter
  *Custom* overlaps the filters button only past the edge where
  `.quick-filters` clips it, and on `/household` at 320 and text size 1.3
  the period strip's *Year* toggle lies under the calendar button the same
  way. Journey 208 read each overlap wholly past the clip. P3 listed each
  as covered and P4 as a pair.
- **A fixed bar (#680, #690).** Both probes knew two layers, an overlay
  pane and the page. The shell's header and bottom bar are `position:
  fixed` boxes over the page's scroller, so a row whose box reached under
  the bottom bar had its points answered by the bar's buttons, and since
  0276 made the row the button's area it showed more often. P4 paired the
  row's button with a bar button over any part of the row.
- **A field scrolled out of a dialog's body (#680).** Its box lies under
  the dialog's title or actions, and both probes read it there.
- **A row's drawer (#671).** `.transaction-row` clips, and its
  `.row-swipe-actions`, 144px wide, stands 144px past the row's edge
  until a swipe brings it in. So every phone row holds 144px more than it
  shows: P1 listed its watched cells as `unscrollable-overflow`, and P2
  listed the row as `clipped-x` for the words *Edit* and *Delete*. A new
  overflow in a row could not be told from that one.

## Decision

### P3 and P4 cut a control's area to what clips it

Both files already carried `clipped`, which meets a box with every
ancestor whose overflow is not `visible`. After a control's area is
joined (its box, its span, its `::after`, a form field's wrapper or a
row), it is cut the same way from the parent of the control, or of the
wrapper or row that stands for it. The part left is what the page shows.

- **P3 asks its five points of that part**, and prints it as `shown`
  beside `area`.
- **The floor is still read from the whole area.** A toggle half out of
  its strip is not a smaller target; it is one the reader scrolls to.
- **P4 pairs the shown parts**, and reads each control's edges figure
  from its shown part. `first` and `second` still print the whole area,
  the one P3 prints as `area`.
- **A control with no part shown** is asked no point by P3, which reads
  all five as unseen and `hits` as `0/0`, and is left out of P4's pairs.
  Both summaries count it as `scrolledOut` where a box that scrolls holds
  it.
- **A control a clip that does not scroll cuts is cut off, and fails.**
  `clipped` records, for each ancestor that cuts the area by more than
  1px on an axis, whether the ancestor scrolls on that axis: its overflow
  there is `auto` or `scroll` and it holds more than it shows. Where it
  does not (`hidden`, `clip`, or a scroller with nothing to scroll), no
  scroll brings the rest back. P3 always lists such a control, a 44px
  icon button pushed past a card's edge at 320px as much as a small one,
  with `cutOff: true` in its row and the verdict `fail`, whether half of
  it shows or none; the summary counts it as `cutOff`, not as
  `scrolledOut`, and fails for one. P4 counts it the same way in its
  summary, pairs it by the part that shows and leaves it out where none
  does; P4's verdict stays its pairs', P3 being the probe that fails a
  cut.
- **An ancestor cuts only what it contains.** `clipped` takes the
  `position` of the box it cuts and walks by containing block: a
  `position: fixed` control is cut by no ancestor but one whose
  `transform`, `perspective`, `filter`, `contain` (`paint`, `layout`,
  `strict` or `content`) or `will-change` naming one of the first three
  makes it the containing block, and a `position: absolute` control by
  no `position: static` ancestor without one of those. From the
  containing block upward the walk goes on by that box's own position.
  A touch-target span is cut by its own position the same way.

### A fixed bar is a layer of its own

A bar is a `position: fixed` box that spans the window one way and takes
under half of it the other, found by walking up from the element (`bar`).
The header and the bottom bar are bars. The page's scroller, fixed and
most of the window, is not, and neither is a small fixed box. A control's
layer is its overlay pane, else its bar, else the page.

- **P3 counts a point on a bar the control is no part of as under a
  bar** (`underBar` in the row and in the summary), apart from
  `underOverlay`. Neither is a press another control takes.
  `elementFromPoint` answers what is painted on top, so the other way
  round is no layering by design: a point of a bar's control that lands
  on a control of the page is the page painted over the bar, and it is
  read as any covered control is, listed in `takenBy` and failed.
- **P4 skips a pair in two layers**, as it skipped one between a pane and
  the page, with one exception: a control of the page and a bar's control
  are paired where `elementFromPoint` gives the overlap's centre to the
  page's control. Two controls of one bar are still paired.

### P1 and P2 leave the drawer out

- **P1** reads a clipping row's `scrollWidth` with each
  `.row-swipe-actions` directly inside it taken out of the layout: the
  drawer's inline `display` is set to `none`, the width read, and the
  value that was there restored, the `style` attribute removed where
  there was none. A row that holds more than it shows beside its drawer
  still fails.
- **P2** does not read the words of a `.row-swipe-actions` inside the
  clipping box as cut. The row's own words past its edge still fail, and
  the reading prints those words alone.
- Each summary counts the drawers it left out, `drawersLeftOut`, so a
  walk sees that the discount was made.

### Where it is held

`src/app/shared/audit-probes.spec.ts` evaluates the probe files over
fixtures, 46 cases where it ran 12:

- *the audit probes P3 and P4 over what a press can reach*, 28: a strip
  100px wide round three 60px buttons with a button flush against its
  end; a fixed bar across the window's foot over a control of the page,
  and a control of the page stood over the bar's button; a fixed box
  sized in parts of the window, across it at four and six tenths of its
  height, down it at three and six tenths of its width, and over the
  whole of it and all but a twentieth; a card 110px wide that clips round
  four 44px buttons, the third cut in half and the fourth wholly, read
  under `hidden`, `clip` and `auto`; and a 44px button placed past a
  clipping box by `position: fixed` and by `position: absolute`, with and
  without the box containing it. One case holds the two files' copies of
  `clipped` and of `bar` equal, as another holds `afterBox`.
- *the audit probes P1 and P2 over a row with its swipe actions put
  away*, six: a stand-in row by its classes alone, with and without a
  line that does not fit, and one case that reads the drawer's `style`
  after P1 has run.

Before the change ten of the sixteen failed. The six that passed are the
pins: the fixtures' own geometry (the row holds 144px more than it shows,
the bar is painted over the control), the bar's own button and the pair
two of its controls make, P1's overflow beside the drawer, and a drawer
whose `style` nothing has touched.

A review of that change added eighteen. Twelve failed before the probes
were corrected again: the card's five, the two with a control of the
page over the bar's button, and five of the six round a fixed or
absolute control. Six are pins: the five that hold what makes a fixed
box a bar, and the browser showing the fixed button past the box that
clips its parent. Two earlier cases were made firmer: P1's row that
holds more beside its drawer now overflows by less than 144px and its
`detail` is read, and the bar's own button is shown to be one of the
targets counted.

## What was rejected

- **Reading the floor from the shown part.** Every control at the end of
  a strip would fail 40px at some scroll position.
- **Every `position: fixed` box as a layer.** A floating control over a
  row is a true pair, and the case *P4 still pairs it with a control from
  outside standing over the row* holds one.
- **Naming the bars by the shell's selectors.** The fixtures would borrow
  `app-header` and `.bottom-nav-container`, and a bar added later would
  be missed. The drawer is named by its class, since nothing else about
  it says it is one.
- **Taking 144px off the row's width in P1.** An overflow narrower than
  the drawer would hide behind it, which is the case #671 asks to see.
- **A shared module for `clipped` and `bar`.** 0260 turned one down for
  `afterBox`: each probe is pasted into a console alone.
- **Dropping a scrolled-out control from P3's rows.** Its size is still a
  reading, and the summary's count says why no point was asked.

## Departures

- **#690 asks that P3 read a control "by the part its scroller shows".**
  The points and P4's pairs are read so; the floor is not, for the reason
  above.
- **P1 changes the page for one reading.** The harness README said each
  probe only reads. It now says what P1 sets and puts back.
- **`underBar` is a figure of its own**, where the lines ask only that a
  bar be a layer.
- **Two commits, not one.** #680 and #690 speak of one change to the two
  target probes; the drawer is a second change to the other two files.
- **No browser reading is in this record.** The probes were not pasted
  into a page here; the journeys that read them come later in the branch.

## Consequences

- A sweep's P3 and P4 rows on `/transactions`, the dashboard and
  `/household` at a phone's width should lose the false pairs the earlier
  records list, and a reading made with the older probes is not
  comparable on a control in a strip, under a bar or in a dialog's body.
- P1 and P2 should read `/transactions` clean on a phone row, with
  `drawersLeftOut` at the number of rows read.
- A third probe that needs a clip or a layer copies `clipped` and `bar` a
  third time, and the spec's comparison is widened to it.

## Known gaps

- **Not read in a browser.** Each correction rests on its fixtures. The
  pages the issues name, and #690's P4 reading of the phone rows, are
  still to be read with these files. *2026-12-29:* journey 253 ran P1 to
  P4 that day over the app's pages on the emulators, at 375 by 812 and at
  320 by 800 in light, in a hidden pane: a control under the bar, one cut
  off by a clip, an open dialog, and the drawers left out read as this
  record says. Not read: the probes at 1440, the dark theme, and anything
  as painted.
- **A bar is geometry.** The navigation drawer is 280px wide and as tall
  as the window. On a phone, 280 of 375, it takes over half the width,
  so it is no bar and no overlay pane, and the page under it is still one
  layer with it. Open over the page at a tablet's 768px it takes under
  half, so there it is a bar, and the page under it reads as `underBar`.
  A `position: sticky` header is no layer either: a table's rows
  scrolled under their sticky head are still paired with it.
- **Page content laid out permanently under a bar passes.** A control
  whose points all land on a bar is counted `underBar` and not failed,
  whether a scroll would bring it out or the layout leaves it there for
  good. The count is what a walk has to read.
- **Only `overflow` clips.** A `clip-path`, a `contain: paint` and a mask
  are not read by `clipped` as clips.
- **What `clipped` does not know of a containing block.** An inline box
  that is positioned is skipped, so an absolute control inside one is
  walked on to the next block. `backdrop-filter`, `container-type` and
  `content-visibility` are not read as making a containing block for a
  fixed control, and an element in the top layer (a popover, a modal
  `dialog`) is walked as if it stood where its markup does. A sticky
  control is cut where its box stands when read.
- **A clip moved by script reads as cut off.** A strip that pages by a
  transform inside `overflow: hidden`, as Material's tab header does
  where the app has not made it scroll, has its far tabs listed and
  failed, though its paging buttons bring them in. A walk reads those
  rows past.
- **A scroller's near side.** Content before a scroller's origin, which
  no scroll reaches, reads as scrolled out where the scroller holds more
  than it shows on its far side.
- **1px of tolerance.** A control cut by 1px or less is not called cut
  off.
- **A sliver.** A part under 2px wide or tall has its edge points fall
  outside it.
- **The floor of a control that is never wholly shown** is read from an
  area the page never gives it.
- **The drawer is found by its class and its place**, a
  `.row-swipe-actions` directly inside the box that clips. Another
  component's off-stage drawer is still read as overflow, and P2 leaves
  this one's words out when it is open as well, where nothing of it is
  cut.
- **P1's change can be seen.** An attribute observer on the drawer would
  be told of the `style` written and removed. Nothing in the app watches
  one.
- **`capture-overflow.mjs` carries the same measure as P1 and was not
  changed.**
  *Closed by
  [0331](0331-the-more-tags-chip-stands-beside-its-strip-a-search-box-is-a-24px-target-a-fitted-figure-counts-the-icon-beside-it-and-the-recurring-forms-pair-tightens-at-large-text.md):
  it evaluates the file of P1 and keeps no copy of the measure.*
