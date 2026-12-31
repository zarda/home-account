# 201. Focus goes through one helper, one indicator marks every Material control, a picker gives focus back to its menu's button, focus after a delete follows the row that followed, and nothing focused stays under the Undo notice

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #557

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../testing.md](../testing.md), [../dashboard.md](../dashboard.md),
[../period-totals.md](../period-totals.md),
[../household.md](../household.md),
[../receipt-import.md](../receipt-import.md),
[../performance.md](../performance.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md) and
[../e2e.md](../e2e.md).

#557 gathered what
[0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)
and
[0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)
left about focus: calls made straight from a render hook, so a key held
through them pressed what they focused; a household landing no spec pinned;
every Material control but the buttons marked, when focused, by a faint tint
alone; forced colours read from the stylesheet and never rendered; a Review
step header filled grey after Continue; datepickers that gave focus back to a
menu entry the menu had already taken off the page; three small targets no
case hit-tested; and a list that, after a delete, kept its hand-off armed
behind a failed load or let a prefetch move its landing. It added two things
met on the way that no record held: on a phone, focus after a delete could
land under the Undo notice (WCAG 2.4.11), and the notice's lift was measured
against a hand-built copy of the bottom nav.

This record moves the six raw calls onto `focusWhenRendered` and has lint
refuse a seventh, turns Material's focus indicator on for every Material
control, takes the step header's fill away, renders forced colours in a local
run, focuses a menu's button before a picker it opened, hit-tests the three
targets where they stand, makes a failed load's Retry a landing and follows
the row that followed, and scrolls clear whatever takes focus under the
notice.

Two things go past the issue's words. The indicator also reaches the
sidebar's links, expansion panel headers, calendar cells and select options,
which the whole-app audit found marked by the same faint tint (its row A28,
in [the audit ledger](../ui-audit/ledger-2026-11.md)). And a load that fails
while focus is in the transaction list hands focus to the list's Retry,
whether or not a delete is being followed.

Closes eight gaps of [0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md):
the other controls' own focus look, with the Review step header's grey fill;
forced colours read from the stylesheet alone; the drag handle that is no
button; the list that never shows a row or its empty state; the prefetch that
can still shift the place; the two 32px boxes; the datepickers opened from a
menu's entry; and the period chip's 24 × 24 clear.

Closes two gaps of [0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md):
the five files that focus straight from a render hook, and the household
landing whose `onlyIfDropped` had no pin.

Narrows a third of 0194's: journey 127 drove the split parts' and the note
lens's hand-offs, and read the held-key guard by a synthetic repeat; no real
key has been held. Corrects its *A spec cannot tell one household landing
from no option* (*Things that only became apparent while building*).

Closes two gaps of [0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md):
what was left of its focus-helper gap, the focus calls made straight from a
render hook, and what was left of its menu-focus gap, the datepickers opened
from a menu's entry.

Narrows the held-key half of 0187's *No browser has read the late-label
reveal or a held key*, as above.

Closes a gap of [0193](0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md):
the receipt-or-statement chips keeping Material's own focus look.

Works beside
[0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md),
whose Undo notice this record keeps focus clear of.

## Context

**Hand-offs a held key passed through.** 0194 made `focusWhenRendered` the
one hand-off and had it drop the repeats of an Enter or Space held through
it. Six calls in five files still focused a control straight from
`afterNextRender`: the card menu's trigger after a move, the dashboard's
recap and the next card after a hide, the transactions page's totals after
Retry, the list's select toggle after a run, and the period selector's quick
range after the chip's clear. #557 counted the five files; the dashboard's
held two of the calls. A held Move down reopened a card's menu. Upcoming Bills focuses a bill row from
a render hook too, through a method, and the row is `tabindex="-1"`, which a
held key cannot press. 0194 also wrote that no spec could tell the
household's last landing from one without `onlyIfDropped`, since `land()` and
its render run in one tick.

**The focus look.** 0196 turned Material's indicator on for buttons alone. In
the app, Material's own `outline: none` on chips, tabs, switches, button
toggles, step headers, expansion panel headers and calendar cells ties the
app's `:focus-visible` outline at (0,1,0) and loads after it, and on menu
items and the sidebar's list items its `:focus` clear outranks it at (0,2,0)
in either order, so focus showed only as Material's 12% state layer: the
audit read the chip, menu item, tab, switch and button toggle at 1.19 to
1.27:1, and the sidebar's links and the expansion panel headers at 1.27:1.
Karma loads the sheets the other way, so a spec there sees the app's outline
win where the two tie. After Continue in the import
wizard, the Review step header took Material's focus fill, a grey block.
Forced colours were held by one stylesheet case, and nothing rendered them.
The upload area's drag handle takes no focus and has no indicator.

**Pickers opened from a menu.** A datepicker records what holds focus as it
opens and focuses it again as it closes. Opened from a menu entry, that was
the entry, which the menu takes off the page as it closes, so Escape or a
pick left focus on the page: the filters' day, month and year pickers under
*Custom*, and the period selector's month and year pickers (the audit's row
A61).

**Small targets.** The transaction form's two suggestion dismissals and the
row actions trigger are 32px boxes, and the period chip's clear a 24px one.
Each reaches the 40px floor only through Material's 48px touch span (the
trigger through its own `::after` overhang too), and no case hit-tested
where those reach.

**After a delete.** The hand-off after a confirmed delete waited while a list
showed neither a row nor its empty state, so the only row deleted from a list
whose next or previous page had failed left it armed for good; behind a
failed refresh's banner the rows it named were not shown, and focus stayed on
the page. The deleted row's place was followed by its index alone, so a page
that loaded above it in the same change moved the landing.

**Under the notice.** At 375 × 812 the Undo notice stands at y 692 to 740
inside the list's scroller, over its bottom band. A hand-off after a delete,
or a Tab, could put focus on a control it covered, and nothing compared a
focused element's box with the notice's. The notice's lift over the bottom
nav was measured against a hand-built bar with `<=`, so a taller real bar
failed nothing.

## Decision

### Every hand-off goes through `focusWhenRendered`, and lint refuses one that does not

The six calls are moved onto the helper, each component with a
`FocusContext` of its own:

| Hand-off | Lands on | Options |
|---|---|---|
| a card's Move up or Move down (`dashboard-card-menu`) | `.card-menu-trigger` | none |
| a card's Hide (`dashboard`) | each later menu card's `.card-menu-trigger`, in page order, then `.customize-link` | none |
| the recap (`dashboard`, `?recap`) | `app-weekly-recap [role="region"]` | none |
| the totals after Retry (`transactions`) | `.period-totals-slot, .period-totals-line` | `onlyIfDropped` |
| the select toggle after a run (`transaction-list`) | `.select-toggle` | `onlyIfDropped` |
| the period chip's clear (`period-selector`) | `.mat-button-toggle-checked .mat-button-toggle-button` | none; it keeps its own test that the clear held focus |

