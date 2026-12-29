# 200. On a phone the review card gives its rows the card's width, photos stand together above other files, and the upload area hands focus on only when it held focus

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #557

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../ui-overflow.md](../ui-overflow.md), [../testing.md](../testing.md),
[../performance.md](../performance.md),
[../import-fields.md](../import-fields.md),
[../receipt-import.md](../receipt-import.md) and [../e2e.md](../e2e.md).

#557 gathered what
[0192](0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)
and
[0193](0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)
left of the import under their Known gaps, beside three gaps of
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
upload area that 0193 had carried. On a 320px page the review card ran 218px
wide in the pane with its 40px checkbox column down its whole height, and its
overflow spec had never measured the phone card. The location chip's two
glyph-only controls were too narrow to the touch. A photo could still be
drawn over a CSV mid-drag; the lifted row's badge, the hover lift's
exclusion and a touch drag had never been read. A zone that holds files
still repainted under the pointer. A focused receipt-or-statement chip was
worked by hand, and axe never scored the chips. A pick through Browse
dropped focus to the page, a tap on a remove moved focus on WebKit, and no
gate read a file input inside the element whose click asks for it.

This record makes the shell's gutter the page's only one on a phone and the
review card a grid there; lists the photos together above every other file,
so the offsets CDK slides them by stay exact; gives the two glyph-only
controls 40px to the touch; repaints only the empty zone; hands focus to
*Add more* after a pick through a focused Browse; adds a twelfth rule to
`icon-labels:check`; reads the chips focused and has axe score them; and
keeps a remove's focus hand-off for a remove that held focus, after a tap on
the iPhone simulator drew the focus indicator on the next remove unasked.
Two changes go past the issue's words: rows no longer keep the order they
were picked in once photos and other files are mixed, and a mixed pick's
history record now takes its first photo's name. The first browser run met
two defects on the same screens, an Enter that opened again the review
card's field it had just committed, and a wrapped file name centred in the
upload list; both are fixed here.

Closes three gaps of [0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md):
the pick through Browse that drops focus to the page, the tap's remove that
moves focus on WebKit, and no gate on a file input inside the element whose
click asks for it; two of [0192](0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md):
the review card at a 320px page, and the location chip's two small targets;
and eight of [0193](0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md):
the photo drawn over the CSV, the lifted row's unread badge, no drag read on
a device, the hover fill on a zone that holds files, the lift read from its
rule, the chips axe left unscored, the focused chip no case pinned, and the
three upload-area gaps it carried.

Amends 0187's *Photos are numbered among photos* and 0193's *A row that is no
photo is no drag item*: the files no longer keep the order they were picked
in, but list the photos together above the other files, each kind in the
order it came. Takes up two choices 0193 turned down, a list that gives up
pick order and an axe reading of the chips with their focus indicator spans
hidden, each for a reason given below. Corrects, by record, 0193's premise
that the app still runs in iOS 15's WebView (#559), its figures for the slot
on a hovered zone, and 0187's statement that a tap's remove puts focus on the
next remove. The focus indicator the chips draw is 0201's.

## Context

**The review card at a 320px page.** Under its 768px rule the wizard padded
itself `12px 16px 32px`, 16px a side inside the shell's own 16px, so a 320px
page left the review table 256px, the card 234 and, in the pane beside 16px
of its scrollbars, 218. Its phone block (`max-width: 599.98px`) stood in the
sheet before the 768px block, so a phone rule written there lost to the
768px padding shorthand. The dashboard, About and Settings keep no gutter
of their own. On the card, the checkbox column (Material's 18px box with
11px of padding a side, its empty label not shown) and a 10px gap ran down
the card's whole height, so every row of the card got 150px. The card's
600px media block stacked the rows but kept the column, and Karma's 756px
window never fires it: the overflow spec had only ever read the desktop
row, in a 288px box, 32px more than a 320px phone gave, as its header said.

**The location chip's glyph-only controls.** `.extra-remove` and
`.extra-country` share a 20px box whose `::after` reaches 10px up and down
and 6px to either side. `.extra-country` then set `min-inline-size: 20px`,
so the country button showing only its globe glyph was a 20px box with a hit
area 32px wide. On a chip with a country and no name, the place trigger held
only an `edit` glyph, 14px, and its `::after` reaches 9px back and stops 2px
in: 21px wide.

**The drag.** Only a photo's row is a `cdkDrag` (0193). CDK's sort strategy
slides each photo a drag passes by the dragged row's height plus its gap to
the neighbouring photo, and with a CSV between two photos that gap took in
the CSV's whole row. When two photos differ in height by more than the
list's 8px gap, as when a long name wraps, or when the pointer jumps past
two rows in one move, a passed photo or the slot was drawn over the still
CSV until the drop. CDK 22.1.4 keeps that strategy private (`_sortStrategy`)
and offers no public hook; its offsets are exact only for drag items that
stand together.

**The rest of the drag.** CDK shows the lifted row as a popover in the top
layer, and the browser's rule for a popover gives it `overflow: auto`; the
photo's number is drawn 6px outside the row, so it might be clipped. That
was read in CDK, never measured. The hover lift's exclusion while a photo is
held was read from its rule only. `dragByHandle` sends mouse events alone,
so no spec and no run had driven CDK's touch path.

**The hover.** `.dropzone:hover` painted `--surface-hover` on every zone,
though once a file is listed a click on the zone opens nothing (*Add more*
does). The multi-image hint renders only in a zone that holds files, so its
own hovered mix, `.dropzone:hover .multi-image-hint`, only ever met a zone
the fill should leave alone.

**The chips.** The wizard spec's painted case read the receipt-or-statement
chips at rest, each with `.mat-mdc-chip-focus-overlay` held at opacity 0,
and let focus go before its second reading. Focused, Material lays the
label's colour over the fill at `--mat-sys-focus-state-layer-opacity`, 0.12,
which brings the picked label from 7.22:1 to about 6.0:1 in light and 5.4:1
in dark, worked by hand. Axe left both labels `incomplete` (`bgOverlap`) for
Material's focus indicator span inside each, and the photos-picked sweep
left the chips out.

**Focus in the upload area.** `onFileSelect` listed the picked files and
asked for no focus. The list stands in the empty zone's place, so Browse,
focused, was taken out of the page and focus fell to `<body>`. And
`removeFile` handed focus on to the next remove after every press. A tap on
WebKit focuses no button it presses, so whether that hand-off drew an
indicator on the next remove after a tap was unread.

**The file input.** The empty upload area and the Data page's backup area
had each once had an `<input type="file">` inside the element whose
`(click)` clicks it, so every press asked for the picker twice (0187); no
rule of `icon-labels:check` and nothing in the template lint read that
shape, and an ESLint selector cannot tie one reference name across two
nodes.

## Decision

**On a phone the wizard keeps one gutter and the review card is a grid;
photos stand together above every other file; only the empty upload zone
repaints under the pointer; and the upload area hands focus on only when
focus was inside it.**

