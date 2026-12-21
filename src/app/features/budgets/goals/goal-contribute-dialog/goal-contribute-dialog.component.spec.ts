import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';

import { GoalContributeDialogComponent } from './goal-contribute-dialog.component';
import { Goal } from '../../../../models';
import { TranslationService } from '../../../../core/services/translation.service';
import {
  type TranslationStub,
  accessibleName,
  atExtraLarge,
  catalogTranslator,
  createTranslationStub,
  expectGlyphSquare,
  expectGroupHeldToRow,
  provideNoMotion,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
} from '../../../../core/services/testing';

const goal: Goal = {
  id: 'g1',
  userId: 'user123',
  kind: 'saving',
  name: 'Emergency fund',
  targetAmount: 3000,
  contributedAmount: 750,
  currency: 'USD',
  isActive: true,
  createdAt: Timestamp.now(),
  updatedAt: Timestamp.now()
};

describe('GoalContributeDialogComponent', () => {
  let fixture: ComponentFixture<GoalContributeDialogComponent>;
  let component: GoalContributeDialogComponent;
  let dialogRef: jasmine.SpyObj<MatDialogRef<GoalContributeDialogComponent>>;

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [GoalContributeDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { goal } },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(GoalContributeDialogComponent, { set: { template: '<div></div>' } })
      .compileComponents();

    fixture = TestBed.createComponent(GoalContributeDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('closes with a positive amount when adding', () => {
    component.amount = 25.5;
    component.onConfirm();

    expect(dialogRef.close).toHaveBeenCalledWith(25.5);
  });

  it('closes with a negated amount when withdrawing', () => {
    component.direction = 'withdraw';
    component.amount = 10;
    component.onConfirm();

    expect(dialogRef.close).toHaveBeenCalledWith(-10);
  });

  it('refuses zero and missing amounts', () => {
    component.amount = 0;
    expect(component.isValid).toBeFalse();

    component.amount = null;
    expect(component.isValid).toBeFalse();

    component.onConfirm();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});

describe('GoalContributeDialogComponent, through its own template', () => {
  let fixture: ComponentFixture<GoalContributeDialogComponent>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<GoalContributeDialogComponent>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const amountInput = () => el().querySelector('input[type="number"]') as HTMLInputElement;
  const toggle = (value: string) =>
    el().querySelector(`mat-button-toggle[value="${value}"] button`) as HTMLButtonElement;
  const action = (label: string): HTMLButtonElement | undefined =>
    (Array.from(el().querySelectorAll('mat-dialog-actions button')) as HTMLButtonElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );

  function typeAmount(value: string): void {
    const input = amountInput();
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [GoalContributeDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { goal } },
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(GoalContributeDialogComponent);
  });

  it('names the goal and its currency so the amount has a unit', () => {
    fixture.detectChanges();

    expect(el().querySelector('.goal-name')?.textContent?.trim()).toBe('Emergency fund');
    expect(el().querySelector('[matTextSuffix], .mat-mdc-form-field-text-suffix')?.textContent?.trim())
      .toBe('USD');
    expect(el().querySelector('mat-label')?.textContent?.trim()).toBe('goal.contributionAmount');
  });

  it('keeps confirm disabled until a positive amount is typed', () => {
    fixture.detectChanges();
    expect(action('common.confirm')?.disabled).toBeTrue();

    typeAmount('0');
    expect(action('common.confirm')?.disabled).toBeTrue();

    typeAmount('25.5');
    expect(action('common.confirm')?.disabled).toBeFalse();
  });

  it('closes with the typed amount when confirmed', () => {
    fixture.detectChanges();
    typeAmount('25.5');

    action('common.confirm')?.click();

    expect(dialogRef.close).toHaveBeenCalledWith(25.5);
  });

  it('negates the amount once the withdraw toggle is chosen', () => {
    fixture.detectChanges();
    typeAmount('10');

    toggle('withdraw').click();
    fixture.detectChanges();
    action('common.confirm')?.click();

    expect(dialogRef.close).toHaveBeenCalledWith(-10);
  });

  it('starts on add, and says so to a screen reader', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(toggle('add').getAttribute('aria-checked')).toBe('true');
    expect(toggle('withdraw').getAttribute('aria-checked')).toBe('false');
  });

  it('names its Add / Take back group', () => {
    fixture.detectChanges();

    const group = el().querySelector('mat-button-toggle-group') as HTMLElement;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(accessibleName(group)).toBe('goal.directionLabel');
  });

  it('closes with nothing from cancel and from the header close', () => {
    fixture.detectChanges();
    action('common.cancel')?.click();
    expect(dialogRef.close).toHaveBeenCalledWith();

    dialogRef.close.calls.reset();
    (el().querySelector('.dialog-header-close') as HTMLButtonElement).click();
    expect(dialogRef.close).toHaveBeenCalledWith();
  });

  describe('its Add / Take back group in the row a 320px dialog leaves it: 272px at text size 1, the dialog less 24px a side, and 249.6px at 1.3, less 31.2px a side and the 8px scrollbar of a dialog that scrolls', () => {
    const rowWidth = (scale: 1 | 1.3): number => (scale === 1 ? 272 : 249.6);

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const scale of [1, 1.3] as const) {
        it(`holds the group to its row with every word whole and the checked one at weight 600, in ${locale} at text size ${scale}`, () => {
          (TestBed.inject(TranslationService) as unknown as TranslationStub).t = catalogTranslator(locale, { strict: true });
          fixture.detectChanges();
          const group = el().querySelector('.direction-toggle') as HTMLElement;

          expectGroupHeldToRow({ fixture, row: group.parentElement as HTMLElement, width: rowWidth(scale), scale, group });
        });
      }
    }

    it('keeps each glyph, one and a half of the root, and the tick in a row wider than 420px, at Extra large', () => {
      fixture.detectChanges();
      const group = el().querySelector('.direction-toggle') as HTMLElement;
      (group.parentElement as HTMLElement).style.width = '440px';
      atExtraLarge(fixture);

      for (const glyph of Array.from(group.querySelectorAll<HTMLElement>('mat-icon'))) {
        expectGlyphSquare(glyph, 31.2, "a segment's glyph");
      }
      const tick = group.querySelector('.mat-button-toggle-checked .mat-button-toggle-checkbox-wrapper') as HTMLElement | null;
      expect(tick && getComputedStyle(tick).display).withContext('the tick is drawn').not.toBe('none');
    });
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await readDialogActions(GoalContributeDialogComponent, { data: { goal } }, container => {
      expectSharedRow(actionRowLook(container), 'a contribution');
      expect(actionRowLook(container).buttons[0].kind).withContext('its way out').toBe('stroked');
      expectStacked(stackedLook(container), 'a contribution');
    });
  });
});
