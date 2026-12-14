import { TestBed } from '@angular/core/testing';

import { ReceiptLimitDialogComponent } from './receipt-limit-dialog.component';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import { TranslationService } from '../../../core/services/translation.service';
import {
  actionRowLook,
  createTranslationStub,
  expectSharedRow,
  expectStacked,
  provideNoMotion,
  readDialogActions,
  stackedLook,
} from '../../../core/services/testing';

describe('ReceiptLimitDialogComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReceiptLimitDialogComponent],
      providers: [
        { provide: ReceiptQuotaService, useValue: { imageLimit: () => 200 } },
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await readDialogActions(ReceiptLimitDialogComponent, {}, container => {
      expectSharedRow(actionRowLook(container), 'the receipt limit');
      expectStacked(stackedLook(container), 'the receipt limit');
    });
  });

  it('its Close is a stroked button beside the filled Manage images', async () => {
    await readDialogActions(ReceiptLimitDialogComponent, {}, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['stroked', 'filled']);
    });
  });
});
