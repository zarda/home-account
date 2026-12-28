import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSelect } from '@angular/material/select';
import { MatTooltip } from '@angular/material/tooltip';
import { NO_ERRORS_SCHEMA, WritableSignal, signal } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { provideNativeDateAdapter } from '@angular/material/core';
import { BudgetFormComponent, BudgetFormDialogData } from './budget-form.component';
import { BudgetService } from '../../../core/services/budget.service';
import { SaveLandedError } from '../../../core/services/transaction.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from '../../../core/services/notification.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { PwaService } from '../../../core/services/pwa.service';
import { ThemeService } from '../../../core/services/theme.service';
import { Budget, Category, DEFAULT_FONT_SCALE, FONT_SCALES, User } from '../../../models';
import { Subject, of } from 'rxjs';
import {
  BUSY_CONTROL_TIMEOUT_MS,
  expectBusyControl,
  AUDIT_SCHEMES,
  GLYPH_PROBE_COLOURS,
  type Translator,
  accessibleDescription,
  accessibleName,
  catalogTranslator,
  channels,
  chooseOption,
  contentWidthPx,
  eachOptionState,
  echoTranslation,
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
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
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
      expect(notifications.error.calls.allArgs()).toEqual([['budget.saveFailed']]);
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
      const customStartDate = new Date(2024, 0, 15);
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

  describe('saying what was saved', () => {
    const LOCALES: readonly SupportedLocale[] = ['en', 'ja', 'tc'];
    const WORDS = {
      en: { created: 'Budget Groceries created', saved: 'Budget Groceries saved' },
      ja: { created: '予算「Groceries」を作成しました。', saved: '予算「Groceries」を保存しました。' },
      tc: { created: '已建立預算「Groceries」。', saved: '已儲存預算「Groceries」。' },
    } as const;
    let notifications: jasmine.SpyObj<NotificationService>;

    async function open(data: BudgetFormDialogData, locale?: SupportedLocale): Promise<void> {
      await setupTestBed(data);
      if (locale) mockTranslationService.t.and.callFake(catalogTranslator(locale));
      else mockTranslationService.t.and.callFake(echoTranslation);
      notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      component.form.patchValue({ name: '  Groceries ', categoryId: 'cat1', amount: 100 });
    }

    it("an add that closes the form raises one success, Created with the budget's own name, trimmed", async () => {
      await open({ mode: 'add' });

      await component.onSubmit();

      expect(notifications.success).toHaveBeenCalledOnceWith(echoTranslation('budget.created', { name: 'Groceries' }));
      expect(mockDialogRef.close).toHaveBeenCalledBefore(notifications.success);
      expect(notifications.error).not.toHaveBeenCalled();
    });

    it('an edit raises Saved with the name as it now reads, not the name it had', async () => {
      await open({ mode: 'edit', budget: createMockBudget() });

      await component.onSubmit();

      expect(notifications.success).toHaveBeenCalledOnceWith(echoTranslation('budget.saved', { name: 'Groceries' }));
    });

    for (const locale of LOCALES) {
      it(`reads an add's notice from the catalog, in ${locale}`, async () => {
        await open({ mode: 'add' }, locale);

        await component.onSubmit();

        expect(notifications.success.calls.allArgs()).toEqual([[WORDS[locale].created]]);
      });

      it(`reads an edit's notice from the catalog, in ${locale}`, async () => {
        await open({ mode: 'edit', budget: createMockBudget() }, locale);

        await component.onSubmit();

        expect(notifications.success.calls.allArgs()).toEqual([[WORDS[locale].saved]]);
      });
    }

    it('a failed save raises the error alone', async () => {
      await open({ mode: 'add' });
      mockBudgetService.createBudget.and.rejectWith(new Error('permission-denied'));
      spyOn(console, 'error');

      await component.onSubmit();

      expect(notifications.error).toHaveBeenCalledOnceWith(echoTranslation('budget.saveFailed', { name: 'Groceries' }));
      expect(notifications.success).not.toHaveBeenCalled();
    });

    for (const [locale, words] of [
      ['en', "Couldn't save budget Groceries."],
      ['ja', '予算「Groceries」を保存できませんでした。'],
      ['tc', '無法儲存預算「Groceries」。'],
    ] as const) {
      it(`names the budget whose save failed from the catalog, in ${locale}`, async () => {
        await open({ mode: 'edit', budget: createMockBudget() }, locale);
        mockBudgetService.updateBudget.and.rejectWith(new Error('permission-denied'));
        spyOn(console, 'error');

        await component.onSubmit();

        expect(notifications.error.calls.allArgs()).toEqual([[words]]);
        expect(mockDialogRef.close).not.toHaveBeenCalled();
      });
    }

    it('names the budget by the name that was submitted when the field is edited while the save is out', async () => {
      await open({ mode: 'add' });
      let refuse: (reason: Error) => void = () => undefined;
      mockBudgetService.createBudget.and.returnValue(new Promise<string>((_, reject) => (refuse = reject)));
      spyOn(console, 'error');

      const submitted = component.onSubmit();
      component.form.patchValue({ name: 'Rent' });
      refuse(new Error('permission-denied'));
      await submitted;

      expect(notifications.error.calls.allArgs()).toEqual([[echoTranslation('budget.saveFailed', { name: 'Groceries' })]]);
    });

    describe('a write that landed while the recalculation of its spent amount failed', () => {
      const landed = (id: string): SaveLandedError => new SaveLandedError(id, { cause: new Error('expenses could not be read') });
      const LONGER = { durationMs: NOTIFICATION_DURATION_MS.success + NOTICE_MS_PER_EXTRA_SENTENCE };

      beforeEach(() => spyOn(console, 'warn'));

      it('closes on a new budget as created, says its spent amount was not updated, and counts the budget created', async () => {
        await open({ mode: 'add' });
        mockBudgetService.createBudget.and.rejectWith(landed('b-new'));
        const tracked = spyOn(TestBed.inject(AnalyticsService), 'trackBudgetCreate');

        await component.onSubmit();

        expect(notifications.success.calls.allArgs())
          .withContext('the one notice: what was saved, then what was not brought up to date, on screen a sentence longer')
          .toEqual([[`${echoTranslation('budget.created', { name: 'Groceries' })}. budget.spentNotUpdated`, LONGER]]);
        expect(notifications.error).withContext('error notices').not.toHaveBeenCalled();
        expect(mockDialogRef.close).toHaveBeenCalledOnceWith(true);
        expect(mockBudgetService.createBudget).withContext('writes, with no form left to create it twice from').toHaveBeenCalledTimes(1);
        expect(tracked).toHaveBeenCalledTimes(1);
        expect(component.isSubmitting()).toBeFalse();
      });

      it('closes on an edited budget as saved, and says its spent amount was not updated', async () => {
        await open({ mode: 'edit', budget: createMockBudget() });
        mockBudgetService.updateBudget.and.rejectWith(landed('budget1'));

        await component.onSubmit();

        expect(notifications.success.calls.allArgs())
          .toEqual([[`${echoTranslation('budget.saved', { name: 'Groceries' })}. budget.spentNotUpdated`, LONGER]]);
        expect(notifications.error).withContext('error notices').not.toHaveBeenCalled();
        expect(mockDialogRef.close).toHaveBeenCalledOnceWith(true);
      });

      for (const [locale, words] of [
        ['en', 'Budget Groceries created. Its spent amount could not be updated.'],
        ['ja', '予算「Groceries」を作成しました。「使用済み」の金額は更新できませんでした。'],
        ['tc', '已建立預算「Groceries」。「已花費」金額未能更新。'],
      ] as const) {
        it(`says both sentences in ${locale}`, async () => {
          await open({ mode: 'add' }, locale);
          mockBudgetService.createBudget.and.rejectWith(landed('b-new'));

          await component.onSubmit();

          expect(notifications.success.calls.mostRecent().args[0]).toBe(words);
        });
      }
    });

    it('Cancel raises no success', async () => {
      await open({ mode: 'add' });

      component.onCancel();

      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('a save that lands after Cancel closed the waiting form raises nothing more', async () => {
      await setupTestBed({ mode: 'add' });
      mockTranslationService.t.and.callFake(echoTranslation);
      TestBed.overrideProvider(PwaService, { useValue: { isOnline: signal(false) } });
      let land!: (id: string) => void;
      mockBudgetService.createBudget.and.returnValue(new Promise<string>(resolve => (land = resolve)));
      notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      component.form.patchValue({ name: 'Groceries', categoryId: 'cat1', amount: 100 });
      const saving = component.onSubmit();
      fixture.detectChanges();

      component.onCancel();
      land('budget-1');
      await saving;

      expect(notifications.info).toHaveBeenCalledOnceWith('budget.savedWhenOnline');
      expect(notifications.success).not.toHaveBeenCalled();
      expect(mockDialogRef.close.calls.allArgs()).toEqual([[false], [true]]);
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

      it('names each option by its category alone', () => {
        expect(categorySelect().injector.get(MatSelect).options.map(option => option.viewValue))
          .toEqual(['Food & Drinks', 'Transportation']);
      });

      it('sizes each option icon at --text-lg, a square of it', () => {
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

    afterEach(() => {
      document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
    });

    it('paints the threshold label, its value and the scale ends in the theme text tokens at AA, in both themes', () => {
      const label = el().querySelector('#threshold-label') as HTMLElement;
      const ends = Array.from(el().querySelectorAll('.slider-container > div > span')) as HTMLElement[];
      expect(ends.map(end => end.textContent?.trim())).toEqual(['50%', '100%']);
      const lines = [
        ['label', label, '--text-muted'],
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

    it('says it is busy while it saves, its spinner taking no focus', async () => {
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      const save = (fixture.nativeElement as HTMLElement).querySelector('mat-dialog-actions button[type="submit"]');
      expect(save?.getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

      component.isSubmitting.set(true);
      fixture.detectChanges();

      await expectBusyControl(save, 'common.saving', 'the Save button');
    }, BUSY_CONTROL_TIMEOUT_MS);

    it("draws its spinner so it stands out of the button's fill, in both schemes", () => {
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      component.isSubmitting.set(true);
      fixture.detectChanges();
      const save = (fixture.nativeElement as HTMLElement)
        .querySelector('mat-dialog-actions button[type="submit"]') as HTMLButtonElement;

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          fixture.detectChanges();
          expect(save.disabled).withContext(`${scheme} disabled`).toBeFalse();
          const fill = paintedBackground(save);
          const arcs = Array.from(save.querySelectorAll('mat-spinner circle'));
          expect(arcs.length).withContext(`${scheme} arcs`).toBeGreaterThan(0);
          for (const arc of arcs) {
            expect(ratio(channels(getComputedStyle(arc).stroke).rgb, fill))
              .withContext(`${scheme} arc on the button's fill`)
              .toBeGreaterThanOrEqual(3);
          }
        });
      }
    });
  });

  describe('a save that waits for a connection (real template)', () => {
    const LOCALES: readonly SupportedLocale[] = ['en', 'ja', 'tc'];
    const WAITING = 'Saving… waiting for a connection';
    const NOTICE = "Your budget will be saved when you're back online.";
    /** The dialog's actions row in a 320 px window: Material pads it 24 px a side and lets it wrap. */
    const PHONE_320_PX = 320;
    let isOnline: WritableSignal<boolean>;
    let announcer: jasmine.SpyObj<AnnouncerService>;
    let notifications: jasmine.SpyObj<NotificationService>;
    let land: (id: string) => void;
    let dialogRules: HTMLStyleElement;

    const el = () => fixture.nativeElement as HTMLElement;
    const buttons = () => Array.from(el().querySelectorAll('mat-dialog-actions button')) as HTMLButtonElement[];
    const cancel = () => buttons()[0];
    const save = () => buttons()[1];

    beforeEach(() => {
      dialogRules = document.createElement('style');
      dialogRules.textContent =
        'mat-dialog-actions.mat-mdc-dialog-actions { display: flex; flex-wrap: wrap; align-items: center; box-sizing: border-box; padding: 16px 24px; }';
      document.body.appendChild(dialogRules);
    });

    afterEach(() => dialogRules.remove());

    /** The add form, filled, its write held unanswered as Firestore holds one offline. */
    async function open(online: boolean, locale: SupportedLocale = 'en'): Promise<void> {
      await setupTestBed({ mode: 'add' });
      mockTranslationService.t.and.callFake(catalogTranslator(locale));
      isOnline = signal(online);
      announcer = jasmine.createSpyObj<AnnouncerService>('AnnouncerService', ['announce']);
      TestBed.overrideProvider(PwaService, { useValue: { isOnline } });
      TestBed.overrideProvider(AnnouncerService, { useValue: announcer });
      mockBudgetService.createBudget.and.returnValue(new Promise<string>(resolve => (land = resolve)));
      notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      fixture = TestBed.createComponent(BudgetFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      component.form.patchValue({ name: 'Groceries', categoryId: 'cat1', amount: 100 });
      fixture.detectChanges();
    }

    function press(button: HTMLButtonElement): void {
      button.click();
      fixture.detectChanges();
    }

    it('names the pressed button by the waiting words, busy and still enabled, with focus left on it', async () => {
      await open(false);
      save().focus();

      press(save());

      expect(accessibleName(save())).toBe(WAITING);
      expect(save().getAttribute('aria-busy')).toBe('true');
      expect(save().hasAttribute('disabled')).withContext('disabled').toBeFalse();
      expect(save().getAttribute('aria-disabled')).withContext('aria-disabled').not.toBe('true');
      expect(save().querySelector('mat-spinner')?.getAttribute('aria-hidden')).toBe('true');
      expect(document.activeElement).withContext('focus').toBe(save());
    });

    it('announces the waiting words once, politely', async () => {
      await open(false);

      press(save());
      isOnline.set(true);
      fixture.detectChanges();
      isOnline.set(false);
      fixture.detectChanges();

      expect(announcer.announce.calls.allArgs()).toEqual([[WAITING]]);
    });

    it('starts no second write when the button is pressed again', async () => {
      await open(false);

      press(save());
      press(save());

      expect(mockBudgetService.createBudget).toHaveBeenCalledTimes(1);
    });

    it('reads Close on Cancel, which closes the form and says once that the budget will be saved', async () => {
      await open(false);
      press(save());

      expect(cancel().textContent?.trim()).toBe('Close');

      press(cancel());
      component.onCancel();

      expect(mockDialogRef.close.calls.allArgs()).toEqual([[false], [false]]);
      expect(notifications.info.calls.allArgs()).toEqual([[NOTICE]]);
    });

    it("says the same from the header's close", async () => {
      await open(false);
      press(save());

      press(el().querySelector('app-dialog-header button') as HTMLButtonElement);

      expect(mockDialogRef.close).toHaveBeenCalledOnceWith(false);
      expect(notifications.info.calls.allArgs()).toEqual([[NOTICE]]);
    });

    it('online, reads the saving words alone: Cancel unchanged, nothing announced, no notice on closing', async () => {
      await open(true);
      save().focus();

      press(save());

      expect(accessibleName(save())).toBe('Saving…');
      expect(save().getAttribute('aria-busy')).toBe('true');
      expect(save().hasAttribute('disabled')).withContext('disabled').toBeFalse();
      expect(document.activeElement).withContext('focus').toBe(save());
      expect(cancel().textContent?.trim()).toBe('Cancel');

      press(cancel());

      expect(mockDialogRef.close).toHaveBeenCalledOnceWith(false);
      expect(announcer.announce).not.toHaveBeenCalled();
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('takes up the waiting words when the connection goes while the save is pending', async () => {
      await open(true);
      press(save());

      isOnline.set(false);
      fixture.detectChanges();

      expect(accessibleName(save())).toBe(WAITING);
      expect(cancel().textContent?.trim()).toBe('Close');
      expect(announcer.announce.calls.allArgs()).toEqual([[WAITING]]);
    });

    it('closes with the result, saying what was saved and nothing of waiting, when the write lands with the form still open', async () => {
      await open(false);
      press(save());

      land('budget-1');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mockDialogRef.close).toHaveBeenCalledOnceWith(true);
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledOnceWith('Budget Groceries created');
      expect(save().getAttribute('aria-busy')).toBe('false');
      expect(accessibleName(save())).toBe('Create Budget');
      expect(cancel().textContent?.trim()).toBe('Cancel');
    });

    it('keeps an unfilled form locked, and not busy, before any save', async () => {
      await open(false);
      component.form.patchValue({ name: '' });
      fixture.detectChanges();

      expect(save().disabled).toBeTrue();
      expect(save().getAttribute('aria-busy')).toBe('false');
      expect(announcer.announce).not.toHaveBeenCalled();
    });

    for (const locale of LOCALES) {
      it(`keeps the waiting words whole inside the actions row of a ${PHONE_320_PX} px dialog, in ${locale}`, async () => {
        await open(false, locale);
        const host = el();
        host.style.display = 'block';
        host.style.width = `${PHONE_320_PX}px`;
        pinFace(host);
        press(save());

        const row = (host.querySelector('mat-dialog-actions') as HTMLElement).getBoundingClientRect();
        const label = save().querySelector('.mdc-button__label') as HTMLElement;
        expect(label.textContent?.trim()).toBe(catalogTranslator(locale, { strict: true })('common.savingWaiting'));
        for (const button of [cancel(), save()]) {
          const box = button.getBoundingClientRect();
          expect(box.left).withContext(`${button.textContent?.trim()}: left, px`).toBeGreaterThanOrEqual(row.left + 24 - 0.5);
          expect(box.right).withContext(`${button.textContent?.trim()}: right, px`).toBeLessThanOrEqual(row.right - 24 + 0.5);
          const words = (button.querySelector('.mdc-button__label') as HTMLElement).getBoundingClientRect();
          expect(words.left).withContext(`${button.textContent?.trim()}: words' left, px`).toBeGreaterThanOrEqual(box.left);
          expect(words.right).withContext(`${button.textContent?.trim()}: words' right, px`).toBeLessThanOrEqual(box.right);
          expect(words.top).withContext(`${button.textContent?.trim()}: words' top, px`).toBeGreaterThanOrEqual(box.top);
          expect(words.bottom).withContext(`${button.textContent?.trim()}: words' bottom, px`).toBeLessThanOrEqual(box.bottom);
        }
      });
    }
  });

  describe('the period and the start date (real template)', () => {
    /** The dialog in a 375 px window: the window's whole width. */
    const PHONE_DIALOG_PX = 375;
    /** The dialog's own width, which it keeps wherever the window leaves a 16 px gutter. */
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
      const across = row.getBoundingClientRect().width;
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

  describe('the amount and the currency (real template)', () => {
    /** The dialog in a 320 px window, 8 px of scrollbar in its content: its row is 264 px at the default text size. */
    const PHONE_320_SCROLLED_PX = 312;
    /** The dialog in a 320 px window: its row is 272 px at the default text size. */
    const PHONE_320_PX = 320;
    /** The dialog in a 375 px window, with and without the content's scrollbar. */
    const PHONE_375_PX = [367, 375] as const;
    /** The dialog's own width at its call site, the default size. */
    const DESKTOP_DIALOG_PX = 480;
    const EXTRA_LARGE = 1.3;
    const LOCALES: readonly SupportedLocale[] = ['en', 'ja', 'tc'];

    const el = () => fixture.nativeElement as HTMLElement;
    const fieldOf = (control: string) =>
      el().querySelector(`[formcontrolname="${control}"]`)?.closest<HTMLElement>('mat-form-field') ?? null;
    const rootFontPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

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

    function expectLabelWhole(control: string, key: string, locale: SupportedLocale, context: string): void {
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

    function expectBothLabelsWhole(locale: SupportedLocale, context: string): void {
      expectLabelWhole('amount', 'budget.budgetAmount', locale, context);
      expectLabelWhole('currency', 'settings.currency', locale, context);
    }

    function expectStacked(locale: SupportedLocale, context: string): void {
      const amount = fieldOf('amount')?.getBoundingClientRect();
      const currency = fieldOf('currency')?.getBoundingClientRect();
      const row = fieldOf('amount')?.parentElement?.getBoundingClientRect();
      expect(amount && currency && row).withContext(`${context}: the row and its two fields`).toBeTruthy();
      if (!amount || !currency || !row) return;
      expect(currency.top)
        .withContext(`${context}: the currency's top, px, against the amount's bottom`)
        .toBeGreaterThanOrEqual(amount.bottom - 0.5);
      expect(amount.width).withContext(`${context}: the amount's width, px, against the row's`).toBeCloseTo(row.width, 1);
      expectBothLabelsWhole(locale, context);
    }

    function expectSideBySide(locale: SupportedLocale, context: string): void {
      const amount = fieldOf('amount')?.getBoundingClientRect();
      const currency = fieldOf('currency')?.getBoundingClientRect();
      expect(amount && currency).withContext(`${context}: the two fields`).toBeTruthy();
      if (!amount || !currency) return;
      expect(Math.abs(currency.top - amount.top)).withContext(`${context}: the currency's top, px, from the amount's`).toBeLessThanOrEqual(0.5);
      expectBothLabelsWhole(locale, context);
    }

    for (const locale of LOCALES) {
      for (const widthPx of [PHONE_320_SCROLLED_PX, PHONE_320_PX]) {
        for (const scale of [1, EXTRA_LARGE]) {
          it(`stacks the currency under the amount in a ${widthPx} px dialog at text size ${scale}, each label whole, in ${locale}`, async () => {
            await renderAt(widthPx, locale, scale === 1 ? undefined : scale);
            expect(rootFontPx()).withContext('the root font, px').toBeCloseTo(16 * scale, 1);
            expectStacked(locale, `${locale} at ${widthPx} px, size ${scale}`);
          });
        }
      }

      for (const widthPx of PHONE_375_PX) {
        it(`keeps the amount and the currency side by side in a ${widthPx} px dialog, each label whole, in ${locale}`, async () => {
          await renderAt(widthPx, locale);
          expectSideBySide(locale, `${locale} at ${widthPx} px`);
        });
      }

      it(`keeps the amount and the currency side by side in a desktop's ${DESKTOP_DIALOG_PX} px dialog, in ${locale} (pin)`, async () => {
        await renderAt(DESKTOP_DIALOG_PX, locale);
        expectSideBySide(locale, `${locale} at ${DESKTOP_DIALOG_PX} px`);
      });
    }
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await setupTestBed({ mode: 'add' });
    await readDialogActions(BudgetFormComponent, { data: { mode: 'add' } }, container => {
      expectSharedRow(actionRowLook(container), 'the budget form');
      expect(actionRowLook(container).buttons[0].kind).withContext('its way out').toBe('stroked');
      expectStacked(stackedLook(container), 'the budget form');
    });
  });
});
