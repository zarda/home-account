/** Numbers the ids made, across every caller, so no two are alike in one document. */
let made = 0;

/**
 * An id for an element one instance of a component draws: `prefix`, a hyphen
 * and a number no other call was given. A component that names or describes
 * a control by an id (`aria-labelledby`, `aria-describedby`, `aria-controls`)
 * takes one for each instance, so two instances on one page point at their
 * own elements and never at each other's.
 *
 * One counter serves every caller. The components that made ids each kept a
 * counter of their own at the top of their file, the same three lines
 * written once a component; the numbers need only differ, not run in a row
 * for each prefix.
 */
export function uniqueElementId(prefix: string): string {
  return `${prefix}-${made++}`;
}
