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
  { onlyIfDropped = false, from = null, unless, scroll, preventScroll = false }: FocusOptions = {}
): void {
  if (destroyRef.destroyed) return;
  afterNextRender(
    () => {
      if (unless?.()) return;
      if (onlyIfDropped && !focusDropped() && !holdsFocus(from)) return;
      const landing = landingOf(host, target);
      if (!landing) return;
      if (scroll) {
        landing.scrollIntoView(scroll);
        landing.focus({ preventScroll: true });
      } else if (preventScroll) {
        landing.focus({ preventScroll: true });
      } else {
        landing.focus();
      }
      dropHeldRepeats(host.ownerDocument, destroyRef);
    },
    { injector }
  );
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

/** Whether focus is on `region` or inside it. */
function holdsFocus(region: Element | null): boolean {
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
