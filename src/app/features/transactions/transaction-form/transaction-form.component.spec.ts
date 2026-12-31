import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { EnvironmentInjector, NO_ERRORS_SCHEMA, createComponent, createEnvironmentInjector } from '@angular/core';
import { CommonModule } from '@angular/common';
import { By } from '@angular/platform-browser';
import { MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatDatepicker, MatDatepickerInput, MatDatepickerToggle } from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatChipsModule } from '@angular/material/chips';
import { MAT_TOOLTIP_DEFAULT_OPTIONS, MatTooltip, MatTooltipModule } from '@angular/material/tooltip';
import { FocusMonitor } from '@angular/cdk/a11y';
import { DOWN_ARROW, END } from '@angular/cdk/keycodes';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { DialogHeaderComponent } from '../../../shared/components/dialog-header/dialog-header.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { WritableSignal, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatDialog, MatDialogContainer, MatDialogRef, MatDialogState, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, Subject } from 'rxjs';
import { Timestamp } from '@angular/fire/firestore';
import { TransactionFormComponent } from './transaction-form.component';
import { TransactionService, RECEIPT_IMAGE_LIMIT_ERROR, RECEIPT_ATTACH_FAILED, GOAL_LINK_INVALID, SPLIT_REFUSED, SaveLandedError } from '../../../core/services/transaction.service';
import { GoalService } from '../../../core/services/goal.service';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import { ReceiptToNoteService } from '../../../core/services/receipt-to-note.service';
import { ReceiptLimitDialogComponent } from '../receipt-images/receipt-limit-dialog.component';
import { ReceiptViewerDialogComponent } from '../receipt-viewer/receipt-viewer-dialog.component';
import { CameraCaptureComponent } from '../camera-capture/camera-capture.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { CurrencyCodeDialogComponent } from '../../../shared/components/currency-code-dialog/currency-code-dialog.component';
import { AIImportService } from '../../../core/services/ai-import.service';
import { Router } from '@angular/router';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AccessibilityService } from '../../../core/services/accessibility.service';
import { FONT_SCALES } from '../../../models/user.model';
import { AuthService } from '../../../core/services/auth.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { AIStrategyService, ProcessingResult, ProcessedTransaction } from '../../../core/services/ai-strategy.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { ReceiptAttempt, ReceiptAttemptService } from '../../../core/services/receipt-attempt.service';
import { GroundingHistoryService } from '../../../core/services/grounding-history.service';
import { TagMemoryService } from '../../../core/services/tag-memory.service';
import { TagSuggestionService } from '../../../core/services/tag-suggestion.service';
import { CurrencyChoiceSessionService } from '../../../core/services/currency-choice-session.service';
import { PwaService } from '../../../core/services/pwa.service';
import { FirestoreService } from '../../../core/services/firestore.service';
import { LedgerShareRefusal, LedgerShareService } from '../../../core/services/ledger-share.service';
import { MAX_RECEIPTS_PER_TRANSACTION } from '../../../core/services/storage.service';
import { Transaction, Category, Goal, User } from '../../../models';
import {
  AUDIT_SCHEMES,
  BUSY_CONTROL_TIMEOUT_MS,
  type ActionRowLook,
  actionRowLook,
  FakeNotice,
  GLYPH_PROBE_COLOURS,
  accessibleDescription,
  accessibleName,
  afterTwoFrames,
  atExtraLarge,
  brokenWords,
  catalogTranslationStub,
  channels,
  chooseOption,
  contentWidthPx,
  createTransaction,
  createCategory,
  catalogTranslator,
  createUser,
  createTranslationStub,
  eachOptionState,
  echoKey,
  echoTranslation,
  expectBusyControl,
  expectGlyphInIconSlot,
  expectGlyphSquare,
  expectIconCentred,
  expectIconHeld,
  expectLabelWhole,
  expectPainted,
  expectSharedRow,
  expectStacked,
  expectTapsWithin,
  expectToken,
  holdsShownWords,
  hoverValue,
  iconBox,
  keepThePageWhereFound,
  overflowOf,
  paintedBackground,
  paintedColor,
  phoneStackRule,
  placeholderWidthPx,
  pressKey,
  ratio,
  readDialogActions,
  runAxe,
  settleAnimations,
  shownRuns,
  stackedLook,
  summarizeViolations,
  tokenValue,
  withScheme,
  withAppCascade,
  withTheme,
  provideNoMotion,
  expectBusyArcSeen,
  cascadedStackLook,
  textLines,
} from '../../../core/services/testing';
import { compositeOver, type Rgb } from '../../../core/utils/color-contrast.utils';
import { ThemeService } from '../../../core/services/theme.service';
import { dialogSize } from '../../../core/config/dialog.config';
import { CategoryGlyphPipe } from '../../../shared/pipes/category-glyph.pipe';
import { OpenFlagTooltipDirective } from '../../../shared/directives/open-flag-tooltip.directive';

