import { DestroyRef, Injector, afterNextRender } from '@angular/core';

import { focusDropped } from '../../core/utils/focus.utils';

/** What a component needs to move focus within its own markup. */
export interface FocusContext {
  host: HTMLElement;
  injector: Injector;
  destroyRef: DestroyRef;
}

export interface FocusOptions {
  /**
   * Move focus only when it was left on the document itself (focusDropped),
   * or inside `from`: wherever else the viewer has put it by then, it stays.
   * Without it, focus moves wherever it is, which a control that keeps focus
   * as it disables itself needs: a captured photo's arrow that a move
   * disables can keep focus in Chrome, and focus is meant to leave it.
   */
  onlyIfDropped?: boolean;
  /**
   * The control, or the region, an action was taken from, when it stays on
   * screen through the swap: focus left in it moves too, as focus left on the
   * document does. Read only with `onlyIfDropped`.
   */
  from?: Element | null;
  /**
   * Asked once, as the render settles and before anything else: when it
   * answers true, focus stays where it is. For a hand-off armed before the
   * render that something done in that render can call off, as a page that
   * claims its own arrival calls off the heading's.
   */
  unless?: () => boolean;
  /**
   * Scrolls the target into view this way before it is focused, and focuses
   * it with `preventScroll`, or the focus would jump to it at once and a
   * smooth scroll would never be seen. For a landing that places the target
   * somewhere the focus's own scroll would not, as landOnSection does.
   */
  scroll?: ScrollIntoViewOptions;
  /**
   * Focuses the target without the browser scrolling it into view. For a
   * landing the reader did not ask to be taken to, as the page's heading is
   * when a line above it leaves: focus has to stand somewhere, and the page
   * stays where it was read. Off unless asked for; `scroll` implies it.
   */
  preventScroll?: boolean;
  /**
   * The hold this landing ends (holdFocusWhenRendered), for the landing of a
   * read a Retry opened. Read with `onlyIfDropped`, as the render settles:
   * focus found on what the hold stood it on moves too, but only while the
   * hold stands, so focus the reader put there, or came back to, stays.
   *
   * It also keeps the page with the reader. A landing that stands out of
   * view (inView) while the place the Retry was pressed from is still in
   * view is focused with `preventScroll`: the reader is looking at what the
   * read drew, and the landing would take the page from them. A landing in
   * view, or a press the reader has scrolled away from, is focused as any
   * other, with the browser's own scroll.
   *
   * The hold is released as the landing runs, whether or not focus moved.
   */
  held?: FocusHold | null;
  /**
   * Called with the element focus was moved to, as it is moved, and not at
   * all by a hand-off that moved none. How a hold learns that it landed.
   */
  landed?: (landing: HTMLElement) => void;
}

/**
 * Focus stood on a heading while the read a Retry opened is out, as
 * holdFocusWhenRendered makes it, for that read's landing to end (`held`).
 */
export interface FocusHold {
  /**
   * What the hold stood focus on, while that focus is still the hold's: null
   * until the hold has landed, for good where it did not land (the reader
   * held focus somewhere else at the press), once focus has left the element,
   * and once released. So the landing can tell focus the hold put on the
   * heading from focus the reader put there, or came back to.
   */
  standing(): HTMLElement | null;
  /**
   * Whether the place the Retry was pressed from is in view (inView): the
   * control that held focus at the press, or, once it has left the page,
   * the spot it stood on, which is its box as the press found it, moved by
   * however far everything around it has scrolled since the press's render. The element left
   * standing around a control that has gone can be the whole page, some of
   * which is in view wherever the reader is, so it is not what is asked
   * about. A press that held no focus under the host is placed on the host.
   */
  pressInView(): boolean;
  /** Ends the hold and its watch. `standing()` answers null from then on. */
  release(): void;
}

/**
 * Where a hand-off lands: selectors looked for under the host, or an element
 * that may stand outside it, given as itself or as a function read when the
 * render has settled, for a target that render makes.
 */
export type FocusTarget = string | readonly string[] | HTMLElement | (() => HTMLElement | null);

/**
 * Focuses the first of `target`'s selectors found under the host once the
 * next render has settled. The target of a swap does not exist until the swap
 * has rendered, which is what afterNextRender waits for; registering on a
 * destroyed injector throws NG0911, hence the guard, and a component that
 * goes before that render takes the hand-off with it.
 *
 * Several selectors rather than one because a control's usual landing place
 * is not always on screen. A selector that matches nothing drops focus at the
 * document root exactly as no call would, so the fallbacks are the point, and
 * they belong in one call rather than in a second focus path, which would be
 * a second thing to keep in step with the swaps.
 *
 * A surface drawn inside a page holds no heading of its own, so `target` may
 * be an element instead, the page's heading (pageHeadingOf) or a panel's
 * header: it is focused wherever it stands, and one that is missing, or has
 * left the page, moves nothing.
 *
 * A key held down across the hand-off presses nothing where focus lands
 * (dropHeldRepeats).
 */