The landings after a hide are listed at the call, every later card rather
than the next one alone, so a card whose trigger is not drawn passes focus to
the card after it. A held Enter or Space no longer re-presses what a hand-off
focused: a card's trigger after a move or a hide, the select toggle's Done
after a run, and, in WebKit, which follows a focused link on every repeat,
the Customize link after the last card's Hide. The recap region and the
totals slot and line are no controls, and Material's toggle group already
cancelled a real Enter and Space by `keyCode`, so on those three the move
changes nothing a reader meets; they move so that every hand-off takes one
path.

`eslint.config.js` refuses a focus call inside `afterNextRender` in app code,
in its app block and again in the analytics transport's block, which
replaces that array; specs resolve neither block.

```js
const RENDER_HOOK_FOCUS_SELECTOR =
  "CallExpression[callee.name='afterNextRender']" +
  ":not(FunctionDeclaration[id.name='focusWhenRendered'] *) " +
  "CallExpression[callee.property.name='focus']";
```

It reads a focus call anywhere in the hook's arguments, a phase object such
as `{ earlyRead: … }` included, matched on the member name `focus` whatever
it is called on. The helper's own call is spared by the name of the function
declared round it, with no exemption block and no freeze list: with the six
moved, the tree has no hit. `scripts/check-lint-guards.mjs` holds a copy of
the string, asserts both resolved lists, and lints six fixtures in its
self-test, which passes 109 cases: four refused shapes (a direct call, an
optional chain in a block body, a phase object, the analytics transport) and
two that pass beside a raw call that is refused (the helper's own focus
call, and a focus reached through a method, as Upcoming Bills makes).

Upcoming Bills' indirect focus stays outside the helper by decision. Moving
it would need the helper to take focus options (`preventScroll`) and a
callback for the smooth scroll and the `absent` answer, for a row a held key
cannot press.

The household's last landing keeps `onlyIfDropped`, now pinned: in
`household.component.spec.ts`, *leaves focus a render hook moved after the
household was lost, before its heading rendered* registers an `earlyRead`
render hook on the environment injector, which moves focus elsewhere after
the heading has rendered and before the landing looks. The landing gives way
to it; with `{ onlyIfDropped: true }` taken off that call, focus moves to the
overview heading and the case fails.

The held-key cases, red before the move with the focus expectation passing
and the repeat's `defaultPrevented` false:

- `dashboard.component.spec.ts`: *cancels a held Enter's repeats on the moved
  card's trigger*, *… on the next card's trigger after a hide*, *… on the
  customize link after hiding the last card* and *… on the recap it
  focused*;
- `transactions.component.spec.ts`: *cancels a held Enter's repeats on the
  totals line it focused*, for each placement of the totals;
- `transaction-list.component.spec.ts`: *cancels a held Enter's repeats on
  the toggle a run handed focus to*;
- `period-selector.component.spec.ts`: *keeps a held Enter's repeats, as
  Chrome sends them, from This Month's toggle once the clear has handed it
  focus*, which presses with the legacy `keyCode` and spies on the toggle's
  `change`.

### One focus indicator on every Material control

The buttons' rule in `src/styles.scss` now names every Material control the
app focuses, and the active option of an open select:

```scss
.mat-mdc-button-base,
.mat-mdc-chip,
.mat-mdc-menu-item,
.mat-mdc-tab,
.mat-mdc-slide-toggle,
.mat-mdc-slider,
.mat-mdc-checkbox,
.mat-mdc-radio-button,
.mat-button-toggle,
.mat-step-header,
.mat-mdc-list-item,
.mat-expansion-panel-header,
.mat-calendar-body-cell,
.mat-mdc-option {
  --mat-focus-indicator-display: block;
  --mat-focus-indicator-border-color: currentColor;
  --mat-focus-indicator-border-width: 2px;
}
```

- **3px under high contrast**, on the same fourteen selectors under
  `.high-contrast`.
- **The app's outline gives way** on seven more targets, beside the buttons:
  `.mdc-evolution-chip__action`, `.mat-mdc-tab`, `.mdc-switch`,
  `.mat-button-toggle-button`, `.mat-step-header`,
  `.mat-expansion-panel-header` and `.mat-calendar-body-cell` lose it under
  `:focus-visible` at (0,2,0), whichever sheet loads first, inside
  `@media (forced-colors: none)` as the buttons' clear already stood.
- **A calendar cell's indicator is pulled inside the cell's circle**
  (`margin: 0`) and rounded (`border-radius: 50%`), at (0,2,1). Material
  draws it outside the circle, where the chosen day's line read 1.22:1 (dark
  1.10:1); Material's round corner for it and the 4px corner every indicator
  takes tie at (0,1,1), so the sheet order decided which one showed.
- **A switch that is on carries a band.** Its line crosses the primary track,
  where it read 2.42:1 light and 1.27:1 dark, and no one colour reads 3:1 on
  both the page and the track. `.mdc-switch--selected` lays an inset band in
  `--mat-sys-on-primary`, as wide as the line, inside it: the line reads on
  the page round the handle (13.21, dark 9.52) and the band on the track
  (5.45, dark 6.18), a two-colour indicator (WCAG C40).
- **A slider's thumb carries the same band.** The budget form's alert
  slider, the only one the app holds, was left out of the rule at first: a
  focused thumb showed Material's 20% primary tint and, being discrete, its
  value bubble, but no line, since its indicator's token was never set and
  its input is painted at opacity 0. Its round line about the thumb crosses
  the primary track before the thumb and the tip of the primary value
  bubble, where it read 2.34:1 (dark 1.54), so `.mdc-slider__thumb` lays the
  switch's band in the same rule: the line reads on the page round the thumb
  (11.26, dark 9.45) and on the inactive track (10.28, dark 7.57), the band
  on the bubble and the active track (4.81, dark 5.19). Material marks the
  thumb focused on any focus, so a click shows it too. Karma reads it; no
  browser run has.
- **A chip with a trailing action** (a tag with its remove) takes
  `position: static` on its label at (0,4,0), over Material's (0,3,0), so the
  chip, not the label, holds the indicator, which the label had cut off. A
  chip's indicator stays where Material draws it, just outside the chip.
- **In forced colours a sidebar link's indicator is drawn 4px inside the
  link**, clear of the outline that marks the page's own link.
- **No tint is zeroed.** A control's focus state layer was to go only where
  it took the line under 3:1; none did.
- **A radio shows the indicator after a mouse click too**, since Material
  keys it on any focus, and a select opened by the mouse or a touch shows it
  on its active option, the chosen one or else the first, since Material
  marks that option on any open. Decided, and pinned.

