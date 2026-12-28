# 244. A region that scrolls takes focus, a name and its keys

**Status:** Accepted, implemented · **Date:** 2026-12-14 · **Issues:** #617, #618

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../account-deletion.md](../account-deletion.md),
[../testing.md](../testing.md), [../layout.md](../layout.md),
[../ui-overflow.md](../ui-overflow.md), [../page-states.md](../page-states.md)
and [../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A box that scrolls and holds nothing a key can focus is a box the keyboard
cannot be counted on to scroll. Two stood in the app. On a phone the
account deletion's two long confirms scrolled their message inside a
container that was no tab stop, and axe's `scrollable-region-focusable`
failed both. And the container of Reports' *Monthly Details* table, a tab
stop and a named region at every width since `30b249f8`, left End to the
page behind it. One directive, `appScrollRegion`, now stands on both
containers. While its host has more than it shows, the host is a tab
stop and a region named by the element whose id the directive is given,
and a host that fits is neither. On a host that overflows sideways and not
downward, Home and End scroll it to its start and to its end, and the
press stops there. A confirm dialog's first focus stays where it was, on
its first button or on its field. The findings are drafts
[F54](../ui-audit/ledger-2026-11.md#f54-the-account-deletions-two-dialogs-at-320-hold-a-region-the-keyboard-cannot-reach)
and
[F55](../ui-audit/ledger-2026-11.md#f55-end-in-monthly-details-scrolls-the-page-not-the-table)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
and two rows of tracker #622.

Amends 0207, row A02 of its *What the audit fixed* (`30b249f8`, its case
in `573b9e9d`). The row's rule stands: where a phone scrolls Monthly's
table sideways, the table's container is a region the keys reach, named
by its card's title, and the case the row names still holds it. What
changes is when the container is one, and which keys it answers.
`30b249f8` wrote `tabindex="0"`, `role="region"` and `aria-labelledby`
into the template, so the container was a tab stop and a region at every
width, on a desktop too, where the table fits and the stop scrolled
nothing. The three are now given while the table runs past its container
and taken away when it fits. And 0207's second browser run read End, on
the focused region, scrolling the page behind it, let the fail stand and
drafted it as F55. Home and End now scroll the region.

Keeps the sizes of
[0211](0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md):
a dialog is the window's width on a phone and a named size above it, and
no pane's width, cap or padding moved. It is by 0211 that the box #617
read, 288px wide in a 320px window, is 320px wide there now, so both
widths are read here.

Keeps the dialog options of
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md):
`provideAppDialogs()` is not changed. Focus still goes into a dialog as
it renders, under Material's `first-tabbable`, and the confirm dialog now
names the element that takes it.

Applies
[0071](0071-direction-comes-from-the-locale-and-physical-css-is-frozen.md):
the two ends Home and End scroll to are the line's start and its end in
the host's own direction, not left and right.

## Context

#617 and #618 each reported a scroller and the keyboard. Both were read
on 2026-11-28, in
[journey 132](../e2e.md#132-the-whole-app-walked-again), and filed apart.
They are one question asked twice: what a box that scrolls owes a reader
who has no pointer.

### A message scrolled in a box that was no tab stop (#617)

On `/data`, *Delete Account* opens three confirms in turn: *Export a
backup first?*, *Delete this account?*, and a last one that waits for
`DELETE` to be typed ([../account-deletion.md](../account-deletion.md);
the erasure they stand in front of is
[0018](0018-account-deletion-is-a-client-side-cascade.md)'s). All three
are the shared `ConfirmDialogComponent`
(`src/app/shared/components/confirm-dialog`), which 28 calls in 18
components open. The first two hold long messages,
`settings.deleteAccountBackupMessage` and `settings.deleteAccountWarning`:
554 and 674 characters in English, 232 and 280 in Japanese, 163 and 208 in
Traditional Chinese. The component's template put the message alone in
`mat-dialog-content`, with the two buttons in `mat-dialog-actions` below.

**What the issue read.** On 2026-11-28, in journey 132's second run,
against the emulators as their seeded user, on `/data` at 320 by 640,
light, English, text size 1, reduced motion: the audit's contrast-and-axe
probe, which runs axe over each open dialog, named
`scrollable-region-focusable` in each of the two, on a box at 16, 32, 288
by 576, *Fix any of the following: Element should have focusable content
Element should be focusable*. Both passed at 375 and wider.

**Why the message is the part that scrolls.** `src/styles.scss` caps
every dialog's panel at the smaller of `90vh` and the window less its
insets and 24px, lifts Material's flat `65vh` off `mat-dialog-content`
and makes the wrapper that holds the content a column that may shrink
(`2caf397e`, 2026-08-02;
[../ui-overflow.md](../ui-overflow.md), *A dialog's content absorbs the
squeeze, never its chrome*). So in a pane too short for its dialog the
title and the buttons keep their height, and the content takes what is
left and scrolls inside it. That rule has no record of its own in this
folder, and is not changed here.

**Which element, confirmed before anything was written.** A scratch case,
run and deleted, opened the two confirms through `MatDialog` under
`provideAppDialogs()` and read every box from the message to the pane. What
scrolls is `mat-dialog-content` and nothing round it, in every reading.
The chain, from the inside:

- `mat-dialog-content`: a block, `flex: 1 1 auto`, `overflow-y: auto`,
  `min-height: 0`, `max-height: none`, padded `0 24px`;
- in `div.p-6`, the template's root, already a flex column through the
  global `:has(.mat-mdc-dialog-content)` rule;
- in `app-confirm-dialog`, to which Material gives `display: contents`;
- in `div.mat-mdc-dialog-surface`, a flex column with `overflow-y: auto`
  that never has anything to scroll.

So the template's root needed no restructuring, and no padding moved.

**How far the messages overflow.** In a 288 by 576 pane all twelve
readings overflow: the two messages, in en, ja and tc, at text sizes 1
and 1.3. In a 320 by 576 pane ten of the twelve do: the two Chinese
messages fit at size 1. The figures are under *What was read*.

**What a keyboard could do with it.** `mat-dialog-content` carried no
`tabindex`, and in these two dialogs it holds a paragraph and nothing
that takes focus. Whether a key can scroll such a box is left to the
browser. Karma's Chrome does focus a scroller that has no `tabindex`,
from script, as the cases found, and axe fails the box there all the
same. No other browser was read.

### End on Monthly Details scrolled the page behind it (#618)

`MonthlyComparisonComponent`'s stylesheet gives `.table-container`
`overflow-x: auto` and `.monthly-table` `min-width: 500px`, so on a phone
the table runs past its card. Row A02 of 0207 made the container
reachable: `30b249f8` gave it `tabindex="0"`, `role="region"` and
`aria-labelledby="monthly-details-title"`, as three fixed attributes of
the template. Nothing in the component handled a key, so the browser's
own keyboard scrolling applied.

#618 read it key by key on 2026-11-28, on `/reports`' Monthly tab at
320px light, 375px dark and 320px light in Japanese at text size 1.3,
after a real Tab onto the region:

- **The arrows worked.** Each ArrowRight scrolled the region 40px, and
  the presses reached *Balance*: at 320px, `scrollLeft` 300 of 300.
- **End did not.** Its `keydown` targeted the focused region, whose
  `scrollLeft` stayed at 40. The region's `scrollHeight` equalled its
  `clientHeight`, 109px, and 141px in Japanese at 1.3.
- **End scrolled the page.** `.main-container`, the shell's scroller,
  went from `scrollTop` 600 to its end at 739 at 375px dark. At 320px
  light and in Japanese it already stood at its end, 937 and 1038, and
  nothing moved.

End scrolls down, as Home scrolls up. The table overflows only sideways,
so the browser found nothing in the region for End to scroll and spent
it on the page behind it. Home was not read. The audit's first reading
of A02, on 2026-11-25, had recorded End as reaching *Balance*; it had
pressed End together with the arrows and had not read End alone.

And the three attributes were there at every width. On a desktop the
table fits its card, and the container was still a tab stop, one that
scrolled nothing, and still a named region.

### Why no case saw either

- **The confirm dialog's spec never opened a dialog.** Its twelve cases
  create the component with a stub `MatDialogRef` and a short message.
  There is no pane and no cap, so nothing in them could scroll.
- **Monthly's case read the attributes and pressed no key.** `573b9e9d`
  holds the container to a tab stop, a role, a name and a clean axe rule
  in a 287px host. It could not have read End by pressing it either: a
  spec's key is synthetic, and scrolls nothing (*What a spec's key
  shows*, below).

## Decision

Both issues left a choice. #617 offered a region on the part that
scrolls, in `ConfirmDialogComponent`, so that every confirm whose message
scrolls has it, or two shorter messages. #618 offered the arrows alone,
with the docs saying so, or Home and End handled by the region. The
region was chosen for the first and the keys for the second, and one
directive does both.

### One directive, given the id of what names the region

`src/app/shared/directives/scroll-region.directive.ts`, as it stands
since `e6848c53` (`65011148` is the same file without the keys):

```ts
/** What makes a host a scroll region, and what is taken off it when it stops being one. */
const REGION_ATTRIBUTES = ['tabindex', 'role', 'aria-labelledby'] as const;

/**
 * How far a scroll size may pass the client size and the content still
 * count as fitting. Both are whole pixels, each rounded on its own, so a
 * box that holds its content exactly can read one pixel short of it.
 */
const ROUNDING_PX = 1;
```

```ts
@Directive({
  selector: '[appScrollRegion]',
  standalone: true,
})
export class ScrollRegionDirective {
  /** The id of the element whose words name the region. */
  readonly appScrollRegion = input.required<string>();

  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  /** Whether the host carries the three attributes now. */
  private region = false;

  constructor() {
    afterNextRender(() => {
      this.measure();
      this.watch();
    });

    effect(() => {
      const id = this.appScrollRegion();
      if (this.region) this.host.setAttribute('aria-labelledby', id);
    });
  }

  private overflowsDownward(): boolean {
    return this.host.scrollHeight - this.host.clientHeight > ROUNDING_PX;
  }

  private overflowsSideways(): boolean {
    return this.host.scrollWidth - this.host.clientWidth > ROUNDING_PX;
  }
```

- **The host is the scroller.** Its own stylesheet gives it `overflow`;
  the directive gives it nothing to scroll with and no style.
- **Its one input is an id**, of the element whose words name the
  region. It is required, since a region has to be named.
- **The reasons stand in the class's JSDoc**, where
  [0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md)
  has a reason go.

### A tab stop, a role and a name, only while the host overflows

```ts
  /**
   * Gives the host the three attributes when it overflows and takes them
   * off when it fits, unless it fits with focus on it: then they stay until
   * `focusLeft`, which the blur listener passes, so the answer does not
   * lean on what the document calls its active element while a blur is
   * being dispatched.
   */
  private measure(focusLeft = false): void {
    const overflows = this.overflowsDownward() || this.overflowsSideways();
    if (overflows === this.region) return;
    if (!overflows && !focusLeft && this.host.ownerDocument.activeElement === this.host) return;
    this.region = overflows;
    if (overflows) {
      this.host.setAttribute('tabindex', '0');
      this.host.setAttribute('role', 'region');
      this.host.setAttribute('aria-labelledby', this.appScrollRegion());
    } else {
      for (const name of REGION_ATTRIBUTES) this.host.removeAttribute(name);
    }
  }
```

- **While the host overflows, down or sideways, it carries
  `tabindex="0"`, `role="region"` and `aria-labelledby`.** Once it holds
  focus the browser's own keys scroll it, as #618 logged the arrows
  doing on Monthly Details.
- **A host that fits carries none of the three.** A tab stop that
  scrolls nothing is a stop for nothing, and a named region is a
  landmark a screen reader lists. At each of the 28 calls that open the
  confirm dialog, a message that fits its pane gains nothing: no stop,
  no role, no name. And on a desktop, where the table fits its card,
  Monthly Details stops being a tab stop.
- **Every confirm whose message scrolls has it**, as #617 asked, and not
  the deletion's two alone. The message of *Restore backup?*,
  `settings.confirmRestoreMessage`, is 444 characters in English beside
  its eleven counts. Wherever it scrolls it takes the region, with no
  line of its own.
- **The host is measured, not declared**, because the same host is both
  in turn: a message that fits a desktop's window and scrolls on a
  phone, a table that fits a card at 1024px and runs past it at 320px.
- **Overflow is more than a rounding pixel.** `scrollHeight` and
  `clientHeight` are whole pixels, each rounded on its own, so a box that
  holds its content exactly can read one pixel short of it. Content one
  pixel past the host fits; two pixels past overflows.
- **The name follows its id.** The dialog passes an id Material
  generates, which is an input of `MatDialogTitle` and may change. The
  effect renames a host that is a region at once, and gives a host that
  fits nothing.

### It measures at the first render and on every report of a size

```ts
  /**
   * Measures again on each size report and each change of children, and
   * when focus leaves the host, and hears the host's keys. Built in the
   * render hook, so outside the zone: a report, a blur or a key starts no
   * change detection.
   */
  private watch(): void {
    if (typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function') return;
    const sizes = new ResizeObserver(() => this.measure());
    const observeSizes = (): void => {
      sizes.disconnect();
      sizes.observe(this.host);
      for (const child of Array.from(this.host.children)) sizes.observe(child);
    };
    const children = new MutationObserver(() => {
      observeSizes();
      this.measure();
    });
    const onBlur = (): void => this.measure(true);
    const onKeydown = (event: KeyboardEvent): void => this.toAnEnd(event);

    observeSizes();
    children.observe(this.host, { childList: true });
    this.host.addEventListener('blur', onBlur);
    this.host.addEventListener('keydown', onKeydown);
    this.destroyRef.onDestroy(() => {
      sizes.disconnect();
      children.disconnect();
      this.host.removeEventListener('blur', onBlur);
      this.host.removeEventListener('keydown', onKeydown);
    });
  }
```

- **First in the render hook, which needs no frame.** A host that
  overflows as it is first drawn is a region in the task of that render,
  before any size has been reported.
- **Then on every report of a size: the host's, and each element
  child's.** Content that grows inside a host whose own box stays put
  resizes a child and not the host, so the host's report alone would
  miss it.
- **The children are observed anew whenever one is added or removed**,
  by a `MutationObserver` on the host's child list, which also measures.
- **Its own work wakes neither observer.** Writing the three attributes
  changes no size and no child.
- **Everything is taken off on destroy:** both observers disconnected,
  both listeners removed.
- **What it cannot see** is content that outgrows the host with no
  element child changing size: text that stands in the host with no
  element round it, a descendant that spills out of a child of fixed
  size, one placed out of flow. Neither use has any: the dialog's
  message is a `p` and its field a `mat-form-field`, and the table is
  the container's one child. A new use gives such content an element
  child of its own size.

*Extended by
[0297](0297-five-landings-0201-and-0253-left.md):
the directive has a public `remeasure()`, which measures at once by the same
rule, for a caller that hands focus on in the render its content changed in.
What wakes it by itself is as it was.*

### A region that stops overflowing while it holds focus keeps its stop until focus leaves

Read in the scratch case first: with the `tabindex` taken off a focused
box that no longer scrolls, `document.activeElement` is `body` at once,
in the same task, with a `blur` dispatched, during which the active
element already reads `body`. A box that still scrolls keeps focus
without the attribute, since Chrome focuses a scroller by itself.

So a reader who had the region focused when its content came to fit, in
a window just widened, say, would have focus dropped to the page, and
the next Tab would start from the top of the document, or of the dialog.
`measure` therefore leaves all three on a host that fits while it is the
document's active element, and the `blur` listener measures again with
`focusLeft`, so that the answer does not lean on `activeElement` while a
blur is being dispatched. A host that overflows again before focus
leaves stays a region throughout.

### The dialog's message is the region, named by the dialog's own title

`confirm-dialog.component.html`, the four lines the region changed (the
component imports `ScrollRegionDirective`). A fifth changed after the
browser run, the message's paragraph, which gained the class
`confirm-message` in `3c8febed` (*What the browser runs found*):

```html
  <h2 mat-dialog-title #title="matDialogTitle" class="text-lg font-semibold text-center mb-2">
```

```html
  <mat-dialog-content [appScrollRegion]="title.id">
```

```html
          matInput
          cdkFocusInitial
```

```html
    <button mat-stroked-button [attr.cdkFocusInitial]="data.requireText ? null : ''" (click)="onCancel()">
```

- **The directive stands on `mat-dialog-content` itself**, the element
  the scratch case found scrolling.
- **The name is the title Material already generates an id for.**
  `MatDialogTitle` exports itself as `matDialogTitle` and carries an id,
  `mat-mdc-dialog-title-…`, by which Material names the dialog. The
  template reads it, so the region and the dialog are named by one
  element and no id is invented
  ([../accessibility.md](../accessibility.md#a-dialog-is-named-by-its-title-alone)).
- **The tab order of a confirm whose message scrolls** is the region,
  the field where there is one, the first button, the second. *Confirm*
  waits for the word on a type-to-confirm, so there the order ends at
  the first button until it is typed.
- **The region took no change to the stylesheet**, to
  `ConfirmDialogData` or to any caller. The stylesheet has since gained
  one rule, `.confirm-message { overflow-wrap: anywhere; }`, for a long
  word in a message (`3c8febed`).

### First focus stays where it was, and says so

A confirm dialog's first focus was on its first button, *Cancel* or the
backup offer's *Continue without backup*, and on the field where a
confirm has one. It is on the same element now, in the default pane and
in the phone panes. It needed a change to stay there.

Material's `first-tabbable` gives first focus to the first tab stop in
the dialog, and a region now comes before the buttons. But the focus
trap first asks the dialog for an element carrying `cdkFocusInitial`,
and focuses that one if there is one. So the field carries the
attribute, and the first button carries it whenever there is no field:
`[attr.cdkFocusInitial]="data.requireText ? null : ''"`. With both taken
off, first focus lands on the region:
`first focus, on the first button: Expected <mat-dialog-content … tabindex="0" role="region" aria-labelledby="mat-mdc-dialog-title-a21">...</mat-dialog-content> to be <button …>`.

- **The region is one Shift+Tab back from where a reader starts.**
- **The first button carries the attribute in every confirm**, the ones
  whose message fits among them. It names the element that was first
  already.
- **The region has its `tabindex` when the trap looks.** The directive's
  render hook is registered before the dialog container's own, which the
  container registers once its content is attached. The cases hold the
  outcome, first focus on the button with the region a tab stop before
  it, and not the order of the hooks.

### Monthly Details takes the directive in place of three fixed attributes

`monthly-comparison.component.html`, one line (the component imports
`ScrollRegionDirective`):

```html
        <div class="table-container" [appScrollRegion]="'monthly-details-title'">
```

It was:

```html
        <div class="table-container" tabindex="0" role="region" aria-labelledby="monthly-details-title">
```

The card's title keeps the id `30b249f8` gave it. Nothing else in the
template, and nothing in the stylesheet, changed.

### Home and End scroll a host that overflows sideways only, and stop there

```ts
  /**
   * Home and End on the host itself, with nothing held, while it overflows
   * sideways and not downward, read as the key comes: scrolls to that end
   * of the line and cancels the press. The end is asked for as the whole
   * scroll width, which the browser holds to the last position there is;
   * right to left the start is 0 and the end lies below it.
   */
  private toAnEnd(event: KeyboardEvent): void {
    if (event.target !== this.host) return;
    if (event.key !== 'Home' && event.key !== 'End') return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (this.overflowsDownward() || !this.overflowsSideways()) return;
    const end = getComputedStyle(this.host).direction === 'rtl' ? -this.host.scrollWidth : this.host.scrollWidth;
    this.host.scrollTo({ left: event.key === 'Home' ? 0 : end, behavior: 'instant' });
    event.preventDefault();
  }
```

- **Only where the browser would spend the keys elsewhere:** on a host
  that overflows sideways and not downward. On a host that overflows
  downward, alone or both ways, Home and End are the browser's own keys
  for its top and its bottom, and they are left to it. The dialog's
  message is such a host, so the directive takes no key there.
- **Only on the host itself.** A key from a control inside the host is
  that control's.
- **Only with no modifier held.** Ctrl, Meta, Alt and Shift each make
  the press another command.
- **The overflow is read as the key comes**, not when the host was first
  rendered.
- **At once.** `behavior: 'instant'` moves the host in the task of the
  keydown, whatever `scroll-behavior` its stylesheet gives it.
- **The press is cancelled**, which is what keeps the page where it is.
- **End asks for the whole `scrollWidth`**, and the browser holds it to
  the last position there is, `scrollWidth - clientWidth`.
- **The ends are the line's, not the window's.** Where the host's
  computed `direction` is `rtl` its start is 0 and its end lies below 0,
  so End asks for the scroll width negated.
- **No other key is taken.** The arrows, the page keys and Space stay
  the browser's.
- **The keys share `watch` with the observers**, so the listener is
  added in the render hook, outside the zone, and a key starts no change
  detection.

### What a spec's key shows

A key a spec sends is synthetic. `pressKey`
(`src/app/core/services/testing/key-press.ts`,
[../testing.md](../testing.md#one-helper-per-job)) dispatches a `keydown`
that bubbles and can be cancelled, and presses a native button by its
click. It scrolls nothing and moves no focus. It now takes `Home` beside
`Enter`, Space and `End`, and its JSDoc says what a scroll region makes
of the two: what the browser would have scrolled is read from whether
the keydown came back cancelled.

So the cases can show three things of Home and End: that the directive's
listener heard the key, that it moved the host by its own `scrollTo`,
read from `scrollLeft` in the same task, and that it cancelled the
press. They cannot show that the page behind the host stays put under a
real key, that an arrow scrolls a focused region, or where a real Tab
goes. Those were the browser's to read, and journeys 173 and 174 read
them, with the pane out of view (*What the browser runs found*).

### Where it is held

**The directive, 21 cases**, in
`src/app/shared/directives/scroll-region.directive.spec.ts`, 13 in
`e281f787` and 8 in `c662cf72`. The probe is a scroller in a 200px frame
that hides what leaves it, with 8px of room on every side. The case sets
the scroller's height and the height of each block in it, so geometry
alone decides every case and no face is read.

1. *gives a host that fits no tab stop, no role and no name, at its
   first render and once its sizes have been reported*
2. *makes a host that overflows downward a tab stop and a region named
   by the element whose id it was given, at its first render, before any
   size is reported*
3. *takes all three away when a block leaves and the rest fits, and
   gives them back when the block returns*
4. *follows a block that grows and shrinks inside a host whose own box
   stays as it was, with no node added or removed*
5. *takes them away when the host grows to hold what it has, its content
   untouched, and gives them back when it shrinks*
6. *watches a block added after the first render: when that block later
   grows, the host becomes a region*
7. *reads content one pixel past the host as fitting, since both sizes
   are rounded, and two pixels past as overflowing*
8. *passes axe's scrollable-region-focusable on a host that overflows, a
   rule the same host fails with the three attributes taken off it by
   hand*. The failure reads
   `['scrollable-region-focusable (1): .scroller']`, so the pass is not
   an empty one.
9. *keeps the tab stop while the region itself holds focus and stops
   overflowing, so focus does not fall to the page, and gives it up when
   focus leaves*
10. *keeps a region that overflows again before focus leaves it, and
    after*
11. *names the region by the new element when the id it is given
    changes, and gives a host that fits nothing for it*
12. *stops watching sizes and nodes, and listening for keys and for
    focus leaving, when it is destroyed*
13. *draws the app's focus outline round a region a key focused, which
    its own overflow does not cut, and reads a parent that hides
    overflow at the region's edge as cutting it*

Eight are in a describe nested in that one, *Home and End*:

14. *scrolls a host that overflows sideways only to its end on End and
    to its start on Home, in the task of the keydown, and cancels each
    so nothing behind the host scrolls*
15. *takes End to the left end and Home to the right in a host laid out
    right to left, where the start is 0 and the end lies below it*
16. *leaves both keys to the browser on a host that overflows downward,
    alone or with a sideways overflow too: there they are the browser's
    own keys for its top and its bottom*
17. *takes neither key from a control inside the host, whose own keys
    they are*
18. *takes neither key held with a modifier: Ctrl, Meta, Alt and Shift
    each make it another command*
19. *takes no other key: the arrows, the page keys and Space stay the
    browser's*
20. *takes no key on a host that fits*
21. *answers by what the host overflows when the key comes, not when it
    was first rendered*

**The confirm dialog, 32 new cases and the 12 it had**, in
`confirm-dialog.component.spec.ts`: 28 in `e281f787`, and 4 in
`ce4690c5`, after the browser run. The new ones are in a
describe of their own, *ConfirmDialogComponent, opened through MatDialog
under the app's options*, which opens the dialog as the app does, `data`
alone, under `provideAppDialogs()`.

Twenty-four are two pane widths, 288 and 320, by six readings, en, ja
and tc at text sizes 1 and 1.3, by the deletion's two confirms, with the
catalogs' own words. The English ones are titled *scrolls the message of
the deletion's backup confirm, and nothing else, as a tab stop named by
the title, before the buttons, in a 288 by 576 pane (en, text size 1),
with first focus on the first button*, and so on for the warning, the
other width and the other size. The Japanese and Chinese ones are
titled *holds the message of the deletion's backup confirm to a tab stop
named by the title, before the buttons, exactly when it scrolls, and
scrolls nothing else, in a 288 by 576 pane (ja, text size 1), with first
focus on the first button*, and so on. Each reads:

- first focus, on the first button;
- the pane's width, and its height within its cap, and at its cap where
  the message must scroll;
- that nothing between the message's container and the pane scrolls;
- the three attributes and `tabIndex` on the container, a region
  exactly when it scrolls;
- the region's name, equal to the title's words;
- the tab stops in order;
- the title and both buttons where they stood after the message is
  scrolled to its end, and inside the pane;
- the message's last line in view;
- axe's `scrollable-region-focusable` over the dialog.

Four are pins:

- *gives a short message no region in the default pane: no tab stop, no
  role, no name, and one tab stop fewer than a confirm whose message
  scrolls (pin)*
- *puts first focus on the first button of a confirm with no field, in
  the default pane, whether its message fits or scrolls there (pin)*
- *puts first focus on the type-to-confirm field, in the default pane
  and in a phone pane, and still when the message above the field
  scrolls and the region holding it is a tab stop (pin)*
- *draws the app's focus outline round a scrolling message a key
  focused, 3:1 or better on the dialog and cut by nothing round it, in
  every palette*

Four hold a message that quotes a long word (`ce4690c5`), two by the two
pane widths, in en at text size 1. Their confirm is the transaction
list's *Delete Transaction*, in its own sentence, quoting a URL
(`quotedUrlConfirm`):

- *breaks the long word of a message that quotes a URL, so the message's
  container has nothing to show sideways and the words end inside it on
  more than one line, in a 288 by 576 pane*, and in a 320 by 576 one.
  The words' own edges are read through a Range (`wordsOf`): the
  paragraph is a block as wide as its container, and an unbroken word
  spills out of it without widening it, so the paragraph's right edge
  alone passes before the fix and after.
- *gives a message that quotes a URL no region once its long word breaks
  and it fits: no tab stop, no role, no name, the two buttons the only
  stops and first focus on the first, in a 288 by 576 pane*, and in a
  320 by 576 one. It also holds the message inside its container from
  top to bottom, so it cannot pass on a message that scrolls downward.

Before `3c8febed` the four failed and the other 40 passed, with
`the message's container: 349 wide inside, 272 shown: Expected 349 to be less than or equal 273.`
in the 320px pane and
`Expected $.tabindex = '0' to equal null. Expected $.role = 'region' to equal null.`
With the rule taken out again and the class left on the paragraph, the
same four failed with the same lines. The pinned face lays the URL's
line 349px wide, where the app's own read 300 in 272: one defect, in a
wider face. The file then ran 44 of 44, twice.

**Monthly Details, 3 new cases and the one it had**, in
`monthly-comparison.component.spec.ts` (`c662cf72`), 60 in the file:

- *scrolls Monthly Details to Balance on End and back to Month on Home,
  in a 287px host with a phone's columns, each key cancelled so the page
  behind the table stays put*. The region is a tab stop named
  *reports.monthlyDetails*; *Balance*'s far edge stands out past the
  container before any key; End is cancelled and reads `scrollLeft`
  equal to `scrollWidth - clientWidth`, with *Balance* whole inside the
  container; Home is cancelled and reads 0, with *Month*'s near edge
  inside.
- *draws the app's focus outline whole round the Monthly Details region
  a key focused in a 287px host: nothing round the container cuts it*
- *gives the Monthly Details table no tab stop, no role and no name in a
  1280px host, where it fits in the widest face a run draws it in, and
  takes no key there; the same table becomes a region when the host
  narrows to 287px and gives that up when it widens*
- The case 0207's row names, *lets the keys reach the table a phone
  scrolls sideways, as a region named by its card's title*, keeps every
  assertion and gains a `TestBed.tick()`. It passed against the new
  template before it had the line.

**`pressKey`'s Home**, in `key-press.spec.ts` (`c662cf72`), 4 in the
file: *presses nothing on Home: it only moves, and whatever takes it on
the way can cancel it*, and the legacy codes case now reads
`[13, 32, 35, 36]`.

**A helper, `outlineClippedBy(el)`**, in
`src/app/core/services/testing/focus-indicator.ts` (`e281f787`): the
ancestors that cut the focus outline an element draws round itself. An
outline is drawn outside the border box, `outline-offset` away and
`outline-width` thick, so the element's own overflow cuts none of it and
the first box that can is its parent. `clippersOf`'s loop moved into a
private `cutBy` the two share. Case 13 holds that the helper can fail:
with the frame at the region's own edge it names `div.frame.tight`.

**Red first.** On a directive that did nothing and the dialog's template
as it was, 30 of the 45 cases the two specs then had failed. In the
specs' final shape, against a directive that never finds an overflow, 35
of 53 failed. Among the lines:

- `Expected $.tabindex = null to equal '0'. Expected $.role = null to equal 'region'. Expected $.labelledby = null to equal 'probe-title'.`
- `a tab stop: Expected -1 to be 0.`
- `its name, the title's words: Expected 'A line of the message A line of the message A line of the message' to be 'Monthly Details'.`
- `axe over the dialog: Expected $.length = 1 to equal 0. Unexpected $[0] = 'scrollable-region-focusable (1): mat-dialog-content' in array.`
- `the tab stops, in order: Expected $.length = 2 to equal 3. Expected $[0] = 'Cancel' to equal 'region'.`
- `one more, the region: Expected 0 to be 1.`
- `the size observer: Expected spy disconnect to have been called once. It was called 0 times.`

For the keys, with the new cases written, the directive without keys and
Monthly's old template, 8 of 85 failed over the three specs:

- `End, cancelled: Expected false to be true.` and
  `End, read at once: scrollWidth less clientWidth: Expected 0 to be 316.`
- `End: as far below 0 as the content runs past the host: Expected 0 to be -316.`
- `the host's own listeners, taken off: Expected $.length = 1 to equal 2. Expected $[1] = undefined to equal 'keydown'.`
- Monthly: `End: scrollWidth less clientWidth: Expected 0 to be 595.`,
  `Balance's far edge, inside the container's: Expected 866.203125 to be less than or equal 271.5.`,
  and in the wide host (1024px when this was read)
  `Expected $[0] = '0' to equal null. Expected $[1] = 'region' to equal null. Expected $[2] = 'monthly-details-title' to equal null.`
  with `no tab stop: Expected 0 to be -1.`

Green in red by their nature: the host that fits, the three outline
readings, the first-focus pins, the dialog's twelve older cases, the
host that overflows downward, the other keys and `pressKey`'s own cases.
The outline cases pass on a scroller with no `tabindex` because Chrome
focuses one and the global `:focus-visible` rule draws on anything
focused. What they hold is that nothing round the region cuts the
outline.

**The first set of mutations**, over the directive's and the dialog's 53
cases, each put back:

1. **The attributes set always:** 11 failed, among them
   `a short message's container: Expected $.tabindex = '0' to equal null.`,
   the two Chinese messages that fit a 320px pane at size 1, and eight
   of the directive's cases.
2. **No `cdkFocusInitial`:** 25 failed, with the line under *First focus
   stays where it was*.
3. **No hold while focused:** 1, with
   `focus, still on the region: Expected <body>...</body> to be <div … class="scroller" …>`.
4. **No `blur` listener:** 1, with
   `once focus has left: Expected $.tabindex = '0' to equal null.`
5. **No measure in the render hook:** 6, all in the directive's spec,
   with
   `read in the task of the render, before a frame could report a size: Expected $.tabindex = null to equal '0'.`
   The dialog's cases wait two frames before they read, so they do not
   hold the first measure. The probe does.
6. **The children not observed:** 2, with
   `the added block, grown: 130px in 100px` and `80px in 100px again`.
   At first this one failed nothing (*Departures*).
7. **The children not observed anew after a node change:** 1.
8. **No node observer:** 2.
9. **`ROUNDING_PX` 0:** 1, with
   `one pixel past: Expected $.tabindex = '0' to equal null.`
10. **No disconnect on destroy:** 1.
11. **No effect on the id:** 1, with
    `the new id: Expected $.labelledby = 'probe-title' to equal 'other-title'.`

**The second set**, over the 85 cases of the directive's, Monthly's and
`pressKey`'s specs, each put back:

1. **Monthly's template as it was**, three fixed attributes and no
   directive: 2 failed, the End and Home case and the 1024px case. The
   case 0207's row names passes either way.
2. **The attributes set always:** 9, the 1024px case and eight of the
   directive's.
3. **No test of the target:** 1, with
   `End on the control inside: Expected true to be false.` and
   `Expected 316 to be 50.`
4. **Home and End handled on a host that overflows downward too:** 2,
   with `End, both ways: Expected true to be false.`
5. **Handled with no overflow check at all:** 4.
6. **Handled on a host that fits:** 3.
7. **No `preventDefault`:** 6, with
   `End, cancelled: Expected false to be true.`
8. **The right-to-left sign left out:** 1.
9. **No test of the modifiers:** 1, with
   `End with ctrlKey: Expected true to be false.`
10. **Any key taken:** 1, with `"ArrowLeft": Expected true to be false.`
11. **`behavior: 'smooth'`:** 4, with
    `End, read at once: … Expected 0 to be 316.`
12. **Home and End swapped:** 4.
13. **The keydown listener left on at destroy:** 1.
14. **Home's legacy code wrong:** 1.

**Green.** The four specs ran 125 of 125 together, twice: the
directive's 21, the dialog's 40 as it then stood, Monthly's 60 and
`pressKey`'s 4. Since `ce4690c5` the dialog's spec holds 44. With
`monthly-comparison.overflow.spec.ts`, `reports.component.spec.ts`,
`reports.overflow.spec.ts` and `focus-when-rendered.spec.ts` they ran
213 of 213; at the tree of `e6848c53`, the specs as they were, 179 of
179. `npm run build` passed before each `fix:` commit, which is where a
template's bindings are type-checked.

**The other users of the confirm dialog.** The six specs that name
`ConfirmDialogComponent`, those of `transaction-preview-table`,
`household-members`, `household-plans`, `household-setup`,
`transaction-form` and `transaction-list`, ran with the dialog's, the
directive's and `focus-indicator.spec.ts`: 1465 of 1465. The other
twelve callers open it through a `MatDialog` their specs stub, and ran
in the whole suite.

**The whole unit suite**, once after `c662cf72` (`npm run test:ci`), ran
13531 of 13531: the 13478 before this record and 53 more, 41 for the
dialog's region (13 and 28) and 12 for the keys (8, 3 and 1).

**Focus after a Retry, 2 cases**, in `src/app/failed-reads.spec.ts`
(`facde241`), describe *A period's read that fails at its listener
(#564)*, *under Reports*:

- *hands focus to Monthly Details' scroll region on Retry in a page too
  narrow for the table, where the region is the body's first control*.
  In a 320px host the table runs past its container, the container
  carries `tabindex="0"` and is the first control in the tab's body, and
  focus is on it.
- *hands focus to the Monthly tab's label on Retry in a page the table
  fits, where its container is no tab stop and the body has no control*.
  In a 1100px host the container has no `tabindex`, and focus is on the
  tab's label.

Both passed with the product code as it stood. In the narrow page the
container is already a tab stop when the focus helper looks, though the
directive's hook and the helper's run in the same phase of one render:
Angular 22.2.7 adds a view's render hooks to its ordered set at the end
of that view's own refresh, children before parents
(`addAfterRenderSequencesForView`, at the end of `refreshView`). The
directive's hook belongs to the view that holds the container and the
helper's to the view that holds the Reports host, so the directive
measures first. Two mutations, each put back. With the directive's first
measure moved to the later `read` phase the first case failed, focus on
the tab's label where the container was expected. With Monthly's
template back at three fixed attributes the second failed with
`the container, a tab stop: Expected true to be false.` The file ran 74
of 74, and `npm run test:ci` 13533 of 13533 over the tree of `cd4465c9`.
Both of the whole suite's totals are of trees before `ce4690c5`, whose
four cases are in neither.

**On the emulators, 2 cases.**

- `src/app/dialog-sizes.smoke.spec.ts`, *scrolls the message of each of
  the account deletion's two confirms as a tab stop named by the title,
  first focus on the first button, in a 288 by 576 pane opened from
  /data, and leaves the account and its data in the emulator once both
  are cancelled*. A profile and one row are seeded and *Delete Account*
  pressed on the real `/data`. For the backup offer and then the
  warning: first focus is on the first button, the pane is 288px wide
  and no taller than its cap, the message scrolls in a tab stop and
  region named by the title, the region stands before the buttons in
  the tab order, focus is still on the first button, and axe's
  `scrollable-region-focusable` finds nothing. Both are then cancelled,
  and the emulator still holds the signed-in account, its profile and
  its one row. With `[appScrollRegion]` taken off the dialog's
  `mat-dialog-content` it failed for both confirms, with
  `the message's container, a tab stop: Expected -1 to be 0.` and axe's
  `Expected $.length = 1 to equal 0.`
- `src/app/phone-rows.smoke.spec.ts`, *moves Monthly Details to its far
  edge on a dispatched End and back on a dispatched Home, each keydown
  coming back cancelled, on /reports?tab=monthly over three seeded
  months in a 280px page at a phone's breakpoint*. Rows are seeded in
  the two months before this one and the three-month period chosen by a
  click. The table has three rows with the seeded figures, and its
  container is a region named by the card's title that overflows
  sideways only. End comes back `defaultPrevented` with `scrollLeft` at
  the far end and *Balance* in view, and Home likewise at 0 with *Month*
  in view. With `event.preventDefault()` out of the directive it failed
  with `End, cancelled: Expected false to be true.` and
  `Home, cancelled: Expected false to be true.`

### What was read

Every figure here was read in Karma, in Chrome Headless, in a window of
756 by 413px on one Mac, by the committed cases or by probes that were
not kept, the scratch case among them. Verdana is pinned on the dialog's
pane, since Karma serves no fonts
([../testing.md](../testing.md#karma-serves-no-fonts)); it has no
Japanese or Chinese glyphs, which come from the Mac's own face.

**The message in a phone's pane.** The content's `scrollHeight` in its
`clientHeight`, in px, the dialog opened through `MatDialog` under the
app's options:

| Message | Text size | 288 by 576 pane | 320 by 576 pane |
|---|---|---|---|
| en, backup | 1 | 520 in 201 | 440 in 201 |
| en, backup | 1.3 | 1066 in 42 | 832 in 133 |
| en, warning | 1 | 620 in 213 | 520 in 213 |
| en, warning | 1.3 | 1222 in 116 | 988 in 158 |
| ja, backup | 1 | 400 in 159 | 320 in 213 |
| ja, backup | 1.3 | 702 in 27 | 624 in 69 |
| ja, warning | 1 | 480 in 213 | 380 in 261 |
| ja, warning | 1.3 | 832 in 116 | 728 in 116 |
| tc, backup | 1 | 280 in 213 | fits, in a pane 551px tall |
| tc, backup | 1.3 | 494 in 158 | 442 in 158 |
| tc, warning | 1 | 360 in 261 | fits, in a pane 563px tall |
| tc, warning | 1.3 | 624 in 158 | 546 in 206 |

**The default pane, before and after the change: every box identical to
0.01px.** Read for a short confirm with no icon (the pane 480 by 239), a
short one with an icon (480 by 303) and a type-to-confirm (480 by 311):
the title, the content, the message, the field, the actions and both
buttons each stand where they stood. In Karma's window the deletion's
two messages scroll in the default pane too, because the window is 413px
tall and the pane's cap is `90vh`, 371.69px: the warning's content is
432 by 88.69 round a message 300px tall, and the backup's 432 by 40.69
round 240px. After the change those two containers carry
`tabindex="0" role="region"`, and the three short ones carry nothing.

**The outline**, by computed style after
`FocusMonitor.focusVia(el, 'keyboard')`, with `:focus-visible` matching.
On the probe: `solid`, 2px wide, `outline-offset` 2px, in
`--color-primary`, cut by nothing with 8px between the region and its
frame. On the dialog's scrolling message, in every palette: the same,
3px wide under high contrast, 3:1 or better against the dialog it is
drawn over, and cut by nothing, since the content stands 24px inside the
surface, the nearest box that clips. On Monthly Details at 287px: the
same four values, cut by nothing.

**The keys on the probe.** A block 500px wide in a scroller 184px wide:
End reads `scrollLeft` 316 in the task of the keydown, with the block's
far edge at the host's, and Home 0. With `dir="rtl"` on the frame the
host's computed direction is `rtl`; at rest `scrollLeft` is 0 with the
block's right edge at the host's right; End reads `-316`, the block's
left edge at the host's left; Home reads 0 again.

**Monthly Details under the stub.** The spec's translator echoes a key,
and the keys do not wrap, so in the 287px host the table is 850px wide
and `scrollWidth - clientWidth` reads 595. The figure in the app, 300 at
320px when #618 read it, is a browser's: journey 174 read 284 at 320 by
640 and 229 at 375 by 667, over a table of one row.

## What was rejected

- **A fixed `tabindex="0"` on every confirm dialog's content.** One
  attribute in the template and no directive. But 28 calls open that
  template, and a message that fits its pane, as a one-line *Are you
  sure?* does, would stand behind a tab stop that scrolls nothing,
  before its buttons, and a region named as its dialog is. First focus
  would move onto it besides. It is what Monthly Details was.
- **Two shorter messages**, #617's other offer. At Extra large in a
  288px pane the English backup message has 42px of room, a line or
  two. No message that says what a backup cannot carry fits that, and
  what fits in one language and one face does not in the next.
- **The dialog's surface as the scroller.** Let the whole dialog scroll,
  and axe passes it: a scroller that holds a button has focusable
  content. But the title and the buttons then scroll away with the
  message, which is what `2caf397e` put right, when the actions row fell
  off a short screen.
- **First focus on the region.** The same dialog would open on its
  message in a short window and on its first button in a tall one, by
  the window's height and the text's size. And a type-to-confirm would
  open on a message with its field a Tab away. The region is one
  Shift+Tab back.
- **`cdkScrollable`.** `mat-dialog-content` already carries it:
  Material 22.2.7 declares `CdkScrollable` among the content's host
  directives. It registers the scroller with the CDK's scroll dispatcher
  and sets no `tabindex`, no role and no name, and hears no key.
- **The arrows alone, and the docs saying so**, #618's first offer. End
  would still reach a focused region and move the page behind it. A key
  pressed on one thing would go on scrolling another.
- **The arrows and the page keys handled too.** The browser already
  scrolls a focused region by the arrows, by its own step, 40px a press
  as #618 logged. Handling them, and the page keys with them, would put
  a copy in place of the thing itself. Home and End are taken only where
  the browser spends them elsewhere.
- **A smooth scroll.** A key that asks for an end is answered at once,
  and the cases read the end in the task of the keydown. A scroll that
  asks for `smooth` by name would also move over frames under the app's
  reduced-motion class: `src/styles.scss` sets `scroll-behavior: auto`
  on everything there, which answers a scroll that names no behaviour.
- **Host bindings, and listeners declared in the directive's `host`.** A
  binding is written by change detection, so each size report would have
  to set a signal and start a round of it to move three attributes of
  one element, and a `(keydown)` declared there would start one for
  every key pressed in the host. Written and added by hand in the render
  hook, outside the zone, a report, a blur or a key starts none.
- **A region with no overflow check on Monthly Details**, what
  `30b249f8` gave it. On a desktop the table fits, and its container was
  a tab stop that scrolled nothing and a landmark for a table that needs
  none.

## Consequences

- **A message that scrolls can be reached.** In a pane too short for a
  confirm's message the message is a tab stop before the buttons, named
  by the dialog's title, and axe's rule passes the dialog.
- **At Extra large in a 288px pane the message's window is a line or
  two.** 42px for the English backup message and 27px for the Japanese,
  133 and 69 in a 320px pane, since the title and the stacked buttons
  take the room. The region makes it reachable. It is still a window of
  42px on 1066px of text.
- **A confirm whose message scrolls has one more tab stop**, and a
  screen reader's list of regions holds it under the dialog's own name.
  The dialog and the region inside it are named by the same words.
- **A message within 20px of its room is a region for one frame.**
  Material marks a dialog that has an actions row with a class,
  `mat-mdc-dialog-container-with-actions`, that lands a pass after the
  first render and takes 20px of bottom padding off the content. So the
  Chinese warning at size 1 in a 320px pane overflows at its first
  render and fits a frame later, and the directive follows it: a region,
  then not. First focus is not touched, since the button carries
  `cdkFocusInitial`.
- **On a desktop Monthly Details is no tab stop**, and no region. A
  keyboard reader passes the table without a stop that scrolled nothing.
- **On a phone Home and End move the table**, to *Month* and to
  *Balance*, and each press is cancelled. Under a real End and a real
  Home the page behind it stays put: journey 174 read `.main-container`
  at the same place before and after each, with the pane out of view
  (*What the browser runs found*).
- **Focus after a Retry on Reports' Monthly tab moves on a page the
  table fits.** `focusAfterRetry` hands focus to the first control in
  the body of the tab shown and, where the body has none, to the tab's
  own label
  ([0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md),
  [../page-states.md](../page-states.md#retry-and-focus)). Among the
  controls it looks for is `[tabindex="0"]`, and Monthly's container
  answered at every width. A table that fits is no tab stop now, so
  there focus takes the tab's label, which is 0214's own next choice.
  Where the table scrolls, the container is still the body's first
  control. Two cases in `src/app/failed-reads.spec.ts` (`facde241`) hold
  both, under *A period's read that fails at its listener (#564)*,
  *under Reports*: *hands focus to Monthly Details' scroll region on
  Retry in a page too narrow for the table, where the region is the
  body's first control*, in a page 320px wide, and *hands focus to the
  Monthly tab's label on Retry in a page the table fits, where its
  container is no tab stop and the body has no control*, in one 1100px
  wide. 0214's order is not changed, and `reports.component.ts` is not
  touched.
- **A region that fits while it is focused stays a tab stop until focus
  leaves.** For that long the host is a stop that scrolls nothing.
- **A browser with no `ResizeObserver` or no `MutationObserver` gets the
  first measure and nothing after it**, no keys among it, since the keys
  share `watch` with the observers.
- **A pane that draws no frames delivers no size reports.** There only
  the first measure runs. A browser run that reads a region after a
  resize has to keep its pane in view. Journeys 173 and 174 were read
  with the pane out of view, and neither read a region after a resize:
  that reading is still to be made, in view.
  Read in view on 2026-12-23, over tree `c328c1ba`: with focus on Monthly
  Details' region at 320px the window was widened to 1024 by 768 without a
  load. The table then fits, and the region kept its three attributes
  while it held focus and dropped them once a real Shift+Tab took focus
  off it; narrowed to 320px again it took them back. The page drew 25
  frames in 400 ms each time.
- **The initial bundle grew by about 2.19 kB.** The build's warning that
  the initial bundle is over its 2.442 MB budget
  ([../performance.md](../performance.md#the-budget)) read 86.77 kB over
  before, 88.50 kB after the dialog's change and 88.96 kB after
  Monthly's: the directive and its two uses. The overrun is older than
  this record.

## Departures from the issues and the plan

- **Two pane widths are read, 288 and 320.** #617's box is 288 by 576, a
  320px window less a 16px gutter a side. Since 0211 a 320px window
  gives a 320px dialog. Both are read.
- **The Japanese and Chinese cases do not require a scroll.** Their
  glyphs come from the machine's own face, and the Linux runner's is
  narrower; the Chinese messages already fit a 320px pane at size 1 on
  this Mac. Those cases hold the container to a region exactly when it
  scrolls, and to no region when it does not. The English cases require
  the scroll: both messages run to twice the room and more at either
  size, in any face.
- **The pane is sized through the overlay container's
  `--dialog-width-standard` and `--dialog-max-width`, and
  `maxHeight: '576px'` in the open config.** The two variables are the
  ones a pane reads its width from, laid on the overlay container as the
  phone rule lays them on the root, and Karma's window is 413px tall, so
  the stylesheet's own cap would give 371.69px. The lint guard of 0211,
  which refuses a width in an `.open(...)` literal, covers product code
  and not specs.
- **The emulator case opens the confirms through the app's own call**,
  so it has no open config to set. It lays the 576px cap on the pane's
  inline `max-height` once the app has opened it, and the pane's width
  through the same two variables. *Both cancelled* is *Continue without
  backup* on the backup offer, its cancel answer, which leads on to the
  warning, and then *Cancel* on the warning: Escape on the first would
  end the flow before the second confirm opened.
- **A helper was added to `focus-indicator.ts`**, `outlineClippedBy`,
  with `clippersOf`'s loop moved into a `cutBy` both share.
- **The id is followed by an effect**, since the dialog's is an input of
  Material's and may change.
- **The attributes are written on the element and the listeners added by
  hand, in the render hook**, not as host bindings.
- **End asks for the whole `scrollWidth`**, and the cases read
  `scrollWidth - clientWidth`.
- **The End and Home case renders a phone's four columns**, with the
  breakpoint stub set to a phone's, where *Balance* is the last column,
  as on the phone #618 read. The older region case keeps its five.
- **The wide host is 1280px, the host's own width**, set by style in
  Karma's 756px window. The case also narrows it to 287px and widens it
  again. It was first 1024px, and the runner failed it: the spec's
  stand-in for the number pipe prints a change unrounded
  (*11.11111111111111%*), so the table of the spec needs 973px in PT
  Sans, which a Mac draws it in, and 1070px in the runner's face, against
  the 992px a 1024px host leaves the container. Verdana forced on every
  element reads 1076px on a Mac and stands in for the runner. The app's
  own table rounds the change and needs 500px.
  *Narrowed by
  [0311](0311-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
  a case reads the table with its change rounded. With real words and
  figures it needs 600px in Verdana and 537px in Arial, more than the
  500px above, which is its least width.*
- **Modifiers are built in the directive's spec**, by a local `keydown`
  helper. `pressKey` gained Home and nothing else.
- **No existing assertion moved into either `fix:` commit.** The plan
  allowed for it, and none was red.
- **The keys and the observers share `watch`** (*Consequences*).
- **More than the plan asked of the directive.** The plan had it measure
  after the first render and on each `ResizeObserver` report. It also
  watches each element child and the child list, holds its three
  attributes while it is focused, and reads the host's direction. And
  the two cases of `facde241` are no part of the plan.

Four findings on the way changed a case or the probe:

- **Karma's scrollbar hid a gap in the probe.** With the children not
  observed, no case failed at first. Karma's Chrome draws a classic
  scrollbar that takes room from the scroller, so content that began to
  overflow narrowed the host's own content box, and the host's own size
  report covered for the missing one. The probe's scroller now draws no
  scrollbar (`scrollbar-width: none`), as a phone lays its own over the
  content, case 4 asserts that `clientWidth` equals `offsetWidth`, and
  the mutation fails two cases.
- **Material marks a dialog that has actions a pass late**
  (*Consequences*). The dialog spec's `open` waits two frames before it
  reads.
- **The render hook ran under `fixture.detectChanges()`.** The house
  rule is that it runs no `afterNextRender` and a spec calls
  `TestBed.tick()`. Here it ran: the probe without the tick passes 13 of
  13, and Monthly's older region case passed against the new template
  before it had the line. The specs keep the tick, and nothing leans on
  it.
- **The table is 850px wide under the stub**, not 500 (*What was read*).

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators, [journey 173](../e2e.md#173-the-deletions-dialogs) for the
dialogs and [journey 174](../e2e.md#174-monthly-details-keys) for the
table, in en at text size 1 unless a line names another. Every key was
a real one. The account was never deleted: the second dialog was left
by *Cancel*.

**Both readings were taken with the pane out of view**, so both are
diagnostic-grade. In the first the page drew two or three frames a
second at 320px and none at 375px. In the second, of the final code
tree, `ce4690c5`, it drew 3 to 8 a second, and each key was given 3 s
before its reading. What they read is the DOM, focus, the scroll
positions and axe's rule; the one painted thing, the region's ring, is a
shot from such a pane. So #617's criterion on real keys and #618's, the
page staying put under a real End and a real Home, are met by readings
taken out of view, twice, and by none taken in view.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 25
frames in 400 ms: both criteria are met by real keys read within a second
of the press. In the deletion's dialogs the region took focus by a real
Shift+Tab, ArrowDown moved the message 40px, End took it to its end (108
of 108 at 320px on this tree, the 40 read in the instant after the key
being the scroll still running) and Home to 0. On the Monthly tab End and
Home moved the table to 284 and to 0 with the page still at 914 at 320px,
and at 859 at 375px. Two things read differently. A real ArrowUp and
ArrowDown on the table's region move the page behind it by 40px, the
region having nothing to scroll downward; the earlier readings had them
moving nothing. And at 375 by 667 *Delete this account?* now scrolls,
340px in 308px, and so is a region there: the confirms' buttons stack
below 480px since `e9bcadb4`. The figures are in the two journeys' own
paragraphs.

**The deletion's two dialogs at 320 by 640.** *Delete Account*, by a
real Enter, opens *Export a backup first?*: the pane 320 by 576, the
message scrolling, 360px in 244px; `mat-dialog-content` with
`tabindex="0"`, `role="region"` and an `aria-labelledby` that is the
title's id, so named *Export a backup first?*; the title and both
buttons inside the pane; first focus on *Continue without backup*; and
axe's `scrollable-region-focusable` at 0 violations and 1 pass. A real
Shift+Tab puts focus on the region, which matches `:focus-visible`; in
the first reading a shot shows its ring. ArrowDown scrolls it from 0 to
40, and End takes it to its end, 116; `.main-container` stays at 3859.
*Delete this account?*: the pane 320 by 576, the message 440px in 324px,
the same three attributes, its name its own title, *Cancel* and
*Continue* inside the pane, first focus on *Cancel*, axe's rule clean
with 1 pass. Shift+Tab puts focus on the region; End, a trusted keydown
that nothing prevents, scrolls it from 0 to 116, its end, and Home to 0;
Page Down and the arrows at the end move nothing. Tab reaches *Cancel*,
and Enter closes it: no dialog and no progress bar, focus back on
*Delete Account*, the page still `/data` and still signed in. The second
reading agrees wherever it read.

**One key press the first reading did not pass.** In the first dialog,
End pressed straight after ArrowDown left the message at 40 of 116px.
The second reading, taken 3 s after the key, read 116 of 116. The 40 was
read before the slow pane had drawn the scroll, and is not the app's.

**At 375 by 667 both dialogs fit**, 280 of 280px in a pane of 375 by 580
and 340 of 340px in one of 375 by 592: neither content carries a
`tabindex`, a role or a name, axe's rule finds no violation, and first
focus lands as at 320px, in both readings.

**F1, a confirm that quotes a long word scrolled sideways.** At 320 by
640 the *Delete Transaction* confirm for the audit seed's long-URL row
quotes the URL in its message, and the URL did not break: the content
was 300px wide inside the 272px shown. `appScrollRegion` marks a content
that overflows either way, so it had become a region, with a `tabindex`,
a role and a name, for a message that fitted downward, 100 of 100px.
Fixed by `3c8febed`: the message's paragraph carries the class
`confirm-message`, and `confirm-dialog.component.scss` gives it
`overflow-wrap: anywhere`. `ce4690c5` holds it with four cases (*Where
it is held*). Read again after the fix: the pane 320 by 352, the content
100 of 100px tall and 272 of 272px wide, with no `tabindex`, role or
name, and axe's rule at 0 violations; the second reading read 272 of
272px and no region again. At *Extra large*, in the first reading, the
same confirm's pane is 320 by 559 and its content 258 of 258px wide and
182 of 182px tall, and no region. The message's width was not read on
`main`.

**The other dialogs at 320 by 640**, in the first reading, with axe's
rule run over the whole document while each was open: *Edit
Transaction*, whose content scrolls 1242px in 370px, 0 violations and 1
pass; *Add Transaction*, 1238px in 370px, clean; Smart Search, which
fits, clean; the Command Palette, 1073px in 503px, clean; and
`/transactions` with its filters panel open, 0 violations and 8 passes.
Not opened for the rule: the budget form, the goal form and *Add
Category*.

**A window 568 by 320.** In the second reading of
[journey 166](../e2e.md#166-a-long-notice), the same *Delete
Transaction* confirm, in a window 320px tall, overflows downward, its
content 512 of 512px wide, and is a region: reachable, as the directive
means it to be.

**Monthly Details at 320 by 640**, the period *This Month*, one row.
The table's container carries `tabindex="0"`, `role="region"` and
`aria-labelledby="monthly-details-title"`, its name *Monthly Details*;
it is 216px wide and scrolls 284px sideways and 0 downward. A real Tab
from the Monthly tab's label puts focus on it, `:focus-visible`, and the
page scrolls it into view, `.main-container` from 0 to 923. End puts
`scrollLeft` at 284, its most, with *Balance* in view, and
`.main-container` stays at 923; Home puts it at 0, the page still at
923. In the first reading Right three times read 120 and Left then 80;
in the second Right read 40 and Left 0. Up and Down move nothing, the
page being at its own end and the region not scrolling downward. In the
second reading a Right read 0.7 s after the key still read 0, and 40 at
3 s: the browser's own smooth scroll in a pane drawing 3 frames a
second, not the directive.

**At 375 by 667 and in ja**, in the first reading alone. At 375px the
container is 271px wide and scrolls 229px; a real Tab focuses it, the
page scrolling it into view, 0 to 868; End reads 229 and Home 0, with
`.main-container` at 868 both times. In ja at *Extra large*, at 320 by
640, the region's name is *月別詳細* and it scrolls 284px; a real Tab
and then End: focus on the region, `:focus-visible`, 284 of 284,
`.main-container` at 1021.5; Home: 0, the page still at 1021.5.

Not read: either journey with the pane in view; a region after a
resize; the second button and the round of the focus trap; a screen
reader; the deletion's dialogs in ja or tc, or at *Extra large*; the
type-to-confirm; WebKit and Firefox; and a device.

Read in view on 2026-12-23: both journeys, and a region after a resize.
The rest of that list stands.

## Known gaps

- **No spec presses a real key, and the browser's real keys were read
  out of view.** Journeys 173 and 174 pressed them, twice, each time
  with the pane out of view, so each reading below is diagnostic-grade
  (*What the browser runs found*). What only a browser reads, and what
  they read of it:
  - a real Tab and Shift+Tab through a confirm whose message scrolls,
    the region, then the first button, then the second, and round the
    focus trap: read from the first button back onto the region by
    Shift+Tab, and from the region onto the first button by Tab. The
    second button and the round of the trap were not read;
  - the arrows, the page keys, Home and End scrolling the dialog's
    message once the region holds focus, to the message's end, which is
    #617's second criterion, a synthetic keydown scrolling nothing:
    read, ArrowDown by 40px, End to the end at 116 and Home to 0, with
    Page Down and the arrows moving nothing at the end. Page Up was not
    read. The criterion rests on those readings, taken out of view;
    Read in view on 2026-12-23: ArrowDown by 40px, End to the end at 108
    of 108 and 156 of 156, Home to 0, and Page Down and the arrows moving
    nothing at the end. Page Up was not read;
  - on `/reports`' Monthly tab, `.main-container` staying where it is
    under a real End and a real Home, which is #618's criterion (the
    cases read `defaultPrevented`), and ArrowRight still moving the
    table by the browser's own step: read, the page at 923 before and
    after each key at 320px and at 868 at 375px, and Right moving the
    table 40px. That criterion too rests on readings taken out of view;
    Read in view on 2026-12-23: the page at 914 before and after End and
    Home at 320px and at 859 at 375px, and Right moving the table 40px.
    ArrowUp and ArrowDown moved the page by 40px.
    *Corrected by
    [0277](0277-the-vertical-arrows-on-a-region-that-scrolls-sideways-stay-the-browsers.md):
    the earlier readings had Up and Down moving nothing; they move the
    page, the vertical arrows being the browser's by decision;*
  - `:focus-visible` after a real key, and the outline as painted: the
    first read on both regions, the second seen in one shot, of the
    first dialog;
  - the region and its name as a screen reader reads them, and what it
    makes of a region and a dialog named alike: not read. The names
    were read from the attributes;
  - a real 320px window, with the app's own faces and the stylesheet's
    own cap: read in en at text size 1, the message's window 244px for
    the backup offer and 324px for the warning, in a pane 320 by 576.
    Whether the Japanese and Chinese messages scroll there was not
    read.
- **Nothing here was read in WebKit or in Firefox.** What they do with
  focus when a `tabindex` goes, whether either focuses a scroller by
  itself, their right-to-left `scrollLeft`, and `behavior: 'instant'`.
  The browser run read neither.
- **The observers miss content that outgrows the host with no element
  child changing size** (*It measures at the first render*). Nothing
  finds a new use that holds such content.
- **Right to left is held by one probe case.** The app ships no
  right-to-left language ([../rtl.md](../rtl.md)), so nothing else reads
  the negated end, and no page has shown it.
- **None of the cases has run on the Linux runner.** The Japanese and
  Chinese cases were written not to lean on its face; whether they are
  regions or not there is not known.
- **Of the confirm's calls, the cases open four in a phone's pane:** the
  deletion's two long ones for every reading, its third for first focus,
  and, since `ce4690c5`, the transaction list's *Delete Transaction*
  quoting a URL, at 288 and at 320 by 576. That last is one of the other
  25 calls, and the browser run met its defect before any case opened it
  (F1). The other 24 calls' messages were not opened, *Restore
  backup?*'s among them. Each takes the region where it scrolls.
- **Only the transaction Delete sentence is read with a long word in
  it.** Every confirm that quotes a name gets `overflow-wrap: anywhere`
  through the same paragraph: `transactions.deleteSplitPartMessage`,
  `transactions.share.stopMessage` and `stopMessageOffline`,
  `settings.deleteCategoryConfirm`, `budget.deleteConfirmMessage`,
  `goal.deleteMessage`, `settings.deleteRecurringMessage`,
  `import.removeRowConfirm`, `household.members.removeMessage` and
  `household.plans.deleteContributionMessage`. No case reads one of
  them.
- **The confirm's title breaks no long word.** The `h2` carries
  `text-lg font-semibold text-center mb-2` and no rule that breaks a
  word, and three callers put a name in it:
  `household.members.removeTitle` (*Remove {{name}}?*), and
  `household.plans.deleteBudgetTitle` and `deleteGoalTitle` (*Delete
  {{name}}?*). A member, a budget or a goal named by one long unbroken
  word should run past the title as the URL ran past the message. The
  title stands outside `mat-dialog-content`, so it would make no region.
  This is read from the code, not measured.
  *Closed by
  [0268](0268-four-small-holds-and-what-two-width-cases-assumed.md):
  the title takes the message's `overflow-wrap: anywhere`.*
- **`overflow-wrap: anywhere` lowers the paragraph's min-content
  width.** Nothing sizes a confirm by its content today, the panes
  taking their width from `--dialog-width-*`, so nothing moved.
- **Only the confirm dialog and Monthly Details carry the directive.**
  No other dialog and no other scroller was given it. The browser run
  swept some of the app's other dialogs at 320 by 640 for the same axe
  rule, *Edit Transaction*, *Add Transaction*, Smart Search and the
  Command Palette, and `/transactions` with its filters panel open:
  each clean (*What the browser runs found*). The budget form, the goal
  form and *Add Category* were not opened for it, nor any dialog not
  named here.
- **A region can be a tab stop for a frame** (*Consequences*). A Tab
  pressed in that frame was not read.
- **The fix rests on Material and the CDK as they are at 22.2.7:** the
  focus trap asks for `cdkFocusInitial` before it looks for a tab stop,
  `MatDialogTitle` exports itself and carries an id, and the title's id
  is what names the dialog. The dialog's cases open Material's real
  dialog, so a release that changed one of these fails them.
- **The emulator cases dispatch their keys in Karma's window, and the
  browser run pressed real ones with its pane out of view.**
  `dialog-sizes.smoke.spec.ts` and `phone-rows.smoke.spec.ts` hold a
  case for each region, the deletion's two confirms from the real
  `/data` page and End and Home on the real Monthly tab. Their keys are
  dispatched, the pane and the page are held to their widths, and
  Karma's window stays 756 by 413: for the Monthly tab a phone is a
  matched breakpoint and a 280px page, not a window. Journeys 173 and
  174 of [../e2e.md](../e2e.md) read the dialogs and the table with real
  keys, in real windows of 320 and 375px, twice. Neither reading was
  taken with the pane in view, as this record had asked: a reading of
  the two regions in view is still to be made.
  Read in view on 2026-12-23, over tree `c328c1ba`: both regions, with
  real keys, the page drawing 25 frames in 400 ms (*What the browser runs
  found*).