export function focusWhenRendered(
  { host, injector, destroyRef }: FocusContext,
  target: FocusTarget,
  { onlyIfDropped = false, from = null, unless, scroll, preventScroll = false, held = null, landed }: FocusOptions = {}
): void {
  if (destroyRef.destroyed) return;
  afterNextRender(
    () => {
      const stood = held?.standing() ?? null;
      const pressInView = held?.pressInView() ?? false;
      held?.release();
      if (unless?.()) return;
      if (onlyIfDropped && !focusDropped() && !holdsFocus(from) && !holdsFocus(stood)) return;
      const landing = landingOf(host, target);
      if (!landing) return;
      if (scroll) {
        landing.scrollIntoView(scroll);
        landing.focus({ preventScroll: true });
      } else if (preventScroll || (pressInView && !inView(landing))) {
        landing.focus({ preventScroll: true });
      } else {
        landing.focus();
      }
      landed?.(landing);
      dropHeldRepeats(host.ownerDocument, destroyRef);
    },
    { injector }
  );
}

/**
 * Stands focus on `target`, a heading, once the next render has settled, as
 * a Retry leaves the page with focus on it, and answers the hold for the
 * landing of the read that Retry opened to end (`held`). Focus moves only
 * from the document or where it was dropped, and the page is not scrolled
 * to the heading unless `scrollTo` asks. Call it in the press, before the read is opened: the
 * place of the press is read here, and a read that answers as it is
 * subscribed to queues both landings for one render, which run in the order
 * they were queued.
 *
 * Nothing on a page marks whose focus stands on a heading, so the hold
 * keeps that itself. It stands from the moment it moves focus to the
 * heading until focus first leaves the heading; a `focusout` on the heading
 * ends it, and whoever is on the heading after that chose it. Standing
 * focus on it leaves nothing, so the hold does not end itself, and a window
 * that loses focus fires `focusout` with the heading still the document's
 * active element, which is not taken for the reader leaving. A pointer
 * pressed on the heading, or on anything inside it, ends the hold as well:
 * focus is already there, so the press moves none and no `focusout` says
 * the reader chose it. A hold that
 * moved nothing, because the reader held focus elsewhere at the press,
 * never stands, so a reader who then goes to the heading is left on it. A
 * press made with focus already on the heading, as a tap is in a browser
 * that does not focus a tapped button after the page's arrival put focus
 * there, stands the hold at once.
 *
 * `previous` is the hold of the press before, released here; the component
 * going releases the hold too. `scrollTo` lets the browser scroll to the
 * heading as to any focus, for a heading that stands right above what the
 * read draws, as a dashboard card's does.
 */
export function holdFocusWhenRendered(
  context: FocusContext,
  target: FocusTarget,
  previous: FocusHold | null = null,
  { scrollTo = false }: { scrollTo?: boolean } = {}
): FocusHold {
  previous?.release();
  const { host, destroyRef } = context;
  const press = pressOf(host);
  let stood: HTMLElement | null = null;
  let watch: AbortController | null = null;
  let released = false;
  const release = (): void => {
    released = true;
    stood = null;
    watch?.abort();
    watch = null;
    unregister();
  };
  const unregister = destroyRef.destroyed ? () => undefined : destroyRef.onDestroy(release);
  const stand = (landing: HTMLElement): void => {
    if (released || stood === landing) return;
    const leaving = new AbortController();
    stood = landing;
    watch?.abort();
    watch = leaving;
    landing.addEventListener(
      'focusout',
      event => {
        if (event.target !== landing || landing.ownerDocument.activeElement === landing) return;
        release();
      },
      { signal: leaving.signal }
    );
    landing.addEventListener('pointerdown', release, { signal: leaving.signal });
  };
  const already = destroyRef.destroyed ? null : landingOf(host, target);
  if (already && already === host.ownerDocument.activeElement) stand(already);
  focusWhenRendered(context, target, {
    onlyIfDropped: true,
    preventScroll: !scrollTo,
    unless: () => {
      settle(press);
      return released;
    },
    landed: stand
  });
  return {
    standing: () => stood,
    pressInView: () => pressInView(press, host),
    release,
  };
}

/**
 * Where a press was made from: the control that held focus under the host,
 * with the box it drew as the press found it, and how far each element
 * around it, up to the document's root, was scrolled once the press's own
 * render had settled (settle). No control
 * where focus was not under the host, as after a tap in a browser that
 * does not focus a tapped button, or where the control drew no box.
 */
interface Press {
  control: Element | null;
  box: DOMRect | null;
  around: { element: Element; top: number; left: number }[];
}

