import { EnvironmentProviders, inject, makeEnvironmentProviders, provideEnvironmentInitializer } from '@angular/core';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { focusDropped } from '../utils/focus.utils';

/** The named widths a dialog can take, each a CSS variable `styles.scss` declares. */
export const DIALOG_SIZES = ['compact', 'standard', 'form', 'roomy', 'wide', 'viewer'] as const;

export type DialogSize = (typeof DIALOG_SIZES)[number];

/**
 * The width of a named size, to spread into the options of a `MatDialog.open`
 * call: `{ ...dialogSize('form'), data }`.
 *
 * The width is a variable, not a number, so one stylesheet decides it by the
 * window: from 600px up, the size's own cap (400, 480, 500, 520, 560 or 720px)
 * with at least a 16px gutter; on a phone, the window's whole width. A call
 * names a size and nothing else about width: `standard` is the default, so a
 * dialog of that size names none, and no call passes a `width`, `maxWidth` or
 * `minWidth` of its own (a lint guard refuses one).
 */
export function dialogSize(name: DialogSize): { width: string } {
  return { width: `var(--dialog-width-${name})` };
}

/**
 * What every MatDialog opens with, provided once at the root.
 *
 * `MatDialog.open` spreads these options where it would otherwise spread
 * `new MatDialogConfig()`, not over it, so a key left out here is undefined
 * rather than Material's default. The container binds `role` and
 * `aria-modal` straight from it: options that named only the width, the
 * max width and the two focus settings left every dialog with no role. Material's defaults therefore come first, and
 * the app changes three of them:
 *
 * - the width, the `standard` size, which a call replaces by naming another
 *   (dialogSize): from 600px up, 480px with at least a 16px gutter, so a fixed
 *   width can never overflow a 360px window; on a phone, the window's width;
 * - the max width, which a call never passes and so is always in force: the
 *   window less a 16px gutter on each side, and on a phone the window's width,
 *   which a size's own cap of 100vw then fills;
 * - the focus trap, which moves focus into a dialog as soon as it renders
 *   rather than after its 150ms entrance. That has been the app's behaviour
 *   since 6be36d28, and it is kept on purpose: the keys typed straight after
 *   the press that opened a dialog reach the dialog, not the page behind it.
 *   Material's default, the delayed trap, is the alternative passed over.
 *
 * Both sizes are variables that CDK writes to the overlay pane untouched, and
 * the pane resolves them from the root.
 *
 * Beside the options, one rule for where focus goes when a dialog closes: a
 * dialog a menu's entry opened gives focus back to the menu's trigger
 * (returnFocusPastTheMenu).
 */
export function provideAppDialogs(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: MAT_DIALOG_DEFAULT_OPTIONS,
      useValue: {
        ...new MatDialogConfig(),
        width: 'var(--dialog-width-standard)',
        maxWidth: 'var(--dialog-max-width)',
        delayFocusTrap: false,
      } satisfies MatDialogConfig,
    },
    provideEnvironmentInitializer(returnFocusPastTheMenu),
  ]);
}

/**
 * A dialog a menu's entry opened gives focus back to the menu's trigger.
 *
 * A dialog returns focus to whatever held it as it opened. An entry's click
 * runs before its menu closes, so a dialog an entry opens finds the entry
 * focused (or the panel's first entry, on a touch), and the entry leaves the
 * page with its menu: the container then focuses a detached node and focus
 * falls to the document. The trigger owns the panel: while the menu is open
 * its aria-controls names the panel's id. Once the dialog has gone, focus
 * left on the document goes to the trigger. Focus the container could put
 * back, as where a dialog was told where to return it, stays where it went.
 *
 * The focus carries the origin of the close: the container has just set it
 * for its own attempt, in the same call, so an Escape returns keyboard focus
 * and a click on the backdrop returns mouse focus, as the container's own
 * restore would.
 *
 * Three call sites fixed this one door at a time before it was a rule: the
 * review card's currency chip and the transaction form's currency select,
 * which name their trigger as restoreFocus and so keep it, and the command
 * palette opened from the shortcuts hint, which is not a menu and returns
 * focus past the hint by a selector of its own (restoreFocusPastTheHint).
 *
 * What it cannot see: a dialog closed before its menu has left the page (the
 * container puts focus back on the entry, which leaves after); a submenu's
 * entry, whose trigger is an entry too; restoreFocus: false, which a menu's
 * dialog would not keep. The app has none of the three.
 */
function returnFocusPastTheMenu(): void {
  inject(MatDialog).afterOpened.subscribe(ref => {
    const panel = document.activeElement?.closest('[role="menu"][id]');
    const trigger = panel && document.querySelector<HTMLElement>(`[aria-controls~="${CSS.escape(panel.id)}"]`);
    if (!trigger) return;
    ref.afterClosed().subscribe(() => {
      if (focusDropped()) trigger.focus();
    });
  });
}
