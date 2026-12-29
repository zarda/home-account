# 261. A photo's moves sit in a row menu, and the upload area's hover looks are a mouse's

**Status:** Accepted, implemented · **Date:** 2026-12-20 · **Issues:** #586, #601, #606

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../import-fields.md](../import-fields.md),
[../ui-overflow.md](../ui-overflow.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

In the import's upload area each photo's row carried two stacked arrows,
*Move up* and *Move down*, 28px each, under the app's 40px floor. A tap on
an iPhone left the area's hover looks standing until the next tap
elsewhere: a remove drawn red, a row with its hover border, the empty zone
with its hover fill. And an arrow handed focus on after any press, so a
tap that focused nothing could draw a focus indicator on the moved photo's
arrow. Now a row has one 40px menu button that holds the two moves, the
area's hover looks apply only under a pointer that hovers, and a move
hands focus on only when the render dropped it. The three are rows of
tracker #622.

Supersedes, in part,
[0193](0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md):
its 28px arrows and the touch target each held to its own 28px are gone;
its 40px handle, its drag and its second line below a 400px list stand.

Closes two gaps of
[0200](0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md):
a tap on a photo's arrow still handing focus on, and WebKit keeping a
hover look under the finger.

Amends
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
the fourth and sixth items of its *Photos are numbered among photos*: the
two arrows' names are one menu button's, and focus after a move stays on
that button. Applies
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
the hand-off goes through `focusWhenRendered`, and the held key through
its guard. Follows
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
whose drafts F23, F38 and F43 these were.

## Context

**The arrows.** 0193 found Material's 48px touch target on each arrow
reaching 10px over the other, and held each to the arrow's own 28px so
that a press reached the arrow under it. That left two 28px targets, which
the audit read (row A44) and drafted as F23 with two ways out: the arrows
side by side at 40px, or the moves in a row menu, as Settings' category
rows have. The owner chose the menu.

**The hover looks.** `file-dropzone.component.scss` painted six `:hover`
rules for any pointer: the zone's border, the empty zone's fill, a movable
row's border and shadow, the handle's glyph, the remove's colour, and the
arrows'. WebKit on a phone keeps `:hover` on what a finger last touched.
Device journey D2 read the remove, its row and the emptied zone standing
in their hover looks after a tap. The repository had no
`@media (hover: hover)` rule.

**Focus after a move.** `swapWithPhoto` asked for focus on the moved
photo's row after every press: the arrow pressed, else its other arrow,
else the remove. It read nothing of where focus had been, where the
remove, since 0200, hands focus on only from focus the zone held and only
where the render dropped it. A tap on WebKit presses a button without
focusing it, so the arrow's hand-off could put focus, and its indicator,
on a control nobody had focused. #606 asked for the remove's rule: a press
with focus outside the area leaves focus where it was.

## Decision

### One menu button a photo, 40px, where the arrows stood

A `mat-icon-button` with the `more_vert` glyph, `.move-menu-btn`, stands
where `.reorder-controls` stood, shown once two photos are listed. It is
40 by 40 with `--mat-icon-button-touch-target-size: 40px`, so its span is
its box and reaches over neither the handle nor the remove. Below a 400px
list it takes the grid's `reorder` area on the row's second line, where
the arrows went. A CSV's row, and a lone photo's, has none.

### The menu holds the two moves, and nothing else

*Move up* and *Move down* (`common.moveUp`, `common.moveDown`), each
under its arrow glyph. *Move up* is disabled on the first photo and *Move
down* on the last. The remove stays its own button and the handle stays:
a remove is the row's most used control and wants one press, and a drag
is a pointer's way to the same order.

### One name, with the photo's place and name

| Key | en | ja | tc |
|---|---|---|---|
| `import.movePhotoMenuLabel` | *Move photo {{position}} ({{name}})* | *{{position}}枚目の写真（{{name}}）を移動* | *移動第 {{position}} 張照片（{{name}}）* |

The place is the photo's number among the photos, as its badge shows, and
the name follows the photo when it moves. `import.movePhotoUpLabel` and
`import.movePhotoDownLabel` had no other user and leave the three
catalogs. `scripts/check-icon-labels.mjs` quoted the first as the model
binding its sixth rule prints under a hit (`ITEMLESS_MODEL`), and its
self-test fails if that binding leaves the upload area's template, so the
model now quotes the menu button's.

### Focus after a move is the menu's own return, and the hand-off fills in only when the render drops it

An open menu takes focus, and Material returns it to the button the menu
was opened from as it closes, whatever opened it: a key, a click or a
tap. That button moves with its row. So #606's rule, focus left where it
was, cannot hold with a menu: after any move focus is on the moved row's
menu button, by Material and not by the app.

`swapWithPhoto` still asks `focusWhenRendered` for that button, now with
`onlyIfDropped`: it acts only when the render that moves the row drops
focus to the page. Angular draws a swap of two rows by taking one out of
the page and putting it back. For *Move down* that is the other row, the
pressed row's button keeps focus, and the hand-off focuses nothing. For
*Move up* it is the pressed row, its button loses focus, and the hand-off
puts it back on the same button. Either way focus ends where the menu's
return left it.

What #606 was filed for is the indicator after a tap. A button focused by
a menu's return after a pointer's press is not `:focus-visible`, in Chrome
by a real click (journey 194) or in Mobile Safari by a finger (D5), so
none is drawn.

### An Enter held down moves the photo once

The menu's return puts focus on a button, and the next repeat of a held
Enter would press it: the menu would open again and the item under focus
move the photo again, for as long as the key was down. The hand-off's
guard against repeats stands only when it moves focus, and here it often
moves none. `dropRepeatsOfHeldKey`, exported beside `focusWhenRendered`,
stands the same guard for a press whose focus something else carries, and
`swapWithPhoto` calls it on every move.

### The area's hover looks stand under a hovering pointer

Five rules move under `@media (hover: hover)`: `.dropzone:hover`,
`.dropzone:not(.has-files):not(.dragover):hover`,
`.file-list:not(.cdk-drop-list-dragging) .file-item.reorderable:hover`,
`.drag-handle:hover mat-icon` and `.remove-btn:hover`. The sixth, the
arrows', left with the arrows. Material's own hover layer on an icon
button has no such guard, so under `@media (hover: none)` the menu button
and the remove set `--mat-icon-button-hover-state-layer-opacity: 0`. With
a mouse every look is what it was.

### Where it is held

`file-dropzone.component.spec.ts`:

- **The menu.** Under *a photo row's menu*: one button a photo, 40 by 40
  with its span held to 40, and none for a lone photo; the two items under
  their glyphs with the ends disabled; each item swapping the photo with
  its neighbour and emitting the new order; the button's name by place and
  name, again once it moves, and the items' words, in en, ja and tc.
- **Focus.** Under *focus after a photo moves*: *keeps focus on the
  photo's menu button* when Enter moves it to the last place, to the
  first, and while it can still go down or up. Under *a photo row's menu*,
  four cases for a tap with focus outside the area, *ends a tap on Move … with focus on the moved
  row's menu button by the menu's own return*, two with *the hand-off
  focusing nothing* and two with *the hand-off putting back what the
  render dropped*, each counting what is focused and how often the button
  blurred.
- **The held key.** *moves a photo one place … for an Enter held down on
  its menu button, and opens the menu no second time*, up and down, under
  *focus after a photo moves*, and, under *a photo row's menu*, *opens the
  menu again on a fresh Enter once the held one is let go (pin)*. `focus-when-rendered.spec.ts`, *a key held through a press that
  hands no focus on*, holds the exported guard.
- **The boxes.** *gives the drag handle, the menu button and remove a 40px
  box each, tapped across it and clear of one another, at 303px and
  600px*.
- **The hover looks.** Under *hover looks, where a pointer hovers*:
  *declares each of its five hover looks under a hovering pointer, and no
  hover look outside one*; the hover layer taken off each icon button
  where no pointer hovers, by the token Material's layer reads; and the
  layer as Material paints it where one does. The painted colours at rest
  and hovered keep their cases, reworded for the menu button.
- **The gates.** `npm run icon-labels:check` and `npm run i18n:check`.
- **In a browser and on a device.** Journey 194 and device journey D5 in
  [../e2e.md](../e2e.md).

## What was rejected

- **Two arrows side by side at 40px.** F23's other way out. The owner
  chose the menu, which the category rows already have, and which puts one
  target on a row where the arrows put two.
- **The remove inside the menu.** It stays its own button, one press.
- **The menu without its return of focus.** Material can be told not to
  restore focus, which would give #606 its letter: focus where it was. A
  keyboard user would then lose focus to the page after every move.
- **Holding the remove's rule on the items**, a hand-off only when focus
  was in the zone as the item was pressed. The open menu's panel is in the
  overlay, outside the zone, and holds focus at the press, so the read
  would answer no for a keyboard too.
- **`@media (hover: hover)` across every stylesheet.** 29 more hold a
  `:hover` rule. The pattern is in the repository now, here and in the
  sidebar
  ([0263](0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md));
  the sweep is its own issue.
  *2026-12-29: carried out in
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md),
  with a gate, `hover:check`, to hold it.*

