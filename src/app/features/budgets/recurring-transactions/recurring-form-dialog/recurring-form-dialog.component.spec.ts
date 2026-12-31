import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSelect } from '@angular/material/select';
import { signal, NO_ERRORS_SCHEMA } from '@angular/core';
import { Subject, of } from 'rxjs';
import { Timestamp } from '@angular/fire/firestore';
import { provideNativeDateAdapter } from '@angular/material/core';

import {
  RecurringFormDialogComponent,
  RecurringFormDialogData
} from './recurring-form-dialog.component';
import { AuthService } from '../../../../core/services/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { ThemeService } from '../../../../core/services/theme.service';
import { Category, MAX_REMINDER_LEAD_DAYS, RecurringTransaction } from '../../../../models';
import {
  AUDIT_SCHEMES,
  GLYPH_PROBE_COLOURS,
  accessibleName,
  atTextSize,
  brokenWords,
  expectLabelWhole,
  pinToggleFace,
  settleAnimations,
  catalogTranslator,
  chooseOption,
  createCategory,
  eachOptionState,
  paintedBackground,
  paintedColor,
  provideAppDatepickerForTests,
  ratio,
  withScheme,
  provideNoMotion,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
} from '../../../../core/services/testing';

describe('RecurringFormDialogComponent', () => {
  let component: RecurringFormDialogComponent;
  let fixture: ComponentFixture<RecurringFormDialogComponent>;
  let mockDialogRef: jasmine.SpyObj<MatDialogRef<RecurringFormDialogComponent>>;
  let mockAuthService: jasmine.SpyObj<AuthService>;
  let mockCategoryService: jasmine.SpyObj<CategoryService>;
  let mockCurrencyService: jasmine.SpyObj<CurrencyService>;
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
      name: 'Salary',
      icon: 'payments',
      color: '#4CAF50',
      type: 'income',
      order: 1,
      isActive: true,
      isDefault: true
    }
  ];

  const mockCurrencies = [
    { code: 'USD', name: 'US Dollar', symbol: '$' },
    { code: 'EUR', name: 'Euro', symbol: '€' }
  ];

  beforeEach(async () => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    mockAuthService = jasmine.createSpyObj('AuthService', [], {
      currentUser: signal({
        preferences: { baseCurrency: 'USD', theme: 'light', language: 'en', dateFormat: 'MM/DD/YYYY' }
      })
    });

    mockCategoryService = jasmine.createSpyObj('CategoryService', ['loadCategories']);
    mockCategoryService.loadCategories.and.returnValue(of(mockCategories));

    mockCurrencyService = jasmine.createSpyObj('CurrencyService', [], {
      currencies: signal(mockCurrencies)
    });

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string, params?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        'frequency.daily': 'Daily',
        'frequency.weekly': 'Weekly',
        'frequency.monthly': 'Monthly',
        'frequency.yearly': 'Yearly',
        'settings.everyDay': 'Every day',
        'settings.everyNDays': `Every ${params?.['n']} days`,
        'settings.everyMonthOn': `Every month on the ${params?.['day']}${params?.['suffix']}`,
        'settings.everyWeekday': `Every ${params?.['day']}`,
        'settings.everyYear': 'Every year',
        'settings.addRecurring': 'Add Recurring Transaction',
        'settings.editRecurring': 'Edit Recurring Transaction',
        'days.sunday': 'Sunday',
        'days.monday': 'Monday',
        'days.tuesday': 'Tuesday',
        'days.wednesday': 'Wednesday',
        'days.thursday': 'Thursday',
        'days.friday': 'Friday',
        'days.saturday': 'Saturday'
      };
      return translations[key] || key;
    });

    await TestBed.configureTestingModule({
      imports: [RecurringFormDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: MAT_DIALOG_DATA, useValue: {} },
        { provide: AuthService, useValue: mockAuthService },
        { provide: CategoryService, useValue: mockCategoryService },
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: TranslationService, useValue: mockTranslationService },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(RecurringFormDialogComponent, {
        set: { template: '<div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(RecurringFormDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should load categories on init', () => {
      expect(mockCategoryService.loadCategories).toHaveBeenCalled();
    });

    it('closes its categories read once it is destroyed', () => {
      const live = new Subject<Category[]>();
      mockCategoryService.loadCategories.and.returnValue(live);
      const own = TestBed.createComponent(RecurringFormDialogComponent);
      own.detectChanges();
      expect(live.observed).withContext('the read while the dialog is open').toBeTrue();

      own.destroy();

      expect(live.observed).withContext('the read once the dialog is destroyed').toBeFalse();
    });

    it('should default to expense type', () => {
      expect(component.type).toBe('expense');
    });

    it('should default to monthly frequency', () => {
      expect(component.frequencyType).toBe('monthly');
    });

    it('should default interval to 1', () => {
      expect(component.interval).toBe(1);
    });

    it('should default currency to USD', () => {
      expect(component.currency).toBe('USD');
    });
  });

  describe('isEdit', () => {
    it('should return false when no recurring data', () => {
      expect(component.isEdit).toBeFalse();
    });

    it('should return true when recurring data provided', async () => {
      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RecurringFormDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: mockDialogRef },
          { provide: MAT_DIALOG_DATA, useValue: {
            recurring: {
              id: 'rec1',
              name: 'Test',
              type: 'expense',
              amount: 100,
              currency: 'USD',
              categoryId: 'cat1',
              description: '',
              frequency: { type: 'monthly', interval: 1 },
              startDate: Timestamp.now(),
              isActive: true
            } as RecurringTransaction
          }},
          { provide: AuthService, useValue: mockAuthService },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(RecurringFormDialogComponent, {
          set: { template: '<div></div>' }
        })
        .compileComponents();

      const editFixture = TestBed.createComponent(RecurringFormDialogComponent);
      const editComponent = editFixture.componentInstance;
      editFixture.detectChanges();

      expect(editComponent.isEdit).toBeTrue();
    });
  });

  describe('prefill', () => {
    async function createWithPrefill(): Promise<RecurringFormDialogComponent> {
      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RecurringFormDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: mockDialogRef },
          {
            provide: MAT_DIALOG_DATA,
            useValue: {
              prefill: {
                name: 'NETFLIX.COM',
                type: 'expense',
                amount: 15.99,
                currency: 'USD',
                categoryId: 'cat1',
                description: '',
                frequency: { type: 'monthly', interval: 1, dayOfMonth: 15 },
                startDate: new Date(2026, 6, 15)
              }
            } satisfies RecurringFormDialogData
          },
          { provide: AuthService, useValue: mockAuthService },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(RecurringFormDialogComponent, {
          set: { template: '<div></div>' }
        })
        .compileComponents();

      const prefillFixture = TestBed.createComponent(RecurringFormDialogComponent);
      prefillFixture.detectChanges();
      return prefillFixture.componentInstance;
    }

    it('populates the form from a prefill', async () => {
      const prefilled = await createWithPrefill();

      expect(prefilled.name).toBe('NETFLIX.COM');
      expect(prefilled.amount).toBe(15.99);
      expect(prefilled.currency).toBe('USD');
      expect(prefilled.categoryId).toBe('cat1');
      expect(prefilled.frequencyType).toBe('monthly');
      expect(prefilled.interval).toBe(1);
      expect(prefilled.dayOfMonth).toBe(15);
      expect(prefilled.startDate).toEqual(new Date(2026, 6, 15));
    });

    it('stays in create mode with a prefill', async () => {
      const prefilled = await createWithPrefill();

      expect(prefilled.isEdit).toBeFalse();
    });
  });

  describe('day of month defaults', () => {
    async function createEditComponent(
      recurring: RecurringTransaction
    ): Promise<RecurringFormDialogComponent> {
      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RecurringFormDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: mockDialogRef },
          { provide: MAT_DIALOG_DATA, useValue: { recurring } },
          { provide: AuthService, useValue: mockAuthService },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(RecurringFormDialogComponent, {
          set: { template: '<div></div>' }
        })
        .compileComponents();

      const editFixture = TestBed.createComponent(RecurringFormDialogComponent);
      editFixture.detectChanges();
      return editFixture.componentInstance;
    }

    it('prefills no day for a rule that names none', async () => {
      const noDayRule = {
        id: 'rec1',
        name: 'Test',
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'cat1',
        description: '',
        frequency: { type: 'monthly', interval: 1 },
        startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
        isActive: true
      } as RecurringTransaction;

      const editComponent = await createEditComponent(noDayRule);

      expect(editComponent.dayOfMonth).toBeNull();
    });

    it('omits dayOfMonth from the saved frequency for the same-day option', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = 'cat1';
      component.dayOfMonth = null;

      component.save();

      const result = mockDialogRef.close.calls.mostRecent().args[0] as { frequency: Record<string, unknown> };
      expect('dayOfMonth' in result.frequency).toBeFalse();
    });

    it('switching to monthly leaves the day unset', () => {
      component.dayOfMonth = null;
      component.frequencyType = 'monthly';

      component.onFrequencyTypeChange();

      expect(component.dayOfMonth).toBeNull();
    });

    it("previews the start date's day when none is chosen", () => {
      component.frequencyType = 'monthly';
      component.interval = 1;
      component.dayOfMonth = null;
      component.startDate = new Date(2026, 6, 15);

      expect(component.frequencyPreview).toBe('Every month on the 15th');
    });

    it("a new rule defaults to the start date's day", () => {
      expect(component.dayOfMonth).toBeNull();
    });
  });

  describe('a rule whose stored dates cannot be read', () => {
    /** What a Timestamp field holds after a restore or a hand edit. */
    const notATimestamp = { seconds: 1, nanoseconds: 0 } as unknown as Timestamp;

    function ruleWith(dates: Partial<RecurringTransaction>): RecurringTransaction {
      return {
        id: 'rec1',
        name: 'Test',
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'cat1',
        description: '',
        frequency: { type: 'monthly', interval: 1 },
        startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
        isActive: true,
        ...dates
      } as RecurringTransaction;
    }

    async function createEditComponent(
      recurring: RecurringTransaction
    ): Promise<RecurringFormDialogComponent> {
      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RecurringFormDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: mockDialogRef },
          { provide: MAT_DIALOG_DATA, useValue: { recurring } },
          { provide: AuthService, useValue: mockAuthService },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(RecurringFormDialogComponent, {
          set: { template: '<div></div>' }
        })
        .compileComponents();

      const editFixture = TestBed.createComponent(RecurringFormDialogComponent);
      editFixture.detectChanges();
      return editFixture.componentInstance;
    }

    it('opens a rule whose start date cannot be read, on today', async () => {
      const today = new Date(2026, 8, 19);
      jasmine.clock().install();
      try {
        jasmine.clock().mockDate(today);
        const editComponent = await createEditComponent(
          ruleWith({ startDate: notATimestamp })
        );

        expect(editComponent.startDate?.toDateString()).toBe(today.toDateString());
        expect(editComponent.name).toBe('Test');
        expect(editComponent.amount).toBe(100);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('reads an unreadable end date as no end date', async () => {
      const editComponent = await createEditComponent(
        ruleWith({ endDate: notATimestamp })
      );

      expect(editComponent.startDate).toEqual(new Date(2024, 0, 1));
      expect(editComponent.hasEndDate).toBeFalse();
      expect(editComponent.endDate).toBeNull();
    });
  });

  describe('a rule stored outside its ranges', () => {
    const START = new Date(2024, 0, 1);

    function ruleWith(frequency: RecurringTransaction['frequency']): RecurringTransaction {
      return {
        id: 'rec1',
        name: 'Test',
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'cat1',
        description: '',
        frequency,
        startDate: Timestamp.fromDate(START),
        isActive: true
      } as RecurringTransaction;
    }

    async function createEditComponent(
      recurring: RecurringTransaction
    ): Promise<RecurringFormDialogComponent> {
      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RecurringFormDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: mockDialogRef },
          { provide: MAT_DIALOG_DATA, useValue: { recurring } },
          { provide: AuthService, useValue: mockAuthService },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(RecurringFormDialogComponent, {
          set: { template: '<div></div>' }
        })
        .compileComponents();

      const editFixture = TestBed.createComponent(RecurringFormDialogComponent);
      editFixture.detectChanges();
      return editFixture.componentInstance;
    }

    function savedFrequency(): Record<string, unknown> {
      expect(mockDialogRef.close).toHaveBeenCalledTimes(1);
      return (mockDialogRef.close.calls.mostRecent().args[0] as { frequency: Record<string, unknown> })
        .frequency;
    }

    for (const stored of [-60, 0, 32]) {
      it(`opens a monthly rule stored on day ${stored} on the start date's day, and saves without it`, async () => {
        const editComponent = await createEditComponent(
          ruleWith({ type: 'monthly', interval: 1, dayOfMonth: stored })
        );

        expect(editComponent.dayOfMonth).toBeNull();
        expect(editComponent.frequencyPreview).toBe('Every month on the 1st');

        editComponent.save();

        expect(savedFrequency()).toEqual({ type: 'monthly', interval: 1 });
      });
    }

    it('opens a yearly rule stored on day 32 on the start date too', async () => {
      const editComponent = await createEditComponent(
        ruleWith({ type: 'yearly', interval: 1, dayOfMonth: 32 })
      );

      expect(editComponent.dayOfMonth).toBeNull();
    });

    it('opens a day that is not a whole number on the start date too', async () => {
      const editComponent = await createEditComponent(
        ruleWith({ type: 'monthly', interval: 1, dayOfMonth: 15.5 })
      );

      expect(editComponent.dayOfMonth).toBeNull();
    });

    it("opens a weekly rule stored on weekday 9 on the start date's weekday, and saves it", async () => {
      const editComponent = await createEditComponent(
        ruleWith({ type: 'weekly', interval: 1, dayOfWeek: 9 })
      );

      expect(editComponent.dayOfWeek).toBe(START.getDay());
      expect(editComponent.frequencyPreview).toContain('Monday');

      editComponent.save();

      expect(savedFrequency()).toEqual({ type: 'weekly', interval: 1, dayOfWeek: 1 });
    });

    it('opens a weekday that is not a whole number on the start date too', async () => {
      const editComponent = await createEditComponent(
        ruleWith({ type: 'weekly', interval: 1, dayOfWeek: 2.5 })
      );

      expect(editComponent.dayOfWeek).toBe(START.getDay());
    });

    it("opens a weekly rule stored with a null weekday on the start date's weekday, and saves it", async () => {
      const editComponent = await createEditComponent(
        ruleWith({ type: 'weekly', interval: 1, dayOfWeek: null as unknown as number })
      );

      expect(editComponent.dayOfWeek).toBe(START.getDay());
      expect(editComponent.frequencyPreview).toContain('Monday');

      editComponent.save();

      expect(savedFrequency()).toEqual({ type: 'weekly', interval: 1, dayOfWeek: START.getDay() });
    });

    it('opens a monthly rule on day 15 as day 15 (pin)', async () => {
      const editComponent = await createEditComponent(
        ruleWith({ type: 'monthly', interval: 1, dayOfMonth: 15 })
      );

      expect(editComponent.dayOfMonth).toBe(15);
      expect(editComponent.frequencyPreview).toBe('Every month on the 15th');
    });

    it('opens the first and last day of a month as themselves (pin)', async () => {
      expect(
        (await createEditComponent(ruleWith({ type: 'monthly', interval: 1, dayOfMonth: 1 }))).dayOfMonth
      ).toBe(1);
      expect(
        (await createEditComponent(ruleWith({ type: 'monthly', interval: 1, dayOfMonth: 31 }))).dayOfMonth
      ).toBe(31);
    });

    it('opens a weekly rule on weekday 3 as Wednesday (pin)', async () => {
      const editComponent = await createEditComponent(
        ruleWith({ type: 'weekly', interval: 1, dayOfWeek: 3 })
      );

      expect(editComponent.dayOfWeek).toBe(3);
      expect(editComponent.frequencyPreview).toContain('Wednesday');
    });

    it('opens the weekdays at both ends of the range as themselves (pin)', async () => {
      expect(
        (await createEditComponent(ruleWith({ type: 'weekly', interval: 1, dayOfWeek: 0 }))).dayOfWeek
      ).toBe(0);
      expect(
        (await createEditComponent(ruleWith({ type: 'weekly', interval: 1, dayOfWeek: 6 }))).dayOfWeek
      ).toBe(6);
    });

    it('leaves a weekly rule that names no weekday without one (pin)', async () => {
      const editComponent = await createEditComponent(ruleWith({ type: 'weekly', interval: 1 }));

      expect(editComponent.dayOfWeek).toBeNull();

      editComponent.save();

      expect(savedFrequency()).toEqual({ type: 'weekly', interval: 1 });
    });
  });

  describe('isValid', () => {
    it('should be invalid when name is empty', () => {
      component.name = '';
      component.amount = 100;
      component.categoryId = 'cat1';
      expect(component.isValid).toBeFalse();
    });

    it('should be invalid when amount is null', () => {
      component.name = 'Test';
      component.amount = null;
      component.categoryId = 'cat1';
      expect(component.isValid).toBeFalse();
    });

    it('should be invalid when amount is zero', () => {
      component.name = 'Test';
      component.amount = 0;
      component.categoryId = 'cat1';
      expect(component.isValid).toBeFalse();
    });

    it('should be invalid when categoryId is empty', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = '';
      expect(component.isValid).toBeFalse();
    });

    it('should be invalid when the interval is zero', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = 'cat1';
      component.interval = 0;
      expect(component.isValid).toBeFalse();
    });

    it('should be invalid when the interval is negative', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = 'cat1';
      component.interval = -1;
      expect(component.isValid).toBeFalse();
    });

    it('should be valid with required fields', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = 'cat1';
      expect(component.isValid).toBeTrue();
    });
  });

  describe('showDayOfWeek', () => {
    it('should be true for weekly frequency', () => {
      component.frequencyType = 'weekly';
      expect(component.showDayOfWeek).toBeTrue();
    });

    it('should be false for other frequencies', () => {
      component.frequencyType = 'monthly';
      expect(component.showDayOfWeek).toBeFalse();
    });
  });

  describe('showDayOfMonth', () => {
    it('should be true for monthly frequency', () => {
      component.frequencyType = 'monthly';
      expect(component.showDayOfMonth).toBeTrue();
    });

    it('should be true for yearly frequency', () => {
      component.frequencyType = 'yearly';
      expect(component.showDayOfMonth).toBeTrue();
    });

    it('should be false for daily frequency', () => {
      component.frequencyType = 'daily';
      expect(component.showDayOfMonth).toBeFalse();
    });
  });

  describe('frequencyPreview', () => {
    it('should show daily preview', () => {
      component.frequencyType = 'daily';
      component.interval = 1;
      expect(component.frequencyPreview).toBe('Every day');
    });

    it('should show daily preview with interval', () => {
      component.frequencyType = 'daily';
      component.interval = 3;
      expect(component.frequencyPreview).toBe('Every 3 days');
    });

    it('should show monthly preview', () => {
      component.frequencyType = 'monthly';
      component.interval = 1;
      component.dayOfMonth = 15;
      expect(component.frequencyPreview).toBe('Every month on the 15th');
    });

    it('should show yearly preview', () => {
      component.frequencyType = 'yearly';
      component.interval = 1;
      expect(component.frequencyPreview).toBe('Every year');
    });
  });

  describe('filteredCategories', () => {
    it('should filter expense categories', () => {
      component.type = 'expense';
      fixture.detectChanges();

      const filtered = component.filteredCategories();
      expect(filtered.every(c => c.type === 'expense' || c.type === 'both')).toBeTrue();
    });

    it('should filter income categories', () => {
      component.type = 'income';
      fixture.detectChanges();

      const filtered = component.filteredCategories();
      expect(filtered.every(c => c.type === 'income' || c.type === 'both')).toBeTrue();
    });
  });

  describe('onTypeChange', () => {
    it('should reset categoryId', () => {
      component.categoryId = 'cat1';
      component.onTypeChange();
      expect(component.categoryId).toBe('');
    });
  });

  describe('save', () => {
    it('should close dialog with result when valid', () => {
      component.name = 'Monthly Rent';
      component.amount = 1500;
      component.categoryId = 'cat1';
      component.type = 'expense';
      component.currency = 'USD';
      component.frequencyType = 'monthly';
      component.interval = 1;
      component.dayOfMonth = 1;
      component.startDate = new Date(2024, 0, 1);

      component.save();

      expect(mockDialogRef.close).toHaveBeenCalledWith(jasmine.objectContaining({
        name: 'Monthly Rent',
        amount: 1500,
        categoryId: 'cat1',
        type: 'expense',
        currency: 'USD'
      }));
    });

    it('should not close dialog when invalid', () => {
      component.name = '';
      component.amount = null;

      component.save();

      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });
  });

  describe('endDate handling on save', () => {
    const recurringWithEndDate = {
      id: 'rec1',
      name: 'Test',
      type: 'expense',
      amount: 100,
      currency: 'USD',
      categoryId: 'cat1',
      description: '',
      frequency: { type: 'monthly', interval: 1 },
      startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
      endDate: Timestamp.fromDate(new Date(2026, 11, 31)),
      isActive: true
    } as RecurringTransaction;

    async function createEditComponent(
      recurring: RecurringTransaction
    ): Promise<RecurringFormDialogComponent> {
      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RecurringFormDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: mockDialogRef },
          { provide: MAT_DIALOG_DATA, useValue: { recurring } },
          { provide: AuthService, useValue: mockAuthService },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(RecurringFormDialogComponent, {
          set: { template: '<div></div>' }
        })
        .compileComponents();

      const editFixture = TestBed.createComponent(RecurringFormDialogComponent);
      editFixture.detectChanges();
      return editFixture.componentInstance;
    }

    it('omits endDate when creating without one', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = 'cat1';

      component.save();

      const result = mockDialogRef.close.calls.mostRecent().args[0] as Record<string, unknown>;
      expect('endDate' in result).toBeFalse();
    });

    it('keeps the end date when editing and it stays set', async () => {
      const editComponent = await createEditComponent(recurringWithEndDate);
      expect(editComponent.hasEndDate).toBeTrue();

      editComponent.save();

      const result = mockDialogRef.close.calls.mostRecent().args[0] as Record<string, unknown>;
      expect(result['endDate']).toEqual(new Date(2026, 11, 31));
    });

    it('sends endDate null when the end date is removed in edit mode', async () => {
      const editComponent = await createEditComponent(recurringWithEndDate);
      editComponent.toggleEndDate();
      expect(editComponent.hasEndDate).toBeFalse();

      editComponent.save();

      const result = mockDialogRef.close.calls.mostRecent().args[0] as Record<string, unknown>;
      expect('endDate' in result).toBeTrue();
      expect(result['endDate']).toBeNull();
    });
  });

  describe('reminder lead time', () => {
    const recurringWithReminder = {
      id: 'rec1',
      name: 'Test',
      type: 'expense',
      amount: 100,
      currency: 'USD',
      categoryId: 'cat1',
      description: '',
      frequency: { type: 'monthly', interval: 1 },
      startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
      remindDaysBefore: 3,
      isActive: true
    } as RecurringTransaction;

    async function createEditComponent(
      recurring: RecurringTransaction
    ): Promise<RecurringFormDialogComponent> {
      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RecurringFormDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: mockDialogRef },
          { provide: MAT_DIALOG_DATA, useValue: { recurring } },
          { provide: AuthService, useValue: mockAuthService },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(RecurringFormDialogComponent, {
          set: { template: '<div></div>' }
        })
        .compileComponents();

      const editFixture = TestBed.createComponent(RecurringFormDialogComponent);
      editFixture.detectChanges();
      return editFixture.componentInstance;
    }

    it('offers Off, the day itself and the leads up to the ceiling', () => {
      expect(component.reminderOptions.map(option => option.value))
        .toEqual([null, 0, 1, 2, 3, 7, 14, MAX_REMINDER_LEAD_DAYS]);
    });

    it('picks a distinct label key and params per lead shape', () => {
      mockTranslationService.t.calls.reset();

      const labelFor = new Map(
        component.reminderOptions.map(option => [option.value, option.label])
      );

      expect(labelFor.get(0)).toBe('settings.reminderSameDay');
      expect(labelFor.get(1)).toBe('settings.reminderDayBefore');
      expect(labelFor.get(7)).toBe('settings.reminderDaysBefore');

      expect(mockTranslationService.t).toHaveBeenCalledWith('settings.reminderSameDay');
      expect(mockTranslationService.t).toHaveBeenCalledWith('settings.reminderDayBefore');
      expect(mockTranslationService.t)
        .toHaveBeenCalledWith('settings.reminderDaysBefore', { n: 7 });
    });

    it('defaults a new rule to no reminder', () => {
      expect(component.remindDaysBefore).toBeNull();
    });

    it('omits the lead time when creating without one', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = 'cat1';

      component.save();

      const result = mockDialogRef.close.calls.mostRecent().args[0] as Record<string, unknown>;
      expect('remindDaysBefore' in result).toBeFalse();
    });

    it('emits the picked lead time', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = 'cat1';
      component.remindDaysBefore = 7;

      component.save();

      const result = mockDialogRef.close.calls.mostRecent().args[0] as Record<string, unknown>;
      expect(result['remindDaysBefore']).toBe(7);
    });

    it('emits a zero lead time', () => {
      component.name = 'Test';
      component.amount = 100;
      component.categoryId = 'cat1';
      component.remindDaysBefore = 0;

      component.save();

      const result = mockDialogRef.close.calls.mostRecent().args[0] as Record<string, unknown>;
      expect(result['remindDaysBefore']).toBe(0);
    });

    it('reads the stored lead time into the form when editing', async () => {
      const editComponent = await createEditComponent(recurringWithReminder);

      expect(editComponent.remindDaysBefore).toBe(3);
    });

    it('sends the lead time as null when it is cleared in edit mode', async () => {
      const editComponent = await createEditComponent(recurringWithReminder);
      editComponent.remindDaysBefore = null;

      editComponent.save();

      const result = mockDialogRef.close.calls.mostRecent().args[0] as Record<string, unknown>;
      expect('remindDaysBefore' in result).toBeTrue();
      expect(result['remindDaysBefore']).toBeNull();
    });
  });

  describe('cancel', () => {
    it('should close dialog without result', () => {
      component.cancel();
      expect(mockDialogRef.close).toHaveBeenCalledWith();
    });
  });
});

