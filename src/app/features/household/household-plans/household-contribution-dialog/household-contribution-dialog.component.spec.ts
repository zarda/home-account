import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNativeDateAdapter } from '@angular/material/core';

import { ThemeService } from '../../../../core/services/theme.service';
import {
  HouseholdContributionDialogComponent,
  HouseholdContributionDialogData
} from './household-contribution-dialog.component';
import { HouseholdError } from '../../../../core/services/household.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { ClientShutDownError } from '../../../../core/utils/firebase-error.utils';
import { TranslationService } from '../../../../core/services/translation.service';
import {
  BUSY_CONTROL_TIMEOUT_MS,
  expectBusyArcRecorded,
  expectBusyControl,
  catalogTranslationStub,
  createTranslationStub,
  paintedVerdict,
  provideNoMotion,
  withTheme,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
  expectActionWordsHeld,
  catalogTranslator,
} from '../../../../core/services/testing';
import { startOfDay } from '../../../../core/utils/transaction-date.utils';
import {
  PLAN_AUDIT_THEMES,
  auditPlanDialog,
  measurePinnedActions,
  openPlanDialog,
  readAtEveryScale,
  readReservedRows,
  readSubscripts,
  typeInto
} from '../household-plan-dialog.testing';

describe('HouseholdContributionDialogComponent', () => {
  let fixture: ComponentFixture<HouseholdContributionDialogComponent>;
  let component: HouseholdContributionDialogComponent;
  let dialogRef: jasmine.SpyObj<MatDialogRef<HouseholdContributionDialogComponent>>;
  let notification: jasmine.SpyObj<Pick<NotificationService, 'success' | 'error'>>;
  let save: jasmine.Spy<HouseholdContributionDialogData['save']>;

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    notification = jasmine.createSpyObj('NotificationService', ['success', 'error']);
    save = jasmine.createSpy('save').and.resolveTo(undefined);

    await TestBed.configureTestingModule({
      imports: [HouseholdContributionDialogComponent],
      providers: [
        provideNoMotion(),
        provideNativeDateAdapter(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { goalName: 'Holiday', currency: 'EUR', save } },
        { provide: NotificationService, useValue: notification },
        { provide: TranslationService, useValue: createTranslationStub() }
      ]
    }).compileComponents();
  });

  /**
   * Renders the dialog on its own, for the cases that call it. A case that
   * opens the dialog as the plans section does never calls it, since a
   * component created first reverses the order the page injects Material's
   * dialog styles and the dialog's own in.
   */
  function create(): void {
    fixture = TestBed.createComponent(HouseholdContributionDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it("names the goal and asks for the amount in the goal's currency, dated today", () => {
    create();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Holiday');
    expect(text).toContain('EUR');
    expect(component.form.getRawValue()).toEqual({ amount: null, date: startOfDay(new Date()) });
  });

  it('saves the amount and the date, then closes', async () => {
    create();
    const date = new Date(2026, 8, 20);
    component.form.setValue({ amount: 125.5, date });

    await component.submit();

    expect(save).toHaveBeenCalledOnceWith(125.5, date);
    expect(dialogRef.close).toHaveBeenCalledOnceWith(true);
  });

  it('takes only an amount above zero, and needs a date', async () => {
    create();
    const { amount, date } = component.form.controls;
    for (const bad of [null, 0, -3]) {
      amount.setValue(bad);
      expect(amount.hasError('positive')).withContext(String(bad)).toBeTrue();
    }
    amount.setValue(5);
    date.setValue(null);
    expect(date.hasError('required')).toBeTrue();

    await component.submit();
    expect(save).not.toHaveBeenCalled();
  });

  describe('its date field', () => {
    const errors = (): (string | undefined)[] =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('mat-error'), error => error.textContent?.trim());

    it('says a date it cannot read is not one, in the date field alone', () => {
      create();
      expect(errors()).toEqual([]);

      typeInto(fixture.nativeElement, '[formControlName="date"]', 'not a date');
      fixture.detectChanges();

      expect(errors()).toEqual(['datepicker.dateInvalid']);
    });

    it('still names the date as required once its text is cleared (pin)', () => {
      create();

      typeInto(fixture.nativeElement, '[formControlName="date"]', '');
      fixture.detectChanges();

      expect(errors()).toEqual(['household.planForm.dateRequired']);
    });
  });

  it('cannot be closed while its save is on its way, and closes once it is stored', async () => {
    create();
    component.form.patchValue({ amount: 5 });
    let stored!: () => void;
    save.and.returnValue(new Promise<void>(resolve => (stored = resolve)));
    const element = fixture.nativeElement as HTMLElement;

    const saving = component.submit();
    fixture.detectChanges();
    expect(dialogRef.disableClose).withContext('Escape and the backdrop').toBeTrue();
    element.querySelector<HTMLButtonElement>('.dialog-header-close')!.click();
    component.cancel();
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(element.querySelector('.plan-dialog-cancel')?.getAttribute('aria-disabled')).toBe('true');
    expect(element.querySelector('.plan-dialog-save')?.getAttribute('aria-disabled')).toBe('true');
    element.querySelector<HTMLButtonElement>('.plan-dialog-save')!.click();
    element.querySelector<HTMLButtonElement>('.plan-dialog-cancel')!.click();
    element.querySelector('form')!.requestSubmit();
    expect(save).toHaveBeenCalledTimes(1);
    expect(dialogRef.close).not.toHaveBeenCalled();

    stored();
    await saving;
    expect(dialogRef.close).toHaveBeenCalledOnceWith(true);
    expect(dialogRef.disableClose).toBeFalsy();
  });

  it("stays open when the save is refused, saying the service's own words", async () => {
    create();
    component.form.patchValue({ amount: 5 });
    save.and.rejectWith(new HouseholdError('household.errors.planGone'));

    await component.submit();

    expect(notification.error).toHaveBeenCalledOnceWith('household.errors.planGone');
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(component.saving()).toBeFalse();
  });

  it('says to reload when the failure the service worded was a shut-down client (#675)', async () => {
    create();
    component.form.patchValue({ amount: 5 });
    save.and.rejectWith(new HouseholdError('errors.generic', { cause: new ClientShutDownError() }));

    await component.submit();

    expect(notification.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("keeps every error inside its own field at a phone's width, at every font scale", async () => {
    TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub('en') });
    const readings = await readAtEveryScale(
      HouseholdContributionDialogComponent,
      { goalName: 'Holiday', currency: 'EUR', save },
      container => readSubscripts(container).filter(subscript => subscript.kind === 'error'),
      contribution => {
        contribution.form.setValue({ amount: 0, date: null });
        contribution.form.markAllAsTouched();
      }
    );
    expect(new Set(readings.map(reading => reading.text))).toEqual(
      new Set(['Enter an amount greater than zero.', 'Choose a date.'])
    );
    for (const reading of readings) {
      expect(reading.overrun)
        .withContext(`"${reading.text}" at scale ${reading.scale} runs past its own field`)
        .toBeLessThanOrEqual(0.5);
    }
  });

  it('keeps a one-line row under every field while nothing is wrong, at every font scale', async () => {
    const readings = await readAtEveryScale(
      HouseholdContributionDialogComponent,
      { goalName: 'Holiday', currency: 'EUR', save },
      readReservedRows
    );
    expect(readings.length).toBe(3 * 2);
    for (const reading of readings) {
      expect(reading.height).withContext(`the row under ${reading.field} at scale ${reading.scale}`).toBeGreaterThanOrEqual(19.5);
    }
  });

  it('keeps Cancel and Add in view in a dialog too short for its fields, the fields scrolling between the title and them', async () => {
    const reading = await measurePinnedActions(HouseholdContributionDialogComponent, { goalName: 'Holiday', currency: 'EUR', save });
    expect(reading.contentScrolls).withContext('the fields scroll inside the content').toBeTrue();
    expect(reading.surfaceScrolls).withContext('the surface scrolls, taking the actions with it').toBeFalse();
    expect(reading.actionsOutside).withContext('actions out of view').toEqual([]);
    expect(reading.shortestAction).withContext('the 40px floor').toBeGreaterThanOrEqual(40);
  });

  it("paints its amount's currency suffix at AA on the dialog, in both themes", async () => {
    const dialog = await openPlanDialog(HouseholdContributionDialogComponent, { goalName: 'Holiday', currency: 'EUR', save }, {});
    try {
      const suffix = dialog.container.querySelector<HTMLElement>('.mat-mdc-form-field-text-suffix');
      expect(suffix?.textContent?.trim()).withContext("the amount's suffix, the goal's currency").toBe('EUR');
      expect(suffix?.checkVisibility({ visibilityProperty: true })).withContext('the suffix is drawn').toBeTrue();
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          if (!suffix) return;
          expect(paintedVerdict(suffix, '--mat-sys-on-surface-variant').ratio)
            .withContext(`${theme} EUR, inherited from the dialog's supporting text, Material giving a suffix no colour of its own`)
            .toBeGreaterThanOrEqual(4.5);
        });
      }
    } finally {
      dialog.close();
    }
  });

  for (const theme of PLAN_AUDIT_THEMES) {
    it(`opens named by its title, and gives axe nothing to report, in the ${theme}`, async () => {
      const audit = await auditPlanDialog(
        HouseholdContributionDialogComponent,
        { goalName: 'Holiday', currency: 'EUR', save },
        theme
      );
      expect(audit.labelledByTitle).toBeTrue();
      expect(audit.violations).toEqual([]);
    });
  }

  it('says Add is busy while it saves, its spinner taking no focus', async () => {
    const dialog = await openPlanDialog(HouseholdContributionDialogComponent, { goalName: 'Holiday', currency: 'EUR', save }, {});
    try {
      const button = dialog.container.querySelector('.plan-dialog-save');
      expect(button?.getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

      dialog.ref.componentInstance.saving.set(true);
      TestBed.tick();

      await expectBusyControl(button, 'household.planForm.addContribution', 'the Add button');
    } finally {
      dialog.close();
    }
  }, BUSY_CONTROL_TIMEOUT_MS);

  it("draws Add's arc on the disabled fill at the contrast recorded for it", async () => {
    const dialog = await openPlanDialog(HouseholdContributionDialogComponent, { goalName: 'Holiday', currency: 'EUR', save }, {});
    try {
      dialog.ref.componentInstance.saving.set(true);
      TestBed.tick();

      expectBusyArcRecorded(
        TestBed.inject(ThemeService),
        dialog.container.querySelector('.plan-dialog-save') as HTMLButtonElement,
        () => TestBed.tick(),
        'the Add button',
        { light: 4.82, dark: 8.17 }
      );
    } finally {
      dialog.close();
    }
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await readDialogActions(HouseholdContributionDialogComponent, { data: { goalName: 'Holiday', currency: 'EUR', save } }, container => {
      expectSharedRow(actionRowLook(container), 'the household contribution');
      expectStacked(stackedLook(container), 'the household contribution');
    });
  });

  for (const locale of ['ja', 'tc'] as const) {
    it(`holds its stroked Cancel and its primary to their words in ${locale}, in the runner's own CJK face: on one line of the row above 480px, and stacked in a 320px window`, async () => {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
      await readDialogActions(HouseholdContributionDialogComponent, { data: { goalName: 'Holiday', currency: 'EUR', save } }, container => {
        expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['stroked', 'filled']);
        expect(actionRowLook(container).buttons[0].text).toBe(catalogTranslator(locale, { strict: true })('common.cancel'));
        expectActionWordsHeld(container, `the household contribution, ${locale}`);
      });
    });
  }

  it('its way out is a stroked button beside the filled primary', async () => {
    await readDialogActions(HouseholdContributionDialogComponent, { data: { goalName: 'Holiday', currency: 'EUR', save } }, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['stroked', 'filled']);
    });
  });
});