### The wizard keeps one gutter on a phone

The wizard's `@media (max-width: 599.98px)` block now stands after its 768px
block, and before its 480px one, and opens with
`.import-wizard { padding-inline: 0; }`. Below 600px the page's gutter is the
shell's 16px alone, as on the dashboard: a 320px page leaves the review table
288px, and a 375px page 343. The step content keeps its 5px of padding and
its `margin-inline: -5px`: Material's content container clips
(`overflow: hidden`), and the zone's frame ring, drawn while Browse holds
keyboard focus, needs those 5px inside it. The margin now takes them back
out of the shell's padding rather than the wizard's.

*drops the wizard's own gutter under the phone rule*, in the wizard spec,
reads the sheet through `styleRules()`: the `.import-wizard` rule under
599.98px declares its inline padding 0 and no block padding; it stands after
the one 768px rule that pads the wizard; and no later rule for the wizard,
under no query or a max-width one, puts inline padding back. Laid inline
through `underRule`, the stepper is then as wide as the wizard. It was red
first, with no rule. With the rule written where the block used to stand,
only the order check failed (`Expected 100 to be less than 96`): laid
inline, a rule's declarations skip the cascade, so the order is what catches
a rule in the wrong place. With `.import-wizard { padding: 8px }` added to
the 480px block, run once, the last check read
`Expected $.length = 2 to equal 0`
(`fix: the import wizard keeps one gutter on a phone`).

### On a phone the review card is a grid, read by the viewport and by the table's width

`.table-container` is an inline-size container, `review-table`. The old
600px block became `@mixin phone-card`, whose rules are the block's as they
were, with the grid added:

- `.transaction-card` is `display: grid` with
  `grid-template-columns: 40px minmax(0, 1fr)` and `row-gap: 0`; the base
  rule's `gap: 10px` gives the column gap, and its `align-items: flex-start`
  acts as `start` on a grid, so neither is written again.
- `.card-main` is `display: contents`, so its rows are the grid's items.
- `.card-top-row` takes `grid-column: 2`, beside the checkbox, which the grid
  places by itself, and `align-items: stretch`.
- `.card-bottom-row`, `.import-failure-reason`, `.card-extras` and
  `.notes-section` take `grid-column: 1 / -1`: the card's whole content
  width.

The mixin is included twice, by `@media (max-width: 600px)` and by
`@container review-table (max-width: 448px)`
(`fix: on a phone the review card stands its checkbox beside the top row and gives the rows under it the card's width`).
The viewport copy keeps the phone card wherever the old 600px rule stood. The
container copy reads the table's own width, so a table under 448px takes the
phone card whatever the viewport, and that is how Karma's 756px window reads
it. 448px is under the table a viewport just past 600px leaves, so nothing
above 600px changes: the survey worked that table out at 456px at a 601px
viewport beside a 17px scrollbar, and the browser run read 465px at 601
beside the pane's 8px one.

The card's `transition: all 0.2s ease` became
`transition: background-color 0.2s, border-color 0.2s`, the only properties
its hover, selected and duplicate rules change: with `all`, the grid's
`row-gap` slid for 200ms each time the card changed between its desktop row
and the phone card.

In the overflow spec, red first and green after:

- *stands the checkbox beside the top row and the rows under it across the
  card*, at 256px: `display` read `flex` for `grid`, and the rows' start and
  width were each 50px off. The lone probe's row carries an import failure,
  so the refusal is read too: with `.import-failure-reason` left out of the
  `grid-column: 1 / -1` list, run once,
  `the refusal's width against the card's content box, px apart: Expected 160 to be less than or equal 1`.
- *lays the phone card out by the same rules under the viewport query and
  the table's container query*: red first, with no container query; red
  again with a rule written in one copy alone.
- *changes between the desktop row and the phone card at once, with no part
  of the card sliding*: it flips the probe from 900 to 256px and lists the
  card's running transitions; red with `row-gap` for both rows at both
  widths.
- *keeps the checkbox beside one column of rows where the table is 900px
  wide*, a pin: green on arrival, red with the query at 1000px.

At 256px the lone card is 234px wide, its top row 150 and every row under it,
the refusal among them, 200; in the two-row probe, beside Karma's 8px list
scrollbar, 226, 142 and 192.

### The overflow spec measures the phone card at 256px

The spec's three probes are 256px, where they were 288, and read the phone
card through the container query
(`test: the review card's overflow is measured at 256px, on the phone card`).
Their titles lose *288px*; the category case loses its 262px resize, is
titled *lets a long category name yield on the phone card*, and expects the
234px card less the scrollbar. 256px is now a floor 32px under the 288 a
320px page leaves.

Three cases failed at 256px. One was a floor in every language: the open
description editor stood at its own 175px, 33px past the top row, because
the phone column's top row kept its items at their start; the mixin's
`align-items: stretch` gives the editor the row's width, in the same commit.
Two failed on a key the probe echoes bare: the duplicate badge's, read
upper-cased, stood 48px past the 142px top row. A run with Verdana pinned,
the stand-in for CI's wider face, found one more: the bulk currency button's
bare key passed by 6.1px on this Mac's face and failed by 2.8px in Verdana.
Both keys, `import.duplicate` and `import.setCurrencyForSelected`, stand in
English through `catalogTranslator('en')` (`STANDS_IN_EN`), whose words fit
there.

### The location chip's glyph-only controls are 40px wide to the touch

`.extra-country` floors at the removal's 28px, where it floored at 20, so
its 6px overhangs make 40; and `.country-chip .place-name` takes
`min-inline-size: 33px` and centres its glyph, so 33 + 9 − 2 makes 40
(`fix: the glyph-only country and place controls are 40px wide to the touch`).
Only those two shapes grow, wider and not taller, and each overhang still
meets its neighbour's exactly. *keeps both of the location chip's controls
reachable, and its editor inside the card* now reads each glyph-only
control's `::after` as drawn and absolutely placed against a positioned
button, and its width: red first,
`Expected 32 to be greater than or equal 40` for the country button and
`Expected 21 to be greater than or equal 40` for the nameless place trigger.
The case also picks Japan for a named chip and holds its three hit areas
apart, which a `margin-inline-end: 0` on that chip's country button turns
red.

### Photos stand together above every other file

`take()` lists the photos above every other file: the photos it held, then
the new photos, then the other files it held, then the new ones, each kind
in the order it came. `onFileDrop` makes the move with `moveItemInArray` on
a copy of the list, since a photo's place among the photos is now its row.
`swapWithPhoto` lost its loop that stepped over files that are no photo: an
arrow swaps a photo with the photo beside it, and at either end of the
photos nothing moves
(`fix: photos stay together above other files, so a dragged photo is never drawn over the CSV`).
With the photos together, every offset CDK slides a passed photo by is
exact, so no photo and no slot meets the CSV's row, whatever the heights and
however far the pointer jumps.

