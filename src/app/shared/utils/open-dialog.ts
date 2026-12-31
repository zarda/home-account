import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';

/**
 * The topmost dialog still open, or null. One on its way out is passed over,
 * though MatDialog lists it until it has left: a form is closing as its save
 * lands, and focus and the page under it are already the reader's again.
 * `closing` names dialogs to pass over as well, for a caller told of a close
 * before the dialog's own state says so.
 */
export function topOpenDialog(
  dialogs: Pick<MatDialog, 'openDialogs'>,
  closing: readonly MatDialogRef<unknown>[] = []
): MatDialogRef<unknown> | null {
  return dialogs.openDialogs.filter(open => open.getState() === MatDialogState.OPEN && !closing.includes(open)).pop() ?? null;
}
