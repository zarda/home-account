import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';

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
  let remaining: number | null;

  function read(selector: string): string {
    TestBed.overrideProvider(MatDialogRef, { useValue: { close: () => undefined } });
    const fixture = TestBed.createComponent(ReceiptLimitDialogComponent);
    fixture.detectChanges();
    const found = (fixture.nativeElement as HTMLElement).querySelector(selector);
    return found?.textContent?.trim() ?? '';
  }

  const firstSentence = (): string => read('.limit-content p');

  beforeEach(async () => {
    remaining = 0;
    await TestBed.configureTestingModule({
      imports: [ReceiptLimitDialogComponent],
      providers: [
        { provide: ReceiptQuotaService, useValue: { imageLimit: () => 200, remaining: () => remaining } },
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

  it('says every image is used when none is left', () => {
    remaining = 0;

    expect(firstSentence()).toBe('receiptImages.limitMessage:{"limit":200}');
  });

  it('says how many are left of how many when some are left but fewer than were offered', () => {
    remaining = 2;

    expect(firstSentence()).toBe('receiptImages.limitMessageSomeLeft:{"limit":200,"remaining":2}');
  });

  for (const { when, free, title } of [
    { when: 'none is left', free: 0, title: 'receiptImages.limitTitle' },
    { when: 'the count is not known', free: null, title: 'receiptImages.limitTitle' },
    { when: 'some are left but fewer than were offered', free: 2, title: 'receiptImages.limitTitleSomeLeft' },
  ]) {
    it(`its title says ${free ? 'there is not enough room' : 'the limit is reached'} when ${when}`, () => {
      remaining = free;

      expect(read('h2')).toBe(`photo_library ${title}`);
    });
  }
});
