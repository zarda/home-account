# Layout: how a page, a dialog and a row are laid out

The shell decides where a page stands and how wide it may be. A page adds no
padding and no cap of its own, except the one reading column five pages
share. A dialog takes one of six named sizes and is the window's width on a
phone, and every dialog's actions share one row. A toggle group in a narrow
row tightens by one shared rule, and the bottom bar shares a narrow window by
its words.

Why each rule is the rule, and what was turned down, is in eleven records:
[ADR 0210](ADR/0210-a-destructive-button-takes-the-error-role-mapped-once-in-the-theme.md)
(the destructive colour),
[ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md)
(dialog sizes),
[ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)
(the page frame, the title, the totals and the category manager),
[ADR 0213](ADR/0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)
(toggle rows, the period strip and the bar),
[ADR 0236](ADR/0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md)
(the notice above the bar),
[ADR 0238](ADR/0238-a-page-headers-text-takes-its-rows-free-width-and-its-title-keeps-its-own.md)
(the widths inside the page title),
[ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md)
(the bar's pill as the text grows),
[ADR 0243](ADR/0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md)
(the phone header's off-screen class),
[ADR 0245](ADR/0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md)
(a card's look, and a global rule's weight against Material's),
[ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)
(the period strip's tick) and
[ADR 0250](ADR/0250-a-dialogs-actions-share-one-look-and-one-row.md)
(a dialog's action row). What the app does when content
does not fit is [ui-overflow.md](ui-overflow.md); how a spec measures a
width is [testing.md](testing.md); colour and forced colours are
[accessibility.md](accessibility.md). This document is the part you need
when adding a page, a dialog or a toggle group.

## Breakpoints

The app's breakpoints are in `src/theme/_breakpoints.scss`: `bp.mobile`
under 600px (`max-width: 599.98px`), `bp.tablet` from 600 to 1023.98px,
`bp.desktop` from 1024px. "A phone" in this document is `bp.mobile`.
Tailwind's own `sm`, `md` and `lg` (640, 768 and 1024px) are not the app's
breakpoints; do not lay out a page by them.

A rule that depends on how wide a row is, rather than how wide the window
is, is a container query on that row. A component does not know how wide it
will be laid out: the same group stands in a page, a card and a dialog, and
beside a docked sidebar a 1024px window leaves a page 712px. A container
query also lets a spec measure the rule at a real width, which a phone media
query never fires at in Karma's 756px window.

## The shell's frame

`main-layout.component.scss` lays every signed-in page in `.content-wrapper`
inside the scrolling `.main-container`:

- padding 24px a side, 16px under 600px, each the larger of that and the
  safe-area inset on its side;
- `max-width: 1280px`, centred in what the window leaves beside the docked
  sidebar (256px when it is docked).

That padding is the page's only gutter. **A page's outer wrapper pads
nothing inline and sets no centring margin**, so every page stands at one
left edge and its title with it. Inside the wrapper a page lays out what it
likes; around it, nothing.

Every page fills the shell's 1280px except the five reading pages below.

**Enforced by** `expectStandsAtShellEdge` (`core/services/testing/page-frame.ts`)
in the page's own spec: Settings, About, search history, import history and
`/ai` at `800px`; budgets, the data hub, the household and Smart Import at
`none`. Reports' spec holds its tab card at the shell's edge. Removed
utilities are out of `stylesheet:check`'s record (`.md\:p-6`), so one put
back fails it. Nothing gates a page that has no such case: **a new page's
spec calls `expectStandsAtShellEdge`.** On the emulators the walk in
`app.smoke.spec.ts` holds the first block drawn under the header to the
content wrapper's inner edge on every page it opens, the import wizard
exempt at Karma's 756px, where Material's stepper pads its first card.

## The reading column

Settings, About, search history, import history and `/ai` hold text and
settings a line of which should not run the width of a 1280px column. They
share one reading column, 800px, left-aligned:

```scss
@use 'page';

.my-page {
  @include page.reading-column;
}
```

The mixin (`src/theme/_page.scss`) is `max-width: var(--page-reading-width)`,
and the variable is 800px on `:root` in `src/styles.scss`. It sets no
margin: a centred column would put its title at a different left edge from
the full pages beside it. A new page takes the column only if it is that
kind of page; a page of figures, lists or cards fills the frame.

**Enforced by** the same `expectStandsAtShellEdge(fixture, selector, '800px')`
case in each reading page's spec.

## The page title

A page's title is `app-page-header` (`shared/components/page-header`):
`titleKey`, an optional `subtitleKey`, and slots for a leading control
(`header-leading`, a back button), a suffix to the title
(`header-title-suffix`), more subtitle (`header-subtitle`) and actions
(`header-actions`). The title is the page's `h1`, 24px (`--text-2xl`),
weight 700, in `--text-primary`. Twelve routes use it; a page does not write
its own `h1`.

```html
<app-page-header titleKey="import.title" subtitleKey="import.smartImportDescription" class="block mb-4">
  <button header-leading mat-icon-button (click)="goBack()" [attr.aria-label]="'import.backToTransactions' | translate">
    <mat-icon>arrow_back</mat-icon>
  </button>
</app-page-header>
```

The title row (`.page-header-main`) and the text block in it
(`.page-header-text`) take the free width of the header's row: the whole row
where a page projects no actions, and what a leading control, the actions
and the gaps between them leave where it projects them. Both grow from a
base size of `auto` (`flex: 1 1 auto`), so the row breaks on its content as
it did: actions that fit beside the words stay on the row, and go under
them, at the row's start, when they do not. The text block may be narrower
than its longest word (`min-width: 0`), so a title of one long word widens
neither the block nor what a page projects under it.

The text block is a column whose children start at its start
(`align-items: flex-start`), so **the title, the subtitle and a line a page
projects under them are each as wide as their own words**, and wrap at the
block's width. The `h1` holds the title and its suffix, so its box, and the
focus ring a page shows on arrival
([accessibility.md](accessibility.md#arriving-at-a-page-says-its-name-and-focuses-its-heading)),
ends with the title's last word, or with the count on Transactions, not
with a wider subtitle under it. **A block a page projects under the title
gets the block's width only by asking for it**, with `align-self: stretch`;
one that does not ask is as wide as its content. The household switcher
alone asks, and is as wide as the column under the header up to its own
28rem ([household.md](household.md#several-households-and-the-switcher),
[ADR 0238](ADR/0238-a-page-headers-text-takes-its-rows-free-width-and-its-title-keeps-its-own.md)).
On the dashboard from 600px and on Reports from 768px the page puts
`.header-section`, a flex row from that width, on the header's host, and
the header is an item of it that does not grow, so it may have no free
width to take; no case lays either page's header out.

A Material card with a `mat-card-avatar` has its title's line height set to
`normal` by Material's own rule
(`.mat-mdc-card-avatar ~ .mat-mdc-card-header-text .mat-mdc-card-title`).
`src/styles.scss` sets it back to the card title token for every card, by
the same selector under `.mat-mdc-card`, one class heavier than Material's,
so a title beside an avatar is as tall as a title without one on `/ai`, in
import history and on any page that adds an avatar later
([ADR 0314](ADR/0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)).

**Enforced by** the import wizard's and `/ai`'s specs, which hold the title
to the page header's `h1` in size, weight and colour, the back button ahead
of it and the subtitle under it, and `/ai`'s card titles to a plain card's
28px line height; and, on the emulators, by the walk in `app.smoke.spec.ts`,
which holds every page it opens to one `h1` whose row starts where the
dashboard's does, in the dashboard's size, weight and colour. The widths
are held by `page-header.component.spec.ts`, *PageHeaderComponent, in its
row*: in a 320px and a 688px row the text block as wide as the row, or as
what a leading control and the actions leave of it, the title, the subtitle
and a projected line each as wide as their own words, a projected block
that asks for the width as wide as the row up to its 28rem, and the
header as tall as it was; and in a 320px row a long title wrapping inside
the row, a title of one word the row cannot hold widening nothing, and the
row breaking a pixel either side of where the words, the gap and the
actions fit. `household.component.spec.ts`, *the switcher against its
column, in each language's own words*, holds the switcher to its column in
en, ja and tc.

## Pages that pad inside themselves

Two pages pad inside the frame on purpose, and both are left open
([ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)):

- **Reports' tab strip is the page's card**, painted and clipped, so each tab
  body is padded inside it: `.tab-content` pads 16px on a phone, 24px from
  600px and 32px from 1024px. At 320px a tab body is 248px wide.
- **The import wizard's stepper** keeps the padding Material gives each
  step's content from 600px up. Below 600px it has none: it keeps 5px for
  the focus indicator and takes them back with a `-5px` margin.

## Dialogs

### Sizes

A dialog takes a named size. Each is a CSS variable on `:root` in
`src/styles.scss`, and `core/config/dialog.config.ts` names them:

| Name | From 600px up | On a phone |
|---|---|---|
| `compact` | `min(400px, calc(100vw - 32px))` | `100vw` |
| `standard`, the default | `min(480px, calc(100vw - 32px))` | `100vw` |
| `form` | `min(500px, calc(100vw - 32px))` | `100vw` |
| `roomy` | `min(520px, calc(100vw - 32px))` | `100vw` |
| `wide` | `min(560px, calc(100vw - 32px))` | `100vw` |
| `viewer` | `min(720px, calc(100vw - 32px))` | `100vw` |
| the max width, every dialog | `calc(100vw - 32px)` | `100vw` |

So from 600px up a dialog keeps its cap and at least a 16px gutter each
side, and on a phone it is the window's width, edge to edge, with its
corners' radius kept. The widths are variables because a dialog's options
are strings handed to the overlay pane once, and only a variable can change
under a breakpoint. None is `!important`.

**Under a keyboard a dialog keeps to what shows.** On iOS the keyboard
shrinks and pans the visual viewport and leaves the layout viewport as it
was, so a dialog centred in the layout viewport could go up off the
screen. While a keyboard covers part of the window, `VisualViewportService`
writes `--visual-top` and `--visual-height` on the root, the wrapper that
centres a dialog is laid in that box with its top below `--safe-top`, and
the pane's height cap reads `--visual-height`. With no keyboard up neither
property is set and a dialog is where it was. The cap takes the bottom
inset off only while no height is written, since a keyboard covers the
home indicator's strip, and it has a floor: 120px, or the visible box
under the status bar where that is shorter, so a box too short for the
cap's 24px gives those up before the pane comes to nothing
([ADR 0314](ADR/0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)). The rules and their specs
are in
[ui-overflow.md](ui-overflow.md#g5--screen-sized-boxes-use-dvh-and-inset-by---safe-)
([ADR 0263](ADR/0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md)).

### Opening a dialog at a size

```ts
this.dialog.open(GoalFormComponent, { ...dialogSize('roomy'), data });
```

A dialog of the standard size names none. **A call passes no `width`,
`maxWidth` or `minWidth`.** The max width comes from `provideAppDialogs()`
alone and is always in force. Pick the size whose cap the content needs at
600px and up; on a phone every size is the same.

The options go in the literal at the call. A config held in a constant hides
a width from the guard below, which is why none is kept in one.

**A dialog's content sets no `max-width` of its own.** On a phone the dialog
is the window's width, so a cap inside it leaves the fields short of the
dialog's edge with a blank band beside them. The named size is the only cap.

### Adding a size

Add the name to `DIALOG_SIZES` in `dialog.config.ts`; declare
`--dialog-width-<name>` twice in `src/styles.scss`, as
`min(<cap>px, calc(100vw - 32px))` on `:root` and as `100vw` under
`@include bp.mobile`; and add the name and cap to *the dialog size
variables* in `theme-aliases.spec.ts` and to `dialog.config.spec.ts`'s list,
both of which list the six by hand. Add one only for a cap no existing size
gives.

### Two fields in one row

A dialog's padding, a field sized in rem and a gap in rem all grow with the
account's text size; a phone's window does not. A field that shares a row
with another can then be left too narrow for its resting label, which
Material cuts with an ellipsis. A row of fields in a dialog includes
`stacking` from `src/theme/_amount-row.scss`:

```scss
@use 'amount-row' as ar;

.amount-row {
  @include ar.stacking;
}
```

The row wraps with no row gap. Its first child takes
`flex: 1 1 calc($basis + 32px)`: the basis is in rem, so it grows with the
text, and 32px is Material's own side padding in an outlined field. Every
child after the first keeps its width. Where the first field would get less
than its basis, the row wraps and the field takes the whole line.

`$basis` is the widest resting label in the three languages, in rem at text
size 1, with a few px to spare: 9.5rem (the default) for the budget form's
and the goal form's amount beside the currency, 3.75rem for a checklist
item's name beside its amount and delete button. Measure a new row's label
in the pinned face ([testing.md](testing.md)) and keep at least 6px of
margin, since CI lays text in another face.

### Enforced by

- `npm run lint`: a `no-restricted-syntax` selector in `eslint.config.js`
  refuses a `width`, `maxWidth` or `minWidth` key, bare or quoted, in the
  object literal a `.open(…)` call is given, in app code and in the
  analytics transport. It reads only that literal.
- `npm run lint-guards:check`: `scripts/check-lint-guards.mjs` holds its own
  copy of the selector, checks both blocks resolve it, and self-tests it on
  ten cases (*The call-site guard*, [testing.md](testing.md#the-call-site-guard-for-dialog-widths)).
- `theme-aliases.spec.ts`, *the dialog size variables*: each variable as
  declared, on `:root` and under the phone query, and none `!important`.
- `dialog.config.spec.ts`: the six names, `dialogSize` giving its variable and
  nothing else, a named size replacing the default width but not the max
  width, and a dialog naming none opening at the standard width.
- `budget-form.component.spec.ts` and `goal-form.component.spec.ts`: the
  amount over the currency at the row a 320px window gives, at text sizes 1
  and 1.3, every label whole in en, ja and tc; the two side by side at the
  row a 375px window gives and at the dialog's desktop width; and the goal
  form's item row on one line at 320px and text size 1, stacked at 1.3.
- `dialog-sizes.smoke.spec.ts`, on the emulators: the doors of the finding
  opened from their real pages, each with its named width and the default
  max width, and, with the phone rule laid on the overlay container, each
  pane the window's width.
- `recurring-form-dialog.component.spec.ts`: the form as wide as its
  dialog's content at 560px, with no cap of its own.
- What no spec proves: the variables cascading onto a real pane at a phone
  width. Karma's window is 756px, so the specs read the stylesheet; the
  browser run reads the pane
  ([ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md#known-gaps)).

### The action row

Every dialog's `mat-dialog-actions` takes one shared rule in
`src/styles.scss` ([ADR 0250](ADR/0250-a-dialogs-actions-share-one-look-and-one-row.md)):

```scss
mat-dialog-actions.mat-mdc-dialog-actions {
  padding: 16px 24px;
  gap: 8px;
  border-block-start: 1px solid var(--border-primary);
}

:root mat-dialog-actions.mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base {
  margin: 0;
}
```

The row keeps Material's own placement: the end, or the centre where a
dialog asks for it, as the confirm dialog's `align="center"` does. The
second rule takes away Material's 8px margin between neighbours, which stood
beside the 8px gap. Each selector counts more than the Material rule it
meets (the margin's, (0,4,1), out-ranks Material's (0,3,0) and its
`[dir=rtl]` twin's (0,4,0)), so the row is the same in a spec and in the
app, where the old rule, one class against one class, lost its top line to
Material's transparent one ([ADR 0245](ADR/0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md)). No dialog sets a padding, a gap, a
margin or an `!important` of its own on its row.

**On a phone the row stacks.** At 480px and under, a row of two or more
buttons is a column, each button the row's width, in the order it is read,
with 12px by 16px padding: the way out above, the primary below, so the order
of focus is the order on screen. A row of one button keeps its own width.
The welcome's row, which holds its step count beside its buttons, is left out
by name:

```scss
@media (max-width: 480px) {
  mat-dialog-actions.mat-mdc-dialog-actions:not(.onboarding-actions):has(.mat-mdc-button-base ~ .mat-mdc-button-base) {
    flex-direction: column;
    align-items: stretch;
    padding: 12px 16px;
  }
}
```

Export's buttons no longer stand in a reversed column, and its hint stays
under them at both widths.

**One kind for the way out.** *Cancel* is a stroked button
(`mat-stroked-button`) in every dialog, and so is any other way out that
stands beside a filled primary: the camera's *Retake* and *Cancel*, and the
receipt limit's *Close* beside *Manage receipt images*. A *Close* with no
filled primary beside it stays a text button: the note, the receipt viewer
beside its *Open in new tab* link, the receipt images and Smart Search. The
welcome's *Back* and *Skip* stay text, and its last step holds one filled
primary, *Add a transaction* in the step's body, with *Done* stroked in the
row ([onboarding.md](onboarding.md)).

**A primary button's glyph rides in Material's icon slot.** The transaction
form's *Add* and *Save*, Export's *Export* and feedback's *Send* hold their
`mat-icon` as the button's direct child, before the words, so Material
places it with its own margins and centres it on the words; the glyphs'
margins of their own are gone. While the action runs, the spinner stands
where it stood and no glyph shows.

**The transaction form's row is every form's row.** Its 48px buttons and its
one-to-two split are gone: it takes Material's 40px buttons, each as wide as
its words, at the end, and stacks on a phone like the rest. The classes
`.dialog-actions`, `.cancel-button` and `.submit-button` stay, as the hooks
its specs and a smoke case select.

**Enforced by** a case in each dialog's spec through `dialog-actions.ts`
(`actionRowLook`, `stackedLook`, `readDialogActions`,
[testing.md](testing.md#one-helper-per-job)), read under the app's sheet
order: *gives its actions the shared row, and stacks them on one edge under
the phone rule*, and *its way out is a stroked button beside the filled
primary*, or a text *Close* where it stands alone; `dialog-actions.spec.ts`,
which holds the stack (a link among the buttons), a lone button and the
welcome left out, and the phone rule's selector and weight; the three
primaries' glyphs through `expectGlyphInIconSlot` (`button-glyph.ts`) at
text sizes 1 and 1.3; the welcome's spec, one filled button a step; and the
transaction form's spec, its row the budget form's and the goal form's,
above 480px, under the phone rule and while it saves.

### A confirm breaks a long word, in its title too

The confirm dialog's title and its message both take
`overflow-wrap: anywhere` (`.confirm-title, .confirm-message` in
`confirm-dialog.component.scss`). A title that quotes a name, *Remove
{{name}}?* or *Delete {{name}}?*, breaks one long unbroken word at the
pane's edge, where it used to run past a phone's pane and make the dialog
scroll sideways. `confirm-dialog.component.spec.ts` holds it in a 288px
and a 320px pane with one name of sixty letters
([ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md)).

## A card's corner

Every card draws one corner, `--radius-card`, which is `--radius-lg`,
16px. A `mat-card` takes it from Material's three container-shape tokens,
set once by `mat.card-overrides` in the `html` block of `src/styles.scss`,
so a card's class declares no radius. A `div` a page draws as a card
declares `border-radius: var(--radius-card)`
([ADR 0264](ADR/0264-every-card-draws-one-corner-carried-by-one-token.md)).

What is not a card keeps its own corner: the sign-in card, 24px; a panel
inside a card or a dialog, 12px, the import review's row for one; the
expansion panels of Settings and the category breakdown, 12px, rows of a
list; and a card nested in a card, 12px, which is the stat card inside an
insight card. Reports' cards stand inside the page's tab container, itself
a card, and all draw 16px.

**Enforced by** `src/app/card-shape.spec.ts`, which reads a `mat-card` of
each appearance under the app's sheet order and each component's card
through its compiled stylesheet
([testing.md](testing.md#a-components-stylesheet-is-read-without-rendering-it)).
A new card's class is added to one of that spec's two lists.

## The three totals

`app-financial-summary` (the dashboard and the household overview) is a
container, `container: totals / inline-size`, and lays its three cards in
one column, or three in a row once it is 712px wide
(`@container totals (min-width: 712px)`), never two and one. It answers its
own width rather than the window's, since the same window leaves the strip
different widths with the sidebar docked or not. 712px is what a 1024px
desktop window leaves the strip (1024 less the sidebar's 256px, the shell's
48px of padding and the 8px scrollbar) and what a 768px tablet leaves it:
three 226.7px cards beside two 16px gaps, the narrowest three-up the app
showed before.

**Enforced by** `financial-summary.component.spec.ts`, *the three totals at
the strip's own width (real stat cards)*, at 280, 552, 711, 712, 720 and
1000px, and at 712px and text size 1.3 with every figure inside its card.
`stylesheet:check`'s record no longer holds `grid-cols-1`, `sm:grid-cols-2`
or `lg:grid-cols-3`.

## A transaction row's second line

Line 2 of `app-transaction-row` is a flex line, `.row-strip`, of two boxes:
the strip that scrolls sideways (`.row-category`: the category, the place
and at most three tags) and, for a row with more tags than that, the *+N*
chip (`.tag-overflow`) after it, 6px off. The strip gives up width and the
chip does not, so at rest and wherever the strip is scrolled the chip is in
sight and stands over nothing in it. A maps link too long for the strip is
cut at the strip's own edge, and all that shows of it takes a press. Inside
the strip, pinned to its edge, the chip covered some 30px of the link at
375px.

- Where every chip fits, the *+N* follows the last tag, as it reads.
- The room a projected menu takes (44px) is the line's margin, so the chip
  ends short of the menu.
- The line is as tall as the strip: 24px where it scrolls, its text's line
  where it does not, a maps link in it or not.

**Enforced by** `transaction-row.component.spec.ts`, *beside the +N chip of
a row with more tags than it shows, at 375px*, with a short place and a long
one at text sizes 1 and 1.3, and `overflow-guard.spec.ts`, *keeps the +N tag
indicator, which is what says tags were hidden*.

## The search box on Transactions

The search pill is 40px tall and a press anywhere on it goes to its box. The
box itself (`.search-input`) is 24px or more (`min-block-size`), where its
one line is 21px at text size 1; the pill's 8px of padding above and below
make 40 with it, so the pill is no taller. Held in
`transaction-filters.component.spec.ts`, *stands the search box itself 24px
tall or more, and its pill no taller for it*.

## What a fitted figure is measured against

`appFitText` shrinks a value until it fits, and takes the room it has from
its parent: the parent's content box, less every icon standing beside the
value on its line. An icon counts with its margins and, in a flex parent,
the gap. So a flagged amount in the import review ends inside its cell with
the flag beside it, where it stood up to 20px past the cell.

Only a `mat-icon` that is a direct child of the same parent is counted. Text
beside the value is not, since it can wrap or be fitted itself: a budget's
spent and limit share a line that way. An icon on another line, one placed
out of the flow and one not shown take nothing. An icon that appears beside
a value already fitted, with neither the parent's width nor the value's text
changing, is not seen until one of them does
([ui-overflow.md](ui-overflow.md#using-appfittext)).

**Enforced by** `fit-text.directive.spec.ts`, *appFitText, beside an icon*,
and `transaction-preview-table.overflow.spec.ts`, *ends a flagged amount of
… digits inside its cell, the flag beside it counted*.

## A toggle group in a narrow row

A `mat-button-toggle-group` sizes its segments by their words, with
Material's padding, an icon and a selection tick, and keeps them on one
line. In a narrow row it outgrows the row and cuts its words. A group that
can stand in a row under 420px includes the shared rule, `narrow`, from
`src/theme/_toggle-row.scss`, under a container query on its row:

```scss
@use 'toggle-row' as tr;

.forecast-header {
  container: forecast-horizon / inline-size;
}

@container forecast-horizon (max-width: 420px) {
  .forecast-header .horizon-toggle {
    @include tr.narrow;
  }
}
```

Inside the query, in this order of giving up width:

1. each segment pads 8px a side (`toggle-row.narrow`) and 6px top and
   bottom, sizes by its words (`flex: 1 1 auto`) and keeps a 40px floor; its
   button is at least Material's toggle height (`--mat-button-toggle-height`,
   40px at the app's density) and grows with wrapped words;
2. the icons go, all but the transaction form's doubt flag (`.verify-flag`),
   and so does the selection tick, with the inline space Material keeps for
   it on the checked segment;
3. the words wrap, at spaces first and, for a word with none,
   anywhere (`overflow-wrap: anywhere`), at a line height of 1.2.

The checked segment's words go to weight 600, because with the tick gone
colour alone would say which is checked
([accessibility.md](accessibility.md#active-state-is-never-conveyed-by-colour-alone)).

The mixin is included in the component's own stylesheet, never globally:
its `::ng-deep` rules carry the component's scope, which is what lets them
beat Material's own stylesheet, and a global rule loses that cascade. It
works wherever the row is narrow, a dialog on a wide window included.

It is on six groups. Four take it in a row of 420px or less: Reports'
*Expense* / *Income* pair (`breakdown-type`), the Forecast horizon
(`forecast-horizon`), the goal form's kind (`goal-kind`) and the category
manager's pair (`category-type`). The fifth, the goal contribution's *Add /
Take back* (`goal-direction`), takes it under
`@container goal-direction (max-width: 15rem)`: its dialog is the compact
size, whose row is never wider than 352px, so a 420px bound would hold at
every width and the group would never show its glyphs. The full group
needs 236.5px at text size 1 and 282.5px at Extra large in English (194.5px
and 229.5px in Japanese and Traditional Chinese), and `15rem` is 240px and
312px there, so the narrow group stands on a 320px or a 375px phone at
Extra large, rows of 249.6px and 304.6px, while every row at text size 1
and the 400px dialog at Extra large keep the glyphs and the tick. The
theme
and text-size toggles in Settings keep a copy of their own: their segments
are `flex: 1`, equal, where the mixin's size by their words, and the text
size pads on the block axis only. The transaction form's type toggle has a
rule of its own, under `@container type-row (max-width: 15rem)`: it drops
the tick and the room Material keeps for it, pads its words 8px a side and
sets the checked word at weight 600, and keeps both glyphs, since the doubt
flag stands in the box of the glyph it replaces. `15rem` is 312px at Extra
large, so of the phones the app is held at only a 320px phone at that text
size, whose row is 288px, is under it; there the group needed 303px of
286px once its glyphs grew
([ADR 0266](ADR/0266-an-unsized-glyph-takes-its-size-from-the-root.md)).
The sixth is the recurring form's *Expense* / *Income* pair
(`recurring-type`), under
`@container recurring-type (max-width: calc(10rem + 88px))`. The full group
in English needs 247.5px at text size 1, 270.5px at Large and 294.5px at
Extra large in the pinned face: its words, glyphs and tick grow with the
root and its padding does not, which is why the bound, 248, 272 and 296px,
is a sum. No bound in `rem` alone keeps the words whole and the glyphs in
every row. The row is the window less a root and a half a side, and less
8px where the form scrolls under a scrollbar that takes room. So in English
a 320px phone at Large (256.8 or 264.8px) and at Extra large (249.6 or
257.6px), and a 360px phone at Extra large whose form scrolls (289.6px),
show the narrow group, and every wider row keeps the glyphs and the tick.
Japanese and Traditional Chinese need 221.5px at most, so in those rows
they lose glyphs that would have fitted: the bound is one for all three.

**To adopt it:** name the row a container, include `tr.narrow` under
`@container <name> (max-width: 420px)` on the group, and add a describe that
calls `expectGroupHeldToRow` (`core/services/testing/toggle-row.ts`) at the
row's width in a 320px window, in en, ja and tc, at text sizes 1 and 1.3
([testing.md](testing.md#one-helper-per-job)).

**Enforced by** a describe in each of the first four components' specs,
which lays the row out at its 320px width (248, 216, 272 and 256px; the
kind's row at 249.6px at text size 1.3) in the pinned face and, with each
segment checked in turn, holds the group inside its row, every segment's
words whole, and the checked label at weight 600; by
`goal-contribute-dialog.component.spec.ts`, which lays the contribution's
row at six widths, the 400px dialog's, a 375px phone's and a 320px
phone's at text sizes 1 and 1.3, in en, ja and tc, and holds the full
group, glyphs at one and a half of the root and the tick, in the four
rows wider than `15rem` and the narrow one in the two under it;
and by `focus-indicator.forced-colors.spec.ts`, *a toggle group in a narrow
row, in forced colours*, which holds the band Material draws on a checked
segment once the tick is gone (`npm run test:forced-colors`, local only).
`recurring-form-dialog.component.spec.ts` lays its pair at the nine rows
a 320px, a 360px and a 375px phone leave it over the three text sizes, in
en, ja and tc, and holds the full group in the four wider than its bound
and the narrow one in the five under it.
On the emulators `phone-rows.smoke.spec.ts` lays Reports' pair and the
Forecast horizon in a 280px page and the goal form's kind in a 320px pane,
each label inside its segment whichever segment is checked.

## The period strip

The period selector's group sits in its own sideways scroller
(`.period-toggle-scroller`) and keeps one line: it is a strip, and a strip
scrolls ([ui-overflow.md](ui-overflow.md#g7--a-strip-of-discrete-chips-scrolls-prose-wraps)).
It does not take the mixin. Its own phone rule, under `bp.mobile` in
`period-selector.component.scss`, pads each segment's words 8px a side,
gives each segment a 40px floor and keeps the words on one line. The
button inside a segment takes the same floor: a segment that follows
another draws a 1px border beside its button, and with the floor on the
segment alone that button stood 39px wide
([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)).

**The chosen segment carries Material's tick at every width.** The group no
longer sets `hideSingleSelectionIndicator`, so Material draws its selection
tick in the chosen segment, an 18px box 12px in from the segment's start,
and pads the chosen button's start 30px to make room. The phone rule pads
the label content, a different element, so the two never compete: on a
phone the words of the chosen segment start at 38px, at desktop width at
42px. The chosen segment is 30px wider than it is unchosen, and its
neighbours keep their widths ([ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)).

The row ends at its calendar button, with the month's chip one 8px gap
after it when a custom period is chosen: the hidden picker hosts take no
room in it ([ADR 0284](ADR/0284-five-small-holds.md)).

At 320px the scroller can be 232 to 240px wide at most, and the group, one
segment of it wider by its tick, fits it on one line or scrolls sideways, as
the strip is meant to: English at the largest text size scrolls in the pinned
face. **The
chosen segment is kept in view** by the strip's own scroll:
`keepChosenInView()` sets the scroller's `scrollLeft`, never
`scrollIntoView`, which would move the page too, just far enough that the
chosen segment is whole inside, from a box difference that holds in either
writing direction. It runs after a choice and on arrival, and one
`ResizeObserver` on the scroller, the group and each segment runs it again
after a later change of their boxes: a late face, a rotation, a new text
size, or the tick's room easing in with motion on. With *Custom* chosen, or
a strip that fits, it does nothing.

**Enforced by** `period-selector.overflow.spec.ts`, *the period selector
under the phone rule*: in a 232 and a 240px scroller, in en, ja and tc at 1
and 1.3, the group on one line, each segment at least 40px, and the group
inside its scroller, or, where the face lays the group wider than its
scroller, the scroller taking all its room and the group's end reached by
scrolling. The case chooses between the two by what it measures, not by the
language. *Overflow guard: the period selector*, *makes the chosen segment
wider than its neighbours by its tick, and keeps its words whole*, holds the
tick's 30px and the neighbours' widths; and *the period selector keeps the
chosen segment inside its scroller, under the phone rule* narrows the
scroller until the last period is out of view, then holds it whole inside
after the reader chooses it, on arrival, after the scroller narrows, after a
custom month and with motion on, the page's own scroll unmoved.

## The header on a phone

The app's header (`src/app/shared/layout/header`) is fixed to the top of the
window, 64px tall plus the top inset. Under 600px a downward scroll of the
page past 64px takes it off screen, and an upward scroll, the top of the
page, a navigation or keyboard focus entering it brings it back. From 600px
it never leaves
([ADR 0136](ADR/0136-the-shell-paints-the-status-bar-band-and-the-header-may-leave.md)).

`.main-container`'s `scroll-padding-top` stays at the header's height while
the header is away. An upward scroll of any size brings the header back, and
a landing placed under a smaller padding would end beneath it
([routes.md](routes.md#section),
[ADR 0303](ADR/0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md)).

On each navigation's end the header puts the content's scroller and the
document at their tops, and again once the arrived page has rendered,
unless the page lands the reader itself or the reader has scrolled since
([routes.md](routes.md#an-arrived-page-opens-at-its-top), ADR 0263). The
icon buttons at the toolbar's end stand flush, and `.header-toolbar` holds
each one's touch target to its 40px box, where Material's 48px spans
reached 4px over each neighbour
([ADR 0260](ADR/0260-the-target-probes-read-an-after-by-its-margins-and-five-surfaces-touch-spans-no-longer-overlap.md)).

- **The class that marks it off screen is `scrolled-away`.** The host
  carries it while the header is away (`SCROLLED_AWAY` in
  `header.component.ts`), and under that class the header's own stylesheet
  moves the host up by its own height, `transform: translateY(-100%)`.
- **The name is the header's own, and no utility has it.** The class was
  `hidden`, which is also the name of Tailwind's `display: none` utility in
  the global stylesheet. Angular compiles `:host` to an attribute selector,
  which weighs what one class does, so the utility tied with the host's own
  `display: block` and the sheet that came later won: the built app, which
  links the global sheet first, laid the off-screen header out, and a page
  that links it last, as Karma's does
  ([testing.md](testing.md#the-page-a-spec-starts-on)), took it out of
  layout. The global sheet holds no rule for the new name, so the header is
  laid out off screen whichever sheet comes later.
- **It leaves by a slide, and stays laid out.** The host's
  `transition: transform 0.3s ease-in-out` carries it out and back, 0.01ms
  under reduced motion, and off screen it keeps its box, moved up by its
  own height, so its controls can still take focus.
- **Its tooltips wait for the slide back to end.** The three tooltips, on
  *Toggle sidebar*, *Command Palette* and *Smart Search*, are held shut
  from the moment the header leaves until it rests, since a tooltip opened
  before then is placed where its button stood off screen; the one whose
  button holds keyboard focus then opens below it
  ([accessibility.md](accessibility.md#the-phone-header-comes-back-for-keyboard-focus-and-its-tooltips-wait-for-it-to-rest)).

**Enforced by** `header.component.spec.ts`, *HeaderComponent, keyboard
focus inside the phone header a downward scroll took off screen*: *is
marked off screen by a class of its own, scrolled-away, and never by
hidden, the name of a display utility*; *stays laid out off screen with no
inline style, its display block on a page whose global stylesheet answers
the name hidden with display: none*; and *is moved off screen by a rule of
its own stylesheet, the page's only rule for scrolled-away*
([ADR 0243](ADR/0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md)).
`stylesheet:check` still records `.hidden` among the class selectors
Tailwind's layer ships, and holds no `scrolled-away`.

## The bottom bar

The bar (`bottom-nav.component.scss`) holds four links and *Add*. *Add* is a
48px circle that never shrinks (`flex: none`). The bar is a container,
`container: bottom-bar / inline-size`:

- **From a 380px window up** each link is an equal column (`flex: 1`), at
  most 88px, padded 4px a side.
- **Under a 380px window**, a bar whose content box is under 364px
  (`@container bottom-bar (max-width: 363.98px)`; the bar pads 8px a side),
  each link takes its width from its words (`flex: 0 1 auto`), may shrink
  below them, has no cap, and pads 2px a side. The links share the width by
  their words and shrink together, and `appFitText` fits each label, down
  to its 12px floor.

A label too long for the bar even then takes a shorter word, not a wrap
([ui-overflow.md](ui-overflow.md#using-appfittext)).

**A link's pill grows taller with the text, and no wider.** A link is a
column of the pill its glyph stands in (`.icon-pill`), a 2px gap and its
label, 52px tall in a bar of 64px. The pill is 48px wide and `1.625rem`
tall round a glyph of `1.375rem`: 48 by 26px round a 22px glyph at the
default text size, and 48 by 33.8px round a 28.6px glyph at Extra large,
where a pill of 26px would have been outgrown. The link and the bar do not
grow, and across the bar nothing changes: in a 320px window four pills of
48px, their links' 4px of padding each, *Add* at 48px and the bar's 16px
come to 272px at both sizes. Read in Karma with Verdana pinned, at Extra
large a ja or tc link is full: the pill, the gap and the 15.6px label take
51.39px of its 52px, with 0.3px to spare above and as much below; in en the
label is fitted to 12.0 to 12.14px and 2.0 to 2.1px stand above and below.
A taller pill or label line would not overflow the link: the link is a flex
column, which flattens the pill, so the cases pin the pill's height
([ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md);
[accessibility.md](accessibility.md#font-size-is-a-variable-not-a-class)).

**Enforced by** `bottom-nav.overflow.spec.ts`, *at the narrowest bar the
decision promises to hold*: in en, ja and tc at text size 1.3, in the
narrowest bar the labels allow (worked out from the labels in the pinned
face, never under 320px), *Add* 48 by 48 and round, every label on one line
at 12px or more inside its link, no sideways scroll, and a second fit
changing nothing; *Add* 48 by 48 at 280, 300 and 320px; and four equal links
at 390px in ja and tc. Six more cases of that describe hold the pill, in
en, ja and tc at text size 1 and 1.3 in a 320 by 64px bar: the bar 64px
tall, each pill 48px wide and 26 or 33.8px tall with its 22 or 28.6px glyph
whole in its middle, each link's pill and label inside its 52px box, and
four pills and *Add* inside the bar. The bar at a true 320px in PT Sans is
the browser run's to read.

### The notice above the bar

While the shell shows the bar it marks the page `bottom-nav-shown`, and a
notice (Material's snack bar, the *Undo* after a delete among them) stands
8px above the bar: `src/styles.scss` lifts its container by the bar's 64px,
the safe-area inset and 8px. Three rules there keep the notice inside the
window
([ADR 0236](ADR/0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md)):

- **A cap.** The container is at most the window less Material's two 8px
  margins, `max-width: calc(100vw - 16px)`, in every window and both of
  Material's layouts.
- **A floor that gives way.** Off Material's handset layout the surface
  keeps Material's 344px, or the cap where the cap is less,
  `min-width: min(344px, calc(100vw - 16px))`. So the floor only moves in a
  window under 360px: at 360px and above a notice is as wide as it was.
- **A long word breaks.** The label takes `overflow-wrap: anywhere`, so a
  description that is one long word, a URL, breaks at a line's end and
  leaves the action its room.

In a 320px window, in a spec's pinned face, a notice that names a long URL
stands from 8 to 312px on four lines, 108px tall, with *Undo* from 240 to
304px; a short notice is one line, 48px tall, between the same edges. In a
window 340px wide that Material does not mark as a handset's a short notice
stands from 8 to 332px, and in one 568px wide and 320px tall, a phone on
its side, it is 344px wide in the window's middle.

The longest notices are an offline drain's. In a browser at 320 by 700 and text
size 1.3, out of view, one of two sentences with *View* was 80px tall in en and
tc and 106px in ja, one that also said a receipt failed 158px and 236px, and
one of eight sentences, raised by hand, 340 to 350px with its label scrolling
in en and ja; each stood from 8 to 312px and ended 8px above the bar. One that
says two photos were past the image limit was 184px tall in en, 210px in ja and
106px in tc; with a doubted row and *View* 210, 236 and 158px; and with a
refused receipt too 288px in en, between the same edges. On `/transactions` in that
window, with rows being selected and the page at its top, such a notice covers
most of the selection bar's buttons until it leaves or the page scrolls: that
bar sticks to the top of the page as it scrolls and is not fixed at its foot,
so nothing lifts a notice over it
([ADR 0322](ADR/0322-one-notice-says-what-a-drain-did-and-view-opens-the-first-row-it-doubted.md)).

**A tap under the notice's pane reaches the bar wherever the bar shows.**
The lift is a margin inside the notice's overlay pane, so the pane reaches
down over the bar: over all of it on a portrait phone, where Material makes
the pane the window's width, and over its middle items in a window wider
than it is tall. The pane that holds a notice takes no pointer events while
the page is marked
`bottom-nav-shown`
(`body.bottom-nav-shown .cdk-overlay-pane:has(> .mat-mdc-snack-bar-container)`),
and the notice's container takes them back, so *Undo* still presses. The
rule follows the shell's own mark and not Material's handset class, which
Material sets only on a portrait phone: the shell shows the bar under 600px
in either orientation. Off the phone, where no bar shows, the pane takes
taps as it did.

**Over an open dialog a notice stands clear of the dialog's action row.**
A dialog at its panel's cap ends in its action row near the window's foot,
and on a phone the lift above the bar put a notice on a form's *Cancel* and
submit. `NotificationService.standClearOfActions` looks at each notice
raised while a dialog is open, and at the notice raised last as a dialog
opens over it: where its own place would overlap the
topmost open dialog's `mat-dialog-actions`, or end less than 8px above it,
the notice's bottom margin is written so that it ends 8px above the row, it
carries `notice-clear-of-actions`, by which its pane lets a press through
to the row, and it follows the row as the dialog or the notice changes
size. An opening dialog is drawn at four fifths of its size and grown by a
transform, which no size observer hears end, so the row is read where it
will stand once the dialog has opened, at any frame of the opening and with
motion reduced alike. Each look takes the margin and the content's padding off
and reads the boxes back in the same task, so it switches the transitions of
the notice and of the dialog's content off while it measures: reduced motion
gives every property a 0.01ms transition, under which the old margin was read
back, and a lifted notice fell onto the row as the window changed height. A dialog already closing lifts nothing, and the notice goes back to
its place as the dialog closes. A notice already up when the dialog opens is
also stacked over it, whether or not it has to move, since it would stand
hidden behind the dialog. Under a dialog that shows no `mat-dialog-actions`,
or a row and no `mat-dialog-content` (no dialog of the app is so built), it
stays underneath, in its own place, until the dialog closes or shows both.
While a notice is lifted, the dialog's `mat-dialog-content` is padded at its
end by the notice's height and 16px, whether or not it scrolled before: the
dialog grows by that toward its panel's cap, past which its content scrolls,
and it shrinks back as the notice goes or the dialog starts to close. The
padding is added to the content's own and written inline with
`!important`, since the transaction form's stylesheet pads its content with
`!important` over Material's. The content carries the same length as `scroll-padding-bottom`. **Enforced
by** `notification.service.spec.ts`, *NotificationService: a notice raised
over an open dialog's action row*. Its cases *with motion reduced* put back
the 0.01ms transition the test page takes away, and make the window shorter
and taller.

**Enforced by** `main-layout.component.spec.ts`, *MainLayoutComponent, its
real bottom nav under a notice on a phone*: a tap on each of the bar's tabs
and on *Add* reaching the bar under a notice, on a portrait phone and in a
window under 600px that is wider than it is tall, with *Undo* still taking
its own; a long-URL notice and its *Undo* inside a 320px window, and a
short one as it stood; the cap and the floor as the stylesheet declares
them; and both read in a window of their own width, 320, 340, 360 and
568px, which Karma's window cannot give a `vw`
([testing.md](testing.md#a-rule-in-vw-is-read-in-a-window-of-its-own)).
What the notice does for a keyboard is
[accessibility.md](accessibility.md#nothing-focused-stays-under-the-undo-notice).

## "A 320px window" in a spec

`.main-container` scrolls, and the app styles its scrollbar 8px wide. So in
a 320px window whose page scrolls, the shell's content is 280px (320 less
the scrollbar less two 16px gutters); a phone with overlay scrollbars gets
288px. **A spec holds at the narrower, 280px.** From there:

| Row | Width at 320px |
|---|---|
| the shell's content | 280px |
| a Settings panel's body, and the category manager in it | 256px |
| Reports' tab body, and its *Expense* / *Income* pair | 248px |
| the Forecast tab's header | 216px |
| the period strip's scroller | 232px at most (240px beside an overlay scrollbar) |
| a dialog | 320px, the window, with no scrollbar of the page's |
| the goal form's kind row, in a dialog padded 24px a side | 272px |
| a form's row in a dialog whose content scrolls | 264px |
| the same rows at text size 1.3, the padding being in rem | about 250px |

The Forecast's header is 216px in the spec, in the smoke and in the app. It
was 2px narrower in a spec while the shared `.elevation-card` class gave its
card a 1px border that tied Material's `border-width: 0`, and so drew in a
spec's page and never in the app; the class is gone, and a card draws no
border in either sheet order ([ADR 0245](ADR/0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md),
[testing.md](testing.md#a-global-rule-that-ties-a-material-rule)).

A new case states its row's arithmetic in its describe's title, as the
existing ones do, and hosts the row at that width: Karma's window is 756px,
so a phone media query never fires and a width is set on a host
([testing.md](testing.md#karmas-window-is-756-px)).