## Consequences

- Every target on a photo's row is 40px, and none overlaps another.
- A move is two presses where it was one, and its menu covers part of the
  list while it is open.
- A screen reader hears one button a row, with the photo's place and
  name, and the menu's two items, where it heard two buttons.
- After a move focus is always on the moved row's menu button, for a key,
  a click and a tap alike; with a pointer it draws no indicator.
- A touch leaves no hover look in the upload area. On a device whose first
  pointer hovers, a laptop with a touch screen, the looks stay, and a touch
  there may leave one.

## Departures from the issues and the plan

- **#606's first criterion changed shape.** It asks that a press with
  focus outside the area leave focus where it was, by a spec red first.
  With a menu, focus ends on the moved row's menu button. The spec holds
  that, and that the hand-off adds nothing the menu did not; the issue's
  purpose, no indicator after a tap, was read on the device.
- **#601 counts six hover rules.** Five are moved; the sixth was the
  arrows'.
- **#586's criterion for two arrows that remain**, a press 2px outside one
  not reaching the other, has nothing to hold: no arrow remains.
- **`moveFileUp` and `moveFileDown` take no event.** A menu item's click
  needs no `stopPropagation`: it is not inside the zone.

## What the browser and device runs found

Journey 194 of [e2e.md](../e2e.md), on 2026-12-20 against the emulators at
1024 by 768 with three photos: one button a row, 40 by 40, its span 40 by
40, named *Move photo 1 (receipt-one.png)* and so on. By real keys, Enter
on photo 1's button opened the menu with *Move up* disabled and focus on
*Move down*; Enter moved the photo and left focus on *Move photo 2
(receipt-one.png)*, `:focus-visible`; again, to the last place, where
*Move down* was disabled and focus opened on *Move up*; Escape returned
focus to the button. By real clicks, photo 2's *Move up* left focus on
*Move photo 1 (receipt-three.png)*, `cdk-mouse-focused`, with
`:focus-visible` false. Every hover rule in the page's sheets stood under
`(hover: hover)`. At 320 by 700 under the mobile emulation and text size
1.3 the handle, the menu button and the remove were 40 by 40 each, the
document 320 of 320, and the menu button's hover-layer opacity 0. P3 and
P4 listed no row for the area at either width.