const renderExpenseCategory = createCategory({ id: 'food', type: 'expense', name: 'food' });
const renderIncomeCategory = createCategory({ id: 'salary', type: 'income', name: 'salary' });
import { NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from '../../../core/services/notification.service';
import { quotedTransactionName } from '../../../core/utils/transaction-display.utils';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';

function attemptStub() {
  const handle = jasmine.createSpyObj<ReceiptAttempt>('ReceiptAttempt', ['succeeded', 'failed', 'queued']);
  const service = jasmine.createSpyObj<ReceiptAttemptService>('ReceiptAttemptService', ['begin']);
  service.begin.and.returnValue(handle);
  return { service, handle };
}

/**
 * The notification double both describes build the form over: the three
 * tones, and a notice with an action that hands back a FakeNotice, as a save
 * that closes the form raises one.
 */
function notificationsDouble(): jasmine.SpyObj<NotificationService> {
  const double = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info', 'withAction']);
  double.withAction.and.callFake((message: string, action: string) => new FakeNotice(message, action));
  return double;
}

/** Waits, a short while at most, for a condition a promise chain settles. */
async function until(done: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!done() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
}

/**
 * The share controls' service is reached by dynamic import; waits until the
 * form has listed the households it offers, or a short while for a form that
 * offers none.
 */
async function shareTargetsListed(component: TransactionFormComponent, expected = true): Promise<void> {
  const until = Date.now() + 2000;
  while ((component.shareTargets().length > 0) !== expected && Date.now() < until) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  if (!expected) await new Promise(resolve => setTimeout(resolve, 20));
}

describe('TransactionFormComponent', () => {
  let transactionService: jasmine.SpyObj<TransactionService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let categoryService: {
    categories: ReturnType<typeof signal<Category[]>>;
    expenseCategories: ReturnType<typeof signal<Category[]>>;
    incomeCategories: ReturnType<typeof signal<Category[]>>;
    loadCategories: jasmine.Spy;
  };
  let strategy: jasmine.SpyObj<AIStrategyService>;
  let aiImport: jasmine.SpyObj<AIImportService>;
  let router: jasmine.SpyObj<Router>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let translation: jasmine.SpyObj<TranslationService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<TransactionFormComponent>>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let receiptQuota: jasmine.SpyObj<ReceiptQuotaService>;
  let receiptToNote: jasmine.SpyObj<ReceiptToNoteService>;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let tagSuggestions: jasmine.SpyObj<TagSuggestionService>;
  let groundingHistory: jasmine.SpyObj<GroundingHistoryService>;
  let tagMemory: jasmine.SpyObj<TagMemoryService>;
  let currencySession: jasmine.SpyObj<CurrencyChoiceSessionService>;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let goalService: {
    goals: ReturnType<typeof signal<Goal[]>>;
    activeGoals: ReturnType<typeof signal<Goal[]>>;
    getGoals: jasmine.Spy;
  };
  let attempts: ReturnType<typeof attemptStub>;
  let isOnline: ReturnType<typeof signal<boolean>>;
  let householdIndex: Record<string, unknown>[];
  let ledger: jasmine.SpyObj<Pick<LedgerShareService, 'share' | 'unshare'>>;

  /** One receipt photo, as the strategy service hands it back. */
  function scanResult(
    row: Partial<ProcessedTransaction> = {},
    result: Partial<ProcessingResult> = {},
  ): ProcessingResult {
    return {
      transactions: [{
        date: new Date(2026, 0, 1),
        description: 'Cafe',
        amount: 12,
        type: 'expense',
        currency: 'USD',
        confidence: 0.9,
        source: 'cloud',
        suggestedCategoryId: 'food',
        ...row,
      }],
      source: 'cloud',
      confidence: 0.9,
      processingTimeMs: 1,
      ...result,
    };
  }

  const receiptFile = () => new File(['x'], 'r.jpg', { type: 'image/jpeg' });

  const expense = createCategory({ id: 'food', type: 'expense' });
  const income = createCategory({ id: 'salary', type: 'income' });

  function build(data: { mode: 'add' | 'edit'; transaction?: Transaction } = { mode: 'add' }) {
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: data });
    const fixture = TestBed.createComponent(TransactionFormComponent);
    fixture.componentInstance.ngOnInit();
    return fixture;
  }

  beforeEach(async () => {
    transactionService = jasmine.createSpyObj('TransactionService', [
      'addTransaction', 'updateTransaction', 'removeReceiptAt', 'removeAllReceipts', 'getTransactionDatesForMonth',
      'addSplitTransaction', 'splitTransaction',
    ]);
    transactionService.addTransaction.and.resolveTo('new-id');
    transactionService.addSplitTransaction.and.resolveTo(['new-id', 'part-id']);
    transactionService.splitTransaction.and.resolveTo(['part-id']);
    transactionService.updateTransaction.and.resolveTo(undefined);
    transactionService.removeReceiptAt.and.resolveTo(undefined);
    transactionService.removeAllReceipts.and.resolveTo(undefined);
    transactionService.getTransactionDatesForMonth.and.returnValue(of(new Map()));

    categoryService = {
      categories: signal<Category[]>([expense, income]),
      expenseCategories: signal<Category[]>([expense]),
      incomeCategories: signal<Category[]>([income]),
      loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
    };
    strategy = jasmine.createSpyObj('AIStrategyService', [
      'hasAnyEngine', 'canProcessNow', 'canUseCloud', 'processReceipt', 'suggestCategory',
    ]);
    aiImport = jasmine.createSpyObj('AIImportService', ['importFromMultipleImages']);
    router = Object.assign(jasmine.createSpyObj<Router>('Router', ['navigate']), { url: '/dashboard' });
    notifications = notificationsDouble();
    strategy.hasAnyEngine.and.returnValue(true);
    strategy.canProcessNow.and.returnValue(true);
    strategy.canUseCloud.and.returnValue(true);
    strategy.processReceipt.and.resolveTo(scanResult());
    strategy.suggestCategory.and.resolveTo('food');
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close', 'afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(undefined) as never);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
    receiptQuota = jasmine.createSpyObj('ReceiptQuotaService', ['canAddImages']);
    receiptQuota.canAddImages.and.resolveTo(true);
    receiptToNote = jasmine.createSpyObj('ReceiptToNoteService', ['convertReceiptToNote']);
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackTransactionAdd', 'trackAiAssistUsed', 'trackHouseholdAction', 'trackReceiptConfirm']);
    tagSuggestions = jasmine.createSpyObj<TagSuggestionService>('TagSuggestionService', ['suggest']);
    tagSuggestions.suggest.and.resolveTo([[]]);
    groundingHistory = jasmine.createSpyObj<GroundingHistoryService>('GroundingHistoryService', ['recent']);
    groundingHistory.recent.and.resolveTo([]);
    tagMemory = jasmine.createSpyObj<TagMemoryService>('TagMemoryService', ['remember']);
    tagMemory.remember.and.resolveTo(undefined);
    currencySession = jasmine.createSpyObj<CurrencyChoiceSessionService>('CurrencyChoiceSessionService', ['remember', 'current', 'clear']);
    currencySession.current.and.returnValue(null);
    currentUser = signal<User | null>(createUser());
    goalService = {
      goals: signal<Goal[]>([]),
      activeGoals: signal<Goal[]>([]),
      getGoals: jasmine.createSpy('getGoals').and.returnValue(of([])),
    };
    attempts = attemptStub();
    isOnline = signal(true);
    householdIndex = [];
    ledger = jasmine.createSpyObj('LedgerShareService', ['share', 'unshare']);
    ledger.share.and.resolveTo(undefined);
    ledger.unshare.and.resolveTo(undefined);

    const currency = jasmine.createSpyObj('CurrencyService', ['getSupportedCurrencies', 'getCurrencyInfo']);
    currency.getSupportedCurrencies.and.returnValue([{ code: 'USD', name: 'US Dollar', symbol: '$' }]);
    currency.getCurrencyInfo.and.callFake((code: string) => ({ code, nameKey: code, symbol: code }));
    translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake(echoKey);

    await TestBed.configureTestingModule({
      imports: [TransactionFormComponent, ReactiveFormsModule],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: TransactionService, useValue: transactionService },
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser } },
        { provide: TranslationService, useValue: translation },
        { provide: AIStrategyService, useValue: strategy },
        { provide: AIImportService, useValue: aiImport },
        { provide: Router, useValue: router },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: AnnouncerService, useValue: announcer },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MatDialog, useValue: dialog },
        { provide: ReceiptQuotaService, useValue: receiptQuota },
        { provide: ReceiptToNoteService, useValue: receiptToNote },
        { provide: AnalyticsService, useValue: analytics },
        { provide: TagSuggestionService, useValue: tagSuggestions },
        { provide: GroundingHistoryService, useValue: groundingHistory },
        { provide: TagMemoryService, useValue: tagMemory },
        { provide: GoalService, useValue: goalService },
        { provide: ReceiptAttemptService, useValue: attempts.service },
        { provide: CurrencyChoiceSessionService, useValue: currencySession },
        { provide: PwaService, useValue: { isOnline } },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => of(householdIndex) } },
        { provide: LedgerShareService, useValue: ledger },
        { provide: MAT_DIALOG_DATA, useValue: { mode: 'add' } },
      ],
    })
      .overrideComponent(TransactionFormComponent, { set: { imports: [], template: '' } })
      .compileComponents();
  });

  it('initialises an empty form in add mode', () => {
    const component = build().componentInstance;
    expect(component.form.get('type')?.value).toBe('expense');
    expect(component.form.get('currency')?.value).toBe('USD');
    expect(component.form.valid).toBeFalse();
  });

  it('loads categories when none are cached', () => {
    categoryService.categories.set([]);
    build();
    expect(categoryService.loadCategories).toHaveBeenCalled();
  });

  it('closes the categories read it opened once it is destroyed', () => {
    const live = new Subject<Category[]>();
    categoryService.categories.set([]);
    categoryService.loadCategories.and.returnValue(live);
    const fixture = build();
    expect(live.observed).withContext('the read while the form is open').toBeTrue();

    fixture.destroy();

    expect(live.observed).withContext('the read once the form is destroyed').toBeFalse();
  });

  it('opens and closes its own categories read when the list is already cached', () => {
    const live = new Subject<Category[]>();
    categoryService.categories.set([expense, income]);
    categoryService.loadCategories.and.returnValue(live);
    const fixture = build();
    expect(live.observed).withContext('the read while the form is open').toBeTrue();

    fixture.destroy();

    expect(live.observed).withContext('the read once the form is destroyed').toBeFalse();
  });

  it('populates the form in edit mode', () => {
    const txn = createTransaction({
      type: 'income', amount: 200, categoryId: 'salary', description: 'Pay',
      date: Timestamp.fromDate(new Date(2026, 0, 2)),
    });
    const component = build({ mode: 'edit', transaction: txn }).componentInstance;
    expect(component.form.get('amount')?.value).toBe(200);
    expect(component.transactionType()).toBe('income');
  });

  describe('computed categories', () => {
    it('filteredCategories switches with the type', () => {
      const component = build().componentInstance;
      expect(component.filteredCategories()).toEqual([expense]);
      component.form.get('type')?.setValue('income');
      expect(component.filteredCategories()).toEqual([income]);
    });

    it('selectedCategory resolves the chosen id', () => {
      const component = build().componentInstance;
      expect(component.selectedCategory()).toBeNull();
      component.form.get('categoryId')?.setValue('food');
      expect(component.selectedCategory()).toEqual(expense);
    });

    it('resets an incompatible category when the type changes', () => {
      const component = build().componentInstance;
      component.form.patchValue({ categoryId: 'food' });
      component.form.get('type')?.setValue('income');
      expect(component.form.get('categoryId')?.value).toBe('');
    });

    it('announces the category a type change clears', () => {
      const component = build().componentInstance;
      component.form.patchValue({ categoryId: 'food' });

      component.form.get('type')?.setValue('income');

      expect(component.form.get('categoryId')?.value).toBe('');
      expect(translation.t).toHaveBeenCalledWith('transactions.categoryClearedForType', { category: expense.name });
      expect(announcer.announce).toHaveBeenCalledOnceWith('transactions.categoryClearedForType');
    });

    it('brings a cleared category back when the type returns to the side it fits', () => {
      const component = build().componentInstance;
      component.form.patchValue({ categoryId: 'food' });
      component.form.get('type')?.setValue('income');
      expect(component.form.get('categoryId')?.value).withContext('on the other side').toBe('');

      component.form.get('type')?.setValue('expense');

      expect(component.form.get('categoryId')?.value).withContext('back on its own side').toBe('food');
      expect(component.selectedCategory()).toEqual(expense);
    });

    it('announces the category it brings back', () => {
      const component = build().componentInstance;
      component.form.patchValue({ categoryId: 'food' });
      component.form.get('type')?.setValue('income');
      announcer.announce.calls.reset();

      component.form.get('type')?.setValue('expense');

      expect(translation.t).toHaveBeenCalledWith('transactions.categoryRestoredForType', { category: expense.name });
      expect(announcer.announce).toHaveBeenCalledOnceWith('transactions.categoryRestoredForType');
    });

    it('forgets the category a type change blanked once another is chosen', () => {
      const both = createCategory({ id: 'refunds', type: 'both', name: 'Refunds' });
      categoryService.incomeCategories.set([income, both]);
      const component = build().componentInstance;
      component.form.patchValue({ categoryId: 'food' });
      component.form.get('type')?.setValue('income');
      component.form.patchValue({ categoryId: 'refunds' });
      component.form.patchValue({ categoryId: '' });
      announcer.announce.calls.reset();

      component.form.get('type')?.setValue('expense');

      expect(component.form.get('categoryId')?.value).toBe('');
      expect(announcer.announce).not.toHaveBeenCalled();
    });

    it('says nothing about the category when a type change leaves it in place', () => {
      const both = createCategory({ id: 'refunds', type: 'both', name: 'Refunds' });
      categoryService.expenseCategories.set([expense, both]);
      categoryService.incomeCategories.set([income, both]);
      const component = build().componentInstance;
      component.form.patchValue({ categoryId: 'refunds' });

      component.form.get('type')?.setValue('income');
      component.form.get('type')?.setValue('expense');

      expect(component.form.get('categoryId')?.value).toBe('refunds');
      expect(announcer.announce).not.toHaveBeenCalled();
    });

    it('drops split parts the new type has no categories for', () => {
      const component = build().componentInstance;
      component.splitParts.set([{ categoryId: 'food', amount: 5 }]);

      component.form.get('type')?.setValue('income');

      expect(component.splitParts()).toEqual([]);
    });

    it('announces the parts a type change drops', () => {
      const component = build().componentInstance;
      component.splitParts.set([
        { categoryId: 'food', amount: 5 },
        { categoryId: 'food', amount: 7 },
      ]);

      component.form.get('type')?.setValue('income');

      expect(announcer.announce).toHaveBeenCalledOnceWith(
        'transactions.splitPartsDropped'
      );
      expect(translation.t).toHaveBeenCalledWith('transactions.splitPartsDropped', { count: 2 });
    });

    it('says nothing when the type change drops no parts', () => {
      const component = build().componentInstance;
      component.splitParts.set([]);

      component.form.get('type')?.setValue('income');

      expect(announcer.announce).not.toHaveBeenCalled();
    });
  });

  describe('goal picker', () => {
    function goalOf(overrides: Partial<Goal> = {}): Goal {
      return {
        id: 'g1',
        userId: 'u1',
        kind: 'saving',
        name: 'Emergency fund',
        targetAmount: 1000,
        contributedAmount: 0,
        currency: 'USD',
        isActive: true,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        ...overrides,
      };
    }

    it('owns a goals subscription: the signal is only warm if a page subscribed', () => {
      build();
      expect(goalService.getGoals).toHaveBeenCalled();
    });

    it('offers the active goals', () => {
      goalService.activeGoals.set([goalOf()]);
      const component = build().componentInstance;
      expect(component.goalOptions().map(goal => goal.id)).toEqual(['g1']);
    });

    it('keeps a since-deactivated linked goal in the options on edit', () => {
      const inactive = goalOf({ id: 'g9', isActive: false });
      goalService.goals.set([inactive]);
      goalService.activeGoals.set([]);
      const txn = createTransaction({ id: 'e1', goalId: 'g9', goalAmount: 50 });

      const component = build({ mode: 'edit', transaction: txn }).componentInstance;

      expect(component.goalOptions().map(goal => goal.id)).toEqual(['g9']);
    });

    it('labels a goal with its currency only when it differs from the form', () => {
      const component = build().componentInstance;
      expect(component.goalLabel(goalOf())).toBe('Emergency fund');
      expect(component.goalLabel(goalOf({ currency: 'EUR' })))
        .toBe('Emergency fund (EUR)');
    });

    it('mirrors the goal control into a signal, the categoryIdSignal pattern', () => {
      const component = build().componentInstance;

      component.form.patchValue({ goalId: 'g1' });

      expect(component.goalIdSignal()).toBe('g1');
    });
  });

  describe('onSubmit', () => {
    function validForm(component: TransactionFormComponent) {
      component.form.patchValue({
        type: 'expense', amount: '15.5', currency: 'USD', categoryId: 'food',
        description: 'Lunch', date: new Date(2026, 0, 1), note: 'tasty', period: 'monthly',
      });
    }

    it('does nothing when the form is invalid', async () => {
      const component = build().componentInstance;
      await component.onSubmit();
      expect(transactionService.addTransaction).not.toHaveBeenCalled();
    });

    it('adds a transaction and closes the dialog', async () => {
      const component = build().componentInstance;
      validForm(component);
      await component.onSubmit();
      expect(transactionService.addTransaction).toHaveBeenCalled();
      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.amount).toBe(15.5);
      expect(dto.note).toBe('tasty');
      expect(dto.period).toBe('monthly');
      expect(dto.tags).toBeUndefined();
      expect(dialogRef.close).toHaveBeenCalledWith(true);
      expect(analytics.trackTransactionAdd).toHaveBeenCalledWith({
        method: 'manual',
        type: 'expense',
        has_tags: false,
        has_location: false,
        receipt_image_count: 0,
      });
    });

    it('says to reload when a shut-down client refuses the save (#675)', async () => {
      transactionService.addTransaction.and.rejectWith(new ClientShutDownError());
      spyOn(console, 'error');
      const component = build().componentInstance;
      validForm(component);

      await component.onSubmit();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
    });

    it('names the save when it fails for a reason the form has no words for, instead of swallowing it', async () => {
      transactionService.addTransaction.and.rejectWith(new Error('permission-denied'));
      spyOn(console, 'error');
      const component = build().componentInstance;
      validForm(component);

      await component.onSubmit();

      expect(notifications.error.calls.allArgs()).toEqual([['transactions.saveFailed']]);
      expect(console.error).toHaveBeenCalled();
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(component.isSubmitting()).toBeFalse();
    });

    it('reports tag, location and image usage on the add event', async () => {
      const component = build().componentInstance;
      validForm(component);
      component.tags.set(['groceries']);
      component.form.patchValue({ locationName: 'Aoyama Market' });
      component.pendingReceipts.set([
        { file: new File(['a'], 'a.jpg', { type: 'image/jpeg' }), preview: 'data:image/jpeg;base64,a' },
        { file: new File(['b'], 'b.jpg', { type: 'image/jpeg' }), preview: 'data:image/jpeg;base64,b' },
      ]);

      await component.onSubmit();

      expect(analytics.trackTransactionAdd).toHaveBeenCalledWith({
        method: 'manual',
        type: 'expense',
        has_tags: true,
        has_location: true,
        receipt_image_count: 2,
      });
    });

    it('does not report transaction_add when editing', async () => {
      const txn = createTransaction({ id: 'e1' });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      validForm(component);

      await component.onSubmit();

      expect(analytics.trackTransactionAdd).not.toHaveBeenCalled();
    });

    describe('receipt_confirm for a scanned save', () => {
      const nativeRead = { engine: 'native' as const, provider: null, durationMs: 800 };

      /**
       * Picks one photo into the empty strip, which starts a scan the pick does
       * not wait for, and waits that scan out. The photo is the one the scan
       * ran against, so discarding it withdraws the scan.
       */
      async function pickAndScan(component: TransactionFormComponent): Promise<void> {
        const file = new File(['r'], 'r.jpg', { type: 'image/jpeg' });
        await component.onReceiptSelected({ target: { files: [file], value: '' } } as unknown as Event);
        await until(() => !component.isScanning());
      }

      it('reports a scanned save whose reader flagged the type and the user kept it', async () => {
        strategy.processReceipt.and.resolveTo(
          scanResult({ source: 'native', fieldConfidence: { type: 0.3 } }, { diagnostics: nativeRead }),
        );
        const component = build().componentInstance;
        await pickAndScan(component);
        validForm(component);

        await component.onSubmit();

        expect(analytics.trackReceiptConfirm).toHaveBeenCalledOnceWith({
          path: 'form',
          engine: 'native',
          type_flagged: 'one',
          type_flipped: 'none',
        });
      });

      it('reports a flip when a flagged scan is saved on the other side', async () => {
        strategy.processReceipt.and.resolveTo(
          scanResult(
            { type: 'income', source: 'native', suggestedCategoryId: 'salary', fieldConfidence: { type: 0.5 } },
            { diagnostics: nativeRead },
          ),
        );
        const component = build().componentInstance;
        await pickAndScan(component);
        expect(component.form.get('type')?.value).withContext('the scan').toBe('income');
        validForm(component);

        await component.onSubmit();

        expect(transactionService.addTransaction.calls.mostRecent().args[0].type).toBe('expense');
        expect(analytics.trackReceiptConfirm).toHaveBeenCalledOnceWith({
          path: 'form',
          engine: 'native',
          type_flagged: 'one',
          type_flipped: 'one',
        });
      });

      it('reports a scanned save nobody flagged as none and none', async () => {
        const cloudRead = { engine: 'cloud' as const, provider: 'gemini' as const, durationMs: 1200 };
        strategy.processReceipt.and.resolveTo(scanResult({}, { diagnostics: cloudRead }));
        const component = build().componentInstance;
        await pickAndScan(component);
        validForm(component);

        await component.onSubmit();

        expect(analytics.trackReceiptConfirm).toHaveBeenCalledOnceWith({
          path: 'form',
          engine: 'cloud',
          type_flagged: 'none',
          type_flipped: 'none',
        });
      });

      it('sends no receipt_confirm for a manual save', async () => {
        const component = build().componentInstance;
        validForm(component);

        await component.onSubmit();

        expect(transactionService.addTransaction).toHaveBeenCalledTimes(1);
        expect(analytics.trackReceiptConfirm).not.toHaveBeenCalled();
      });

      it('sends no receipt_confirm once the scanned photo is discarded', async () => {
        strategy.processReceipt.and.resolveTo(
          scanResult({ source: 'native', fieldConfidence: { type: 0.3 } }, { diagnostics: nativeRead }),
        );
        const component = build().componentInstance;
        await pickAndScan(component);
        component.removePendingReceipt(0);
        validForm(component);

        await component.onSubmit();

        expect(transactionService.addTransaction).toHaveBeenCalledTimes(1);
        expect(analytics.trackReceiptConfirm).not.toHaveBeenCalled();
      });

      it('sends no receipt_confirm when editing', async () => {
        strategy.processReceipt.and.resolveTo(
          scanResult({ source: 'native', fieldConfidence: { type: 0.3 } }, { diagnostics: nativeRead }),
        );
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
        await pickAndScan(component);
        validForm(component);

        await component.onSubmit();

        expect(transactionService.updateTransaction).toHaveBeenCalledTimes(1);
        expect(analytics.trackReceiptConfirm).not.toHaveBeenCalled();
      });
    });

    it('sends the period key when editing clears it, so the stored one is removed', async () => {
      const txn = createTransaction({ id: 'e1', period: 'monthly' });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      validForm(component);
      component.form.patchValue({ period: null });

      await component.onSubmit();

      const dto = transactionService.updateTransaction.calls.mostRecent().args[1];
      expect('period' in dto).toBeTrue();
      expect(dto.period).toBeUndefined();
    });

    it('forwards the captured receipt file in the DTO', async () => {
      const component = build().componentInstance;
      validForm(component);
      const receipt = new File(['x'], 'r.jpg', { type: 'image/jpeg' });
      component.pendingReceipts.set([{ file: receipt, preview: 'data:image/jpeg;base64,x' }]);
      await component.onSubmit();
      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.receiptFiles).toEqual([receipt]);
    });

    it('omits receiptFiles when none was captured', async () => {
      const component = build().componentInstance;
      validForm(component);
      await component.onSubmit();
      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.receiptFiles).toBeUndefined();
    });

    it('sends a newly attached receipt when editing', async () => {
      const txn = createTransaction({ id: 'e1' });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      validForm(component);
      const file = new File([''], 'receipt.jpg', { type: 'image/jpeg' });
      component.pendingReceipts.set([{ file, preview: 'data:image/jpeg;base64,x' }]);

      await component.onSubmit();

      const dto = transactionService.updateTransaction.calls.mostRecent().args[1];
      expect(dto.receiptFiles).toEqual([file]);
    });

    it('appends a queued receipt alongside a stored one when editing', async () => {
      const stored = createTransaction({ id: 'e2', receiptUrl: 'https://example.test/old.jpg' });
      const component = build({ mode: 'edit', transaction: stored }).componentInstance;
      validForm(component);
      const file = new File([''], 'new-receipt.jpg', { type: 'image/jpeg' });
      component.pendingReceipts.set([{ file, preview: 'data:image/jpeg;base64,x' }]);

      await component.onSubmit();

      const dto = transactionService.updateTransaction.calls.mostRecent().args[1];
      expect(dto.receiptFiles).toEqual([file]);
      expect(component.storedReceipts()).toEqual([
        { url: 'https://example.test/old.jpg', slot: 0 },
      ]);
    });

    it('queues several files and submits them in pick order', async () => {
      const component = build().componentInstance;
      validForm(component);
      const files = [0, 1, 2].map(
        i => new File([`r${i}`], `r${i}.jpg`, { type: 'image/jpeg' })
      );

      await component.onReceiptSelected({ target: { files, value: '' } } as unknown as Event);
      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.receiptFiles?.length).toBe(3);
      expect(dto.receiptFiles?.map(f => f.name)).toEqual(['r0.jpg', 'r1.jpg', 'r2.jpg']);
    });

    it('reports a rolled-back batch without closing the dialog', async () => {
      transactionService.addTransaction.and.rejectWith(new Error(RECEIPT_ATTACH_FAILED));
      const component = build().componentInstance;
      validForm(component);

      await component.onSubmit();

      expect(notifications.error).toHaveBeenCalledWith('receiptImages.attachFailed');
      expect(dialogRef.close).not.toHaveBeenCalled();
    });

    it('carries the typed tags in the DTO', async () => {
      const component = build().componentInstance;
      validForm(component);
      component.tags.set(['groceries', 'reimbursable']);
      await component.onSubmit();
      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.tags).toEqual(['groceries', 'reimbursable']);
    });

    it('sends an emptied tag list in edit mode so stored tags clear', async () => {
      const txn = createTransaction({ id: 'e1', tags: ['old'] });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      validForm(component);
      component.tags.set([]);

      await component.onSubmit();

      const dto = transactionService.updateTransaction.calls.mostRecent().args[1];
      expect(dto.tags).toEqual([]);
    });

    it('links the chosen goal on add', async () => {
      const component = build().componentInstance;
      validForm(component);
      component.form.patchValue({ goalId: 'g1' });
      await component.onSubmit();
      expect(transactionService.addTransaction.calls.mostRecent().args[0].goalId).toBe('g1');
    });

    it('omits the goal key on add when none is chosen', async () => {
      const component = build().componentInstance;
      validForm(component);
      await component.onSubmit();
      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect('goalId' in dto).toBeFalse();
    });

    it('sends the goal key when editing clears it, so the link is removed', async () => {
      const txn = createTransaction({ id: 'e1', goalId: 'g1', goalAmount: 100 });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      validForm(component);
      expect(component.form.get('goalId')?.value).toBe('g1');
      component.form.patchValue({ goalId: null });

      await component.onSubmit();

      const dto = transactionService.updateTransaction.calls.mostRecent().args[1];
      expect('goalId' in dto).toBeTrue();
      expect(dto.goalId).toBeUndefined();
    });

    it('reports a dead goal link without closing the dialog', async () => {
      transactionService.addTransaction.and.rejectWith(new Error(GOAL_LINK_INVALID));
      const component = build().componentInstance;
      validForm(component);
      component.form.patchValue({ goalId: 'g1' });

      await component.onSubmit();

      expect(notifications.error).toHaveBeenCalledWith('transactions.goalLinkInvalid');
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(component.isSubmitting()).toBeFalse();
    });

    it('writes a name-only location without coordinates', async () => {
      const component = build().componentInstance;
      validForm(component);
      component.form.patchValue({ locationName: '  Aoyama Market ' });

      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.location).toEqual({ name: 'Aoyama Market' });
    });

    it('attaches captured coordinates and the country they fall in', async () => {
      const component = build().componentInstance;
      validForm(component);
      component.form.patchValue({ locationName: 'Aoyama Market' });
      component.locationCoords.set({ lat: 35.66, lng: 139.71 });

      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.location).toEqual({
        name: 'Aoyama Market', lat: 35.66, lng: 139.71, country: 'JP',
      });
    });

    it('omits the country when the coordinates cannot be placed', async () => {
      const component = build().componentInstance;
      validForm(component);
      component.form.patchValue({ locationName: 'Somewhere at sea' });
      component.locationCoords.set({ lat: 0, lng: -140 });

      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.location).toEqual({ name: 'Somewhere at sea', lat: 0, lng: -140 });
    });

    it('omits the location entirely when the name is blank', async () => {
      const component = build().componentInstance;
      validForm(component);
      component.locationCoords.set({ lat: 35.66, lng: 139.71 });

      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect('location' in dto).toBeFalse();
    });

    it('clears a stored location when the name is emptied in edit mode', async () => {
      const txn = createTransaction({
        id: 'e1',
        location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 },
      });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      validForm(component);
      component.form.patchValue({ locationName: '' });

      await component.onSubmit();

      const dto = transactionService.updateTransaction.calls.mostRecent().args[1];
      expect('location' in dto).toBeTrue();
      expect(dto.location).toBeUndefined();
    });

    describe('the country a scan concluded', () => {
      const scan = (component: TransactionFormComponent) =>
        (component as unknown as { scanReceipt: (f: File) => Promise<void> })
          .scanReceipt(receiptFile());

      it('stores the scanned country when the receipt printed no address', async () => {
        strategy.processReceipt.and.resolveTo(scanResult({ receiptCountry: 'KR' }));
        const component = build().componentInstance;
        await scan(component);
        validForm(component);
        component.form.patchValue({ locationName: '' });

        await component.onSubmit();

        const dto = transactionService.addTransaction.calls.mostRecent().args[0];
        expect(dto.location).toEqual({ country: 'KR' });
      });

      it('keeps the printed address and its country together', async () => {
        strategy.processReceipt.and.resolveTo(scanResult({
          receiptCountry: 'KR',
          location: { name: 'Myeongdong', country: 'KR' },
        }));
        const component = build().componentInstance;
        await scan(component);
        validForm(component);

        await component.onSubmit();

        const dto = transactionService.addTransaction.calls.mostRecent().args[0];
        expect(dto.location).toEqual({ name: 'Myeongdong', country: 'KR' });
      });

      it('does not attach the paper country to a place the user typed instead', async () => {
        strategy.processReceipt.and.resolveTo(scanResult({
          receiptCountry: 'KR',
          location: { name: 'Myeongdong', country: 'KR' },
        }));
        const component = build().componentInstance;
        await scan(component);
        validForm(component);
        component.form.patchValue({ locationName: "Mum's place" });

        await component.onSubmit();

        const dto = transactionService.addTransaction.calls.mostRecent().args[0];
        expect(dto.location).toEqual({ name: "Mum's place" });
      });

      it('lets an attached coordinate overrule the scanned country', async () => {
        strategy.processReceipt.and.resolveTo(scanResult({ receiptCountry: 'KR' }));
        const component = build().componentInstance;
        await scan(component);
        validForm(component);
        component.form.patchValue({ locationName: 'Aoyama Market' });
        component.locationCoords.set({ lat: 35.66, lng: 139.71 });

        await component.onSubmit();

        const dto = transactionService.addTransaction.calls.mostRecent().args[0];
        expect(dto.location).toEqual({
          name: 'Aoyama Market', lat: 35.66, lng: 139.71, country: 'JP',
        });
      });

      it('drops the scanned country when a new scan replaces it', async () => {
        strategy.processReceipt.and.resolveTo(scanResult({ receiptCountry: 'KR' }));
        const component = build().componentInstance;
        await scan(component);

        strategy.processReceipt.and.resolveTo(scanResult({}));
        await scan(component);
        validForm(component);
        component.form.patchValue({ locationName: '' });

        await component.onSubmit();

        const dto = transactionService.addTransaction.calls.mostRecent().args[0];
        expect('location' in dto).toBeFalse();
      });

      it('stores no country when the scan concluded none', async () => {
        strategy.processReceipt.and.resolveTo(scanResult({}));
        const component = build().componentInstance;
        await scan(component);
        validForm(component);
        component.form.patchValue({ locationName: '' });

        await component.onSubmit();

        const dto = transactionService.addTransaction.calls.mostRecent().args[0];
        expect('location' in dto).toBeFalse();
      });

      it('still clears a stored location in edit mode when nothing was scanned', async () => {
        const txn = createTransaction({
          id: 'e1',
          location: { name: 'Aoyama Market', country: 'JP' },
        });
        const component = build({ mode: 'edit', transaction: txn }).componentInstance;
        validForm(component);
        component.form.patchValue({ locationName: '' });

        await component.onSubmit();

        const dto = transactionService.updateTransaction.calls.mostRecent().args[1];
        expect('location' in dto).toBeTrue();
        expect(dto.location).toBeUndefined();
      });
    });

    it('updates an existing transaction in edit mode', async () => {
      const txn = createTransaction({ id: 'e1' });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      validForm(component);
      await component.onSubmit();
      expect(transactionService.updateTransaction).toHaveBeenCalledWith('e1', jasmine.any(Object), jasmine.any(Object));
    });

    describe('saying what was saved', () => {
      /** The one notice with an action the form raised, as the double handed it back. */
      const raised = (): FakeNotice => notifications.withAction.calls.mostRecent().returnValue as FakeNotice;

      it('an add that closes the form raises one notice, Added with the quoted name, and no plain success', async () => {
        translation.t.and.callFake(echoTranslation);
        const component = build().componentInstance;
        validForm(component);

        await component.onSubmit();

        expect(notifications.withAction).toHaveBeenCalledOnceWith(
          echoTranslation('transactions.added', { description: 'Lunch' }),
          'common.view',
          jasmine.objectContaining({ durationMs: NOTIFICATION_DURATION_MS.success })
        );
        expect(notifications.success).not.toHaveBeenCalled();
        expect(dialogRef.close).toHaveBeenCalledBefore(notifications.withAction);
      });

      it('an edit raises Saved with the name as it now reads', async () => {
        translation.t.and.callFake(echoTranslation);
        const txn = createTransaction({ id: 'e1', description: 'Dinner' });
        const component = build({ mode: 'edit', transaction: txn }).componentInstance;
        validForm(component);

        await component.onSubmit();

        expect(notifications.withAction).toHaveBeenCalledOnceWith(
          echoTranslation('transactions.saved', { description: 'Lunch' }),
          'common.view',
          jasmine.objectContaining({ durationMs: NOTIFICATION_DURATION_MS.success })
        );
      });

      for (const locale of ['en', 'ja', 'tc'] as const) {
        const words = {
          en: {
            added: 'Added Lunch', saved: 'Saved Lunch', view: 'View',
            addedAloud: 'Added Lunch. View opens it.', savedAloud: 'Saved Lunch. View opens it.',
          },
          ja: {
            added: 'Lunchを追加しました。', saved: 'Lunchを保存しました。', view: '表示',
            addedAloud: 'Lunchを追加しました。「表示」で開けます。', savedAloud: 'Lunchを保存しました。「表示」で開けます。',
          },
          tc: {
            added: '已新增「Lunch」。', saved: '已儲存「Lunch」。', view: '查看',
            addedAloud: '已新增「Lunch」。按「查看」即可開啟。', savedAloud: '已儲存「Lunch」。按「查看」即可開啟。',
          },
        }[locale];

        it(`reads an add's notice and its action from the catalog, the name in the reader's own marks, in ${locale}`, async () => {
          const t = catalogTranslator(locale, { strict: true });
          translation.t.and.callFake(t);
          const component = build().componentInstance;
          validForm(component);

          await component.onSubmit();

          expect(notifications.withAction.calls.allArgs().map(([message, action]) => [message, action]))
            .toEqual([[words.added, words.view]]);
          expect(words.added).toBe(t('transactions.added', { description: quotedTransactionName('Lunch', t) }));
        });

        it(`reads an edit's notice and its action from the catalog, in ${locale}`, async () => {
          translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
          const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
          validForm(component);

          await component.onSubmit();

          expect(notifications.withAction.calls.allArgs().map(([message, action]) => [message, action]))
            .toEqual([[words.saved, words.view]]);
        });

        it(`says an add's action aloud after the words shown, which stay as they were, in ${locale}`, async () => {
          translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
          const component = build().componentInstance;
          validForm(component);

          await component.onSubmit();

          const [message, action, options] = notifications.withAction.calls.mostRecent().args;
          expect([message, action]).withContext('the words and the action shown').toEqual([words.added, words.view]);
          expect(options?.announcement).withContext('what a screen reader hears').toBe(words.addedAloud);
          expect(options?.announcement).withContext('the action, named as its button names it').toContain(words.view);
        });

        it(`says an edit's action aloud after the words shown, which stay as they were, in ${locale}`, async () => {
          translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
          const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
          validForm(component);

          await component.onSubmit();

          const [message, action, options] = notifications.withAction.calls.mostRecent().args;
          expect([message, action]).withContext('the words and the action shown').toEqual([words.saved, words.view]);
          expect(options?.announcement).withContext('what a screen reader hears').toBe(words.savedAloud);
        });

        it(`names an untitled transaction by the catalog's words, bare, in ${locale}`, async () => {
          const t = catalogTranslator(locale, { strict: true });
          translation.t.and.callFake(t);
          const component = build().componentInstance;
          validForm(component);
          component.form.get('description')?.clearValidators();
          component.form.patchValue({ description: '   ' });
          component.form.get('description')?.updateValueAndValidity();

          await component.onSubmit();

          expect(notifications.withAction.calls.mostRecent().args[0])
            .toBe(t('transactions.added', { description: t('transactions.untitledRow') }));
        });
      }

      it("View goes to the transactions page's landing for the row an add wrote", async () => {
        const component = build().componentInstance;
        validForm(component);
        await component.onSubmit();
        expect(router.navigate).not.toHaveBeenCalled();

        raised().press();

        expect(router.navigate).toHaveBeenCalledOnceWith(['/transactions'], { queryParams: { tx: 'new-id' } });
      });

      it("View goes to a split purchase's first row", async () => {
        const component = build().componentInstance;
        validForm(component);
        component.splitParts.set([{ categoryId: 'salary', amount: 5 }]);
        await component.onSubmit();

        raised().press();

        expect(router.navigate).toHaveBeenCalledOnceWith(['/transactions'], { queryParams: { tx: 'new-id' } });
      });

      it('View goes to the row an edit saved', async () => {
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
        validForm(component);
        await component.onSubmit();

        raised().press();

        expect(router.navigate).toHaveBeenCalledOnceWith(['/transactions'], { queryParams: { tx: 'e1' } });
      });

      for (const url of ['/transactions', '/transactions?showAll=true', '/transactions?date=2026-12-01#top']) {
        it(`View pressed on ${url} replaces the entry and keeps its query`, async () => {
          const component = build().componentInstance;
          validForm(component);
          await component.onSubmit();
          (router as { url: string }).url = url;

          raised().press();

          expect(router.navigate).toHaveBeenCalledOnceWith(['/transactions'], {
            queryParams: { tx: 'new-id' },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          });
        });
      }

      for (const url of ['/dashboard', '/transactions/import', '/reports?from=/transactions']) {
        it(`View pressed on ${url} adds an entry and merges nothing`, async () => {
          (router as { url: string }).url = url;
          const component = build().componentInstance;
          validForm(component);
          await component.onSubmit();

          raised().press();

          expect(router.navigate).toHaveBeenCalledOnceWith(['/transactions'], { queryParams: { tx: 'new-id' } });
        });
      }

      it('View reads where the router stands when it is pressed, not when the save was said', async () => {
        (router as { url: string }).url = '/transactions';
        const component = build().componentInstance;
        validForm(component);
        await component.onSubmit();
        (router as { url: string }).url = '/budgets';

        raised().press();

        expect(router.navigate).toHaveBeenCalledOnceWith(['/transactions'], { queryParams: { tx: 'new-id' } });
      });

      it('a failed save raises no notice of a save', async () => {
        transactionService.addTransaction.and.rejectWith(new Error('permission-denied'));
        spyOn(console, 'error');
        const component = build().componentInstance;
        validForm(component);

        await component.onSubmit();

        expect(notifications.withAction).not.toHaveBeenCalled();
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.error).toHaveBeenCalledOnceWith('transactions.saveFailed');
      });

      it('a refused share, which leaves the form open, raises no notice of a save', async () => {
        const joined = Timestamp.fromMillis(1_000);
        householdIndex.push(
          { id: 'h1', name: 'Home', role: 'owner', since: joined, joinedAt: joined },
          { id: 'h2', name: 'Office', role: 'member', since: joined, joinedAt: joined }
        );
        ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
        const txn = createTransaction({ id: 'tx-1', sharedWith: ['households/h1'] });
        const component = build({ mode: 'edit', transaction: txn }).componentInstance;
        await shareTargetsListed(component);
        component.shareSelection.set(['h2']);

        await component.onSubmit();

        expect(dialogRef.close).not.toHaveBeenCalled();
        expect(notifications.withAction).not.toHaveBeenCalled();
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('Cancel raises no notice of a save', () => {
        const component = build().componentInstance;
        validForm(component);

        component.onCancel();

        expect(notifications.withAction).not.toHaveBeenCalled();
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('a save that lands after Cancel closed the waiting form raises nothing more', async () => {
        isOnline.set(false);
        let land!: (id: string) => void;
        transactionService.addTransaction.and.callFake((_dto, options) => {
          options?.onIssued?.();
          return new Promise<string>(resolve => (land = resolve));
        });
        const fixture = build();
        const component = fixture.componentInstance;
        validForm(component);
        const saving = component.onSubmit();
        await until(() => !!land);
        TestBed.tick();

        component.onCancel();
        land('new-id');
        await saving;

        expect(notifications.info).toHaveBeenCalledOnceWith('transactions.savedWhenOnline');
        expect(notifications.withAction).not.toHaveBeenCalled();
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('a save that lands with the waiting form still open says what was saved', async () => {
        isOnline.set(false);
        let land!: (id: string) => void;
        transactionService.addTransaction.and.callFake((_dto, options) => {
          options?.onIssued?.();
          return new Promise<string>(resolve => (land = resolve));
        });
        const component = build().componentInstance;
        validForm(component);
        const saving = component.onSubmit();
        await until(() => !!land);

        land('new-id');
        await saving;

        expect(notifications.withAction).toHaveBeenCalledTimes(1);
        expect(dialogRef.close).toHaveBeenCalledOnceWith(true);
      });

      it('a save still out when the form hands off to the long-receipt capture raises nothing', async () => {
        let land!: (id: string) => void;
        transactionService.addTransaction.and.callFake(() => new Promise<string>(resolve => (land = resolve)));
        const component = build().componentInstance;
        validForm(component);
        const saving = component.onSubmit();
        await until(() => !!land);

        component.openLongReceiptCapture();
        land('new-id');
        await saving;

        expect(notifications.withAction).not.toHaveBeenCalled();
      });
    });

    it('swallows save errors', async () => {
      transactionService.addTransaction.and.rejectWith(new Error('fail'));
      const component = build().componentInstance;
      validForm(component);
      await component.onSubmit();
      expect(component.isSubmitting()).toBeFalse();
    });

    it('opens the quota dialog when saving rejects with the image limit error', async () => {
      transactionService.addTransaction.and.rejectWith(new Error(RECEIPT_IMAGE_LIMIT_ERROR));
      const component = build().componentInstance;
      validForm(component);
      await component.onSubmit();
      expect(dialog.open).toHaveBeenCalledWith(ReceiptLimitDialogComponent, jasmine.any(Object));
      expect(dialogRef.close).not.toHaveBeenCalled();
    });

    describe('shared with households', () => {
      const joined = Timestamp.fromMillis(1_000);
      const HOME = { id: 'h1', name: 'Home', role: 'owner', since: joined, joinedAt: joined };
      const OFFICE = { id: 'h2', name: 'Office', role: 'member', since: joined, joinedAt: Timestamp.fromMillis(2_000) };
      const ENDED = { id: 'h3', name: 'Old flat', role: 'member', since: joined, joinedAt: joined, endedAt: joined };
      const parts = [{ categoryId: 'food', amount: 5 }];

      function sharedRow(sharedWith: string[]): Transaction {
        return createTransaction({
          id: 'tx-1', type: 'expense', amount: 20, categoryId: 'food', description: 'Dinner', sharedWith,
          date: Timestamp.fromDate(new Date(2026, 0, 2)),
        });
      }

      beforeEach(() => {
        householdIndex = [HOME, OFFICE, ENDED];
      });

      it("offers the account's live households, earliest joined first", async () => {
        const component = build().componentInstance;
        await shareTargetsListed(component);

        expect(component.shareTargets()).toEqual([
          { householdId: 'h1', name: 'Home' },
          { householdId: 'h2', name: 'Office' },
        ]);
      });

      it('starts a new entry private', async () => {
        const component = build().componentInstance;
        await shareTargetsListed(component);
        expect(component.shareTargets().length).withContext('both households are offered').toBe(2);
        expect(component.shareSelection()).withContext('none chosen to begin with').toEqual([]);
        validForm(component);

        await component.onSubmit();

        expect(component.shareSelection()).toEqual([]);
        expect('sharedWith' in transactionService.addTransaction.calls.mostRecent().args[0]).toBeFalse();
      });

      it('writes a new entry with the chosen households, and asks the sharing code for nothing more', async () => {
        const component = build().componentInstance;
        await shareTargetsListed(component);
        validForm(component);
        component.shareSelection.set(['h2', 'h1']);

        await component.onSubmit();

        expect(transactionService.addTransaction).toHaveBeenCalledWith(
          jasmine.objectContaining({ sharedWith: ['households/h1', 'households/h2'] }),
          { onIssued: jasmine.any(Function) }
        );
        expect(ledger.share).not.toHaveBeenCalled();
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('shares every part of a new split, through the purchase the parts are taken off', async () => {
        const component = build().componentInstance;
        await shareTargetsListed(component);
        validForm(component);
        component.splitParts.set(parts);
        component.shareSelection.set(['h2']);

        await component.onSubmit();

        expect(transactionService.addSplitTransaction).toHaveBeenCalledWith(
          jasmine.objectContaining({ sharedWith: ['households/h2'] }),
          parts
        );
      });

      it('starts an edit from the households the row is shared with', () => {
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h2']) }).componentInstance;

        expect(component.shareSelection()).toEqual(['h2']);
      });

      it('sends an edit without shares, unsharing before it and sharing after it exactly the difference', async () => {
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        component.shareSelection.set(['h2']);

        await component.onSubmit();

        const dto = transactionService.updateTransaction.calls.mostRecent().args[1];
        expect('sharedWith' in dto).withContext('updateTransaction refuses shares').toBeFalse();
        expect(ledger.share).toHaveBeenCalledOnceWith(['tx-1'], 'h2');
        expect(ledger.unshare).toHaveBeenCalledOnceWith(['tx-1'], 'h1');
        expect(ledger.unshare)
          .withContext('a household taken off never receives the edited text')
          .toHaveBeenCalledBefore(transactionService.updateTransaction);
        expect(transactionService.updateTransaction).toHaveBeenCalledBefore(ledger.share);
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('stops the save when a household could not be taken off, so it never sees the edit', async () => {
        ledger.unshare.and.rejectWith(new Error('unavailable'));
        spyOn(console, 'warn');
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        component.form.patchValue({ description: 'Surprise gift' });
        component.shareSelection.set(['h2']);

        await component.onSubmit();

        expect(transactionService.updateTransaction).not.toHaveBeenCalled();
        expect(ledger.share).not.toHaveBeenCalled();
        expect(notifications.error).toHaveBeenCalledOnceWith('transactions.share.failed');
        expect(dialogRef.close).not.toHaveBeenCalled();
        expect(component.isSubmitting()).toBeFalse();
        expect(component.form.get('description')?.value).withContext('the edit is still in the form').toBe('Surprise gift');
      });

      it('does not take a household off again when the edit after it is saved a second time', async () => {
        transactionService.updateTransaction.and.rejectWith(new Error(GOAL_LINK_INVALID));
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        component.shareSelection.set(['h2']);
        await component.onSubmit();
        expect(ledger.unshare).toHaveBeenCalledOnceWith(['tx-1'], 'h1');
        expect(ledger.share).withContext('a failed save adds no share').not.toHaveBeenCalled();
        ledger.unshare.calls.reset();
        transactionService.updateTransaction.and.resolveTo(undefined);

        await component.onSubmit();

        expect(ledger.unshare).withContext('h1 was taken off the first time').not.toHaveBeenCalled();
        expect(ledger.share).toHaveBeenCalledOnceWith(['tx-1'], 'h2');
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('asks the sharing code for nothing when the shares did not change', async () => {
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);

        await component.onSubmit();

        expect(ledger.share).not.toHaveBeenCalled();
        expect(ledger.unshare).not.toHaveBeenCalled();
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('leaves alone a key the row holds for a membership that has ended', async () => {
        const component = build({
          mode: 'edit', transaction: sharedRow(['households/h1', 'households/h3']),
        }).componentInstance;
        await shareTargetsListed(component);

        await component.onSubmit();

        expect(ledger.unshare).not.toHaveBeenCalled();
      });

      it('shares the edited row before splitting it, so every part is shared as the purchase is', async () => {
        const component = build({ mode: 'edit', transaction: sharedRow([]) }).componentInstance;
        await shareTargetsListed(component);
        component.splitParts.set(parts);
        component.shareSelection.set(['h1']);

        await component.onSubmit();

        expect(transactionService.updateTransaction).toHaveBeenCalledBefore(ledger.share);
        expect(ledger.share).toHaveBeenCalledBefore(transactionService.splitTransaction);
        expect(transactionService.splitTransaction).toHaveBeenCalledWith('tx-1', parts);
      });

      it('shows a refused share and keeps the saved edit open to correct', async () => {
        ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        component.form.patchValue({ description: 'Late dinner' });
        component.shareSelection.set(['h2']);

        await component.onSubmit();

        expect(transactionService.updateTransaction).toHaveBeenCalledWith(
          'tx-1', jasmine.objectContaining({ description: 'Late dinner' }), jasmine.any(Object)
        );
        expect(notifications.error).toHaveBeenCalledOnceWith('transactions.share.notMember');
        expect(translation.t).toHaveBeenCalledWith('transactions.share.notMember', { name: 'Office' });
        expect(dialogRef.close).not.toHaveBeenCalled();
        expect(component.isSubmitting()).toBeFalse();
        expect(component.form.get('description')?.value).withContext('the edit is still in the form').toBe('Late dinner');
      });

      it('does not send again what already landed when the edit is saved a second time', async () => {
        ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        component.shareSelection.set(['h2']);
        await component.onSubmit();
        ledger.share.calls.reset();
        ledger.unshare.calls.reset();
        ledger.share.and.resolveTo(undefined);

        await component.onSubmit();

        expect(ledger.unshare).withContext('h1 was unshared the first time').not.toHaveBeenCalled();
        expect(ledger.share).toHaveBeenCalledOnceWith(['tx-1'], 'h2');
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('sends a photo that went with the saved edit only once, and still sends one queued after it', async () => {
        ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        const landed = new File(['a'], 'landed.jpg', { type: 'image/jpeg' });
        component.pendingReceipts.set([{ file: landed, preview: 'data:image/jpeg;base64,a' }]);
        component.shareSelection.set(['h2']);

        await component.onSubmit();

        expect(transactionService.updateTransaction.calls.mostRecent().args[1].receiptFiles).toEqual([landed]);
        expect(component.pendingReceipts()).withContext('the photo went with the edit').toEqual([]);

        const later = new File(['b'], 'later.jpg', { type: 'image/jpeg' });
        component.pendingReceipts.set([{ file: later, preview: 'data:image/jpeg;base64,b' }]);
        ledger.share.and.resolveTo(undefined);
        await component.onSubmit();

        expect(transactionService.updateTransaction.calls.mostRecent().args[1].receiptFiles).toEqual([later]);
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('counts the photos a saved edit took against the cap, so a second save cannot queue past it', async () => {
        ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        component.pendingReceipts.set(Array.from({ length: MAX_RECEIPTS_PER_TRANSACTION }, (_, i) => ({
          file: new File([`${i}`], `r${i}.jpg`, { type: 'image/jpeg' }),
          preview: `data:image/jpeg;base64,${i}`,
        })));
        component.shareSelection.set(['h2']);

        await component.onSubmit();

        expect(component.pendingReceipts()).toEqual([]);
        expect(component.canQueueMore()).withContext('the row holds the cap now').toBeFalse();
      });

      it('offline, queues the unshare before the edit and the share right behind it, without waiting for the server', async () => {
        const order: string[] = [];
        transactionService.updateTransaction.and.callFake((_id, _dto, options) => {
          order.push('edit issued');
          options?.onIssued?.();
          return new Promise<void>(() => undefined);
        });
        ledger.unshare.and.callFake(async () => {
          order.push('unshare');
        });
        ledger.share.and.callFake(async () => {
          order.push('share');
        });
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        isOnline.set(false);
        component.shareSelection.set(['h2']);

        void component.onSubmit();
        await until(() => order.length === 3);

        expect(ledger.share).toHaveBeenCalledOnceWith(['tx-1'], 'h2');
        expect(ledger.unshare).toHaveBeenCalledOnceWith(['tx-1'], 'h1');
        expect(order).withContext(
          'the queue withdraws the row from h1 before it carries the edit, and shares into h2 only after it'
        ).toEqual(['unshare', 'edit issued', 'share']);
        expect(dialogRef.close).withContext('the edit itself is still on its way').not.toHaveBeenCalled();
      });

      it('offline, adds no share when the edit is refused before it is queued', async () => {
        transactionService.updateTransaction.and.rejectWith(new Error(GOAL_LINK_INVALID));
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        isOnline.set(false);
        component.shareSelection.set(['h2']);

        await component.onSubmit();

        expect(ledger.share).not.toHaveBeenCalled();
        expect(ledger.unshare)
          .withContext('the household taken off goes before the edit, whatever becomes of it')
          .toHaveBeenCalledOnceWith(['tx-1'], 'h1');
        expect(notifications.error).toHaveBeenCalledWith('transactions.goalLinkInvalid');
        expect(dialogRef.close).not.toHaveBeenCalled();
      });

      it('offline, keeps the form open to correct a share refused while the edit was on its way', async () => {
        let acknowledge!: () => void;
        transactionService.updateTransaction.and.callFake((_id, _dto, options) => {
          options?.onIssued?.();
          return new Promise<void>(resolve => {
            acknowledge = resolve;
          });
        });
        ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
        const component = build({ mode: 'edit', transaction: sharedRow([]) }).componentInstance;
        await shareTargetsListed(component);
        isOnline.set(false);
        component.shareSelection.set(['h2']);

        const saving = component.onSubmit();
        await until(() => ledger.share.calls.count() > 0);
        acknowledge();
        await saving;

        expect(notifications.error).toHaveBeenCalledOnceWith('transactions.share.notMember');
        expect(dialogRef.close).not.toHaveBeenCalled();
      });

      it('online, takes a household off before the edit and shares only once the server has the edit', async () => {
        let acknowledge!: () => void;
        transactionService.updateTransaction.and.callFake((_id, _dto, options) => {
          options?.onIssued?.();
          return new Promise<void>(resolve => {
            acknowledge = resolve;
          });
        });
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        component.shareSelection.set(['h2']);

        const saving = component.onSubmit();
        await until(() => transactionService.updateTransaction.calls.count() > 0);
        expect(ledger.unshare).toHaveBeenCalledOnceWith(['tx-1'], 'h1');
        expect(ledger.unshare).toHaveBeenCalledBefore(transactionService.updateTransaction);
        await new Promise(resolve => setTimeout(resolve, 20));
        expect(ledger.share).withContext('a failed save adds no share').not.toHaveBeenCalled();

        acknowledge();
        await saving;

        expect(ledger.unshare).toHaveBeenCalledTimes(1);
        expect(ledger.share).toHaveBeenCalledOnceWith(['tx-1'], 'h2');
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('does not split a row whose shares could not be changed', async () => {
        ledger.share.and.rejectWith(new Error('unavailable'));
        spyOn(console, 'warn');
        const component = build({ mode: 'edit', transaction: sharedRow([]) }).componentInstance;
        await shareTargetsListed(component);
        component.splitParts.set(parts);
        component.shareSelection.set(['h1']);

        await component.onSubmit();

        expect(notifications.error).toHaveBeenCalledOnceWith('transactions.share.failed');
        expect(transactionService.splitTransaction).not.toHaveBeenCalled();
      });

      it('knows when an unshare made offline reaches the household only on reconnect', async () => {
        const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
        await shareTargetsListed(component);
        isOnline.set(false);
        expect(component.offlineUnshare()).withContext('nothing unshared yet').toBeFalse();

        component.shareSelection.set([]);
        expect(component.offlineUnshare()).toBeTrue();

        isOnline.set(true);
        expect(component.offlineUnshare()).withContext('online, the unshare lands at once').toBeFalse();
      });

      describe('household_action', () => {
        it('reports one share for a new entry written into two households', async () => {
          const component = build().componentInstance;
          await shareTargetsListed(component);
          validForm(component);
          component.shareSelection.set(['h1', 'h2']);

          await component.onSubmit();

          expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'share' });
        });

        it('reports nothing for a new private entry', async () => {
          const component = build().componentInstance;
          await shareTargetsListed(component);
          validForm(component);

          await component.onSubmit();

          expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
        });

        it('reports nothing when a shared new entry is not saved', async () => {
          transactionService.addTransaction.and.rejectWith(new Error('permission-denied'));
          const component = build().componentInstance;
          await shareTargetsListed(component);
          validForm(component);
          component.shareSelection.set(['h1']);

          await component.onSubmit();

          expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
        });

        it('reports one share and one unshare for an edit that moved the row between households', async () => {
          const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
          await shareTargetsListed(component);
          component.shareSelection.set(['h2']);

          await component.onSubmit();

          expect(analytics.trackHouseholdAction.calls.allArgs()).toEqual([[{ action: 'unshare' }], [{ action: 'share' }]]);
        });

        it('reports one share for an edit that shared the row into two households', async () => {
          const component = build({ mode: 'edit', transaction: sharedRow([]) }).componentInstance;
          await shareTargetsListed(component);
          component.shareSelection.set(['h1', 'h2']);

          await component.onSubmit();

          expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'share' });
        });

        it('reports nothing when an edit leaves the shares as they were', async () => {
          const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
          await shareTargetsListed(component);

          await component.onSubmit();

          expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
        });

        it('reports no share that was refused, only the unshare that went through', async () => {
          ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
          const component = build({ mode: 'edit', transaction: sharedRow(['households/h1']) }).componentInstance;
          await shareTargetsListed(component);
          component.shareSelection.set(['h2']);

          await component.onSubmit();

          expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'unshare' });
        });

        it('reports nothing when the only change fails', async () => {
          ledger.share.and.rejectWith(new Error('unavailable'));
          spyOn(console, 'warn');
          const component = build({ mode: 'edit', transaction: sharedRow([]) }).componentInstance;
          await shareTargetsListed(component);
          component.shareSelection.set(['h1']);

          await component.onSubmit();

          expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
        });
      });
    });

    describe('a write that landed while its budget step failed', () => {
      const parts = [{ categoryId: 'cat-home', amount: 5 }];
      const budgetStep = new Error('budget recompute failed');
      const landed = (id: string): SaveLandedError => new SaveLandedError(id, { cause: budgetStep });
      const raised = (): FakeNotice => notifications.withAction.calls.mostRecent().returnValue as FakeNotice;
      const LONGER = NOTIFICATION_DURATION_MS.success + NOTICE_MS_PER_EXTRA_SENTENCE;

      beforeEach(() => {
        translation.t.and.callFake(echoTranslation);
        spyOn(console, 'warn');
        spyOn(console, 'error');
      });

      function expectSaidSaved(key: 'transactions.added' | 'transactions.saved'): void {
        const shown = `${echoTranslation(key, { description: 'Lunch' })}. transactions.budgetsNotUpdated`;
        expect(notifications.withAction.calls.allArgs().map(([message, action, options]) => [message, action, options?.durationMs]))
          .withContext('the one notice: what was saved, then what was not brought up to date, on screen a sentence longer')
          .toEqual([[shown, 'common.view', LONGER]]);
        expect(notifications.withAction.calls.mostRecent().args[2]?.announcement)
          .withContext('what a screen reader hears')
          .toBe(`${shown}. ${echoTranslation('transactions.savedActionOpens', { action: 'common.view' })}`);
        expect(notifications.error).withContext('error notices').not.toHaveBeenCalled();
        expect(dialogRef.close).toHaveBeenCalledOnceWith(true);
      }

      it('closes on an added expense as saved, says its budgets were not updated, and leaves no form to save it twice from', async () => {
        transactionService.addTransaction.and.rejectWith(landed('landed-1'));
        const component = build().componentInstance;
        validForm(component);

        await component.onSubmit();

        expectSaidSaved('transactions.added');
        expect(transactionService.addTransaction).toHaveBeenCalledTimes(1);
        expect(analytics.trackTransactionAdd).withContext('the add, reported as any add is').toHaveBeenCalledTimes(1);
        expect(component.isSubmitting()).toBeFalse();
        raised().press();
        expect(router.navigate).toHaveBeenCalledOnceWith(['/transactions'], { queryParams: { tx: 'landed-1' } });
      });

      it('closes on a split purchase added as saved, View going to its first row', async () => {
        transactionService.addSplitTransaction.and.rejectWith(landed('first-1'));
        const component = build().componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expectSaidSaved('transactions.added');
        raised().press();
        expect(router.navigate).toHaveBeenCalledOnceWith(['/transactions'], { queryParams: { tx: 'first-1' } });
      });

      it('closes on an edit as saved, and goes on to split the stored row', async () => {
        transactionService.updateTransaction.and.rejectWith(landed('e1'));
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(transactionService.splitTransaction).toHaveBeenCalledOnceWith('e1', parts);
        expectSaidSaved('transactions.saved');
      });

      it('says nothing of budgets when the split that followed recalculated the one category the edit owed', async () => {
        transactionService.updateTransaction.and.rejectWith(landed('e1'));
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1', categoryId: 'food' }) }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(transactionService.splitTransaction).toHaveBeenCalledOnceWith('e1', parts);
        expect(notifications.withAction.calls.allArgs().map(([message, action, options]) => [message, action, options?.durationMs]))
          .withContext('the one notice: what was saved, and no more')
          .toEqual([[echoTranslation('transactions.saved', { description: 'Lunch' }), 'common.view', NOTIFICATION_DURATION_MS.success]]);
        expect(dialogRef.close).toHaveBeenCalledOnceWith(true);
      });

      it('still says the budgets were not updated when the edit moved the row to another category, whose old budgets no split recalculates', async () => {
        transactionService.updateTransaction.and.rejectWith(landed('e1'));
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1', categoryId: 'travel' }) }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expectSaidSaved('transactions.saved');
      });

      it('still says so when an earlier save had moved the row and this one moves it back: the stored category, not the one the form opened on, is what the edit left', async () => {
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1', categoryId: 'food' }) }).componentInstance;
        validForm(component);
        component.form.patchValue({ categoryId: 'travel' });
        component.splitParts.set(parts);
        transactionService.splitTransaction.and.rejectWith(new Error('unavailable'));
        await component.onSubmit();
        expect(dialogRef.close).withContext('the form, left open for the split that failed').not.toHaveBeenCalled();
        notifications.error.calls.reset();

        component.form.patchValue({ categoryId: 'food' });
        transactionService.updateTransaction.and.rejectWith(landed('e1'));
        transactionService.splitTransaction.and.resolveTo([]);
        await component.onSubmit();

        expectSaidSaved('transactions.saved');
      });

      it('still says so when the edit made the row income, which a split recalculates no budget for', async () => {
        transactionService.updateTransaction.and.rejectWith(landed('e1'));
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1', categoryId: 'food' }) }).componentInstance;
        validForm(component);
        component.form.patchValue({ type: 'income', categoryId: 'food' });
        component.splitParts.set(parts);

        await component.onSubmit();

        expectSaidSaved('transactions.saved');
      });

      it('closes on an edit as saved when the split after it landed and only its budget step failed', async () => {
        transactionService.splitTransaction.and.rejectWith(landed('e1'));
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expectSaidSaved('transactions.saved');
      });

      it('names the split, not the save, when the split fails for another reason after the edit landed', async () => {
        transactionService.splitTransaction.and.rejectWith(new Error('unavailable'));
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(transactionService.updateTransaction).toHaveBeenCalledTimes(1);
        expect(notifications.error.calls.allArgs()).withContext('error notices').toEqual([['transactions.splitFailed']]);
        expect(console.error).toHaveBeenCalled();
        expect(dialogRef.close).withContext('the form, left open for the split').not.toHaveBeenCalled();
      });

      it('still names the save when the write itself is refused', async () => {
        transactionService.updateTransaction.and.rejectWith(new Error('permission-denied'));
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(notifications.error.calls.allArgs()).toEqual([['transactions.saveFailed']]);
        expect(transactionService.splitTransaction).not.toHaveBeenCalled();
        expect(dialogRef.close).not.toHaveBeenCalled();
      });

      for (const [locale, shown] of [
        ['en', 'Added Lunch. Its budgets could not be updated.'],
        ['ja', 'Lunchを追加しました。予算の金額は更新できませんでした。'],
        ['tc', '已新增「Lunch」。預算金額未能更新。'],
      ] as const) {
        it(`says both sentences in ${locale}`, async () => {
          translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
          transactionService.addTransaction.and.rejectWith(landed('landed-1'));
          const component = build().componentInstance;
          validForm(component);

          await component.onSubmit();

          expect(notifications.withAction.calls.mostRecent().args[0]).toBe(shown);
        });
      }
    });

    describe('with split parts', () => {
      const parts = [{ categoryId: 'cat-home', amount: 5 }];

      it('writes the purchase and its parts through the split seam', async () => {
        const component = build().componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(transactionService.addSplitTransaction).toHaveBeenCalledWith(
          jasmine.objectContaining({ amount: 15.5, categoryId: 'food' }),
          parts
        );
        expect(transactionService.addTransaction).not.toHaveBeenCalled();
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('still reports one transaction_add', async () => {
        const component = build().componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(analytics.trackTransactionAdd).toHaveBeenCalledTimes(1);
      });

      it('saves the edit first, then takes the stored row apart', async () => {
        const calls: string[] = [];
        transactionService.updateTransaction.and.callFake(async () => { calls.push('update'); });
        transactionService.splitTransaction.and.callFake(async () => { calls.push('split'); return []; });
        const txn = createTransaction({ id: 'e1' });
        const component = build({ mode: 'edit', transaction: txn }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(calls).toEqual(['update', 'split']);
        expect(transactionService.splitTransaction).toHaveBeenCalledWith('e1', parts);
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('keeps the dialog open when the split fails after the edit landed', async () => {
        transactionService.splitTransaction.and.rejectWith(new Error(SPLIT_REFUSED));
        const txn = createTransaction({ id: 'e1' });
        const component = build({ mode: 'edit', transaction: txn }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(transactionService.updateTransaction).toHaveBeenCalled();
        expect(notifications.error).toHaveBeenCalledWith('transactions.splitFailed');
        expect(dialogRef.close).not.toHaveBeenCalled();
      });

      it('sends a photo that went with the saved edit only once when the edit is saved again after a refused split', async () => {
        transactionService.splitTransaction.and.rejectWith(new Error(SPLIT_REFUSED));
        const txn = createTransaction({ id: 'e1' });
        const component = build({ mode: 'edit', transaction: txn }).componentInstance;
        validForm(component);
        const landed = new File(['a'], 'landed.jpg', { type: 'image/jpeg' });
        component.pendingReceipts.set([{ file: landed, preview: 'data:image/jpeg;base64,a' }]);
        component.splitParts.set(parts);

        await component.onSubmit();
        expect(transactionService.updateTransaction.calls.mostRecent().args[1].receiptFiles).toEqual([landed]);
        transactionService.splitTransaction.and.resolveTo([]);
        await component.onSubmit();

        expect(transactionService.updateTransaction).toHaveBeenCalledTimes(2);
        expect('receiptFiles' in transactionService.updateTransaction.calls.mostRecent().args[1]).toBeFalse();
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });

      it('names the split, and says to reload, when the client shuts down after the edit was saved', async () => {
        transactionService.splitTransaction.and.rejectWith(new ClientShutDownError());
        spyOn(console, 'error');
        const component = build({ mode: 'edit', transaction: createTransaction({ id: 'e1' }) }).componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(transactionService.updateTransaction).toHaveBeenCalledTimes(1);
        expect(notifications.error).toHaveBeenCalledTimes(1);
        const [message] = notifications.error.calls.mostRecent().args;
        expect(message).toContain('transactions.splitFailed');
        expect(message).toContain('insights.clientGoneTitle');
      });

      it('names the split when the add seam refuses it, rather than the generic error', async () => {
        transactionService.addSplitTransaction.and.rejectWith(new Error(SPLIT_REFUSED));
        const component = build().componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(notifications.error).toHaveBeenCalledWith('transactions.splitFailed');
        expect(notifications.error.calls.count()).withContext('error notices').toBe(1);
      });

      it('refuses to submit while offline and writes nothing', async () => {
        isOnline.set(false);
        const component = build().componentInstance;
        validForm(component);
        component.splitParts.set(parts);

        await component.onSubmit();

        expect(notifications.error).toHaveBeenCalledWith('transactions.splitOffline');
        expect(transactionService.addSplitTransaction).not.toHaveBeenCalled();
        expect(transactionService.addTransaction).not.toHaveBeenCalled();
        expect(dialogRef.close).not.toHaveBeenCalled();
        expect(component.isSubmitting()).toBeFalse();
      });

      it('lets a plain purchase through while offline', async () => {
        isOnline.set(false);
        const component = build().componentInstance;
        validForm(component);

        await component.onSubmit();

        expect(transactionService.addTransaction).toHaveBeenCalled();
        expect(dialogRef.close).toHaveBeenCalledWith(true);
      });
    });
  });

  it('onCancel closes the dialog with false', () => {
    build().componentInstance.onCancel();
    expect(dialogRef.close).toHaveBeenCalledWith(false);
  });

  it('openLongReceiptCapture opens the camera dialog only after this dialog closes', () => {
    const closed$ = new Subject<unknown>();
    dialogRef.afterClosed.and.returnValue(closed$.asObservable() as never);
    const component = build().componentInstance;

    component.openLongReceiptCapture();
    expect(dialogRef.close).toHaveBeenCalledWith(false);
    expect(dialog.open).not.toHaveBeenCalled();

    closed$.next(undefined);
    expect(dialog.open).toHaveBeenCalledWith(CameraCaptureComponent, jasmine.any(Object));
  });

  describe('existing receipt housekeeping (edit mode)', () => {
    const txnWithReceipt = () =>
      createTransaction({ id: 'e1', receiptUrl: 'https://storage.example.com/r.jpg' });

    const multiImageTxn = () =>
      createTransaction({
        id: 'e1',
        receiptUrl: 'https://storage.example.com/r0.jpg',
        receiptUrls: [
          'https://storage.example.com/r0.jpg',
          'https://storage.example.com/r1.jpg',
        ],
        receiptCount: 2,
      });

    it('seeds one stored entry per image, keyed by slot', () => {
      const component = build({ mode: 'edit', transaction: multiImageTxn() }).componentInstance;
      expect(component.storedReceipts()).toEqual([
        { url: 'https://storage.example.com/r0.jpg', slot: 0 },
        { url: 'https://storage.example.com/r1.jpg', slot: 1 },
      ]);
    });

    it('keeps surviving slots when seeding across a tombstone', () => {
      const txn = createTransaction({
        id: 'e1',
        receiptUrl: 'https://storage.example.com/r2.jpg',
        receiptUrls: ['', '', 'https://storage.example.com/r2.jpg'],
        receiptCount: 1,
      });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      expect(component.storedReceipts()).toEqual([
        { url: 'https://storage.example.com/r2.jpg', slot: 2 },
      ]);
    });

    it('removes one stored image by its slot after confirmation', async () => {
      const component = build({ mode: 'edit', transaction: multiImageTxn() }).componentInstance;

      await component.removeStoredReceipt({ url: 'https://storage.example.com/r1.jpg', slot: 1 });

      expect(transactionService.removeReceiptAt).toHaveBeenCalledWith('e1', 1);
      expect(component.storedReceipts()).toEqual([
        { url: 'https://storage.example.com/r0.jpg', slot: 0 },
      ]);
      expect(notifications.success).toHaveBeenCalledWith('receiptImages.removed');
    });

    it('says the image could not be removed when its removal fails, keeps it, and frees its slot', async () => {
      transactionService.removeReceiptAt.and.rejectWith(new Error('permission-denied'));
      const component = build({ mode: 'edit', transaction: multiImageTxn() }).componentInstance;

      await component.removeStoredReceipt({ url: 'https://storage.example.com/r1.jpg', slot: 1 });

      expect(notifications.error.calls.allArgs()).toEqual([['receiptImages.removeFailed']]);
      expect(notifications.success).not.toHaveBeenCalled();
      expect(component.storedReceipts().length).withContext('the stored images').toBe(2);
      expect(component.busyStoredSlot()).withContext('the slot held').toBeNull();
    });

    it('says to reload when a shut-down client refuses to remove a stored image (#675)', async () => {
      transactionService.removeReceiptAt.and.rejectWith(new ClientShutDownError());
      const component = build({ mode: 'edit', transaction: multiImageTxn() }).componentInstance;

      await component.removeStoredReceipt({ url: 'https://storage.example.com/r1.jpg', slot: 1 });

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
      expect(component.storedReceipts().length).withContext('the stored images').toBe(2);
    });

    it('keeps the image when the confirmation is declined', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
      const component = build({ mode: 'edit', transaction: txnWithReceipt() }).componentInstance;

      await component.removeStoredReceipt({ url: 'https://storage.example.com/r.jpg', slot: 0 });

      expect(transactionService.removeReceiptAt).not.toHaveBeenCalled();
      expect(component.storedReceipts().length).toBe(1);
    });

    it('converts one stored image by its slot into the note field', async () => {
      receiptToNote.convertReceiptToNote.and.resolveTo('Latte — 5.00\nTotal 5.00');
      const component = build({ mode: 'edit', transaction: multiImageTxn() }).componentInstance;

      await component.convertStoredReceiptToNote({ url: 'https://storage.example.com/r1.jpg', slot: 1 });

      expect(receiptToNote.convertReceiptToNote).toHaveBeenCalledWith(jasmine.any(Object), 1);
      expect(component.form.get('note')?.value).toBe('Latte — 5.00\nTotal 5.00');
      expect(component.storedReceipts()).toEqual([
        { url: 'https://storage.example.com/r0.jpg', slot: 0 },
      ]);
      expect(notifications.success).toHaveBeenCalledWith('receiptImages.converted');
    });

    it('keeps the image and reports a conversion failure', async () => {
      receiptToNote.convertReceiptToNote.and.rejectWith(new Error('RECEIPT_TO_NOTE_NO_DETAILS'));
      const component = build({ mode: 'edit', transaction: txnWithReceipt() }).componentInstance;

      await component.convertStoredReceiptToNote({ url: 'https://storage.example.com/r.jpg', slot: 0 });

      expect(component.storedReceipts().length).toBe(1);
      expect(notifications.error).toHaveBeenCalledWith('receiptImages.convertFailedNoDetails');
    });

    it('says to reload when a shut-down client refuses the write of a conversion (#675)', async () => {
      receiptToNote.convertReceiptToNote.and.rejectWith(new ClientShutDownError());
      const component = build({ mode: 'edit', transaction: multiImageTxn() }).componentInstance;

      await component.convertStoredReceiptToNote({ url: 'https://storage.example.com/r1.jpg', slot: 1 });

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
      expect(component.storedReceipts().length).withContext('the stored images').toBe(2);
    });

    it('opens the receipt viewer on the image the thumbnail belongs to', () => {
      const transaction = multiImageTxn();
      const component = build({ mode: 'edit', transaction }).componentInstance;

      component.openReceipt({ url: 'https://storage.example.com/r1.jpg', slot: 1 });

      expect(dialog.open).toHaveBeenCalledWith(
        ReceiptViewerDialogComponent,
        jasmine.objectContaining({ data: { transaction, slot: 1 } })
      );
    });
  });

  describe('currency picker', () => {
    it('lists only the curated currencies for an ordinary transaction', () => {
      const component = build().componentInstance;
      expect(component.currencies().map(c => c.code)).toEqual(['USD']);
    });

    it('keeps a transaction in an uncurated currency selectable when editing it', () => {
      const component = build({
        mode: 'edit',
        transaction: { ...createTransaction(), currency: 'MXN' },
      }).componentInstance;

      expect(component.currencies().map(c => c.code)).toContain('MXN');
    });

    it('makes a scanned currency selectable when it is not curated', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ currency: 'MXN' }));
      const component = build().componentInstance;

      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

      expect(component.currencies().map(c => c.code)).toContain('MXN');
      expect(component.form.get('currency')?.value).toBe('MXN');
    });
  });

  describe('currency suggested from location', () => {
    const scan = (component: TransactionFormComponent) =>
      (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
    const fellBack = (row: Partial<ProcessedTransaction> = {}) =>
      scanResult({ currency: 'USD', currencyFellBack: true, ...row });
    let getCurrentPosition: jasmine.Spy;

    beforeEach(() => {
      getCurrentPosition = jasmine.createSpy('getCurrentPosition')
        .and.callFake((ok: (p: GeolocationPosition) => void) =>
          ok({ coords: { latitude: 37.5665, longitude: 126.978 } } as GeolocationPosition));
      spyOnProperty(navigator, 'geolocation', 'get').and.returnValue({ getCurrentPosition } as never);
      spyOnProperty(navigator, 'language', 'get').and.returnValue('en-US');
    });

    it('offers the currency of the country read off the receipt, over where the phone is', async () => {
      strategy.processReceipt.and.resolveTo(fellBack({ receiptCountry: 'JP' }));
      const component = build().componentInstance;
      component.locationCoords.set({ lat: 37.5665, lng: 126.978 });

      await scan(component);

      expect(component.suggestedCurrency()).toEqual({ code: 'JPY', country: 'JP', reason: 'receipt' });
      expect(getCurrentPosition).not.toHaveBeenCalled();
      expect(component.form.get('currency')?.value).toBe('USD');
    });

    it('falls through to the position when the receipt did not say where it was issued', async () => {
      strategy.processReceipt.and.resolveTo(fellBack());
      const component = build().componentInstance;
      component.locationCoords.set({ lat: 37.5665, lng: 126.978 });

      await scan(component);

      expect(component.suggestedCurrency()).toEqual({ code: 'KRW', country: 'KR', reason: 'position' });
    });

    it('never asks for a position for a receipt that is not from today', async () => {
      strategy.processReceipt.and.resolveTo(fellBack({ date: new Date(2026, 0, 1) }));
      const component = build().componentInstance;

      await scan(component);

      expect(getCurrentPosition).not.toHaveBeenCalled();
      expect(component.suggestedCoordinates()).toBeNull();
      expect(component.suggestedCurrency()).toBeNull();
    });

    it('offers what the user chose for the last fallen-back receipt this session', async () => {
      currencySession.current.and.returnValue('THB');
      strategy.processReceipt.and.resolveTo(fellBack({ date: new Date(2026, 0, 1) }));
      const component = build().componentInstance;

      await scan(component);

      expect(component.suggestedCurrency()).toEqual({ code: 'THB', reason: 'session' });
    });

    it('falls back to the device locale\'s region when nothing else speaks', async () => {
      (Object.getOwnPropertyDescriptor(navigator, 'language')?.get as jasmine.Spy).and.returnValue('ja-JP');
      strategy.processReceipt.and.resolveTo(fellBack({ date: new Date(2026, 0, 1) }));
      const component = build().componentInstance;

      await scan(component);

      expect(component.suggestedCurrency()).toEqual({ code: 'JPY', country: 'JP', reason: 'locale' });
    });

    it('says nothing when the model actually read a currency', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ currency: 'USD', currencyFellBack: false, receiptCountry: 'KR' }));
      const component = build().componentInstance;

      await scan(component);

      expect(component.suggestedCurrency()).toBeNull();
    });

    it('says nothing when the suggested currency is already in the field', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ currency: 'KRW', currencyFellBack: true, receiptCountry: 'KR' }));
      const component = build().componentInstance;

      await scan(component);

      expect(component.suggestedCurrency()).toBeNull();
    });

    it('says nothing when the platform refuses a position', async () => {
      getCurrentPosition.and.callFake((_ok: unknown, fail: () => void) => fail());
      strategy.processReceipt.and.resolveTo(fellBack({ date: new Date() }));
      const component = build().componentInstance;

      await scan(component);

      expect(getCurrentPosition)
        .withContext('only a receipt dated today, naming no country and with nothing attached, asks the platform')
        .toHaveBeenCalled();
      expect(component.suggestedCurrency()).toBeNull();
      expect(notifications.error).not.toHaveBeenCalledWith(jasmine.stringMatching(/location/i));
    });

    it('renders the country name and the reason, in the active locale', async () => {
      strategy.processReceipt.and.resolveTo(fellBack({ receiptCountry: 'KR' }));
      const component = build().componentInstance;
      await scan(component);

      component.suggestionLabel(component.suggestedCurrency()!);
      expect(TestBed.inject(TranslationService).t)
        .toHaveBeenCalledWith('import.currencyFromCountry', { country: 'South Korea', currency: 'KRW' });
      expect(component.reasonLabel('receipt')).toBe('import.currencyReasonReceipt');
      expect(component.reasonLabel('position')).toBe('import.currencyReasonPosition');
      expect(component.reasonLabel('session')).toBe('import.currencyReasonSession');
      expect(component.reasonLabel('locale')).toBe('import.currencyReasonLocale');
    });

    it('labels a session suggestion without a country', async () => {
      currencySession.current.and.returnValue('THB');
      strategy.processReceipt.and.resolveTo(fellBack({ date: new Date(2026, 0, 1) }));
      const component = build().componentInstance;
      await scan(component);

      component.suggestionLabel(component.suggestedCurrency()!);
      expect(TestBed.inject(TranslationService).t)
        .toHaveBeenCalledWith('import.currencySuggested', { currency: 'THB' });
    });

    it('accepting applies it, keeps it selectable and remembers it for the session', async () => {
      strategy.processReceipt.and.resolveTo(fellBack({ receiptCountry: 'KR' }));
      const component = build().componentInstance;
      await scan(component);

      component.acceptCurrencySuggestion();

      expect(component.form.get('currency')?.value).toBe('KRW');
      expect(component.currencies().map(c => c.code)).toContain('KRW');
      expect(component.suggestedCurrency()).toBeNull();
      expect(currencySession.remember).toHaveBeenCalledWith('KRW');
    });

    it('dismissing leaves the form alone and remembers nothing', async () => {
      strategy.processReceipt.and.resolveTo(fellBack({ receiptCountry: 'KR' }));
      const component = build().componentInstance;
      await scan(component);

      component.dismissCurrencySuggestion();

      expect(component.suggestedCurrency()).toBeNull();
      expect(component.form.get('currency')?.value).toBe('USD');
      expect(currencySession.remember).not.toHaveBeenCalled();
    });

    it('remembers a currency the user picks by hand for a fallen-back scan, and drops the chip', async () => {
      strategy.processReceipt.and.resolveTo(fellBack({ receiptCountry: 'KR' }));
      const component = build().componentInstance;
      await scan(component);

      component.form.patchValue({ currency: 'JPY' });

      expect(currencySession.remember).toHaveBeenCalledWith('JPY');
      expect(component.suggestedCurrency()).toBeNull();
    });

    it('remembers nothing when the model read the currency and the user merely edits it', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ currency: 'USD', currencyFellBack: false }));
      const component = build().componentInstance;
      await scan(component);

      component.form.patchValue({ currency: 'JPY' });

      expect(currencySession.remember).not.toHaveBeenCalled();
    });

    it('does not credit a second scan\'s own read currency to a fallback the first scan left unsettled', async () => {
      strategy.processReceipt.and.resolveTo(fellBack({ receiptCountry: 'KR' }));
      const component = build().componentInstance;
      await scan(component);
      expect(component.suggestedCurrency()).not.toBeNull();

      strategy.processReceipt.and.resolveTo(scanResult({ currency: 'JPY', currencyFellBack: false }));
      await scan(component);

      expect(currencySession.remember).not.toHaveBeenCalled();
    });

    it('remembers the user\'s final answer when an accepted suggestion is then hand-corrected', async () => {
      strategy.processReceipt.and.resolveTo(fellBack({ receiptCountry: 'KR' }));
      const component = build().componentInstance;
      await scan(component);

      component.acceptCurrencySuggestion();
      component.form.patchValue({ currency: 'JPY' });

      expect(currencySession.remember.calls.allArgs()).toEqual([['KRW'], ['JPY']]);
    });
  });

  describe('location read off the receipt', () => {
    const scan = (component: TransactionFormComponent) =>
      (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

    it('prefills an empty Location field with the printed address', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ location: { name: '渋谷店' } }));
      const component = build().componentInstance;
      await scan(component);
      expect(component.form.get('locationName')?.value).toBe('渋谷店');
    });

    it('never overwrites a location the user typed', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ location: { name: '渋谷店' } }));
      const component = build().componentInstance;
      component.form.patchValue({ locationName: 'My café' });
      await scan(component);
      expect(component.form.get('locationName')?.value).toBe('My café');
    });

    it('leaves Location empty when the receipt printed no address', async () => {
      strategy.processReceipt.and.resolveTo(scanResult());
      const component = build().componentInstance;
      await scan(component);
      expect(component.form.get('locationName')?.value ?? '').toBe('');
    });

    it('treats a Location holding only whitespace as empty', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ location: { name: '渋谷店' } }));
      const component = build().componentInstance;
      component.form.patchValue({ locationName: '   ' });
      await scan(component);
      expect(component.form.get('locationName')?.value)
        .withContext('whitespace is nothing the user can see, so the prefill overwrites nothing of theirs')
        .toBe('渋谷店');
    });

    it('carries the country the reader read off the address to the saved transaction, when the prefill is kept', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ location: { name: '渋谷店', country: 'JP' } }));
      const component = build().componentInstance;
      await scan(component);

      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.location).toEqual({ name: '渋谷店', country: 'JP' });
    });

    it('drops the printed country once the prefilled name is edited', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ location: { name: '渋谷店', country: 'JP' } }));
      const component = build().componentInstance;
      await scan(component);
      component.form.patchValue({ locationName: 'My café' });

      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.location).toEqual({ name: 'My café' });
    });

    it('drops the printed country on a second scan, even though the field still shows the earlier prefill', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ location: { name: '渋谷店', country: 'JP' } }));
      const component = build().componentInstance;
      await scan(component);

      strategy.processReceipt.and.resolveTo(scanResult());
      await scan(component);

      expect(component.form.get('locationName')?.value).toBe('渋谷店');
      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.location)
        .withContext('the second scan treats the earlier prefill as a name the user typed, and derives no country for it')
        .toEqual({ name: '渋谷店' });
    });
  });

  describe('coordinate fetched during the scan', () => {
    const scan = (component: TransactionFormComponent) =>
      (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
    const geolocation = (lat: number, lng: number) => ({
      getCurrentPosition: (ok: (p: { coords: { latitude: number; longitude: number } }) => void) =>
        ok({ coords: { latitude: lat, longitude: lng } }),
    });

    it('offers the fix for a receipt dated today, and attaches it only on accept', async () => {
      spyOnProperty(navigator, 'geolocation', 'get').and.returnValue(geolocation(37.5665, 126.978) as never);
      strategy.processReceipt.and.resolveTo(scanResult({ currency: 'USD', currencyFellBack: true, date: new Date() }));
      const component = build().componentInstance;

      await scan(component);

      expect(component.suggestedCoordinates()).toEqual({ lat: 37.5665, lng: 126.978 });
      expect(component.locationCoords()).toBeNull();
      component.acceptCoordinateSuggestion();
      expect(component.locationCoords()).toEqual({ lat: 37.5665, lng: 126.978 });
      expect(component.suggestedCoordinates()).toBeNull();
    });

    it('offers nothing for a receipt from another day', async () => {
      spyOnProperty(navigator, 'geolocation', 'get').and.returnValue(geolocation(37.5665, 126.978) as never);
      strategy.processReceipt.and.resolveTo(scanResult({ currency: 'USD', currencyFellBack: true, date: new Date(2026, 0, 1) }));
      const component = build().componentInstance;
      await scan(component);
      expect(component.suggestedCoordinates()).toBeNull();
    });

    it('offers nothing when a coordinate is already attached', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ currency: 'USD', currencyFellBack: true, date: new Date() }));
      const component = build().componentInstance;
      component.locationCoords.set({ lat: 1, lng: 2 });
      await scan(component);
      expect(component.suggestedCoordinates()).toBeNull();
    });
  });

  describe('receipt scanning', () => {
    it('ignores a non-image file', () => {
      const component = build().componentInstance;
      const file = new File(['x'], 'a.txt', { type: 'text/plain' });
      component.onReceiptSelected({ target: { files: [file], value: '' } } as unknown as Event);
      expect(notifications.error).toHaveBeenCalledWith('ai.invalidFileType');
    });

    it('ignores an empty selection', () => {
      const component = build().componentInstance;
      component.onReceiptSelected({ target: { files: [], value: '' } } as unknown as Event);
      expect(notifications.error).not.toHaveBeenCalled();
    });

    it('blocks attaching a new image at the quota limit and shows the limit dialog', async () => {
      receiptQuota.canAddImages.and.resolveTo(false);
      const component = build().componentInstance;
      const file = new File(['x'], 'r.jpg', { type: 'image/jpeg' });
      await component.onReceiptSelected({ target: { files: [file], value: '' } } as unknown as Event);
      expect(dialog.open).toHaveBeenCalledWith(ReceiptLimitDialogComponent, jasmine.any(Object));
      expect(component.pendingReceipts()).toEqual([]);
    });

    it('caps a pick at the per-transaction maximum', async () => {
      const component = build().componentInstance;
      const files = Array.from(
        { length: 6 },
        (_, i) => new File([`r${i}`], `r${i}.jpg`, { type: 'image/jpeg' })
      );

      await component.onReceiptSelected({ target: { files, value: '' } } as unknown as Event);

      expect(component.pendingReceipts().length).toBe(5);
      expect(notifications.info).toHaveBeenCalledWith('receiptImages.maxPerTransaction');
    });

    it('scanReceipt fills the form on success', async () => {
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.form.get('description')?.value).toBe('Cafe');
      expect(component.form.get('categoryId')?.value).toBe('food');
      expect(component.isScanning()).toBeFalse();
      expect(notifications.success).toHaveBeenCalledWith('ai.scanSuccess');
    });

    it('scanReceipt records the full receipt details in the note field', async () => {
      strategy.processReceipt.and.resolveTo(
        scanResult({ notes: 'Latte — 5.00\nBagel — 7.00\nTotal 12.00' }),
      );
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.form.get('note')?.value).toBe('Latte — 5.00\nBagel — 7.00\nTotal 12.00');
    });

    it('scanReceipt records the itemized fallback the strategy assembled', async () => {
      strategy.processReceipt.and.resolveTo(
        scanResult({ notes: 'Latte — USD 5.00\nBagel — USD 7.00' }),
      );
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.form.get('note')?.value).toBe('Latte — USD 5.00\nBagel — USD 7.00');
    });

    it('scanReceipt reports an unreadable photo rather than filling the form', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({}, { transactions: [] }));
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.scanError()).toBe('ai.scanError');
      expect(component.form.get('description')?.value).toBeFalsy();
    });

    it('scanReceipt flags a field the model was unsure of', async () => {
      strategy.processReceipt.and.resolveTo(
        scanResult({ fieldConfidence: { amount: 0.4, date: 0.95 }, date: new Date() }),
      );
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.shouldVerifyField('amount')).toBeTrue();
      expect(component.shouldVerifyField('date')).toBeFalse();
    });

    it('scanReceipt flags a date that is not today, with the not-today wording alone when the reader was sure', async () => {
      strategy.processReceipt.and.resolveTo(
        scanResult({ date: new Date(2026, 7, 14), fieldConfidence: { date: 0.9 } }),
      );
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.shouldVerifyField('date')).toBeTrue();
      expect(component.verifyFieldTooltip('date')).toBe('import.dateNotTodayTooltip');
    });

    it('scanReceipt puts the reader\'s own doubt first when the date is also not today', async () => {
      strategy.processReceipt.and.resolveTo(
        scanResult({ date: new Date(2026, 7, 14), fieldConfidence: { date: 0.4 } }),
      );
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.shouldVerifyField('date')).toBeTrue();
      expect(component.verifyFieldTooltip('date')).toBe('import.verifyDate. import.dateNotTodayTooltip');
    });

    it('scanReceipt joins the ja doubt and not-today sentences of a scanned date with 。, not the Latin stop', async () => {
      const ja = catalogTranslator('ja');
      translation.t.and.callFake(ja);
      const scanned = new Date(2026, 7, 14);
      strategy.processReceipt.and.resolveTo(scanResult({ date: scanned, fieldConfidence: { date: 0.4 } }));
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

      const tooltip = component.verifyFieldTooltip('date');
      expect(tooltip).not.toContain('. ');
      expect(tooltip).toBe(
        `${ja('import.verifyDate', { percent: 40 })}。` +
          ja('import.dateNotTodayTooltip', { date: TestBed.inject(LocaleFormatService).formatDate(scanned) })
      );
    });

    it('names a doubted type with its own sentence and no percentage', () => {
      const component = build().componentInstance;
      component.scanFieldConfidence.set({ type: 0.5 });
      translation.t.calls.reset();

      expect(component.verifyFieldTooltip('type')).toBe('import.verifyType');
      expect(translation.t.calls.mostRecent().args).toEqual(['import.verifyType']);
    });

    it('scanReceipt names the doubted amount and date of a device reading by the scan, with no percentage', async () => {
      strategy.processReceipt.and.resolveTo(scanResult(
        { source: 'native', fieldConfidence: { amount: 0.6, date: 0.45 }, date: new Date() },
        { source: 'native' },
      ));
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      translation.t.calls.reset();

      expect(component.verifyFieldTooltip('amount')).toBe('import.verifyAmountOnDevice');
      expect(translation.t.calls.mostRecent().args).toEqual(['import.verifyAmountOnDevice']);
      expect(component.verifyFieldTooltip('date')).toBe('import.verifyDateOnDevice');
    });

    it('scanReceipt keeps the percentage a cloud reader reported for its doubt', async () => {
      strategy.processReceipt.and.resolveTo(
        scanResult({ fieldConfidence: { amount: 0.4 }, date: new Date() }),
      );
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      translation.t.calls.reset();

      expect(component.verifyFieldTooltip('amount')).toBe('import.verifyAmount');
      expect(translation.t.calls.mostRecent().args).toEqual(['import.verifyAmount', { percent: 40 }]);
    });

    it('scanReceipt says a cloud date nothing could read is today\'s, and quotes no percentage', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({
        fieldConfidence: { amount: 0.9, date: 0 }, fieldDoubt: { date: 'unread' }, date: new Date(),
      }));
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      translation.t.calls.reset();

      expect(component.verifyFieldTooltip('date')).toBe('import.verifyDateUnread');
      expect(translation.t.calls.allArgs()).toEqual([['import.verifyDateUnread']]);
    });

    it('scanReceipt keeps the percentage a cloud reader reported for a date it gave', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ fieldConfidence: { date: 0.4 }, date: new Date() }));
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      translation.t.calls.reset();

      expect(component.verifyFieldTooltip('date')).toBe('import.verifyDate');
      expect(translation.t.calls.mostRecent().args).toEqual(['import.verifyDate', { percent: 40 }]);
    });

    it('scanReceipt names why a consolidated cloud amount is doubted', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({
        fieldConfidence: { amount: 0.5 }, fieldDoubt: { amount: 'itemSum' }, date: new Date(),
      }));
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

      expect(component.verifyFieldTooltip('amount')).toBe('import.verifyAmountItemSum');
    });

    it('scanReceipt takes the doubt of each scan afresh, and a failed scan leaves none', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({
        fieldConfidence: { date: 0 }, fieldDoubt: { date: 'unread' }, date: new Date(),
      }));
      const component = build().componentInstance;
      const scan = (file: File) =>
        (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(file);
      await scan(receiptFile());
      expect(component.scanFieldDoubt()).toEqual({ date: 'unread' });

      strategy.processReceipt.and.resolveTo(scanResult({ fieldConfidence: { date: 0.4 }, date: new Date() }));
      await scan(receiptFile());
      expect(component.scanFieldDoubt()).toBeNull();
      expect(component.verifyFieldTooltip('date')).toBe('import.verifyDate');

      strategy.processReceipt.and.resolveTo(scanResult({
        fieldConfidence: { date: 0 }, fieldDoubt: { date: 'unread' }, date: new Date(),
      }));
      await scan(receiptFile());
      const reported = spyOn(console, 'error');
      strategy.processReceipt.and.rejectWith(new Error('scan failed'));
      await scan(receiptFile());
      expect(component.scanFieldDoubt()).toBeNull();
      expect(reported).toHaveBeenCalledTimes(1);
    });

    it('scanReceipt takes the reader of each scan afresh, so a cloud scan after a device one quotes its percentage', async () => {
      strategy.processReceipt.and.resolveTo(scanResult(
        { source: 'native', fieldConfidence: { amount: 0.6 }, date: new Date() },
        { source: 'native' },
      ));
      const component = build().componentInstance;
      const scan = (file: File) =>
        (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(file);
      await scan(receiptFile());

      strategy.processReceipt.and.resolveTo(scanResult({ fieldConfidence: { amount: 0.4 }, date: new Date() }));
      await scan(receiptFile());

      expect(component.verifyFieldTooltip('amount')).toBe('import.verifyAmount');
    });

    it('scanReceipt leaves a date read as today unflagged', async () => {
      strategy.processReceipt.and.resolveTo(
        scanResult({ date: new Date(), fieldConfidence: { date: 0.9 } }),
      );
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.shouldVerifyField('date')).toBeFalse();
    });

    it('drops the not-today flag once the date is moved to another day', async () => {
      strategy.processReceipt.and.resolveTo(
        scanResult({ date: new Date(2026, 7, 14), fieldConfidence: { date: 0.9 } }),
      );
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.shouldVerifyField('date')).toBeTrue();

      component.form.get('date')!.setValue(new Date(2026, 7, 14, 9, 30));
      expect(component.shouldVerifyField('date')).withContext('same day').toBeTrue();

      component.form.get('date')!.setValue(new Date(2026, 7, 20));
      expect(component.shouldVerifyField('date')).withContext('another day').toBeFalse();
    });

    it('scanReceipt leaves an existing note untouched when no details were extracted', async () => {
      const component = build().componentInstance;
      component.form.patchValue({ note: 'my note' });
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.form.get('note')?.value).toBe('my note');
    });

    it('scanReceipt records an error on failure', async () => {
      strategy.processReceipt.and.rejectWith(new Error('bad'));
      const component = build().componentInstance;
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());
      expect(component.scanError()).toBe('ai.scanError');
      expect(notifications.error).toHaveBeenCalledWith('ai.scanError');
    });

    describe('multi-receipt chooser', () => {
      const scan = (component: TransactionFormComponent) =>
        (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

      function primeMultiReceiptScan(count = 2) {
        strategy.processReceipt.and.resolveTo(scanResult({}, { receiptCount: count }));
        const component = build().componentInstance;
        component.pendingReceipts.set([
          { file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), preview: 'data:image/jpeg;base64,x' },
        ]);
        return component;
      }

      it('does not offer the chooser for a single-receipt photo', async () => {
        const component = build().componentInstance;
        component.pendingReceipts.set([
          { file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), preview: 'data:image/jpeg;base64,x' },
        ]);
        await scan(component);
        expect(dialog.open).not.toHaveBeenCalledWith(ConfirmDialogComponent, jasmine.any(Object));
      });

      it('declining keeps the patched form and skips the pipeline', async () => {
        const component = primeMultiReceiptScan();
        dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

        await scan(component);

        expect(dialog.open).toHaveBeenCalledWith(ConfirmDialogComponent, jasmine.any(Object));
        expect(aiImport.importFromMultipleImages).not.toHaveBeenCalled();
        expect(component.form.get('description')?.value).toBe('Cafe');
        expect(dialogRef.close).not.toHaveBeenCalled();
      });

      it('confirming routes the photo through the import pipeline to the wizard', async () => {
        const component = primeMultiReceiptScan(3);
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        const importResult = { source: 'image', transactions: [{ id: 't1' }] } as never;
        aiImport.importFromMultipleImages.and.resolveTo(importResult);

        await scan(component);

        expect(aiImport.importFromMultipleImages).toHaveBeenCalledWith(
          [component.pendingReceipts()[0].file],
          { queueWhenOffline: false }
        );
        expect(dialogRef.close).toHaveBeenCalledWith(false);
        expect(router.navigate).toHaveBeenCalledWith(['/import/file'], {
          onSameUrlNavigation: 'reload',
          state: { importResult, fromCamera: true, door: 'form', multiImage: false },
        });
      });

      it('opens and settles its own attempt, distinct from the single-shot scan\'s', async () => {
        const component = primeMultiReceiptScan(3);
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        const importResult = { source: 'image', transactions: [{ id: 't1' }] } as never;
        aiImport.importFromMultipleImages.and.resolveTo(importResult);

        await scan(component);

        expect(attempts.service.begin.calls.count()).toBe(2);
        const [door, kind, files] = attempts.service.begin.calls.mostRecent().args;
        expect(door).toBe('form');
        expect(kind).toBe('receipt_image');
        expect(files).toEqual([component.pendingReceipts()[0].file]);
        expect(attempts.handle.succeeded).toHaveBeenCalledWith(importResult);
      });

      it('reports no transaction extracted rather than a silent success', async () => {
        const component = primeMultiReceiptScan(3);
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        aiImport.importFromMultipleImages.and.resolveTo({ source: 'image', transactions: [] } as never);

        await scan(component);

        expect(attempts.handle.failed).toHaveBeenCalledWith('nothing_extracted');
      });

      it('a pipeline failure reports the error and keeps the form open', async () => {
        const component = primeMultiReceiptScan();
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        const failure = new Error('bad');
        aiImport.importFromMultipleImages.and.rejectWith(failure);

        await scan(component);

        expect(notifications.error).toHaveBeenCalledWith('ai.scanError');
        expect(dialogRef.close).not.toHaveBeenCalled();
        expect(router.navigate).not.toHaveBeenCalled();
        expect(component.isScanning()).toBeFalse();
        expect(attempts.handle.failed).toHaveBeenCalledWith(failure);
      });
    });

    it('useMyLocation captures coordinates on success', () => {
      const component = build().componentInstance;
      spyOn(navigator.geolocation, 'getCurrentPosition').and.callFake(success => {
        (success as PositionCallback)({
          coords: { latitude: 35.66, longitude: 139.71 },
        } as GeolocationPosition);
      });

      component.useMyLocation();

      expect(component.locationCoords()).toEqual({ lat: 35.66, lng: 139.71 });
      expect(component.isLocating()).toBeFalse();
      expect(notifications.success).toHaveBeenCalledWith('transactions.locationCaptured');
    });

    it('useMyLocation degrades to name-only when permission is denied', () => {
      const component = build().componentInstance;
      component.form.patchValue({ locationName: 'Aoyama Market' });
      spyOn(navigator.geolocation, 'getCurrentPosition').and.callFake((success, error) => {
        (error as PositionErrorCallback)({ code: 1 } as GeolocationPositionError);
      });

      component.useMyLocation();

      expect(component.locationCoords()).toBeNull();
      expect(component.form.get('locationName')?.value).toBe('Aoyama Market');
      expect(notifications.error).toHaveBeenCalledWith('transactions.locationDenied');
      expect(component.isLocating()).toBeFalse();
    });

    it('useMyLocation reports an unavailable position distinctly', () => {
      const component = build().componentInstance;
      spyOn(navigator.geolocation, 'getCurrentPosition').and.callFake((success, error) => {
        (error as PositionErrorCallback)({ code: 2 } as GeolocationPositionError);
      });

      component.useMyLocation();

      expect(notifications.error).toHaveBeenCalledWith('transactions.locationUnavailable');
    });

    it('clearCoordinates detaches them and drops the scan\'s offer with them', () => {
      const component = build().componentInstance;
      component.locationCoords.set({ lat: 1, lng: 2 });
      component.suggestedCoordinates.set({ lat: 3, lng: 4 });
      component.clearCoordinates();
      expect(component.locationCoords()).toBeNull();
      expect(component.suggestedCoordinates()).toBeNull();
    });

    it('tag input trims, lowercases, dedupes and seeds from the transaction', () => {
      const txn = createTransaction({ id: 'e1', tags: ['coffee'] });
      const component = build({ mode: 'edit', transaction: txn }).componentInstance;
      expect(component.tags()).toEqual(['coffee']);

      const chipInput = { clear: jasmine.createSpy('clear') };
      component.addTag({ value: '  Coffee ', chipInput } as never);
      expect(component.tags()).toEqual(['coffee']);

      component.addTag({ value: 'Reimbursable', chipInput } as never);
      expect(component.tags()).toEqual(['coffee', 'reimbursable']);

      component.addTag({ value: '   ', chipInput } as never);
      expect(component.tags()).toEqual(['coffee', 'reimbursable']);
      expect(chipInput.clear).toHaveBeenCalledTimes(3);

      component.removeTag('coffee');
      expect(component.tags()).toEqual(['reimbursable']);
    });

    it('removing a queued image drops it from the strip', () => {
      const component = build().componentInstance;
      const keep = { file: new File(['a'], 'a.jpg', { type: 'image/jpeg' }), preview: 'data:a' };
      const drop = { file: new File(['b'], 'b.jpg', { type: 'image/jpeg' }), preview: 'data:b' };
      component.pendingReceipts.set([keep, drop]);

      component.removePendingReceipt(1);

      expect(component.pendingReceipts()).toEqual([keep]);
    });

    it('withdraws the scan\'s country claim when its receipt is removed', async () => {
      strategy.processReceipt.and.resolveTo(scanResult({ location: { name: 'Bakery St', country: 'JP' } }));
      const component = build().componentInstance;
      const file = new File(['x'], 'r.jpg', { type: 'image/jpeg' });

      await component.onReceiptSelected({ target: { files: [file], value: '' } } as unknown as Event);
      expect(component.form.get('locationName')?.value).toBe('Bakery St');

      component.removePendingReceipt(0);
      component.form.patchValue({
        type: 'expense', amount: '15.5', currency: 'USD', categoryId: 'food',
        description: 'Lunch', date: new Date(2026, 0, 1),
      });
      await component.onSubmit();

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.location)
        .withContext('the field still reads the prefill, and the save writes no country the user never confirmed')
        .toEqual({ name: 'Bakery St' });
    });

    describe('the type a scan read', () => {
      const scan = (component: TransactionFormComponent) =>
        (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

      /**
       * Picks one photo into the empty strip, which starts a scan the pick
       * does not wait for, and waits that scan out.
       */
      async function pickAndScan(component: TransactionFormComponent, name: string): Promise<void> {
        const file = new File([name], `${name}.jpg`, { type: 'image/jpeg' });
        await component.onReceiptSelected({ target: { files: [file], value: '' } } as unknown as Event);
        await until(() => !component.isScanning());
      }

      /** A refund as the on-device reader hands it back: income, its type graded, naming the goods' category. */
      const refund = () =>
        scanResult({ type: 'income', source: 'native', description: 'Refund', fieldConfidence: { type: 0.5 } });

      it('scanReceipt files an income reading as income before the category, so the income category it named is applied', async () => {
        strategy.processReceipt.and.resolveTo(scanResult({ type: 'income', suggestedCategoryId: 'salary' }));
        const component = build().componentInstance;

        await scan(component);

        expect(component.form.get('type')?.value).toBe('income');
        expect(component.transactionType()).toBe('income');
        expect(component.form.get('categoryId')?.value).toBe('salary');
      });

      it('scanReceipt leaves the category empty when an income reading named one from the other side', async () => {
        strategy.processReceipt.and.resolveTo(refund());
        const component = build().componentInstance;

        await scan(component);

        expect(component.form.get('type')?.value).toBe('income');
        expect(component.form.get('categoryId')?.value).toBe('');
      });

      it('brings back the purchase category a scanned refund cleared once the user moves the type back', async () => {
        strategy.processReceipt.and.resolveTo(refund());
        const component = build().componentInstance;
        component.form.patchValue({ categoryId: 'food' });

        await pickAndScan(component, 'refund');

        expect(component.form.get('type')?.value).withContext('the refund').toBe('income');
        expect(component.form.get('categoryId')?.value).withContext('the refund').toBe('');
        expect(announcer.announce).toHaveBeenCalledWith('transactions.categoryClearedForType');
        expect(translation.t).toHaveBeenCalledWith('transactions.categoryClearedForType', { category: expense.name });

        component.form.get('type')!.setValue('expense');

        expect(component.form.get('categoryId')?.value).withContext('moved back').toBe('food');
        expect(announcer.announce).toHaveBeenCalledWith('transactions.categoryRestoredForType');
        expect(translation.t).toHaveBeenCalledWith('transactions.categoryRestoredForType', { category: expense.name });
      });

      describe('over a category held for the way back', () => {
        const dining = createCategory({ id: 'dining', type: 'expense', name: 'Dining' });

        /**
         * A form holding `dining`, a refund scanned over it and then discarded:
         * the type stands on income, the pick is blanked and held, and the
         * clearing has been said. The next scan is the one under test.
         */
        async function afterDiscardedRefund(): Promise<TransactionFormComponent> {
          categoryService.categories.set([expense, dining, income]);
          categoryService.expenseCategories.set([expense, dining]);
          const component = build().componentInstance;
          component.form.patchValue({ categoryId: 'dining' });
          strategy.processReceipt.and.resolveTo(refund());

          await pickAndScan(component, 'refund');
          expect(component.form.get('type')?.value).withContext('the refund').toBe('income');
          expect(component.form.get('categoryId')?.value).withContext('the refund').toBe('');
          expect(announcer.announce).withContext('the refund').toHaveBeenCalledWith('transactions.categoryClearedForType');

          component.removePendingReceipt(0);
          announcer.announce.calls.reset();
          translation.t.calls.reset();
          return component;
        }

        it('fills the purchase\'s own category, and says nothing set back, when a scan moves the type back', async () => {
          const component = await afterDiscardedRefund();
          strategy.processReceipt.and.resolveTo(scanResult({ source: 'native', suggestedCategoryId: 'food' }));

          await pickAndScan(component, 'purchase');

          expect(component.form.get('type')?.value).withContext('the purchase').toBe('expense');
          expect(component.form.get('categoryId')?.value).withContext('the purchase').toBe('food');
          expect(announcer.announce).not.toHaveBeenCalledWith('transactions.categoryRestoredForType');
          expect(translation.t).not.toHaveBeenCalledWith('transactions.categoryRestoredForType', jasmine.anything());
        });

        it('brings the held category back, and says so, when the scan that moves the type back names none for that side', async () => {
          const component = await afterDiscardedRefund();
          strategy.processReceipt.and.resolveTo(scanResult({ source: 'native', suggestedCategoryId: undefined }));

          await pickAndScan(component, 'purchase');

          expect(component.form.get('type')?.value).withContext('the purchase').toBe('expense');
          expect(component.form.get('categoryId')?.value).withContext('the purchase').toBe('dining');
          expect(announcer.announce).toHaveBeenCalledWith('transactions.categoryRestoredForType');
          expect(translation.t).toHaveBeenCalledWith('transactions.categoryRestoredForType', { category: dining.name });
        });

        it('brings the held category back when the scan names one only the other side offers', async () => {
          const component = await afterDiscardedRefund();
          strategy.processReceipt.and.resolveTo(scanResult({ source: 'native', suggestedCategoryId: 'salary' }));

          await pickAndScan(component, 'purchase');

          expect(component.form.get('type')?.value).withContext('the purchase').toBe('expense');
          expect(component.form.get('categoryId')?.value).withContext('the purchase').toBe('dining');
          expect(announcer.announce).toHaveBeenCalledWith('transactions.categoryRestoredForType');
        });
      });

      it('scanReceipt flags a type the reader doubted, and stops once the user changes the type, the amount\'s flag staying', async () => {
        strategy.processReceipt.and.resolveTo(
          scanResult({ source: 'native', date: new Date(), fieldConfidence: { amount: 0.4, type: 0.3 } }),
        );
        const component = build().componentInstance;

        await scan(component);
        expect(component.form.get('type')?.value).toBe('expense');
        expect(component.shouldVerifyField('type')).withContext('the scan').toBeTrue();
        expect(component.shouldVerifyField('amount')).withContext('the scan').toBeTrue();

        component.form.get('type')!.setValue('income');

        expect(component.shouldVerifyField('type')).withContext('after the change').toBeFalse();
        expect(component.shouldVerifyField('amount')).withContext('after the change').toBeTrue();
        expect(component.scanFieldConfidence()).toEqual({ amount: 0.4 });
      });

      it('a purchase scanned after a discarded refund takes back the income the refund filed', async () => {
        strategy.processReceipt.and.returnValues(
          Promise.resolve(refund()),
          Promise.resolve(scanResult({ source: 'native' })),
        );
        const component = build().componentInstance;

        await pickAndScan(component, 'refund');
        expect(component.form.get('type')?.value).withContext('the refund').toBe('income');
        expect(component.shouldVerifyField('type')).withContext('the refund').toBeTrue();

        component.removePendingReceipt(0);
        expect(component.form.get('type')?.value).withContext('after the discard').toBe('income');
        expect(component.shouldVerifyField('type')).withContext('after the discard').toBeFalse();

        await pickAndScan(component, 'purchase');
        expect(component.form.get('type')?.value).withContext('the purchase').toBe('expense');
        expect(component.shouldVerifyField('type')).withContext('the purchase').toBeFalse();
        expect(component.form.get('categoryId')?.value).toBe('food');
      });

      it('a purchase scanned after two discarded refunds still takes back the income they filed', async () => {
        strategy.processReceipt.and.returnValues(
          Promise.resolve(refund()),
          Promise.resolve(refund()),
          Promise.resolve(scanResult({ source: 'native' })),
        );
        const component = build().componentInstance;

        await pickAndScan(component, 'refund');
        component.removePendingReceipt(0);
        await pickAndScan(component, 'second-refund');
        expect(component.form.get('type')?.value).withContext('the second refund').toBe('income');

        component.removePendingReceipt(0);
        expect(component.form.get('type')?.value).withContext('after the second discard').toBe('income');

        await pickAndScan(component, 'purchase');
        expect(component.form.get('type')?.value).withContext('the purchase').toBe('expense');
        expect(component.form.get('categoryId')?.value).toBe('food');
      });

      it('a scan that fails between a discarded refund and a purchase leaves the refund\'s income for the purchase to take back', async () => {
        spyOn(console, 'error');
        strategy.processReceipt.and.resolveTo(refund());
        const component = build().componentInstance;

        await pickAndScan(component, 'refund');
        component.removePendingReceipt(0);
        strategy.processReceipt.and.rejectWith(new Error('unreadable'));
        await pickAndScan(component, 'unreadable');
        component.removePendingReceipt(0);
        strategy.processReceipt.and.resolveTo(scanResult({ source: 'native' }));
        await pickAndScan(component, 'purchase');

        expect(component.form.get('type')?.value)
          .withContext("the failed scan never wrote the type, so the income standing after it was still the refund's, for the purchase to take back")
          .toBe('expense');
        expect(component.form.get('categoryId')?.value).toBe('food');
      });

      it('scanReceipt never lets an expense reading override a type the user picked', async () => {
        const component = build().componentInstance;
        component.form.get('type')!.setValue('income');

        await scan(component);

        expect(component.form.get('type')?.value).toBe('income');
        expect(component.form.get('categoryId')?.value).toBe('');
      });

      it('a refund read over an income the user picked leaves the type theirs, so a purchase scanned next does not move it', async () => {
        strategy.processReceipt.and.returnValues(
          Promise.resolve(refund()),
          Promise.resolve(scanResult({ source: 'native' })),
        );
        const component = build().componentInstance;
        component.form.get('type')!.setValue('income');

        await pickAndScan(component, 'refund');
        component.removePendingReceipt(0);
        await pickAndScan(component, 'purchase');

        expect(component.form.get('type')?.value).toBe('income');
      });

      it('a type the user sets after a scan is theirs, so a purchase scanned after the refund is discarded does not move it', async () => {
        strategy.processReceipt.and.returnValues(
          Promise.resolve(refund()),
          Promise.resolve(scanResult({ source: 'native' })),
        );
        const component = build().componentInstance;

        await pickAndScan(component, 'refund');
        component.form.get('type')!.setValue('expense');
        component.form.get('type')!.setValue('income');
        component.removePendingReceipt(0);
        await pickAndScan(component, 'purchase');

        expect(component.form.get('type')?.value).toBe('income');
      });
    });
  });

  describe('tags offered by the scan', () => {
    const scan = (component: TransactionFormComponent) =>
      (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

    it('puts the offered tags in the chip input, beside what was typed', async () => {
      tagSuggestions.suggest.and.resolveTo([['coffee', 'work']]);
      const component = build().componentInstance;
      component.tags.set(['work', 'lunch']);

      await scan(component);

      expect(component.tags()).toEqual(['work', 'lunch', 'coffee']);
      expect(tagSuggestions.suggest.calls.mostRecent().args[0]).toEqual([{ description: 'Cafe' }]);
    });

    it('sends the receipt body as details and the recent history as grounding', async () => {
      const history = [createTransaction()];
      groundingHistory.recent.and.resolveTo(history);
      strategy.processReceipt.and.resolveTo(scanResult({ notes: 'Latte — 5.00' }));
      const component = build().componentInstance;

      await scan(component);

      const [rows, passed] = tagSuggestions.suggest.calls.mostRecent().args;
      expect(rows).toEqual([{ description: 'Cafe', details: 'Latte — 5.00' }]);
      expect(passed).toEqual(history);
    });

    it('reports the scan as succeeded even when no tag could be offered', async () => {
      const warn = spyOn(console, 'warn');
      tagSuggestions.suggest.and.rejectWith(new Error('rate limited'));
      const component = build().componentInstance;

      await scan(component);

      expect(notifications.success).toHaveBeenCalledWith('ai.scanSuccess');
      expect(component.scanError()).toBeNull();
      expect(component.form.get('description')?.value).toBe('Cafe');
      expect(warn).toHaveBeenCalled();
    });

    it('asks for nothing when the scan itself failed', async () => {
      strategy.processReceipt.and.rejectWith(new Error('unreadable'));
      spyOn(console, 'error');
      const component = build().componentInstance;

      await scan(component);

      expect(tagSuggestions.suggest).not.toHaveBeenCalled();
    });

    it('remembers the chips left on and the offers taken off, on save', async () => {
      tagSuggestions.suggest.and.resolveTo([['coffee', 'work']]);
      const component = build().componentInstance;
      await scan(component);
      component.removeTag('work');

      await component.onSubmit();

      expect(transactionService.addTransaction).toHaveBeenCalled();
      expect(tagMemory.remember).toHaveBeenCalledWith('Cafe', ['coffee'], ['work']);
    });

    it('remembers nothing when the row was filled in by hand', async () => {
      const component = build().componentInstance;
      component.form.patchValue({
        type: 'expense', amount: '15.5', currency: 'USD', categoryId: 'food',
        description: 'Lunch', date: new Date(2026, 0, 1),
      });
      component.tags.set(['work']);

      await component.onSubmit();

      expect(tagMemory.remember).not.toHaveBeenCalled();
    });
  });

  describe('category suggestion', () => {
    it('suggests a category from the description after debounce', fakeAsync(() => {
      const component = build().componentInstance;
      component.form.get('description')?.setValue('coffee shop');
      tick(500);
      expect(strategy.suggestCategory).toHaveBeenCalled();
      expect(component.suggestedCategory()).toEqual(expense);
    }));

    it('acceptSuggestion applies the suggested category', () => {
      const component = build().componentInstance;
      component.suggestedCategory.set(expense);
      component.acceptSuggestion();
      expect(component.form.get('categoryId')?.value).toBe('food');
      expect(component.suggestedCategory()).toBeNull();
    });

    it('acceptSuggestion is a no-op without a suggestion', () => {
      const component = build().componentInstance;
      component.acceptSuggestion();
      expect(component.form.get('categoryId')?.value).toBe('');
    });

    describe('after the type moves', () => {
      const scan = (component: TransactionFormComponent) =>
        (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

      /**
       * A refund as the on-device reader hands it back: income, its type
       * doubted, naming the goods' category, which the income side cannot
       * hold. The field stays blank, and the description the scan fills asks
       * for a suggestion on the income side.
       */
      const refund = () =>
        scanResult({ type: 'income', source: 'native', description: 'Refund', fieldConfidence: { type: 0.5 } });

      it('withdraws a suggestion the new side cannot hold', fakeAsync(() => {
        strategy.processReceipt.and.resolveTo(refund());
        strategy.suggestCategory.and.resolveTo('salary');
        const component = build().componentInstance;

        void scan(component);
        flushMicrotasks();
        tick(500);
        flushMicrotasks();
        expect(component.form.get('type')?.value).withContext('the refund').toBe('income');
        expect(component.suggestedCategory()).withContext('offered on the income side').toEqual(income);

        component.form.get('type')!.setValue('expense');

        expect(component.suggestedCategory()).toBeNull();
      }));

      it('does not offer a suggestion that answers for the side the form has left', fakeAsync(() => {
        strategy.processReceipt.and.resolveTo(refund());
        let answer!: (id: string) => void;
        strategy.suggestCategory.and.returnValue(new Promise(resolve => (answer = resolve)));
        const component = build().componentInstance;

        void scan(component);
        flushMicrotasks();
        tick(500);
        expect(strategy.suggestCategory).withContext('asked on the income side').toHaveBeenCalledOnceWith('Refund', [income]);

        component.form.get('type')!.setValue('expense');
        answer('salary');
        flushMicrotasks();

        expect(component.suggestedCategory()).toBeNull();
      }));
    });
  });

  describe('calendar date helpers', () => {
    it('preloads transaction dates on month/year change', () => {
      const component = build().componentInstance;
      component.onCalendarMonthChange(new Date(2026, 5, 1));
      component.onCalendarYearChange(new Date(2026, 0, 1));
      expect(transactionService.getTransactionDatesForMonth).toHaveBeenCalled();
    });

    it('dateClass loads uncached months and returns a class for cached data', () => {
      transactionService.getTransactionDatesForMonth.and.returnValue(
        of(new Map([['2026-0-5', 'income' as const]])),
      );
      const component = build().componentInstance;
      expect(component.dateClass(new Date(2026, 0, 5))).toBe('');
      expect(component.dateClass(new Date(2026, 0, 5))).toBe('has-income');
    });

    it('wires datepicker open events in ngAfterViewInit', () => {
      const component = build().componentInstance;
      const opened = new Subject<void>();
      component.picker = { openedStream: opened.asObservable() } as never;
      component.ngAfterViewInit();
      opened.next();
      expect(transactionService.getTransactionDatesForMonth).toHaveBeenCalled();
    });

    it('exposes the period options', () => {
      expect(build().componentInstance.periods.map((p) => p.value)).toEqual(['weekly', 'monthly', 'yearly']);
    });

    it('ngOnDestroy unsubscribes without error', () => {
      const fixture = build();
      expect(() => fixture.destroy()).not.toThrow();
    });
  });

  describe('the in-form scan as a receipt attempt', () => {
    const scan = (component: TransactionFormComponent) =>
      (component as unknown as { scanReceipt: (f: File) => Promise<void> }).scanReceipt(receiptFile());

    it('opens a form-door handle and reports success with the result diagnostics', async () => {
      const diagnostics = { engine: 'cloud' as const, provider: 'gemini' as const, durationMs: 1200 };
      strategy.processReceipt.and.resolveTo({ ...scanResult(), diagnostics });
      await scan(build().componentInstance);

      const [door, kind] = attempts.service.begin.calls.mostRecent().args;
      expect(door).toBe('form');
      expect(kind).toBe('receipt_image');
      expect(attempts.handle.succeeded).toHaveBeenCalledWith(jasmine.objectContaining({ diagnostics }));
    });

    it('reports nothing_extracted when the scan produced no row', async () => {
      strategy.processReceipt.and.resolveTo({ ...scanResult(), transactions: [] });
      const component = build().componentInstance;
      await scan(component);

      expect(attempts.handle.failed).toHaveBeenCalledWith('nothing_extracted');
      expect(component.scanError()).toBe('ai.scanError');
    });

    it('reports the thrown error', async () => {
      const failure = new Error('429 too many requests');
      strategy.processReceipt.and.rejectWith(failure);
      await scan(build().componentInstance);

      expect(attempts.handle.failed).toHaveBeenCalledWith(failure);
    });
  });
});

