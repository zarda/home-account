import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { ReactiveFormsModule } from '@angular/forms';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatTooltip } from '@angular/material/tooltip';
import { FocusMonitor } from '@angular/cdk/a11y';
import { of, EMPTY } from 'rxjs';
import { TransactionFormComponent } from './transaction-form.component';
import { TransactionService } from '../../../core/services/transaction.service';
import { GoalService } from '../../../core/services/goal.service';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import { ReceiptToNoteService } from '../../../core/services/receipt-to-note.service';
import { AIImportService } from '../../../core/services/ai-import.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { AIStrategyService } from '../../../core/services/ai-strategy.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { GroundingHistoryService } from '../../../core/services/grounding-history.service';
import { TagMemoryService } from '../../../core/services/tag-memory.service';
import { TagSuggestionService } from '../../../core/services/tag-suggestion.service';
import { NotificationService } from '../../../core/services/notification.service';
import { NoteTranslationService } from '../../../core/services/note-translation.service';
import { NoteTranslationComponent } from '../../../shared/components/note-translation/note-translation.component';
import { PwaService } from '../../../core/services/pwa.service';
import { FirestoreService } from '../../../core/services/firestore.service';
import { Category, Goal, Transaction, User } from '../../../models';
import {
  createCategory,
  createTransaction,
  createUser,
  provideNoMotion,
} from '../../../core/services/testing';
import { ReceiptAttempt, ReceiptAttemptService } from '../../../core/services/receipt-attempt.service';

function attemptStub() {
  const handle = jasmine.createSpyObj<ReceiptAttempt>('ReceiptAttempt', ['succeeded', 'failed', 'queued']);
  const service = jasmine.createSpyObj<ReceiptAttemptService>('ReceiptAttemptService', ['begin']);
  service.begin.and.returnValue(handle);
  return { service, handle };
}