Device journey D5, the same day in Mobile Safari on the iPhone simulator
against the emulators: photo 2's menu by finger, *Move up*, moved it to
place 1; on photo 1 *Move up* was greyed and *Move down* moved it back.
After each tap no menu button drew a focus indicator, and no hover look
was left on a row, the zone or a button.

Read on 2026-12-20 over the merged tree, in a browser: the menu button's
and the items' names in Japanese and Traditional Chinese, as the catalogs
hold them, and a CSV beside two photos, its row with no menu button and no
handle. The widths' and the scheme's stand-ins were run that day too: the
unit lane with Arial in Verdana's place failed two cases of 14,448, the
household overview's phone-width case and the tags field's on a 375px
phone, the two known to fail so before this work; under a browser forced
to the light scheme all 14,448 passed.

Not read: a real pointer resting on a row; and on the
device a tap on a remove, and the empty zone after a tap beyond what the
shots show.

## Known gaps

- **A tap on a remove was not read again on a device.** D2 read its hover
  look standing before this change; the rule that held it is now under
  `(hover: hover)`, by spec.
- **Focus on the device is read only as an indicator.** No Web Inspector
  is attached to the simulator, so where focus stands after a tap is the
  spec's.
- **The other 29 stylesheets' `:hover` rules are as they were.** D5 saw a
  tapped tab on Budgets keep a grey tint until the next tap, Material's
  own hover layer.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  every hover rule stands under the query, a gate holds it, and the
  tapped tab's layer is taken off under `(hover: none)`.*
- **The camera dialog's photo tiles keep their *Move up* and *Move down*
  arrow buttons.** They are 40px with their spans clear of each other
  (the audit's row A23), another component, and #586 does not name them.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  a tile has one menu button holding the two moves, with the upload
  area's focus rule.*
- **The multi-image hint still names only dragging**, never the menu, in
  all three catalogs, as 0200 recorded of the arrows.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  it names the menu and its two moves, and so does the camera's.*
- **The held key was driven by a synthetic repeat**, in the spec. No real
  key was held in a browser.
- **Not heard on a screen reader**, VoiceOver's reading of the button and
  its menu least of all.