function pressOf(host: HTMLElement): Press {
  const active = host.ownerDocument.activeElement;
  if (!active || active === host || !host.contains(active) || !hasBox(active)) {
    return { control: null, box: null, around: [] };
  }
  const around: Press['around'] = [];
  for (let element = active.parentElement; element; element = element.parentElement) {
    around.push({ element, top: element.scrollTop, left: element.scrollLeft });
  }
  return { control: active, box: active.getBoundingClientRect(), around };
}

/**
 * Reads again how far everything around the press is scrolled, in the
 * render the press caused. A page that is shorter while its read is out
 * pulls its scroll container up as the Retry leaves; that is the page
 * moving under the reader, who is still looking at the same part of the
 * screen, so it is not counted as scroll of theirs.
 */
function settle(press: Press): void {
  for (const place of press.around) {
    place.top = place.element.scrollTop;
    place.left = place.element.scrollLeft;
  }
}

/**
 * Whether the place of `press` is in view. A control still drawn is asked
 * itself. One that has gone is asked for by the spot it stood on: its box
 * moved by what each element still around it has scrolled since,
 * and clipped as that element's content is. A press with no control is the
 * host's, or, for a host that draws no box, the nearest element around it
 * that does.
 */
function pressInView(press: Press, host: HTMLElement): boolean {
  const { control, box } = press;
  if (!control || !box) {
    const drawn = hasBox(host) ? host : boxAround(host);
    return !!drawn && inView(drawn);
  }
  if (hasBox(control)) return inView(control);
  const standing = press.around.filter(({ element }) => element.isConnected);
  const nearest = standing[0]?.element;
  if (!nearest) return false;
  let down = 0;
  let across = 0;
  for (const { element, top, left } of standing) {
    down += top - element.scrollTop;
    across += left - element.scrollLeft;
  }
  return boxInView(new DOMRect(box.x + across, box.y + down, box.width, box.height), nearest);
}