`focus-indicator.spec.ts`, describe *the focus indicator of other Material
controls*, reads each selector's tokens and each outline clear from the
stylesheet, and renders each control focused in the four palettes through
`expectIndicatorInEveryPalette`, which now takes the indicator and the
state-layer elements as parts, requires the show rule to hold (`content`
`""`) and the focused element's own outline to be `none`, or that element to
be painted at opacity 0. The rendered cases as first written each read the
indicator's `display` as `none` before the rule. The lowest
readings: a checked button toggle 6.18 (dark 5.40), the period selector's
checked *This Month* in its real template 5.43 (dark 4.43), the chosen day
after the pull 6.48 (dark 7.74), and a slider's band on its value bubble
4.81 (dark 5.19). Real-template cases stand in the wizard
(*shows a focused receipt-or-statement chip's focus indicator, picked or
not, …*), the period selector (*the focus indicator of the quick ranges
(real template)*) and the filters (*the focus indicator of the Custom menu's
items (real template)*, *the focus indicator of a tag chip and its remove
(real template)*). `readIndicator` follows the containing-block chain from
the indicator itself, counting overflow and paint containment only there and
a clip-path on every ancestor.

### The step header Continue focuses takes no fill

The wizard's `.modern-stepper` sets
`--mat-stepper-header-focus-state-layer-color: transparent`. Material still
moves focus to the next step's header after Continue, and keyboard focus
there shows the indicator the rule above turns on, inside the header, whose
`overflow: hidden` cuts none of it. `import-wizard.component.spec.ts`: *lays
no focus fill on the step header Continue focuses, in every palette* presses
the real Continue, and before the change it read the fill as a 12% colour
mix (painted 1.27:1 on the header row, dark 1.32:1); *shows the focus indicator
of the step header Continue focuses inside the header, which clips its
overflow and cuts none of it off, in every palette* reads the line at 16.27
(dark 18.73).

### Forced colours render in a local run

`karma.forced-colors.conf.cjs` is the builder's built-in Karma configuration
copied, since with `--karma-config` the builder starts from nothing, plus a
ChromeHeadless launcher started with `--force-high-contrast`, which turns
`(forced-colors: active)` on in ChromeHeadless on macOS.
`npm run test:forced-colors` runs `**/*.forced-colors.spec.ts` under it, and
`test:ci` excludes that pattern: CI never runs it, as it never runs
`test:ios`. `src/app/focus-indicator.forced-colors.spec.ts` holds three
cases: *runs in forced colours*, red where the launcher forces nothing; *a
focused Material button keeps an outline*, for the text, flat, stroked,
raised and icon buttons; and *a focused link draws its indicator 2px or more
inside the outline that marks the page's own link*.

### The drag handle stays pointer-only

The upload area's drag handle stays a pointer-only grip: a photo's Move up
and Move down are its keyboard path. `file-dropzone.component.spec.ts`:
*leaves the drag handle out of the tab order and each arrow and remove in
it* lists every tab stop with three photos and a CSV; with `tabindex="0"` on
the handle it fails.

### A picker opened from a menu gives focus back to the menu's button

The filters and the period selector each hold their menu's trigger
(`viewChild(MatMenuTrigger)`) and open a picker through `openPastTheMenu`,
which focuses the trigger first, so the element Material records, and
focuses again as the picker closes, is still on the page. The filters' day
entry calls it from the template; their month and year, and the period
selector's month and year, through `openMonthPicker` and `openYearPicker`.
No `restoreFocus` or `(closed)` handler changes. After a pick, focus returns
to the calendar button, not to the chip's clear the pick reveals.

`transaction-filters.component.spec.ts`, describe *hands focus back to
Custom once a picker its menu opened closes (real template)*, and
`period-selector.component.spec.ts`, describe *hands focus back to the
calendar button once a picker its menu opened closes (real template)*, open
each picker from its menu by keyboard and close it by Escape and by a pick:
ten cases, each red on `<body>` before the change.

### The small targets are hit-tested where they stand

`expectTapsWithin(button, px)`, in `core/services/testing/hit-target.ts`,
brings the button to the window's middle and probes nine points with
`elementFromPoint`, the centre, `px / 2` out on each axis and the square's
corners, each inside the page's client box so none falls on Karma's
scrollbar; the caller keeps the page where it found it. In their real
templates:

- *takes a tap 20px from the centre of each 32px suggestion dismiss, both
  offers shown* (`transaction-form.component.spec.ts`): Material's span
  reaches 8px past each side;
- *the chip's clear, a 24px box, takes a tap 20px from its centre each way,
  in a phone page's 16px gutter* (`period-selector.component.spec.ts`): the
  span reaches 12px past each side, 7px past the chip's end, top and bottom,
  and over the label's last 10px, where a tap clears the period, accepted;
- *takes a tap 20px from the row actions trigger's centre each way, its box
  32, in the page's 24px gutter* (`transaction-list.component.spec.ts`,
  beside the existing *reaches 40px on the row actions trigger through the
  overhang while the glyph box stays 32*): its `::after` ends exactly 20px
  out, and the span carries the right and lower points.

All three were green on arrival; with
`--mat-icon-button-touch-target-display: none` set inline on each button,
run once by hand, all three fail. No style changed.

### After a delete, a failed load's Retry is a landing, and focus follows the row that followed

The hand-off after a confirmed delete waits only while the list is loading.
The deleted row's arm keeps the ids of the rows on either side of it beside
its index (`RowPlace`, read by `placeOf` as the confirm closes, falling back
to the place read as it opened), refreshed while the row is listed. Focus
then goes, through `focusWhenRendered` with `onlyIfDropped`, to the first of
these that is drawn:

1. the menu button of the row that followed it;
2. the menu button of the row before it;
3. the menu button of the row now at its index;
4. the menu button of the row before that index;
5. the empty state's button;
6. the Retry of a failed page (`.edge-row button`).

While the landing is a failed load's Retry (an `initial` error, or a failed
previous or next page with no row left), the arm is kept, so when that Retry
leaves for its load, by the reader's press or by the delete's own
end-of-window refresh, focus follows on to a row, the empty state or the next
Retry. And a load that fails while focus is in the list hands focus to the
list's own Retry once it renders (`focusRetryInPlaceOfRows`), since the
failed list draws no row; with focus nowhere in the list, as on a first load,
it stays where it is.

In `transaction-list.component.spec.ts`, describe *TransactionListComponent
focus after a dialog a row menu opened (real template)*, each case run from
the desktop menu, the phone's menu and the swipe drawer: *hands focus to
Retry when the only row leaves a list whose next page failed*, *hands focus
to Retry when the row leaves as a refresh fails*, *moves focus from the row
it was handed to onto Retry when the refresh after the delete fails*,
*follows a press of that Retry to the next Retry when the page fails again,
and to the first row once it loads*, *cancels a held Enter's repeats on the
Retry it handed focus to*, and *lands on the row that followed when rows
load above it in the change the row leaves*, which found focus on the row
before in all three doors before the change.

### Nothing that takes focus stays under the Undo notice

