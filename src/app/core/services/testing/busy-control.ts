/// <reference types="jasmine" />
import type { ThemeService } from '../theme.service';
import { AUDIT_SCHEMES, accessibleName, expectNoNestedInteractive, withScheme } from './axe';
import { paintedBackground, paintedStroke, ratio } from './painted-contrast';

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
 *     draws its arc on the disabled fill, whose contrast is recorded and held
 *     where it stands (`expectBusyArcRecorded`);
 *   - `not filled`: a text, stroked, raised or icon button, or an element in
 *     the button role, whose arc is drawn on the surface under it.
 */
export type BusyStanding = 'filled, stays enabled' | 'filled, disabled' | 'not filled';

/**
 * One control of the app that says `aria-busy` while it waits. Most draw a
 * spinner then; the two OpenRouter buttons draw none.
 */
export interface BusyButton {
  /**
   * The file the control's markup is written in, from the repository's root:
   * a template, or the component's source where the template is inline.
   */
  markup: string;
  /** Which control of that template, in a reader's words. */
  control: string;
  standing: BusyStanding;
}

/**
 * Every control of the app that binds `aria-busy`, by the file its markup is
 * in, so the ones that keep their fill while busy are named in one place and
 * not found by reading three specs (#693, ADR 0281). A control added with
 * `[attr.aria-busy]` is added here with its standing, and one that is
 * `filled, stays enabled` gets a case that calls `expectBusyArcSeen`: its arc
 * is otherwise the primary colour on a primary fill, which nobody can see.
 * One that is `filled, disabled` and draws a spinner gets a case that calls
 * `expectBusyArcRecorded`.
 *
 * `npm run busy:check` (scripts/check-busy-list.mjs) holds the list to the
 * sources: a binding with no row, a row with no binding and a filled button
 * with no arc case of its standing in the spec beside it each fail there. It
 * reads the rows from this file's text, so each stays one object literal of
 * `markup`, `control` and `standing`, in that order.
 */
export const BUSY_BUTTONS: readonly BusyButton[] = [
  { markup: 'src/app/features/about/feedback-dialog/feedback-dialog.component.html', control: 'Send', standing: 'filled, stays enabled' },
  { markup: 'src/app/features/budgets/budget-form/budget-form.component.html', control: 'the submit', standing: 'filled, stays enabled' },
  { markup: 'src/app/features/transactions/transaction-form/transaction-form.component.html', control: 'the submit', standing: 'filled, stays enabled' },
  { markup: 'src/app/features/transactions/transaction-form/transaction-form.component.html', control: "a stored receipt's preview", standing: 'not filled' },
  { markup: 'src/app/features/transactions/transaction-form/transaction-form.component.html', control: 'the locate button', standing: 'not filled' },
  { markup: 'src/app/features/transactions/camera-capture/camera-capture.component.html', control: 'the process button', standing: 'filled, disabled' },
  { markup: 'src/app/features/ai/import/import-wizard/import-wizard.component.html', control: 'Import', standing: 'filled, disabled' },
  { markup: 'src/app/features/reports/export-dialog/export-dialog.component.html', control: 'Export', standing: 'filled, disabled' },
  { markup: 'src/app/features/household/household-plans/household-goal-dialog/household-goal-dialog.component.html', control: 'Save', standing: 'filled, disabled' },
  { markup: 'src/app/features/household/household-plans/household-budget-dialog/household-budget-dialog.component.html', control: 'Save', standing: 'filled, disabled' },
  { markup: 'src/app/features/household/household-plans/household-contribution-dialog/household-contribution-dialog.component.html', control: 'Save', standing: 'filled, disabled' },
  { markup: 'src/app/features/settings/ai-settings-page/ai-settings-page.component.html', control: 'OpenRouter, connect with a code', standing: 'filled, disabled' },
  { markup: 'src/app/features/settings/ai-settings-page/ai-settings-page.component.html', control: 'OpenRouter, connect', standing: 'filled, disabled' },
  { markup: 'src/app/features/settings/ai-settings-page/ai-settings-page.component.html', control: 'Gemini, test', standing: 'filled, disabled' },
  { markup: 'src/app/features/settings/ai-settings-page/ai-settings-page.component.html', control: 'OpenAI, test', standing: 'filled, disabled' },
  { markup: 'src/app/features/settings/ai-settings-page/ai-settings-page.component.html', control: 'Claude, test', standing: 'filled, disabled' },
  { markup: 'src/app/features/auth/login/login.component.html', control: 'Sign in with Google', standing: 'not filled' },
  { markup: 'src/app/features/data/data-management/data-management.component.html', control: 'the import dropzone', standing: 'not filled' },
  { markup: 'src/app/shared/layout/stale-line/stale-line.component.ts', control: 'Refresh, or Reload', standing: 'not filled' },
];

/** Whether `el`, or a box between it and `within`, is faded to nothing. */
function fadedOut(el: Element, within: Element): boolean {
  for (let node: Element | null = el; node && node !== within; node = node.parentElement) {
    if (Number(getComputedStyle(node).opacity) === 0) return true;
  }
  return false;
}

/**
 * The contrast of each arc `button`'s spinner draws against the fill painted
 * under the button, one ratio an arc, a translucent arc read as it is
 * painted over that fill; empty where the button draws no arc. A spinner
 * holds the still arc of a determinate one too, faded out whole, which
 * paints nothing and is left out.
 */
export function busyArcRatios(button: Element): number[] {
  const fill = paintedBackground(button);
  return Array.from(button.querySelectorAll('mat-spinner circle, mat-progress-spinner circle'))
    .filter(arc => !fadedOut(arc, button))
    .map(arc => ratio(paintedStroke(arc), fill));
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

/** An arc's contrast against the disabled fill under it, as measured in each scheme. */
export interface ArcReading {
  light: number;
  dark: number;
}

/** How far under its recorded contrast an arc may read before a case fails: rounding, not a colour that moved. */
const ARC_READING_MARGIN = 0.1;

/**
 * Expects a filled button that is disabled while busy to draw its spinner's
 * arc against the disabled fill at the contrast `measured` records, or
 * better, in light and in dark. It is a reading held where it stands and not
 * a verdict: ADR 0281 leaves Material's arc on that fill, so nothing here
 * asks for 3:1, and a change that dims the arc further fails.
 *
 * `disabled` may be the attribute or, on a button that keeps its focus,
 * `aria-disabled`. The disabled fill is translucent, so the button has to
 * stand on the surface it stands on in the app: a dialog's component drawn
 * with no dialog round it is given `--mat-sys-surface` first. Enter the busy
 * state, then call it; `render` draws the page again under each scheme.
 */
export function expectBusyArcRecorded(
  theme: ThemeService,
  button: HTMLButtonElement,
  render: () => void,
  label: string,
  measured: ArcReading
): void {
  for (const scheme of AUDIT_SCHEMES) {
    withScheme(theme, scheme, () => {
      render();
      expect(button.disabled || button.getAttribute('aria-disabled') === 'true')
        .withContext(`${label}, ${scheme}: disabled`)
        .toBeTrue();
      const ratios = busyArcRatios(button);
      expect(ratios.length).withContext(`${label}, ${scheme}: arcs`).toBeGreaterThan(0);
      for (const found of ratios) {
        expect(found)
          .withContext(`${label}, ${scheme}: the arc on the disabled fill, recorded at ${measured[scheme]}`)
          .toBeGreaterThanOrEqual(measured[scheme] - ARC_READING_MARGIN);
      }
    });
  }
}