This is a change the reader sees: in a pick of `[a.png, rows.csv, b.png]`
the rows read `[a.png, b.png, rows.csv]`, and b's up arrow gives
`[b.png, a.png, rows.csv]`. The badges count the photos by their rows, a
later pick's photos join the photos above an earlier pick's CSV, and a photo
removed and picked again goes to the end of the photos. What the wizard
processes is unchanged: it reads the photos and the other files apart, each
in list order. Its history record is named after the first file listed, so a
pick of `[ledger.csv, r.png]` is now recorded as *r.png*, while its kind still
follows the CSV's rows.

Under *at a phone's width* in the dropzone spec, three drags hold the
overlap, each proving its own precondition, the heights against the list's
gap or the one sort CDK made:

- *keeps every photo and the slot off the CSV's row while a shorter photo is
  dragged onto a taller one*;
- *keeps every photo and the slot off the CSV's row while a taller photo is
  dragged onto a shorter one*;
- *keeps every photo and the slot off the CSV's row while a photo jumps two
  rows in one move*.

In pick order they failed: the long-named photo was drawn from 233 to 491px
over the CSV's row from 221 to 330, a jump drew a photo over the CSV whole,
and the slot of a taller photo stood from 8 to 266px over the CSV's row from
169 to 278. The grouping is held by four cases under *a pick that mixes
photos and a CSV* (*lists a pick's photos above a CSV picked between them,
in the order picked, and badges and names each photo by its row among them*,
*disables the up arrow of the first photo and the down arrow of the last at
the ends of the photos, a CSV picked between them listed below with no
arrows*, *lists a later pick's photos above the CSV an earlier pick listed,
and its CSV below that one, each kind in the order picked*, *lists a photo
removed and picked again at the end of the photos, above the CSV, and badges
it there*), by the pin *moves nothing when the last photo's Move down or the
first one's Move up is called past its disabled arrow, a CSV after the
photos*, and in the wizard spec by *reads the photos, then each other file,
in the order each kind was picked, though the zone lists the photos above
the CSVs picked before and between them* and *names the history record of a
CSV picked before a photo after the photo, the first file listed, while its
kind still follows the CSV's rows*
(`test: the upload list's mixed picks read photos first`). With `take()` put
back to pick order, run once, 24 cases of the dropzone spec's 141 failed.

The wizard's smoke drag, *a photo dragged by its handle onto the taller
photo above it, in the wizard's own layout, is read where it was dropped, the
CSV below the photos met by no photo*, gives its first photo a long name and
first checks that its row stands taller than the other's by more than the
list's gap.

### A touch drag, in Karma and on a phone

`dragByTouch(fixture, dragged, over, during)` stands beside `dragByHandle`
in `core/services/testing/drag-by-handle.ts`, exported through the folder's
`index.ts`: the same drag, made by a finger, with touch events built as CDK's
own fakes build them (`test: a touch drag on the handle reorders photos`).
CDK tells a touch from a mouse by the event's type alone, so Karma's browser
runs CDK's touch path. *reorders photos by a touch drag on the handle, the
CSV held still* reads the handle's `touch-action` as `none`, every move of
the finger cancelled so the page does not pan under it, the CSV's row
unmoved mid-drag, the new order and badges after the drop, and a drop that
arrived as a `touchend`; a second touch drag onto the CSV's row moves
nothing. It was green on arrival; with `[cdkDragDisabled]` bound true the
handle's `touch-action` read `auto` and `dragByTouch` threw, no preview
lifted. *refuses to drag by a handle the pointer cannot press* and *refuses
a drag that never started* now run both helpers. On the iPhone simulator, a
finger's drag in Mobile Safari reordered three photos (below).

### The lifted row sets its own overflow

`.file-item.cdk-drag-preview` declares `overflow: visible`
(`fix: the lifted photo row shows its badge whole`). The badge was never
clipped: CDK 22.1.4 loads its own `@layer cdk-resets` on every drag, which
sets the preview's overflow back to `visible`. That reset is CDK's internal
and may change in any release, so the row no longer leans on it. *lifts a
dragged photo in its own two-line row, on the pointer and on the
up-and-down axis* reads the lifted row's badge and its computed overflow with
the reset's overflow taken out: red without the rule,
`Expected 'auto' to be 'visible'`.

### Only the empty zone repaints under the pointer

`.dropzone:hover` keeps only its primary edge, and the fill moved to
`.dropzone:not(.has-files):not(.dragover):hover`, so a zone that holds files,
or one dragged over, keeps its own fill under the pointer
(`fix: only the empty upload zone repaints under the pointer`). The edge
stays on the plain hover rule, so `.dropzone.error`'s red edge, later in the
sheet, still wins. `.dropzone:hover .multi-image-hint` is gone: it could
only ever reach a zone that holds files. The `.dropzone.dragover` block now
stands after `.dropzone.has-files` and before `.dropzone.error`, so a zone
that holds files and is dragged over takes the primary edge, where it kept
its green one, and a refusal's red edge still stands over both; the
commit's body does not say so.

*repaints only the empty zone under the pointer*, under *the pointer over
the upload area*, reads the empty zone's hover fill as
`var(--surface-hover)` and its edge as `--color-primary`, finds no hover fill
on a dragged-over zone, on a zone that holds files or on its hint, in the
`background` shorthand or its longhand, and reads the success edge under the
pointer, the primary edge on a zone with files dragged over, and the red
edge on one with a refusal. Red first on its fill readings; with the fill
widened back to `.dropzone:hover`, run once, it alone failed. The hint's and
the slot's painted cases lost their hovered state: a zone that holds files
paints its resting fill under a mouse as under a finger, so the slot's
outline reads 6.30:1 in light and 11.60:1 in dark under either. 0193 gave
6.58:1 and 6.72:1 for the slot on a hovered zone; there is no such zone now.
`contrast:check`'s two reasons for the slot say so
(`fix: the contrast gate's reasons follow the upload zone's hover`).

### A pick through a focused Browse hands focus to Add more

`onFileSelect` reads whether focus is inside the zone before it takes the
files. When it was, which is on Browse or on *Add more*, and the pick listed
a file, it asks `focusWhenRendered` for `.add-more-btn`, with `onlyIfDropped`,
so focus the host has moved by the render stays where the host put it
(`fix: a pick through a focused Browse hands focus to Add more`). *Add more*
is the list's own way to pick again, as Browse was the empty zone's. A key
press on Browse, or a click on it in Chromium, which focuses the button it
presses, hands focus on. A click elsewhere on the zone, a click that focuses
no button, as WebKit's and Firefox's on macOS do, a tap, and a pick that
finds focus outside the zone move nothing. A drop never comes through
`onFileSelect`: a drop that takes a focused Browse away with the empty zone
leaves focus on the page.

Under *focus after a pick*: *hands focus to Add more once a pick through a
focused Browse lists its files* (red first, `Expected <body> to be <button …
add-more-btn>`), *hands focus to Add more for a pick through a Browse a
mouse press focused, as Chromium focuses the button it presses*, the pin *a
pick with body focused moves nothing*, and *moves no focus for a drop, for a
pick that finds focus outside the zone, or for one whose host moves focus as
the files are emitted*, whose drop reading names the loss a known gap. With
the hand-off taken out, run once, the two hand-off cases failed.

