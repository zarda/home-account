import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSelect } from '@angular/material/select';
import { MatTooltip } from '@angular/material/tooltip';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { provideNativeDateAdapter } from '@angular/material/core';
import { BudgetFormComponent, BudgetFormDialogData } from './budget-form.component';
import { BudgetService } from '../../../core/services/budget.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ThemeService } from '../../../core/services/theme.service';
import { Budget, Category, DEFAULT_FONT_SCALE, FONT_SCALES, User } from '../../../models';
import { Subject, of } from 'rxjs';
import {
  AUDIT_SCHEMES,
  GLYPH_PROBE_COLOURS,
  type Translator,
  accessibleDescription,
  accessibleName,
  catalogTranslator,
  chooseOption,
  contentWidthPx,
  eachOptionState,
  expectPainted,
  expectToken,
  iconBox,
  iconSquare,
  paintedBackground,
  paintedColor,
  placeholderWidthPx,
  ratio,
  runAxe,
  settleAnimations,
  summarizeViolations,
  textLines,
  tokenValue,
  withScheme,
  withTheme,
  provideNoMotion,
} from '../../../core/services/testing';

/**
 * Karma serves no fonts (docs/testing.md), so the width cases pin the face the
 * overflow specs pin. Material's fields and buttons take theirs from the
 * --mat-sys tokens rather than from the host.
 */
const FACE = "Verdana, 'DejaVu Sans', sans-serif";

function pinFace(host: HTMLElement): void {
  host.style.fontFamily = FACE;
  for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
    host.style.setProperty(token, FACE);
  }
}

