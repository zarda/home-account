/**
 * Boxes compared along the line by the direction they are read in, so a
 * width case that asks where a row ends holds right to left as well: read
 * with `left` and `right`, such a case is true under Karma's `ltr` page only
 * and says nothing of the logical properties it was written to hold (#693).
 *
 * Each reading takes its direction from the element that lays the two out,
 * the first argument, as `getComputedStyle(...).direction` gives it.
 */

function rightToLeft(el: Element): boolean {
  return getComputedStyle(el).direction === 'rtl';
}

/**
 * How far `outer`'s end edge runs past `inner`'s, px, by `outer`'s
 * direction: 0 where the two end together, positive where `outer` has room
 * after `inner`, negative where `inner` runs out of it.
 */
export function endPast(outer: Element, inner: Element): number {
  const [a, b] = [outer.getBoundingClientRect(), inner.getBoundingClientRect()];
  return rightToLeft(outer) ? b.left - a.left : a.right - b.right;
}

/**
 * The room between `before`'s end edge and `after`'s start edge, px, by the
 * direction of `row`, which lays both out: the row's gap where `after`
 * follows `before`, negative where it stands ahead of it.
 */
export function gapAfter(row: Element, before: Element, after: Element): number {
  const [a, b] = [before.getBoundingClientRect(), after.getBoundingClientRect()];
  return rightToLeft(row) ? a.left - b.right : b.left - a.right;
}

/**
 * How far the inside of `scroller` (its padding box, as scrolled now) runs
 * past `inner`'s end edge, px, by the scroller's direction. A scroller's
 * border box does not move as it scrolls, so this is read from its client
 * box, not from `endPast`.
 */
export function insideEndPast(scroller: HTMLElement, inner: Element): number {
  const start = scroller.getBoundingClientRect().left + scroller.clientLeft;
  const box = inner.getBoundingClientRect();
  return rightToLeft(scroller) ? box.left - start : start + scroller.clientWidth - box.right;
}

/**
 * Scrolls `scroller` to the end of its line: `scrollLeft` grows to the right
 * in a left-to-right scroller and falls below 0 in a right-to-left one.
 * Gives back how far it moved, px, always positive.
 */
export function scrollToInlineEnd(scroller: HTMLElement): number {
  scroller.scrollLeft = rightToLeft(scroller) ? -scroller.scrollWidth : scroller.scrollWidth;
  return Math.abs(scroller.scrollLeft);
}
