# 243. The phone header's off-screen class is its own, and its tooltips wait for it to come to rest

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #620, #619

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../layout.md](../layout.md), [../testing.md](../testing.md),
[../performance.md](../performance.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

On a phone a downward scroll takes the app's header off screen, and
keyboard focus that enters it brings it back. Two faults stood in that.
The host class that marks the header off screen was `hidden`, which is
also the name of the global stylesheet's `display: none` utility, and
only the order in which the built app links its stylesheets kept the
header laid out. The class is now `scrolled-away`, a name no utility has,
and the header's spec lays nothing out inline. And the tooltip Material
opens on the button keyboard focus lands on was placed where that button
stood off screen, so once the header was back it lay over the button and
took its taps. The header's three tooltips, on *Toggle sidebar*, *Command
Palette* and *Smart Search*, are now held shut from the moment the header
leaves until its slide back has ended, and the one whose button holds
keyboard focus is opened then, below its button, through Material's
public `show()`. A header that never left shows its tooltips as it did.
The findings are drafts
[F57](../ui-audit/ledger-2026-11.md#f57-the-phone-headers-hidden-class-shares-a-tailwind-utilitys-name)
and
[F56](../ui-audit/ledger-2026-11.md#f56-the-tooltip-focus-opens-on-the-returning-phone-header-covers-the-button-it-names)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
and two rows of tracker #622.

Closes a gap of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md),
*The tooltip focus opens on the returning header covers its button*,
under its *Hand-offs*.

Keeps the return of 0201, which its second browser run recorded
(`ead03a14`, `3327cce7`, `ef8f7e73`, `366366a5`): focus entering the
header brings it back, a scroll leaves it there while a control inside it
holds focus that matches `:focus-visible`, and focus a tap hands back
does not hold it. `computeVisibility` asks what it asked, through a
method the tooltips now share.

Follows
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md),
whose second browser run met the class's clash while that return was
being built, and drafted it as F57. Its gate, `stylesheet:check`, records
`.hidden` among the 124 class selectors Tailwind's layer ships. That
list is not changed, and holds no `scrolled-away`.

Keeps the leaving of
[0136](0136-the-shell-paints-the-status-bar-band-and-the-header-may-leave.md):
the header still leaves whole, by the same transform over the same 0.3s,
and the band the shell paints stays. What marks the header off screen has
a new name and nothing else.

## Context

`HeaderComponent` (`src/app/shared/layout/header`) is fixed to the top of
the window, 64px tall plus the top inset. On a phone, under 600px
(`APP_BREAKPOINTS.mobile`), a downward scroll of the page past 64px sets
its `isVisible` to false, and the host takes a class under which its
stylesheet moves it up by its own height, with
`transition: transform 0.3s ease-in-out`. An upward scroll, the top of
the page, a navigation or, since 0201, focus entering the header
(`showForFocus`, on the host's `focusin`) sets `isVisible` back. From
600px the header never leaves.

#620 and #619 each reported a fault of that header while it is away or on
its way back. Both were met on 2026-11-28, while 0201's return was being
built and read.

### The off-screen class was the name of a display utility (#620)

The host carried `@HostBinding('class.hidden')`, and its stylesheet read
`&.hidden { transform: translateY(-100%); }` under a `:host` that sets
`display: block`. `hidden` is also a Tailwind utility. Tailwind 3.4
builds `.hidden { display: none }` into the global stylesheet, since the
word stands in the sources it scans, and the built sheet holds
`.hidden{display:none}`.

The two rules weighed the same. Angular compiles `:host` to an attribute
selector, `[_nghost-…]`, which weighs what one class does. So
`display: block` and `display: none` tied on the off-screen host, and the
sheet that came later won:

- **The build links the global sheet in the head of `index.html`**,
  before the styles Angular adds for a component as it renders. The
  header's own rule came later, and the off-screen header stayed laid
  out, moved up by its own height. That is what the app showed.
- **Karma links the global sheet in the body**, after the component's
  `<style>` in the head. `.hidden` came later, and the off-screen header
  was not laid out at all. #620 gives the page's sheets in order as read
  on 2026-11-28,
  `["0:STYLE:HEAD:header-host", "10:LINK:BODY:tailwind-hidden"]`, with
  the host's computed `display` `none`.

These are the two orders
[0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)
recorded on the sign-in card, where a utility on a card's title won in
every spec and lost in the app.

The header's spec hid the clash. An element under `display: none` takes
no focus, so the four cases that focus the off-screen header (`3327cce7`,
`366366a5`) could not have run in Karma's page as it was. Their
`beforeEach` called `layOutAsTheAppDoes`, which set the host's
`style.display` to `block` inline, and its JSDoc gave the two orders as
the reason.

Read in Karma for this record, with that helper taken away and the class
still `hidden`:

- **The utility is in the spec's page.** A `div` appended with the class
  `hidden` computed `display: none`. The Karma target's styles are
  `src/styles.scss` and the test page's own sheet, so a spec's page links
  the global sheet whole.
- **The off-screen host was not laid out.** With no inline style it
  computed `display: none`:
  `the off-screen host's computed display: Expected 'none' to be 'block'.`
- **Focus could not enter it.** Each of the four focus cases failed at
  its first step,
  `focus took: Expected <body>...</body> to be <button … menu-button …>`.

So nothing was wrong in the app as built, and all that kept it right was
an order no file states. Wherever the global sheet came after the
component's, a header a scroll had taken away was out of layout: it did
not slide, and focus could not enter it.

### A tooltip opened on the returning header was placed where its button had been (#619)

*Toggle sidebar*, *Command Palette* and *Smart Search* each carry a
`matTooltip` that repeats the button's name. Material 22.2.7, read in
`node_modules/@angular/material/fesm2022/_tooltip-chunk.mjs` and in the
CDK's overlay:

- **Keyboard focus opens a tooltip.** The tooltip watches its button
  through the CDK's focus monitor, and for the origin `keyboard` it calls
  `this._ngZone.run(() => this.show())`.
- **`show()` attaches the overlay, and the overlay is placed after the
  next render**, against the button's box as it then stands, and kept
  8px inside the window.
- **It is placed again on a scroll or a resize.** The header's slide is
  a transform, which is neither, so nothing places the tooltip a second
  time.
- **A tooltip's panel takes pointer presses.** The app sets no
  `MAT_TOOLTIP_DEFAULT_OPTIONS`.

So a Tab into the header while it was away opened a tooltip against a
button that stood above the window. The overlay pushed the tooltip
inside its 8px margin, at the top of the window, and there it stayed
while the header slid back under it.

#619 read it in the shell on 2026-11-28, signed in on the emulators'
seed, in English, in
[journey 132](../e2e.md#132-the-whole-app-walked-again). At 375px the
pane of *Toggle sidebar*'s tooltip read
`top: 8px; left: 8px; transform: translateY(8px);`, its surface stood at
8, 16.5, 96.19 by 24, the button, back on screen, at 16, 11.5, 40 by 40,
and `document.elementFromPoint` at the button's centre answered the
tooltip's surface. At 320px the hit test answered the tooltip again, and
at 375px in dark *Command Palette*'s tooltip lay over its button too.
The tooltip had been placed with the button at y −52.5. The issue marked
those readings diagnostic-grade: the browser pane was not on screen and
drew no frames of its own.

Read in Karma for this record, by the cases it adds, against the
component as it stood at `fc02eb9b`: for each of the three buttons the
tooltip's surface stood at y 16 to 40, over a button at y 11.5 to 51.5,
and the element at the button's centre was the tooltip's surface.

- `the tooltips open, the slide held half-way: Expected $.length = 1 to equal 0. Unexpected $[0] = 'common.toggleSidebar' in array.`
- `the tooltip's top against its button's foot at 51.5: Expected 16 to be greater than or equal 51.5.`
- `the element at the button's centre is the button or its content, and it is mat-mdc-tooltip-surface mdc-tooltip__surface: Expected false to be true.`

So the fault is no artefact of a pane that drew no frames. It stands in
a headless Chrome whose slide runs, and ends when the case ends it.

**It read the same with the host's transition off.** The case that sets
`transition: none` on the host failed on the same line,
`Expected 16 to be greater than or equal 51.5.` So the tooltip was not
placed part-way through a slide that a shorter slide would have outrun.
It was placed with the header fully away, before the class had left the
host. Why is a reading of the code, not a trace: the focus monitor hears
`focus`, which comes before the host's `focusin`, and Material's
`ngZone.run(() => this.show())` renders as it returns, so the overlay is
placed by a render in which the header has not yet been asked back.

### Why no case saw either

The inline `display` made the spec's page agree with the app, and no
case read the host's `display` without it. The four focus cases read the
host's class and where focus stood. None looked for a tooltip, let the
slide end, or asked what stands at a button's centre.

## Decision

#620 is fixed as it proposed. #619 offered two fixes, placing an open
tooltip again once the slide has ended, or showing none until the header
is back. This is the second, with the focused button's tooltip then
shown, so that keyboard focus on a returning header ends with the
tooltip it would have had on a header at rest.

### The class is `scrolled-away`, a name no utility has

`header.component.ts`:

```ts
/**
 * The host class of a header a downward scroll took off screen, by which the stylesheet moves it there.
 * It is the header's own word: `hidden` is also the global stylesheet's display utility, which would take
 * the header out of layout wherever that sheet comes after this component's.
 */
const SCROLLED_AWAY = 'scrolled-away';
```

```ts
  @HostBinding(`class.${SCROLLED_AWAY}`)
  get isHidden(): boolean {
    return !this.isVisible();
  }
```

`header.component.scss`, under `:host`, whose `display: block` and
`transition: transform 0.3s ease-in-out` are as they were:

```scss
  &.scrolled-away {
    transform: translateY(-100%);
  }
```

- **The name says what happened to the header, and no utility has it.**
  The global sheet of a production build of this change holds no
  `scrolled-away`, and still holds `.hidden{display:none}`. The build
  compiles the rule to
  `.scrolled-away[_nghost-%COMP%]{transform:translateY(-100%)}`.
- **Nothing now contests the host's `display`.** The global sheet holds
  no rule for the class, so the header is laid out off screen whichever
  sheet comes later.
- **The name is written once.** `SCROLLED_AWAY` is read by the binding
  and by `comingBack()`, below, and its JSDoc holds the reason, where
  [0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md)
  has a reason go. At `555c208b` the binding held the literal; `28d304da`
  made it a constant when the second reader came.
- **The getter keeps its name, `isHidden`.** Its readers are the binding
  and the case *isHidden reflects the inverse of visibility*, which is
  not changed.
- **The spec's workaround is gone.** `layOutAsTheAppDoes` and its JSDoc
  are deleted, with its call (`fc02eb9b`). `shown()` reads the new class,
  and the four focus cases run on a host with no inline style.

### The three tooltips are held from the moment the header leaves until it rests

`header.component.html`, on *Toggle sidebar*:

```html
    #sidebarTooltip="matTooltip"
    [matTooltip]="'common.toggleSidebar' | translate"
    [matTooltipDisabled]="tooltipsHeld()"
```

and the same three lines on *Command Palette* (`#paletteTooltip`,
`'palette.title'`) and on *Smart Search* (`#searchTooltip`,
`'aiSearch.title'`). The middle line stood; the reference and the
disabling are new. The palette's button keeps its
`#paletteButton="matButton"`.

`header.component.ts`:

```ts
  private tooltips = viewChildren<MatTooltip>('sidebarTooltip, paletteTooltip, searchTooltip');
```

```ts
  private tooltipButtons = viewChildren('sidebarTooltip, paletteTooltip, searchTooltip', { read: ElementRef<HTMLElement> });
```

```ts
  private atRest = linkedSignal<boolean, boolean>({
    source: () => this.isVisible(),
    computation: (visible, previous) => visible && previous === undefined,
  });
```

```ts
  tooltipsHeld = computed(() => !this.atRest());
```

- **Each tooltip is reached by a template reference, since the directive
  keeps its element to itself.** `MatTooltip` declares its `ElementRef`
  private, so a tooltip cannot say which button it stands on. The same
  three references are read twice: as the tooltip, and with
  `{ read: ElementRef }` as its button. The two lists are in the
  template's order, one for one.
- **`atRest` is a `linkedSignal` on `isVisible`**, in the shape
  `avatarFailed` has in the same file. It is true for a header first
  read on screen, false from any change of `isVisible`, whether the
  header left or is on its way back, and true again only when `rest()`
  says so. Because it follows the signal, every writer of visibility is
  covered: the scroll's frame, `showForFocus`, a `NavigationEnd` and a
  spec's direct write. There is no flag for "waiting to rest" that a
  path could leave set: the event and the effect below each read the
  state again when they run.
- **A header first read off screen is held too.** With no previous value
  the computation answers `visible`.
- **What disabling does to a tooltip that is already open**, as read in
  Material 22.2.7. The `disabled` setter calls `this.hide(0)` when it
  turns true:

  ```js
        if (isDisabled) {
          this.hide(0);
        } else {
          this._setupPointerEnterEventsIfNeeded();
        }
  ```

  An open tooltip is hidden on a 0ms timer and, once its 75ms hide
  animation has run, or at once where animations are off, detached. One
  still waiting on its show timer has that timer cancelled and is
  detached at once. So a tooltip open when a scroll takes the header
  away goes with it. Turning the input false only arms the pointer
  listeners again, and opens nothing by itself.
- **Nothing a screen reader hears moves.** The setter also syncs the
  tooltip's ARIA description both ways. The CDK adds no description
  where a tooltip's message equals its host's `aria-label`, and each of
  the three buttons carries one key as both.
- **A disabled tooltip's button carries `mat-mdc-tooltip-disabled`.** No
  stylesheet of Material's or of the app's styles that class. The cases
  read the held state from it.

### The header is at rest when its own slide ends, or at once when nothing slides

```ts
  private slideEnded = (event: TransitionEvent): void => {
    if (event.target !== this.host.nativeElement || event.propertyName !== 'transform') return;
    if (this.comingBack()) {
      this.ngZone.run(() => this.rest());
    }
  };
```

In the constructor:

```ts
    afterRenderEffect({
      read: () => {
        if (this.comingBack() && !this.sliding()) {
          untracked(() => this.rest());
        }
      },
    });
    this.ngZone.runOutsideAngular(() => this.host.nativeElement.addEventListener('transitionend', this.slideEnded));
```

```ts
  private comingBack(): boolean {
    return this.isVisible() && !this.atRest() && !this.host.nativeElement.classList.contains(SCROLLED_AWAY);
  }
```

```ts
  private sliding(): boolean {
    return this.host.nativeElement
      .getAnimations()
      .some(animation => animation instanceof CSSTransition && animation.transitionProperty === 'transform');
  }
```

and `ngOnDestroy` takes the listener off:

```ts
    this.host.nativeElement.removeEventListener('transitionend', this.slideEnded);
```

- **By the event: the host's own `transitionend` for `transform`.** The
  target must be the host, because a button's ripple and its state layer
  end transitions of their own and `transitionend` bubbles through the
  host. The property must be `transform`. And the header must be coming
  back, because the slide that takes it away ends on the same element
  for the same property.
- **The listener is added by hand, outside the zone**, and taken off in
  `ngOnDestroy`, as the scroll listener beside it is. The zone is entered
  only to rest.
- **At once, where nothing slides.** `afterRenderEffect` runs its `read`
  after a render that follows a change of `isVisible` or of `atRest`.
  When the header is coming back and the host's `getAnimations()` holds
  no transition on `transform`, it rests there. A host whose transition
  is off, or one no render ever moved, slides nowhere, and no
  `transitionend` will come for it.
- **Any transition the host still holds on `transform` counts as
  sliding**, whatever its play state. A finished one is no longer
  listed, and a paused one has not ended.
- **`comingBack()` reads the class from the host, not `isVisible`
  alone.** The header is coming back when it has been asked for, is not
  yet at rest, and a render has taken `scrolled-away` off the host. The
  third test is there because the app coalesces the change detection an
  event starts (`provideZoneChangeDetection({ eventCoalescing: true })`
  in `app.config.ts`), so the render that takes the class off comes
  after the `focusin` that set `isVisible`. The slide that took the
  header away can end in between: on the host, for `transform`, with
  `isVisible` already true. Without the class read that event would
  bring to rest a header still off screen, and open the tooltip there.
- **Reduced motion still ends with the event.** `src/styles.scss` sets
  `transition-duration: 0.01ms !important` under
  `prefers-reduced-motion: reduce` and under `.reduced-motion *`, the
  class `AccessibilityService` puts on the root
  ([0070](0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md)).
  Read in Karma under the class: the host's computed duration is
  `1e-05s`; right after focus `getAnimations()` lists the transition,
  running; and the host then fires `transitionrun` and `transitionend`,
  with an `elapsedTime` of 0.00001. Were a browser to start no
  transition that short, the header would rest at once by the effect.

### The tooltip of the control that holds keyboard focus is then shown, through `show()`

```ts
  private keyboardFocus(): Element | null {
    const active = document.activeElement;
    return active !== null && this.host.nativeElement.contains(active) && active.matches(':focus-visible') ? active : null;
  }
```

```ts
  private rest(): void {
    this.atRest.set(true);
    afterNextRender(() => this.showFocusedTooltip(), { injector: this.injector });
  }
```

```ts
  private showFocusedTooltip(): void {
    if (!this.atRest()) return;
    const focused = this.keyboardFocus();
    this.tooltipButtons().forEach((button, index) => {
      if (button.nativeElement === focused) {
        this.ngZone.run(() => this.tooltips()[index].show());
      }
    });
  }
```

- **The show waits for a render, because a disabled tooltip's `show()`
  returns at once.** Material 22.2.7:

  ```js
    show(delay = this.showDelay, origin) {
      if (this.disabled || !this.message || this._isTooltipVisible()) {
  ```

  `rest()` lets the three tooltips go by a signal, and change detection
  has to carry `[matTooltipDisabled]="false"` to them before any can
  open. `afterNextRender`, with the component's injector, runs once it
  has.
- **It runs inside the zone, as Material's own focus path does.** A
  render hook runs outside the zone, and Material opens a tooltip for
  keyboard focus inside `this._ngZone.run`.
- **It asks again whether the header is at rest.** The header can leave
  between the rest and the render. A disabled tooltip's `show()` would
  do nothing there besides.
- **Whose tooltip: the button that matches `:focus-visible`.**
  `keyboardFocus()` is the test `computeVisibility` already made inline
  to hold the header on screen, now one method for both. Focus a tap
  handed to a control shows no indicator, holds no header and opens no
  tooltip.
- **Where no tooltipped button holds keyboard focus, nothing opens.**
  The *User menu*'s button has no tooltip. A header an upward scroll
  brought back has its three tooltips let go and none shown.
- **Public API only.** `MatTooltip.show()` and the `matTooltipDisabled`
  input are both public. No underscore field of Material's is read or
  written.

### Where it is held

The eighteen unit cases are in
`src/app/shared/layout/header/header.component.spec.ts`.

**The class, three cases** (`fc02eb9b`), in the describe
*HeaderComponent, keyboard focus inside the phone header a downward
scroll took off screen*, whose `beforeEach` scrolls a phone's page to
200 and holds that the header has left:

1. *is marked off screen by a class of its own, scrolled-away, and never
   by hidden, the name of a display utility*. Off screen the host
   carries `scrolled-away` and not `hidden`; once focus has brought it
   back it carries neither.
2. *stays laid out off screen with no inline style, its display block on
   a page whose global stylesheet answers the name hidden with display:
   none*. A `div` with the class `hidden` computes `display: none`, so
   the utility is in the page; the host has no `style` attribute; and
   its computed `display` is `block`.
3. *is moved off screen by a rule of its own stylesheet, the page's only
   rule for scrolled-away*. Through `styleRules`
   ([testing.md](../testing.md#one-helper-per-job)): at least one rule
   names the class, and every rule that does is
   `.scrolled-away[_nghost-…]`.

**Red first.** With the three written, the helper gone and the component
as it stood, 7 of 50 failed: the three, and the four focus cases.

- `scrolled-away, off screen: Expected false to be true.` and
  `hidden, off screen: Expected true to be false.`
- `the off-screen host's computed display: Expected 'none' to be 'block'.`
- `rules that name scrolled-away: Expected 0 to be greater than 0.`
- `focus took: Expected <body>...</body> to be <button … menu-button …>`
  and
  `the focus indicator shows, as after a key press: Expected false to be true.`

With the class renamed the file ran 50 of 50. At the `fix:` commit's own
state, the older cases with `shown()` on the new class, the header's
spec, `header.overflow.spec.ts` and `main-layout.component.spec.ts` ran
106 of 106.

**The tooltips, fifteen cases** (`5b72a501`).

Ten are in a describe nested in that one, *and the tooltip of the
control focus lands on*. Its `beforeEach` turns
`fixture.autoDetectChanges()` on, so the binding is carried and the
render hooks run by the fixture's own change detection, as in the app,
and a missing return to the zone would show. It then ends the slide away
and holds the header's foot at or above the window's top. Focus is
placed as the block's older cases place it, through
`FocusMonitor.focusVia(…, 'keyboard')`, with `:focus-visible` asserted.
The slide is not raced. `holdSlideHalfWay` pauses the host's one
`CSSTransition` on `transform` at half its duration, through the Web
Animations API, and holds that the header's top is above the window's
top and its foot below it. `endSlide` finishes every transition with
`settleAnimations` and gives four frames; Chrome then sends the real
`transitionend`.

1. *keeps the tooltip of Toggle sidebar shut while the header slides
   back, and opens it below its button once the slide has ended, the
   button answering a hit test at its centre*
2. the same title for *Command Palette*
3. the same title for *Smart Search*
4. *opens the tooltip below its button with no slide to wait for when
   the host's transition is off, and no transitionend comes*. The host
   takes an inline `transition: none`, and a listener counts no
   `transitionend`.
5. *opens the tooltip below its button under the app's reduced-motion
   class, whose 0.01ms slide still comes to rest*
6. *stays shut for a dispatched transitionend that is not the header's
   own slide: one from inside the header, for transform or for opacity,
   or the host's for another property, while the header is away and
   while it slides back*. The button's for `transform`, its ripple
   surface's for `opacity` and the host's for `opacity`; then the real
   end opens the tooltip, so the case is not empty.
7. *stays shut when the header leaves again before its slide back has
   ended, through the end of the slide that takes it away*. The host's
   own real `transitionend` is counted: one, for `transform`, with the
   header away.
8. *stays shut when the slide that took the header away ends, by a
   dispatched transitionend, after focus has asked for the header back
   and before the render that brings it back, as when the app coalesces
   the change detection an event starts*. Change detection is by hand
   for the first half; then the slide back, and the tooltip below its
   button.
9. *stops listening for the end of a slide once it is destroyed*
10. *opens no tooltip once the header rests for focus a tap handed to a
    control, which shows no indicator (pin)*

In cases 1 to 3 no tooltip is open and all three are disabled while the
slide is held half-way. Once it has ended the header's top is at 0, the
three are enabled, one tooltip is open with the button's words, its
surface's top is at or below the button's foot, and
`document.elementFromPoint` at the button's centre answers the button or
what it holds.

Three are in *HeaderComponent, through its own template*, a header that
never left:

11. *opens the tooltip of Toggle sidebar below its button on keyboard
    focus and on hover, in a header that never left the screen (pin)*
12. the same title for *Command Palette*
13. the same title for *Smart Search*

Each focuses the button by the keyboard, blurs it, and then sends a
`mouseenter`.

Two are in the file's first describe, *HeaderComponent*, on the state
alone:

14. *holds its tooltips from the moment it leaves, and still while it is
    on its way back*
15. *holds its tooltips when it is first read off screen*

**Red first.** Against the component at `fc02eb9b` the spec first failed
to compile, on case 8:
`TS2339: Property 'tooltipsHeld' does not exist on type 'HeaderComponent'.`
With that one read made indirect for the run, 9 of 63 failed, cases 1 to
9; cases 14 and 15 were written after that run.

- Cases 1 to 3, each:
  `the three tooltips disabled, the header away: Expected $[0] = false to equal true.`
  and the three lines under *Context*.
- Cases 4 and 5:
  `the tooltip's top against its button's foot at 51.5: Expected 16 to be greater than or equal 51.5.`
- Case 6:
  `the tooltips open, the slide held half-way: Expected $.length = 1 to equal 0.`
- Case 7:
  `the three tooltips disabled, the header away again: Expected $[0] = false to equal true.`
- Case 8:
  `the tooltips held, the slide away ended and the render still to come: Expected undefined to be true.`
- Case 9:
  `Expected spy removeEventListener to have been called with: [ 'transitionend', <jasmine.any(Function)> ] but actual calls were: [ 'focusin', Function, undefined ].`

The pins, cases 10 to 13, passed before the change and pass after.

**Green.** The file runs 65 of 65. With `header.overflow.spec.ts` and
`main-layout.component.spec.ts` it ran 122 of 122 three times, in three
random orders, before cases 14 and 15 were added, and 124 of 124 after.
At the `fix:` commit's own state, the new component under the spec as
the class's change left it, the three ran 109 of 109. `npm run build`
passed, which is where a template's bindings are type-checked. The whole
unit suite, once after the last commit (`npm run test:ci`), ran 13478 of
13478: the 13460 before this record, 3 for the class and 15 for the
tooltips.

**Nine mutations**, each run over the header's whole spec and put back:

1. **The tooltips never held** (`tooltipsHeld` always false): 8 failed,
   cases 1 to 8, among their lines
   `the tooltips open, the slide held half-way: Expected $.length = 1 to equal 0.`
   and `Expected 16 to be greater than or equal 51.5.`
2. **No test of `event.target`:** case 6 alone, with
   `Expected $.length = 1 to equal 0.` and
   `the tooltip's top against its button's foot at 51.5: Expected 27.5 to be greater than or equal 51.5.`
   The tooltip was placed with the header half-way.
3. **No `getAnimations()` fallback:** case 4 alone, with
   `Expected $.length = 0 to equal 1.` and the three still disabled.
4. **No test of `propertyName`:** case 6.
5. **No class read in `comingBack()`:** case 8.
6. **No `isVisible()` in `comingBack()`:** five cases.
7. **No `:focus-visible`, any focused control counting:** case 10, and
   the block's older case for focus a tap handed back, since
   `computeVisibility` asks the same method.
8. **`show()` called before the render**, with no `afterNextRender`:
   cases 1 to 6 and 8, with `Expected $.length = 0 to equal 1.`
9. **`atRest` starting true whatever `isVisible` says:** case 15.

**On the emulators.** `src/app/routes-arrival.smoke.spec.ts`, *keeps the
phone header laid out under a class of its own once a scroll of /data
takes it off screen, brings it back for keyboard focus on each of its
three tooltipped buttons with the page still scrolled, and opens that
button's tooltip below it only once the header rests, the button
answering a hit test at its centre*. It opens `/data` in the real shell
at a phone's breakpoint. A real `scrollTop` and the real scroll event
take the header away: the host carries `scrolled-away` and never
`hidden`, a class the page's global stylesheet answers with
`display: none`; it has no inline style and computes `display: block`;
and its three tooltips are disabled. Then, for *Toggle sidebar*,
*Command Palette* and *Smart Search* in turn, focus is placed as a key
gives it. The header comes back to top 0 with the page's scroll
unchanged, no tooltip is seen at any poll while the header's top is
above the window's, and at rest one tooltip is open with the button's
words, its top at or below the button's foot, inside the window, and the
element at the button's centre is the button or what it holds. With
`[matTooltipDisabled]="tooltipsHeld()"` taken off the three buttons it
failed, for each, with
`Toggle sidebar: a tooltip open before the header had come to rest: Expected 'a tooltip at 16 with the header's top at -6.498050689697266' to be ''.`
and
`Toggle sidebar: the tooltip's top against its button's foot at 51.5: Expected 16 to be greater than or equal 51.5.`
The file ran 13 of 13, where it had held 12.

### What was read

Every figure here was read in Karma, in Chrome Headless, in a window of
756 by 413px on one Mac, by the committed cases or through logging that
was not kept. The cases run under the spec's stub translator, which
echoes a key, so the three tooltips read `common.toggleSidebar`,
`palette.title` and `aiSearch.title`, and their widths are those words'
in the default face.

The header is 64px tall, its top at 0 at rest. *Toggle sidebar* stands
at 16, 11.5, 40 by 40, so its foot is at 51.5; *Command Palette* starts
at x 612 and *Smart Search* at x 652.

| Tooltip of | Its surface's top before | Its surface after: left, top, width by height |
|---|---|---|
| *Toggle sidebar* | 16 | 8, 59.5, 155.39 × 24 |
| *Command Palette* | 16 | 589.28, 59.5, 85.44 × 24 |
| *Smart Search* | 16 | 624.30, 59.5, 95.39 × 24 |

After the change *Toggle sidebar*'s pane reads
`top: 51.5px; left: 8px; transform: translateY(8px);` and carries
`mat-mdc-tooltip-panel-below`, and the element at the button's centre is
its `mat-icon`. Before it the element there was the tooltip's surface,
for all three.

## What was rejected

- **Placing the open tooltip again once the slide has ended**, #619's
  first offer. Material gives a tooltip no public way to be placed
  again. Its overlay is `MatTooltip._overlayRef`, and
  `_overlayRef.updatePosition()` is the only door: an underscore field,
  Material's own to rename, and null until a first show. And the tooltip
  would still open at once, inside the top of the window, where the
  cases read it before the change, and stand there for the length of the
  slide before it moved.
- **A timer of the slide's length.** The 0.3s is the stylesheet's
  figure. It is 0.01ms under reduced motion, by two rules, and nothing
  where a spec turns the transition off, and a slide turned round
  part-way does not run its whole length. A timer would copy one of
  those figures into TypeScript. The browser's own event says when the
  slide has ended, whatever its length was.
- **Keeping `hidden` and making the header's rule heavier**, or leaving
  it to the sheets' order. A `display: block` said again under
  `&.hidden` would weigh a class and an attribute, and win in either
  order. The name would still mean `display: none` to the global sheet
  and to anyone who reads the element, and the header would carry a
  declaration whose only work is to undo a utility it never asked for.
  Leaving it to the order is what stood: right in the app, wrong in
  Karma, and stated by no file.
- **An inline `display` set by the component.** An inline declaration
  outranks both sheets, so it would hold. It is the spec's workaround
  moved into the app: the host's display said twice, and the shared
  name left as it was.
- **A show delay on every header tooltip**, long enough to outlast the
  slide. As read in Material 22.2.7, a delay holds back only the
  tooltip's becoming visible: `show()` attaches the overlay at once, and
  the overlay is placed after the next render. The tooltip would be
  placed where it was placed before, and shown there later. The delay
  would also slow every header tooltip at desktop width, where the
  header never leaves.
- **A `transitionend` listener declared in the component's `host`**,
  beside `(focusin)`. A listener declared there runs change detection
  each time it fires, and `transitionend` bubbles, so every ripple that
  ended in the header would start a round of it. The scroll listener is
  kept outside the zone so that its events start none, and this one
  stands with it.
- **The focus monitor's origin, in place of `:focus-visible`**, to
  decide whose tooltip opens at rest. Material itself opens a tooltip
  for the origin `keyboard`. The header already holds itself on screen
  by `:focus-visible` (0201), and one test for both means the tooltip
  opens for exactly the focus that holds the header. The two can differ.
  For focus a script moves after a key press, the monitor may answer
  `program`, and Material opens nothing where `:focus-visible` matches
  and this code would open one. No such path is known on the phone
  header: the shortcuts hint's dismiss, which focuses the palette's
  button from code, shows only at desktop width, where the header never
  leaves.

## Consequences

- **A header a scroll took away is laid out in either order of the
  sheets**, moved up by its own height. In the app nothing that shows
  changed: it was laid out there already.
- **A Tab into the header while it is away shows no tooltip until the
  header is back and still.** Then the focused button's tooltip opens
  below it, and the button takes a press at its centre.
- **For the length of the slide a keyboard reader sees the focus
  indicator and no tooltip.** Each of the three buttons is named by its
  `aria-label`, and the tooltip repeats that name for the eye. It now
  appears later by the slide's length, 0.3s where motion is not reduced.
- **A header that never left is as it was**: its tooltips open on
  keyboard focus and on hover. From 600px the header never leaves, so
  nothing is ever held there.
- **A tooltip open when the header leaves goes with it.**
- **A pointer resting where the header arrives gets no tooltip from the
  slide back.** A disabled tooltip does not open for a pointer that
  enters, and at rest only the button that holds keyboard focus is
  shown. The pointer has to leave the button and come back. The header
  leaves only under 600px. A phone has no hover there; a desktop window
  that narrow has, and this is what its mouse gets. It was not read.
  *Closed by
  [0303](0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md):
  at rest, with no button holding keyboard focus, the button the pointer
  rests on is handed the `mouseenter` it never got, and Material opens and
  later closes its tooltip.*
- **`transitioncancel` is not heard.** A slide back that was cancelled
  without ending, while the header stayed asked for, would leave the
  three tooltips disabled until the header next left and came back. That
  takes the header going out of layout in the middle of its slide, and
  the shell never does that: the main layout always renders
  `<app-header>`. A header that leaves again in the middle of its slide
  back is the case that happens, and case 7 holds it.
  *Closed by
  [0268](0268-four-small-holds-and-what-two-width-cases-assumed.md):
  the host hears `transitioncancel` and rests when the header is coming
  back with no slide running.*
- **A fixture that runs change detection by hand can run the effect
  before the render that takes the class off.** Rest then comes only
  from the slide's `transitionend`, and a header whose transition is off
  would stay held in that fixture. The app renders first. A later spec
  that reads a header tooltip after a return turns `autoDetectChanges()`
  on, as the nested describe does.
- **A pane that draws no frames never ends the slide.** A transition is
  held at its first frame there, no `transitionend` comes, and the three
  tooltips stay disabled. A browser run that reads them has to keep its
  pane in view, as journey 172 did. Out of view at 375px, its second run
  met no slide at all: the page drew no frames, the shell's scroll
  handling did not run, and the header never left (*What the browser
  runs found*).
- **The initial bundle grew by about 0.56 kB.** The build's warning
  that the initial bundle is over its 2.442 MB budget
  ([performance.md](../performance.md#the-budget)) read 86.21 kB over
  before the tooltips' change and 86.77 kB after. The overrun is older
  than this record.
- **The getter is still called `isHidden`**, though the class no longer
  is.

## Departures from the issues and the plan

- **The class's name is a constant, read twice, and `comingBack()` reads
  the class.** The plan had the header at rest on the host's
  `transitionend`, or on a host with no running transform after the
  render. Both now also ask that a render has taken `scrolled-away` off
  the host, for the reason under *Decision*: with coalescing, the slide
  away can end between the `focusin` and the render. Case 8 holds it.
- **The check after the render is an `afterRenderEffect`**, where the
  plan implied a single `afterNextRender`. The effect follows `isVisible`
  and `atRest` themselves, so no caller has to remember to arm it. The
  show itself is the `afterNextRender` the plan names.
- **Any transition the host holds on `transform` counts as sliding**,
  where the plan said a running one.
- **`:focus-visible` decides whose tooltip opens**, not the focus
  monitor's origin. *What was rejected* says where the two can differ.
- **The listener is added by hand, outside the zone**, and not declared
  in the component's `host`.
- **The pin for a header that never left is in *through its own
  template***, not in the describe the plan named. Every case of that
  describe starts with the header away. The pin reads focus and hover,
  for each of the three buttons.
- **The ripple case dispatches its events.** The plan asked for a
  ripple's transition ending inside the header, and a real ripple needs
  a trusted press. The title says *dispatched*, and so does case 8's.
  Both `test:` commits were amended once, for titles alone, each while
  it was the branch's last commit: the class's so that the plan's own
  search for `class.hidden`, whose dot also matches a space, finds
  nothing in the header's folder, and the tooltips' to add *dispatched*.
- **The slide is held half-way, not watched as it runs**, so no case
  races 0.3s on a loaded runner. The emulator case lets the real slide
  run and samples it. A sample can only fail truly, on a tooltip seen
  while the header's top is above the window's, and with the hold taken
  off it does, at every button.
- **More cases than the plan lists:** reduced motion (5), the coalesced
  render (8), the listener's removal (9), the tap pin (10), the two on
  the held state (14 and 15), and the third of the class's three, on
  the rule.
- **The class's `fix:` commit carries one line of the spec**, `shown()`
  reading the new class, since the helper as it was would have read
  every header as on screen. `layOutAsTheAppDoes` goes in the `test:`
  commit.

## What the browser runs found

Read on 2026-12-14 in the desktop browser pane against the emulators
([journey 172](../e2e.md#172-the-phone-header)), on
`/transactions?showAll=true` in en at text size 1, with the pane in
view, since a pane that draws no frames never ends the slide
(*Consequences*). The header's top was sampled on every frame.

**Which readings were in view.** #619's first criterion asks for a
visible browser at 375px and at 320px. The reading at 375 by 667 was
taken in view in the first run, before `3c8febed`, a change to the
confirm dialog that touches no file of the header's.
The reading at 320 by 640 and the one under reduced motion were taken in
view, at 60 frames a second, on the final code tree, `ce4690c5`. Each
was taken once.

**At rest, and away.** At rest the header's host has no class, stands at
y 0 to 64 and computes `display: block`, its transition 0.3s. With
`.main-container` scrolled to 300 its class is `scrolled-away`, not
`hidden`, it carries no inline style and still computes `display:
block`, and it stands at y -64 to 0, at both widths; at 375px no tooltip
is drawn.

**A real Tab from the document's start.** Focus is on *Toggle sidebar*,
which matches `:focus-visible`. The header's top goes from -64 to 0,
over 19 sampled steps at 375px and 15 at 320px. No tooltip is seen on
any frame while the top is under 0; the first is seen with the top at
0, at frame 21 at 375px and frame 18 at 320px. The tooltip stands below
its button: at 375px from 8, 60 to 104.2, 84 under the button's 16, 11.5
to 56, 51.5, and at 320px from 17.6, 60 to 94.6, 79.2 under the same
button. A hit test at the button's centre answers the button, and the
page is still scrolled to 300. A shot of the tooltip under its button
was taken at each width.

**Focus keeps the header, and Smart Search's tooltip**, at 375px. With
focus inside the header a further scroll to 600 does not take it away.
Two more Tabs reach *Smart Search*: its tooltip stands from 254.5, 60 to
343.5, 84 below its button's 279, 11.5 to 319, 51.5, and a hit test at
the button's centre answers the button. The user menu has no tooltip.

**Under reduced motion**, at 320px, with `preferences.reducedMotion`
`true` and the `.reduced-motion` class present. Scrolled to 300, the
class is `scrolled-away`, `display: block`, the top at -64 and the
transition `1e-05s`. A real Tab: the tops sampled are -64 and then 0,
the tooltip is first seen at frame 2 with the top at 0, below its
button, the hit test answers the button, and the page is still at 300.
The preference was put back to `false` and the class read gone.

**Out of view there is no slide to read.** In the second run the 375px
window was read with the pane out of view. The page drew no frames, the
shell's scroll handling did not run, and the header never left: its
class empty and its top at 0 with `.main-container` scrolled to 300. A
real Tab put focus on *Toggle sidebar*, and its tooltip opened below it,
from 8, 60 to 104.2, 84, the hit test answering the button. That is a
header that never left, not a reading of the slide. The 375px slide
stands on its one reading in view.

No defect was met. Not read: a long press; a pointer resting where the
header arrives; the system's own reduced-motion setting; text size 1.3;
ja and tc; and WebKit.

## Known gaps

- **No spec presses a real Tab, nor runs the app's own order of
  renders.** The cases place focus through
  `FocusMonitor.focusVia(…, 'keyboard')`, and the test bed does not
  coalesce change detection as the app does. Case 8 stands in for the
  gap between a `focusin` and its render with change detection by hand.
  Journey 172 read the real order, in the app: after a real Tab the
  focused button matches `:focus-visible`, and no tooltip is seen on any
  frame until the header's top is at 0 (*What the browser runs found*).
- **Reduced motion was read from the app's class, not from the system's
  own setting.** The media query sets the same duration; no case runs
  under it. Journey 172 read it by the class too, set from the profile's
  preference: the transition `1e-05s`, and the tooltip on the second
  sampled frame.
- **Nothing here was read in WebKit.** Whether it starts and ends a
  0.01ms transition as Chrome does is not known. If it starts none, the
  effect's fallback is what would rest the header, and no case has read
  that there. The browser run read nothing in WebKit either: no device
  journey was made.
- **The emulator case reads the hit test in the real shell, and not in a
  window of 375px or of 320px; journey 172 read it in both.** The
  emulator case reads it at a phone's breakpoint in Karma's 756px
  window, in the keys the run renders. Journey 172 read it in windows of
  375 by 667 and 320 by 640, in the catalog's own words and the app's
  face: the button answers at its centre with the tooltip below it, the
  tooltip's left at 8px at 375px and at 17.6px at 320px. The safe-area
  padding above the toolbar was read by neither.
- **A long press on a phone was not read.** Material's touch gesture
  opens a tooltip through the same `show()`, which is disabled while the
  header is away or sliding and enabled again at rest. The browser run
  made none.
- **None of the eighteen cases has run on the Linux runner.** They
  assert relations, a top against a foot and what stands at a point, and
  no width of a word; the widths under *What was read* are one Mac's.
- **`ngAfterViewInit` builds a new scroll handler each time it is
  called.** The older specs that call it a second time leave the first
  listener on their stand-in for the page. It is a neighbour of this
  change, older than it, and was not touched.
- **The fix rests on Material as it is at 22.2.7:** a disabled tooltip's
  `show()` returns at once, `show()` is public, and an overlay is placed
  once after it is attached. The cases open Material's real tooltip, so
  a release that changed one of these fails them.
- **#619's first criterion was read in a visible browser, once at each
  width.** It asks for a visible browser at 375px and at 320px, a Tab
  into the header a scroll took away, the tooltip below its button once
  the header is back, and the button answering the hit test at its
  centre. `routes-arrival.smoke.spec.ts` holds one case for the class
  and the tooltips, in the real shell, with focus placed by script.
  Journey 172 of [../e2e.md](../e2e.md) read the criterion with its pane
  in view: at 375px in the first run, and at 320px and under reduced
  motion on the final code tree. The second run's reading at 375px was
  out of view, and no reading of the slide (*What the browser runs
  found*).