describe('TransactionFormComponent suggestion chips', () => {
  const expense = createCategory({ id: 'food', type: 'expense', name: 'categoryNames.food' });

  let isOnline: ReturnType<typeof signal<boolean>>;
  let activeGoals: ReturnType<typeof signal<Goal[]>>;

  function build() {
    const fixture = TestBed.createComponent(TransactionFormComponent);
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(async () => {
    isOnline = signal(true);
    activeGoals = signal<Goal[]>([]);
    const transactionService = jasmine.createSpyObj('TransactionService', [
      'addTransaction', 'updateTransaction', 'removeReceiptAt', 'removeAllReceipts',
      'getTransactionDatesForMonth',
    ]);
    transactionService.getTransactionDatesForMonth.and.returnValue(of(new Map()));

    const categoryService = {
      categories: signal<Category[]>([expense]),
      expenseCategories: signal<Category[]>([expense]),
      incomeCategories: signal<Category[]>([]),
      loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
    };

    const strategy = jasmine.createSpyObj('AIStrategyService', [
      'hasAnyEngine', 'canProcessNow', 'canUseCloud', 'processReceipt', 'suggestCategory',
    ]);
    strategy.hasAnyEngine.and.returnValue(true);
    strategy.canProcessNow.and.returnValue(true);
    strategy.canUseCloud.and.returnValue(true);

    const currency = jasmine.createSpyObj('CurrencyService', [
      'getSupportedCurrencies', 'getCurrencyInfo', 'formatCurrency',
    ]);
    currency.getSupportedCurrencies.and.returnValue([{ code: 'USD', name: 'US Dollar', symbol: '$' }]);
    currency.getCurrencyInfo.and.callFake((code: string) => ({ code, nameKey: code, symbol: code }));
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount}`);

    const translation = jasmine.createSpyObj('TranslationService', ['t', 'currentLocale']);
    translation.t.and.callFake((key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${Object.values(params).join(',')}` : key);

    const dialogRef = jasmine.createSpyObj('MatDialogRef', ['close', 'afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(undefined));

    const tagSuggestions = jasmine.createSpyObj<TagSuggestionService>('TagSuggestionService', ['suggest']);
    tagSuggestions.suggest.and.resolveTo([[]]);
    const groundingHistory = jasmine.createSpyObj<GroundingHistoryService>('GroundingHistoryService', ['recent']);
    groundingHistory.recent.and.resolveTo([]);
    const tagMemory = jasmine.createSpyObj<TagMemoryService>('TagMemoryService', ['remember']);
    tagMemory.remember.and.resolveTo(undefined);

    const currentUser = signal<User | null>(createUser());

    await TestBed.configureTestingModule({
      imports: [TransactionFormComponent, ReactiveFormsModule],
      providers: [
        provideNoMotion(),
        provideNativeDateAdapter(),
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: TransactionService, useValue: transactionService },
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser, userId: computed(() => currentUser()?.id ?? null) } },
        { provide: TranslationService, useValue: translation },
        { provide: AIStrategyService, useValue: strategy },
        { provide: AIImportService, useValue: jasmine.createSpyObj('AIImportService', ['importFromMultipleImages']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: ReceiptQuotaService, useValue: jasmine.createSpyObj('ReceiptQuotaService', ['canAddImages']) },
        { provide: ReceiptToNoteService, useValue: jasmine.createSpyObj('ReceiptToNoteService', ['convertReceiptToNote']) },
        { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackTransactionAdd', 'trackAiAssistUsed']) },
        { provide: TagSuggestionService, useValue: tagSuggestions },
        {
          provide: NoteTranslationService,
          useValue: jasmine.createSpyObj<NoteTranslationService>(
            'NoteTranslationService',
            ['translate', 'failureKey'],
            { available: signal(false) }
          ),
        },
        { provide: GroundingHistoryService, useValue: groundingHistory },
        { provide: TagMemoryService, useValue: tagMemory },
        { provide: ReceiptAttemptService, useValue: attemptStub().service },
        { provide: GoalService, useValue: {
          goals: signal([]),
          activeGoals,
          getGoals: jasmine.createSpy('getGoals').and.returnValue(of([])),
        } },
        { provide: PwaService, useValue: { isOnline } },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => of([]) } },
        { provide: MAT_DIALOG_DATA, useValue: { mode: 'add' } },
      ],
    }).compileComponents();
  });

  describe('the currency suggestion', () => {
    it('renders as a button, so a keyboard can reach the accept', () => {
      const fixture = build();
      fixture.componentInstance.suggestedCurrency.set({ code: 'THB', country: 'TH', reason: 'position' });
      fixture.detectChanges();

      const chip: HTMLElement = fixture.nativeElement.querySelector('.suggestion-chip');

      expect(chip.tagName).toBe('BUTTON');
      expect(chip.getAttribute('type')).toBe('button');
    });

    it('says what accepting does', () => {
      const fixture = build();
      fixture.componentInstance.suggestedCurrency.set({ code: 'THB', country: 'TH', reason: 'position' });
      fixture.detectChanges();

      const chip: HTMLElement = fixture.nativeElement.querySelector('.suggestion-chip');

      expect(chip.getAttribute('aria-label')).toBeNull();
      expect(chip.textContent).toContain('import.currencyFromCountry:Thailand,THB');
      expect(chip.textContent).toContain('import.currencyReasonPosition');
    });

    it('applies the currency when activated', () => {
      const fixture = build();
      fixture.componentInstance.suggestedCurrency.set({ code: 'THB', country: 'TH', reason: 'position' });
      fixture.detectChanges();

      fixture.nativeElement.querySelector('.suggestion-chip').click();
      fixture.detectChanges();

      expect(fixture.componentInstance.form.get('currency')?.value).toBe('THB');
      expect(fixture.componentInstance.suggestedCurrency()).toBeNull();
    });

    it('gives accept and dismiss the same keyboard affordance', () => {
      const fixture = build();
      fixture.componentInstance.suggestedCurrency.set({ code: 'THB', country: 'TH', reason: 'position' });
      fixture.detectChanges();

      const accept: HTMLElement = fixture.nativeElement.querySelector('.suggestion-chip');
      const dismiss: HTMLElement = fixture.nativeElement.querySelector('.suggestion-dismiss');

      expect(accept.tagName).toBe(dismiss.tagName);
      expect(accept.hasAttribute('disabled')).toBeFalse();
    });
  });

  describe('the type flag, on the form as it ships, its own imports', () => {
    it("opens its sentence when the keyboard reaches the checked segment", async () => {
      const fixture = build();
      fixture.componentInstance.scanFieldConfidence.set({ type: 0.5 });
      fixture.detectChanges();
      const flag = fixture.debugElement.query(By.css('mat-button-toggle.mat-button-toggle-checked .verify-flag'));
      expect(flag).withContext('the doubted type flags the checked segment').not.toBeNull();
      const tip = flag.injector.get(MatTooltip);
      const segment: HTMLButtonElement = fixture.nativeElement.querySelector('mat-button-toggle.mat-button-toggle-checked button');

      TestBed.inject(FocusMonitor).focusVia(segment, 'keyboard');
      expect(segment.matches(':focus-visible')).withContext('the focus indicator shows, as after a key press').toBeTrue();
      const deadline = Date.now() + 2000;
      while (!tip._isTooltipVisible() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
      fixture.detectChanges();

      expect(tip._isTooltipVisible())
        .withContext('the form lists the directive its template names: without the import the attribute opens nothing')
        .toBeTrue();
      expect(Array.from(document.querySelectorAll('.mat-mdc-tooltip-surface')).map(surface => surface.textContent?.trim()))
        .toEqual(['import.verifyType']);
      expect(segment.hasAttribute('aria-describedby')).withContext('no description beside the name').toBeFalse();
    });
  });

  describe('the category suggestion', () => {
    it('renders as a button, so a keyboard can reach the accept', () => {
      const fixture = build();
      fixture.componentInstance.suggestedCategory.set(expense);
      fixture.detectChanges();

      const chip: HTMLElement = fixture.nativeElement.querySelector('.suggestion-chip');

      expect(chip.tagName).toBe('BUTTON');
      expect(chip.getAttribute('type')).toBe('button');
    });

    it('names the action, not just the category', () => {
      const fixture = build();
      fixture.componentInstance.suggestedCategory.set(expense);
      fixture.detectChanges();

      const chip: HTMLElement = fixture.nativeElement.querySelector('.suggestion-chip');

      expect(chip.getAttribute('aria-label'))
        .toBe('transactions.useSuggestedCategory:categoryNames.food');
    });

    it('applies the category when activated', () => {
      const fixture = build();
      fixture.componentInstance.suggestedCategory.set(expense);
      fixture.detectChanges();

      fixture.nativeElement.querySelector('.suggestion-chip').click();
      fixture.detectChanges();

      expect(fixture.componentInstance.form.get('categoryId')?.value).toBe('food');
      expect(fixture.componentInstance.suggestedCategory()).toBeNull();
    });

    it('renders the pending state as a status rather than a dead control', () => {
      const fixture = build();
      fixture.componentInstance.isSuggesting.set(true);
      fixture.detectChanges();

      const chip: HTMLElement = fixture.nativeElement.querySelector('.suggestion-chip');

      expect(chip.tagName)
        .withContext('nothing to activate while it thinks, so it is no focus stop; its role=status announces it')
        .not.toBe('BUTTON');
      expect(chip.getAttribute('role')).toBe('status');
      expect(chip.querySelector('mat-spinner')?.getAttribute('aria-hidden')).toBe('true');
    });
  });

  describe('the note translation lens', () => {
    function lens(fixture: ComponentFixture<TransactionFormComponent>) {
      return fixture.debugElement.query(By.directive(NoteTranslationComponent));
    }

    function noteField(fixture: ComponentFixture<TransactionFormComponent>): Element {
      const textarea = fixture.nativeElement.querySelector(
        'textarea[formControlName="note"]'
      ) as HTMLElement;
      return textarea.closest('mat-form-field')!;
    }

    it('sits directly beneath the note field', () => {
      const fixture = build();

      expect(lens(fixture)).withContext('the lens is mounted').not.toBeNull();
      expect(noteField(fixture).nextElementSibling)
        .withContext('beneath the field, not inside it')
        .toBe(lens(fixture).nativeElement);
    });

    it('reads the note as it is typed', () => {
      const fixture = build();
      const mounted = () => (lens(fixture).componentInstance as NoteTranslationComponent).note();

      expect(mounted()).toBe('');

      fixture.componentInstance.form.get('note')!.setValue('おにぎり 150');
      fixture.detectChanges();

      expect(mounted()).toBe('おにぎり 150');
    });
  });
  describe('the split section', () => {
    const section = (fixture: ComponentFixture<TransactionFormComponent>): Element | null =>
      fixture.nativeElement.querySelector('app-split-parts');

    const goalField = (fixture: ComponentFixture<TransactionFormComponent>): Element | null =>
      fixture.nativeElement.querySelector('mat-select[formControlName="goalId"]');

    const submitButton = (fixture: ComponentFixture<TransactionFormComponent>): HTMLButtonElement =>
      fixture.nativeElement.querySelector('.submit-button');

    function validForm(fixture: ComponentFixture<TransactionFormComponent>): void {
      fixture.componentInstance.form.patchValue({
        type: 'expense', amount: '100', currency: 'USD', categoryId: 'food',
        description: 'Weekly shop', date: new Date(2026, 0, 1),
      });
    }

    function editing(transaction: Partial<Transaction>) {
      TestBed.overrideProvider(MAT_DIALOG_DATA, {
        useValue: { mode: 'edit', transaction: createTransaction(transaction) },
      });
      return build();
    }

    it('is offered on a new purchase', () => {
      const fixture = build();

      expect(section(fixture)).not.toBeNull();
    });

    it('goes away once a goal is chosen', () => {
      activeGoals.set([{ id: 'g1', name: 'Trip', currency: 'USD' } as Goal]);
      const fixture = build();

      fixture.componentInstance.form.patchValue({ goalId: 'g1' });
      fixture.detectChanges();

      expect(section(fixture)).toBeNull();
    });

    it('takes the goal field away once a part is added', () => {
      activeGoals.set([{ id: 'g1', name: 'Trip', currency: 'USD' } as Goal]);
      const fixture = build();
      expect(goalField(fixture)).withContext('offered before the split').not.toBeNull();

      fixture.componentInstance.splitParts.set([{ categoryId: 'food', amount: 30 }]);
      fixture.detectChanges();

      expect(goalField(fixture)).toBeNull();
    });

    it('is not offered on a row already linked to a goal', () => {
      const fixture = editing({ id: 'e1', goalId: 'g1' });

      expect(section(fixture)).toBeNull();
    });

    it('says so on a row that is already one part of a split', () => {
      const fixture = editing({ id: 'e1', splitGroupId: 'grp-1' });

      const notice: HTMLElement = fixture.nativeElement.querySelector('.split-part-notice');
      expect(notice).not.toBeNull();
      expect(notice.textContent).toContain('transactions.splitPartNotice');
      expect(section(fixture)).not.toBeNull();
    });

    it('holds the submit while the parts cannot stand', () => {
      const fixture = build();
      validForm(fixture);
      fixture.detectChanges();
      expect(submitButton(fixture).disabled).withContext('a plain purchase saves').toBeFalse();

      fixture.componentInstance.splitParts.set([{ categoryId: 'food', amount: 100 }]);
      fixture.detectChanges();
      expect(submitButton(fixture).disabled).toBeTrue();

      fixture.componentInstance.splitParts.set([{ categoryId: 'food', amount: 40 }]);
      fixture.detectChanges();
      expect(submitButton(fixture).disabled).toBeFalse();
    });

    it('holds the submit while a row has no category, even with a valid amount', () => {
      const fixture = build();
      validForm(fixture);
      fixture.detectChanges();

      fixture.componentInstance.splitParts.set([{ categoryId: '', amount: 40 }]);
      fixture.detectChanges();

      expect(submitButton(fixture).disabled).toBeTrue();
    });

    it('warns that a split needs a connection', () => {
      const fixture = build();
      const hint = (): Element | null => fixture.nativeElement.querySelector('.split-offline-hint');

      fixture.componentInstance.splitParts.set([{ categoryId: 'food', amount: 30 }]);
      fixture.detectChanges();
      expect(hint()).withContext('nothing to warn about while online').toBeNull();

      isOnline.set(false);
      fixture.detectChanges();

      expect(hint()!.textContent).toContain('transactions.splitOfflineHint');
      expect(hint()!.getAttribute('role')).toBe('alert');
    });
  });
});
