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
  atTextSize,
  catalogTranslator,
  createTranslationStub,
  brokenWords,
  expectGlyphSquare,
  expectLabelWhole,
  pinToggleFace,
  settleAnimations,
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

  describe('its Add / Take back group, which drops its glyphs and tick only in a row under 15rem: the full group needs 236.5px at text size 1 and 282.5px at 1.3 in English, and 15rem is 240px, 276px at Large and 312px', () => {
    interface DirectionRow {
      where: string;
      width: number;
      scale: 1 | 1.15 | 1.3;
      layout: 'full' | 'narrow';
    }

    const ROWS: readonly DirectionRow[] = [
      { where: 'the 400px compact dialog less 24px a side', width: 352, scale: 1, layout: 'full' },
      { where: 'the 400px compact dialog less 31.2px a side', width: 337.6, scale: 1.3, layout: 'full' },
      { where: 'a 375px phone less 24px a side', width: 327, scale: 1, layout: 'full' },
      { where: 'a 375px phone less 31.2px a side and an 8px scrollbar', width: 304.6, scale: 1.3, layout: 'narrow' },
      { where: 'a 320px phone less 24px a side', width: 272, scale: 1, layout: 'full' },
      { where: 'a 320px phone less 31.2px a side and an 8px scrollbar', width: 249.6, scale: 1.3, layout: 'narrow' },
      { where: 'the 400px compact dialog at Large, less 27.6px a side', width: 344.8, scale: 1.15, layout: 'full' },
      { where: 'a 375px phone at Large, less 27.6px a side', width: 319.8, scale: 1.15, layout: 'full' },
      { where: 'a 375px phone at Large, less 27.6px a side and an 8px scrollbar', width: 311.8, scale: 1.15, layout: 'full' },
      { where: 'a 320px phone at Large, less 27.6px a side', width: 264.8, scale: 1.15, layout: 'narrow' },
      { where: 'a 320px phone at Large, less 27.6px a side and an 8px scrollbar', width: 256.8, scale: 1.15, layout: 'narrow' },
    ];

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const { where, width, scale, layout } of ROWS) {
        it(`holds the ${layout} group to a ${width}px row with every word whole, in ${locale} at text size ${scale}: ${where}`, () => {
          (TestBed.inject(TranslationService) as unknown as TranslationStub).t = catalogTranslator(locale, { strict: true });
          fixture.detectChanges();
          const group = el().querySelector('.direction-toggle') as HTMLElement;
          const row = group.parentElement as HTMLElement;
          pinToggleFace(el());
          row.style.width = `${width}px`;
          if (scale !== 1) atTextSize(fixture, scale);
          fixture.detectChanges();

          const segments = Array.from(group.querySelectorAll<HTMLElement>('mat-button-toggle'));
          expect(segments.length).withContext('the group holds its two segments').toBe(2);
          segments.forEach((checked, index) => {
            (checked.querySelector('.mat-button-toggle-button') as HTMLElement).click();
            fixture.detectChanges();
            settleAnimations(document);
            const name = `segment ${index + 1} checked`;

            expect(checked.classList.contains('mat-button-toggle-checked')).withContext(`${name}: checked`).toBeTrue();
            expect(group.getBoundingClientRect().width)
              .withContext(`${name}: the group against its row`)
              .toBeLessThanOrEqual(row.getBoundingClientRect().width + 0.5);
            for (const segment of segments) {
              expectLabelWhole(group, segment, name);
              const label = segment.querySelector('.mat-button-toggle-label-content') as HTMLElement;
              expect(brokenWords(label)).withContext(`${name}: words split across lines`).toEqual([]);
              const glyph = segment.querySelector('mat-icon') as HTMLElement;
              if (layout === 'full') expectGlyphSquare(glyph, 24 * scale, `${name}: a segment's glyph`);
              else expect(getComputedStyle(glyph).display).withContext(`${name}: a segment's glyph`).toBe('none');
            }
            const tick = checked.querySelector('.mat-button-toggle-checkbox-wrapper') as HTMLElement | null;
            const label = checked.querySelector('.mat-button-toggle-label-content') as HTMLElement;
            if (layout === 'full') {
              expect(tick && getComputedStyle(tick).display).withContext(`${name}: the tick is drawn`).not.toBe('none');
            } else {
              expect(tick && getComputedStyle(tick).display).withContext(`${name}: the tick`).toBe('none');
              expect(getComputedStyle(label).fontWeight).withContext(`${name}: the checked word's weight`).toBe('600');
            }
          });
        });
      }
    }
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await readDialogActions(GoalContributeDialogComponent, { data: { goal } }, container => {
      expectSharedRow(actionRowLook(container), 'a contribution');
      expect(actionRowLook(container).buttons[0].kind).withContext('its way out').toBe('stroked');
      expectStacked(stackedLook(container), 'a contribution');
    });
  });
});