While a notice with an action is up, `NotificationService.withAction` keeps
whatever takes focus clear of it (`keepClear`):

- **What it listens to.** From the moment Material reports the notice opened,
  capture listeners on the document for `focusin`, `mousedown` and `click`,
  added outside Angular; and one look at the active element as it opens,
  since the list's own hand-off lands before that.
- **What it moves.** A focused element outside the CDK overlay container,
  which leaves the notice's own Undo, dialogs and menus alone, whose box meets
  the notice's on both axes or ends less than 8px above it
  (`NOTICE_CLEARANCE_PX`), is scrolled by its nearest ancestor with more to
  show until it ends 8px above, with `behavior: 'instant'`. 8px is the
  notice's own gap above the bottom nav, and it keeps a focus indicator drawn
  outside a control off the notice.
- **A press waits for its click.** Focus a mouse press or a tap gives is
  scrolled only once its click has come, and only if it still holds focus, so
  a press is not moved out from under the pointer; focus by key is moved at
  once.
- **The body is marked** `action-notice-shown` from the call until the notice
  goes, and the notice's laid-out height is written to
  `--action-notice-height` by a `ResizeObserver` made outside Angular. A
  later notice with an action takes the mark over; one without lets it go.
  Every ending removes the listeners, the observer and the mark.
- **A phone page gains room** at its end while the body is marked, so its
  last row can clear the notice:

  ```scss
  body.action-notice-shown .main-container.with-bottom-nav {
    padding-bottom: calc(var(--action-notice-height, 48px) + 8px);
  }
  ```

  It lives in the global sheet because the shell's own sheet is emulated, and
  a `body` selector there would carry the component's attribute and match
  nothing.

`notification.service.spec.ts`, describe *NotificationService: a notice with
an action*: *scrolls a control that takes focus under the notice clear of
it*, *scrolls a control focused less than 8px above the notice to 8px clear,
so its focus indicator is not under it*, *scrolls clear a control that held
focus where the notice opens, once it has opened*, *leaves a control a mouse
press focuses under it where it stands until the click, then scrolls it
clear*, *marks the body while a notice with an action is up*, *gives a notice
that runs to three lines room as tall as it is, and takes the room away with
it*, *leaves focus inside the notice, or in any overlay, where it stands*,
*scrolls the nearest scroller with more to show, passing over a box that
scrolls only sideways*, and the four *stops listening and lets its mark go
once it has gone by …*, one per way a notice ends.

### The notice is measured against the shell's own bottom nav

`main-layout.component.spec.ts`, describe *MainLayoutComponent, through its
own template*, opens a real notice on Material's snack bar with a 34px
bottom inset: *opens a notice above its own bottom nav on a phone, and only
there* reads the real bar's top 8px above the notice's bottom on a phone and
Material's own 8px from the window's foot on desktop; *gives its page room at
the end on a phone while a notice with an action is up, so the last row
scrolls clear of it* reads the room on the real shell, a three-line notice
included. Both were green on arrival. Run once by hand, a 72px bar gave a gap
of 0, which the old hand-built case passed, and with no room rule the last
row stood 32px under the notice. The hand-built case is gone from
`notification.service.spec.ts`.

## What was rejected

- **A lint rule with a freeze list**, which 0187 expected for about ten
  sites. With the six moved, the rule has no hit to freeze.
- **The rule alone, or the move alone**, the issue's two alternatives. The
  move ends what a held key presses today; the rule keeps a seventh out.
- **Widening `focusWhenRendered` for Upcoming Bills.** Focus options and a
  callback for the smooth scroll and the `absent` answer, for a row no held
  key can press.
- **Measuring today's looks and fixing only those that fail.** It would have
  kept a second and third focus look beside the buttons'.
- **One colour for the on switch.** Removing its tint cannot reach 3:1 on the
  track. An on-primary circle wholly on the track read 1.30:1 (dark 1.41)
  against the focused handle; the text-colour line inside the handle left its
  outer edge on the track at 2.42:1 (dark 1.27); leaving the crossing under
  3:1 as a pinned gap would have broken the rule every other control meets.
- **Pulling a chip's indicator inside the chip.** Material draws it just
  outside, where it reads 8.56:1 or better on the page or card and nothing
  cuts it.
- **Stopping the step header from taking focus after Continue.** CDK's
  stepper moves focus there through its key manager whenever focus is inside
  the stepper; only the fill was wrong.
- **Forced colours in CI.** `--force-high-contrast` was read on macOS only;
  whether it forces colours on CI's images is unknown, and a stylesheet case
  still holds the rule there.
- **A focus hand-off of the pickers' own**, a `(closed)` handler or a
  `restoreFocus` change, as the issue proposed. Focusing the trigger first
  lets Material's own restore land, with no timing of ours.
- **The chip's clear as the landing after a pick.** A dialog gives focus back
  to what opened it, and the calendar button did.
- **Narrowing the clear's touch span** with
  `--mat-icon-button-touch-target-size`, so a tap on the label's last 10px
  would not clear the period. The label stands 2px from the 24px box, so a
  span that stops short of it is 28px at most, under the 40px floor.
- **Disarming the delete's hand-off** when the list shows neither a row nor
  its empty state, as the issue proposed, or leaving focus on the document.
  A failed load's Retry is a control the reader needs next.
- **Following the place by index alone.** A prefetch in the same change moves
  it.
- **A check after each hand-off**, in `focusWhenRendered`, as the issue
  proposed. A Tab under the notice would pass it by; the notice's own
  listener reads hand-offs and Tab alike.
- **CSS `scroll-padding-bottom`** (WCAG C43). How it shapes a scripted
  `focus()` is browser behaviour no typing shows, and it gives the page no
  room at its end.
- **A scroll keyed on the pointer's own events**, which misses taps and moves
  the page during a pan; and keying the press rule on the CDK's input
  modality, which still reads `mouse` after the confirm's Delete is clicked,
  so the delete's own hand-off would never be scrolled.
- **A fixed 56px room.** A notice that wraps to two or three lines would cover
  the last row; the room follows the notice's height.
- **Bottom room on desktop and tablet pages**, which the phone-only rule
  leaves out (*Known gaps*).
- **One shared scroller walk.** Lifting the list's `findScrollParent` into a
  shared utility put a file of its own, without a spec, outside the change;
  the service keeps a private `scrollerOf` beside the list's walk.

## Consequences

- A held Enter or Space presses nothing a hand-off focused: every hand-off
  the app makes after a render goes through the helper, but Upcoming Bills'
  focus on a row no key can press. A raw `.focus()` in `afterNextRender`
  fails `npm run lint`, and `npm run lint-guards:check`'s self-test passes
  109 cases.
