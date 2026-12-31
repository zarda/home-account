/**
 * The nearest ancestor of `element` that scrolls down its vertical axis, by
 * its computed overflow-y, auto or scroll. Null when only the document does.
 *
 * `withMoreToShow` asks for one whose content is taller than its box now. A
 * box that scrolls only sideways computes overflow-y auto too, since one axis
 * that scrolls turns the other from its default to auto, and has nothing to
 * scroll down: a caller about to scroll passes over it, and over a scroller
 * whose content fits. A caller that adopts its scroller before the content
 * has filled it, as a list does before its first rows, leaves it out.
 */
export function scrollerOf(element: Element, { withMoreToShow = false } = {}): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const overflowY = getComputedStyle(parent).overflowY;
    const scrolls = overflowY === 'auto' || overflowY === 'scroll';
    if (scrolls && (!withMoreToShow || parent.scrollHeight > parent.clientHeight)) return parent;
  }
  return null;
}
