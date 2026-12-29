# 263. In the iOS web view a dialog follows the visual viewport, a new page opens at its top, and the drawer's first focus is the current page

**Status:** Accepted, implemented · **Date:** 2026-12-20 · **Issues:** #600, #602, #605

Reference documentation lives in
[../ui-overflow.md](../ui-overflow.md), [../layout.md](../layout.md),
[../routes.md](../routes.md), [../accessibility.md](../accessibility.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

Three things were read once in the iOS app on 2026-11-26 and 27, with no
Web Inspector, and filed with no cause: with the keyboard up the recurring
rule's dialog drew its title under the status bar; a page opened from a
scrolled page opened at the old page's scroll offset; and the drawer
marked *Dashboard* while the page was `/import/file`. Each was read again
before anything was built, in Mobile Safari against the emulators, and
each fix follows what that reading found or could not find. Now a dialog
is laid in the visible part of the window while a keyboard covers the
rest, an arrived page is put at its top a second time once it has
rendered, and the phone drawer opens with focus on the current page's
link, or on none. The three are rows of tracker #622.

Keeps
[0219](0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md)'s
arrival and
[0220](0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md)'s
claimed landing: the second reset leaves a page that lands the reader
itself. Follows
[0255](0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md):
it yields to a reader who has scrolled since. Applies the hover pattern of
[0261](0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md)
to the sidebar, and keeps
[0211](0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md)'s
dialog sizes. Follows
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
whose drafts F37, F39 and F42 these were.

## Context

### What the code said

**The dialog.** `src/styles.scss` capped a dialog's pane at the smaller of
`90vh` and `100dvh` less the two safe insets and 24px. Nothing held its
top below `--safe-top`, and nothing knew of the keyboard:
`capacitor.config.ts` sets none of the keyboard's options, and WebKit on
iOS does not resize the layout viewport for it. It shrinks the *visual*
viewport and pans it down the layout viewport to bring a focused field
into view. A `position: fixed` box is laid against the layout viewport,
so a dialog centred there goes up with the pan.

**The scroll reset.** The header set `.main-container`'s `scrollTop` to 0
on each `NavigationEnd`. At that moment the arrived page has drawn
nothing. The document itself was never reset.

**The drawer.** `/import/file` is no drawer item, and the sidebar marks a
link through `routerLinkActive`, so no route match marks *Dashboard*
there. But the drawer is a focus trap with `cdkTrapFocusAutoCapture`, which
puts focus on its first tabbable element as it opens: the first link,
*Dashboard*, whatever the page. Material tints a focused row. And the
sidebar's `.nav-item:hover` applied to any pointer, so a hover kept from
the tap that opened the drawer could tint the row that opened under the
finger.

### What the readings before the fixes found

Mobile Safari on the iPhone 17 simulator, iOS 26.2, against the emulators,
on 2026-12-20, on a tree whose header, sidebar and dialog code was
`main`'s:

- **#600 reproduced.** *Add recurring* with *Name* focused and the
  keyboard up: the dialog unmoved, its title shown. On the keyboard's
  next-field arrow to *Amount* the whole dialog panned up by about 180pt,
  its title and close button off the top of the screen. So it is WebKit's
  and not the app's web view alone, and the pan is what moves the dialog.
- **#602 did not reproduce.** From a dashboard scrolled down with its
  header hidden, **+** → **Import photos** opened `/import/file` at its
  top.
- **#605 reproduced.** The drawer opened on `/import/file` drew the
  *Dashboard* row with a grey tint, not the active row's indigo text. The
  tap had landed where that row then stood, so the trap's focus and a
  kept hover were both possible, and without an inspector were not told
  apart.

## Decision

### A service writes where the visible box is, and only while a keyboard covers part of the window

`VisualViewportService` (`core/services/visual-viewport.service.ts`),
started with the app by an initializer in `app.config.ts`, listens to
`window.visualViewport`'s `resize` and `scroll` outside the zone and
writes two custom properties on the root element: `--visual-top`, the
viewport's `offsetTop`, and `--visual-height`, its `height`. It writes
them only while the visible box is shorter than the layout viewport by
more than 1px, or panned in it, and the page is not pinch-zoomed (a scale
within 0.01 of 1). Otherwise it takes both away. A zoomed reader moves the
visual viewport on purpose, and a dialog that followed it could not be
panned across. A browser with no `visualViewport` gets no listener and no
property. The viewport comes through an injection token,
`VISUAL_VIEWPORT`, so a spec can stand one in.

### A dialog is laid in that box, below the status bar

```scss
.cdk-global-overlay-wrapper:has(> .mat-mdc-dialog-panel) {
  box-sizing: border-box;
  top: var(--visual-top, 0);
  height: var(--visual-height, 100%);
  padding-top: min(var(--safe-top), var(--visual-height, 0px));
}
```

The wrapper that centres a dialog takes the visible box's top and height,
so the dialog is centred in what can be seen. The selector names a wrapper
that holds a dialog, since notices use the same wrapper class. The top
padding is `--safe-top` only while `--visual-height` is set: unset, the
`min()` answers 0px. And the pane's cap reads
`var(--visual-height, 100dvh)` where it read `100dvh`, still less the two
insets and 24px, still under `90vh`. With neither property set, every one
of these computes as it did, so a dialog with no keyboard up is where it
was. The dialog's content already takes what height is left and scrolls
inside, so a form taller than the visible box keeps its title and its
actions in view.

No Capacitor keyboard plugin is added, and `contentInset` stays `'never'`.

### An arrived page is put at its top again once it has rendered, and the document with it

On `NavigationEnd` the header resets `.main-container` and
`document.scrollingElement`, then once more after the next render. The
second reset is skipped in two cases, so that it never undoes a landing:

- **The page lands the reader itself.** A page that claims its arrival,
  as Settings does for `?section=`, scrolls to its own section.
  `PageArrivalService.claim()` is spent as the arrival is handled, so the
  service keeps a second note of the claim that lasts while that page is
  shown, and answers it through `landsItself()`.
- **The reader has scrolled since.** A `wheel` or a `touchmove` on the
  document between the navigation's end and the render. A script's or the
  browser's own move of the page raises neither.

Each navigation replaces the one before it: a reset still waiting for its
render when the next navigation ends does nothing.

### The review step a hand-off opens starts at its top

The wizard scrolls `.main-container` to its top when a hand-off opens the
review step: a first one, one to a wizard that held no rows, and a joined
one
([0262](0262-a-result-handed-to-a-wizard-already-open-joins-its-review.md)),
after the stepper has moved. A reader's own step change scrolls nothing,
and neither does a partial import that puts its failed rows back on the
step.

### The drawer's first focus is the current page's link, or the drawer's own nav

The sidebar takes an input, `inDrawer`, which the phone's drawer sets.
There, and only there:

- the link the page is under carries `cdkFocusInitial`, which the trap
  focuses in place of its first tabbable element;
- on a page no link owns, the `<nav>` carries `tabindex="-1"` and
  `cdkFocusInitial`, so focus goes to the landmark and to no link. It
  draws its outline inside the drawer (`outline-offset: -2px`) when a
  keyboard opened it, and none after a pointer.

Which link is current is read from the router as the sidebar is first
drawn, by `isActive` with the same match `routerLinkActive` makes for each
link: exact for Dashboard, a subset for the rest. `routerLinkActive`
itself answers a microtask later, after the trap has looked. The mark, the
`.active` class and `aria-current`, stays `routerLinkActive`'s; only the
first focus is read here. `cdkTrapFocusAutoCapture` stays, since its
destroy is what returns focus to the menu button. Docked, the sidebar adds
no first focus and no `tabindex`.

### The sidebar's hover look is a mouse's

`.nav-item:hover` moves under `@media (hover: hover)`, and under
`@media (hover: none)` each row sets
`--mat-list-list-item-hover-state-layer-opacity: 0`, Material's own hover
layer, as 0261 does for the upload area. With the first focus moved, both
things that could have tinted *Dashboard* are gone.

### Where it is held

- **The service.** `visual-viewport.service.spec.ts`, over a stand-in
  viewport: nothing written while the visible box is the whole window;
  what it finds as it starts; the height on a resize and the offset on a
  scroll; a box whole in height and panned; both taken away once the
  keyboard has gone, and under a pinch zoom; no viewport, no error; heard
  outside the zone; and its listeners gone when it is destroyed.
  `app.config.spec.ts` finds the service among what the app's
  initializers ask for.
- **The dialog.** `safe-area.spec.ts` reads the two rules as written.
  `shared/dialog-visual-viewport.spec.ts` opens a real dialog under the
  app's stylesheet with `--safe-top` set: laid as it always was while
  neither property is set, and again once both are removed; inside the
  visible box with its top below the status bar while they are set; the
  top held below the status bar with nothing panned; and a form taller
  than the box scrolling inside the dialog with its title and actions in
  view.
- **The reset.** `header.component.spec.ts`, under *the scroll reset of a
  navigation that ended (#602)*: the page at its top again once rendered; one
  reset a navigation; the document too; a claimed landing left; a
  reader's own `wheel` or `touchmove` in between left; and the listeners
  taken away. `page-arrival.service.spec.ts` holds `landsItself()` after
  the arrival has rendered. `import-wizard.component.spec.ts`, under *the
  shell's scroller, when a hand-off opens the review step*, holds the
  step's top and the two things that leave it alone.
- **The drawer.** `sidebar.component.spec.ts`: on `/import/file` no item
  drawn or announced as current; the first focus on the current link, on
  Dashboard on the dashboard alone, on the link a page stands under, on
  the nav where no link owns the page, and nothing while docked; the
  nav's indicator inside the drawer; and the hover rule and Material's
  layer. `main-layout.component.spec.ts`, with the real header and
  sidebar: focus on the *Transactions* link on `/transactions`, on the nav
  on `/import/file`, the first link next from there, and Escape returning
  focus to the menu button on both.
- **On the emulators.** `routes-arrival.smoke.spec.ts`: `/import/file` at
  its top after a move from a dashboard scrolled to its end, the scroller
  and the document both at 0 once the page has rendered; and the phone
  drawer on `/import/file` and on `/transactions`.
- **In a browser and on a device.** Journey 196 and device journeys D5 and
  D6 in [../e2e.md](../e2e.md).

## What was rejected

- **A Capacitor keyboard plugin**, resizing the web view or the body for
  the keyboard. It would fix the app's web view and not Mobile Safari,
  where the same pan reproduced, and it changes every page's height under
  a keyboard.
- **A top inset on every dialog, always.** A dialog with no keyboard up
  measured as before is the constraint: the wrapper's padding is 0 until
  the service has written a height.
- **Following the visual viewport under a pinch zoom.** The dialog would
  move with every pan of a zoomed page.
- **Resetting the scroll on any change of `scrollTop` since the
  navigation.** A page's own landing changes it; only the reader's
  gestures are heard.
- **Taking `cdkTrapFocusAutoCapture` off the drawer.** Nothing else
  returns focus to the menu button when the drawer closes.
- **Reading the current link from `routerLinkActive`.** It answers after
  the trap has chosen.

## Consequences

- With a keyboard up, a dialog is as tall as what shows above it, less
  the insets, and its form scrolls inside it. `--safe-bottom` is still
  taken off that height though the keyboard covers the home indicator.
- Two custom properties come and go on the root as a keyboard opens and
  closes. A rule that reads either must give a fallback.
- A page that draws late content cannot open below its top, unless it
  claims its arrival or the reader scrolls first.
- A keyboard user who opens the phone drawer starts on the page they are
  on, not on Dashboard; on a page no link owns the first Tab reaches
  Dashboard.
- On `/dashboard?bill=…` no link is current, since Dashboard's match is
  exact with its query, so the drawer opens on the nav there.

## Departures from the issues and the plan

- **The service also writes while the viewport is panned at full
  height.** The plan wrote the two properties only while the visible box
  is shorter than the layout viewport; `offsetTop` above 0 counts too.
- **The wrapper's padding is switched by `--visual-height`,** through
  `min()`, not by `--visual-top` as the plan had it.
- **"The reader has scrolled since" is a `wheel` or a `touchmove`,** not
  any change of the scroller. A scroll by a key inside that one render is
  not heard.
- **`landsItself()` is new on `PageArrivalService`,** and a claim stays
  readable across navigations within the same route, so the second reset
  is skipped there too.
- **The current link is a signal from the router's `isActive`,** not
  computed from `router.url` as the plan had it, and the sidebar's first
  focus is set only where the new `inDrawer` input says it is in the
  drawer.
- **The dialog's cases are a spec file of their own,**
  `dialog-visual-viewport.spec.ts`, beside the rule cases in
  `safe-area.spec.ts`.
- **The header's code was written before its cases,** then taken out for
  the red run, which failed three of 72 with *Expected 300 to be 0*; the
  drawer's and the dialog's cases failed 16 of 104 first. The service's
  spec and the `landsItself()` case were not seen red.
- **#602's title, as the plan had it, named the review step too;** the
  wizard's half went in as its own pair of commits.

## What the device and browser runs found

**After the fixes, in Mobile Safari (D5).** *Add recurring* with the
keyboard up on *Name*: the dialog's top just under the status bar, its
title and close button whole, the dialog as tall as the visible area above
the keyboard with *Cancel* and *Create* shown. With the form scrolled
inside the dialog and *Amount* tapped: the numeric keyboard, the title and
the close still shown, nothing panned. The same at text size 1.3.
`/import/file` from a Recurring tab scrolled to its end opened at its top,
as it had before the fix. The drawer on `/import/file` tinted no row, the
*Dashboard* row under the tap point plain.

**After the fixes, in the native build (D6),** signed in to production and
saving nothing. `/import/file` from a scrolled dashboard opened at its
top. The drawer on `/import/file` marked and tinted no item, and drew no
ring. *Add recurring* at the account's own text size, larger than the
default: on *Name* the dialog's top below the status bar with the title
and close shown; after the form was scrolled and *Amount* tapped, the web
view panned the page behind the backdrop, the app's header drawing about
78pt higher, under the status bar's clock, while the dialog itself kept
its place with its title and close below the status bar. The review step
after each of two real scans opened at its top.

**In a desktop browser (journey 196),** at 375 by 812: `/import/file` from
a dashboard scrolled to 2658.5 of 2659 with the scroller and the document
at 0; the drawer on `/import/file` with no `.active`, no `aria-current`,
no tint, focus on the `nav` with no outline, Tab reaching *Dashboard*; on
`/transactions`, focus on the *Transactions* link, the one item with
`aria-current="page"`, and Escape returning focus to the menu button.

### What was not read

- **#602 was never seen failing on this branch.** It did not reproduce in
  Mobile Safari before the fix. In Chrome it cannot fail as the issue
  describes: the arrival's focus on the page's heading scrolls the heading
  into view, so the scroller ends at 0 with or without the header's reset.
  The smoke case gives that focus `preventScroll` to see the reset at
  all. And the native build was not read before the fix on this branch:
  its failing reading is D4's, of 2026-11-27, and its passing one D6's.
  So what made the iOS app open a page at the old offset was not read,
  and the second reset and the document's are a likely remedy, not a
  proven one.
- **Which of the two tinted *Dashboard*** was not told apart. Both are
  removed.
- **In the native #600 reading the page behind the dialog still panned.**
  The dialog held its place; the header behind the backdrop moved under
  the clock. It is behind a backdrop and takes no press there, and is
  kept for filing.
  *2026-12-29: accepted in
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  the dialog keeps its place with its title and close in view, and what
  moves is behind the backdrop.*
- **The default text size and 1.3 were not read apart in the native
  build,** which #600 asks for: the one reading was at the account's own
  size. Mobile Safari was read at both.
- **`innerHeight` with the keyboard up, where the overlay container
  stands while the viewport is panned, and whether WebKit pans again
  after the dialog has moved** were not read: no inspector.
- **#602 at text size 1.3** was not read before the fix.

## Known gaps

- **A scroll by a key in the one render after a navigation is undone.**
  Only `wheel` and `touchmove` are heard.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  the keys that scroll a page are heard too, outside a field.*
- **The smoke case does not tell the two resets apart,** the one at
  `NavigationEnd` from the one after the render; the document's half was
  never seen red; and the two skips are held by the header's spec alone.
- **`--safe-bottom` is given away under a keyboard,** about 34pt of a
  dialog's height on a phone with a home indicator.
  *Closed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  the cap takes the bottom inset off only while no height is written.*
- **A desktop window with a classic horizontal scrollbar** has a visual
  viewport about 15px shorter than `innerHeight`, so the two properties
  are set there with no keyboard. A dialog then sits in a box 15px
  shorter. Not read in a browser.
- **A hover kept from a tap cannot be made in Karma.** The sidebar's rule
  is read from the stylesheet, and its effect on the simulator.
- **Tab from the nav is checked through the CDK's interactivity
  checker,** not by a key, in the spec; journey 196 pressed the real key.
- **Other fixed overlays do not follow the visual viewport:** a notice, a
  menu, a bottom sheet. Only a dialog's wrapper is laid in it.
- **Material's hover layer elsewhere is as it was.** D5 saw a tapped tab
  on Budgets keep a grey tint until the next tap.
  *Narrowed by
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md):
  a tapped tab drops its layer; Material's other controls keep
  theirs.*
- **In the native app the + menu's first item, *Add manually*, draws a
  focus ring after a finger's tap.** Seen in D6, and once in Mobile Safari
  before the fixes. Kept for filing.