### A twelfth rule keeps a file input out of the element that clicks it

`icon-labels:check` gains `scanFileInputsInsideClick`
(`feat: the icon-label gate fails a file input inside the area that clicks it`).
An `<input>` whose literal `type` is `file` and that declares a reference,
`#ref` or `ref-ref`, stands inside no open element, at any depth, a
component's tag among them, whose `(click)` or `on-click` reads that
reference. It walks the masked template with the gate's tag pattern and a
stack of its own, inline templates included; a control-flow block is read
through, a commented-out tag is no tag, and a reference with a value names a
directive the input exports, not the input. The header states each limit
with its remedy, among them a reference read through a method or an `@let`
alias, a click bound on a host or in code (the upload area's own zone,
guarded in `onZoneClick` and held by its spec), a `<label>` around the input,
and a bound `type`. Its cases were red first
(`ReferenceError: scanFileInputsInsideClick is not defined`), and moving the
Data page's input inside its area failed the run. Today the run reads 7 file
inputs across 103 templates, all 7 declaring a reference, and no hit; the
gate's self-test runs 554 cases. Nothing is frozen.

### The chips are read focused, and scored by axe

*reads a focused receipt-or-statement chip's label at AA with its state
layer over the fill, picked or not, in the four palettes* focuses each chip,
picked and not, pins its `.mat-mdc-chip-focus-overlay` at Material's 0.12,
lays the overlay's colour at that opacity on the label, and reads the label
through `expectPainted`: the picked label 6.01:1 in light and 5.39:1 in dark,
the other 7.07:1 and 10.95:1
(`test: a focused chip is read with its state layer over the fill`). Green on
arrival; with `--mat-chip-selected-focus-state-layer-opacity: 0.5` on the
listbox, run once, the pin read `0.5` and the picked label 3.09:1 in light
and 2.34:1 in dark.

*scores the receipt-or-statement chips' labels for contrast with their
focus-indicator spans hidden in the ${scheme} scheme*, per scheme, hides the
two spans inline for itself alone and has axe score each label: red without
the hide (`left incomplete: bgOverlap` for both labels in light and dark),
green with it
(`test: the chips' labels are scored with their focus-indicator span hidden`).
The step's full axe pass runs on the chips as shown, and the painted case
stays the chips' colour reading.

### A remove hands focus on only from focus it held

On the iPhone simulator a tap on the first row's remove left the next remove
drawn with the focus indicator, and its row as focused. `removeFile` now
reads whether focus was inside the zone before the list changes, as a pick
does, and asks for its landing only then, and with `onlyIfDropped`: focus on
a control the zone still shows, such as another row's arrow, stays where it
is (`fix: a tap on a remove that held no focus moves none`). A key press, or
a click in Chrome, leaves focus on the remove itself, which then leaves with
its row: focus goes on to the remove of the row in its place, else of the
row before it, and to Browse once the list is empty. A tap on WebKit, or a
click in Safari, presses the remove without focusing it, and nothing moves.

*moves no focus when an unfocused remove is pressed, as a WebKit tap leaves
it* failed on the fix's parent with focus on the next remove; *moves no
focus from an arrow the zone still shows when an unfocused remove is
pressed* failed first too. The hand-off cases now say their remove held
focus, among them *hands focus to the row before when a click on a focused
remove, as a click in Chrome leaves it, removes the last row* and *hands
focus to Browse when a click on the only file's focused remove, as a click
in Chrome leaves it, removes it*; with the focus read as false, run once,
the last of these and the six other hand-off cases failed
(`test: an unfocused remove pressed moves no focus, and a focused one hands it on`).
A photo's arrows still hand focus on after any press (*Known gaps*).

### An Enter that commits a field closes it, and a wrapped name starts at its column's start

Both were met in the first browser run. Committing one of the review card's
fields hands focus back to the trigger the field replaced, and the keypress
that follows the same Enter pressed that trigger, so the description, the
amount, the place name and the tag opened again, and so did a split field
left empty. The five commits now cancel a committing Enter's keydown, as the
filter panel's save box cancels its saving Enter; an Enter that ends an IME
composition is left to the IME
(`fix: an Enter that commits a review card's field does not open the field again`).
Under *an Enter that commits a field on the card*, one case per field,
*cancels the Enter that commits … so its keypress does not press the trigger
focus returns to and open the field again*, was red before the fix; the pin
*leaves an Enter that ends a composition to the IME in every field: not
cancelled, and nothing committed* was green on arrival
(`test: a committing Enter presses nothing on the trigger focus returns to`).

The upload list inherited the zone's centred text, which is there for the
empty state's title and hint, so a name long enough to wrap had its lines
centred over a size and type line that starts at the column's edge.
`.selected-files` now sets `text-align: start`, which serves a right-to-left
page too, and also starts each line of the multi-image hint above the list
(`fix: a wrapped file name starts at the start of its column in the upload list`).
*starts a wrapped file name at the start of its column, as its size and type
are, in either direction* was red by 2 to 23px a line; *starts each line of
the photo hint above the list at the start of its text, in either
direction*, in en, ja and tc, was red before the rule moved from the list to
`.selected-files`. `text-align: left` keeps the left-to-right halves green
and turns the right-to-left ones red
(`test: a file name that wraps is not centred`).

## What was rejected

- **Keeping the overlap as a recorded gap**, the alternative to listing the
  photos together. Listing them together is the one way, through CDK's public
  API, that a dragged photo is never drawn over the CSV; a sort that measured
  the rows between items needs the strategy CDK keeps private.
- **Keeping the wizard's own gutter at a phone's width.** 256px would have
  stayed exact, but in the pane the card's top row would have been 134px,
  under the open amount editor's 138 or so.
- **The container query alone.** Every viewport from 481 to 600px, whose
  table is wider than 448px once the shell's gutters are taken off, would
  have gone back to the desktop row the 600px rule had stacked; this was
  worked from the rules, not read.
- **An `@supports not (container-type: inline-size)` fallback**, which would
  have been the repository's first.
- **`overflow-wrap: anywhere` on the review header's buttons** in place of the
  two English stand-ins: it spends bytes of a sheet about 211 bytes under
  its warning on a probe's echo, not on a word a reader sees.
- **Scoping all of `.dropzone:hover` to the empty zone.**
  `.dropzone:not(.has-files):hover` outranks `.dropzone.error` and
  `.dropzone.dragover`, so the error edge and the drag tint would lose.
- **`.dropzone.has-files.dragover`** for the edge of a zone with files dragged
  over: it outranks `.dropzone.error` and hides a refusal's edge.
- **Landing on the first new row's remove after a pick.** *Add more* does
  what Browse did.
- **A hand-off after every pick, or whenever focus dropped**: a pointer, a
  drop or a tap on WebKit would move focus nobody had put in the zone.
