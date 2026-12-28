/// <reference types="jasmine" />
import type { ThemeService } from '../theme.service';
import { AUDIT_SCHEMES, accessibleName, expectNoNestedInteractive, withScheme } from './axe';
import { channels, paintedBackground, ratio } from './painted-contrast';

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

/**
 * How a control that turns busy stands while it waits, which decides what
 * its spinner's arc is read against:
 *
 *   - `filled, stays enabled`: a filled button that keeps its fill, so the
 *     arc must stand out of that fill (`expectBusyArcSeen`);
 *   - `filled, disabled`: a filled button that is disabled while it waits and
 *     draws Material's own arc on the disabled fill, which nothing measures;
 *   - `not filled`: a text, stroked, raised or icon button, or an element in
 *     the button role, whose arc is drawn on the surface under it.
 */
export type BusyStanding = 'filled, stays enabled' | 'filled, disabled' | 'not filled';

/** One control of the app that says `aria-busy` and draws a spinner while it waits. */
export interface BusyButton {
  /** The template the control is written in, under `src/app/features/`. */
  template: string;
  /** Which control of that template, in a reader's words. */
  control: string;
  standing: BusyStanding;
}

/**
 * Every control of the app that binds `aria-busy`, by template, so the ones
 * that keep their fill while busy are named in one place and not found by
 * reading three specs (#693, ADR 0281). A control added to a template with
 * `[attr.aria-busy]` is added here with its standing, and one that is
 * `filled, stays enabled` gets a case that calls `expectBusyArcSeen`: its arc
 * is otherwise the primary colour on a primary fill, which nobody can see.
 */
export const BUSY_BUTTONS: readonly BusyButton[] = [
  { template: 'about/feedback-dialog/feedback-dialog.component.html', control: 'Send', standing: 'filled, stays enabled' },
  { template: 'budgets/budget-form/budget-form.component.html', control: 'the submit', standing: 'filled, stays enabled' },
  { template: 'transactions/transaction-form/transaction-form.component.html', control: 'the submit', standing: 'filled, stays enabled' },
  { template: 'transactions/transaction-form/transaction-form.component.html', control: "a stored receipt's preview", standing: 'not filled' },
  { template: 'transactions/transaction-form/transaction-form.component.html', control: 'the locate button', standing: 'not filled' },
  { template: 'transactions/camera-capture/camera-capture.component.html', control: 'the process button', standing: 'filled, disabled' },
  { template: 'ai/import/import-wizard/import-wizard.component.html', control: 'Import', standing: 'filled, disabled' },
  { template: 'reports/export-dialog/export-dialog.component.html', control: 'Export', standing: 'filled, disabled' },
  { template: 'household/household-plans/household-goal-dialog/household-goal-dialog.component.html', control: 'Save', standing: 'filled, disabled' },
  { template: 'household/household-plans/household-budget-dialog/household-budget-dialog.component.html', control: 'Save', standing: 'filled, disabled' },
  { template: 'household/household-plans/household-contribution-dialog/household-contribution-dialog.component.html', control: 'Save', standing: 'filled, disabled' },
  { template: 'settings/ai-settings-page/ai-settings-page.component.html', control: 'OpenRouter, connect with a code', standing: 'filled, disabled' },
  { template: 'settings/ai-settings-page/ai-settings-page.component.html', control: 'OpenRouter, connect', standing: 'filled, disabled' },
  { template: 'settings/ai-settings-page/ai-settings-page.component.html', control: 'Gemini, test', standing: 'filled, disabled' },
  { template: 'settings/ai-settings-page/ai-settings-page.component.html', control: 'OpenAI, test', standing: 'filled, disabled' },
  { template: 'settings/ai-settings-page/ai-settings-page.component.html', control: 'Claude, test', standing: 'filled, disabled' },
  { template: 'auth/login/login.component.html', control: 'Sign in with Google', standing: 'not filled' },
  { template: 'data/data-management/data-management.component.html', control: 'the import dropzone', standing: 'not filled' },
];

/**
 * The contrast of each arc `button`'s spinner draws against the fill painted
 * under the button, one ratio an arc; empty where the button draws no arc.
 */
export function busyArcRatios(button: Element): number[] {
  const fill = paintedBackground(button);
  return Array.from(button.querySelectorAll('mat-spinner circle')).map(arc =>
    ratio(channels(getComputedStyle(arc).stroke).rgb, fill)
  );
}

/**
 * Expects a filled button that stays enabled while busy to draw its
 * spinner's arc at 3:1 or better against its own fill, in light and in dark
 * (WCAG 1.4.11): the arc is there, the button is not disabled, and every arc
 * stands out. Enter the busy state first; `render` draws the page again
 * under each scheme. `label` names the button in a failure.
 *
 * Call it from the spec of every control `BUSY_BUTTONS` lists as
 * `filled, stays enabled`.
 */
export function expectBusyArcSeen(theme: ThemeService, button: HTMLButtonElement, render: () => void, label: string): void {
  for (const scheme of AUDIT_SCHEMES) {
    withScheme(theme, scheme, () => {
      render();
      expect(button.disabled).withContext(`${label}, ${scheme}: disabled`).toBeFalse();
      const ratios = busyArcRatios(button);
      expect(ratios.length).withContext(`${label}, ${scheme}: arcs`).toBeGreaterThan(0);
      for (const found of ratios) {
        expect(found).withContext(`${label}, ${scheme}: the arc on the button's fill`).toBeGreaterThanOrEqual(3);
      }
    });
  }
}
