import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { provideNativeDateAdapter } from '@angular/material/core';

import { GoalFormComponent, GoalFormDialogData } from './goal-form.component';
import { AuthService } from '../../../../core/services/auth.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { CreateGoalDTO, Goal } from '../../../../models';
import {
  accessibleName,
  catalogTranslationStub,
  expectGroupHeldToRow,
  catalogTranslator,
  createTranslationStub,
  holdsShownWords,
  paintedBackground,
  paintedColor,
  pinToggleFace,
  provideNoMotion,
  ratio,
  settleAnimations,
  tokenValue,
  withTheme,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
  textLines,
} from '../../../../core/services/testing';

const savedGoalFixture: Goal = {
  id: 'g1',
  userId: 'user123',
  kind: 'project',
  name: 'Japan trip',
  targetAmount: 2000,
  contributedAmount: 500,
  currency: 'USD',
  targetDate: Timestamp.fromDate(new Date(2027, 3, 1)),
  items: [
    { name: 'Flights', amount: 800, done: true },
    { name: 'Hotel', amount: 1200, done: false }
  ],
  isActive: true,
  createdAt: Timestamp.now(),
  updatedAt: Timestamp.now()
};

describe('GoalFormComponent', () => {
  let fixture: ComponentFixture<GoalFormComponent>;
  let component: GoalFormComponent;
  let dialogRef: jasmine.SpyObj<MatDialogRef<GoalFormComponent>>;

  const savedGoal = savedGoalFixture;

  async function create(data: GoalFormDialogData): Promise<void> {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    const mockAuth = jasmine.createSpyObj('AuthService', [], {
      currentUser: signal({ preferences: { baseCurrency: 'USD' } })
    });
    const mockCurrency = jasmine.createSpyObj('CurrencyService', ['getSupportedCurrencies']);
    mockCurrency.getSupportedCurrencies.and.returnValue([
      { code: 'USD', name: 'US Dollar', symbol: '$' },
      { code: 'EUR', name: 'Euro', symbol: '€' }
    ]);
    const mockTranslation = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [GoalFormComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: AuthService, useValue: mockAuth },
        { provide: CurrencyService, useValue: mockCurrency },
        { provide: TranslationService, useValue: mockTranslation },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(GoalFormComponent, { set: { template: '<div></div>' } })
      .compileComponents();

    fixture = TestBed.createComponent(GoalFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  describe('add mode', () => {
    beforeEach(async () => {
      await create({ mode: 'add' });
    });

    it('starts as a saving goal in the base currency', () => {
      expect(component.form.value.kind).toBe('saving');
      expect(component.form.value.currency).toBe('USD');
      expect(component.form.valid).toBeFalse();
    });

    it('submits a DTO without optional fields when none are set', () => {
      component.form.patchValue({ name: 'Emergency fund', targetAmount: 3000 });

      component.onSubmit();

      expect(dialogRef.close).toHaveBeenCalled();
      const dto = dialogRef.close.calls.mostRecent().args[0] as CreateGoalDTO;
      expect(dto.kind).toBe('saving');
      expect(dto.name).toBe('Emergency fund');
      expect(dto.targetAmount).toBe(3000);
      expect(dto.targetDate).toBeUndefined();
      expect(dto.items).toBeUndefined();
      expect(dto.note).toBeUndefined();
    });

    it('adds and removes item rows and copies their total into the target', () => {
      component.addItem();
      component.addItem();
      component.items.at(0).patchValue({ name: 'Flights', amount: 800 });
      component.items.at(1).patchValue({ name: 'Hotel', amount: 1200 });

      component.useItemsTotal();
      expect(component.form.value.targetAmount).toBe(2000);

      component.removeItem(1);
      component.useItemsTotal();
      expect(component.form.value.targetAmount).toBe(800);
    });

    it('carries the item rows on submit with done defaulting to false', () => {
      component.form.patchValue({ name: 'Japan trip', kind: 'project', targetAmount: 2000 });
      component.addItem();
      component.items.at(0).patchValue({ name: 'Flights', amount: 800 });

      component.onSubmit();

      const dto = dialogRef.close.calls.mostRecent().args[0] as CreateGoalDTO;
      expect(dto.items).toEqual([{ name: 'Flights', amount: 800, done: false }]);
    });

    it('refuses to submit while invalid', () => {
      component.onSubmit();
      expect(dialogRef.close).not.toHaveBeenCalled();
    });
  });

  describe('edit mode', () => {
    beforeEach(async () => {
      await create({ mode: 'edit', goal: savedGoal });
    });

    it('patches every field from the goal, keeping item done flags', () => {
      expect(component.form.value.kind).toBe('project');
      expect(component.form.value.name).toBe('Japan trip');
      expect(component.form.value.targetAmount).toBe(2000);
      expect(component.form.value.targetDate).toEqual(new Date(2027, 3, 1));
      expect(component.items.length).toBe(2);

      component.onSubmit();

      const dto = dialogRef.close.calls.mostRecent().args[0] as CreateGoalDTO;
      expect(dto.items?.[0]).toEqual({ name: 'Flights', amount: 800, done: true });
    });

    it('emits null when a stored target date is cleared', () => {
      component.form.patchValue({ targetDate: null });

      component.onSubmit();

      const dto = dialogRef.close.calls.mostRecent().args[0] as CreateGoalDTO;
      expect(dto.targetDate).toBeNull();
    });

    it('replaces the items with an empty list when all rows are removed', () => {
      component.removeItem(1);
      component.removeItem(0);

      component.onSubmit();

      const dto = dialogRef.close.calls.mostRecent().args[0] as CreateGoalDTO;
      expect(dto.items).toEqual([]);
    });
  });

  describe('the currency of a funded goal', () => {
    it('is fixed once money is against the goal', async () => {
      await create({ mode: 'edit', goal: savedGoal });

      expect(component.currencyLocked()).toBeTrue();
      expect(component.form.get('currency')?.disabled).toBeTrue();
    });

    it('still travels on submit, so the stored code is what the service sees', async () => {
      await create({ mode: 'edit', goal: savedGoal });

      component.onSubmit();

      const dto = dialogRef.close.calls.mostRecent().args[0] as CreateGoalDTO;
      expect(dto.currency).toBe('USD');
    });

    it('is fixed by linked transactions alone, with nothing contributed', async () => {
      await create({
        mode: 'edit',
        goal: { ...savedGoal, contributedAmount: 0, linkedAmount: 420 }
      });

      expect(component.currencyLocked()).toBeTrue();
    });

    it('stays editable on a goal that holds no money yet', async () => {
      await create({
        mode: 'edit',
        goal: { ...savedGoal, contributedAmount: 0, linkedAmount: 0 }
      });

      expect(component.currencyLocked()).toBeFalse();
      expect(component.form.get('currency')?.enabled).toBeTrue();
    });

    it('stays editable on a new goal', async () => {
      await create({ mode: 'add' });

      expect(component.currencyLocked()).toBeFalse();
      expect(component.form.get('currency')?.enabled).toBeTrue();
    });
  });
});

describe('GoalFormComponent, through its own template', () => {
  let fixture: ComponentFixture<GoalFormComponent>;
  let component: GoalFormComponent;
  let dialogRef: jasmine.SpyObj<MatDialogRef<GoalFormComponent>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const errors = () =>
    Array.from(el().querySelectorAll('mat-error')).map(n => n.textContent?.trim());
  const action = (label: string): HTMLButtonElement | undefined =>
    (Array.from(el().querySelectorAll('mat-dialog-actions button')) as HTMLButtonElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );
  const button = (label: string): HTMLButtonElement | undefined =>
    (Array.from(el().querySelectorAll('button')) as HTMLButtonElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  async function render(data: GoalFormDialogData, translation = createTranslationStub()): Promise<void> {
    TestBed.resetTestingModule();
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    const currency = jasmine.createSpyObj('CurrencyService', ['getSupportedCurrencies']);
    currency.getSupportedCurrencies.and.returnValue([
      { code: 'USD', name: 'US Dollar', symbol: '$' },
      { code: 'EUR', name: 'Euro', symbol: '€' },
    ]);

    await TestBed.configureTestingModule({
      imports: [GoalFormComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ preferences: { baseCurrency: 'USD' } }) },
        },
        { provide: CurrencyService, useValue: currency },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
        provideNativeDateAdapter(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(GoalFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('titles and labels itself for a new goal', async () => {
    await render({ mode: 'add' });

    expect(text('.dialog-header-text')).toContain('goal.createGoal');
    expect(action('common.add')).toBeDefined();
    expect(action('common.save')).toBeUndefined();
  });

  it('names its Saving goal / Project group', async () => {
    await render({ mode: 'add' });

    const group = el().querySelector('mat-button-toggle-group') as HTMLElement;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(accessibleName(group)).toBe('goal.kindLabel');
  });

  it('titles and labels itself for an edit', async () => {
    await render({ mode: 'edit', goal: savedGoalFixture });

    expect(text('.dialog-header-text')).toContain('goal.editGoal');
    expect(action('common.save')).toBeDefined();
    expect((el().querySelector('input[formControlName="name"]') as HTMLInputElement).value)
      .toBe('Japan trip');
  });

  it('says why the name is required, but only once the field has been touched', async () => {
    await render({ mode: 'add' });
    expect(errors()).toEqual([]);

    const name = el().querySelector('input[formControlName="name"]') as HTMLInputElement;
    name.value = '';
    name.dispatchEvent(new Event('input'));
    name.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(errors()).toContain('goal.nameRequired');
  });

  it('refuses a non-positive target in the field itself', async () => {
    await render({ mode: 'add' });

    const target = el().querySelector('input[formControlName="targetAmount"]') as HTMLInputElement;
    target.value = '0';
    target.dispatchEvent(new Event('input'));
    target.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(errors()).toContain('goal.targetMustBePositive');
  });

  it('renders one row per checklist item, and adds another from the button', async () => {
    await render({ mode: 'edit', goal: savedGoalFixture });

    expect(el().querySelectorAll('.item-row').length).toBe(2);
    expect((el().querySelectorAll('input[formControlName="name"]')[1] as HTMLInputElement).value)
      .toBe('Flights');

    button('goal.addItem')?.click();
    fixture.detectChanges();

    expect(el().querySelectorAll('.item-row').length).toBe(3);
  });

  it('removes the row whose own delete button was clicked', async () => {
    await render({ mode: 'edit', goal: savedGoalFixture });

    const rows = Array.from(el().querySelectorAll('.item-row')) as HTMLElement[];
    (Array.from(rows[0].querySelectorAll('button')) as HTMLButtonElement[])
      .find(b => b.getAttribute('aria-label') === 'goal.deleteItemLabel:{"position":1}')!
      .click();
    fixture.detectChanges();

    expect(el().querySelectorAll('.item-row').length).toBe(1);
    expect(component.items.at(0).get('name')?.value).toBe('Hotel');
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each item's delete by the item's place in ${locale}`, async () => {
      const t = catalogTranslator(locale, { strict: true });
      await render({ mode: 'edit', goal: savedGoalFixture }, catalogTranslationStub(locale));
      const deletes = () => (Array.from(el().querySelectorAll('.item-row')) as HTMLElement[])
        .map(row => row.querySelector('button')!);

      expect(deletes().map(accessibleName)).toEqual([
        t('goal.deleteItemLabel', { position: 1 }),
        t('goal.deleteItemLabel', { position: 2 }),
      ]);

      const name = el().querySelector('.item-row input[formControlName="name"]') as HTMLInputElement;
      name.value = 'Flights and trains';
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(deletes().map(accessibleName)).withContext('while the first item is renamed').toEqual([
        t('goal.deleteItemLabel', { position: 1 }),
        t('goal.deleteItemLabel', { position: 2 }),
      ]);

      deletes()[0].click();
      fixture.detectChanges();
      expect(deletes().map(accessibleName)).withContext('once the first item is gone').toEqual([
        t('goal.deleteItemLabel', { position: 1 }),
      ]);
    });
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each item's two fields by the label each shows and the item's place, six names apart, in ${locale}`, async () => {
      const t = catalogTranslator(locale, { strict: true });
      const goal: Goal = {
        ...savedGoalFixture,
        items: [...(savedGoalFixture.items ?? []), { name: 'Rail pass', amount: 300, done: false }],
      };
      await render({ mode: 'edit', goal }, catalogTranslationStub(locale));
      const fields = (Array.from(el().querySelectorAll('.item-row')) as HTMLElement[]).map(row =>
        (Array.from(row.querySelectorAll('mat-form-field')) as HTMLElement[]).map(field => ({
          name: accessibleName(field.querySelector('input')!),
          shown: field.querySelector('.mdc-floating-label')?.textContent?.trim() ?? '',
        }))
      );

      expect(fields.map(row => row.map(field => field.shown)))
        .withContext('the labels the three rows show')
        .toEqual([1, 2, 3].map(() => [t('goal.itemName'), t('goal.itemAmount')]));
      expect(fields.map(row => row.map(field => field.name)))
        .withContext('the names the three rows read')
        .toEqual([1, 2, 3].map(position => [
          t('goal.itemNameLabel', { position }),
          t('goal.itemAmountLabel', { position }),
        ]));
      expect(new Set(fields.flat().map(field => field.name)).size).withContext('names that differ').toBe(6);
      fields.forEach((row, index) => {
        for (const { name, shown } of row) {
          expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
          expect(name).withContext(`"${name}" says its place`).toContain(String(index + 1));
        }
      });
    });
  }

  it('offers the items total only once there is an item to total', async () => {
    await render({ mode: 'add' });
    expect(button('goal.useItemsTotal')).toBeUndefined();

    button('goal.addItem')?.click();
    fixture.detectChanges();

    expect(button('goal.useItemsTotal')).toBeDefined();
  });

  it('offers the clear-date button only once a date is set, and clears it', async () => {
    await render({ mode: 'add' });
    expect(el().querySelector('[aria-label="goal.clearDate"]')).toBeNull();

    await render({ mode: 'edit', goal: savedGoalFixture });
    const clear = el().querySelector('[aria-label="goal.clearDate"]') as HTMLButtonElement;
    expect(clear).not.toBeNull();

    clear.click();
    fixture.detectChanges();

    expect(component.form.get('targetDate')?.value).toBeNull();
    expect(el().querySelector('[aria-label="goal.clearDate"]')).toBeNull();
  });

  /** What the user does: replaces the target date's text and leaves it. */
  function typeTargetDate(text: string): void {
    const input = el().querySelector<HTMLInputElement>('input[formControlName="targetDate"]')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  it('says a target date it cannot read is not one', async () => {
    await render({ mode: 'add' });
    expect(errors()).toEqual([]);

    typeTargetDate('not a date');

    expect(errors()).toEqual(['datepicker.dateInvalid']);
  });

  it('shows nothing once the target date is cleared, the field being optional (pin)', async () => {
    await render({ mode: 'edit', goal: savedGoalFixture });

    typeTargetDate('');

    expect(errors()).toEqual([]);
  });

  it('explains a locked currency under the row rather than in the field', async () => {
    await render({ mode: 'add' });
    expect(el().textContent).not.toContain('goal.currencyLocked');

    await render({ mode: 'edit', goal: savedGoalFixture });

    expect(component.currencyLocked()).toBeTrue();
    expect(el().textContent).toContain('goal.currencyLocked');
  });

  it('paints the locked-currency note in --text-muted at AA on the dialog, in both themes', async () => {
    await render({ mode: 'edit', goal: savedGoalFixture });
    el().style.display = 'block';
    el().style.background = 'var(--mat-sys-surface)';
    const note = (Array.from(el().querySelectorAll('p')) as HTMLElement[]).find(p =>
      (p.textContent ?? '').includes('goal.currencyLocked')
    ) as HTMLElement;
    expect(note).toBeDefined();

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        settleAnimations(document);
        expect(getComputedStyle(note).color).withContext(theme).toBe(tokenValue('--text-muted'));
        expect(ratio(paintedColor(note), paintedBackground(note)))
          .withContext(`${theme} note on the dialog`)
          .toBeGreaterThanOrEqual(4.5);
      });
    }
  });

  it('submits through the form rather than only through onSubmit', async () => {
    await render({ mode: 'add' });
    const name = el().querySelector('input[formControlName="name"]') as HTMLInputElement;
    name.value = 'Emergency fund';
    name.dispatchEvent(new Event('input'));
    const target = el().querySelector('input[formControlName="targetAmount"]') as HTMLInputElement;
    target.value = '3000';
    target.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (el().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));

    expect(dialogRef.close).toHaveBeenCalled();
    const dto = dialogRef.close.calls.mostRecent().args[0] as CreateGoalDTO;
    expect(dto.name).toBe('Emergency fund');
    expect(dto.targetAmount).toBe(3000);
  });

  it('closes with nothing from cancel', async () => {
    await render({ mode: 'add' });

    action('common.cancel')?.click();

    expect(dialogRef.close).toHaveBeenCalledWith();
  });

  describe('its kind group in the row a 320px dialog leaves it: 272px at text size 1, the dialog less 24px a side, and 249.6px at 1.3, less 31.2px a side and the 8px scrollbar of a form that scrolls', () => {
    /** The 320px dialog less 24px of padding a side. */
    const ROW_WIDTH_AT_1 = 272;
    /** The 320px dialog less 31.2px of padding a side (1.5rem of a 20.8px root) and the 8px scrollbar of the taller form: 320 - 62.4 - 8. */
    const ROW_WIDTH_AT_1_3 = 249.6;
    const rowWidth = (scale: 1 | 1.3): number => (scale === 1 ? ROW_WIDTH_AT_1 : ROW_WIDTH_AT_1_3);

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const scale of [1, 1.3] as const) {
        it(`holds the group to its row with every word whole and the checked one at weight 600, in ${locale} at text size ${scale}`, async () => {
          await render({ mode: 'add' }, catalogTranslationStub(locale));
          const host = el();
          document.body.appendChild(host);
          try {
            const group = host.querySelector('.kind-toggle') as HTMLElement;
            expectGroupHeldToRow({
              fixture,
              row: group.parentElement as HTMLElement,
              width: rowWidth(scale),
              scale,
              group,
            });
          } finally {
            host.remove();
          }
        });
      }
    }
  });

  describe('its amount and currency row, as the dialog gives it at a phone and at a desktop', () => {
    /** The dialog in a 320 px window: its row is 272 px at the default text size. */
    const PHONE_320_PX = 320;
    /** The dialog in a 375 px window: its row is 327 px at the default text size. */
    const PHONE_375_PX = 375;
    /** The dialog's own width at its call site, the roomy size. */
    const DESKTOP_DIALOG_PX = 520;
    const EXTRA_LARGE = 1.3;
    const LOCALES = ['en', 'ja', 'tc'] as const;

    const fieldOf = (control: string) =>
      el().querySelector(`[formcontrolname="${control}"]`)?.closest<HTMLElement>('mat-form-field') ?? null;
    const rootFontPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    async function renderAt(widthPx: number, locale: (typeof LOCALES)[number], scale?: number): Promise<void> {
      if (scale !== undefined) document.documentElement.style.setProperty('--app-font-scale', String(scale));
      await render({ mode: 'add' }, catalogTranslationStub(locale));
      const host = el();
      host.style.display = 'block';
      host.style.width = `${widthPx}px`;
      host.querySelector<HTMLElement>('mat-dialog-content')?.style.setProperty('display', 'block');
      pinToggleFace(host);
      fixture.detectChanges();
      settleAnimations(document);
    }

    function expectLabelWhole(control: string, key: string, locale: (typeof LOCALES)[number], context: string): void {
      const label = fieldOf(control)?.querySelector<HTMLElement>('.mdc-floating-label') ?? null;
      expect(label).withContext(`${context}: the ${control} label`).not.toBeNull();
      if (!label) return;
      expect(label.textContent?.trim())
        .withContext(`${context}: the ${control} label's words`)
        .toBe(catalogTranslator(locale, { strict: true })(key));
      expect(label.clientWidth).withContext(`${context}: the ${control} label's box, px`).toBeGreaterThan(0);
      expect(label.scrollWidth)
        .withContext(`${context}: the ${control} label's words, px, against its box`)
        .toBeLessThanOrEqual(label.clientWidth);
    }

    function expectBothLabelsWhole(locale: (typeof LOCALES)[number], context: string): void {
      expectLabelWhole('targetAmount', 'goal.targetAmount', locale, context);
      expectLabelWhole('currency', 'settings.currency', locale, context);
    }

    function expectStacked(locale: (typeof LOCALES)[number], context: string): void {
      const amount = fieldOf('targetAmount')?.getBoundingClientRect();
      const currency = fieldOf('currency')?.getBoundingClientRect();
      const row = fieldOf('targetAmount')?.parentElement?.getBoundingClientRect();
      expect(amount && currency && row).withContext(`${context}: the row and its two fields`).toBeTruthy();
      if (!amount || !currency || !row) return;
      expect(currency.top)
        .withContext(`${context}: the currency's top, px, against the amount's bottom`)
        .toBeGreaterThanOrEqual(amount.bottom - 0.5);
      expect(amount.width).withContext(`${context}: the amount's width, px, against the row's`).toBeCloseTo(row.width, 1);
      expectBothLabelsWhole(locale, context);
    }

    function expectSideBySide(locale: (typeof LOCALES)[number], context: string): void {
      const amount = fieldOf('targetAmount')?.getBoundingClientRect();
      const currency = fieldOf('currency')?.getBoundingClientRect();
      expect(amount && currency).withContext(`${context}: the two fields`).toBeTruthy();
      if (!amount || !currency) return;
      expect(Math.abs(currency.top - amount.top)).withContext(`${context}: the currency's top, px, from the amount's`).toBeLessThanOrEqual(0.5);
      expectBothLabelsWhole(locale, context);
    }

    for (const locale of LOCALES) {
      for (const scale of [1, EXTRA_LARGE]) {
        it(`stacks the currency under the amount in a ${PHONE_320_PX} px dialog at text size ${scale}, each label whole, in ${locale}`, async () => {
          await renderAt(PHONE_320_PX, locale, scale === 1 ? undefined : scale);
          expect(rootFontPx()).withContext('the root font, px').toBeCloseTo(16 * scale, 1);
          expectStacked(locale, `${locale} at ${PHONE_320_PX} px, size ${scale}`);
        });
      }

      it(`keeps the amount and the currency side by side in a ${PHONE_375_PX} px dialog, each label whole, in ${locale}`, async () => {
        await renderAt(PHONE_375_PX, locale);
        expectSideBySide(locale, `${locale} at ${PHONE_375_PX} px`);
      });

      it(`keeps the amount and the currency side by side in a desktop's ${DESKTOP_DIALOG_PX} px dialog, in ${locale} (pin)`, async () => {
        await renderAt(DESKTOP_DIALOG_PX, locale);
        expectSideBySide(locale, `${locale} at ${DESKTOP_DIALOG_PX} px`);
      });
    }
  });

  describe("a checklist item's row, as the dialog gives it at a phone and at a desktop", () => {
    /** The dialog in a 320 px window: its row is 272 px at the default text size. */
    const PHONE_320_PX = 320;
    /** The dialog's own width at its call site, the roomy size. */
    const DESKTOP_DIALOG_PX = 520;
    const EXTRA_LARGE = 1.3;
    const LOCALES = ['en', 'ja', 'tc'] as const;
    type Locale = (typeof LOCALES)[number];

    const itemRow = () => el().querySelector<HTMLElement>('.item-row');
    const nameField = () => itemRow()?.querySelector<HTMLElement>('mat-form-field:first-child') ?? null;
    const amountField = () => itemRow()?.querySelector<HTMLElement>('mat-form-field:nth-child(2)') ?? null;
    const removeButton = () => itemRow()?.querySelector<HTMLElement>('button') ?? null;
    const rootFontPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    async function renderAt(widthPx: number, locale: Locale, scale?: number): Promise<void> {
      if (scale !== undefined) document.documentElement.style.setProperty('--app-font-scale', String(scale));
      await render({ mode: 'add' }, catalogTranslationStub(locale));
      const host = el();
      host.style.display = 'block';
      host.style.width = `${widthPx}px`;
      host.querySelector<HTMLElement>('mat-dialog-content')?.style.setProperty('display', 'block');
      pinToggleFace(host);
      host.querySelector<HTMLButtonElement>('.items-header button')?.click();
      fixture.detectChanges();
      settleAnimations(document);
    }

    function expectLabelWhole(field: HTMLElement | null, key: string, locale: Locale, context: string): void {
      const label = field?.querySelector<HTMLElement>('.mdc-floating-label') ?? null;
      expect(label).withContext(`${context}: the label of ${key}`).not.toBeNull();
      if (!label) return;
      expect(label.textContent?.trim())
        .withContext(`${context}: the label's words`)
        .toBe(catalogTranslator(locale, { strict: true })(key));
      expect(label.clientWidth).withContext(`${context}: ${key}'s box, px`).toBeGreaterThan(0);
      expect(label.scrollWidth)
        .withContext(`${context}: ${key}'s words, px, against its box`)
        .toBeLessThanOrEqual(label.clientWidth);
    }

    function expectLabelsWhole(locale: Locale, context: string): void {
      expectLabelWhole(nameField(), 'goal.itemName', locale, context);
      expectLabelWhole(amountField(), 'goal.itemAmount', locale, context);
    }

    function expectOneLine(locale: Locale, context: string): void {
      const name = nameField()?.getBoundingClientRect();
      const amount = amountField()?.getBoundingClientRect();
      const remove = removeButton()?.getBoundingClientRect();
      expect(name && amount && remove).withContext(`${context}: the three`).toBeTruthy();
      if (!name || !amount || !remove) return;
      expect(Math.abs(amount.top - name.top)).withContext(`${context}: the amount's top, px, from the name's`).toBeLessThanOrEqual(0.5);
      expect(remove.top).withContext(`${context}: the button's top, px, against the name's bottom`).toBeLessThan(name.bottom);
      expectLabelsWhole(locale, context);
    }

    function expectStacked(locale: Locale, context: string): void {
      const row = itemRow()?.getBoundingClientRect();
      const name = nameField()?.getBoundingClientRect();
      const amount = amountField()?.getBoundingClientRect();
      const remove = removeButton()?.getBoundingClientRect();
      expect(row && name && amount && remove).withContext(`${context}: the row and its three`).toBeTruthy();
      if (!row || !name || !amount || !remove) return;
      expect(amount.top).withContext(`${context}: the amount's top, px, against the name's bottom`).toBeGreaterThanOrEqual(name.bottom - 0.5);
      expect(name.width).withContext(`${context}: the name's width, px, against the row's`).toBeCloseTo(row.width, 1);
      expect(remove.top).withContext(`${context}: the button's top, px, against the name's bottom`).toBeGreaterThanOrEqual(name.bottom - 0.5);
      expect(remove.right).withContext(`${context}: the button's right, px, against the row's`).toBeLessThanOrEqual(row.right + 0.5);
      expect(remove.width).withContext(`${context}: the button's width, px`).toBeGreaterThanOrEqual(40);
      expect(remove.height).withContext(`${context}: the button's height, px`).toBeGreaterThanOrEqual(40);
      expectLabelsWhole(locale, context);
    }

    for (const locale of LOCALES) {
      it(`keeps the name, the amount and the delete button on one line in a ${PHONE_320_PX} px dialog, each label whole, in ${locale} (pin)`, async () => {
        await renderAt(PHONE_320_PX, locale);
        expectOneLine(locale, `${locale} at ${PHONE_320_PX} px`);
      });

      it(`stacks the name over the amount and the delete button in a ${PHONE_320_PX} px dialog at text size ${EXTRA_LARGE}, each label whole, in ${locale}`, async () => {
        await renderAt(PHONE_320_PX, locale, EXTRA_LARGE);
        expect(rootFontPx()).withContext('the root font, px').toBeCloseTo(16 * EXTRA_LARGE, 1);
        expectStacked(locale, `${locale} at ${PHONE_320_PX} px, size ${EXTRA_LARGE}`);
      });

      it(`keeps the name, the amount and the delete button on one line in a desktop's ${DESKTOP_DIALOG_PX} px dialog, in ${locale} (pin)`, async () => {
        await renderAt(DESKTOP_DIALOG_PX, locale);
        expectOneLine(locale, `${locale} at ${DESKTOP_DIALOG_PX} px`);
      });
    }
  });

  describe("its purchase list's header, as the dialog gives it at a phone and at a desktop", () => {
    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    async function headerAt(widthPx: number, locale: 'en' | 'ja' | 'tc'): Promise<{ row: DOMRect; title: DOMRect; add: DOMRect }> {
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      expect(getComputedStyle(document.documentElement).fontSize).withContext('the root at text size 1.3').toBe('20.8px');
      await render({ mode: 'add' }, catalogTranslationStub(locale));
      const host = el();
      host.style.display = 'block';
      host.style.width = `${widthPx}px`;
      host.querySelector<HTMLElement>('mat-dialog-content')?.style.setProperty('display', 'block');
      pinToggleFace(host);
      fixture.detectChanges();
      settleAnimations(document);
      const box = (selector: string) => host.querySelector(selector)!.getBoundingClientRect();
      return { row: box('.items-header'), title: box('.items-title'), add: box('.items-header button') };
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const width of [280, 312, 320]) {
        it(`keeps the heading and Add item 8px apart or on two lines, inside the row, in a ${width}px dialog at text size 1.3, in ${locale}`, async () => {
          const { row, title, add } = await headerAt(width, locale);

          const apart = add.left - title.right >= 7.5 || add.top - title.bottom >= 7.5;
          expect(apart)
            .withContext(`8px apart or on two lines: ${add.left - title.right}px along the row, ${add.top - title.bottom}px down it`)
            .toBeTrue();
          expect(textLines(el().querySelector('.items-title')!)).withContext("the heading's lines").toBe(1);
          expect(textLines(el().querySelector('.items-header .mdc-button__label')!)).withContext("Add item's lines").toBe(1);
          for (const [name, part] of [['the heading', title], ['Add item', add]] as const) {
            expect(part.left).withContext(`${name} starts in the row`).toBeGreaterThanOrEqual(row.left - 0.5);
            expect(part.right).withContext(`${name} ends in the row`).toBeLessThanOrEqual(row.right + 0.5);
          }
        });
      }

      it(`keeps the heading and Add item at the two ends of one line in a desktop's 520px dialog, in ${locale} (pin)`, async () => {
        const { row, title, add } = await headerAt(520, locale);

        expect(add.top).withContext('Add item starts above the heading\'s end').toBeLessThan(title.bottom);
        expect(title.left).withContext('the heading starts the row').toBeCloseTo(row.left, 0);
        expect(add.right).withContext('Add item ends the row').toBeCloseTo(row.right, 0);
      });
    }
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await render({ mode: 'add' });
    await readDialogActions(GoalFormComponent, { data: { mode: 'add' } }, container => {
      expectSharedRow(actionRowLook(container), 'the goal form');
      expect(actionRowLook(container).buttons[0].kind).withContext('its way out').toBe('stroked');
      expectStacked(stackedLook(container), 'the goal form');
    });
  });
});