- **A hand-off after a drop.** A drop is a pointer's action, and a hand-off
  paints *Add more*'s state layer whatever focused Browse; whether a mouse
  pick already does too is unread in a browser (*Known gaps*).
- **A gate of its own for file inputs, or an ESLint rule.** An ESLint
  selector cannot tie one reference across two nodes, and `icon-labels:check`
  already walks the templates and runs in CI.
- **A freeze list for the twelfth rule.** The tree has no hit.
- **Keeping the remove's hand-off after every press**, in case VoiceOver
  follows script focus. A tap on the simulator drew the indicator unasked,
  and VoiceOver could not be read there (*Known gaps*).
- **Changing the arrows with the remove.** Their hand-off after a tap was not
  read on a device; it is drafted for filing instead.

0193 turned down two things this record does. *A list of photos apart from
the other files* would have given up pick order; the files stay one list,
each kind keeps the order it came in, and only the order between the two
kinds is given up, for the overlap 0193 left open. *Teaching axe to score
the chips* would score a chip that is not the one shown; the case hides the
spans for itself alone, the step's full pass still reads the chips as shown,
and the painted case stays their colour reading.

## Consequences

- On a 320px phone the review table is 288px wide and on a 375px one 343:
  the shell's gutter alone. The card there is a grid, its checkbox beside
  the top row and every row under it as wide as the card's content. Above a
  600px viewport nothing changes.
- The phone card's rules compile twice, once per query: a later phone rule
  goes into the mixin, costs its bytes twice, and fails the copies pin if
  written in one copy alone. Sass-compressed, the card's sheet went from
  10,922 bytes at the branch's base to 11,788 with these commits, 212 under
  the 12,000-byte `anyComponentStyle` warning; the wizard's went from 11,101
  to 11,133.
- The card no longer transitions `all`, only its background and border
  colours.
- The overflow spec reads the phone card at 256px, a floor under the page;
  two keys stand in English there.
- On the location chip, a country button showing only its glyph and a place
  trigger showing only its glyph are 40px wide to the touch.
- In a mixed pick the photos list above the other files, each kind in the
  order it came, and the badges count the photos by row. The wizard
  processes the same files in the same order, and a mixed pick's history
  record takes the first file listed, now a photo, for its name.
- No photo and no slot is drawn over a CSV's row mid-drag.
- Two drag helpers, `dragByHandle` for a mouse and `dragByTouch` for a
  finger. For 800ms after a touch drag starts, CDK ignores a mouse press on
  that row, so a `dragByHandle` there straight after a `dragByTouch` reads
  *did not start*.
- The lifted row's overflow is the app's own rule.
- Only the empty zone repaints under the pointer; a zone that holds files
  and is dragged over takes the primary edge. The slot's outline reads its
  resting figures under a mouse too.
- After a pick through a focused Browse or *Add more*, focus is on *Add
  more*. A drop with Browse focused still leaves focus on the page.
- A remove hands focus on only when focus was in the zone and the render
  finds it dropped; a tap on WebKit moves none.
- `icon-labels:check` has twelve rules.
- A focused chip's label is held at AA under its state layer, and axe scores
  the chips.
- An Enter that commits a review card's field closes it. A wrapped file
  name, and the multi-image hint, start at the start of their column in
  either direction.
- Bisecting: `test: the review card's overflow is measured at 256px, on the
  phone card` carries one line of the card's stylesheet, the top row's
  `align-items: stretch`, which its own measurement found.
  `fix: the import wizard keeps one gutter on a phone` also deletes a block
  of the dropzone spec and rewrites a paragraph of the overflow spec's header
  that the gutter made false. The wizard smoke spec's order readings change
  in the grouping's own fix commit, so each commit's smoke reads the order
  it lists.

## What the browser runs found

### Run 1, on 25 November 2026

Emulators only (Auth, Firestore and Storage), as Alex, signed in through a
session record written into the page, served from this branch's checkout,
every loaded script naming `demo-home-account` alone. The pane was hidden
throughout, so every read followed a flush of the routed components and
finished animations. Widths of 320 by 568, 375 by 812 and 601 by 900 were
the pane's emulation, each followed by a full load; the rest was the pane's
own 1024 by 768. Under emulation the pane draws classic 8px scrollbars, on
the main container and on the review list, where a phone's take no width: so
each width was read as drawn and, for one evaluation, with those two
scrollbars at no width, which is diagnostic-grade. Pointer clicks stall under
emulation, so the reviews at 320, 375 and 601 were reached and edited by real
keys and the drags there made by page events. Journey 126
([../e2e.md](../e2e.md)) is this record's; journeys 112 and 122 were driven
again where this branch touched their triggers, and journey 121's fifth step
through journey 125. The review card came from a two-row CSV, which needs no
provider, and Import was pressed only in journey 125.

- **The card at 320 by 568, a grid.** Both cards read `display: grid`,
  columns `40px 166px` as drawn (`40px 182px` with the scrollbars at no
  width), `.card-main` `contents`; the checkbox and the top row shared a top,
  and every row under them spanned the card's inner box. Nothing scrolled
  sideways. The height of a row with a location and two tags, which 0192
  measured at 671px, was not read again.
- **The page's width.** At 320 the wizard's `padding-inline` read `0px`, the
  step content's padding and margin 5px and −5px, and the table 280 as drawn
  and 288 with the scrollbars at no width; at 375, 335 and 343, the cards
  grids of `40px 221px` and `40px 237px`.
- **At 601 by 900, a row.** The table read 465px, over the container query's
  448; each card `display: flex` in a row, the checkbox beside `.card-main`.
- **The glyph-only controls, at 320.** Made on the card by real keys: the
  country button 28 by 20 with a 40 by 40 target, and on a chip with
  Australia and no name the place trigger 33 by 14 with a 40 by 40 target.
  `elementFromPoint`, sampled every pixel from half a pixel inside each
  target's start edge, answered the control 40 times of 40 across and down,
  and the two targets met without overlapping.
- **Photos first.** One pick of a long-named photo, `rows.csv`, `b.png` and
  `c.png` listed the three photos, badged 1 to 3, then the CSV, which was no
  drag item; the wizard's previews followed.
- **The hover, with the pane's own pointer.** The empty zone hovered read
  `rgb(249, 250, 251)`, `--surface-hover`, with the primary dashed edge; a
  zone that holds files, hovered, kept `rgb(245, 245, 245)`, its resting
  fill, its green edge and the `default` cursor. The sheet's hover rules on
  the zone were the edge's and the empty zone's fill, and none named the
  hint.
- **A real Tab onto Browse, then a pick.** Browse held `:focus-visible`;
  once the files were handed to the input, Browse was gone and focus was on
  *Add more files*, `:focus-visible`, the CSV's row last.
- **No lift mid-hold.** The pane's pointer held the hover on photo a, its
  lift at rest `--shadow-sm`; while c was dragged onto b by page events, a,
  still hovered, read `box-shadow: none` and the plain edge, twice. The
  button was held by page events, since the pane cannot hover one row and
  drag another at once.
