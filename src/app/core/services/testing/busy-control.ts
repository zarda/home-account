import { accessibleName, expectNoNestedInteractive } from './axe';

/** Room for a case's one-rule axe run, whose cost is mostly axe walking the page, on a loaded runner. */
export const BUSY_CONTROL_TIMEOUT_MS = 15000;

/**
 * Expects `control` (a button, or an element in the button role), drawn in
 * its busy state, to say it is busy and to hold a spinner that takes no focus:
 *
 *   - it draws a progressbar with no `tabindex`, which Material sets to -1;
 *   - it passes axe's `nested-interactive`, run alone;
 *   - it reads `aria-busy="true"`;
 *   - its accessible name is `name`.
 *
 * Enter the busy state and render it first. `label` names the control in a
 * failure.
 */
export async function expectBusyControl(control: Element | null, name: string, label: string): Promise<void> {
  if (!control) {
    fail(`${label}: not drawn`);
    return;
  }
  const spinner = control.querySelector('[role="progressbar"]');
  expect(spinner).withContext(`${label}: its spinner`).not.toBeNull();
  expect(spinner?.getAttribute('tabindex')).withContext(`${label}: the spinner's tabindex`).toBeNull();
  expect(control.getAttribute('aria-busy')).withContext(`${label}: aria-busy`).toBe('true');
  expect(accessibleName(control)).withContext(`${label}: its name`).toBe(name);
  await expectNoNestedInteractive(control, label);
}
