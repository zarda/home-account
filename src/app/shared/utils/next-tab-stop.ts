/**
 * What a Tab stops on: a link, an enabled field or button, or what a tabindex
 * of 0 or more puts in the order. A tabindex below 0 takes any of them out.
 */
export const TAB_STOP = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]',
]
  .map(candidate => `${candidate}:not([tabindex^="-"])`)
  .join(', ');

/**
 * The first Tab stop after a child of a parent, among what follows it there,
 * read from that parent with `:scope`: a following element that is one, or
 * one inside it, whichever comes first in the page. For a control that goes
 * with its card, whose card knows nothing of what follows it.
 */
export function afterElement(tagName: string): string {
  return `:scope > ${tagName} ~ :is(${TAB_STOP}), :scope > ${tagName} ~ * :is(${TAB_STOP})`;
}