describe('RecurringFormDialogComponent, the day-of-month select through its own template', () => {
  let fixture: ComponentFixture<RecurringFormDialogComponent>;
  let component: RecurringFormDialogComponent;
  let mockDialogRef: jasmine.SpyObj<MatDialogRef<RecurringFormDialogComponent>>;

  /** The rule's side offers a category of each probe colour. */
  const probes = Object.entries(GLYPH_PROBE_COLOURS).map(([scheme, color]) =>
    createCategory({ id: `probe-${scheme}`, name: `probe-${scheme}`, color, type: 'expense' })
  );

  const editedRule = {
    id: 'rec1',
    name: 'Test',
    type: 'expense',
    amount: 100,
    currency: 'USD',
    categoryId: 'cat1',
    description: '',
    frequency: { type: 'monthly', interval: 1, dayOfMonth: 15 },
    startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
    isActive: true
  } as RecurringTransaction;

  beforeEach(async () => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [RecurringFormDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { recurring: editedRule } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              preferences: { baseCurrency: 'USD', theme: 'light', language: 'en', dateFormat: 'MM/DD/YYYY' }
            })
          }
        },
        { provide: CategoryService, useValue: { loadCategories: () => of(probes) } },
        { provide: CurrencyService, useValue: { currencies: signal([]) } },
        {
          provide: TranslationService,
          useValue: { t: (key: string) => key }
        },
        provideNoMotion(),
        provideNativeDateAdapter()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(RecurringFormDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("offers the start date's day first", fakeAsync(() => {
    const compiled = fixture.nativeElement as HTMLElement;
    const dayField = Array.from(compiled.querySelectorAll('mat-form-field'))
      .find(field => field.querySelector('mat-label')?.textContent?.trim() === 'settings.onDay');
    expect(dayField).withContext('day of month field').toBeTruthy();

    const trigger = dayField!.querySelector<HTMLElement>('.mat-mdc-select-trigger');
    trigger!.click();
    fixture.detectChanges();
    flush();

    const options = Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
    expect(options[0].textContent?.trim()).toBe('settings.onDaySameAsStart');

    options[0].click();
    fixture.detectChanges();
    flush();

    expect(component.dayOfMonth).toBeNull();
  }));

  it('names its Expense / Income group', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector('.type-section mat-button-toggle-group') as HTMLElement;

    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(accessibleName(group)).toBe('transactions.type');
  });

  describe('its category select', () => {
    afterEach(() => {
      document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
    });

    it("draws each category's glyph at AA or better on its option at rest, active and selected, in both themes", () => {
      const select = fixture.debugElement
        .queryAll(By.directive(MatSelect))
        .map(node => node.injector.get(MatSelect))
        .find(each => each.options.some(option => option.value === probes[0].id))!;
      expect(select.options.map(option => option.value)).toEqual(probes.map(probe => probe.id));
      const flush = () => fixture.detectChanges();

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          for (const probe of probes) {
            chooseOption(select, probe.id, flush);
            expect(component.categoryId).withContext(`${scheme} ${probe.id} chosen`).toBe(probe.id);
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
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await readDialogActions(RecurringFormDialogComponent, { data: { recurring: editedRule } }, container => {
      expectSharedRow(actionRowLook(container), 'the recurring form');
      expectStacked(stackedLook(container), 'the recurring form');
    });
  });

  it('its way out is a stroked button beside the filled primary', async () => {
    await readDialogActions(RecurringFormDialogComponent, { data: { recurring: editedRule } }, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['stroked', 'filled']);
    });
  });
});