describe('BudgetFormComponent', () => {
  let component: BudgetFormComponent;
  let fixture: ComponentFixture<BudgetFormComponent>;
  let mockDialogRef: jasmine.SpyObj<MatDialogRef<BudgetFormComponent>>;
  let mockBudgetService: jasmine.SpyObj<BudgetService>;
  let mockCategoryService: {
    categories: ReturnType<typeof signal>;
    expenseCategories: ReturnType<typeof signal>;
    loadCategories: jasmine.Spy;
  };
  let mockCurrencyService: jasmine.SpyObj<CurrencyService>;
  let mockAuthService: {
    currentUser: ReturnType<typeof signal>;
  };
  let mockTranslationService: jasmine.SpyObj<TranslationService>;

  const mockCategories: Category[] = [
    {
      id: 'cat1',
      userId: null,
      name: 'Food & Drinks',
      icon: 'restaurant',
      color: '#FF5722',
      type: 'expense',
      order: 1,
      isActive: true,
      isDefault: true
    },
    {
      id: 'cat2',
      userId: null,
      name: 'Transportation',
      icon: 'directions_car',
      color: '#2196F3',
      type: 'expense',
      order: 2,
      isActive: true,
      isDefault: true
    }
  ];

  const mockCurrencies = [
    { code: 'USD', nameKey: 'currencies.usd', symbol: '$' },
    { code: 'EUR', nameKey: 'currencies.eur', symbol: '€' },
    { code: 'TWD', nameKey: 'currencies.twd', symbol: 'NT$' }
  ];

  const mockTimestamp = {
    seconds: Math.floor(Date.now() / 1000),
    nanoseconds: 0,
    toDate: () => new Date(),
    toMillis: () => Date.now(),
    isEqual: () => false,
    toJSON: () => ({ seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 })
  } as unknown as Timestamp;

  const mockUser: User = {
    id: 'user1',
    email: 'test@example.com',
    displayName: 'Test User',
    photoURL: 'https://example.com/photo.jpg',
    preferences: {
      baseCurrency: 'USD',
      theme: 'light',
      language: 'en',
      dateFormat: 'MM/DD/YYYY',
      defaultCategories: []
    },
    createdAt: mockTimestamp,
    lastLoginAt: mockTimestamp
  };

  const createMockBudget = (overrides: Partial<Budget> = {}): Budget => ({
    id: 'budget1',
    userId: 'user1',
    name: 'Food Budget',
    categoryId: 'cat1',
    amount: 1000,
    spent: 500,
    currency: 'USD',
    period: 'monthly',
    alertThreshold: 80,
    isActive: true,
    startDate: mockTimestamp,
    createdAt: mockTimestamp,
    updatedAt: mockTimestamp,
    ...overrides
  });

  const setupTestBed = (dialogData: BudgetFormDialogData) => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    mockBudgetService = jasmine.createSpyObj('BudgetService', ['createBudget', 'updateBudget']);
    mockBudgetService.createBudget.and.returnValue(Promise.resolve('newBudgetId'));
    mockBudgetService.updateBudget.and.returnValue(Promise.resolve());

    mockCategoryService = {
      categories: signal(mockCategories),
      expenseCategories: signal(mockCategories),
      loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([]))
    };

    mockCurrencyService = jasmine.createSpyObj('CurrencyService', ['getSupportedCurrencies']);
    mockCurrencyService.getSupportedCurrencies.and.returnValue(mockCurrencies);

    mockAuthService = {
      currentUser: signal(mockUser)
    };

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => {
      const translations: Record<string, string> = {
        'budgets.createBudget': 'Create Budget',
        'budgets.editBudget': 'Edit Budget',
        'budgets.name': 'Name',
        'budgets.category': 'Category',
        'budgets.amount': 'Amount',
        'budgets.currency': 'Currency',
        'budgets.period': 'Period',
        'budgets.alertThreshold': 'Alert Threshold',
        'budgets.startDate': 'Start Date',
        'transactions.weekly': 'Weekly',
        'transactions.monthly': 'Monthly',
        'transactions.yearly': 'Yearly',
        'common.cancel': 'Cancel',
        'common.save': 'Save'
      };
      return translations[key] || key;
    });

    return TestBed.configureTestingModule({
      imports: [BudgetFormComponent],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: MAT_DIALOG_DATA, useValue: dialogData },
        { provide: BudgetService, useValue: mockBudgetService },
        { provide: CategoryService, useValue: mockCategoryService },
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: TranslationService, useValue: mockTranslationService },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info'])
        },
        provideNoMotion(),
        provideNativeDateAdapter()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();
  };

  /**
   * The add form, painted with the surface Material gives the dialog
   * container (`dialog-container-color` is `surface` in M3), which is what it
   * sits on in the app. `t`, when given, answers in place of the key table.
   */
  async function renderOnDialogSurface(t?: Translator): Promise<void> {
    await setupTestBed({ mode: 'add' });
    if (t) mockTranslationService.t.and.callFake(t);
    fixture = TestBed.createComponent(BudgetFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.background = 'var(--mat-sys-surface)';
  }

  describe('Add Mode', () => {
    beforeEach(async () => {
      await setupTestBed({ mode: 'add' });
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('closes the categories read it opened once it is destroyed', () => {
      const live = new Subject<Category[]>();
      mockCategoryService.categories.set([]);
      mockCategoryService.loadCategories.and.returnValue(live);
      const own = TestBed.createComponent(BudgetFormComponent);
      own.detectChanges();
      expect(live.observed).withContext('the read while the form is open').toBeTrue();

      own.destroy();

      expect(live.observed).withContext('the read once the form is destroyed').toBeFalse();
    });

    it('opens and closes its own categories read when the list is already cached', () => {
      const live = new Subject<Category[]>();
      mockCategoryService.categories.set(mockCategories);
      mockCategoryService.loadCategories.and.returnValue(live);
      const own = TestBed.createComponent(BudgetFormComponent);
      own.detectChanges();
      expect(live.observed).withContext('the read while the form is open').toBeTrue();

      own.destroy();

      expect(live.observed).withContext('the read once the form is destroyed').toBeFalse();
    });

    it('should initialize form with empty values', () => {
      expect(component.form.get('name')?.value).toBe('');
      expect(component.form.get('categoryId')?.value).toBe('');
      expect(component.form.get('amount')?.value).toBe('');
      expect(component.form.get('startDate')?.value).toBeNull();
    });

    it('should use default currency from user preferences', () => {
      expect(component.form.get('currency')?.value).toBe('USD');
    });

    it('should use default period as monthly', () => {
      expect(component.form.get('period')?.value).toBe('monthly');
    });

    it('should use default alert threshold of 80', () => {
      expect(component.form.get('alertThreshold')?.value).toBe(80);
    });

    it('should have expense categories available', () => {
      expect(component.expenseCategories()).toEqual(mockCategories);
    });

    it('should have currencies available', () => {
      expect(component.currencies).toEqual(mockCurrencies);
    });

    it('should have periods available', () => {
      expect(component.periods.length).toBe(3);
      expect(component.periods.map(p => p.value)).toEqual(['weekly', 'monthly', 'yearly']);
    });
  });

  describe('Edit Mode', () => {
    const existingBudget = createMockBudget({
      name: 'Existing Budget',
      categoryId: 'cat2',
      amount: 2000,
      currency: 'EUR',
      period: 'yearly',
      alertThreshold: 90
    });

    beforeEach(async () => {
      await setupTestBed({ mode: 'edit', budget: existingBudget });
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should initialize form with budget values', () => {
      expect(component.form.get('name')?.value).toBe('Existing Budget');
      expect(component.form.get('categoryId')?.value).toBe('cat2');
      expect(component.form.get('amount')?.value).toBe(2000);
      expect(component.form.get('currency')?.value).toBe('EUR');
      expect(component.form.get('period')?.value).toBe('yearly');
      expect(component.form.get('alertThreshold')?.value).toBe(90);
    });

    it('should load startDate from existing budget', () => {
      const startDateValue = component.form.get('startDate')?.value;
      expect(startDateValue).toBeInstanceOf(Date);
    });
  });

  describe('Form Validation', () => {
    beforeEach(async () => {
      await setupTestBed({ mode: 'add' });
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should require name', () => {
      const nameControl = component.form.get('name');
      expect(nameControl?.hasError('required')).toBe(true);

      nameControl?.setValue('Test Budget');
      expect(nameControl?.hasError('required')).toBe(false);
    });

    it('should require categoryId', () => {
      const categoryControl = component.form.get('categoryId');
      expect(categoryControl?.hasError('required')).toBe(true);

      categoryControl?.setValue('cat1');
      expect(categoryControl?.hasError('required')).toBe(false);
    });

    it('should require amount', () => {
      const amountControl = component.form.get('amount');
      expect(amountControl?.hasError('required')).toBe(true);

      amountControl?.setValue(100);
      expect(amountControl?.hasError('required')).toBe(false);
    });

    it('should require amount to be at least 0.01', () => {
      const amountControl = component.form.get('amount');
      amountControl?.setValue(0);
      expect(amountControl?.hasError('min')).toBe(true);

      amountControl?.setValue(0.01);
      expect(amountControl?.hasError('min')).toBe(false);
    });

    it('should be invalid when form is incomplete', () => {
      expect(component.form.valid).toBe(false);
    });

    it('should be valid when all required fields are filled', () => {
      component.form.patchValue({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100,
        currency: 'USD',
        period: 'monthly'
      });
      expect(component.form.valid).toBe(true);
    });
  });

  describe('formatThreshold', () => {
    beforeEach(async () => {
      await setupTestBed({ mode: 'add' });
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should format threshold as percentage', () => {
      expect(component.formatThreshold(80)).toBe('80%');
      expect(component.formatThreshold(50)).toBe('50%');
      expect(component.formatThreshold(100)).toBe('100%');
    });
  });

  describe('onSubmit in Add Mode', () => {
    beforeEach(async () => {
      await setupTestBed({ mode: 'add' });
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should not submit if form is invalid', async () => {
      await component.onSubmit();
      expect(mockBudgetService.createBudget).not.toHaveBeenCalled();
    });

    it('should not submit if already submitting', async () => {
      component.form.patchValue({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100
      });
      component.isSubmitting.set(true);

      await component.onSubmit();
      expect(mockBudgetService.createBudget).not.toHaveBeenCalled();
    });

    it('should call createBudget in add mode', async () => {
      component.form.patchValue({
        name: '  Test Budget  ',
        categoryId: 'cat1',
        amount: '100',
        currency: 'USD',
        period: 'monthly',
        alertThreshold: 80
      });

      await component.onSubmit();

      expect(mockBudgetService.createBudget).toHaveBeenCalledWith({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100,
        currency: 'USD',
        period: 'monthly',
        alertThreshold: 80
      });
    });

    it('reports a failed save instead of swallowing it', async () => {
      mockBudgetService.createBudget.and.rejectWith(new Error('permission-denied'));
      spyOn(console, 'error');
      component.form.patchValue({ name: 'Test Budget', categoryId: 'cat1', amount: 100 });

      await component.onSubmit();

      const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      expect(notifications.error).toHaveBeenCalledWith('common.error');
      expect(console.error).toHaveBeenCalled();
      expect(mockDialogRef.close).not.toHaveBeenCalled();
      expect(component.isSubmitting()).toBeFalse();
    });

    it('should close dialog with true on success', async () => {
      component.form.patchValue({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100
      });

      await component.onSubmit();

      expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    });

    it('should set isSubmitting during submission', fakeAsync(() => {
      mockBudgetService.createBudget.and.returnValue(
        new Promise(resolve => setTimeout(() => resolve('id'), 100))
      );

      component.form.patchValue({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100
      });

      const submitPromise = component.onSubmit();
      expect(component.isSubmitting()).toBe(true);

      tick(100);
      submitPromise.then(() => {
        expect(component.isSubmitting()).toBe(false);
      });
    }));

    it('should reset isSubmitting on error', async () => {
      mockBudgetService.createBudget.and.returnValue(Promise.reject(new Error('Failed')));
      spyOn(console, 'error');

      component.form.patchValue({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100
      });

      await component.onSubmit();

      expect(component.isSubmitting()).toBe(false);
      expect(console.error).toHaveBeenCalledWith('[BudgetForm] Save failed:', jasmine.any(Error));
    });

    it('should include startDate in createBudget when provided', async () => {
      const customStartDate = new Date(2024, 0, 15); // Jan 15, 2024
      component.form.patchValue({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100,
        currency: 'USD',
        period: 'monthly',
        alertThreshold: 80,
        startDate: customStartDate
      });

      await component.onSubmit();

      expect(mockBudgetService.createBudget).toHaveBeenCalledWith({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100,
        currency: 'USD',
        period: 'monthly',
        alertThreshold: 80,
        startDate: customStartDate
      });
    });

    it('should not include startDate in createBudget when null', async () => {
      component.form.patchValue({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100,
        currency: 'USD',
        period: 'monthly',
        alertThreshold: 80,
        startDate: null
      });

      await component.onSubmit();

      expect(mockBudgetService.createBudget).toHaveBeenCalledWith({
        name: 'Test Budget',
        categoryId: 'cat1',
        amount: 100,
        currency: 'USD',
        period: 'monthly',
        alertThreshold: 80
      });
    });
  });

  describe('onSubmit in Edit Mode', () => {
    const existingBudget = createMockBudget();

    beforeEach(async () => {
      await setupTestBed({ mode: 'edit', budget: existingBudget });
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should call updateBudget in edit mode', async () => {
      component.form.patchValue({
        name: 'Updated Budget',
        categoryId: 'cat2',
        amount: 2000
      });

      await component.onSubmit();

      expect(mockBudgetService.updateBudget).toHaveBeenCalledWith(
        'budget1',
        jasmine.objectContaining({
          name: 'Updated Budget',
          categoryId: 'cat2',
          amount: 2000
        })
      );
    });
  });

  describe('onCancel', () => {
    beforeEach(async () => {
      await setupTestBed({ mode: 'add' });
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should close dialog with false', () => {
      component.onCancel();
      expect(mockDialogRef.close).toHaveBeenCalledWith(false);
    });
  });

  describe('UI rendering', () => {
    beforeEach(async () => {
      await setupTestBed({ mode: 'add' });
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should display dialog title for add mode', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      // Check for translation key or translated text
      expect(compiled.textContent?.includes('Create Budget') || compiled.textContent?.includes('budget.createBudget')).toBe(true);
    });

    it('should display form fields', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('input[formControlName="name"]')).toBeTruthy();
      expect(compiled.querySelector('mat-select[formControlName="categoryId"]')).toBeTruthy();
      expect(compiled.querySelector('input[formControlName="amount"]')).toBeTruthy();
      expect(compiled.querySelector('mat-select[formControlName="currency"]')).toBeTruthy();
      expect(compiled.querySelector('mat-select[formControlName="period"]')).toBeTruthy();
    });

    it('should display cancel and create buttons', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      // Check for translation key or translated text
      expect(compiled.textContent?.includes('Cancel') || compiled.textContent?.includes('common.cancel')).toBe(true);
      expect(compiled.textContent?.includes('Create Budget') || compiled.textContent?.includes('budget.createBudget')).toBe(true);
    });

    it("hides the submitting spinner: the button's label text stays visible beside it", () => {
      component.isSubmitting.set(true);
      fixture.detectChanges();

      const spinner = fixture.nativeElement.querySelector('mat-spinner');
      expect(spinner?.getAttribute('aria-hidden')).toBe('true');
    });

    describe('the start date', () => {
      const errors = () =>
        Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('mat-error'), n => n.textContent?.trim());

      /** What the user does: replaces the field's text and leaves it. */
      function typeStart(text: string): void {
        const input = (fixture.nativeElement as HTMLElement)
          .querySelector<HTMLInputElement>('input[formControlName="startDate"]')!;
        input.value = text;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('blur'));
        fixture.detectChanges();
      }

      it('says a date it cannot read is not one', () => {
        expect(errors()).toEqual([]);

        typeStart('not a date');

        expect(errors()).toEqual(['datepicker.dateInvalid']);
      });

      it('shows nothing once its text is cleared, the field being optional (pin)', () => {
        component.form.patchValue({ startDate: new Date(2026, 7, 19) });
        fixture.detectChanges();
        expect(component.form.value.startDate).toEqual(new Date(2026, 7, 19));

        typeStart('');

        expect(component.form.value.startDate).toBeNull();
        expect(errors()).toEqual([]);
      });

      it('says when the period begins under the field and describes its input by those words, with nothing left to hover for', () => {
        const host = fixture.nativeElement as HTMLElement;
        const input = host.querySelector<HTMLInputElement>('input[formControlName="startDate"]');
        const field = input?.closest('mat-form-field') ?? null;
        expect(field).withContext("the start date's field").not.toBeNull();
        if (!input || !field) return;

        expect(field.querySelector('mat-hint')?.textContent?.trim())
          .withContext('the words shown under the field')
          .toBe('budget.startDateTooltip');
        expect(accessibleDescription(input))
          .withContext('what a screen reader hears after the name, on focus alone')
          .toBe('budget.startDateTooltip');
        expect(fixture.debugElement.queryAll(By.directive(MatTooltip)).length)
          .withContext('a tooltip, which neither a Tab into the input nor a touch shows')
          .toBe(0);
      });
    });

    describe('the category options', () => {
      const categorySelect = () =>
        fixture.debugElement.queryAll(By.directive(MatSelect))
          .find(node => (node.nativeElement as HTMLElement).getAttribute('formControlName') === 'categoryId')!;

      afterEach(() => {
        document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
      });

      // The viewValue is what typeahead matches; an icon nested in a wrapper
      // put its ligature in front of every name.
      it('names each option by its category alone', () => {
        expect(categorySelect().injector.get(MatSelect).options.map(option => option.viewValue))
          .toEqual(['Food & Drinks', 'Transportation']);
      });

      it('sizes each option icon at --text-lg, a square of it', () => {
        // A pin: `mat-option > mat-icon` keeps the size the icon's old important large-text utility gave it.
        (categorySelect().nativeElement.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
        fixture.detectChanges();

        const icons = Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-select-panel mat-option mat-icon'));
        expect(icons.length).toBe(2);
        const expected = tokenValue('--text-lg', 'font-size');
        for (const icon of icons) {
          const style = getComputedStyle(icon);
          expect(style.fontSize).toBe(expected);
          expect(style.width).toBe(expected);
          expect(style.height).toBe(expected);
        }
      });

      it("sizes the closed select's icon at --text-lg, its box and line box the same", () => {
        chooseOption(categorySelect().injector.get(MatSelect), 'cat1', () => fixture.detectChanges());

        const icon = fixture.nativeElement.querySelector('mat-select-trigger mat-icon') as HTMLElement;
        expect(icon?.textContent?.trim()).toBe('restaurant');
        expect(iconBox(icon)).toEqual(iconSquare('--text-lg'));
      });
    });
  });

  describe('colours (real template)', () => {
    const THEMES = ['light', 'dark'] as const;
    const el = () => fixture.nativeElement as HTMLElement;

    beforeEach(() => renderOnDialogSurface());

    // The category select's panel renders into the CDK overlay.
    afterEach(() => {
      document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
    });

    it('paints the threshold label, its value and the scale ends in the theme text tokens at AA, in both themes', () => {
      const label = el().querySelector('#threshold-label') as HTMLElement;
      const ends = Array.from(el().querySelectorAll('.slider-container > div > span')) as HTMLElement[];
      expect(ends.map(end => end.textContent?.trim())).toEqual(['50%', '100%']);
      const lines = [
        ['label', label, '--text-muted'],
        // The value sits beside the label's words, outside the span that names the slider.
        ['value', label.parentElement!.querySelector('strong') as HTMLElement, '--text-secondary'],
        ['scale start', ends[0], '--text-muted'],
        ['scale end', ends[1], '--text-muted'],
      ] as const;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          for (const [name, node, token] of lines) {
            expectPainted(node, token, `${theme} ${name}`);
          }
        });
      }
    });

    // A category's glyph is drawn on the dialog in the closed select, and in
    // the panel on an option at rest, active and selected; it is corrected
    // for each. Each probe is chosen in turn, so each is seen selected.
    it('draws each category glyph at AA or better in the closed select and on its panel at rest, active and selected, in both themes', () => {
      const probes: Category[] = Object.entries(GLYPH_PROBE_COLOURS).map(([scheme, color], i) => ({
        ...mockCategories[0],
        id: `probe-${scheme}`,
        name: `probe-${scheme}`,
        color,
        order: 10 + i,
      }));
      mockCategoryService.expenseCategories.set(probes);
      fixture.detectChanges();
      const select = fixture.debugElement.queryAll(By.directive(MatSelect))
        .find(node => (node.nativeElement as HTMLElement).getAttribute('formControlName') === 'categoryId')!
        .injector.get(MatSelect);
      const flush = () => fixture.detectChanges();

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          for (const probe of probes) {
            chooseOption(select, probe.id, flush);
            const closed = el().querySelector('mat-select[formControlName="categoryId"] mat-select-trigger mat-icon') as HTMLElement;
            expect(closed?.textContent?.trim()).withContext(`${scheme} ${probe.id} in the closed select`).toBe(probe.icon);
            expect(ratio(paintedColor(closed), paintedBackground(closed)))
              .withContext(`${scheme} ${probe.color} in the closed select`)
              .toBeGreaterThanOrEqual(4.5);
            eachOptionState(select, flush, (option, state) => {
              const glyph = option._getHostElement().querySelector('mat-icon') as HTMLElement;
              expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
                .withContext(`${scheme} ${probe.id} chosen, ${option.value} ${state}`)
                .toBeGreaterThanOrEqual(4.5);
            });
          }
        });
      }
    });

    it("paints the currency and period values, and the value the slider's focused thumb shows, at AA on the dialog, in both themes", () => {
      fixture.detectChanges();
      const values = Array.from(el().querySelectorAll<HTMLElement>('.mat-mdc-select-value-text'));
      expect(values.map(value => value.textContent?.trim()))
        .withContext('the values an add form opens on, the category still empty')
        .toEqual(['USD', 'Monthly']);
      const thumb = el().querySelector<HTMLInputElement>('mat-slider input[type="range"]');
      expect(thumb).withContext('the slider thumb').not.toBeNull();
      const page = document.scrollingElement ?? document.documentElement;
      const found = page.scrollTop;
      thumb?.focus({ preventScroll: true });
      fixture.detectChanges();
      expect(page.scrollTop).withContext("focusing the thumb leaves Karma's page where it found it").toBe(found);
      const shown = el().querySelector<HTMLElement>('.mdc-slider__value-indicator-text');
      expect(shown?.textContent?.trim()).withContext('the value its bubble shows once the thumb has focus').toBe('80');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          for (const value of values) {
            expectPainted(value, '--mat-sys-on-surface', `${theme} ${value.textContent?.trim()}, a select value axe leaves undecided`);
          }
          expectPainted(shown, '--mat-sys-on-primary', `${theme} the slider's shown value, on its --mat-sys-primary bubble`);
        });
      }
    });

    it('colours the actions rule with --border-primary, in both themes', () => {
      const actions = el().querySelector('mat-dialog-actions');
      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectToken(actions, '--border-primary', `${theme} actions rule`, 'border-top-color');
        });
      }
    });
  });

  /**
   * The alert threshold slider is reached as its `<input type="range">`,
   * which is named by the label's words alone. The value beside them is
   * Material's own `aria-valuetext` on the same input, so the name does not
   * repeat it. Each locale renders its catalog's words, on the surface the
   * dialog gives the form.
   */
  describe('names (real template)', () => {
    const LOCALES: readonly SupportedLocale[] = ['en', 'ja', 'tc'];
    const el = () => fixture.nativeElement as HTMLElement;

    for (const locale of LOCALES) {
      it(`names the alert slider's range input by the label's words, in ${locale}`, async () => {
        await renderOnDialogSurface(catalogTranslator(locale));
        const input = el().querySelector('mat-slider input[type="range"]');
        expect(input).withContext('the slider thumb').not.toBeNull();
        if (!input) return;
        expect(accessibleName(input)).toBe(catalogTranslator(locale, { strict: true })('budget.alertWhenReaches'));
      });

      it(`leaves axe nothing to find over the form, in ${locale}, in both schemes`, async () => {
        await renderOnDialogSurface(catalogTranslator(locale));
        for (const scheme of AUDIT_SCHEMES) {
          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            fixture.detectChanges();
            expect(summarizeViolations(await runAxe(el()))).withContext(`${locale} ${scheme}`).toEqual([]);
          });
        }
      });
    }
  });

  /**
   * styles.scss grows a Material button to fit its content and its padding
   * (min-height: fit-content). Material displays a mat-spinner as a block, so
   * a spinner in the label stacks above the text: 20 px over a 21 px line,
   * plus 8, made Save 49 px at the default scale, 52.15 at Large and 55.3 at
   * Extra large, beside Cancel's 40, for as long as the save ran. Laid on the
   * label's line, it leaves Save at Material's 40.
   *
   * Karma's page loads styles.scss after the components' stylesheets, so a
   * utility class on the spinner wins there; in the app Material's rule lands
   * after it and wins. Each case puts Material's rule last, as the app does.
   * The face is pinned as docs/testing.md *Karma serves no fonts* says.
   */
  describe('the Save button while it saves (real template)', () => {
    let appOrder: HTMLStyleElement;

    beforeEach(async () => {
      await setupTestBed({ mode: 'add' });
      appOrder = document.createElement('style');
      appOrder.textContent = '.mat-mdc-progress-spinner { display: block; }';
      document.body.appendChild(appOrder);
    });

    afterEach(() => {
      appOrder.remove();
      document.documentElement.style.removeProperty('--app-font-scale');
    });

    for (const scale of ['1', '1.15', '1.3'] as const) {
      it(`stays Material's 40 px, as Cancel does, at scale ${scale}`, () => {
        document.documentElement.style.setProperty('--app-font-scale', scale);
        fixture = TestBed.createComponent(BudgetFormComponent);
        component = fixture.componentInstance;
        const host = fixture.nativeElement as HTMLElement;
        pinFace(host);
        fixture.detectChanges();
        component.isSubmitting.set(true);
        fixture.detectChanges();

        const [cancel, save] = Array.from(host.querySelectorAll('mat-dialog-actions button')) as HTMLElement[];
        expect(save?.querySelector('mat-spinner')).withContext('the spinner').toBeTruthy();
        if (!save) return;
        expect(textLines(save.querySelector('.mdc-button__label') as HTMLElement)).withContext('label lines').toBe(1);
        expect(cancel.getBoundingClientRect().height).withContext('Cancel, px').toBe(40);
        expect(save.getBoundingClientRect().height)
          .withContext("Save, px, with Material's spinner rule loaded last, as the app loads it")
          .toBe(40);
      });
    }
  });

  /**
   * Budget Period and Start Date share a row while each half can hold the
   * start date's resting label beside its calendar button, and wrap, each
   * taking the whole row, once it cannot (budget-form.component.scss). The
   * row reads its own room, not the window, so the cases size the host as
   * the dialog is sized and read the live layout. On a 375 px phone the
   * dialog is its 95vw maxWidth, 356 px, and halved, the start date's label
   * was cut, with an ellipsis, and ran under the calendar button, which
   * paints over it (the browser run, in en, ja and tc). Wherever 95vw is
   * wider, from a window of about 505 px, the dialog is its own 480 px, a
   * 432 px row at the default text size, where the two keep their row.
   *
   * The account's text size is set on the root before the form renders, as
   * AccessibilityService sets it, and Karma loads styles.scss, whose html
   * rule reads it: at Large and Extra large the 480 px dialog's row is 424.8
   * and 417.6 px. Halved, the browser run found the label 31.6 px under the
   * button at Extra large in en, 7.6 in ja and 29.2 in tc, and ja's hint,
   * 166 px, in a 138 px room. The face is pinned as docs/testing.md *Karma
   * serves no fonts* says. en is wider in Verdana than in the app's PT Sans,
   * so the default-size 480 px case reads en's layout alone; ja's and tc's
   * glyphs are an em in any face, so for them the case reads the label and
   * the hint as well.
   */
  describe('the period and the start date (real template)', () => {
    /** The dialog in a 375 px window: its 95vw maxWidth. */
    const PHONE_DIALOG_PX = 356;
    /** The dialog's own width, which it keeps wherever 95vw is wider. */
    const DESKTOP_DIALOG_PX = 480;
    /**
     * No window opens the dialog this wide. At Extra large its row, 497.6 px,
     * holds two halves of a basis in px alone (2 × 208 + 20.8 = 436.8), but a
     * 238.4 px half leaves en's label, 197.7 px in PT Sans, 182.4 px beside
     * the button: the basis has to grow with the text.
     */
    const WIDE_HOST_PX = 560;
    const EXTRA_LARGE = 1.3;
    /** Settings' Large and Extra large. */
    const LARGER_SCALES = FONT_SCALES.filter((scale) => scale > DEFAULT_FONT_SCALE);
    const LOCALES: readonly SupportedLocale[] = ['en', 'ja', 'tc'];
    /** The locales whose label and hint the default-size case can read in Karma's face. */
    const READ_AT_DEFAULT: readonly SupportedLocale[] = ['ja', 'tc'];

    const el = () => fixture.nativeElement as HTMLElement;
    const fieldOf = (control: string) =>
      el().querySelector(`[formcontrolname="${control}"]`)?.closest<HTMLElement>('mat-form-field') ?? null;
    /** The period row. */
    const rows = () => Array.from(el().querySelectorAll<HTMLElement>('.period-row'));
    /** The root's font, px, which every rem in the row resolves against. */
    const rootFontPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    /**
     * The add form as wide as its dialog, the face pinned, and the account's
     * text size, when given, on the root first. Material's dialog stylesheet,
     * which displays the content as a block, loads only with a dialog;
     * without it the content is inline, its 24 px padding never reaches the
     * row, and the row is the dialog's width rather than its content box's
     * (308 px at 375).
     */
    async function renderAt(widthPx: number, locale: SupportedLocale, scale?: number): Promise<void> {
      if (scale !== undefined) document.documentElement.style.setProperty('--app-font-scale', String(scale));
      await renderOnDialogSurface(catalogTranslator(locale));
      const host = el();
      host.style.width = `${widthPx}px`;
      host.querySelector<HTMLElement>('mat-dialog-content')?.style.setProperty('display', 'block');
      pinFace(host);
      fixture.detectChanges();
      settleAnimations(document);
    }

    /** The start date's resting label, as drawn: all its words in its box, and none of them under the calendar button. */
    function expectLabelWholeAndClear(locale: SupportedLocale, context: string): void {
      const field = fieldOf('startDate');
      const label = field?.querySelector<HTMLElement>('.mdc-floating-label') ?? null;
      const toggle = field?.querySelector<HTMLElement>('mat-datepicker-toggle button') ?? null;
      expect(label).withContext(`${context}: the label`).not.toBeNull();
      expect(toggle).withContext(`${context}: the calendar button`).not.toBeNull();
      if (!label || !toggle) return;
      expect(label.textContent?.trim())
        .withContext(`${context}: the label's words`)
        .toBe(catalogTranslator(locale, { strict: true })('budget.startDateOptional'));
      expect(label.classList).withContext(`${context}: the label rests`).not.toContain('mdc-floating-label--float-above');
      expect(label.clientWidth).withContext(`${context}: the label's box, px`).toBeGreaterThan(0);
      expect(label.scrollWidth)
        .withContext(`${context}: the label's words, px, against its box`)
        .toBeLessThanOrEqual(label.clientWidth);
      const words = label.getBoundingClientRect();
      const button = toggle.getBoundingClientRect();
      const across = Math.min(words.right, button.right) - Math.max(words.left, button.left);
      const down = Math.min(words.bottom, button.bottom) - Math.max(words.top, button.top);
      expect(across > 0 && down > 0 ? across : 0)
        .withContext(`${context}: px of the label under the calendar button`)
        .toBe(0);
    }

    /** The start date's hint, on its one line inside the input's content box. */
    function expectPlaceholderWhole(locale: SupportedLocale, context: string): void {
      const input = fieldOf('startDate')?.querySelector<HTMLInputElement>('input') ?? null;
      expect(input).withContext(`${context}: the input`).not.toBeNull();
      if (!input) return;
      expect(input.placeholder)
        .withContext(`${context}: the hint's words`)
        .toBe(catalogTranslator(locale, { strict: true })('budget.useDefault'));
      const room = contentWidthPx(input);
      expect(room).withContext(`${context}: the input's room, px`).toBeGreaterThan(0);
      expect(placeholderWidthPx(input))
        .withContext(`${context}: "${input.placeholder}", px, against its room`)
        .toBeLessThanOrEqual(room);
    }

    /** The two stacked and abutting, each the row's width, the label whole and clear, the hint whole. */
    function expectStacked(locale: SupportedLocale, context: string): void {
      const [row] = rows();
      const period = fieldOf('period')?.getBoundingClientRect();
      const start = fieldOf('startDate')?.getBoundingClientRect();
      expect(row && period && start).withContext(`${context}: the row and its two fields`).toBeTruthy();
      if (!row || !period || !start) return;
      const across = row.getBoundingClientRect().width; // not clientWidth, which rounds 417.6
      expect(start.top)
        .withContext(`${context}: the start date's top, px, against the period's bottom`)
        .toBeGreaterThanOrEqual(period.bottom - 0.5);
      expect(start.top - period.bottom).withContext(`${context}: px between the two`).toBeCloseTo(0, 0);
      expect(period.width).withContext(`${context}: the period's width, px, against the row's`).toBeCloseTo(across, 1);
      expect(start.width).withContext(`${context}: the start date's width, px, against the row's`).toBeCloseTo(across, 1);
      expectLabelWholeAndClear(locale, context);
      expectPlaceholderWhole(locale, context);
    }

    for (const locale of LOCALES) {
      it(`stacks the two in a phone's ${PHONE_DIALOG_PX} px dialog, the start date's label whole and clear of its calendar button, in ${locale}`, async () => {
        await renderAt(PHONE_DIALOG_PX, locale);
        expectStacked(locale, `${locale} at 375 px`);
      });

      for (const scale of LARGER_SCALES) {
        it(`stacks the two in a desktop's ${DESKTOP_DIALOG_PX} px dialog at text size ${scale}, the start date's label whole and clear of its calendar button, in ${locale}`, async () => {
          await renderAt(DESKTOP_DIALOG_PX, locale, scale);
          expect(rootFontPx()).withContext("the root font, px, at the account's text size").toBeCloseTo(16 * scale, 1);
          expectStacked(locale, `${locale} at ${scale}`);
        });
      }

      const reads = READ_AT_DEFAULT.includes(locale);
      it(`keeps the period and the start date side by side in a desktop's ${DESKTOP_DIALOG_PX} px dialog at the default text size${reads ? ", the start date's label and hint whole" : ''}, in ${locale} (pin)`, async () => {
        await renderAt(DESKTOP_DIALOG_PX, locale);
        expect(rootFontPx()).withContext('the root font, px, at the default text size').toBe(16);
        const period = fieldOf('period')?.getBoundingClientRect();
        const start = fieldOf('startDate')?.getBoundingClientRect();
        expect(period && start).withContext('the two fields').toBeTruthy();
        if (!period || !start) return;
        expect(Math.abs(start.top - period.top)).withContext("the start date's top, px, from the period's").toBeLessThanOrEqual(0.5);
        expect(start.left).withContext("the start date's left, px, against the period's right").toBeGreaterThanOrEqual(period.right);
        if (!reads) return;
        expectLabelWholeAndClear(locale, `${locale} at ${DESKTOP_DIALOG_PX} px`);
        expectPlaceholderWhole(locale, `${locale} at ${DESKTOP_DIALOG_PX} px`);
      });
    }

    /**
     * The words that say when a budget's period begins, shown under the start
     * date and describing its input: each of their lines inside the field,
     * however many the half or the row gives them, so none runs into the
     * alert threshold below it.
     */
    function expectHintInsideItsField(locale: SupportedLocale, context: string): void {
      const field = fieldOf('startDate');
      const input = field?.querySelector<HTMLInputElement>('input') ?? null;
      const hint = field?.querySelector<HTMLElement>('mat-hint') ?? null;
      const threshold = el().querySelector<HTMLElement>('.threshold-section');
      expect(hint).withContext(`${context}: the hint under the start date`).not.toBeNull();
      if (!field || !input || !hint || !threshold) return;
      const words = catalogTranslator(locale, { strict: true })('budget.startDateTooltip');
      expect(hint.textContent?.trim()).withContext(`${context}: the hint's words`).toBe(words);
      expect(accessibleDescription(input)).withContext(`${context}: what the input is described by`).toBe(words);
      expect(hint.scrollWidth).withContext(`${context}: the hint's words, px, against its box`).toBeLessThanOrEqual(hint.clientWidth);
      const lines = hint.getBoundingClientRect();
      expect(lines.bottom)
        .withContext(`${context}: the hint's last line, px, against its field's bottom`)
        .toBeLessThanOrEqual(field.getBoundingClientRect().bottom + 0.5);
      expect(lines.bottom)
        .withContext(`${context}: the hint's last line, px, against the alert threshold's top`)
        .toBeLessThanOrEqual(threshold.getBoundingClientRect().top + 0.5);
    }

    const HINT_LAYOUTS: readonly { widthPx: number; scale?: number; where: string }[] = [
      { widthPx: PHONE_DIALOG_PX, where: `a phone's ${PHONE_DIALOG_PX} px dialog` },
      { widthPx: PHONE_DIALOG_PX, scale: EXTRA_LARGE, where: `a phone's ${PHONE_DIALOG_PX} px dialog at text size ${EXTRA_LARGE}` },
      { widthPx: DESKTOP_DIALOG_PX, where: `a desktop's ${DESKTOP_DIALOG_PX} px dialog, beside the period` },
    ];

    for (const locale of LOCALES) {
      for (const { widthPx, scale, where } of HINT_LAYOUTS) {
        it(`shows when the period begins under the start date, inside its field and above the alert threshold, in ${where}, in ${locale}`, async () => {
          await renderAt(widthPx, locale, scale);
          expectHintInsideItsField(locale, `${locale} in ${where}`);
        });
      }
    }

    it("words en's hint as a phrase that names the budget period with its article, being on screen and read with the input", async () => {
      await renderAt(DESKTOP_DIALOG_PX, 'en');
      const hint = fieldOf('startDate')?.querySelector<HTMLElement>('mat-hint') ?? null;
      expect(hint?.textContent?.trim())
        .withContext("en's words under the start date, which its input is described by")
        .toBe('Defines when the budget period begins');
    });

    it(`stacks the two in a ${WIDE_HOST_PX} px host at text size ${EXTRA_LARGE}, the basis growing with the text, in en`, async () => {
      await renderAt(WIDE_HOST_PX, 'en', EXTRA_LARGE);
      expect(rootFontPx()).withContext("the root font, px, at the account's text size").toBeCloseTo(16 * EXTRA_LARGE, 1);
      expectStacked('en', `en in a ${WIDE_HOST_PX} px host at ${EXTRA_LARGE}`);
    });
  });
});
