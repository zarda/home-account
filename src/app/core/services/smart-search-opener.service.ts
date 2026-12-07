import { Injectable, inject } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

import { AiSearchDialogComponent } from '../../shared/components/ai-search-dialog/ai-search-dialog.component';
import { dialogSize } from '../config/dialog.config';

/**
 * The one door to Smart Search. The header's button and the saved answers'
 * empty state open the same dialog at the same size through this service, so
 * the dialog's configuration lives in one place.
 */
@Injectable({ providedIn: 'root' })
export class SmartSearchOpenerService {
  private dialog = inject(MatDialog);

  /** Opens Smart Search and hands back its dialog. */
  open(): MatDialogRef<AiSearchDialogComponent> {
    return this.dialog.open(AiSearchDialogComponent, {
      ...dialogSize('roomy'),
    });
  }
}