- **The focused chips, by real Tab and ArrowRight, in four palettes.** The
  focused chip's overlay read 0.12 and the other's 0: *Receipts*, picked,
  6.02:1 in light and 5.40:1 in dark; *Statement*, not picked, 7.07:1 and
  10.97:1.
- **A long-named photo at 375.** With `[long, b, rows.csv]` listed, the long
  row 153px tall and b's 111, b dragged onto the long row: CDK sorted once,
  `[[1, 0]]`; the long photo was drawn from 119 to 272px and the slot from 0
  to 111, against the CSV's row from 280 to 347 with no transform. The lifted
  row's overflow read `visible`, and its badge stood 5px past the row's
  corner, drawn whole in a zoomed shot; the preview takes no pointer, so the
  badge was not hit-tested.
- **A jump of two rows at 375.** c dragged in one move from its handle to a's
  middle: `[[2, 0]]`, a and b each slid 119px, the slot from 0 to 111, the
  CSV's row from 357 to 424 untouched.
- **Journey 122, read again.** `[a.png, rows.csv, b.png]` listed
  `[a.png, b.png, rows.csv]`. Mid-drag the CSV read `[0, '']` and photo a
  `translate3d(0px, 90px, 0px)`, b's 82px row and the gap, where the journey
  had written 172 with the CSV between. The slot's outline read 6.30:1 in
  both light palettes and 11.6:1 in both dark ones, the resting figures; the
  6.58 and 6.72 of the first run of 0193 were the hovered zone's, which a zone
  holding files no longer paints. At 375 in dark the zone's top stood at
  374px, where the journey wrote 395, and a photo's row was a grid of
  `40px 161px 40px`, where it wrote `40px 129px 40px`: the 32px the
  wizard's gutter gave back. The chips at rest read 7.22:1, and a second
  press on the picked chip kept the pick.
- **Journey 112, read again.** A CSV picked before two photos, or between
  them, now lists last, badges `['1', '2', null]`; its written passes,
  which read the CSV first or between, are superseded. A real drag gave
  `[[1, 0]]` and renumbered the names in en, ja and tc, and removing the CSV
  by Enter, now last, handed focus to the remove of the row before it.
- **Journey 121's fifth step, through *Import 2 Transactions*.** The step
  0192's second run had stopped short of: its two-row CSV, dropped on the
  zone and processed with no provider, was imported by real clicks, both
  rows listed under Today and stored, and the history record read
  *completed*, 2 rows. 0199 records the names read on the way.

**Found:** two defects, each fixed, its case red first, and driven again the
same day at the branch's head after the fixes.

- **D126-1: an Enter that commits a review card's field opened it
  again.** Six presses, six reopenings, at 320 and at 1024: the keydown was
  not cancelled, focus reached the trigger 7 to 14ms later, and the
  keypress that followed pressed it. Fixed by 338e4d48 and 8e418667. Driven
  again at 1024: the description, the amount, a place name, a tag and a
  split left empty each closed on Enter with the value committed and focus
  on its trigger, `:focus-visible`; each keydown read `defaultPrevented`
  `true`, and no keypress or click followed. The Enter that opens a field
  is untouched.
- **D126-2: a wrapped file name was centred in the upload list.** At 1024
  the long name's lines started at 447 and 521px while its column started
  at 427. Fixed by 7ce1d4ff and 4330a154. Driven again: the name's lines,
  the column and the size and type line all start at 427 at 1024, and at
  103 over five lines at 320, the alignment computing `start`. It was read
  in English only, and not at 375 or right to left.

### The device runs, on 26 November 2026