/** Whether `element` is on the page and draws a box of some area. */
function hasBox(element: Element): boolean {
  if (!element.isConnected) return false;
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

/**
 * The nearest element around `host` that draws a box. A component's host is
 * an inline box unless its styles say otherwise, and one holding blocks can
 * measure as a line of no height.
 */
function boxAround(host: Element): Element | null {
  for (let around = host.parentElement; around; around = around.parentElement) {
    if (hasBox(around)) return around;
  }
  return null;
}

/**
 * Whether any part of `element` can be seen where it scrolls: inside the
 * window and inside every element around it that clips or scrolls its
 * content, each less its own `scroll-padding-top`, which is the band the
 * shell's header covers (MainLayoutComponent's `.main-container`). An
 * element under that band is not in view, and neither is one with no box.
 */
export function inView(element: Element): boolean {
  return boxInView(element.getBoundingClientRect(), element.parentElement);
}

/**
 * Whether any part of `box`, a box in the window's coordinates, can be seen
 * as content of `within`: inside the window, inside `within` where it clips
 * or scrolls, and inside every such element around it, as inView reads it.
 */
function boxInView(box: DOMRect, within: Element | null): boolean {
  const view = within?.ownerDocument.defaultView;
  if (!within || !view) return false;
  if (box.width === 0 || box.height === 0) return false;
  const root = within.ownerDocument.documentElement;
  let top = paddingTopOf(view, root);
  let bottom = root.clientHeight;
  let left = 0;
  let right = root.clientWidth;
  for (let around: Element | null = within; around && around !== root; around = around.parentElement) {
    const style = view.getComputedStyle(around);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const port = around.getBoundingClientRect();
    if (style.overflowY !== 'visible') {
      top = Math.max(top, port.top + paddingTopOf(view, around));
      bottom = Math.min(bottom, port.bottom);
    }
    if (style.overflowX !== 'visible') {
      left = Math.max(left, port.left);
      right = Math.min(right, port.right);
    }
  }
  return box.bottom > top && box.top < bottom && box.right > left && box.left < right;
}

/** An element's computed `scroll-padding-top` in pixels: 0 for `auto`. */
function paddingTopOf(view: Window, element: Element): number {
  return parseFloat(view.getComputedStyle(element).scrollPaddingTop) || 0;
}

/** The element `target` names as the render settles: the first selector matched under the host, or the element given, while it is on the page. */
function landingOf(host: HTMLElement, target: FocusTarget): HTMLElement | null {
  if (typeof target === 'string') return host.querySelector<HTMLElement>(target);
  if (typeof target === 'function') return onPage(target());
  if (target instanceof HTMLElement) return onPage(target);
  for (const selector of target) {
    const found = host.querySelector<HTMLElement>(selector);
    if (found) return found;
  }
  return null;
}

function onPage(element: HTMLElement | null): HTMLElement | null {
  return element?.isConnected ? element : null;
}

/**
 * The heading of the page `host` is drawn in: the `h1.page-title` of the
 * nearest element around the host, the host included, that holds one. A page
 * is mounted under the router's outlet with its header inside it, and a tab's
 * body, a card or a list is drawn somewhere under that, so the first ancestor
 * holding a page title is the page. Null when none does, and for a host in an
 * overlay, which is drawn over a page and not in it.
 *
 * The walk ends at the shell's wrapper of the routed page (PAGE_WRAPPER),
 * past which nothing is the page; a host drawn outside the shell, as in a
 * spec, is walked from to the document's root. A page title inside the
 * overlay container is a dialog's, and is answered only to a host in that
 * overlay with it.
 */
export function pageHeadingOf(host: HTMLElement): HTMLElement | null {
  const inOverlay = host.closest(OVERLAY_CONTAINER) !== null;
  for (let around: HTMLElement | null = host; around; around = around.parentElement) {
    if (around.matches(OVERLAY_CONTAINER)) return null;
    const heading = Array.from(around.querySelectorAll<HTMLElement>('h1.page-title')).find(
      title => inOverlay || title.closest(OVERLAY_CONTAINER) === null
    );
    if (heading) return heading;
    if (around.matches(PAGE_WRAPPER)) return null;
  }
  return null;
}

const OVERLAY_CONTAINER = '.cdk-overlay-container';

/** The element MainLayoutComponent draws the router's outlet in. */
const PAGE_WRAPPER = '.content-wrapper';

/**
 * Stands the held-key guard (dropHeldRepeats) for a press whose focus
 * something else carries, with no hand-off of its own. A menu returns focus
 * to its trigger as it closes, so an Enter held down on a menu item went on
 * to press that trigger, open the menu again and press the item again, for
 * as long as it was held.
 */
export function dropRepeatsOfHeldKey({ host, destroyRef }: Pick<FocusContext, 'host' | 'destroyRef'>): void {
  dropHeldRepeats(host.ownerDocument, destroyRef);
}

/**
 * Whether focus is on `region` or inside it. For a hand-off that has to
 * know where focus stands before the render that will move it: read it in
 * the press, since a control that leaves in the render drops focus to the
 * document and the answer is gone by then.
 */
export function holdsFocus(region: Element | null): boolean {
  const active = region?.ownerDocument.activeElement;
  return !!region && !!active && region.contains(active);
}

/** The guard standing on each window, so arming one releases the last. */
const standing = new WeakMap<Window, () => void>();

/**
 * Chrome and WebKit press a focused button on the keypress that follows each
 * Enter keydown, a held key's repeats included, and a click carries no mark
 * of the repeat it came from. So a press that handed focus on had the
 * control it landed on pressed by every repeat after: Clear all's filter
 * toggle closed and opened the panel, Save search opened the box a close
 * had just shut, a remove walked down the list to Browse and the picker,
 * a captured photo's arrow sent it to one end and back, a card's Move down
 * took it to the last row, and a member's Remove asked about the next
 * member. A
 * held Space's repeat presses nothing itself, but it arms the button it
 * reaches, and the keyup that ends the hold presses that button.
 *
 * Until that key is let go, the repeats of Enter and Space are cancelled, so
 * no keypress follows and no button is armed, and stopped ahead of every
 * other listener, so no handler of the control's own, such as the
 * save-search box's Enter, runs on one either. A keyup of Enter or Space
 * ends the guard, and so does a fresh keydown of either, a press of the
 * reader's own; any other key passes and leaves it standing, as a modifier
 * tapped mid-hold leaves the repeats coming. The component going ends it
 * too, and so does the next hand-off, so the taps that hand focus on and
 * never meet a key leave one guard standing, not one each.
 *
 * The listeners are the window's, in the capture phase, ahead of the
 * document's. zone.js runs every capture listener of one event on one
 * target from a single native listener, registered with the options of the
 * first, and CDK's InputModalityDetector registers the document's keydown
 * passive before any control renders: preventDefault does nothing there.
 */
function dropHeldRepeats(doc: Document, destroyRef: DestroyRef): void {
  const win = doc.defaultView;
  if (!win || destroyRef.destroyed) return;
  standing.get(win)?.();
  const guarded = (event: KeyboardEvent): boolean => event.key === 'Enter' || event.key === ' ';
  const drop = (event: KeyboardEvent): void => {
    if (!guarded(event)) return;
    if (!event.repeat) {
      release();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const letGo = (event: KeyboardEvent): void => {
    if (guarded(event)) release();
  };
  const release = (): void => {
    win.removeEventListener('keydown', drop, true);
    win.removeEventListener('keyup', letGo, true);
    unregister();
    if (standing.get(win) === release) standing.delete(win);
  };
  const unregister = destroyRef.onDestroy(release);
  win.addEventListener('keydown', drop, true);
  win.addEventListener('keyup', letGo, true);
  standing.set(win, release);
}