describe('TransactionFormComponent, through its own template, its note lens and split parts left unrendered', () => {
  let fixture: ComponentFixture<TransactionFormComponent>;
  let component: TransactionFormComponent;
  let dialogRefSpy: jasmine.SpyObj<MatDialogRef<TransactionFormComponent>>;
  let strategySpy: jasmine.SpyObj<AIStrategyService>;
  let online: ReturnType<typeof signal<boolean>>;
  let householdIndex: Record<string, unknown>[];
  let activeGoals: ReturnType<typeof signal<Goal[]>>;
  let transactionsSpy: jasmine.SpyObj<TransactionService>;
  let sessionSpy: jasmine.SpyObj<CurrencyChoiceSessionService>;

  const ONE_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const field = (name: string) =>
    el().querySelector(`[formControlName="${name}"]`) as HTMLInputElement;
  const errors = () =>
    Array.from(el().querySelectorAll('mat-error')).map(n => n.textContent?.trim());
  const submit = () => el().querySelector('.submit-button') as HTMLButtonElement;
  const toggle = (value: string) =>
    el().querySelector(`mat-button-toggle[value="${value}"] button`) as HTMLButtonElement;

  function type(name: string, value: string): void {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  /**
   * What each category option answers to: its viewValue, which typeahead
   * matches and a plain trigger shows. An option's own text also carries its
   * icon's ligature, so the panel's text is not the name.
   */
  function categoryOptions(): string[] {
    const select = fixture.debugElement.queryAll(By.directive(MatSelect))
      .find(node => (node.nativeElement as HTMLElement).getAttribute('formControlName') === 'categoryId')!;
    return select.injector.get(MatSelect).options.map(option => option.viewValue);
  }

  /** The category select's panel renders into the CDK overlay. */
  function openCategoryPanel(): HTMLElement {
    const trigger = el().querySelector('mat-select[formControlName="categoryId"]') as HTMLElement;
    (trigger.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    fixture.detectChanges();
    return document.querySelector('.mat-mdc-select-panel') as HTMLElement;
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  function render(data: { mode: 'add' | 'edit'; transaction?: Transaction } = { mode: 'add' }): void {
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: data });
    fixture = TestBed.createComponent(TransactionFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    online = signal(true);
    householdIndex = [];
    activeGoals = signal<Goal[]>([]);
    dialogRefSpy = jasmine.createSpyObj('MatDialogRef', ['close', 'afterClosed']);
    dialogRefSpy.afterClosed.and.returnValue(of(undefined) as never);

    strategySpy = jasmine.createSpyObj('AIStrategyService', [
      'hasAnyEngine', 'canProcessNow', 'canUseCloud', 'processReceipt', 'suggestCategory',
    ]);
    strategySpy.hasAnyEngine.and.returnValue(true);
    strategySpy.canProcessNow.and.returnValue(true);
    strategySpy.canUseCloud.and.returnValue(true);
    strategySpy.suggestCategory.and.resolveTo(undefined);

    const transactions = jasmine.createSpyObj('TransactionService', [
      'addTransaction', 'updateTransaction', 'removeReceiptAt', 'removeAllReceipts',
      'getTransactionDatesForMonth', 'addSplitTransaction', 'splitTransaction',
    ]);
    transactions.addTransaction.and.resolveTo('new-id');
    transactions.updateTransaction.and.resolveTo(undefined);
    transactions.getTransactionDatesForMonth.and.returnValue(of(new Map()));
    transactionsSpy = transactions;

    const currency = jasmine.createSpyObj('CurrencyService', ['getSupportedCurrencies', 'getCurrencyInfo']);
    currency.getSupportedCurrencies.and.returnValue([
      { code: 'USD', name: 'US Dollar', symbol: '$' },
      { code: 'EUR', name: 'Euro', symbol: '€' },
    ]);
    currency.getCurrencyInfo.and.callFake((code: string) => ({ code, nameKey: code, symbol: code }));

    const tagSuggest = jasmine.createSpyObj<TagSuggestionService>('TagSuggestionService', ['suggest']);
    tagSuggest.suggest.and.resolveTo([[]]);
    const grounding = jasmine.createSpyObj<GroundingHistoryService>('GroundingHistoryService', ['recent']);
    grounding.recent.and.resolveTo([]);
    const session = jasmine.createSpyObj<CurrencyChoiceSessionService>(
      'CurrencyChoiceSessionService', ['remember', 'current', 'clear']);
    session.current.and.returnValue(null);
    sessionSpy = session;
    const quota = jasmine.createSpyObj('ReceiptQuotaService', ['canAddImages']);
    quota.canAddImages.and.resolveTo(true);

    await TestBed.configureTestingModule({
      imports: [TransactionFormComponent, ReactiveFormsModule],
      providers: [
        { provide: NotificationService, useValue: notificationsDouble() },
        { provide: TransactionService, useValue: transactions },
        {
          provide: CategoryService,
          useValue: {
            categories: signal<Category[]>([renderExpenseCategory, renderIncomeCategory]),
            expenseCategories: signal<Category[]>([renderExpenseCategory]),
            incomeCategories: signal<Category[]>([renderIncomeCategory]),
            loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
          },
        },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal<User | null>(createUser()) } },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: AIStrategyService, useValue: strategySpy },
        { provide: AIImportService, useValue: jasmine.createSpyObj('AIImportService', ['importFromMultipleImages']) },
        { provide: Router, useValue: Object.assign(jasmine.createSpyObj<Router>('Router', ['navigate']), { url: '/dashboard' }) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: MatDialogRef, useValue: dialogRefSpy },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: ReceiptQuotaService, useValue: quota },
        { provide: ReceiptToNoteService, useValue: jasmine.createSpyObj('ReceiptToNoteService', ['convertReceiptToNote']) },
        { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackTransactionAdd', 'trackAiAssistUsed', 'trackHouseholdAction', 'trackReceiptConfirm']) },
        { provide: TagSuggestionService, useValue: tagSuggest },
        { provide: GroundingHistoryService, useValue: grounding },
        { provide: TagMemoryService, useValue: jasmine.createSpyObj<TagMemoryService>('TagMemoryService', ['remember']) },
        {
          provide: GoalService,
          useValue: {
            goals: signal<Goal[]>([]),
            activeGoals,
            getGoals: jasmine.createSpy('getGoals').and.returnValue(of([])),
          },
        },
        { provide: ReceiptAttemptService, useValue: attemptStub().service },
        { provide: CurrencyChoiceSessionService, useValue: session },
        { provide: PwaService, useValue: { isOnline: online } },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => of(householdIndex) } },
        { provide: LedgerShareService, useValue: jasmine.createSpyObj('LedgerShareService', ['share', 'unshare']) },
        { provide: MAT_DIALOG_DATA, useValue: { mode: 'add' } },
        provideNoMotion(),
        provideNativeDateAdapter(),
      ],
    })
      .overrideComponent(TransactionFormComponent, {
        set: {
          imports: [
            LoadingSpinnerComponent,
            DialogHeaderComponent,
            CommonModule,
            ReactiveFormsModule,
            MatDialogModule,
            MatFormFieldModule,
            MatInputModule,
            MatSelectModule,
            MatDatepicker,
            MatDatepickerInput,
            MatDatepickerToggle,
            MatButtonModule,
            MatButtonToggleModule,
            MatIconModule,
            MatProgressSpinnerModule,
            MatChipsModule,
            MatTooltipModule,
            TranslatePipe,
            CategoryGlyphPipe,
            CdkTextareaAutosize,
            OpenFlagTooltipDirective,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
  });

  it('titles itself and labels its submit for adding', () => {
    render({ mode: 'add' });

    expect(text('.dialog-header-text')).toContain('transactions.addTransaction');
    expect(submit().textContent).toContain('transactions.addTransaction');
    expect(submit().querySelector('mat-icon')?.textContent?.trim()).toBe('add');
  });

  it('titles itself and labels its submit for editing', () => {
    render({ mode: 'edit', transaction: createTransaction({ description: 'Coffee', amount: 4.5 }) });

    expect(text('.dialog-header-text')).toContain('transactions.editTransaction');
    expect(submit().textContent).toContain('transactions.saveChanges');
    expect(submit().querySelector('mat-icon')?.textContent?.trim()).toBe('save');
  });

  describe('the amount a scan doubted', () => {
    const flag = () => el().querySelector<HTMLElement>('.amount-field .verify-flag');
    const scan = async (row: Partial<ProcessedTransaction>): Promise<void> => {
      strategySpy.processReceipt.and.resolveTo({
        transactions: [{
          date: new Date(), description: 'Cafe', amount: 12, type: 'expense', currency: 'USD',
          confidence: 0.9, source: 'cloud', ...row,
        }],
        source: row.source ?? 'cloud',
        confidence: 0.9,
        processingTimeMs: 1,
      });
      await (component as unknown as { scanReceipt: (f: File) => Promise<void> })
        .scanReceipt(new File(['x'], 'r.jpg', { type: 'image/jpeg' }));
      fixture.detectChanges();
    };

    it("says beside the field why the device's parser doubted the total", async () => {
      render();
      await scan({ source: 'native', fieldConfidence: { amount: 0.6 }, fieldDoubt: { amount: 'tender' } });

      expect(flag()?.getAttribute('aria-label')).toBe('import.verifyAmountTender');
    });

    const DOUBTED_SCANS = [
      { source: 'native', fieldDoubt: { amount: 'tender', date: 'unread' } },
      { source: 'cloud', fieldDoubt: { amount: 'itemSum', date: 'unread' } },
    ] as const;

    for (const { source, fieldDoubt } of DOUBTED_SCANS) {
      it(`loses its grade and reason once another amount is typed over a ${source} scan, and the date keeps its own`, async () => {
        render();
        await scan({ source, fieldConfidence: { amount: 0.5, date: 0 }, fieldDoubt });
        expect(flag()).withContext("the scan's own patch keeps the grades it sets").not.toBeNull();
        expect(component.scanFieldDoubt()).toEqual(fieldDoubt);

        type('amount', '20');

        expect(flag()).toBeNull();
        expect(component.scanFieldConfidence()).toEqual({ date: 0 });
        expect(component.scanFieldDoubt()).toEqual({ date: 'unread' });

        type('amount', '12');
        expect(flag()).withContext('the scanned figure typed back is an answer too').toBeNull();
      });
    }

    it('leaves nothing behind once its grade and reason were the only ones', async () => {
      render();
      await scan({ fieldConfidence: { amount: 0.5 }, fieldDoubt: { amount: 'itemSum' } });

      type('amount', '20');

      expect(component.scanFieldConfidence()).toBeNull();
      expect(component.scanFieldDoubt()).toBeNull();
    });

    it('stays doubted while the field still holds the scanned figure', async () => {
      render();
      await scan({ fieldConfidence: { amount: 0.5 }, fieldDoubt: { amount: 'itemSum' } });

      type('amount', '12.00');

      expect(flag()).not.toBeNull();
      expect(component.scanFieldDoubt()).toEqual({ amount: 'itemSum' });
    });

    it('takes the grades of a scan made after a typed amount, whether or not it reads the figure standing in the field', async () => {
      render();
      for (const amount of [12, 12, 15]) {
        type('amount', '12');
        await scan({
          source: 'native', amount, fieldConfidence: { amount: 0.6 }, fieldDoubt: { amount: 'discount' },
        });

        expect(flag()?.getAttribute('aria-label')).withContext(`${amount}`).toBe('import.verifyAmountDiscount');
        expect(component.scanFieldConfidence()).toEqual({ amount: 0.6 });
      }
    });
  });

  describe('the submit button', () => {
    for (const mode of ['add', 'edit'] as const) {
      const words = mode === 'add' ? 'transactions.addTransaction' : 'transactions.saveChanges';
      const data = mode === 'add'
        ? { mode } as const
        : { mode, transaction: createTransaction({ description: 'Coffee', amount: 4.5 }) } as const;

      for (const scale of [1, 1.3]) {
        it(`holds its ${mode} glyph in the icon slot, level with its words, at text size ${scale}`, () => {
          render(data);
          if (scale === 1.3) atExtraLarge(fixture);
          expectGlyphInIconSlot(el(), submit(), `${mode} submit at ${scale}`);
        });
      }

      it(`names the ${mode} button by its words alone`, () => {
        render(data);
        expect(accessibleName(submit())).toBe(words);
      });

      it(`shows no glyph while the ${mode} save runs, the spinner first in the label`, () => {
        render(data);
        component.isSubmitting.set(true);
        fixture.detectChanges();

        const label = submit().querySelector('.mdc-button__label') as HTMLElement;
        const spinner = submit().querySelector('mat-spinner') as HTMLElement;
        expect(submit().querySelector('mat-icon')).toBeNull();
        expect(spinner.parentElement).toBe(label);
        expect(label.firstElementChild).toBe(spinner);
      });
    }
  });

  it('fills the fields from the transaction it is editing', () => {
    render({
      mode: 'edit',
      transaction: createTransaction({ description: 'Coffee', amount: 4.5, currency: 'USD' }),
    });

    expect(field('description').value).toBe('Coffee');
    expect(field('amount').value).toBe('4.5');
  });

  it('keeps submit locked until the form is actually fillable', () => {
    render();
    expect(submit().disabled).toBeTrue();

    type('amount', '12.5');
    type('description', 'Groceries');
    component.form.get('categoryId')?.setValue('food');
    fixture.detectChanges();

    expect(submit().disabled).toBeFalse();
  });

  it('names each missing requirement in its own field', () => {
    render();
    expect(errors()).toEqual([]);

    type('amount', '');
    type('description', '');
    component.form.get('categoryId')?.markAsTouched();
    component.form.get('categoryId')?.setValue('');
    fixture.detectChanges();

    expect(errors()).toContain('transactions.required');
    expect(errors()).toContain('transactions.categoryRequired');
  });

  it('refuses a non-positive amount in the field itself', () => {
    render();

    type('amount', '-5');

    expect(errors()).toContain('transactions.mustBePositive');
  });

  it('says a date it cannot read is not one, in the date field alone', () => {
    render();
    expect(errors()).toEqual([]);

    type('date', 'not a date');

    expect(errors()).toEqual(['datepicker.dateInvalid']);
  });

  it('still names the date as required once its text is cleared (pin)', () => {
    render();

    type('date', '');

    expect(errors()).toEqual(['transactions.dateRequired']);
  });

  it('swaps the category list when the type toggle is flipped', () => {
    render();
    expect(categoryOptions()).toEqual(['food']);

    toggle('income').click();
    fixture.detectChanges();

    expect(component.form.get('type')?.value).toBe('income');
    expect(categoryOptions()).toEqual(['salary']);
  });

  it('sizes each category option icon at --text-xl, a square of it', () => {
    render();

    const icons = Array.from(openCategoryPanel().querySelectorAll<HTMLElement>('mat-option mat-icon'));
    expect(icons.length).toBe(1);
    const expected = tokenValue('--text-xl', 'font-size');
    const style = getComputedStyle(icons[0]);
    expect(style.fontSize).toBe(expected);
    expect(style.width).toBe(expected);
    expect(style.height).toBe(expected);
  });

  it('offers both receipt affordances while an engine is available', () => {
    render();

    expect(el().querySelector('.scan-receipt-btn')?.textContent).toContain('ai.scanReceipt');
    expect(el().querySelector('.long-receipt-btn')?.textContent).toContain('ai.longReceipt');
    expect(el().querySelector('input[type="file"][accept="image/*"]')).not.toBeNull();
  });

  it('hides the whole receipt section when no engine is available', () => {
    strategySpy.hasAnyEngine.and.returnValue(false);
    render();

    expect(el().querySelector('.receipt-scanner-section')).toBeNull();
    expect(el().querySelector('.scan-receipt-btn')).toBeNull();
  });

  it('flags a doubted reading beside the field it belongs to', () => {
    render();
    expect(el().querySelector('.verify-flag')).toBeNull();

    component.scanFieldConfidence.set({ amount: 0.2 });
    fixture.detectChanges();

    const flag = el().querySelector('.verify-flag') as HTMLElement;
    expect(flag).not.toBeNull();
    expect(flag.closest('.amount-field')).not.toBeNull();
    expect(flag.getAttribute('aria-label')).toBe(component.verifyFieldTooltip('amount'));
  });

  it("leaves the amount's and the date's verify flags heard, each named by its own sentence", () => {
    render();

    component.scanFieldConfidence.set({ amount: 0.2, date: 0.2 });
    fixture.detectChanges();

    for (const name of ['amount', 'date'] as const) {
      const flag = field(name).closest('mat-form-field')!.querySelector('.verify-flag');
      expect(flag).withContext(`the ${name}'s flag shows`).not.toBeNull();
      expect(flag!.getAttribute('aria-hidden')).withContext(`the ${name}'s flag is not hidden`).toBe('false');
      expect(flag!.getAttribute('role')).withContext(`the ${name}'s flag is an image`).toBe('img');
      expect(component.verifyFieldTooltip(name)).withContext(`the ${name}'s sentence`).toContain('import.verify');
      expect(flag!.getAttribute('aria-label'))
        .withContext(`the ${name}'s flag is named by its sentence`)
        .toBe(component.verifyFieldTooltip(name));
    }
  });

  it('stands each flag the keyboard can reach 24px tall, hit 11px above and below its middle, and moves nothing in its field', () => {
    render();
    component.scanFieldConfidence.set({ amount: 0.2, date: 0.2 });
    fixture.detectChanges();
    const flags = Array.from(el().querySelectorAll<HTMLElement>('.verify-flag[tabindex="0"]'));
    expect(flags.length).withContext("the amount's flag and the date's").toBe(2);

    for (const flag of flags) {
      const name = flag.getAttribute('aria-label')!;
      flag.scrollIntoView({ block: 'center' });
      const outer = flag.closest<HTMLElement>('mat-form-field')!;
      const parts = [outer, ...Array.from(outer.querySelectorAll<HTMLElement>('input, .mat-mdc-form-field-icon-suffix, mat-datepicker-toggle'))];
      const stand = () => parts.map(part => {
        const { top, left, width, height } = part.getBoundingClientRect();
        return [top, left, width, height];
      });
      const box = flag.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      expect(box.width).withContext(`${name}: width`).toBeGreaterThanOrEqual(24);
      expect(box.height).withContext(`${name}: height`).toBeGreaterThanOrEqual(24);
      for (const reach of [-11, 11]) {
        expect(document.elementFromPoint(x, y + reach)).withContext(`${name}: ${reach}px from its middle`).toBe(flag);
      }

      const standing = stand();
      flag.style.paddingBlock = '0';
      flag.style.marginBlock = '0';
      const bare = flag.getBoundingClientRect();
      expect(stand()).withContext(`${name}: the field, with the flag's line as tall as its glyph`).toEqual(standing);
      expect(bare.top + bare.height / 2).withContext(`${name}: the glyph's middle`).toBeCloseTo(y, 1);
      flag.removeAttribute('style');
    }
  });

  it('leaves the flag off a reading the scan was confident about', () => {
    render();

    component.scanFieldConfidence.set({ amount: 0.95 });
    fixture.detectChanges();

    expect(el().querySelector('.verify-flag')).toBeNull();
  });

  it("opens the amount flag's sentence when the keyboard reaches it", async () => {
    render();
    component.scanFieldConfidence.set({ amount: 0.2 });
    fixture.detectChanges();

    const flag = el().querySelector('.amount-field .verify-flag') as HTMLElement | null;
    expect(flag).withContext('the amount flag renders for a doubted amount').not.toBeNull();
    expect(flag!.tabIndex)
      .withContext('the flag is in the tab order: an icon takes no focus of its own, and its sentence is why the figure is marked')
      .toBe(0);
    const tip = fixture.debugElement.query(By.css('.amount-field .verify-flag')).injector.get(MatTooltip);
    expect(tip._isTooltipVisible()).withContext('closed before the keyboard arrives').toBeFalse();

    TestBed.inject(FocusMonitor).focusVia(flag!, 'keyboard');
    await until(() => tip._isTooltipVisible());

    expect(tip._isTooltipVisible()).withContext('keyboard focus opens the sentence').toBeTrue();
    expect(tip.message).toBe(component.verifyFieldTooltip('amount'));
  });

  it("opens the date flag's sentence when the keyboard reaches it", async () => {
    render();
    component.scanFieldConfidence.set({ date: 0.2 });
    fixture.detectChanges();

    const flag = el().querySelector('.verify-flag') as HTMLElement | null;
    expect(flag).withContext('the date flag renders for a doubted date').not.toBeNull();
    expect(flag!.closest('mat-form-field')?.querySelector('[formControlName="date"]'))
      .withContext('the flag stands in the date field')
      .not.toBeNull();
    expect(flag!.tabIndex).withContext('the flag is in the tab order').toBe(0);
    const tip = fixture.debugElement.query(By.css('.verify-flag')).injector.get(MatTooltip);
    expect(tip._isTooltipVisible()).withContext('closed before the keyboard arrives').toBeFalse();

    TestBed.inject(FocusMonitor).focusVia(flag!, 'keyboard');
    await until(() => tip._isTooltipVisible());

    expect(tip._isTooltipVisible()).withContext('keyboard focus opens the sentence').toBeTrue();
    expect(tip.message).toBe(component.verifyFieldTooltip('date'));
  });

  it("flags a doubted type in the checked segment, whose name leads with the flag's sentence", async () => {
    strategySpy.processReceipt.and.resolveTo({
      transactions: [{
        date: new Date(),
        description: 'Harbour Supplies',
        amount: 14.03,
        type: 'expense',
        currency: 'USD',
        confidence: 0.8,
        source: 'native',
        fieldConfidence: { type: 0.3 },
      }],
      source: 'native',
      confidence: 0.8,
      processingTimeMs: 1,
    });
    render();
    const anyTypeFlag = () => el().querySelector('.type-toggle-container .verify-flag') as HTMLElement | null;
    expect(anyTypeFlag()).toBeNull();

    const photo = new File(['refund?'], 'slip.jpg', { type: 'image/jpeg' });
    await component.onReceiptSelected({ target: { files: [photo], value: '' } } as unknown as Event);
    await until(() => !component.isScanning());
    fixture.detectChanges();

    const flag = el().querySelector('mat-button-toggle.mat-button-toggle-checked .verify-flag') as HTMLElement | null;
    expect(flag).withContext('the flag stands where the checked segment shows its trend icon').not.toBeNull();
    expect(component.form.get('type')?.value).toBe('expense');
    expect(flag?.getAttribute('aria-hidden')).toBe('true');
    expect(flag?.getAttribute('role')).toBe(toggle('income').querySelector('mat-icon')?.getAttribute('role') ?? null);
    expect(flag?.hasAttribute('aria-label')).toBeFalse();
    expect(toggle('expense').getAttribute('aria-label')).toBe('import.verifyType. common.expense');
    expect(toggle('income').getAttribute('aria-label')).toBe('common.income');
    expect(toggle('income').querySelector('mat-icon')?.textContent?.trim()).toBe('trending_up');

    toggle('income').click();
    fixture.detectChanges();

    expect(component.form.get('type')?.value).toBe('income');
    expect(anyTypeFlag()).toBeNull();
    expect(toggle('expense').getAttribute('aria-label')).toBe('common.expense');
    expect(toggle('expense').querySelector('mat-icon')?.textContent?.trim()).toBe('trending_down');
  });

  it('names its Expense / Income group', () => {
    render();

    const group = el().querySelector('.type-toggle-container mat-button-toggle-group') as HTMLElement;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(accessibleName(group))
      .withContext("a reader entering the group hears that its segments are the transaction's type before the first of them")
      .toBe('transactions.type');
  });

  describe("the type flag's sentence, opened by the checked segment", () => {
    const sentences = () =>
      Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-tooltip-surface')).map(surface => surface.textContent?.trim());
    const flagTip = () =>
      fixture.debugElement.query(By.css('mat-button-toggle.mat-button-toggle-checked .verify-flag')).injector.get(MatTooltip);

    /** Focuses `target` as a key press does: the browser draws its focus indicator. */
    function focusByKeyboard(target: HTMLElement): void {
      TestBed.inject(FocusMonitor).focusVia(target, 'keyboard');
      expect(document.activeElement).withContext('focus took').toBe(target);
      expect(target.matches(':focus-visible')).withContext('the focus indicator shows, as after a key press').toBeTrue();
    }

    function renderDoubted(): void {
      render();
      component.scanFieldConfidence.set({ type: 0.5 });
      fixture.detectChanges();
      expect(el().querySelector('mat-button-toggle.mat-button-toggle-checked .verify-flag'))
        .withContext('the doubted type flags the checked segment')
        .not.toBeNull();
    }

    it('opens when the keyboard reaches the checked segment, its name as it was and no description beside it, and closes on Escape and when focus leaves', async () => {
      renderDoubted();
      const tip = flagTip();
      const segment = toggle('expense');
      expect(tip._isTooltipVisible()).withContext('closed before the keyboard arrives').toBeFalse();

      focusByKeyboard(segment);
      await until(() => tip._isTooltipVisible());
      fixture.detectChanges();

      expect(tip._isTooltipVisible()).withContext('the sentence, open').toBeTrue();
      expect(sentences()).toEqual([component.verifyFieldTooltip('type')]);
      expect(segment.getAttribute('aria-label')).withContext("the segment's name, the sentence then its type").toBe('import.verifyType. common.expense');
      expect(segment.hasAttribute('aria-describedby')).withContext('no description on the inner button').toBeFalse();
      expect(segment.closest('mat-button-toggle')?.hasAttribute('aria-describedby')).withContext('none on the segment').toBeFalse();
      expect(accessibleDescription(segment)).withContext('nothing the name read is read again').toBe('');

      const keydown = pressKey(segment, 'Escape', { legacyKeyCode: true });
      await until(() => sentences().length === 0);

      expect(sentences()).withContext('Escape closed it').toEqual([]);
      expect(keydown.defaultPrevented).withContext('the press is spent on the sentence').toBeTrue();
      expect(document.activeElement).withContext('focus stays on the segment').toBe(segment);
      expect(dialogRefSpy.close).withContext('the form stays open').not.toHaveBeenCalled();

      focusByKeyboard(field('amount'));
      focusByKeyboard(segment);
      await until(() => tip._isTooltipVisible());
      expect(tip._isTooltipVisible()).withContext('open again when the keyboard comes back').toBeTrue();

      focusByKeyboard(field('amount'));
      await until(() => sentences().length === 0);
      expect(sentences()).withContext('closed when focus leaves').toEqual([]);
    });

    it("stays open and inside the form's scroll area as the toggle scrolls up to its top edge: Material closes an open tooltip that its scroll container comes to clip", async () => {
      renderDoubted();
      const scrollArea = el().querySelector<HTMLElement>('mat-dialog-content')!;
      const typeToggle = el().querySelector<HTMLElement>('mat-button-toggle-group')!;
      for (const [property, value] of [['display', 'block'], ['margin-top', '100px'], ['max-height', '320px'], ['overflow-y', 'auto'], ['padding-top', '100px'], ['padding-bottom', '600px']]) {
        scrollArea.style.setProperty(property, value, 'important');
      }
      const tip = flagTip();
      const surface = (): HTMLElement | null => document.querySelector<HTMLElement>('.mat-mdc-tooltip-surface');
      const roomAbove = (): number => typeToggle.getBoundingClientRect().top - scrollArea.getBoundingClientRect().top;
      const expectInside = (when: string): void => {
        const area = scrollArea.getBoundingClientRect();
        const box = surface()?.getBoundingClientRect();
        expect(box?.top).withContext(`${when}: starts inside the scroll area, not over the title above it`).toBeGreaterThanOrEqual(area.top);
        expect(box?.bottom).withContext(`${when}: ends inside what shows of it`).toBeLessThanOrEqual(Math.min(area.bottom, window.innerHeight));
        expect(box?.top).withContext(`${when}: under the toggle it explains`).toBeGreaterThanOrEqual(typeToggle.getBoundingClientRect().bottom - 8);
      };
      scrollArea.scrollTop += roomAbove() - 80;

      focusByKeyboard(toggle('expense'));
      await until(() => tip._isTooltipVisible());
      fixture.detectChanges();
      await until(() => (surface()?.getBoundingClientRect().height ?? 0) > 0);

      const height = surface()!.getBoundingClientRect().height;
      expect(roomAbove()).withContext('precondition: a sentence fits above the toggle as it opens').toBeGreaterThan(height + 16);
      expect(scrollArea.getBoundingClientRect().top)
        .withContext('precondition: the window has room above the scroll area for a sentence opened above')
        .toBeGreaterThan(height);
      expect(Math.min(scrollArea.getBoundingClientRect().bottom, window.innerHeight) - typeToggle.getBoundingClientRect().bottom)
        .withContext('precondition: the scroll area and the window have room below the toggle for the sentence and the two 8px margins Material keeps under it')
        .toBeGreaterThan(height + 16);
      expectInside('open');

      scrollArea.scrollTop += roomAbove() - 8;
      await new Promise(resolve => setTimeout(resolve, 300));
      fixture.detectChanges();

      expect(roomAbove()).withContext('precondition: the toggle is nearer the top edge than a sentence is tall').toBeLessThan(height);
      expect(tip._isTooltipVisible()).withContext('still open after the scroll').toBeTrue();
      expectInside('scrolled');
    });

    it('goes with the flag when an arrow key checks the other segment', async () => {
      renderDoubted();
      const tip = flagTip();
      focusByKeyboard(toggle('expense'));
      await until(() => tip._isTooltipVisible());
      expect(tip._isTooltipVisible()).withContext('precondition: open').toBeTrue();

      pressKey(toggle('expense'), 'ArrowRight', { legacyKeyCode: true });
      fixture.detectChanges();
      await until(() => sentences().length === 0);

      expect(component.form.get('type')?.value).withContext('the arrow checked the other segment').toBe('income');
      expect(document.activeElement).withContext('focus moved with the check').toBe(toggle('income'));
      expect(el().querySelector('.type-toggle-container .verify-flag')).withContext('the flag left with the answer').toBeNull();
      expect(sentences()).toEqual([]);
    });

    it("opens from the income segment where that is the checked one, as a scanned refund's doubted type stands", async () => {
      render();
      component.form.get('type')?.setValue('income');
      component.scanFieldConfidence.set({ type: 0.5 });
      fixture.detectChanges();
      const flag = fixture.debugElement.query(By.css('mat-button-toggle.income .verify-flag'));
      expect(flag).withContext('the doubted type flags the income segment').not.toBeNull();
      expect(el().querySelectorAll('.type-toggle-container .verify-flag').length).withContext('and no other').toBe(1);
      const tip = flag.injector.get(MatTooltip);
      const segment = toggle('income');

      focusByKeyboard(segment);
      await until(() => tip._isTooltipVisible());
      fixture.detectChanges();

      expect(tip._isTooltipVisible()).withContext('the sentence, open').toBeTrue();
      expect(sentences()).toEqual([component.verifyFieldTooltip('type')]);
      expect(segment.getAttribute('aria-label')).withContext("the segment's name, the sentence then its type").toBe('import.verifyType. common.income');
      expect(segment.hasAttribute('aria-describedby')).withContext('no description on the inner button').toBeFalse();
      expect(segment.closest('mat-button-toggle')?.hasAttribute('aria-describedby')).withContext('none on the segment').toBeFalse();
    });

    it("prevents the default of the lift that ends a long press on the checked segment's flag, so the browser sends the segment no click after the press that read the flag, and of no quick tap's", () => {
      /** One finger's touch event as a browser sends it, answering `at` for its `timeStamp`, which no script can pass in. */
      const touch = (target: Element, type: 'touchstart' | 'touchend', at: number): TouchEvent => {
        const finger = new Touch({ identifier: 1, target, clientX: 4, clientY: 4 });
        const down = type === 'touchstart' ? [finger] : [];
        const event = new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: down, targetTouches: down, changedTouches: [finger] });
        Object.defineProperty(event, 'timeStamp', { value: at });
        target.dispatchEvent(event);
        return event;
      };
      renderDoubted();
      const longPress = TestBed.inject(MAT_TOOLTIP_DEFAULT_OPTIONS).touchLongPressShowDelay ?? 500;
      const flag = el().querySelector('mat-button-toggle.mat-button-toggle-checked .verify-flag') as HTMLElement;
      expect(toggle('expense').contains(flag)).withContext("precondition: the flag stands inside the checked segment's inner button").toBeTrue();

      touch(flag, 'touchstart', 1000);
      const tap = touch(flag, 'touchend', 1100);
      touch(flag, 'touchstart', 3000);
      const lift = touch(flag, 'touchend', 3000 + longPress);
      fixture.detectChanges();

      expect(tap.defaultPrevented).withContext('a quick tap on the flag presses the segment it is part of').toBeFalse();
      expect(lift.defaultPrevented).withContext("the long press's lift").toBeTrue();
      expect(component.form.get('type')?.value).withContext('the type, as it was').toBe('expense');
      expect(el().querySelector('mat-button-toggle.mat-button-toggle-checked .verify-flag')).withContext('the flag, still asking').not.toBeNull();
    });
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each type toggle by the type it shows, its trend or flag glyph no words, at rest and with the scan doubting the type, in ${locale}`, () => {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
      render();
      const t = catalogTranslator(locale, { strict: true });

      const holdEach = (state: string) => {
        for (const [value, key] of [['expense', 'common.expense'], ['income', 'common.income']] as const) {
          const name = accessibleName(toggle(value));
          const runs = shownRuns(toggle(value));
          expect(runs).withContext(`${state}, the ${value} toggle shows one run, its type`).toEqual([t(key)]);
          for (const run of runs) {
            expect(holdsShownWords(name, run, locale)).withContext(`${state}: "${name}" holds "${run}" whole`).toBeTrue();
            expect(name.endsWith(run))
              .withContext(`${state}: "${name}" ends with "${run}", which the flag's sentence before it, naming both types, cannot stand in for`)
              .toBeTrue();
          }
        }
      };
      holdEach('at rest');
      component.scanFieldConfidence.set({ type: 0.5 });
      fixture.detectChanges();
      expect(el().querySelector('mat-button-toggle.mat-button-toggle-checked .verify-flag'))
        .withContext('the doubted type flags the checked toggle')
        .not.toBeNull();
      holdEach('with the type doubted');
    });
  }

  it('tells a part it is one', () => {
    render({
      mode: 'edit',
      transaction: createTransaction({ description: 'Coffee', splitGroupId: 'g1' }),
    });

    expect(text('.split-part-notice')).toBe('transactions.splitPartNotice');
  });

  it('says nothing about parts on a row that is not one', () => {
    render({ mode: 'edit', transaction: createTransaction({ description: 'Coffee' }) });

    expect(el().querySelector('.split-part-notice')).toBeNull();
  });

  it('warns, as an alert, that a split cannot be saved offline', () => {
    render();
    component.splitParts.set([{ categoryId: 'food', amount: 5 }] as never);
    fixture.detectChanges();
    expect(el().querySelector('.split-offline-hint')).toBeNull();

    online.set(false);
    fixture.detectChanges();

    const hint = el().querySelector('.split-offline-hint') as HTMLElement;
    expect(hint).not.toBeNull();
    expect(hint.getAttribute('role')).toBe('alert');
  });

  it('offers the split control on an unlinked row', () => {
    render();

    expect(el().querySelector('app-split-parts')).not.toBeNull();
  });

  it('takes the split control away once a goal is linked', () => {
    render({
      mode: 'edit',
      transaction: createTransaction({ description: 'Coffee', goalId: 'g1' }),
    });

    expect(el().querySelector('app-split-parts')).toBeNull();
  });

  it('closes with nothing from cancel and from the header close', () => {
    render();

    (el().querySelector('.cancel-button') as HTMLButtonElement).click();
    expect(dialogRefSpy.close).toHaveBeenCalledWith(false);

    dialogRefSpy.close.calls.reset();
    (el().querySelector('.dialog-header-close') as HTMLButtonElement).click();
    expect(dialogRefSpy.close).toHaveBeenCalledWith(false);
  });

  it('accepts and dismisses a currency suggestion from its own chip', () => {
    render();
    expect(el().querySelector('.ai-suggestion-container')).toBeNull();

    component.suggestedCurrency.set({ code: 'EUR', reason: 'receipt' } as never);
    fixture.detectChanges();

    (el().querySelector('.suggestion-chip') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.form.get('currency')?.value).toBe('EUR');
    expect(el().querySelector('.suggestion-chip')).toBeNull();

    component.suggestedCurrency.set({ code: 'EUR', reason: 'receipt' } as never);
    fixture.detectChanges();
    (el().querySelector('.suggestion-dismiss') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el().querySelector('.suggestion-chip')).toBeNull();
  });

  describe('the two offers and the dialog close, shown together', () => {
    const pinned = {
      en: ['Dismiss the currency suggestion', 'Dismiss the location suggestion', 'Close'],
      ja: ['通貨の提案を閉じる', '場所の提案を閉じる', '閉じる'],
      tc: ['關閉貨幣建議', '關閉地點建議', '關閉'],
    } as const;
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`read three different names in ${locale}`, () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        render();
        component.suggestedCurrency.set({ code: 'EUR', reason: 'receipt' } as never);
        component.suggestedCoordinates.set({ lat: 3, lng: 4 });
        fixture.detectChanges();

        const dismissals = Array.from(el().querySelectorAll('.ai-suggestion-container .suggestion-dismiss'));
        expect(dismissals.length).withContext('both offers shown').toBe(2);
        const close = el().querySelector('.dialog-header-close') as HTMLElement;
        const names = [...dismissals, close].map(accessibleName);
        expect(new Set(names).size).withContext(`three names: ${names.join(' / ')}`).toBe(3);
        expect(names).withContext('pinned').toEqual([...pinned[locale]]);
        const t = catalogTranslator(locale, { strict: true });
        expect(names).toEqual([
          t('transactions.dismissCurrencySuggestion'),
          t('transactions.dismissPositionSuggestion'),
          t('common.close'),
        ]);
      });
    }
  });

  describe("where a tap on an offer's dismiss lands", () => {
    keepThePageWhereFound();

    it('takes a tap 20px from the centre of each 32px suggestion dismiss, both offers shown', () => {
      render();
      component.suggestedCurrency.set({ code: 'EUR', reason: 'receipt' } as never);
      component.suggestedCoordinates.set({ lat: 3, lng: 4 });
      fixture.detectChanges();

      const dismissals = Array.from(el().querySelectorAll<HTMLElement>('.ai-suggestion-container .suggestion-dismiss'));
      expect(dismissals.length).withContext('both offers shown').toBe(2);
      for (const dismiss of dismissals) {
        const box = dismiss.getBoundingClientRect();
        const label = dismiss.getAttribute('aria-label');
        expect(box.width).withContext(`${label}: its box's width`).toBeCloseTo(32, 0);
        expect(box.height).withContext(`${label}: its box's height`).toBeCloseTo(32, 0);
        expectTapsWithin(dismiss, 40);
      }
    });
  });

  it('withdraws the category chip when the type moves to a side its category does not fit', () => {
    render();
    toggle('income').click();
    component.suggestedCategory.set(renderIncomeCategory);
    fixture.detectChanges();
    expect(text('.suggestion-chip')).withContext('offered on the income side').toContain('salary');

    toggle('expense').click();
    fixture.detectChanges();

    expect(el().querySelector('.suggestion-chip')).toBeNull();
  });

  it('hides the submit spinner behind aria-busy and the saving words as aria-label, the button left enabled', () => {
    render();
    component.isSubmitting.set(true);
    fixture.detectChanges();

    const button = submit();
    expect(button.querySelector('mat-spinner')?.getAttribute('aria-hidden')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('common.saving');
    expect(button.disabled).toBeFalse();
  });

  it("hides the locate spinner behind the button's own aria-label", () => {
    render();
    component.isLocating.set(true);
    fixture.detectChanges();

    const locate = el().querySelector('button[aria-label="transactions.useMyLocation"]') as HTMLElement;
    expect(locate.querySelector('mat-spinner')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('says the submit is busy while it saves, its spinner taking no focus', async () => {
    render();
    expect(submit().getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

    component.isSubmitting.set(true);
    fixture.detectChanges();

    await expectBusyControl(submit(), 'common.saving', 'the submit');
  }, BUSY_CONTROL_TIMEOUT_MS);

  it('says the locate button is busy while it finds the position, its spinner taking no focus', async () => {
    render();
    const locate = el().querySelector('button[aria-label="transactions.useMyLocation"]') as HTMLElement;
    expect(locate.getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

    component.isLocating.set(true);
    fixture.detectChanges();

    await expectBusyControl(locate, 'transactions.useMyLocation', 'the locate button');
  }, BUSY_CONTROL_TIMEOUT_MS);

  it('says a stored receipt is busy while it becomes a note, and that one alone, its spinner taking no focus', async () => {
    render({ mode: 'edit', transaction: createTransaction({ description: 'Coffee' }) });
    component.storedReceipts.set([{ url: ONE_PIXEL, slot: 2 }, { url: ONE_PIXEL, slot: 5 }]);
    fixture.detectChanges();
    const [first, second] = Array.from(el().querySelectorAll<HTMLElement>('button.receipt-preview'));
    expect(second.getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

    component.busyStoredSlot.set(5);
    fixture.detectChanges();

    await expectBusyControl(
      second,
      'receiptImages.imageNumber:{"index":2,"total":2} receiptImages.converting',
      'the receipt being converted'
    );
    expect(first.getAttribute('aria-busy')).withContext('the other receipt').not.toBe('true');
  }, BUSY_CONTROL_TIMEOUT_MS);

  it("hides the converting receipt's arc from assistive technology, and the busy receipt passes axe", async () => {
    render({ mode: 'edit', transaction: createTransaction({ description: 'Coffee' }) });
    component.storedReceipts.set([{ url: ONE_PIXEL, slot: 2 }]);
    component.busyStoredSlot.set(2);
    fixture.detectChanges();
    const receipt = el().querySelector('button.receipt-preview') as HTMLElement;
    const arc = receipt.querySelector('mat-spinner') as HTMLElement;

    expect(arc.getAttribute('aria-hidden')).toBe('true');
    expect(arc.getAttribute('aria-label')).toBeNull();
    expect(summarizeViolations(await runAxe(receipt))).toEqual([]);
  }, BUSY_CONTROL_TIMEOUT_MS);

  it("draws the submit's spinner so it stands out of the button's fill, in both schemes", () => {
    render();
    component.isSubmitting.set(true);
    fixture.detectChanges();

    expectBusyArcSeen(TestBed.inject(ThemeService), submit(), () => fixture.detectChanges(), 'the transaction form submit');
  });

  describe('the scanning veil over a white receipt photo', () => {
    const WHITE: Rgb = [255, 255, 255];
    const placements: [string, string, () => void][] = [
      ['a stored receipt being converted', 'button.receipt-preview', () => {
        render({ mode: 'edit', transaction: createTransaction({ description: 'Coffee' }) });
        component.storedReceipts.set([{ url: ONE_PIXEL, slot: 2 }]);
        component.busyStoredSlot.set(2);
      }],
      ['a pending receipt being scanned', 'div.receipt-preview', () => {
        render();
        component.pendingReceipts.set([
          { file: new File(['x'], 'a.jpg', { type: 'image/jpeg' }), preview: ONE_PIXEL },
        ]);
        component.isScanning.set(true);
      }],
    ];
    for (const [placement, tile, stage] of placements) {
      it(`draws its words at 4.5:1 and its arc at 3:1 for ${placement}, in both schemes`, () => {
        stage();
        fixture.detectChanges();

        for (const scheme of AUDIT_SCHEMES) {
          withScheme(TestBed.inject(ThemeService), scheme, () => {
            fixture.detectChanges();
            const overlay = el().querySelector(`${tile} .scanning-overlay`) as HTMLElement;
            const painted = (computed: string, under: Rgb) => {
              const { rgb, alpha } = channels(computed);
              return compositeOver(rgb, alpha, under);
            };
            const veil = painted(getComputedStyle(overlay).backgroundColor, WHITE);
            expect(ratio(veil, WHITE)).withContext(`${scheme} veil darkens the photo`).toBeGreaterThan(3);

            const words = overlay.querySelector('.spinner-message') as HTMLElement;
            expect(ratio(painted(getComputedStyle(words).color, veil), veil))
              .withContext(`${scheme} words on the veil`)
              .toBeGreaterThanOrEqual(4.5);

            const arcs = Array.from(overlay.querySelectorAll('mat-spinner circle'));
            expect(arcs.length).withContext(`${scheme} arcs`).toBeGreaterThan(0);
            for (const arc of arcs) {
              expect(ratio(painted(getComputedStyle(arc).stroke, veil), veil))
                .withContext(`${scheme} arc on the veil`)
                .toBeGreaterThanOrEqual(3);
            }
          });
        }
      });
    }
  });

  describe('a save that waits for a connection', () => {
    const WAITING = 'Saving… waiting for a connection';
    const NOTICE = "Your transaction will be saved when you're back online.";
    let announcer: jasmine.SpyObj<AnnouncerService>;
    let notifications: jasmine.SpyObj<NotificationService>;
    let issue: () => void;
    let land: () => void;
    const cancel = () => el().querySelector('.cancel-button') as HTMLButtonElement;

    /**
     * The form, filled, in en's words. Its write is held the way the service
     * holds one: `issue` hands the row to Firestore, and `land` is the
     * server's answer.
     */
    function open(
      isOnline: boolean,
      data: { mode: 'add' | 'edit'; transaction?: Transaction } = { mode: 'add' },
      locale: SupportedLocale = 'en'
    ): void {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
      online.set(isOnline);
      const held = (options?: { onIssued?: () => void }) => {
        issue = () => options?.onIssued?.();
        return new Promise<never>(resolve => (land = () => resolve(undefined as never)));
      };
      transactionsSpy.addTransaction.and.callFake((_dto, options) => held(options));
      transactionsSpy.updateTransaction.and.callFake((_id, _dto, options) => held(options));
      render(data);
      announcer = TestBed.inject(AnnouncerService) as jasmine.SpyObj<AnnouncerService>;
      notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      if (data.mode === 'add') {
        type('amount', '12.5');
        type('description', 'Groceries');
        component.form.get('categoryId')?.setValue('food');
        fixture.detectChanges();
      }
    }

    function press(button: HTMLButtonElement): void {
      button.click();
      fixture.detectChanges();
    }

    function issueWrite(): void {
      issue();
      fixture.detectChanges();
    }

    it('names the pressed button by the waiting words once the write is issued, busy and still enabled, with focus left on it', () => {
      open(false);
      submit().focus();

      press(submit());
      issueWrite();

      expect(accessibleName(submit())).toBe(WAITING);
      expect(submit().textContent?.trim()).withContext('the words shown').toBe(WAITING);
      expect(submit().getAttribute('aria-busy')).toBe('true');
      expect(submit().hasAttribute('disabled')).withContext('disabled').toBeFalse();
      expect(submit().getAttribute('aria-disabled')).withContext('aria-disabled').not.toBe('true');
      expect(submit().querySelector('mat-spinner')?.getAttribute('aria-hidden')).toBe('true');
      expect(document.activeElement).withContext('focus').toBe(submit());
    });

    it('announces the waiting words once, politely', () => {
      open(false);

      press(submit());
      issueWrite();
      online.set(true);
      fixture.detectChanges();
      online.set(false);
      fixture.detectChanges();

      expect(announcer.announce.calls.allArgs()).toEqual([[WAITING]]);
    });

    it('starts no second write when the button is pressed again', () => {
      open(false);

      press(submit());
      press(submit());
      issueWrite();
      press(submit());

      expect(transactionsSpy.addTransaction).toHaveBeenCalledTimes(1);
    });

    it('reads Close on Cancel, which closes the form and says once that the transaction will be saved', () => {
      open(false);
      press(submit());
      issueWrite();

      expect(cancel().textContent?.trim()).toBe('Close');

      press(cancel());
      component.onCancel();

      expect(dialogRefSpy.close.calls.allArgs()).toEqual([[false], [false]]);
      expect(notifications.info.calls.allArgs()).toEqual([[NOTICE]]);
    });

    it("says the same from the header's close", () => {
      open(false);
      press(submit());
      issueWrite();

      press(el().querySelector('app-dialog-header button') as HTMLButtonElement);

      expect(dialogRefSpy.close).toHaveBeenCalledOnceWith(false);
      expect(notifications.info.calls.allArgs()).toEqual([[NOTICE]]);
    });

    it('offline and not yet issued, reads the saving words alone: Cancel unchanged, nothing announced, no notice on closing', () => {
      open(false);
      submit().focus();

      press(submit());

      expect(accessibleName(submit())).toBe('Saving…');
      expect(submit().getAttribute('aria-busy')).toBe('true');
      expect(submit().hasAttribute('disabled')).withContext('disabled').toBeFalse();
      expect(document.activeElement).withContext('focus').toBe(submit());
      expect(cancel().textContent?.trim()).toBe('Cancel');
      expect(announcer.announce).not.toHaveBeenCalled();

      press(cancel());

      expect(dialogRefSpy.close).toHaveBeenCalledOnceWith(false);
      expect(notifications.info).not.toHaveBeenCalled();

      issueWrite();

      expect(accessibleName(submit())).toBe(WAITING);
      expect(cancel().textContent?.trim()).toBe('Close');
      expect(announcer.announce.calls.allArgs()).toEqual([[WAITING]]);
    });

    it('online and issued, reads the saving words alone: Cancel unchanged, nothing announced, no notice on closing', () => {
      open(true);

      press(submit());
      issueWrite();

      expect(accessibleName(submit())).toBe('Saving…');
      expect(submit().getAttribute('aria-busy')).toBe('true');
      expect(cancel().textContent?.trim()).toBe('Cancel');

      press(cancel());

      expect(dialogRefSpy.close).toHaveBeenCalledOnceWith(false);
      expect(announcer.announce).not.toHaveBeenCalled();
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('closes with the result, saying what was saved and nothing of waiting, when the write lands with the form still open', async () => {
      open(false);
      press(submit());
      issueWrite();

      land();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(dialogRefSpy.close).toHaveBeenCalledOnceWith(true);
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.withAction.calls.allArgs().map(([message, action]) => [message, action]))
        .toEqual([['Added Groceries', 'View']]);
      expect(submit().getAttribute('aria-busy')).toBe('false');
      expect(accessibleName(submit())).toBe('Add Transaction');
      expect(cancel().textContent?.trim()).toBe('Cancel');
    });

    it('forgets the last save when the next one starts: not waiting again until its own write is issued', async () => {
      open(false);
      press(submit());
      issueWrite();
      land();
      await fixture.whenStable();
      fixture.detectChanges();

      press(submit());

      expect(accessibleName(submit())).toBe('Saving…');
      expect(cancel().textContent?.trim()).toBe('Cancel');

      issueWrite();

      expect(accessibleName(submit())).toBe(WAITING);
      expect(announcer.announce).toHaveBeenCalledTimes(2);
    });

    it('says the same for an edit once its write is issued', async () => {
      open(false, { mode: 'edit', transaction: createTransaction({ description: 'Coffee', amount: 4.5, categoryId: 'food' }) });

      press(submit());
      await fixture.whenStable();
      fixture.detectChanges();

      expect(transactionsSpy.updateTransaction).toHaveBeenCalledTimes(1);
      expect(accessibleName(submit())).toBe('Saving…');
      expect(cancel().textContent?.trim()).toBe('Cancel');

      issueWrite();

      expect(accessibleName(submit())).toBe(WAITING);
      expect(announcer.announce.calls.allArgs()).toEqual([[WAITING]]);

      press(cancel());

      expect(notifications.info.calls.allArgs()).toEqual([[NOTICE]]);
    });

    it('never waits for a split, which is refused offline before any write', () => {
      open(false);
      component.splitParts.set([{ amount: 2, categoryId: 'food' }]);
      fixture.detectChanges();

      press(submit());

      expect(transactionsSpy.addSplitTransaction).not.toHaveBeenCalled();
      expect(submit().getAttribute('aria-busy')).toBe('false');
      expect(announcer.announce).not.toHaveBeenCalled();
    });

  });

  describe('its action row, opened as a dialog: the row every form has', () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    const ROUND = 1;
    const edit = () => ({
      mode: 'edit' as const,
      transaction: createTransaction({ description: 'Coffee', amount: 4.5, categoryId: 'food' }),
    });

    function pinFace(container: HTMLElement): void {
      container.style.fontFamily = FACE;
      container.style.setProperty('--mat-sys-label-large-font', FACE);
    }

    function buttonsOf(look: ActionRowLook): HTMLElement[] {
      return Array.from(look.row.querySelectorAll<HTMLElement>('.mat-mdc-button-base'));
    }

    /**
     * Material's own row, as the budget and goal forms stand in it: two
     * buttons 40px tall, each as wide as its words, standing 8px apart at
     * the row's end. Chrome names the end placement by another keyword than
     * the one written, so the positions decide, not the string.
     */
    function expectWordWideAtEnd(look: ActionRowLook, name: string): void {
      expect(look.buttons.map(button => button.kind)).withContext(`${name}: Cancel stroked, the submit filled`).toEqual(['stroked', 'filled']);
      for (const button of look.buttons) {
        expect(button.height).withContext(`${name}: ${button.text}'s height`).toBeCloseTo(40, 0);
        expect(button.width).withContext(`${name}: ${button.text} is narrower than the row`).toBeLessThan(look.contentWidth - ROUND);
      }
      const [cancel, submit] = look.buttons;
      expect(submit.start + submit.width).withContext(`${name}: the submit's end edge on the row's end`).toBeCloseTo(look.contentWidth, 0);
      expect(cancel.start).withContext(`${name}: the pair leaves the row's start empty`).toBeGreaterThan(ROUND);
      expect(submit.start - (cancel.start + cancel.width)).withContext(`${name}: the space between the two`).toBeCloseTo(8, 0);
      expect(cancel.top).withContext(`${name}: the two on one line`).toBeCloseTo(submit.top, 0);
    }

    function expectTouchTargets(look: ActionRowLook, name: string): void {
      for (const button of buttonsOf(look)) {
        const target = button.querySelector('.mat-mdc-button-touch-target') as HTMLElement | null;
        expect(target).withContext(`${name}: ${button.textContent?.trim()} has a touch target`).not.toBeNull();
        expect(target?.getBoundingClientRect().height).withContext(`${name}: ${button.textContent?.trim()}'s touch target`).toBeCloseTo(48, 0);
      }
    }

    /** How far a button's content runs past its box, Material's touch target, which overhangs on purpose, left out. */
    function overflow(button: HTMLElement): { across: number; below: number } {
      const target = button.querySelector('.mat-mdc-button-touch-target') as HTMLElement | null;
      const display = target?.style.display ?? '';
      if (target) target.style.display = 'none';
      try {
        return { across: button.scrollWidth - button.clientWidth, below: button.scrollHeight - button.clientHeight };
      } finally {
        if (target) target.style.display = display;
      }
    }

    function expectHeldWithin(look: ActionRowLook, name: string, words?: string): void {
      const submit = look.row.querySelector('.submit-button') as HTMLElement;
      const box = submit.getBoundingClientRect();
      const spinner = submit.querySelector('mat-spinner') as HTMLElement | null;
      expect(spinner).withContext(`${name}: the submit shows its spinner`).not.toBeNull();
      const drawn = spinner!.getBoundingClientRect();
      expect(drawn.left).withContext(`${name}: the spinner's left`).toBeGreaterThanOrEqual(box.left - 0.5);
      expect(drawn.right).withContext(`${name}: the spinner's right`).toBeLessThanOrEqual(box.right + 0.5);
      if (words !== undefined) {
        expect(submit.textContent?.trim()).withContext(`${name}: the waiting words`).toBe(words);
      }
      const { across, below } = overflow(submit);
      expect(across).withContext(`${name}: the submit's content across`).toBeLessThanOrEqual(0);
      expect(below).withContext(`${name}: the submit's content below`).toBeLessThanOrEqual(0);
    }

    /** The phone rule laid inline on the row while `read` runs, as `stackedLook` lays it, then taken away. */
    function underPhoneRule(row: HTMLElement, read: () => void): void {
      const rule = phoneStackRule();
      expect(rule).withContext('the phone rule').toBeDefined();
      expect(row.matches(rule!.selectorText)).withContext('the phone rule takes the row').toBeTrue();
      const before = row.style.cssText;
      row.style.cssText = rule!.style.cssText;
      try {
        read();
      } finally {
        row.style.cssText = before;
      }
    }

    for (const [mode, data] of [
      ['adding', () => ({ mode: 'add' as const })],
      ['editing', edit],
    ] as const) {
      it(`gives its actions the shared row, Material's 40px buttons each as wide as its words at the row's end, ${mode}`, async () => {
        await readDialogActions(TransactionFormComponent, { ...dialogSize('form'), data: data() }, container => {
          pinFace(container);
          const look = actionRowLook(container);
          expectSharedRow(look, `the transaction form, ${mode}`);
          expectWordWideAtEnd(look, `the transaction form, ${mode}`);
          expectTouchTargets(look, `the transaction form, ${mode}`);
        });
      });

      it(`stacks its two actions on one edge under the phone rule, Cancel first, ${mode}`, async () => {
        await readDialogActions(TransactionFormComponent, { ...dialogSize('form'), data: data() }, container => {
          pinFace(container);
          const look = stackedLook(container);
          expectStacked(look, `the transaction form, ${mode}`);
          const cascaded = cascadedStackLook(container);
          expect([cascaded.stacks, cascaded.flexDirection, cascaded.padding])
            .withContext(`the transaction form, ${mode}, in a 320px window through the cascade: taken by the phone rule, a column, its padding`)
            .toEqual([true, 'column', { top: 12, right: 16, bottom: 12, left: 16 }]);
          expect(look.buttons.map(button => button.kind)).withContext('Cancel above, the submit below').toEqual(['stroked', 'filled']);
          expectTouchTargets(look, `the transaction form stacked, ${mode}`);
        });
      });
    }

    it("holds what the budget and goal forms' cases hold, through the same helpers (the shared padding, a stroked way out and the same stack), and beyond them Material's 40px height and the row's end", async () => {
      await readDialogActions(TransactionFormComponent, { ...dialogSize('form'), data: { mode: 'add' } }, container => {
        pinFace(container);
        const look = actionRowLook(container);
        const stacked = stackedLook(container);
        expectSharedRow(look, 'the transaction form');
        expect(look.flexDirection).withContext("the row's direction").toBe('row');
        expect(look.buttons[0].kind).withContext('its way out').toBe('stroked');
        expectStacked(stacked, 'the transaction form');
        expectWordWideAtEnd(look, 'the transaction form');
      });
    });

    it('keeps the shared row while it submits, the spinner held inside the submit', async () => {
      await readDialogActions(
        TransactionFormComponent,
        { ...dialogSize('form'), data: { mode: 'add' } },
        container => {
          pinFace(container);
          const look = actionRowLook(container);
          expectSharedRow(look, 'submitting');
          expectWordWideAtEnd(look, 'submitting');
          expectHeldWithin(look, 'submitting');
        },
        instance => instance.isSubmitting.set(true)
      );
    });

    /**
     * The waiting words each catalog gives the submit, and whether, at 320px
     * under the phone rule, they still sit on one line in Material's 40px
     * button. en's run to two lines there, and the button grows to hold
     * them, as the app lets every Material button do.
     */
    const WAITING_AT_320 = { en: 'two lines', ja: 'one line', tc: 'one line' } as const;

    function waitForConnection(instance: TransactionFormComponent): void {
      instance.isSubmitting.set(true);
      (instance as unknown as { issued: WritableSignal<boolean> }).issued.set(true);
    }

    function expectWordsInside(look: ActionRowLook, name: string): void {
      for (const button of buttonsOf(look)) {
        const label = button.textContent?.trim();
        const box = button.getBoundingClientRect();
        const words = (button.querySelector('.mdc-button__label') as HTMLElement).getBoundingClientRect();
        expect(words.left).withContext(`${name}: ${label}: words' left, px`).toBeGreaterThanOrEqual(box.left);
        expect(words.right).withContext(`${name}: ${label}: words' right, px`).toBeLessThanOrEqual(box.right);
        expect(words.top).withContext(`${name}: ${label}: words' top, px`).toBeGreaterThanOrEqual(box.top);
        expect(words.bottom).withContext(`${name}: ${label}: words' bottom, px`).toBeLessThanOrEqual(box.bottom);
      }
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`keeps the shared row while it waits for a connection, the spinner and the waiting words held inside the submit, in ${locale}`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        online.set(false);
        const words = catalogTranslator(locale, { strict: true })('common.savingWaiting');

        await readDialogActions(
          TransactionFormComponent,
          { ...dialogSize('form'), data: { mode: 'add' } },
          container => {
            pinFace(container);
            const look = actionRowLook(container);
            expectSharedRow(look, `waiting, ${locale}`);
            expectWordWideAtEnd(look, `waiting, ${locale}`);
            expectHeldWithin(look, `waiting, ${locale}`, words);
            expectWordsInside(look, `waiting, ${locale}`);
          },
          waitForConnection
        );
      });

      const lines = WAITING_AT_320[locale];
      it(`keeps the waiting words whole inside the stacked actions of a 320px dialog, on ${lines} in ${locale}: ${
        lines === 'one line' ? "both buttons Material's 40px" : 'Close 40px, the submit as tall as its two lines and its padding'
      }`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        online.set(false);
        const words = catalogTranslator(locale, { strict: true })('common.savingWaiting');

        await readDialogActions(
          TransactionFormComponent,
          { width: '320px', data: { mode: 'add' } },
          container => {
            pinFace(container);
            const name = `waiting at 320px, ${locale}`;
            expectStacked(stackedLook(container), name);
            underPhoneRule(actionRowLook(container).row, () => {
              const stacked = actionRowLook(container);
              const [close, submit] = stacked.buttons;
              expect(close.height).withContext(`${name}: ${close.text}'s height`).toBeCloseTo(40, 0);
              if (lines === 'one line') {
                expect(submit.height).withContext(`${name}: ${submit.text}'s height`).toBeCloseTo(40, 0);
              } else {
                const button = stacked.row.querySelectorAll<HTMLElement>('button')[1];
                const label = button.querySelector('.mdc-button__label') as HTMLElement;
                const drawn = getComputedStyle(button);
                const line = parseFloat(getComputedStyle(label).lineHeight);
                const held = label.getBoundingClientRect().height;
                expect(textLines(label)).withContext(`${name}: the lines ${submit.text} takes`).toBe(2);
                expect(held).withContext(`${name}: the label's height, two lines of ${line}px and under a third`).toBeGreaterThanOrEqual(2 * line);
                expect(held).withContext(`${name}: the label's height, two lines of ${line}px and under a third`).toBeLessThan(3 * line);
                expect(submit.height)
                  .withContext(`${name}: ${submit.text}'s height, its two lines (${held}px) and its own padding, no more`)
                  .toBeCloseTo(held + parseFloat(drawn.paddingTop) + parseFloat(drawn.paddingBottom) + parseFloat(drawn.borderTopWidth) + parseFloat(drawn.borderBottomWidth), 0);
                expect(submit.height).withContext(`${name}: ${submit.text} grows to hold two lines`).toBeGreaterThan(40 + 0.5);
              }
              expectHeldWithin(stacked, name, words);
              expectWordsInside(stacked, name);
            });
          },
          waitForConnection
        );
      });
    }
  });

  it('gives its content the room of a notice lifted over its action row, past the padding its own stylesheet sets', async () => {
    render();
    const host = el();
    host.id = 'the-open-form';
    host.style.cssText = 'display: block; position: fixed; inset: auto 0 0 0';
    const open = {
      id: host.id,
      getState: () => MatDialogState.OPEN,
      beforeClosed: () => of(),
    };
    const injector = createEnvironmentInjector(
      [
        NotificationService,
        MatSnackBar,
        { provide: MatDialog, useValue: { openDialogs: [open], afterOpened: of() } },
      ],
      TestBed.inject(EnvironmentInjector)
    );
    const content = host.querySelector<HTMLElement>('.dialog-content')!;
    const before = parseFloat(getComputedStyle(content).paddingBottom);
    expect(before).withContext("the form's own padding, px").toBeGreaterThan(0);

    injector.get(NotificationService).error('Could not save');
    TestBed.tick();
    await afterTwoFrames();

    const notice = document.querySelector<HTMLElement>('.mat-mdc-snack-bar-container')!;
    expect(notice.style.marginBottom).withContext('the premise: the notice, lifted over the row').not.toBe('');
    expect(getComputedStyle(content).paddingBottom)
      .withContext("the form's own padding, the notice's height and 8px on either side of it")
      .toBe(`${before + notice.offsetHeight + 16}px`);

    injector.destroy();
    expect(getComputedStyle(content).paddingBottom).withContext('once the notice has gone').toBe(`${before}px`);
  });

  describe('the type toggle when the scan doubts the type', () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    /**
     * The form in a column as wide as the dialog it opens in. Karma never
     * loads the dialog container's stylesheet, so the content's block display
     * and padding are set here, and the face is pinned as docs/testing.md
     * *Karma serves no fonts* says. Under 480px the form's own rule pads the
     * content 16px `!important`; Karma's window is wider, so that padding is
     * set inline the same way.
     */
    function renderInColumn(hostWidth: number, padding: string, important: boolean): void {
      render();
      const host = el();
      host.style.display = 'block';
      host.style.width = `${hostWidth}px`;
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
      const content = host.querySelector('.dialog-content') as HTMLElement;
      content.style.display = 'block';
      content.style.setProperty('padding', padding, important ? 'important' : '');
      fixture.detectChanges();
    }

    const group = () => el().querySelector('.type-toggle') as HTMLElement;
    /** The checked segment's own word, not the segment: the part that must not slide. */
    const checkedLabel = () =>
      el().querySelector('mat-button-toggle.mat-button-toggle-checked .mat-button-toggle-label-content > span') as HTMLElement;
    const stand = () => ({ group: group().getBoundingClientRect(), label: checkedLabel().getBoundingClientRect() });

    const columns = [
      { where: 'in the 500px dialog', hostWidth: 500, padding: '24px', important: false },
      { where: 'at a 375px phone', hostWidth: 375, padding: '16px', important: true },
    ] as const;

    const textSizes = [
      { size: 'the default text size', large: false },
      { size: 'Extra large', large: true },
    ] as const;

    for (const { where, hostWidth, padding, important } of columns) {
      for (const { size, large } of textSizes) {
        it(`keeps the toggle group and the checked segment's label where they stood when the type flag appears, ${where} at ${size}`, () => {
          renderInColumn(hostWidth, padding, important);
          if (large) atExtraLarge(fixture);
          const before = stand();
          expect(before.group.width).withContext('the group at its 320px cap').toBe(320);
          expect(el().querySelector('.type-toggle-container .verify-flag')).toBeNull();

          component.scanFieldConfidence.set({ type: 0.5 });
          fixture.detectChanges();

          const flag = el().querySelector('mat-button-toggle.mat-button-toggle-checked .verify-flag') as HTMLElement | null;
          expect(flag).withContext('the flag stands in the checked segment').not.toBeNull();
          const after = stand();
          expect(after.group.left).withContext('the group, left').toBeCloseTo(before.group.left, 1);
          expect(after.group.width).withContext('the group, width').toBeCloseTo(before.group.width, 1);
          expect(after.label.left).withContext("the checked segment's label, left").toBeCloseTo(before.label.left, 1);
          expect(after.label.width).withContext("the checked segment's label, width").toBeCloseTo(before.label.width, 1);
          if (flag) {
            const drawn = flag.getBoundingClientRect();
            expect(drawn.left).withContext('the flag, left of the group').toBeGreaterThanOrEqual(after.group.left);
            expect(drawn.right).withContext('the flag, right of the group').toBeLessThanOrEqual(after.group.right);
            expect(drawn.top).withContext('the flag, top of the group').toBeGreaterThanOrEqual(after.group.top);
            expect(drawn.bottom).withContext('the flag, bottom of the group').toBeLessThanOrEqual(after.group.bottom);
          }
        });
      }
    }

    describe('in the 288px row a 320px phone leaves it, 16px of padding a side', () => {
      const PHONE = 320;
      const segments = () => Array.from(el().querySelectorAll<HTMLElement>('.type-toggle mat-button-toggle'));
      const tick = (segment: HTMLElement) => segment.querySelector('.mat-button-toggle-checkbox-wrapper') as HTMLElement | null;
      const word = (segment: HTMLElement) => segment.querySelector('.mat-button-toggle-label-content > span') as HTMLElement;
      const textSizes = [
        { size: 'the default text size', scale: FONT_SCALES[0], tight: false },
        { size: 'Large', scale: FONT_SCALES[1], tight: false },
        { size: 'Extra large', scale: FONT_SCALES[2], tight: true },
      ] as const;

      function renderAt(hostWidth: number, scale: number, locale: 'en' | 'ja' | 'tc'): void {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        renderInColumn(hostWidth, '16px', true);
        TestBed.inject(AccessibilityService).setFontScale(scale);
        fixture.detectChanges();
        settleAnimations(document);
      }

      for (const locale of ['en', 'ja', 'tc'] as const) {
        for (const { size, scale, tight } of textSizes) {
          it(`holds both segments whole in the group with either checked, each glyph one and a half of the root, in ${locale} at ${size}`, () => {
            renderAt(PHONE, scale, locale);
            expect(group().parentElement?.getBoundingClientRect().width).withContext('the row, px').toBeCloseTo(288, 0);

            for (const checked of segments()) {
              (checked.querySelector('.mat-button-toggle-button') as HTMLElement).click();
              fixture.detectChanges();
              settleAnimations(document);
              const name = `${word(checked).textContent?.trim()} checked`;

              expect(checked.classList).withContext(name).toContain('mat-button-toggle-checked');
              expect(group().getBoundingClientRect().width)
                .withContext(`${name}: the group against its row`)
                .toBeLessThanOrEqual(288.5);
              for (const segment of segments()) {
                expectLabelWhole(group(), segment, name);
                const label = segment.querySelector('.mat-button-toggle-label-content') as HTMLElement;
                expect(brokenWords(label)).withContext(`${name}: words split across lines`).toEqual([]);
                const glyph = segment.querySelector('mat-icon') as HTMLElement;
                expectGlyphSquare(glyph, 24 * scale, `${name}: a segment's glyph`);
                expectIconHeld(segment, glyph, `${name}: a segment's glyph`, { across: 1, down: 1 });
              }
            }
          });

          it(`${tight ? 'drops the tick and sets the checked word at weight 600' : 'keeps the tick and the checked word at weight 500'}, in ${locale} at ${size}`, () => {
            renderAt(PHONE, scale, locale);
            const checked = segments().find(segment => segment.classList.contains('mat-button-toggle-checked'));
            expect(checked).withContext('a segment is checked').toBeDefined();
            if (!checked) return;
            const mark = tick(checked);

            if (tight) {
              expect(mark === null || getComputedStyle(mark).display === 'none').withContext('the tick is not drawn').toBeTrue();
              expect(getComputedStyle(checked.querySelector('.mat-button-toggle-button') as HTMLElement).paddingInlineStart)
                .withContext("the room Material keeps for the tick")
                .toBe('0px');
              expect(getComputedStyle(word(checked)).fontWeight).withContext("the checked segment's word").toBe('600');
              const other = segments().find(segment => segment !== checked) as HTMLElement;
              expect(getComputedStyle(word(other)).fontWeight).withContext("the other segment's word").toBe('500');
            } else {
              expect(mark && getComputedStyle(mark).display).withContext('the tick is drawn').not.toBe('none');
              expect(getComputedStyle(word(checked)).fontWeight).withContext("the checked segment's word").toBe('500');
            }
          });
        }
      }

      it("keeps the checked segment's word where it stood when the type flag appears, at Extra large", () => {
        renderAt(PHONE, FONT_SCALES[2], 'en');
        const before = stand();

        component.scanFieldConfidence.set({ type: 0.5 });
        fixture.detectChanges();

        const flag = el().querySelector('mat-button-toggle.mat-button-toggle-checked .verify-flag') as HTMLElement | null;
        expect(flag).withContext('the flag stands in the checked segment').not.toBeNull();
        const after = stand();
        expect(after.group.width).withContext('the group, width').toBeCloseTo(before.group.width, 1);
        expect(after.label.left).withContext("the checked segment's word, left").toBeCloseTo(before.label.left, 1);
        expect(after.label.width).withContext("the checked segment's word, width").toBeCloseTo(before.label.width, 1);
      });

      it('keeps the tick in the 343px row a 375px phone leaves it, at Extra large', () => {
        renderAt(375, FONT_SCALES[2], 'en');
        const checked = segments().find(segment => segment.classList.contains('mat-button-toggle-checked')) as HTMLElement;
        const mark = tick(checked);
        expect(mark && getComputedStyle(mark).display).withContext('the tick is drawn').not.toBe('none');
        expect(getComputedStyle(word(checked)).fontWeight).withContext("the checked segment's word").toBe('500');
        for (const segment of segments()) expectLabelWhole(group(), segment, 'a 375px phone at Extra large');
      });
    });
  });

  describe('its glyphs beside words, as the text size grows (real template)', () => {
    /** The form with the scan doubting its type, amount and date, and both offers shown: every state that draws one of the glyphs. */
    function renderDoubtedWithBothOffers(): void {
      render();
      component.scanFieldConfidence.set({ type: 0.2, amount: 0.2, date: 0.2 });
      component.suggestedCurrency.set({ code: 'EUR', reason: 'receipt' } as never);
      component.suggestedCoordinates.set({ lat: 3, lng: 4 });
      fixture.detectChanges();
    }

    const fieldFlag = (name: string) => field(name).closest('mat-form-field')?.querySelector<HTMLElement>('.verify-flag') ?? null;
    const fieldBox = (glyph: HTMLElement) => glyph.closest('.mat-mdc-text-field-wrapper') as HTMLElement;
    const dismissGlyph = (index: number) =>
      el().querySelectorAll<HTMLElement>('.ai-suggestion-container .suggestion-dismiss .mat-icon')[index] ?? null;
    const dismissButton = (glyph: HTMLElement) => glyph.closest('.suggestion-dismiss') as HTMLElement;

    const glyphs = [
      { name: "the amount field's verify flag", size: 16, large: 20.8, holder: "the field's box", find: () => fieldFlag('amount'), holderOf: fieldBox },
      { name: "the date field's verify flag", size: 16, large: 20.8, holder: "the field's box", find: () => fieldFlag('date'), holderOf: fieldBox },
      { name: "the currency offer's dismiss glyph", size: 18, large: 23.4, holder: 'its button', find: () => dismissGlyph(0), holderOf: dismissButton },
      { name: "the location offer's dismiss glyph", size: 18, large: 23.4, holder: 'its button', find: () => dismissGlyph(1), holderOf: dismissButton },
    ] as const;

    for (const { name, size, large, holder, find, holderOf } of glyphs) {
      it(`draws ${name} in a square of ${size}px at the default text size and of ${large}px, 1.3 times it, at Extra large, whole inside ${holder}`, () => {
        renderDoubtedWithBothOffers();
        const glyph = find();
        expect(glyph).withContext(name).not.toBeNull();
        if (!glyph) return;
        const atDefault = overflowOf(holderOf(glyph));
        expectGlyphSquare(glyph, size, 'default text size');

        atExtraLarge(fixture);

        expect(large / size).withContext('the two sizes this case holds, one against the other').toBeCloseTo(1.3, 5);
        expectGlyphSquare(glyph, large, 'Extra large');
        expectIconHeld(holderOf(glyph), glyph, 'Extra large', atDefault);
      });
    }

    it("draws the checked type segment's verify flag in the box of the glyph it stands in for, which is the other segment's glyph's box, at the default text size and at Extra large, whole inside its segment", () => {
      render();
      const segment = () => el().querySelector('mat-button-toggle.mat-button-toggle-checked') as HTMLElement;
      const otherGlyph = () => el().querySelector('mat-button-toggle:not(.mat-button-toggle-checked) mat-icon') as HTMLElement;
      const doubtType = (doubted: boolean) => {
        component.scanFieldConfidence.set(doubted ? { type: 0.2 } : null);
        fixture.detectChanges();
      };
      const textSizes = [
        { size: 'default text size', grow: () => undefined },
        { size: 'Extra large', grow: () => atExtraLarge(fixture) },
      ];

      for (const { size, grow } of textSizes) {
        doubtType(false);
        grow();
        const replaced = segment().querySelector('mat-icon') as HTMLElement;
        expect(replaced.classList).withContext(`${size}: the checked segment's own glyph, before the flag`).not.toContain('verify-flag');
        const stoodInFor = iconBox(replaced);
        const atRest = overflowOf(segment());

        doubtType(true);

        const flag = segment().querySelector<HTMLElement>('.verify-flag');
        expect(flag).withContext(`${size}: the flag stands in the checked segment`).not.toBeNull();
        if (!flag) return;
        expect(iconBox(flag)).withContext(`${size}: the flag's box against the box of the glyph it replaced`).toEqual(stoodInFor);
        expect(iconBox(flag)).withContext(`${size}: the flag's box against the other segment's glyph's`).toEqual(iconBox(otherGlyph()));
        expectGlyphSquare(flag, stoodInFor.fontSize, size);
        expectIconHeld(segment(), flag, size, atRest);
      }
    });

    it("keeps each offer's dismiss its 32px square at Extra large, the glyph whole in its middle", () => {
      renderDoubtedWithBothOffers();
      const buttons = Array.from(el().querySelectorAll<HTMLElement>('.ai-suggestion-container .suggestion-dismiss'));
      expect(buttons.length).withContext('both offers shown').toBe(2);
      const atDefault = buttons.map(button => overflowOf(button));

      atExtraLarge(fixture);

      buttons.forEach((button, index) => {
        const name = `${button.getAttribute('aria-label')}, Extra large`;
        const glyph = button.querySelector('.mat-icon') as HTMLElement;
        const box = button.getBoundingClientRect();
        expect([box.width, box.height]).withContext(`${name}: the button's box, px`).toEqual([32, 32]);
        expectIconHeld(button, glyph, name, atDefault[index]);
        expectIconCentred(button, glyph, name);
      });
    });
  });

  describe('the Shared with control', () => {
    const joined = Timestamp.fromMillis(1_000);
    const HOME = { id: 'h1', name: 'Home', role: 'owner', since: joined, joinedAt: joined };
    const OFFICE = { id: 'h2', name: 'Office', role: 'member', since: joined, joinedAt: Timestamp.fromMillis(2_000) };

    const control = () => el().querySelector('.share-field') as HTMLElement | null;
    const chips = () => Array.from(el().querySelectorAll<HTMLElement>('.share-field mat-chip-option'));
    const note = () => el().querySelector('.share-offline-note') as HTMLElement | null;
    const goalNote = () => el().querySelector('.share-unshare-note') as HTMLElement | null;

    function sharedRow(sharedWith: string[]): Transaction {
      return createTransaction({ id: 'tx-1', categoryId: 'food', description: 'Dinner', sharedWith });
    }

    /**
     * Renders, then waits for the share controls' service to load and list
     * the households, and for the listbox to mark its options from its value,
     * which it does a microtask after they render.
     */
    async function renderListed(
      data: { mode: 'add' | 'edit'; transaction?: Transaction } = { mode: 'add' },
      offersHouseholds = true
    ): Promise<void> {
      render(data);
      await shareTargetsListed(component, offersHouseholds);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('is not there while the account belongs to no household', async () => {
      await renderListed({ mode: 'add' }, false);

      expect(control()).toBeNull();
    });

    it("offers a named chip per live household, in a listbox named for what it chooses", async () => {
      householdIndex = [HOME, OFFICE];
      await renderListed();

      const listbox = control()!.querySelector('mat-chip-listbox') as HTMLElement;
      expect(listbox.getAttribute('aria-label')).toBe('transactions.share.label');
      expect(listbox.getAttribute('aria-multiselectable')).toBe('true');
      expect(chips().map(chip => chip.textContent?.trim())).toEqual(['Home', 'Office']);
      expect(control()!.textContent).toContain('transactions.share.hint');
    });

    it('sits after the goal field and before the tags', async () => {
      householdIndex = [HOME];
      activeGoals.set([{
        id: 'g1', userId: 'u1', kind: 'saving', name: 'Emergency fund', targetAmount: 1000, contributedAmount: 0,
        currency: 'USD', isActive: true, createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      }]);
      await renderListed();

      const tags = el().querySelector('mat-chip-grid')!.closest('mat-form-field')!;
      const goal = el().querySelector('mat-select[formControlName="goalId"]')?.closest('mat-form-field');
      expect(goal).withContext('the goal field is there to sit after').toBeTruthy();
      expect(goal!.compareDocumentPosition(control()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(control()!.compareDocumentPosition(tags) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('starts a new entry with no chip selected', async () => {
      householdIndex = [HOME, OFFICE];
      await renderListed();

      expect(chips().length).toBe(2);
      expect(chips().map(chip => chip.classList.contains('mat-mdc-chip-selected'))).toEqual([false, false]);
    });

    it('starts an edit with the households the row is shared with selected', async () => {
      householdIndex = [HOME, OFFICE];
      await renderListed({ mode: 'edit', transaction: sharedRow(['households/h2']) });

      expect(chips().map(chip => chip.classList.contains('mat-mdc-chip-selected'))).toEqual([false, true]);
    });

    it('gives every chip a 40px target', async () => {
      householdIndex = [HOME, OFFICE];
      await renderListed();

      for (const chip of chips()) {
        expect(chip.getBoundingClientRect().height).withContext(chip.textContent!).toBeGreaterThanOrEqual(40);
      }
    });

    it('says, offline, that the household keeps seeing an unshared row until the device reconnects', async () => {
      householdIndex = [HOME, OFFICE];
      online.set(false);
      await renderListed({ mode: 'edit', transaction: sharedRow(['households/h1']) });
      expect(note()).withContext('nothing unshared yet').toBeNull();

      (chips()[0].querySelector('.mat-mdc-chip-action') as HTMLElement).click();
      fixture.detectChanges();

      expect(component.shareSelection()).toEqual([]);
      expect(note()?.textContent?.trim()).toBe('transactions.share.offlineUnshare');

      online.set(true);
      fixture.detectChanges();
      expect(note()).toBeNull();
    });

    it('says, once a shared household is deselected, that it stops seeing the row and none of its goals count it', async () => {
      householdIndex = [HOME, OFFICE];
      await renderListed({ mode: 'edit', transaction: sharedRow(['households/h1']) });
      expect(goalNote()).withContext('nothing unshared yet').toBeNull();

      (chips()[1].querySelector('.mat-mdc-chip-action') as HTMLElement).click();
      fixture.detectChanges();
      expect(goalNote()).withContext('a share takes nothing out').toBeNull();

      (chips()[0].querySelector('.mat-mdc-chip-action') as HTMLElement).click();
      fixture.detectChanges();
      expect(component.shareSelection()).toEqual(['h2']);
      expect(goalNote()?.textContent?.trim()).toBe('transactions.share.unshareGoalLink');
      expect(note()).withContext('online, the unshare lands at once').toBeNull();
    });
  });

  describe('a currency outside the curated list', () => {
    let open: jasmine.Spy;
    let answer: Subject<string | undefined>;

    const currencySelect = () => el().querySelector('mat-select[formControlName="currency"]') as HTMLElement;
    const shown = () => currencySelect().querySelector('.mat-mdc-select-value-text')?.textContent?.trim();
    const restoreFocus = () => (open.calls.mostRecent().args[1] as { restoreFocus?: unknown }).restoreFocus;
    const fellBack = () => {
      (component as unknown as { scanCurrencyFellBack: boolean }).scanCurrencyFellBack = true;
    };

    /**
     * Renders the form with the open of its own MatDialog spied: rendered, the
     * form imports MatDialogModule and injects that module's MatDialog, not the
     * one this TestBed provides. The answer is a Subject held open past the
     * click, so a case can tell the previous value put back at once from the
     * dialog's later answer, an order a same-tick `of()` would hide.
     */
    function renderWithDialogAnswer(data?: { mode: 'add' | 'edit'; transaction?: Transaction }): void {
      render(data);
      answer = new Subject<string | undefined>();
      open = spyOn(fixture.componentRef.injector.get(MatDialog), 'open')
        .and.returnValue({ afterClosed: () => answer } as never);
    }

    function reply(code: string | undefined): void {
      answer.next(code);
      answer.complete();
      fixture.detectChanges();
    }

    /** The currency select's panel renders into the CDK overlay. */
    function openCurrencyOptions(): HTMLElement[] {
      (currencySelect().querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
      fixture.detectChanges();
      return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-select-panel mat-option'));
    }

    function chooseOther(): void {
      const options = openCurrencyOptions();
      options[options.length - 1].click();
      fixture.detectChanges();
    }

    /**
     * ArrowDown/ArrowUp/End/PageDown (and typeahead) select an option on a
     * closed, focused select without ever opening its panel — Material's own
     * key manager does this, not a click or Enter on an open list. `keyCode`
     * is what `_handleClosedKeydown` and the key manager read; `key` alone
     * dispatches an event they ignore.
     */
    function pressOnClosedSelect(keyCode: number, times = 1): void {
      const select = currencySelect();
      select.focus();
      for (let i = 0; i < times; i++) {
        select.dispatchEvent(new KeyboardEvent('keydown', { keyCode, bubbles: true, cancelable: true }));
      }
      fixture.detectChanges();
    }

    it('ends the select with an entry that opens the code dialog, and leaves the pick alone on a dismissal', () => {
      renderWithDialogAnswer();
      fellBack();

      const options = openCurrencyOptions();
      expect(options.map(o => o.textContent?.trim())).toEqual(['USD', 'EUR', 'currency.otherCurrency']);
      options[options.length - 1].click();
      fixture.detectChanges();

      expect(open).toHaveBeenCalledOnceWith(CurrencyCodeDialogComponent, jasmine.any(Object));
      expect(restoreFocus())
        .withContext('the option leaves with its panel, so focus goes back to the select')
        .toBe(currencySelect());
      expect(component.form.get('currency')?.value)
        .withContext('the previous value is back before the dialog, still open, answers')
        .toBe('USD');
      expect(component.formCurrency()).toBe('USD');
      expect(shown()).toBe('USD');

      reply(undefined);

      expect(component.form.get('currency')?.value).toBe('USD');
      expect(component.formCurrency()).toBe('USD');
      expect(shown()).toBe('USD');
      expect(sessionSpy.remember).not.toHaveBeenCalled();
    });

    it('sets ISK from the dialog, lists it, and stores ISK on save', async () => {
      renderWithDialogAnswer();
      fellBack();

      chooseOther();
      expect(component.form.get('currency')?.value).toBe('USD');

      reply('ISK');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.form.get('currency')?.value).toBe('ISK');
      expect(component.formCurrency()).toBe('ISK');
      expect(shown()).toBe('ISK');
      expect(sessionSpy.remember)
        .withContext('a code picked by hand settles a fallen-back scan like any other pick')
        .toHaveBeenCalledOnceWith('ISK');
      expect(openCurrencyOptions().map(o => o.textContent?.trim()))
        .toEqual(['USD', 'EUR', 'ISK', 'currency.otherCurrency']);
      (document.querySelector('.cdk-overlay-backdrop') as HTMLElement).click();
      fixture.detectChanges();

      type('amount', '1200');
      type('description', 'Blue Lagoon');
      component.form.get('categoryId')?.setValue('food');
      fixture.detectChanges();
      submit().click();
      await fixture.whenStable();

      expect(transactionsSpy.addTransaction).toHaveBeenCalledTimes(1);
      expect(transactionsSpy.addTransaction.calls.mostRecent().args[0].currency).toBe('ISK');
    });

    it('keeps the previous currency and opens nothing when ArrowDown reaches the placeholder on a closed select', async () => {
      renderWithDialogAnswer({ mode: 'edit', transaction: createTransaction({ currency: 'EUR' }) });
      fellBack();
      await fixture.whenStable();
      const picked = spyOn(component, 'onCurrencySelected').and.callThrough();

      pressOnClosedSelect(DOWN_ARROW, 1);

      expect(picked)
        .withContext('one ArrowDown from EUR, the option right before it, reached the placeholder with no real currency picked on the way')
        .toHaveBeenCalledOnceWith(jasmine.objectContaining({ value: component.otherCurrency }));
      expect(open).not.toHaveBeenCalled();
      expect(component.form.get('currency')?.value).toBe('EUR');
      expect(component.formCurrency()).toBe('EUR');
      expect(shown()).toBe('EUR');
      expect(sessionSpy.remember).not.toHaveBeenCalled();
    });

    it('keeps the previous currency and opens nothing when End reaches the placeholder on a closed select', async () => {
      renderWithDialogAnswer();
      fellBack();
      await fixture.whenStable();
      const picked = spyOn(component, 'onCurrencySelected').and.callThrough();

      pressOnClosedSelect(END);

      expect(picked)
        .withContext('the key reached the placeholder')
        .toHaveBeenCalledOnceWith(jasmine.objectContaining({ value: component.otherCurrency }));
      expect(open).not.toHaveBeenCalled();
      expect(component.form.get('currency')?.value).toBe('USD');
      expect(component.formCurrency()).toBe('USD');
      expect(shown()).toBe('USD');
      expect(sessionSpy.remember).not.toHaveBeenCalled();
    });
  });

  describe("a select's empty option", () => {
    const goal: Goal = {
      id: 'g1', userId: 'u1', kind: 'saving', name: 'Emergency fund', targetAmount: 1000, contributedAmount: 0,
      currency: 'USD', isActive: true, createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
    };

    const selectOf = (name: string) => el().querySelector(`mat-select[formControlName="${name}"]`) as HTMLElement;
    const shown = (name: string) => ({
      text: selectOf(name).querySelector('.mat-mdc-select-value')?.textContent?.trim(),
      floated: selectOf(name).closest('mat-form-field')!.querySelector('.mdc-floating-label--float-above') !== null,
    });

    /** Renders, then lets the controls hand their values to the selects, which they do a microtask later. */
    async function renderSettled(data?: { mode: 'add' | 'edit'; transaction?: Transaction }): Promise<void> {
      render(data);
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('shows None for a purchase with no budget period', async () => {
      await renderSettled();

      expect(component.form.get('period')?.value).toBeNull();
      expect(shown('period')).toEqual({ text: 'transactions.none', floated: true });
    });

    it('shows None for a purchase linked to no goal', async () => {
      activeGoals.set([goal]);
      await renderSettled();

      expect(component.goalOptions().map(each => each.id)).toEqual(['g1']);
      expect(component.form.get('goalId')?.value).toBeNull();
      expect(shown('goalId')).toEqual({ text: 'transactions.none', floated: true });
    });

    it('shows the period and the goal a purchase names (pin)', async () => {
      activeGoals.set([goal]);
      await renderSettled({
        mode: 'edit',
        transaction: createTransaction({ id: 'tx-1', categoryId: 'food', period: 'monthly', goalId: 'g1', goalAmount: 10 }),
      });

      expect(shown('period')).toEqual({ text: 'transactions.monthly', floated: true });
      expect(shown('goalId')).toEqual({ text: 'Emergency fund', floated: true });
    });

    it('writes null and shows None once it is picked after a period and a goal', async () => {
      activeGoals.set([goal]);
      await renderSettled({
        mode: 'edit',
        transaction: createTransaction({ id: 'tx-1', categoryId: 'food', period: 'monthly', goalId: 'g1', goalAmount: 10 }),
      });
      const selects = fixture.debugElement.queryAll(By.directive(MatSelect)).map(node => node.injector.get(MatSelect));
      const flush = () => fixture.detectChanges();

      chooseOption(selects.find(each => each.options.some(option => option.value === 'monthly'))!, null, flush);
      chooseOption(selects.find(each => each.options.some(option => option.value === 'g1'))!, null, flush);

      expect(component.form.get('period')?.value).toBeNull();
      expect(component.form.get('goalId')?.value).toBeNull();
      expect(shown('period').text).toBe('transactions.none');
      expect(shown('goalId').text).toBe('transactions.none');
    });
  });

  describe("the Tags field's hint", () => {
    const PHONE_FIELD_PX = 375 * 0.95 - 2 * 16;
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`fits its input on a 375 px phone, in ${l}`, () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(l) });
        const words = catalogTranslator(l, { strict: true });
        render();
        el().style.display = 'block';
        el().style.fontFamily = FACE;
        for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
          el().style.setProperty(token, FACE);
        }
        settleAnimations(document);

        const field = el().querySelector<HTMLElement>('mat-form-field:has(mat-chip-grid)');
        const input = field?.querySelector<HTMLInputElement>('input.mat-mdc-chip-input') ?? null;
        expect(input).withContext('the Tags input').not.toBeNull();
        if (!field || !input) return;
        const chrome = el().getBoundingClientRect().width - field.getBoundingClientRect().width;
        el().style.width = `${PHONE_FIELD_PX + chrome}px`;
        expect(field.getBoundingClientRect().width).withContext('the field, px').toBeCloseTo(PHONE_FIELD_PX, 1);

        expect(input.placeholder)
          .withContext("the hint, in the catalog's words")
          .toBe(words('transactions.tagsPlaceholderShort'));
        const hint = placeholderWidthPx(input);
        expect(hint).withContext('the hint, px').toBeGreaterThan(0);
        const room = contentWidthPx(input);
        expect(room).withContext('the room, px').toBeGreaterThan(0);
        expect(hint).withContext(`"${input.placeholder}", px, against its room`).toBeLessThanOrEqual(room);
      });
    }
  });

  describe('the Tags input, which stands after its chip grid (real template)', () => {
    const ENTER_KEY = 13;
    const COMMA_KEY = 188;
    const BACKSPACE_KEY = 8;

    const tagsField = () => el().querySelector<HTMLElement>('mat-form-field:has(mat-chip-grid)')!;
    const tagsInput = () => tagsField().querySelector<HTMLInputElement>('input.mat-mdc-chip-input')!;
    const chips = () => Array.from(tagsField().querySelectorAll<HTMLElement>('mat-chip-row'));

    /** Opens the form with these tags already on it. */
    function renderWith(tags: string[]): void {
      render();
      component.tags.set(tags);
      fixture.detectChanges();
    }

    /** A keydown as Chrome sends it, with the legacy `keyCode` Material's chip input reads. */
    function keydown(target: Element, keyCode: number): void {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'keyCode', { value: keyCode });
      target.dispatchEvent(event);
      fixture.detectChanges();
    }

    /** Types `text` into the Tags input and ends it with a key. */
    function typeTag(text: string, keyCode: number): void {
      const input = tagsInput();
      input.value = text;
      input.dispatchEvent(new Event('input'));
      keydown(input, keyCode);
    }

    /** What axe's rule on a role's children says of the Tags field, one line per violation. */
    async function childrenViolations(): Promise<string[]> {
      return summarizeViolations(await runAxe(tagsField())).filter(line => line.startsWith('aria-required-children'));
    }

    it("holds nothing in the grid but its rows, so axe's children rule passes with two tags", async () => {
      renderWith(['coffee', 'travel']);

      const grid = tagsField().querySelector<HTMLElement>('mat-chip-grid')!;
      expect(grid.querySelector('input')).withContext('an input inside the grid').toBeNull();
      expect(tagsInput().closest('mat-form-field')).withContext("the input's form field").toBe(tagsField());
      expect(await childrenViolations()).toEqual([]);
    });

    it("passes axe's children rule with text typed and no tag yet, the grid empty", async () => {
      renderWith([]);
      const input = tagsInput();
      input.value = 'cof';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(await childrenViolations()).toEqual([]);
    });

    it('adds a tag on Enter and on a comma, and empties the input each time', () => {
      renderWith([]);

      typeTag('Coffee', ENTER_KEY);
      expect(component.tags()).withContext('after Enter').toEqual(['coffee']);
      expect(tagsInput().value).withContext('the input after Enter').toBe('');

      typeTag('travel', COMMA_KEY);
      expect(component.tags()).withContext('after a comma').toEqual(['coffee', 'travel']);
      expect(tagsInput().value).withContext('the input after a comma').toBe('');
      expect(chips().length).withContext('chips shown').toBe(2);
    });

    it("removes a tag by its chip's remove", () => {
      renderWith(['coffee', 'travel']);

      chips()[0].querySelector<HTMLButtonElement>('button[matChipRemove]')!.click();
      fixture.detectChanges();

      expect(component.tags()).toEqual(['travel']);
      expect(chips().length).withContext('chips shown').toBe(1);
    });

    it('Backspace in the empty input moves focus to the last chip', () => {
      renderWith(['coffee', 'travel']);
      const input = tagsInput();
      input.focus();

      keydown(input, BACKSPACE_KEY);

      const last = chips()[1];
      expect(last.contains(document.activeElement)).withContext('focus inside the last chip').toBeTrue();
      expect(component.tags()).withContext('nothing removed by the key').toEqual(['coffee', 'travel']);
    });

    it("the field's label still points at the input, which it names", () => {
      renderWith(['coffee']);
      const input = tagsInput();
      const label = tagsField().querySelector<HTMLLabelElement>('label')!;

      expect(input.id).withContext("the input's id").not.toBe('');
      expect(label.htmlFor).withContext("the label's for").toBe(input.id);
      expect(accessibleName(input)).toBe('transactions.tags');
    });

    it('a click on the field focuses the input while there is no tag', fakeAsync(() => {
      renderWith([]);

      tagsField().querySelector<HTMLElement>('.mat-mdc-text-field-wrapper')!.click();
      flushMicrotasks();
      fixture.detectChanges();

      expect(document.activeElement).toBe(tagsInput());
    }));

    it('a click on the field focuses a chip once there are tags, as the chip grid rules', fakeAsync(() => {
      renderWith(['coffee', 'travel']);

      tagsField().querySelector<HTMLElement>('.mat-mdc-text-field-wrapper')!.click();
      flushMicrotasks();
      fixture.detectChanges();

      expect(chips()[0].contains(document.activeElement)).withContext('focus inside the first chip').toBeTrue();
    }));

    it('with a tag, keeps the input on the chip line and inside the field, on a 375 px phone', () => {
      const PHONE_FIELD_PX = 375 * 0.95 - 2 * 16;
      const FACE = "Verdana, 'DejaVu Sans', sans-serif";
      renderWith(['coffee']);
      el().style.display = 'block';
      el().style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        el().style.setProperty(token, FACE);
      }
      settleAnimations(document);
      const chrome = el().getBoundingClientRect().width - tagsField().getBoundingClientRect().width;
      el().style.width = `${PHONE_FIELD_PX + chrome}px`;
      expect(tagsField().getBoundingClientRect().width).withContext('the field, px').toBeCloseTo(PHONE_FIELD_PX, 1);

      const chip = chips()[0].getBoundingClientRect();
      const infix = tagsField().querySelector<HTMLElement>('.mat-mdc-form-field-infix')!.getBoundingClientRect();
      const box = tagsInput().getBoundingClientRect();
      expect(box.top).withContext("the input's top, px, against the chip's bottom").toBeLessThan(chip.bottom);
      expect(box.left).withContext("the input's start, px, 8 px after the chip").toBeCloseTo(chip.right + 8, 0);
      expect(box.right).withContext("the input's end, px, at the field's").toBeCloseTo(infix.right, 0);
    });

    describe("two tags on two lines, each chip's remove wrapped by Material in a 48px-tall press area", () => {
      keepThePageWhereFound();

      it("holds each remove's press area clear of the chip's words and on its own line: starting at the button's edge, 40px or more each way, no taller than the lines stand apart, a press 1px inside each of its four edges reaching the remove, in a 300px field", () => {
        renderWith(['reimbursable-invoice', 'net-30-reimbursable']);
        el().style.display = 'block';
        el().style.margin = '24px';
        tagsField().style.width = '300px';
        settleAnimations(document);

        const removes = chips().map(chip => chip.querySelector<HTMLElement>('.mat-mdc-chip-remove')!);
        expect(removes.length).withContext('two tags').toBe(2);
        const [upper, lower] = removes;
        const box = (node: Element) => node.getBoundingClientRect();
        const centre = (node: Element) => ({ x: box(node).left + box(node).width / 2, y: box(node).top + box(node).height / 2 });
        const area = (remove: HTMLElement) => {
          const after = getComputedStyle(remove, '::after');
          const px = (value: string) => parseFloat(value) || 0;
          return {
            top: Math.min(box(remove).top, box(remove).top + px(after.top) + px(after.marginTop)),
            bottom: Math.max(box(remove).bottom, box(remove).bottom - px(after.bottom) - px(after.marginBottom)),
            left: Math.min(box(remove).left, box(remove).left + px(after.left) + px(after.marginLeft)),
            right: Math.max(box(remove).right, box(remove).right - px(after.right) - px(after.marginRight)),
          };
        };
        const pitch = centre(lower).y - centre(upper).y;
        expect(box(lower).top).withContext("the lower chip's remove stands under the upper's").toBeGreaterThanOrEqual(box(upper).bottom);

        for (const [name, remove] of [['the upper remove', upper], ['the lower remove', lower]] as const) {
          const height = area(remove).bottom - area(remove).top;
          expect(height).withContext(`${name}: its press area's height, px, against the 40px floor`).toBeGreaterThanOrEqual(40);
          expect(height)
            .withContext(`${name}: its press area's height, px, against the ${pitch}px the two lines stand apart, 48 since Material 22.2 set 8px over and under a chip`)
            .toBeLessThanOrEqual(pitch + 0.5);
        }
        expect(area(upper).bottom)
          .withContext("the upper remove's press area ends where the lower's begins, or before")
          .toBeLessThanOrEqual(area(lower).top + 0.5);

        upper.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const answers = (remove: HTMLElement, x: number, y: number) => {
          const hit = document.elementFromPoint(x, y);
          return !!hit && remove.contains(hit);
        };
        expect(answers(lower, centre(upper).x, centre(upper).y + 20))
          .withContext("a point 20px below the upper remove's centre answers the lower remove")
          .toBeFalse();
        for (const [name, remove] of [['the upper remove', upper], ['the lower remove', lower]] as const) {
          const { x, y } = centre(remove);
          let answered = 0;
          for (let offset = -30; offset <= 30; offset += 0.5) {
            if (answers(remove, x, y + offset)) answered += 0.5;
          }
          expect(answered)
            .withContext(`${name}: how much of the vertical line through its centre answers it, px`)
            .toBeGreaterThanOrEqual(39.5);
          expect(answers(remove, x, y)).withContext(`${name}: a press at its centre reaches it`).toBeTrue();

          const joined = area(remove);
          expect(joined.left)
            .withContext(`${name}: its press area starts at the button's own edge, clear of the chip's words before it`)
            .toBeGreaterThanOrEqual(box(remove).left - 0.5);
          expect(joined.right - joined.left).withContext(`${name}: its press area's width, px, against the 40px floor`).toBeGreaterThanOrEqual(40);
          const edges: readonly (readonly [string, number, number])[] = [
            ['left', joined.left + 1, (joined.top + joined.bottom) / 2],
            ['right', joined.right - 1, (joined.top + joined.bottom) / 2],
            ['top', (joined.left + joined.right) / 2, joined.top + 1],
            ['bottom', (joined.left + joined.right) / 2, joined.bottom - 1],
          ];
          for (const [edge, atX, atY] of edges) {
            expect(answers(remove, atX, atY))
              .withContext(`${name}: a press 1px inside its press area's ${edge} edge reaches it`)
              .toBeTrue();
          }
        }
      });
    });
  });

  describe('every receipt image control names its image', () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`in ${locale}`, () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        const t = catalogTranslator(locale, { strict: true });
        render({ mode: 'edit', transaction: createTransaction({ description: 'Coffee' }) });
        component.pendingReceipts.set(['a.jpg', 'b.jpg'].map(name => ({
          file: new File(['x'], name, { type: 'image/jpeg' }), preview: ONE_PIXEL,
        })));
        component.storedReceipts.set([{ url: ONE_PIXEL, slot: 2 }, { url: ONE_PIXEL, slot: 5 }]);
        fixture.detectChanges();

        const tileNames = (tiles: string, controls: string) =>
          Array.from(el().querySelectorAll(tiles)).map(tile => [
            (tile.querySelector('img') as HTMLImageElement).alt,
            ...Array.from(tile.querySelectorAll(controls)).map(button => accessibleName(button)),
          ]);
        const alt = (index: number) => t('receiptImages.imageNumber', { index, total: 2 });
        expect(tileNames('div.receipt-preview', '.clear-receipt-btn')).withContext('the queued strip').toEqual(
          [1, 2].map(index => [alt(index), t('receiptImages.removeNewImage', { index })]),
        );
        expect(tileNames('.stored-receipt', '.existing-receipt-actions button')).withContext('the stored strip, its slots 2 and 5 numbered by their place, never by their slots').toEqual(
          [1, 2].map(index => [
            alt(index),
            t('receiptImages.convertStoredImage', { index }),
            t('receiptImages.removeStoredImage', { index }),
          ]),
        );
      });
    }
  });

  describe('two queued photos of one picture', () => {
    it('keep a row each, and a remove takes the row it was asked to', async () => {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub('en') });
      const t = catalogTranslator('en', { strict: true });
      strategySpy.canProcessNow.and.returnValue(false);
      const warn = spyOn(console, 'warn');
      const error = spyOn(console, 'error');
      render();
      const pick = async (photo: File) => {
        await component.onReceiptSelected({ target: { files: [photo], value: '' } } as unknown as Event);
        fixture.detectChanges();
      };
      const tiles = () => Array.from(el().querySelectorAll<HTMLElement>('div.receipt-preview'));

      const picture = new File(['one picture'], 'image.jpg', { type: 'image/jpeg' });
      await pick(picture);
      await pick(picture);
      const [first, second] = component.pendingReceipts();
      expect(second.preview).withContext('one picture reads to one preview').toBe(first.preview);
      await pick(new File(['another picture'], 'other.jpg', { type: 'image/jpeg' }));
      const before = tiles();
      expect(before.length).withContext('a row for each pick').toBe(3);

      (before[0].querySelector('.clear-receipt-btn') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(tiles().map(tile => [
        before.indexOf(tile),
        accessibleName(tile.querySelector('.clear-receipt-btn') as HTMLElement),
      ])).withContext("each row left is the element it was, so focus and a reader's place stay with their photo").toEqual([
        [1, t('receiptImages.removeNewImage', { index: 1 })],
        [2, t('receiptImages.removeNewImage', { index: 2 })],
      ]);
      expect(component.pendingReceipts()[0]).withContext('the second receipt is first now').toBe(second);
      expect(warn.calls.allArgs().map(args => args.join(' '))).withContext('no duplicated track keys').toEqual([]);
      expect(error).not.toHaveBeenCalled();
    });
  });

  describe("the queued strip's remove and its add tile, in the 500px dialog, as the text size grows (real template)", () => {
    keepThePageWhereFound();
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    /**
     * One queued receipt beside the add tile, in the 500px dialog's column.
     * Karma never loads the dialog container's stylesheet, so the content's
     * block display and 24px padding are set here, and the face is pinned as
     * docs/testing.md *Karma serves no fonts* says.
     */
    function renderStrip(scale: string, locale: 'en' | 'ja' | 'tc' = 'en'): void {
      document.documentElement.style.setProperty('--app-font-scale', scale);
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
      render();
      const host = el();
      host.style.display = 'block';
      host.style.width = '500px';
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
      const content = host.querySelector('.dialog-content') as HTMLElement;
      content.style.display = 'block';
      content.style.padding = '24px';
      component.pendingReceipts.set([{ file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), preview: ONE_PIXEL }]);
      fixture.detectChanges();
    }

    afterEach(() => {
      document.documentElement.style.removeProperty('--app-font-scale');
    });

    const tileLabel = () => el().querySelector<HTMLElement>('.receipt-strip .add-receipt-tile .mdc-button__label > span');

    for (const scale of ['1', '1.3'] as const) {
      it(`keeps a queued receipt's remove a whole 40px button that takes a tap across its 40px, at text size ${scale}`, () => {
        renderStrip(scale);
        const remove = el().querySelector<HTMLElement>('.receipt-strip .clear-receipt-btn');
        expect(remove).withContext('the queued receipt\'s remove').not.toBeNull();
        if (!remove) return;
        const box = remove.getBoundingClientRect();
        expect(box.width).withContext('its width vs the 40px floor').toBeGreaterThanOrEqual(40);
        expect(box.height).withContext('its height vs the 40px floor').toBeGreaterThanOrEqual(40);
        expectTapsWithin(remove, 40);
      });
    }

    it("sets the add tile's words in the text size, 1.3 times as large at 1.3 as at 1, as the form's other words grow", () => {
      renderStrip('1');
      const label = tileLabel();
      expect(label).withContext("the add tile's words").not.toBeNull();
      if (!label) return;
      const sizes = ['1', '1.3'].map(scale => {
        document.documentElement.style.setProperty('--app-font-scale', scale);
        return parseFloat(getComputedStyle(label).fontSize);
      });
      expect(sizes[1] / sizes[0]).withContext(`the words at 1 and at 1.3, px: ${sizes.join(' and ')}`).toBeCloseTo(1.3, 2);
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`keeps the add tile's words whole inside its 132px tile at text size 1.3, in ${locale}`, () => {
        renderStrip('1.3', locale);
        const tile = el().querySelector<HTMLElement>('.receipt-strip .add-receipt-tile');
        const label = tileLabel();
        expect(tile).withContext('the add tile').not.toBeNull();
        expect(label).withContext("the add tile's words").not.toBeNull();
        if (!tile || !label) return;
        const room = tile.getBoundingClientRect();
        const words = label.getBoundingClientRect();
        expect(room.width).withContext("the tile's width, px").toBeCloseTo(132, 0);
        expect(room.height).withContext("the tile's height, px").toBeCloseTo(132, 0);
        expect(words.left).withContext('the words start inside the tile').toBeGreaterThanOrEqual(room.left);
        expect(words.right).withContext('the words end inside the tile').toBeLessThanOrEqual(room.right);
        expect(words.top).withContext('the words begin inside the tile').toBeGreaterThanOrEqual(room.top);
        expect(words.bottom).withContext('the words end above its foot').toBeLessThanOrEqual(room.bottom);
        expect(label.scrollWidth).withContext('no word runs past the line it sits on').toBeLessThanOrEqual(label.clientWidth);
      });
    }
  });

  describe('colours', () => {
    const THEMES = ['light', 'dark'] as const;

    /**
     * The form, painted with the surface Material gives the dialog container
     * (`dialog-container-color` is `surface` in M3), which is what it sits on
     * in the app.
     */
    function renderOnDialog(data?: { mode: 'add' | 'edit'; transaction?: Transaction }): void {
      render(data);
      el().style.display = 'block';
      el().style.background = 'var(--mat-sys-surface)';
    }

    /** The element whose own text node holds `text`: the one that paints it. */
    function paintedTextOf(root: Element, text: string): HTMLElement {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.textContent!.includes(text)) return node.parentElement!;
      }
      throw new Error(`no text node holds "${text}"`);
    }

    /**
     * Runs `fn` with each `[element, property, value]` set inline, which is
     * how a spec stands in for `:hover`, then removes them. The chip and the
     * receipt buttons carry `transition: all`, so the values are settled
     * before anything is read.
     */
    function withStyles(styles: readonly (readonly [HTMLElement, string, string])[], fn: () => void): void {
      try {
        for (const [node, property, value] of styles) node.style.setProperty(property, value);
        settleAnimations(document);
        fn();
      } finally {
        for (const [node, property] of styles) node.style.removeProperty(property);
      }
    }

    /**
     * `fill` under Material's hover state layer: the layer's colour at the
     * opacity Material gives it once its button is hovered. The layer is a
     * sibling of the label, not an ancestor, so the painted-colour walk never
     * passes through it.
     */
    function underHoverLayer(layer: HTMLElement, fill: Rgb): Rgb {
      const { rgb } = channels(getComputedStyle(layer, '::before').backgroundColor);
      const probe = document.createElement('span');
      probe.style.opacity = hoverValue(layer, '.mat-mdc-outlined-button', 'opacity', '::before');
      layer.appendChild(probe);
      const alpha = Number(getComputedStyle(probe).opacity);
      probe.remove();
      const mix = (i: 0 | 1 | 2) => Math.round(rgb[i] * alpha + fill[i] * (1 - alpha));
      return [mix(0), mix(1), mix(2)];
    }

    /** Renders the form on the dialog with a category of each probe colour on the expense side. */
    function renderWithProbes(): Category[] {
      renderOnDialog();
      const probes = Object.entries(GLYPH_PROBE_COLOURS).map(([scheme, color]) =>
        createCategory({ id: `probe-${scheme}`, name: `probe-${scheme}`, color, type: 'expense' })
      );
      (TestBed.inject(CategoryService).expenseCategories as WritableSignal<Category[]>).set(probes);
      fixture.detectChanges();
      return probes;
    }

    it('draws each category glyph at AA or better in the closed select and on its panel at rest, active and selected, in both themes', () => {
      const probes = renderWithProbes();
      const select = fixture.debugElement.queryAll(By.directive(MatSelect))
        .find(node => (node.nativeElement as HTMLElement).getAttribute('formControlName') === 'categoryId')!
        .injector.get(MatSelect);
      const flush = () => fixture.detectChanges();

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          for (const probe of probes) {
            chooseOption(select, probe.id, flush);
            const closed = el().querySelector('mat-select[formControlName="categoryId"] .category-option mat-icon') as HTMLElement;
            expect(closed).withContext(`${scheme} ${probe.id} in the closed select`).toBeTruthy();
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

    it("draws the suggested category's glyph at AA or better on the suggestion chip at rest and hovered, in both themes", () => {
      const probes = renderWithProbes();

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          for (const probe of probes) {
            component.suggestedCategory.set(probe);
            fixture.detectChanges();
            const chip = el().querySelector('.suggestion-chip') as HTMLElement;
            const glyph = chip.querySelector('mat-icon:not(.ai-icon)') as HTMLElement;
            expect(glyph?.textContent?.trim()).withContext(`${scheme} ${probe.id} glyph`).toBe(probe.icon);
            expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
              .withContext(`${scheme} ${probe.color} at rest`)
              .toBeGreaterThanOrEqual(4.5);
            withStyles([[chip, 'background-color', hoverValue(chip, '.suggestion-chip', 'background-color')]], () => {
              expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
                .withContext(`${scheme} ${probe.color} hovered`)
                .toBeGreaterThanOrEqual(4.5);
            });
          }
        });
      }
    });

    it('lays the suggestion chip on --surface-suggestion, and hovered on --surface-suggestion-hover, with its offer, reason and AI icon at AA on both, in both themes', () => {
      renderOnDialog();
      component.suggestedCurrency.set({ code: 'EUR', reason: 'receipt' } as never);
      fixture.detectChanges();
      const chip = el().querySelector('.suggestion-chip') as HTMLElement;
      const icon = chip.querySelector('.ai-icon') as HTMLElement;
      const offer = chip.querySelector('.suggestion-text > span:first-child') as HTMLElement;
      const reason = chip.querySelector('.suggestion-reason') as HTMLElement;
      const lines = [['offer', offer], ['reason', reason], ['AI icon', icon]] as const;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expect(getComputedStyle(chip).backgroundColor)
            .withContext(`${theme} chip at rest`)
            .toBe(tokenValue('--surface-suggestion', 'background-color'));
          expectPainted(offer, '--text-secondary', `${theme} offer at rest`);
          expectPainted(icon, '--color-primary-text', `${theme} AI icon at rest`);
          expect(ratio(paintedColor(reason), paintedBackground(reason)))
            .withContext(`${theme} reason at rest`)
            .toBeGreaterThanOrEqual(4.5);

          const hovered = hoverValue(chip, '.suggestion-chip', 'background-color');
          expect(hovered).withContext(`${theme} chip hovered`).toBe('var(--surface-suggestion-hover)');
          withStyles([[chip, 'background-color', hovered]], () => {
            expect(getComputedStyle(chip).backgroundColor)
              .withContext(`${theme} hover fill`)
              .toBe(tokenValue('--surface-suggestion-hover', 'background-color'));
            for (const [label, node] of lines) {
              expect(ratio(paintedColor(node), paintedBackground(node)))
                .withContext(`${theme} ${label} hovered`)
                .toBeGreaterThanOrEqual(node === icon ? 3 : 4.5);
            }
          });
        });
      }
    });

    it('rests the scan button on --surface-subtle inside a dashed --border-strong edge, and hovered gives it a brand edge and a fill of its own, its label and icon at AA throughout, in both themes', () => {
      renderOnDialog();
      const button = el().querySelector('.scan-receipt-btn') as HTMLElement;
      const label = paintedTextOf(button, 'ai.scanReceipt');
      const icon = button.querySelector('mat-icon') as HTMLElement;
      const layer = button.querySelector('.mat-mdc-button-persistent-ripple') as HTMLElement;
      const parts = [['label', label], ['icon', icon]] as const;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          const rest = getComputedStyle(button);
          expect(rest.backgroundColor)
            .withContext(`${theme} fill at rest`)
            .toBe(tokenValue('--surface-subtle', 'background-color'));
          expect(rest.borderTopStyle).withContext(`${theme} edge is dashed`).toBe('dashed');
          expect(rest.borderTopColor).withContext(`${theme} edge at rest`).toBe(tokenValue('--border-strong'));
          expectPainted(label, '--text-secondary', `${theme} label at rest`);
          expectPainted(icon, '--text-muted', `${theme} icon at rest`);
          const restFill = paintedBackground(button);

          const edge = hoverValue(button, '.scan-receipt-btn', 'border-color');
          expect(edge).withContext(`${theme} edge hovered`).toBe('var(--color-primary)');
          withStyles(
            [
              [button, 'border-color', edge],
              [button, 'background-color', hoverValue(button, '.scan-receipt-btn', 'background-color')],
              [label, 'color', hoverValue(label, '.scan-receipt-btn', 'color')],
              [icon, 'color', hoverValue(icon, '.scan-receipt-btn', 'color')],
            ],
            () => {
              const fill = paintedBackground(button);
              expect(fill).withContext(`${theme} hover fill against the rest fill`).not.toEqual(restFill);
              const shown = underHoverLayer(layer, fill);
              for (const [name, node] of parts) {
                expect(getComputedStyle(node).color)
                  .withContext(`${theme} ${name} hovered`)
                  .toBe(tokenValue('--color-primary-text'));
                expect(ratio(paintedColor(node), shown))
                  .withContext(`${theme} ${name} hovered, under the state layer`)
                  .toBeGreaterThanOrEqual(4.5);
              }
            }
          );
        });
      }
    });

    it('paints the queued strip, the waiting chip, the dismiss control and the attached-position icon in their tokens at AA, and their edges in the border tokens, in both themes', () => {
      renderOnDialog();
      component.pendingReceipts.set([{ file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), preview: ONE_PIXEL }]);
      component.isSuggesting.set(true);
      component.suggestedCurrency.set({ code: 'EUR', reason: 'receipt' } as never);
      component.locationCoords.set({ lat: 1, lng: 2 });
      fixture.detectChanges();

      const tile = el().querySelector('.add-receipt-tile') as HTMLElement;
      const preview = el().querySelector('.receipt-preview') as HTMLElement;
      const waiting = el().querySelector('.suggestion-chip.loading') as HTMLElement;
      const painted = [
        ['tile label', paintedTextOf(tile, 'receiptImages.addAnother'), '--text-secondary'],
        ['tile icon', tile.querySelector('mat-icon') as HTMLElement, '--text-muted'],
        ['waiting chip', paintedTextOf(waiting, 'ai.suggesting'), '--text-secondary'],
        ['dismiss', el().querySelector('.suggestion-dismiss mat-icon') as HTMLElement, '--text-muted'],
        ['attached position', el().querySelector('.coords-attached') as HTMLElement, '--color-primary-text'],
      ] as const;
      const edges = [
        ['tile', tile, 'dashed', '--border-strong'],
        ['queued receipt', preview, 'solid', '--border-primary'],
        ['waiting chip', waiting, 'solid', '--border-primary'],
      ] as const;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          for (const [name, node, token] of painted) {
            expectPainted(node, token, `${theme} ${name}`);
          }
          for (const [name, node, style, token] of edges) {
            const drawn = getComputedStyle(node);
            expect(drawn.borderTopStyle).withContext(`${theme} ${name} edge is ${style}`).toBe(style);
            expect(drawn.borderTopColor).withContext(`${theme} ${name} edge`).toBe(tokenValue(token));
          }
        });
      }
    });

    it("draws its actions rule in --border-primary over the transparent edge Material's dialog container draws, in the app's stylesheet order, in both themes", () => {
      renderOnDialog();
      const actions = el().querySelector('.dialog-actions') as HTMLElement;

      withAppCascade(() => {
        const container = createComponent(MatDialogContainer, {
          environmentInjector: TestBed.inject(EnvironmentInjector),
        });
        try {
          for (const theme of THEMES) {
            withTheme(theme, () => {
              settleAnimations(document);
              const drawn = getComputedStyle(actions);
              expect(drawn.minHeight)
                .withContext("Material's dialog stylesheet applies, from a container made off the page: a second TestBed fixture would take the form's root off it")
                .toBe('52px');
              expect(drawn.borderTopStyle).withContext(`${theme} actions rule is solid`).toBe('solid');
              expectToken(actions, '--border-primary', `${theme} actions rule`, 'border-top-color');
            });
          }
        } finally {
          container.destroy();
        }
      });
    });

    it("paints each doubted reading's flag in --color-warning-text at 3:1 or better on the dialog, in both themes", () => {
      renderOnDialog();
      component.scanFieldConfidence.set({ amount: 0.2, type: 0.2, date: 0.2 });
      fixture.detectChanges();
      const flags = Array.from(el().querySelectorAll('.verify-flag')) as HTMLElement[];
      expect(flags.length).withContext('the type, amount and date flags').toBe(3);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          for (const flag of flags) {
            const field = flag.closest('mat-button-toggle') ? 'type' : flag.getAttribute('aria-label');
            expectPainted(flag, '--color-warning-text', `${theme} ${field}`, 3);
          }
        });
      }
    });

    it("paints a stored receipt's remove action in --color-error-text at AA, in both themes", () => {
      renderOnDialog({ mode: 'edit', transaction: createTransaction({ description: 'Coffee' }) });
      component.storedReceipts.set([{ url: ONE_PIXEL, slot: 0 }]);
      fixture.detectChanges();
      const icon = el().querySelector('.remove-receipt-btn mat-icon') as HTMLElement;
      expect(icon).withContext('the remove action').toBeTruthy();

      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(icon, '--color-error-text', `${theme} remove action`);
        });
      }
    });
  });
});