- Every Material control the app focuses shows one indicator, a solid line in
  its own text colour, 2px, 3px under high contrast, each read at 3:1 or
  better in the four palettes. A radio shows it after a mouse click, a select
  opened by the mouse shows it on its active option, an on switch and a
  slider's thumb carry an on-primary band inside the line, a slider's thumb
  shows it after a click as well, a chip draws it just outside, and the table's
  sort headers keep Material's 1px underline, computed from their tokens at
  6.93 to 14.62:1 and not rendered.
- The Review step header shows no fill after Continue, by mouse or by Enter;
  keyboard focus shows the indicator inside it.
- `npm run test:forced-colors` renders forced colours locally, three cases;
  CI does not run it.
- After Escape or a pick, focus is on *Custom* or on the period selector's
  calendar button.
- `expectTapsWithin` joins the shared testing helpers.
- After a delete, focus goes to the row that followed, else the row before,
  else by index, then the empty state, then a failed page's Retry, and stays
  with that Retry through its load. A change of behaviour: deleting the last
  loaded row while a next page lands in the same change now lands on the row
  before it, where the index rule gave that page's first row.
- On a phone, focus after a delete or a Tab stands 8px clear of the Undo
  notice, and the page gains the notice's height plus 8px at its end while
  the notice is up. The clearing scroll is the page's own, so the shell's
  header, which hides on a phone for a downward scroll past 64px, may slide
  out of view (a transform, no layout shift).
- The notice's listeners, mark, height property and `keepClear` stood for
  1,774 B of the initial bundle at `9ad3a864`; the list is lazy. The
  indicator rules grow the global stylesheet, which the initial bundle
  carries too; [../performance.md](../performance.md) keeps the figures.

## What the browser runs found

### Run 1, on 25 November 2026

Journeys 125 to 131 ([../e2e.md](../e2e.md)) drove the branch on the local
emulators, served from this branch's checkout on port 4300 with every loaded
script naming `demo-home-account` alone, signed in as Alex, with the pane
hidden throughout. Journey 127 holds this record's parts: steps 1 to 7 at the
pane's 1024 × 768, step 8 at 375 × 812, light, with steps 2, 3, 4 and 6 in
dark, in English. After every action the page was flushed and its animations
finished. The pane's key tool sends a whole press, its `keydown` and `keyup`
1 to 3 ms apart, and a guard stands only until the keyup; so each hand-off's
Enter was pressed with the real keyup held back from the page by a capture
listener, standing in for a key still down (diagnostic-grade), and a log
recorded when the guard's two listeners were added and removed. After each
hand-off a synthetic repeat Enter `keydown` was dispatched on
`document.activeElement`: `defaultPrevented` `true`, and `false` after a
dispatched `keyup`.

- **Hand-offs and the held key.** A card's Move down left focus on *More
  actions for Upcoming Bills* in the card's new place; a Hide, on *More
  actions for Budget Progress*, the next card with a menu in page order; the
  last card's Hide, on *Customize dashboard*; the period chip's clear, on
  *This Month*; a photo's down arrow, twice, on the moved photo's arrow and
  then its other arrow; a member's removal, on the *Members* heading, the
  last landing with no other member to remove; *Add part* in a split
  purchase's form, on the first part's *Category* select. Each read `true`
  and then `false`, each landing `:focus-visible`. A click on *Add part*
  arms the guard too, and it stands until the next key.
- **The note lens**, through the page's provider arm with a queue of text
  answers (no key typed; diagnostic-grade): after *Translate*, focus on *Show
  original*; after *Show original*, on *Translate*; after a refused answer, on
  *Try again*, beneath the alert that the translation came back cut short.
  No request reached a provider's host.
- **The indicator, in dark.** A switch that is on, a tab, a menu item reached
  from its trigger's Enter, and a picked import chip, each by real Tab: the
  indicator `display: block`, `content: ""`, solid 2px in the control's own
  colour, its outline `none`; the switch's band, an inset on-primary shadow,
  in place; the chip's indicator outside the chip. The Settings panel header
  the switch was tabbed from read the same.
- **Pickers from a menu.** On `/transactions`, *Custom* → *Pick a day* → a
  synthetic Escape on the active cell (diagnostic-grade), then a month picked
  by real keys: focus on *Custom* each time. The same on the dashboard's
  calendar button. Its name still read *Select Month* with a month chosen.
- **The notice at 375 × 812**, the undo window set to 2 minutes through
  Settings' own handler so the keys, the settle and the read fit inside it.
  A row in the bottom band deleted by keys: focus on the row that followed,
  its menu button at 644 to 684, the notice at 692 to 740, 8px clear; the
  scroller had moved from 515 to 576, the 53px overlap plus 8, at the
  notice's open, 200 ms after focus landed. The last row deleted: focus on
  the row before, 51.2px clear, the 56px room added, nothing scrolled. Undo
  brought each row back with focus on its menu button. A first try inside the
  account's ten seconds read the landing under the notice, before the notice
  had opened, in a pane whose timers are throttled: a venue's reading, of the
  gap *Known gaps* records.

The regression steps re-drove journey 123's indicator on eleven kinds of
button, every ratio over 3:1 in the four palettes, five above the first run's
figures and none below; its phone menu's delete, focus on the row now in its
place and the notice above the bottom nav's top at 748; and journey 124's
shared hand-off.

**Found:** no defect in this record's parts. Two defects the run met
elsewhere touch them, and the records of their own journeys hold them:

- **An Enter that commits a review card's field opened the field again**
  (journey 126, D126-1; ADR 0200). The commit hands focus back to the
  field's trigger inside the Enter's `keydown`, and the `keypress` that
  follows pressed it. The held-key guard is for repeats; a first press is the
  reader's own. Fixed by `338e4d48` (*fix: an Enter that commits a review
  card's field does not open the field again*), which cancels the committing
  Enter as the filter panel's save box already did, and pinned by
  `8e418667`.
- **On a phone, the notice's overlay pane covered the bottom nav** (journey
  129, D129-1; ADR 0203), on `main` since before this branch: the lift is a
  margin inside the pane, and the pane took the taps. Fixed by `bf4ae10c`
  and pinned by `7015ba0c` in `main-layout.component.spec.ts`, beside this
  record's two cases on the shell's own bar.

### The device runs, on 26 and 27 November 2026

