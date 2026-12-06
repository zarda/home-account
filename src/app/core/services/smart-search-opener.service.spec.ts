import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

import { dialogSize } from '../config/dialog.config';
import { AiSearchDialogComponent } from '../../shared/components/ai-search-dialog/ai-search-dialog.component';
import { SmartSearchOpenerService } from './smart-search-opener.service';

describe('SmartSearchOpenerService', () => {
  let dialog: jasmine.SpyObj<MatDialog>;
  let ref: MatDialogRef<AiSearchDialogComponent>;
  let opener: SmartSearchOpenerService;

  beforeEach(() => {
    ref = {} as MatDialogRef<AiSearchDialogComponent>;
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialog.open.and.returnValue(ref);
    TestBed.configureTestingModule({ providers: [{ provide: MatDialog, useValue: dialog }] });
    opener = TestBed.inject(SmartSearchOpenerService);
  });

  it('opens Smart Search at the roomy size, and nothing else about the dialog', () => {
    opener.open();

    expect(dialog.open).toHaveBeenCalledOnceWith(AiSearchDialogComponent, { ...dialogSize('roomy') });
  });

  it('hands back the dialog it opened', () => {
    expect(opener.open()).toBe(ref);
  });

  it('is one service for every door: the header and an empty state open through the same one', () => {
    expect(TestBed.inject(SmartSearchOpenerService)).toBe(opener);
  });
});