describe('RecurringFormDialogComponent, a select whose empty option is a choice', () => {
  let fixture: ComponentFixture<RecurringFormDialogComponent>;
  let component: RecurringFormDialogComponent;

  const rule = (overrides: Partial<RecurringTransaction> = {}): RecurringTransaction =>
    ({
      id: 'rec1',
      name: 'Rent',
      type: 'expense',
      amount: 100,
      currency: 'USD',
      categoryId: 'cat1',
      description: '',
      frequency: { type: 'monthly', interval: 1 },
      startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
      isActive: true,
      ...overrides
    }) as RecurringTransaction;

  /** Renders the dialog over `recurring`, then waits out the microtask in which ngModel hands each select its value. */
  async function render(recurring: RecurringTransaction): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [RecurringFormDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: MAT_DIALOG_DATA, useValue: { recurring } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              preferences: { baseCurrency: 'USD', theme: 'light', language: 'en', dateFormat: 'MM/DD/YYYY' }
            })
          }
        },
        { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
        { provide: CurrencyService, useValue: { currencies: signal([]) } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
        provideNoMotion(),
        provideNativeDateAdapter()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(RecurringFormDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** What the field named `label` shows: its select's trigger text and whether its label floats. */
  function shown(label: string): { text: string | undefined; floated: boolean } {
    const field = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('mat-form-field'))
      .find(each => each.querySelector('mat-label')?.textContent?.trim() === label);
    expect(field).withContext(`the ${label} field`).toBeTruthy();
    return {
      text: field!.querySelector('.mat-mdc-select-value')?.textContent?.trim(),
      floated: field!.querySelector('.mdc-floating-label--float-above') !== null
    };
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  it('shows "same day as the start date" for a monthly rule that names no day', async () => {
    await render(rule());

    expect(component.dayOfMonth).toBeNull();
    expect(shown('settings.onDay')).toEqual({ text: 'settings.onDaySameAsStart', floated: true });
  });

  it('shows "Off" for a rule that has no reminder', async () => {
    await render(rule());

    expect(component.remindDaysBefore).toBeNull();
    expect(shown('settings.reminder')).toEqual({ text: 'settings.reminderOff', floated: true });
  });

  it('shows the day and the lead a rule names (pin)', async () => {
    await render(rule({ frequency: { type: 'monthly', interval: 1, dayOfMonth: 15 }, remindDaysBefore: 3 }));

    expect(shown('settings.onDay')).toEqual({ text: '15', floated: true });
    expect(shown('settings.reminder')).toEqual({ text: 'settings.reminderDaysBefore', floated: true });
  });

  it('writes null and shows the empty option once it is picked after a value', async () => {
    await render(rule({ frequency: { type: 'monthly', interval: 1, dayOfMonth: 15 }, remindDaysBefore: 3 }));
    const selectIn = (label: string) =>
      fixture.debugElement
        .queryAll(By.directive(MatSelect))
        .find(node => (node.nativeElement as HTMLElement).closest('mat-form-field')
          ?.querySelector('mat-label')?.textContent?.trim() === label)!
        .injector.get(MatSelect);
    const flush = () => fixture.detectChanges();

    chooseOption(selectIn('settings.onDay'), null, flush);
    chooseOption(selectIn('settings.reminder'), null, flush);

    expect(component.dayOfMonth).toBeNull();
    expect(component.remindDaysBefore).toBeNull();
    expect(shown('settings.onDay').text).toBe('settings.onDaySameAsStart');
    expect(shown('settings.reminder').text).toBe('settings.reminderOff');
  });
});

describe('RecurringFormDialogComponent, a start date the user clears', () => {
  let fixture: ComponentFixture<RecurringFormDialogComponent>;
  let component: RecurringFormDialogComponent;
  let mockDialogRef: jasmine.SpyObj<MatDialogRef<RecurringFormDialogComponent>>;

  /** Text that leaves the control without a date: emptied, only spaces, and half a date. */
  const UNREADABLE = ['', '   ', '3/'];

  beforeEach(async () => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [RecurringFormDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: MAT_DIALOG_DATA, useValue: {} },
        { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
        { provide: CurrencyService, useValue: { currencies: signal([]) } },
        provideAppDatepickerForTests({ dateFormat: signal('MM/DD/YYYY') }),
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(RecurringFormDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    component.name = 'Rent';
    component.amount = 100;
    component.categoryId = 'cat1';
  });

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function startInput(): HTMLInputElement {
    const field = Array.from(root().querySelectorAll('mat-form-field'))
      .find(each => each.querySelector('mat-label')?.textContent?.trim() === 'settings.startDate');
    expect(field).withContext('the start date field').toBeTruthy();
    return field!.querySelector<HTMLInputElement>('input')!;
  }

  /** What the user does: replaces the field's text, which the picker input reads on its `input` event. */
  function typeStart(text: string): void {
    const input = startInput();
    input.value = text;
    input.dispatchEvent(new Event('input'));
  }

  const preview = (): string | undefined =>
    root().querySelector('.frequency-preview span')?.textContent?.trim();

  /** The whole row: icon and sentence. A preview with nothing to say is no row at all. */
  const previewRow = (): Element | null => root().querySelector('.frequency-preview');

  /** The monthly sentence naming `day`, as the echoing catalog renders it. */
  const monthlyOn = (day: number, suffix: string): string =>
    `settings.everyMonthOn:${JSON.stringify({ day, suffix })}`;

  const saveButton = (): HTMLButtonElement =>
    Array.from(root().querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'))
      .find(button => button.textContent?.includes('settings.create'))!;

  it('starts on a date, with the monthly preview naming its day and the form savable (positive control)', () => {
    expect(component.startDate).toEqual(jasmine.any(Date));
    expect(component.frequencyType).toBe('monthly');
    expect(component.dayOfMonth).toBeNull();
    expect(preview()).toContain('settings.everyMonthOn');
    expect(preview()).toContain(`"day":${component.startDate!.getDate()},`);
    expect(component.isValid).toBeTrue();
  });

  for (const text of UNREADABLE) {
    it(`still renders once the start input holds "${text}", with no preview row to show`, () => {
      expect(previewRow()).withContext('the row before the field is changed').not.toBeNull();

      typeStart(text);

      expect(component.startDate).toBeNull();
      expect(() => fixture.detectChanges()).not.toThrow();
      expect(previewRow()).toBeNull();
      expect(saveButton().disabled).toBeTrue();
    });

    it(`is not valid and does not close on a save while the start input holds "${text}"`, () => {
      expect(component.isValid).withContext('before the field is changed').toBeTrue();

      typeStart(text);

      expect(component.isValid).toBeFalse();
      component.save();
      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });
  }

  it('saves again with the date typed back in', () => {
    typeStart('3/');
    fixture.detectChanges();
    expect(previewRow()).withContext('the row while the date is half typed').toBeNull();

    typeStart('3/5/2026');

    expect(component.startDate).toEqual(new Date(2026, 2, 5));
    expect(component.isValid).toBeTrue();
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(preview()).toBe(monthlyOn(5, 'th'));
    expect(saveButton().disabled).toBeFalse();

    component.save();

    expect(mockDialogRef.close).toHaveBeenCalledWith(
      jasmine.objectContaining({ startDate: new Date(2026, 2, 5) })
    );
  });

  it('keeps the day a rule names while the start date is empty', () => {
    component.dayOfMonth = 15;

    typeStart('');

    expect(() => fixture.detectChanges()).not.toThrow();
    expect(preview()).toBe(monthlyOn(15, 'th'));
  });
});

describe('RecurringFormDialogComponent, a date it cannot read', () => {
  let fixture: ComponentFixture<RecurringFormDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecurringFormDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: MAT_DIALOG_DATA, useValue: {} },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              preferences: { baseCurrency: 'USD', theme: 'light', language: 'en', dateFormat: 'MM/DD/YYYY' }
            })
          }
        },
        { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
        { provide: CurrencyService, useValue: { currencies: signal([]) } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
        provideNoMotion(),
        provideNativeDateAdapter()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(RecurringFormDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const errors = () => Array.from(root().querySelectorAll('mat-error'), n => n.textContent?.trim());

  function inputOf(label: string): HTMLInputElement {
    const field = Array.from(root().querySelectorAll('mat-form-field'))
      .find(each => each.querySelector('mat-label')?.textContent?.trim() === label);
    expect(field).withContext(`the ${label} field`).toBeTruthy();
    return field!.querySelector<HTMLInputElement>('input')!;
  }

  /** What the user does: replaces the field's text and leaves it. */
  function enter(label: string, text: string): void {
    const input = inputOf(label);
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  function addEndDate(): void {
    Array.from(root().querySelectorAll<HTMLButtonElement>('.end-date-toggle button'))
      .find(button => button.textContent?.includes('settings.addEndDate'))!
      .click();
    fixture.detectChanges();
  }

  it('says a start date it cannot read is not one', () => {
    expect(errors()).toEqual([]);

    enter('settings.startDate', 'not a date');

    expect(errors()).toEqual(['datepicker.dateInvalid']);
  });

  it('says an end date it cannot read is not one, and not the start date beside it', () => {
    addEndDate();
    expect(errors()).toEqual([]);

    enter('settings.endDate', 'not a date');

    expect(errors()).toEqual(['datepicker.dateInvalid']);
    expect(inputOf('settings.endDate').closest('mat-form-field')!.querySelector('mat-error')).not.toBeNull();
    expect(inputOf('settings.startDate').closest('mat-form-field')!.querySelector('mat-error')).toBeNull();
  });

  it('will not save a new rule while the end date field holds a date it cannot read', () => {
    const component = fixture.componentInstance;
    component.name = 'Rent';
    component.amount = 100;
    component.categoryId = 'cat1';
    addEndDate();
    expect(component.isValid).withContext('with the end date field open and empty').toBeTrue();

    enter('settings.endDate', 'not a date');

    expect(component.isValid).toBeFalse();
  });

  it('shows nothing once the start date is cleared (pin)', () => {
    enter('settings.startDate', '3/5/2026');
    expect(fixture.componentInstance.startDate).toEqual(new Date(2026, 2, 5));

    enter('settings.startDate', '');

    expect(fixture.componentInstance.startDate).toBeNull();
    expect(errors()).toEqual([]);
  });

  it('shows nothing once the end date is cleared, the field being optional (pin)', () => {
    addEndDate();
    enter('settings.endDate', '4/6/2026');
    expect(fixture.componentInstance.endDate).toEqual(new Date(2026, 3, 6));

    enter('settings.endDate', '');

    expect(fixture.componentInstance.endDate).toBeNull();
    expect(errors()).toEqual([]);
  });

  it('reads a start date typed back in once it was unreadable', () => {
    enter('settings.startDate', 'not a date');
    expect(errors()).toEqual(['datepicker.dateInvalid']);

    enter('settings.startDate', '3/5/2026');

    expect(fixture.componentInstance.startDate).toEqual(new Date(2026, 2, 5));
    expect(errors()).toEqual([]);
  });
});

describe('RecurringFormDialogComponent, an edited rule whose end date is typed over', () => {
  let fixture: ComponentFixture<RecurringFormDialogComponent>;
  let component: RecurringFormDialogComponent;
  let mockDialogRef: jasmine.SpyObj<MatDialogRef<RecurringFormDialogComponent>>;

  const stored = {
    id: 'rec1',
    name: 'Rent',
    type: 'expense',
    amount: 100,
    currency: 'USD',
    categoryId: 'cat1',
    description: '',
    frequency: { type: 'monthly', interval: 1 },
    startDate: Timestamp.fromDate(new Date(2026, 0, 1)),
    endDate: Timestamp.fromDate(new Date(2026, 11, 31)),
    isActive: true
  } as RecurringTransaction;

  beforeEach(async () => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [RecurringFormDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { recurring: stored } },
        { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
        { provide: CurrencyService, useValue: { currencies: signal([]) } },
        provideAppDatepickerForTests({ dateFormat: signal('MM/DD/YYYY') }),
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(RecurringFormDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function endInput(): HTMLInputElement {
    const field = Array.from(root().querySelectorAll('mat-form-field'))
      .find(each => each.querySelector('mat-label')?.textContent?.trim() === 'settings.endDate');
    expect(field).withContext('the end date field').toBeTruthy();
    return field!.querySelector<HTMLInputElement>('input')!;
  }

  /** What the user does: replaces the field's text and leaves it. */
  function typeEnd(text: string): void {
    const input = endInput();
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  const errors = () => Array.from(root().querySelectorAll('mat-error'), n => n.textContent?.trim());

  const saveButton = (): HTMLButtonElement =>
    Array.from(root().querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'))
      .find(button => button.textContent?.includes('settings.saveChanges'))!;

  it('opens on the stored end date with the form savable (positive control)', () => {
    expect(endInput().value).toBe('12/31/2026');
    expect(component.endDate).toEqual(new Date(2026, 11, 31));
    expect(errors()).toEqual([]);
    expect(component.isValid).toBeTrue();
    expect(saveButton().disabled).toBeFalse();
  });

  it('is not valid, and does not save, while the end field holds text that is no date', () => {
    typeEnd('not a date');

    expect(errors()).toEqual(['datepicker.dateInvalid']);
    expect(component.endDate).toBeNull();
    expect(component.isValid).toBeFalse();
    expect(saveButton().disabled).toBeTrue();

    component.save();

    expect(mockDialogRef.close).not.toHaveBeenCalled();
  });

  it('saves again with a date typed back into the end field', () => {
    typeEnd('not a date');
    expect(component.isValid).withContext('while the text is unreadable').toBeFalse();

    typeEnd('6/30/2027');

    expect(errors()).toEqual([]);
    expect(component.isValid).toBeTrue();
    expect(saveButton().disabled).toBeFalse();

    component.save();

    expect(mockDialogRef.close).toHaveBeenCalledWith(
      jasmine.objectContaining({ endDate: new Date(2027, 5, 30) })
    );
  });

  it('still lets the user remove the end date on purpose, which sends the null that deletes it (pin)', () => {
    typeEnd('not a date');
    expect(component.isValid).withContext('while the text is unreadable').toBeFalse();

    Array.from(root().querySelectorAll<HTMLButtonElement>('.end-date-toggle button'))
      .find(button => button.textContent?.includes('settings.removeEndDate'))!
      .click();
    fixture.detectChanges();

    expect(component.isValid).toBeTrue();
    expect(saveButton().disabled).toBeFalse();

    component.save();

    expect(mockDialogRef.close).toHaveBeenCalledWith(jasmine.objectContaining({ endDate: null }));
  });

  it('is valid with the end field emptied, the field being optional (pin)', () => {
    typeEnd('');

    expect(component.endDate).toBeNull();
    expect(errors()).toEqual([]);
    expect(component.isValid).toBeTrue();
  });
});

describe('RecurringFormDialogComponent, its two calendar buttons', () => {
  const pinned = {
    en: ['Open calendar: Start Date', 'Open calendar: End Date (Optional)'],
    ja: ['カレンダーを開く：開始日', 'カレンダーを開く：終了日（任意）'],
    tc: ['開啟日曆：開始日期', '開啟日曆：結束日期（選填）'],
  } as const;

  for (const l of ['en', 'ja', 'tc'] as const) {
    it(`names each calendar button for its own date field, in ${l}`, async () => {
      await TestBed.configureTestingModule({
        imports: [RecurringFormDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
          { provide: MAT_DIALOG_DATA, useValue: {} },
          { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
          { provide: CurrencyService, useValue: { currencies: signal([]) } },
          provideAppDatepickerForTests({ locale: signal(l), t: catalogTranslator(l) }),
          provideNoMotion(),
        ],
        schemas: [NO_ERRORS_SCHEMA],
      }).compileComponents();
      const fixture = TestBed.createComponent(RecurringFormDialogComponent);
      fixture.detectChanges();
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.end-date-toggle button')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.hasEndDate).withContext('the rule has an end date').toBeTrue();

      const t = catalogTranslator(l, { strict: true });
      const toggles = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mat-datepicker-toggle button')
      );
      expect(toggles.length).withContext('the Start and End date calendar buttons').toBe(2);
      const names = toggles.map(toggle => accessibleName(toggle));
      toggles.forEach((toggle, i) => {
        const label = toggle.closest('mat-form-field')!.querySelector('mat-label')!.textContent!.trim();
        expect(label).withContext(`field ${i}'s label`).toBe(t(['settings.startDate', 'settings.endDate'][i]));
        expect(names[i]).withContext(`"${names[i]}" names its field, "${label}"`).toContain(label);
        expect(names[i]).withContext(`"${names[i]}" says it opens the calendar`).toContain(t('datepicker.openCalendar'));
      });
      expect(names[0]).withContext('the two names, apart').not.toBe(names[1]);
      expect(names).withContext('pinned').toEqual([...pinned[l]]);
      expect(names).toEqual([
        t('datepicker.openCalendarFor', { field: t('settings.startDate') }),
        t('datepicker.openCalendarFor', { field: t('settings.endDate') }),
      ]);
    });
  }
});

describe('RecurringFormDialogComponent, its form in a dialog the width of a phone window', () => {
  const HOST_WIDTH = 560;

  it('fills the content box of its dialog, whatever the width, with no cap of its own', async () => {
    await TestBed.configureTestingModule({
      imports: [RecurringFormDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: MAT_DIALOG_DATA, useValue: {} },
        { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
        { provide: CurrencyService, useValue: { currencies: signal([]) } },
        provideAppDatepickerForTests({ locale: signal('en'), t: catalogTranslator('en') }),
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecurringFormDialogComponent);
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.width = `${HOST_WIDTH}px`;
    document.body.appendChild(host);
    try {
      fixture.detectChanges();
      const content = host.querySelector('mat-dialog-content') as HTMLElement;
      content.style.display = 'block';
      content.style.padding = '0 24px';
      const form = host.querySelector('.form-content') as HTMLElement;
      const style = getComputedStyle(content);
      const contentBox = content.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      expect(contentBox).withContext('the content box, 560px less 24px a side').toBe(HOST_WIDTH - 48);
      expect(getComputedStyle(form).maxWidth).withContext('the form carries no cap of its own').toBe('none');
      expect(Math.abs(form.getBoundingClientRect().width - contentBox))
        .withContext(`the form's width, ${form.getBoundingClientRect().width}px, against the ${contentBox}px content box`)
        .toBeLessThanOrEqual(0.5);
    } finally {
      host.remove();
      fixture.destroy();
    }
  });
});

describe("RecurringFormDialogComponent, its Expense / Income group in the row each phone's dialog leaves it, the window less a root and a half a side, and less the 8px scrollbar where the form scrolls, at every text size Settings offers", () => {
  const ROW_WIDTHS = [
    [1, 264, 'full', 'a 320px phone, the form scrolling'],
    [1.15, 256.8, 'narrow', 'a 320px phone, the form scrolling'],
    [1.15, 264.8, 'narrow', 'a 320px phone'],
    [1.15, 296.8, 'full', 'a 360px phone, the form scrolling'],
    [1.3, 249.6, 'narrow', 'a 320px phone, the form scrolling'],
    [1.3, 257.6, 'narrow', 'a 320px phone'],
    [1.3, 289.6, 'narrow', 'a 360px phone, the form scrolling'],
    [1.3, 297.6, 'full', 'a 360px phone'],
    [1.3, 304.6, 'full', 'a 375px phone, the form scrolling'],
  ] as const;
  const LOOKS = {
    full: 'its glyphs beside its words',
    narrow: 'its glyphs gone and the checked word at weight 600',
  } as const;

  for (const locale of ['en', 'ja', 'tc'] as const) {
    for (const [scale, width, look, where] of ROW_WIDTHS) {
      it(`holds the group to its row with every word whole, whichever segment is checked, ${LOOKS[look]}, in ${locale} at text size ${scale} and ${width}px: ${where}`, async () => {
        await TestBed.configureTestingModule({
          imports: [RecurringFormDialogComponent],
          providers: [
            { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
            { provide: MAT_DIALOG_DATA, useValue: {} },
            { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
            { provide: CurrencyService, useValue: { currencies: signal([]) } },
            provideAppDatepickerForTests({ locale: signal(locale), t: catalogTranslator(locale) }),
            provideNoMotion(),
          ],
        }).compileComponents();
        const fixture = TestBed.createComponent(RecurringFormDialogComponent);
        const host = fixture.nativeElement as HTMLElement;
        document.body.appendChild(host);
        try {
          pinToggleFace(host);
          fixture.detectChanges();
          if (scale !== 1) atTextSize(fixture, scale);
          const row = host.querySelector<HTMLElement>('.type-section')!;
          row.style.width = `${width}px`;
          const group = row.querySelector<HTMLElement>('.type-toggle')!;
          const segments = Array.from(group.querySelectorAll<HTMLElement>('mat-button-toggle'));
          expect(segments.length).withContext('the segments').toBe(2);

          for (const checked of segments) {
            checked.querySelector<HTMLElement>('.mat-button-toggle-button')!.click();
            fixture.detectChanges();
            settleAnimations(document);
            const name = `${checked.getAttribute('value')} checked`;
            expect(checked.classList.contains('mat-button-toggle-checked')).withContext(name).toBeTrue();
            expect(group.getBoundingClientRect().right)
              .withContext(`${name}: the group's right edge against its row's, px`)
              .toBeLessThanOrEqual(row.getBoundingClientRect().right + 0.5);
            const narrow = look === 'narrow';
            expect(getComputedStyle(checked.querySelector('.mat-button-toggle-label-content')!).fontWeight === '600')
              .withContext(`${name}: its word at weight 600`)
              .toBe(narrow);
            for (const segment of segments) {
              expect(getComputedStyle(segment.querySelector('.mat-button-toggle-label-content mat-icon')!).display === 'none')
                .withContext(`${name}: the trend glyph gone`)
                .toBe(narrow);
              expect(segment.getBoundingClientRect().height).withContext(`${name}: a segment's height, px`).toBeGreaterThanOrEqual(40);
              expectLabelWhole(group, segment, name);
              const label = segment.querySelector<HTMLElement>('.mat-button-toggle-label-content')!;
              expect(brokenWords(label)).withContext(`${name}: words split across lines`).toEqual([]);
              expect(label.scrollWidth).withContext(`${name}: the label's words inside its box`).toBeLessThanOrEqual(label.clientWidth + 1);
            }
          }
        } finally {
          host.remove();
          fixture.destroy();
        }
      });
    }
  }
});