On an iPhone 17 simulator on iOS 26.2
([Device journeys](../e2e.md#device-journeys)), D3 deleted a row in Mobile
Safari against the emulators at the phone's width: the notice's bottom at
about 704pt, above the tab bar's top at about 712pt. D4, in the app's own
web view, read it at about 768pt against about 777pt at the account's Extra
large text. No Web Inspector was attached, so
neither read where focus landed. D4's reminder tap opened the dashboard with
the rule's bill row in view and no indicator drawn on it: whether Upcoming
Bills' `row.focus()` landed without `:focus-visible` matching, or did not
land, is open. Nothing older than iOS 26.2 was run (#559).

### Run 2, on 28 November 2026

The same venue, at `e34a7112`: journey 127 from 22:04 to 22:20 UTC on 27
November, steps 1 to 7 at the pane's 1024 × 768 and step 8 at 375 × 812, the
pane reported hidden while its page read `visible`. Its nine shots are
diagnostic-grade, and so, as the journey says, are the held-key reads, step
3's dispatched Escape and step 7's provider arm.

- **Hand-offs and the held key.** Move down, Hide and Hide on the last card
  landed on the card's own menu, on Budget Progress's and on *Customize
  dashboard*, each held-key read `true` and then `false`; the chip's clear on
  the checked *This Month*; Reset to default left `dashboardLayout` absent
  over REST. *Add part* put focus on the first part's *Category* select,
  `:focus-visible`, `true` then `false`, with no panel opened; a real click
  on *Add part* put focus on the second part's select with `:focus-visible`
  `false`, and *Cancel* gave focus back to the FAB. The photo arrows gave
  `[b, a, c]` and then `[b, c, a]`, the down arrow disabled and focus on
  *Move photo 3 (a.png) up*. A member's
  removal put focus on `#household-members-title`, Sam's member document and
  both his copies 404 over REST, all three written back after.
- **The indicator, in dark.** All four `display: block`, `content: ""`, a
  solid 2px border in the control's own colour, the outline `none`; the
  switch's band `rgb(8, 33, 138) 0px 0px 0px 2px inset`; the chip's indicator
  4px outside the chip.
- **Pickers from a menu.** After the Escape and after a month picked, focus
  on *Custom* on `/transactions` and on `.picker-btn` on the dashboard; last
  month showed *Transactions(4)*.
- **The note lens.** After *Translate*, focus on *Show original*, one text
  request logged; after *Show original*, on *Translate*; after an empty
  answer, on *Try again* under *The translation came back cut short. Please
  try again.*
- **The notice at 375 × 812**, the window at 2 minutes: *Bookshop*'s menu at
  644 to 684, 8px above the notice's top at 692, after `keepClear` scrolled
  520 to 576; the last row's, *Monthly salary*'s, 51.2px clear, nothing
  scrolled. Undo brought both back; the window went back to 10 seconds.

**The protocol's text.** As written, the held-key read was swallowed by the
journey's own capture listener, which held back the script's synthetic keyup
too: with the hold still on, *Move down* read
`['More actions for Upcoming Bills', true, true, true, true]`, and with it
let go `[…, true, true, false, true]`. Material's calendar picks a month on
the Enter's keyup, which the listener also held back, so a pick left the
calendar open until the hold was let go. And step 3's landings are
`openPastTheMenu`'s and Material's own focus restore, which no guard holds.
Journey 127 now holds back trusted keyups alone, lets the hold go for a
calendar's keys, and gives the held-key Pass for steps 1 and 4 to 8.

**Journey 123 again.** Its first step's indicator on eleven kinds of button
read over 3:1 in the four palettes; five rows read above the written table,
as on 25 November, which now gives them: the FAB 7.21 in all four, *Select*
5.95, 5.95, 11.01 and 11.01, the viewer's *Close* 6.17, 6.17, 10.89 and
10.89, *Add Goal* 6.48, 6.48, 7.74 and 7.74, *Contribute* 5.85, 5.85, 10.08
and 10.08.

**The phone header and keyboard focus** (journey 132, tiers 2 and 3). With
the page scrolled down, a Tab past the bottom bar's last item put focus on
*Toggle sidebar*, *Command Palette*, *Smart Search* and the *User menu* with
the header off screen: P7 read each covered, *out of view*, the *User menu*
at 264, −52, 40 by 40, `app-header`'s class `hidden` and its transform
`matrix(1, 0, 0, 1, 0, -64)`. Fixed by `ead03a14` and `3327cce7`, focus
entering the header bringing it back and a scroll leaving it there while
focus is inside; then by `ef8f7e73` and `366366a5`, the hold kept to focus
that matches `:focus-visible`, since a menu closed by a tap hands focus back
to its button with no indicator. Read again at `85f9a75d`, diagnostic-grade,
the hide running on a frame callback in a pane whose frames were throttled:

- At 375 × 812 and 320 × 568, a real wheel took the header off screen,
  class `hidden`, its rect at −64; one real Tab focused *Toggle sidebar* and
  the header came back, the button at 16, 11.5, 40 by 40 once the transition
  had ended; a Tab back into the page, onto *Month*, and a wheel down hid
  it again. After further wheels with focus on *Toggle sidebar* or the
  *User menu* it was still on screen, which a frame not yet run in this
  pane would also give, since the hide is decided on a frame: the hold
  through a scroll rests on `3327cce7`'s Karma case, *stays on screen
  through a further downward scroll while focus is inside it, as it moves
  between its controls*.
- The *User menu* opened by a click and closed by a click on its backdrop
  gave focus back as `cdk-mouse-focused`, `:focus-visible` `false`, and a
  wheel down took the header away.
- At 1024 it never hid, at a scroll of 500 or 1500.

*The class these readings name is `scrolled-away` since
[0243](0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md):
`hidden` is also the name of the global stylesheet's `display: none`
utility. Focus entering the header brings it back as it did.*

Not driven: a real tap, since the pane's clicks are a mouse's; the
drawer's focus restore to *Toggle sidebar*; and the Shift+Tab from the
page's first control.

**Found:** two defects of this record's kind, neither in its parts.

- **The phone header** (above), fixed and read again.
- **The tooltip keyboard focus opens on the returning header is placed
  against the off-screen button** and covers it (diagnostic-grade): at 375
  its pane read `top: 8px; left: 8px; transform: translateY(8px);`, its
  surface at 8, 16.5, 96.19 by 24 over the focused button at 16, 11.5, and
  `elementFromPoint` at the button's centre answered the tooltip's surface.
  It was placed while the button stood at −52.5 and not moved after the
  header's 0.3s transform. Drafted for filing as
  [F56](../ui-audit/ledger-2026-11.md#f56-the-tooltip-focus-opens-on-the-returning-phone-header-covers-the-button-it-names).

Two met beside journey 127's clauses are the ledger's already: the filters'
*Pick a day* calendar pinned at 0, 0
([F32](../ui-audit/ledger-2026-11.md#f32-the-filters-custom-pickers-hang-from-a-hidden-input)),
and the calendar button still named *Select Month* with *Oct 2026* chosen
([F36](../ui-audit/ledger-2026-11.md#f36-the-period-selectors-calendar-button-names-no-chosen-period)).

## Departures from the issue

- **Six calls, not five, and both remedies.** The issue counted five files
  and offered the move or a lint rule; the dashboard held two calls, and both
  the move and the rule were made.
- **A failed load's Retry is a landing.** The issue proposed disarming the
  hand-off when the list shows neither a row nor its empty state.
- **The pickers have no hand-off of their own.** The issue proposed one; the
  menu's button is focused before the picker opens instead.
- **The notice keeps focus clear, not the helper.** The issue proposed an
  overlap check and a scroll after each focus move, with a case at 375px. The
  notice's listener covers hand-offs and Tab alike, a phone page gains room at
  its end, and the 375px reading is journey 127's; the Karma cases measure a
  scroller laid out in the window.
- **The step header's fill goes in every palette.** The issue saw a grey block
  in dark; it read 1.27:1 in light as well, after a mouse Continue too.
- **More controls than the issue named.** The sidebar's links, expansion panel
  headers, calendar cells and select options take the indicator, from the
  audit's row A28, which the walk had sized to file: the same rules fix them.
- **Forced colours run locally**, outside CI.
- **The filters' template changed** though the change was meant for their
  TypeScript alone: the day entry calls its picker from the template, so it
  calls `openPastTheMenu(dayPicker)` there. And the dismissals' hit test sits
  in the transaction form's spec, where they stand.
- **Six lint fixtures, not two**: a shape per way a raw call was written, and
  each passing shape beside a refused raw call, so that it was red before the
  rule.
- **Ten picker cases**, one per picker and per way of closing, and the period
  selector's named for its calendar button, which is its trigger.
- **The shell got two cases, not one**: the lift, and the room on the real
  shell.

## Things that only became apparent while building

- **A render hook in an earlier phase runs ahead of the landing in the same
  tick.** 0194 wrote that `land()` and its render run in one tick, so no spec
  can move focus between them; that is wrong. Angular 22.1.4 runs the render
  hooks' phases outermost, `earlyRead`, `write`, `mixedReadWrite`, `read`,
  over every registered sequence in one pass. A plain callback is a
  `mixedReadWrite` hook, and the landing, bound to the household's view,
  joins at the end of that view's refresh; a hook on the environment
  injector joins at once. The household case's hook records what it saw, the
  heading rendered and focus on `<body>`, and the same case moved to the
  `read` phase, after the landing, is red. A plain callback would run first
  today too, by the order of registration; the phase makes the case hold
  whatever the order.
- **Three of the six hand-offs pressed nothing a reader could see.** The
  recap region and the totals slot and line are `tabindex="-1"`, and
  Material's toggle group cancels a real Enter and Space on its toggles by
  `keyCode` and re-clicks the checked one, which emits only that toggle's own
  `change`, a stream the app does not bind. The This Month case was first red
  only because its `keydown` carried no `keyCode`; it now sends one and spies
  on that `change`.
- **The Customize link's repeat is WebKit's.** Blink follows a focused link on
  the first Enter only; WebKit follows it on every repeat.
- **Material loads after the app's sheet in the app, and before it in Karma.**
  So Material's `outline: none` won in the app and lost in Karma, and only a
  rule at (0,2,0) holds in both.
- **The step header was filled after a mouse Continue too.** With focus inside
  the stepper, CDK's key manager moves focus to the next header with
  `program` as the origin, and Material fills a program- or keyboard-focused
  header alike.
- **The clip check named boxes that cut nothing.** A chip's label, its action
  and a calendar cell clip their overflow, and the first walk named them as
  cutting an indicator placed against the chip or the cell. It now follows
  the containing-block chain.
- **`--force-high-contrast` forces colours in ChromeHeadless on macOS**, and
  turns on `prefers-contrast: more` with them; so does
  `--blink-settings=inForcedColors=true`, without the second.
  `--force-prefers-contrast` and `--enable-features=ForcedColors` force
  nothing.
- **A picker's restore did nothing at all.** Material records the menu entry,
  the menu detaches it once its close animation ends, the calendar takes
  focus to its active cell, and on close Material calls `.focus()` on an
  element no longer in the page; focus lands on `<body>` as the overlay goes.
- **Karma's window is 756 × 413 with an 8px scrollbar**, on which
  `elementFromPoint` answers `null`; the period chip, standing at the frame's
  right edge, needed its page's gutter for the right-hand probes.
- **The failed refresh's red came from rows not drawn.** Under an `initial`
  error the template renders only the error row, so no row's menu button
  could be found; the arm had not been the cause there.
- **The Retry that held focus could leave under it.** The delete's own
  end-of-window refresh, or the reader's press, removes it, and with the arm
  cleared focus fell to the page; hence the arm kept while Retry is the
  landing.
- **The list's hand-off lands before the notice has opened.** Its render hook
  runs before Material's `afterOpened`, so a listener added at the open alone
  would miss it; hence the look at the active element as it opens.
- **Chrome scrolls a control partly in view to its scroller's nearest edge**,
  under the notice, before `focusin` fires.
- **The desktop table's scroller cannot scroll down.** `overflow-x: auto`
  makes its `overflow-y` compute to `auto`, so a walk by overflow alone
  stops there; hence the nearest ancestor with more to show.
- **The notice wraps.** A long name takes it to two or three lines on a phone,
  116px of room at three; a fixed room left the last row partly under it.
- **A scroll at once would have taken a press's click away.** A mouse press
  or a tap gives focus before its click; scrolled then, the control moves out
  from under the press and the click lands on whatever took its place.
- **A control 1 to 7px above the notice drew its indicator under it**, so the
  band above the notice counts as meeting it.

## Known gaps

### Hand-offs

- **No real key has been held through a hand-off.** Neither the pane nor the
  simulator can hold one; journey 127 read the guard by a synthetic repeat
  with the real keyup held back, diagnostic-grade, and the WebKit repeat on
  the Customize link was not read on a device. The select toggle's guard
  after a run is held by its unit case alone.
- **Upcoming Bills' focus stays outside the helper**, by decision, and the
  lint rule does not see it. After a reminder's tap on the device the row
  was in view with no indicator drawn (D4), and whether its focus landed is
  open.
- **What the lint rule cannot see:** a focus call made through a method, a
  function held in a variable or passed by reference, `el['focus']()`,
  `.focus.call(el)`, a method of another name such as the CDK's
  `FocusMonitor.focusVia`, `afterNextRender` imported under another name or
  called off a namespace, `afterEveryRender` and `afterRenderEffect`; and any
  function declared as `focusWhenRendered` is spared, whatever file it stands
  in.
  *Narrowed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  the other hooks, a namespace call, a computed member, `.call`, a
  reference handed on and `focusVia` are read.*
- **A hand-off made inside an Enter `keydown` lands before that press's
  `keypress`**, which then presses the landing. The review card's editors
  were the instances found (D126-1); no rule finds another.
  *Narrowed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  a `.focus()` written in a `(keydown.enter)` binding with no
  `preventDefault()` fails lint.*
- **Three hand-offs were read and left.** *Calculate totals* only announces,
  and focus falls to the page as the button goes; the recap's landing takes
  no `onlyIfDropped`, so a reader who moved on during its load is pulled
  back; and the totals slot and line, the landing after the totals' Retry,
  carry no role or name, with Retry announcing just before it. None is
  drafted in the audit ledger.
  *Closed by
  [0297](0297-five-landings-0201-and-0253-left.md):
  *Calculate totals* leaves focus on the totals, and on their *Retry* if it
  fails; the recap takes focus only from the document, the page's heading or
  the control the link was followed from; and the totals are a group named
  *Period totals*.*
- **The camera dialog's remove hands focus on after any press**, a WebKit
  tap included: `removeImage` reads no held focus, and its JSDoc still says
  the upload area's remove does the same, which has been false since
  `d8edc799`. ADR 0200 records it beside the upload area's remove.
  *Closed by
  [0297](0297-five-landings-0201-and-0253-left.md):
  it hands focus on only where the dialog's photos held it, and its JSDoc says
  what it does.*
- **The phone header's release for focus a tap or the drawer hands back
  was read only through a mouse click, or not at all**, and
  diagnostic-grade; its hold through a scroll rests on Karma, since in the
  pane it could not be told from a frame not yet run. Whether Chrome's and
  WebKit's `:focus-visible` answer false after a real tap hands focus back
  to the *User menu*, and after the drawer's `cdkTrapFocus` restores it to
  *Toggle sidebar*, a plain `.focus()`, was not driven; nor was the
  Shift+Tab from the page's first control. A tap on a device would read
  both.
- **The tooltip focus opens on the returning header covers its button**,
  placed while the header was still off screen: drafted for filing as
  [F56](../ui-audit/ledger-2026-11.md#f56-the-tooltip-focus-opens-on-the-returning-phone-header-covers-the-button-it-names).
  *Closed by
  [0243](0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md):
  the header's three tooltips are held shut from the moment it leaves
  until its slide back has ended, and the one whose button holds keyboard
  focus is opened then, below its button.*

### The focus indicator

- **Corners were not measured.** The button toggle group and the expansion
  panel clip their overflow with rounded corners, and the clip check reads
  boxes, so a first or last segment's or header's corners may be cut.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  `indicatorCornersCutBy` walks the line's corner arcs against each
  rounded clip, and none is cut.*
- **Three of the audit's controls were not read in a browser since the
  fix:** the sidebar's links, the calendar's cells and a select's options;
  Karma holds each. Journey 127 read a switch, a tab, a menu item, an import
  chip and a panel header, in dark only.
- **Forced colours are read on macOS alone**, by a run CI never makes; the
  FAB and the mini FAB were not read in them.
  *Narrowed by
  [0319](0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md):
  the FAB and the mini FAB are read; the lane is still one Mac's.*
- **A form field's focus outline stays 2px under high contrast**, where every
  other control's is 3px: filed as
  [F9 of the audit ledger](../ui-audit/ledger-2026-11.md#f9-high-contrast-leaves-materials-own-lines-and-surfaces-as-they-were-and-the-dashboards-cards-come-in-two-looks).
- **The sort headers' 1px underline is read from its tokens**, not rendered.

### Pickers and targets

- **The period selector's calendar button names no chosen period.** Focus
  returns to a button named *Select Month* with *Oct 2026* chosen: filed as
  [F36 of the audit ledger](../ui-audit/ledger-2026-11.md#f36-the-period-selectors-calendar-button-names-no-chosen-period).
  *Closed by
  [0223](0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md):
  the button is named for what it opens, *Choose a month or year*, and is
  described by the chip while a period is chosen.*
- **The filters' Custom pickers hang from hidden inputs**, as the period
  selector's did before the audit moved them: filed as
  [F32](../ui-audit/ledger-2026-11.md#f32-the-filters-custom-pickers-hang-from-a-hidden-input).
  *Closed by
  [0242](0242-a-picker-opens-against-the-control-its-menu-hangs-from-on-the-filters-too.md):
  the three inputs lie unseen in Custom's own box, under the rules the
  period selector's two lie under, now one partial of two mixins, so each
  picker opens under Custom, from its left edge where the window has the
  room.*
- **A mouse click on a menu entry is not driven**; the cases and the journey
  open each picker by keys. The trigger's focus origin after Material's
  restore was not read.
- **The pages round the period chip were not hit-tested in a browser.** The
  dashboard, Reports and the household overview could clip the clear's span
  with a container of their own.

### After a delete

- **An edge row's Retry, above or below the rows, pressed with no delete
  being followed, drops focus to the page** while its page loads, read in the
  code. The list's own Retry, in place of the rows, has been followed since
  `87df5e64`.
  *Closed by
  [0297](0297-five-landings-0201-and-0253-left.md):
  focus goes to the row beside that edge while the page loads, and back to
  *Retry* if it fails again. With no row listed it still stands on the page
  until the read lands.*
- **The list's own Retry, in place of the rows, is not described by the
  error beside it.** That error is an alert since `87df5e64`, but the Retry
  focus lands on carries no `aria-describedby`; an edge row's Retry holds the
  error's words in its own text.
  *Closed by
  [0297](0297-five-landings-0201-and-0253-left.md):
  the button in place of the rows points at the sentence beside it with
  `aria-describedby`.*
- **The emulators cannot fail one window page on demand**, so no smoke case
  or browser run drives these landings; the unit cases hold them.

### The Undo notice

- **The room leaves with the notice**, so a page scrolled into it settles
  back, by up to the room's height, as the notice goes: 40px measured for a
  one-line notice, 100px for three. Focus is not lost and the row stays in
  view; keeping the room
  until the next scroll would break the rule that the mark goes with the
  notice.
- **Desktop and tablet pages gain no room.** At the very end of a list the
  last row's 40px menu button can stay about 32px under the notice, worked
  from geometry and not measured.
- **The listener is added once the notice has opened.** With motion on, a
  control that takes focus during the 150 ms enter animation is under the
  notice until the look at the open moves it; journey 127's first try read
  that gap in a throttled pane.
- **A focused element taller than the room above the notice** is moved by its
  whole overlap, so its top can leave the view; a control pinned in place
  under the notice cannot be scrolled clear, and none was found near a phone
  page's foot.
- **Not read on WebKit:** the order of its own scroll into view and
  `focusin`, and Material's animated enter on a device; the device runs read
  the notice above the tab bar, not where focus stood.
- **Two scroller walks stand**, the list's `findScrollParent` and the
  service's `scrollerOf`, which counts only an ancestor with more to show.

*2026-12-31:* both of the notice's two deferrals were taken up. The overlap
off the phone was measured in a window 768px and one 1440px wide: at the end
of a full page the notice covered the last 32px of the last row, as the
geometry said, read with a stand-in row the page's full width in the real
shell and not in a list, and the page now gains its room at every width. The two
scroller walks are one, `scrollerOf` in `src/app/shared/utils/scroller-of.ts`,
with a spec of its own; the notice asks it for an ancestor with more to show
(`withMoreToShow`), and the list, which adopts its scroller before its rows
fill it, does not.