An iPhone 17 simulator on iOS 26.2, Mobile Safari against the emulators,
Alex signed in through the Auth emulator's account chooser, the branch at
`e7a980c4` until the second reading of the tap
([../e2e.md](../e2e.md#the-runs-on-record), journeys D1 and D2). No Web
Inspector was attached, so focus is read only as the indicator a shot shows.

- **A finger's drag.** Three photos picked through the zone's Photo Library
  sheet, then a touch path from row 3's handle, held 350ms, to above row 1:
  the rows read `photo-1`, `photo-3`, `photo-2`, badged 1 to 3, the preview
  strip in the new order, and neither the page nor the list scrolled. Pass.
- **A tap on a remove**, nothing focused before: the remove now in its place
  drew the focus indicator, and its row the lift's border, until a tap on
  plain text. Not passed; fixed by d8edc799 and 04cbebaf. Read again that
  evening on the fix: no indicator. WebKit's hover stays under the finger,
  though: the remove now in its place stays red and its row keeps the hover
  border until the next tap elsewhere, and an emptied zone keeps its hover
  fill after a tap. A tap on an arrow was not read.

### Run 2, on 28 November 2026

Emulators only (Auth, Firestore and Storage), as Alex, signed in by his
session record, served from this branch's checkout at `e34a7112`, every
loaded script naming `demo-home-account` alone. Journey 126 ran from about
21:47 to 22:00 UTC on 27 November, after journey 125. The pane reported
itself hidden while its page read `visible` and ran frames, two
`requestAnimationFrame` callbacks within 13 ms and one `ResizeObserver`
delivery: so what rests on paint, the shots, the hover's fills, the lift
and the chips' colours, is diagnostic-grade, and layout, focus, keys and
hit tests stand as read. Widths of 320 by 568, 375 by 812 and 601 by 900
were emulated, each followed by a load; under emulation each width was read
as drawn and with the two 8px scrollbars at no width. Import was never
pressed, and nothing was written.

- **The card at 320, a grid.** `['grid', '40px 166px', 'contents', true]`
  as drawn, `'40px 182px'` with the scrollbars at no width, each row
  `['1 / -1', 44, 260]` inside the card's 44 to 260, nothing scrolling
  sideways.
- **The glyph-only controls and the committing Enter, at 320.** Each Enter
  that committed a field closed its editor and left focus on its trigger,
  read at 320 for the first time since D126-1's fix; *Set country*, 28 by
  20, and *Add a place name*, 33 by 14, each answered 40 of 40 points across
  and down; on card 2 the name trigger's target and the country button's
  met at x 102 without overlapping.
- **The page's width.** The table 280 as drawn and 288 with no scrollbars
  at 320, 335 and 343 at 375, where the cards read 305 and 321 with grids of
  `40px 221px` and `40px 237px`; padding `16px`, `0px`, 5px and −5px. At
  601 the table is 465 wide and each card a row.
- **At 1024.** The photos listed first, badged 1 to 3, the CSV last; only
  the empty zone repaints under the pointer, `rgb(249, 250, 251)` with the
  primary dashed edge; a real Tab lands on Browse and, after the pick, focus
  on *Add more files*; no row lifts while a photo is held, b sliding 90px.
- **The focused chips.** The overlay 0.12 on the focused chip. By the
  protocol's helper, which rounds each painted channel to an integer,
  *Receipts*, picked, reads 6.01:1 in both light palettes and 5.39:1 in both
  dark, and *Statement* 7.07:1 and 10.95:1. Run 1's 6.02, 5.40 and 10.97 are
  the same composite unrounded; journey 126's step 9 now gives the helper's
  figures.
- **At 375.** The long-named photo lifted, `[[1, 0]]`, a grid, `visible`,
  291 by 111, its badge 5px past the corner each way; the jump of two rows
  `[[2, 0]]`, a and b each slid 119px. Neither photo nor slot met the CSV's
  row.

**Journeys 112 and 122 again, under *When it runs*.** Every step not
already 126's was driven and passed: a CSV handed before two photos, or
between them, listed last; focus after a move to either end and after a
remove; the CSV still and photo a slid mid-drag, and the pane's own drag; the
upload area at 375 in dark; and the chips at rest.

**The import's summary step**, reached in journey 125's re-drive at
`85f9a75d`, in tc at 1024: the expense card's *-US$52.50* lay in two line
boxes, the minus alone on the first, and the income card's *+US$0.00* ran
17px past its content edge at 713; with the pane's 8px scrollbar taken away
for one evaluation the break held. ja read *-$52.50* on one line.

**Found:** two defects in this record's surfaces, neither made by it, both
drafted for filing.

- **A typed place's remove says *suggested*.** A place made by hand through
  *Add location* on a CSV row gets a remove named *Remove the suggested
  location from e2e-126 groceries from the corner shop on the high street*:
  `import.removeLocation` reads the same whatever the place came from.
  [F49](../ui-audit/ledger-2026-11.md#f49-the-review-cards-remove-for-a-place-says-suggested-of-a-place-typed-by-hand).
- **The summary step writes a literal sign before each figure.** So
  *-US$52.50* breaks after its minus in tc, both figures overrun their
  cards, and an empty side reads *+US$0.00* in tc and *+$0.00* in ja, a sign
  on a zero, which A46's fix took off the import history's card.
  [F51](../ui-audit/ledger-2026-11.md#f51-the-imports-summary-step-signs-its-figures-by-hand-so-a-figure-breaks-after-its-sign-and-a-zero-is-signed).

## Departures from the issue

- **The overflow spec measures at 256px, a floor 32px under the page.** The
  issue asks for the 256px a 320px page leaves; with the wizard's gutter gone
  the page leaves 288px.
- **The overlap is closed by listing the photos together**, not by a sort
  that measures the rows between items, which CDK does not offer. Rows no
  longer keep the order they were picked in.
- **The lifted row's badge was never clipped.** The issue reads CDK as
  leaving the popover's `overflow: auto`; CDK's own reset sets it back to
  `visible`. The row sets it itself, and its case removes CDK's reset to be
  red; the commit kept its `fix:` subject.
- **The hint's hovered mix is deleted, not scoped** beside the zone's fill:
  it could only reach a zone that holds files.
- **Focus after a pick goes to *Add more*, and only from focus in the
  zone.** The issue names no landing; a drop still hands none on.
- **The tap's remove keeps a hand-off for a remove that held focus**, rather
  than dropping it, and the arrows are unchanged.
- **The rule for a file input is `icon-labels:check`'s twelfth**, and reads
  only a reference with no value.
- **The focused chips are read picked and not**, both chips in each state,
  and the axe case hides the spans for its own run alone.
- **The touch drag is read twice**: on the simulator, as the issue asks, and
  in Karma through `dragByTouch`.
- **Beyond the issue**: a `fix:` commit for `contrast:check`'s two reasons,
  the card's transition cut to two colours, a refusal read on the phone card,
  the zone's dragged-over edge with files listed, the history record's name
  in a mixed pick, and the two defects the browser run met.

## Things that only became apparent while building

- **The phone block's place in the sheet decided the gutter**, not its
  rule: written before the 768px block, a phone rule lost to the padding
  shorthand, and only a check of the sheet's order can see that, since a
  rule laid inline skips the cascade.
- **Budgets pads inside the shell too.** The gutter's commit says Budgets
  keeps the shell's gutter alone. The audit read Budgets' heading and cards
  starting at 32px at 320 and at 375, as the wizard's stepper did then, and
  drafted it with the other pages that pad twice
  ([the audit's F3](../ui-audit/ledger-2026-11.md#f3-pages-pad-inside-the-shells-padding-and-cap-their-own-width-so-their-content-is-narrower-and-lands-differently-on-each-route));
  the pages that keep the shell's gutter alone are the dashboard, About and
  Settings. That draft names `/import/file` among them only as the walk
  read it before this change, and says its wizard has kept the shell's
  gutter alone since.
- **`transition: all` on the card slid the grid's row gap** every time the
  layout changed between the desktop row and the phone card.
- **The open description editor set the top row's floor.** Its own 175px
  stood past a 150px top row, which is what a 320px page gave the card while
  the wizard kept its gutter; the phone column's top row kept its items at
  their start.
- **A key the probe echoes can pass on this Mac and fail on CI.** The bulk
  currency button's bare key had 6.1px to spare in this Mac's face and was
  2.8px over with Verdana pinned.
- **CDK already kept the badge whole**, through its own reset layer; the
  survey had read only the browser's popover rule.
- **The dragged-over edge lost to the success edge.** `.dropzone.dragover`
  stood before `.dropzone.has-files` at the same specificity, so a zone that
  held files kept its green edge while files were dragged over it.
- **Chromium focuses a button a mouse presses**, so a mouse pick through
  Browse hands focus on as a key does; a probe in Karma read *Add more*
  `cdk-program-focused` afterwards, its state layer at 0.12.
- **Angular scopes a reference declared in a block to that block**, so an
  element outside an `@if` cannot read an input inside it, and the rule's
  hit inside a block wraps both.
- **A smoke drag with rows of one height could not fail.** In pick order CDK
  slid photo a to b's old place below the CSV, so no photo met the CSV's row;
  a long name that wraps makes the case bite.
- **CDK tells a touch from a mouse by the event's type alone**, so
  synthetic touch events run its touch path in ChromeHeadless, and CDK
  cancels each move of a finger so the page does not pan mid-drag.
- **The history record follows the list.** `batchDescriptor` names a record
  after the first file listed, so grouping renamed a mixed pick's record.
- **A read of focus in the zone was not enough for the remove.** Focus on
  another row's arrow is in the zone, and a press on an unfocused remove
  would have moved it; `onlyIfDropped` keeps it there.
- **The review card's `takeRowOff` reads no held focus.** 0187 says it hands
  a removed row's focus on the same way as the upload area; that holds for
  where focus lands, not for when.
- **Safari on macOS focuses no button on a click.** The tap's two commits
  speak of *a desktop click*; the code and the case titles say *a click in
  Chrome*.

## Known gaps

### The review card

- **A named place trigger narrower than 33px** keeps a hit area under 40px
  wide: its `::after` adds 9px and gives back 2, so a short name such as
  *Cafe* measured 26.16px wide with a 33.16px hit. Only the glyph-only shape
  takes the 33px floor; giving it to every place name widens short-named
  chips and asks where a short name sits in the box.
- **A long country name on a nameless chip cannot wrap.**
  `.extra-remove, .extra-country` keep `height: 20px` and `flex-shrink: 0`,
  so at the 256px probe *United Arab Emirates* made a 123.88 by 20 button and
  the card scrolled 250 against 224, the list 261 against 246 (WCAG 1.4.10).
  On a 320px phone Macao's Japanese name would need about 292px, worked from
  the rules and not measured.
- **The category button's 48px touch target meets the extras strip.** With
  *Keep*'s label on one line, the target and the hit areas of *Keep* and
  *Change date* overlap by 2px at 256px. A 3px wider margin over the strip,
  or a 40px touch target on the button, would close it.
- **Small triggers held to 40 by spacing alone.** A one-glyph description
  trigger measured 15 by 40 and a short amount trigger 28 by 40 on the
  phone card, and a filed one-line note's input 178 by 21. WCAG 2.5.8 passes
  by their spacing; the app's floor is 40.
- **The amount's verification flag** is a focusable 16 by 16 image 4px
  before its trigger, whose name does not hold the flag's sentence, as
  [0146](0146-an-icon-that-carries-a-label-is-not-hidden-and-a-category-id-is-never-empty.md)
  chose.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  at rest the flag is a hidden mark inside the amount button, whose
  name leads with its sentence.*
- **The sheet had 212 bytes left** under its warning when these commits
  landed, and a phone rule costs its bytes twice.

None of these has a draft under the audit's *To file*
([../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md)); each needs
a decision of its own.

### The upload area

- **A drop while Browse holds focus leaves focus on the page.** A drop hands
  no focus on. Letting it hand focus to *Add more* waits on the next gap.
- **A mouse pick in Chromium hands focus to *Add more* too**, whose state
  layer then shows; whether `:focus-visible` follows it, and so whether the
  hand-off should wait for keyboard focus, was not read in a browser. The
  run read the keyboard's path only.
- **A tap on a photo's arrow still hands focus on**, to the moved photo's
  arrow: `swapWithPhoto` reads no held focus and asks for no dropped focus,
  and the tap was not read on a device
  ([the audit's F43](../ui-audit/ledger-2026-11.md#f43-a-tap-on-a-photos-arrow-still-hands-focus-on-to-the-moved-photos-arrow)).
  *Closed by
  [0261](0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md):
  the arrows are a row menu, whose own return leaves focus on its button,
  the hand-off acts only where the render dropped that focus, and a tap
  read on the simulator drew no indicator.*
- **WebKit keeps a hover look under the finger**, on the remove and its row
  and on the emptied zone, until the next tap elsewhere; no rule holds a
  hover look to a pointer that can hover
  ([the audit's F38](../ui-audit/ledger-2026-11.md#f38-a-tap-in-the-upload-area-leaves-its-hover-look-standing-on-webkit)).
  *Closed by
  [0261](0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md):
  the upload area's hover looks stand under `@media (hover: hover)`. A tap
  on a menu button and its item left none on the simulator; a tap on a
  remove was not read again.*
- **Where VoiceOver's place goes after a double-tap on a remove** is unread:
  the simulator has no VoiceOver. A press that leaves focus on the page now
  gets no landing, and
  [0154](0154-the-household-view-is-a-read-only-aggregate-on-its-own-page-and-the-road-to-shared-writes-is-written-down.md)
  found the iOS build's VoiceOver starting again from the top when focus
  falls to the document. If it does here, the remove's hand-off comes back
  for a double-tap.
- **The camera dialog's remove still hands focus on after any press**, a
  tap included, and its JSDoc says the upload area's remove does the same,
  which has not been so since `fix: a tap on a remove that held no focus
  moves none`. A `mat-dialog-container` is focusable itself
  (`tabindex="-1"`), so a tap may leave focus on it, where a read of focus in
  the dialog alone would still hand it on; the dropped-focus guard is the one
  that would hold. Unread on a device, and not drafted for filing.
  *Closed by
  [0297](0297-five-landings-0201-and-0253-left.md):
  the remove reads whether the photos held focus, not the dialog, and hands it
  on only then and only where it was dropped. The JSDoc says so. It is still
  unread on a device.*
- **The list announces nothing.** The file list and its rows are plain
  `div`s with no list semantics, and nothing says how many files a pick
  listed; a pick that refuses some files shows its alert in the render that
  moves focus to *Add more*.
  *Narrowed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  the list is a named list of items, and a pick announces how many
  files it now holds. The alert's render is as it was.*
- **A photo's name is read twice**, as the thumbnail's `alt` and as the text
  beside it, in the zone and in the wizard's preview grid.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  both thumbnails carry an empty `alt`.*
- **The badge's number is read as a bare digit** before the thumbnail's
  `alt`, though every button of the row says the number in words.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  the badge is hidden from a screen reader.*
- **The multi-image hint names only dragging**, never the *Move up* and *Move
  down* arrows, in all three catalogs; and once files are listed, *Add more*
  is described by no hint of the file types.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  the hint names the row's menu and its two moves, and *Add more
  files* is described by the file types.*
- **The twelfth rule's limits.** A reference read through a method or an
  `@let` alias, a click bound on a host or in code, a `<label>` that wraps
  the input or names it, a bound `type`, an element HTML closes implicitly,
  and a `<` in a block's parameters each pass unread or read wrong; the
  gate's header gives each its remedy.
- **The dropzone's cases still measure at 303px**, now a floor 32px under
  the 335px a 375px page leaves beside the pane's scrollbar, 343 on a phone.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  the cases lay the list out at 335px, and hold the control boxes at
  303px as a floor.*

The list, name, badge and hint gaps came from reading the template, not from
a listener, and have no draft under the audit's *To file*.

### iOS 15

- **0193's one-line row on iOS 15**, its name 37px wide at 375px beside the
  40px handle, rests on a premise this record corrects. The native targets
  deploy to iOS 15.6, but the bundle the iOS build ships holds four class
  static blocks, which WebKit parses from 16.4, and with no browser list in
  the project the build targets Safari 17 and up (#559), so no iOS 15
  WebView is known to run the app. Read on 27 November:
  `IPHONEOS_DEPLOYMENT_TARGET` 15.6 in the app's targets, no
  `.browserslistrc` and no `browserslist` field, and four `static{` in the
  `main` bundle the iOS build last copied into the shell. 0193's *the
  stylesheet's comment states it* went with the comments;
  [../ui-overflow.md](../ui-overflow.md) states the trade. #559 asks for the
  floor; the row is read on a device at that floor, or retired with it.
- **The review card's viewport copy** of the phone rules was kept, the
  survey said, for iOS 15's WebView, which has no container queries. That
  reason waits on the same floor. The copy also keeps every viewport from
  481 to 600px on the phone card (*What was rejected*), whatever the floor
  is.
