import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { of, EMPTY, Subject } from 'rxjs';
import { AiSearchDialogComponent } from './ai-search-dialog.component';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { GoalService } from '../../../core/services/goal.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { NlSearchService } from '../../../core/services/nl-search.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PendingFiltersService } from '../../../core/services/pending-filters.service';
import { SearchAnswerHistoryService } from '../../../core/services/search-answer-history.service';
import { TranslationService } from '../../../core/services/translation.service';
import {
  Category,
  Goal,
  NlSearchResult,
  SEARCH_ANSWER_SCHEMA_VERSION,
  SearchAnswerRecord,
} from '../../../models';
import { createCategory, createTransaction } from '../../../core/services/testing/test-data';
import {
  accessibleDescription,
  accessibleName,
  atExtraLarge,
  brokenWords,
  catalogTranslator,
  echoTranslation,
  pinToggleFace,
  provideNoMotion,
  settleAnimations,
  textLines,
  actionRowLook,
  expectNotStacked,
  expectSharedRow,
  readDialogActions,
  stackedLook,
} from '../../../core/services/testing';
import {
  expectToken,
  hoverValue,
  paintedBackground,
  paintedColor,
  PALETTES,
  inPalette,
  ratio,
  withTheme,
} from '../../../core/services/testing/painted-contrast';

describe('AiSearchDialogComponent', () => {
  let fixture: ComponentFixture<AiSearchDialogComponent>;
  let component: AiSearchDialogComponent;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let nlSearch: jasmine.SpyObj<NlSearchService>;
  let pendingFilters: jasmine.SpyObj<PendingFiltersService>;
  let router: jasmine.SpyObj<Router>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<AiSearchDialogComponent>>;
  let matDialog: jasmine.SpyObj<MatDialog>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let storedAnswers: WritableSignal<SearchAnswerRecord[]>;
  let answerHistory: {
    answers: WritableSignal<SearchAnswerRecord[]>;
    loadAnswers: jasmine.Spy;
    touch: jasmine.Spy;
    refreshAnswer: jasmine.Spy;
    deleteAnswer: jasmine.Spy;
    togglePin: jasmine.Spy;
  };
  let goalService: { goals: jasmine.Spy; listAll: jasmine.Spy };
  let catalogFeed: Subject<Category[]>;

  async function searchWith(result: NlSearchResult): Promise<void> {
    nlSearch.search.and.resolveTo(result);
    component.query = 'some question';
    await component.submit();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackSearchHistoryUsed']);
    nlSearch = jasmine.createSpyObj('NlSearchService', ['search', 'replayAggregate']);
    pendingFilters = jasmine.createSpyObj('PendingFiltersService', ['apply']);
    router = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });
    router.navigate.and.resolveTo(true);
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    matDialog = jasmine.createSpyObj('MatDialog', ['open']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'info', 'error']);
    matDialog.open.and.returnValue({
      afterClosed: () => of(true),
    } as MatDialogRef<unknown>);
    storedAnswers = signal<SearchAnswerRecord[]>([]);
    answerHistory = {
      answers: storedAnswers,
      loadAnswers: jasmine.createSpy('loadAnswers').and.returnValue(of([])),
      touch: jasmine.createSpy('touch').and.resolveTo(),
      refreshAnswer: jasmine.createSpy('refreshAnswer').and.resolveTo(),
      deleteAnswer: jasmine.createSpy('deleteAnswer').and.resolveTo(),
      togglePin: jasmine.createSpy('togglePin').and.callFake(async (id: string, pinned: boolean) => {
        storedAnswers.update(list => list.map(each => (each.id === id ? { ...each, pinned } : each)));
      }),
    };
    goalService = {
      goals: jasmine.createSpy('goals').and.returnValue([]),
      listAll: jasmine.createSpy('listAll').and.resolveTo([]),
    };

    const categoryService = jasmine.createSpyObj('CategoryService', ['categories', 'loadCategories']);
    categoryService.categories.and.returnValue([
      createCategory({ id: 'food', name: 'Food & Drinks', type: 'expense' }),
      createCategory({ id: 'transport', name: 'Transport', type: 'expense' }),
    ]);
    catalogFeed = new Subject<Category[]>();
    categoryService.loadCategories.and.returnValue(catalogFeed);
    const currencyService = jasmine.createSpyObj('CurrencyService', ['formatCurrency']);
    currencyService.formatCurrency.and.callFake(
      (amount: number, code: string) => `${code} ${amount.toFixed(2)}`);
    const translationService = jasmine.createSpyObj('TranslationService', ['t']);
    const translations: Record<string, string> = {
      'common.expense': 'Expense',
      'common.income': 'Income',
    };
    translationService.t.and.callFake((key: string) => translations[key] ?? key);
    const dateFormatService = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRange']);
    dateFormatService.formatDate.and.callFake((d: Date) => d.toISOString().slice(0, 10));
    dateFormatService.formatRange.and.callFake((start: Date, end: Date) => translationService.t('common.dateRange', {
      start: dateFormatService.formatDate(start),
      end: dateFormatService.formatDate(end),
    }));

    await TestBed.configureTestingModule({
      imports: [AiSearchDialogComponent],
      providers: [
        { provide: AnalyticsService, useValue: analytics },
        { provide: NlSearchService, useValue: nlSearch },
        { provide: NotificationService, useValue: notifications },
        { provide: PendingFiltersService, useValue: pendingFilters },
        { provide: Router, useValue: router },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: SearchAnswerHistoryService, useValue: answerHistory },
        { provide: CategoryService, useValue: categoryService },
        { provide: GoalService, useValue: goalService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
        { provide: DateFormatService, useValue: dateFormatService },
        provideNoMotion(),
      ],
    })
      .overrideProvider(MatDialog, { useValue: matDialog })
      .compileComponents();

    fixture = TestBed.createComponent(AiSearchDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('does not search with an empty query', async () => {
    component.query = '   ';
    await component.submit();
    expect(nlSearch.search).not.toHaveBeenCalled();
  });

  it('ignores Enter while an IME composition is being confirmed', () => {
    nlSearch.search.and.resolveTo({ kind: 'filter', filters: {} });
    component.query = 'コンビニ';
    component.onEnter(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229 } as KeyboardEventInit));
    expect(nlSearch.search).not.toHaveBeenCalled();
  });

  it('hides the interpreting spinner behind the role=status text beside it', () => {
    component.isLoading.set(true);
    fixture.detectChanges();

    const spinner = fixture.nativeElement.querySelector('.loading mat-spinner');
    expect(spinner?.getAttribute('aria-hidden')).toBe('true');
  });

  describe("an interpreted period, in the reader's language", () => {
    const june1 = new Date(2026, 5, 1);
    const june30 = new Date(2026, 5, 30);
    const inLanguage = (locale: 'en' | 'ja' | 'tc') =>
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator(locale));
    const day = (date: Date) => TestBed.inject(DateFormatService).formatDate(date);
    const OPEN_END = {
      en: (start: string) => `${start} – …`,
      ja: (start: string) => `${start}〜…`,
      tc: (start: string) => `${start} 至 …`,
    } as const;
    const OPEN_START = {
      en: (end: string) => `… – ${end}`,
      ja: (end: string) => `…〜${end}`,
      tc: (end: string) => `… 至 ${end}`,
    } as const;

    for (const locale of ['ja', 'tc'] as const) {
      it(`reads a closed period as the Date format's range, in ${locale}`, () => {
        inLanguage(locale);

        expect(component.periodLabel({ startDate: june1, endDate: june30 }))
          .toBe(catalogTranslator(locale)('common.dateRange', { start: day(june1), end: day(june30) }));
        expect(TestBed.inject(DateFormatService).formatRange).toHaveBeenCalledWith(june1, june30);
      });
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`keeps an ellipsis for an open end inside the language's range pattern, in ${locale}`, () => {
        inLanguage(locale);

        expect(component.periodLabel({ startDate: june1 })).toBe(OPEN_END[locale](day(june1)));
        expect(component.periodLabel({ endDate: june30 })).toBe(OPEN_START[locale](day(june30)));
      });
    }
  });

  describe('filter results', () => {
    it('shows the interpreted filters as chips', async () => {
      await searchWith({
        kind: 'filter',
        filters: {
          type: 'expense',
          categoryId: 'food',
          startDate: new Date(2026, 5, 1),
          endDate: new Date(2026, 5, 30),
          minAmount: 50,
        },
      });

      const chips = Array.from(
        fixture.nativeElement.querySelectorAll('.summary-chip'),
        (el) => (el as HTMLElement).textContent?.trim());
      expect(chips).toContain('Expense');
      expect(chips).toContain('Food & Drinks');
      expect(chips).toContain('≥ 50');
    });

    it('names a category chip the catalog lacks by the Unknown key', async () => {
      await searchWith({ kind: 'filter', filters: { categoryId: 'deleted-custom' } });

      const chips = Array.from(
        fixture.nativeElement.querySelectorAll('.summary-chip'),
        (el) => (el as HTMLElement).textContent?.trim());
      expect(chips).toEqual(['common.unknownCategory']);
    });

    it('apply hands the filters off and navigates to the transactions page', async () => {
      const filters = { categoryId: 'food' };
      await searchWith({ kind: 'filter', filters });

      (fixture.nativeElement.querySelector('.result-block button') as HTMLButtonElement).click();

      expect(pendingFilters.apply).toHaveBeenCalledWith(filters);
      expect(router.navigate).toHaveBeenCalledWith(['/transactions']);
      expect(dialogRef.close).toHaveBeenCalled();
    });

    describe('goal chips', () => {
      const trip = { id: 'goal-japan', name: 'Japan Trip' } as Goal;

      it('names a matched goal from the warm goals signal', async () => {
        goalService.goals.and.returnValue([trip]);

        await searchWith({ kind: 'filter', filters: { goalId: 'goal-japan' } });

        const chips = Array.from(
          fixture.nativeElement.querySelectorAll('.summary-chip'),
          (el) => (el as HTMLElement).textContent?.trim());
        expect(chips).toEqual(['Japan Trip']);
      });

      it('shows the goal chip beside the other interpreted parts', async () => {
        goalService.goals.and.returnValue([trip]);

        await searchWith({
          kind: 'filter',
          filters: {
            type: 'expense',
            categoryId: 'food',
            goalId: 'goal-japan',
            startDate: new Date(2026, 5, 1),
            endDate: new Date(2026, 5, 30),
          },
        });

        const chips = Array.from(
          fixture.nativeElement.querySelectorAll('.summary-chip'),
          (el) => (el as HTMLElement).textContent?.trim());
        expect(chips).toContain('Japan Trip');
        expect(chips).toContain('Expense');
        expect(chips).toContain('Food & Drinks');
      });

      it('fetches the goals once when the signal is cold, then names the goal', async () => {
        goalService.listAll.and.resolveTo([trip]);

        await searchWith({ kind: 'filter', filters: { goalId: 'goal-japan' } });
        await fixture.whenStable();
        fixture.detectChanges();

        const chips = Array.from(
          fixture.nativeElement.querySelectorAll('.summary-chip'),
          (el) => (el as HTMLElement).textContent?.trim());
        expect(chips).toEqual(['Japan Trip']);
        expect(goalService.listAll).toHaveBeenCalledTimes(1);

        await searchWith({ kind: 'filter', filters: { goalId: 'goal-japan' } });
        expect(goalService.listAll).toHaveBeenCalledTimes(1);
      });

      it('leaves the one-shot read alone while the signal is warm', async () => {
        goalService.goals.and.returnValue([trip]);

        await searchWith({ kind: 'filter', filters: { goalId: 'goal-japan' } });

        expect(goalService.listAll).not.toHaveBeenCalled();
      });

      it('falls back to the raw id when no loaded goal matches', async () => {
        goalService.goals.and.returnValue([
          { id: 'goal-other', name: 'Emergency Fund' } as Goal,
        ]);

        await searchWith({ kind: 'filter', filters: { goalId: 'goal-gone' } });

        const chips = Array.from(
          fixture.nativeElement.querySelectorAll('.summary-chip'),
          (el) => (el as HTMLElement).textContent?.trim());
        expect(chips).toEqual(['goal-gone']);
      });
    });
  });

  describe('answer results', () => {
    it('renders a computed money answer with the match count', async () => {
      await searchWith({
        kind: 'answer',
        answer: {
          operation: 'sum',
          value: 123.4,
          currency: 'USD',
          transactionCount: 7,
          scope: { startDate: new Date(2026, 5, 1), endDate: new Date(2026, 5, 30) },
        },
      });

      const text = fixture.nativeElement.textContent;
      expect(text).toContain('USD 123.40');
      expect(text).toContain('aiSearch.matchCount');
    });

    it('renders top-category groups', async () => {
      await searchWith({
        kind: 'answer',
        answer: {
          operation: 'topCategories',
          value: 80,
          currency: 'USD',
          transactionCount: 4,
          scope: {},
          groups: [
            { categoryId: 'food', total: 80 },
            { categoryId: 'transport', total: 40 },
          ],
        },
      });

      const rows = Array.from(
        fixture.nativeElement.querySelectorAll('.answer-groups li'),
        (el) => (el as HTMLElement).textContent);
      expect(rows.length).toBe(2);
      expect(rows[0]).toContain('Food & Drinks');
      expect(rows[0]).toContain('USD 80.00');
    });

    it('shows an empty state instead of a number when nothing matched', async () => {
      await searchWith({
        kind: 'answer',
        answer: { operation: 'average', value: 0, currency: 'USD', transactionCount: 0, scope: {} },
      });

      expect(fixture.nativeElement.querySelector('.answer-empty')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.answer-value')).toBeNull();
    });

    it('shows the extreme transaction for max answers', async () => {
      await searchWith({
        kind: 'answer',
        answer: {
          operation: 'max',
          value: 90,
          currency: 'USD',
          transactionCount: 3,
          scope: {},
          extremeTransaction: createTransaction({ description: 'Flight home', amount: 90 }),
        },
      });

      expect(fixture.nativeElement.textContent).toContain('Flight home');
    });
  });

  describe('fallback results', () => {
    it('shows the offline notice and an apply-as-keyword button', async () => {
      await searchWith({
        kind: 'keywordFallback',
        filters: { searchQuery: 'coffee' },
        reason: 'offline',
      });

      expect(fixture.nativeElement.textContent).toContain('aiSearch.offlineFallback');
      const button = fixture.nativeElement.querySelector('.fallback button') as HTMLButtonElement;
      button.click();
      expect(pendingFilters.apply).toHaveBeenCalledWith({ searchQuery: 'coffee' });
    });

    it('maps each reason to its notice key', () => {
      expect(component.fallbackNoticeKey('offline')).toBe('aiSearch.offlineFallback');
      expect(component.fallbackNoticeKey('noProvider')).toBe('aiSearch.noProviderFallback');
      expect(component.fallbackNoticeKey('error')).toBe('aiSearch.errorFallback');
    });
  });

  describe('the category catalog', () => {
    it('is subscribed when the dialog opens', () => {
      expect(catalogFeed.observed).toBeTrue();
    });

    it('is released when the dialog closes', () => {
      expect(catalogFeed.observed).withContext('held while the dialog is open').toBeTrue();

      fixture.destroy();

      expect(catalogFeed.observed).withContext('released with the dialog').toBeFalse();
    });
  });

  describe('answer history', () => {
    const rec = (
      id: string,
      millis: number,
      overrides: Partial<Omit<SearchAnswerRecord, 'kind'>> = {},
    ): SearchAnswerRecord => ({
      id,
      userId: 'user123',
      schemaVersion: SEARCH_ANSWER_SCHEMA_VERSION,
      kind: 'aggregate',
      query: `question ${id}`,
      operation: 'sum',
      limit: 3,
      scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
      baseCurrency: 'USD',
      value: 421.5,
      currency: 'USD',
      transactionCount: 17,
      computedAt: Timestamp.fromMillis(millis),
      lastUsedAt: Timestamp.fromMillis(millis),
      ...overrides,
    });

    it('shows the latest five stored answers with a see-all link when idle', () => {
      storedAnswers.set([1, 2, 3, 4, 5, 6].map(i => rec(`a-${i}`, 1_000_000 - i)));
      fixture.detectChanges();

      const rows = fixture.nativeElement.querySelectorAll('.history-row');
      expect(rows.length).toBe(5);
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('aiSearch.historyTitle');
      expect(text).toContain('aiSearch.historySeeAll');
      expect(text).toContain('question a-1');
    });

    it('renders no history section when nothing is stored', () => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.history-section')).toBeNull();
    });

    it('reopening shows the stored snapshot and touches recency with no model call', () => {
      storedAnswers.set([rec('a-1', 1_000_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(answerHistory.touch).toHaveBeenCalledWith('a-1');
      expect(nlSearch.search).not.toHaveBeenCalled();
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('USD 421.50');
      expect(text).toContain('aiSearch.historyComputedAt');
      expect(fixture.nativeElement.querySelector('.history-section')).toBeNull();
    });

    it('refresh replays the stored intent locally and persists the fresh figures', async () => {
      storedAnswers.set([rec('a-1', 1_000_000)]);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
      fixture.detectChanges();

      const fresh = {
        operation: 'sum' as const,
        value: 500,
        currency: 'USD',
        transactionCount: 21,
        scope: {},
      };
      nlSearch.replayAggregate.and.resolveTo(fresh);

      (fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement).click();
      await fixture.whenStable();

      expect(nlSearch.replayAggregate).toHaveBeenCalledWith(
        'sum',
        jasmine.objectContaining({
          startDate: jasmine.any(Date),
          endDate: jasmine.any(Date),
        }),
        3,
      );
      expect(answerHistory.refreshAnswer).toHaveBeenCalledWith('a-1', fresh);
      expect(nlSearch.search).not.toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledWith('aiSearch.historyRefreshed');
    });

    it('reports a failed refresh and releases the button', async () => {
      storedAnswers.set([rec('a-1', 1_000_000)]);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
      fixture.detectChanges();
      nlSearch.replayAggregate.and.rejectWith(new Error('firestore down'));

      (fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement).click();
      await fixture.whenStable();

      expect(notifications.error).toHaveBeenCalledWith('aiSearch.historyRefreshFailed');
      expect(notifications.success).not.toHaveBeenCalled();
      expect(fixture.componentInstance.isRefreshing()).toBeFalse();
    });

    it('deleting a row asks for confirmation first', async () => {
      storedAnswers.set([rec('a-1', 1_000_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-delete') as HTMLButtonElement).click();
      await fixture.whenStable();

      expect(matDialog.open).toHaveBeenCalled();
      expect(answerHistory.deleteAnswer).toHaveBeenCalledWith('a-1');
    });

    describe('saying what was deleted', () => {
      const WORDS = {
        en: { deleted: 'Deleted coffee in August', failed: "Couldn't delete coffee in August" },
        ja: { deleted: '「coffee in August」を削除しました。', failed: '「coffee in August」を削除できませんでした。' },
        tc: { deleted: '已刪除「coffee in August」。', failed: '無法刪除「coffee in August」。' },
      } as const;

      /** Lists one saved answer and presses its delete, the confirm answered as the describe's dialog answers. */
      async function deleteTheAnswer(): Promise<void> {
        storedAnswers.set([rec('a-1', 1_000_000, { query: 'coffee in August' })]);
        fixture.detectChanges();
        (fixture.nativeElement.querySelector('.history-delete') as HTMLButtonElement).click();
        await fixture.whenStable();
      }

      it('a confirmed delete raises one success with the question, and only once it has landed', async () => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(echoTranslation);
        let land!: () => void;
        answerHistory.deleteAnswer.and.returnValue(new Promise<void>(resolve => (land = resolve)));
        await deleteTheAnswer();
        expect(notifications.success).withContext('while the delete is out').not.toHaveBeenCalled();

        land();
        await fixture.whenStable();

        expect(notifications.success)
          .toHaveBeenCalledOnceWith(echoTranslation('aiSearch.historyDeleted', { query: 'coffee in August' }));
        expect(notifications.error).not.toHaveBeenCalled();
      });

      it('a delete that fails raises the error with the question, and no success', async () => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(echoTranslation);
        answerHistory.deleteAnswer.and.rejectWith(new Error('permission-denied'));

        await deleteTheAnswer();

        expect(notifications.error)
          .toHaveBeenCalledOnceWith(echoTranslation('aiSearch.historyDeleteFailed', { query: 'coffee in August' }));
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('a declined confirm raises nothing', async () => {
        matDialog.open.and.returnValue({ afterClosed: () => of(false) } as MatDialogRef<unknown>);

        await deleteTheAnswer();

        expect(answerHistory.deleteAnswer).not.toHaveBeenCalled();
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.error).not.toHaveBeenCalled();
      });

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`reads both notices from the catalog, in ${locale}`, async () => {
          const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
          translation.t.and.callFake(catalogTranslator(locale));
          await deleteTheAnswer();
          answerHistory.deleteAnswer.and.rejectWith(new Error('permission-denied'));
          (fixture.nativeElement.querySelector('.history-delete') as HTMLButtonElement).click();
          await fixture.whenStable();

          expect(notifications.success.calls.allArgs()).toEqual([[WORDS[locale].deleted]]);
          expect(notifications.error.calls.allArgs()).toEqual([[WORDS[locale].failed]]);
        });
      }
    });

    describe('focus after a preview delete, through the real rows', () => {
      const ids = ['a-1', 'a-2', 'a-3'];

      const deleteOf = (id: string): HTMLButtonElement => {
        const rows = Array.from(fixture.nativeElement.querySelectorAll('.history-row')) as HTMLElement[];
        const row = rows.find(each => each.textContent?.includes(`question ${id}`))!;
        return row.querySelector('.history-delete') as HTMLButtonElement;
      };

      const searchBox = (): HTMLInputElement => fixture.nativeElement.querySelector('input[matInput]');

      function list(keep: string[]): void {
        storedAnswers.set(keep.map((id, i) => rec(id, 1_000_000 - i)));
        fixture.detectChanges();
        TestBed.tick();
      }

      function deleteWith(id: string): void {
        const button = deleteOf(id);
        button.focus();
        button.click();
        fixture.detectChanges();
        TestBed.tick();
      }

      beforeEach(() => list(ids));

      it('lands on the next record\'s delete when the first goes', () => {
        deleteWith('a-1');
        expect(answerHistory.deleteAnswer).toHaveBeenCalledWith('a-1');
        list(['a-2', 'a-3']);

        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement).toBe(deleteOf('a-2'));
      });

      it('lands on the delete before when the last goes', () => {
        deleteWith('a-3');
        list(['a-1', 'a-2']);

        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement).toBe(deleteOf('a-2'));
      });

      it('lands on the search box when the only record goes', () => {
        list(['a-1']);
        deleteWith('a-1');
        list([]);

        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement).toBe(searchBox());
      });

      it('moves nothing when the confirm is cancelled', () => {
        matDialog.open.and.returnValue({ afterClosed: () => of(false) } as MatDialogRef<unknown>);
        const button = deleteOf('a-2');
        deleteWith('a-2');

        expect(answerHistory.deleteAnswer).not.toHaveBeenCalled();
        list(ids);
        expect(document.activeElement).toBe(button);
      });
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names each row's pin and delete by its question and day in ${locale}`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale));
        const pinned = rec('a-1', Date.UTC(2026, 7, 14, 12), { query: 'coffee in August', pinned: true });
        const loose = rec('a-2', Date.UTC(2026, 6, 2, 12), { query: 'rent this year' });
        storedAnswers.set([pinned, loose]);
        fixture.detectChanges();

        const rows = Array.from(fixture.nativeElement.querySelectorAll('.history-row')) as HTMLElement[];
        const named = (selector: string) => rows.map(row => accessibleName(row.querySelector(selector)!));
        const params = (record: SearchAnswerRecord) =>
          ({ query: record.query, date: record.computedAt.toDate().toISOString().slice(0, 10) });

        expect(named('.history-pin')).toEqual([
          t('aiSearch.historyPinLabel', params(pinned)),
          t('aiSearch.historyPinLabel', params(loose)),
        ]);
        expect(rows.map(row => row.querySelector('.history-pin')!.getAttribute('aria-pressed')))
          .withContext('the pin says whether it is pressed')
          .toEqual(['true', 'false']);
        expect(named('.history-delete')).toEqual([
          t('aiSearch.historyDeleteLabel', params(pinned)),
          t('aiSearch.historyDeleteLabel', params(loose)),
        ]);
      });
    }

    describe("a saved answer's pin, filled when pinned and outlined when not", () => {
      const FILLED = 'Material Icons';
      const OUTLINED = 'Material Icons Outlined';

      const pinOf = (id: string): HTMLButtonElement => {
        const rows = Array.from(fixture.nativeElement.querySelectorAll('.history-row')) as HTMLElement[];
        const row = rows.find(each => each.textContent?.includes(`question ${id}`))!;
        return row.querySelector('.history-pin') as HTMLButtonElement;
      };
      const glyphOf = (pin: HTMLElement): HTMLElement => pin.querySelector('mat-icon') as HTMLElement;
      const familyOf = (glyph: HTMLElement): string =>
        getComputedStyle(glyph).fontFamily.split(',')[0].replace(/["']/g, '').trim();
      const boxOf = (element: HTMLElement) => {
        const { width, height } = element.getBoundingClientRect();
        return { width, height };
      };

      beforeEach(() => {
        storedAnswers.set([rec('a-1', 2_000, { pinned: true }), rec('a-2', 1_000)]);
        fixture.detectChanges();
      });

      for (const palette of PALETTES) {
        it(`draws a pinned answer's glyph from the filled icon font and an unpinned one's from the outlined, in ${palette.name}`, () => {
          inPalette(palette.classes, () => {
            const pinned = glyphOf(pinOf('a-1'));
            const loose = glyphOf(pinOf('a-2'));

            expect(familyOf(pinned)).withContext('the pinned glyph').toBe(FILLED);
            expect(familyOf(loose)).withContext('the unpinned glyph').toBe(OUTLINED);
            expect(familyOf(pinned)).withContext('the two differ by more than colour').not.toBe(familyOf(loose));
          });
        });
      }

      it('swaps the face and aria-pressed together on a press, and back on the next', () => {
        const state = () => ({
          family: familyOf(glyphOf(pinOf('a-2'))),
          pressed: pinOf('a-2').getAttribute('aria-pressed'),
        });
        expect(state()).toEqual({ family: OUTLINED, pressed: 'false' });

        pinOf('a-2').click();
        fixture.detectChanges();
        expect(answerHistory.togglePin).toHaveBeenCalledWith('a-2', true);
        expect(state()).withContext('after the first press').toEqual({ family: FILLED, pressed: 'true' });

        pinOf('a-2').click();
        fixture.detectChanges();
        expect(answerHistory.togglePin).toHaveBeenCalledWith('a-2', false);
        expect(state()).withContext('after the second press').toEqual({ family: OUTLINED, pressed: 'false' });
      });

      it('keeps its name, its ligature, its hidden glyph and both boxes the same pinned and unpinned', () => {
        const read = () => ({
          name: accessibleName(pinOf('a-2')),
          ligature: glyphOf(pinOf('a-2')).textContent?.trim(),
          hidden: glyphOf(pinOf('a-2')).getAttribute('aria-hidden'),
          button: boxOf(pinOf('a-2')),
          glyph: boxOf(glyphOf(pinOf('a-2'))),
        });
        const loose = read();
        expect(loose.ligature).toBe('push_pin');
        expect(loose.hidden).toBe('true');

        pinOf('a-2').click();
        fixture.detectChanges();
        expect(pinOf('a-2').getAttribute('aria-pressed')).toBe('true');
        expect(read()).toEqual(loose);
      });
    });

    it('see-all closes the dialog and navigates to the history page', () => {
      storedAnswers.set([rec('a-1', 1_000_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-see-all') as HTMLButtonElement).click();

      expect(dialogRef.close).toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/search-history']);
    });

    it('submitting a new question leaves the snapshot view', async () => {
      storedAnswers.set([rec('a-1', 1_000_000)]);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.answer-computed-at')).toBeTruthy();

      await searchWith({ kind: 'filter', filters: {} });

      expect(fixture.nativeElement.querySelector('.answer-computed-at')).toBeNull();
    });

  describe('filter records and search_history_used', () => {
    const filterRec = (id: string, millis: number) =>
      ({ ...rec(id, millis), kind: 'filter', query: 'coffee last month' }) as never;

    it('opening a filter record applies its scope and closes the dialog', () => {
      storedAnswers.set([filterRec('f-1', 1_000_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();

      expect(pendingFilters.apply).toHaveBeenCalled();
      expect(analytics.trackSearchHistoryUsed).toHaveBeenCalledWith({ action: 'apply' });
    });

    it('shows a filter label where an answer would show its figure', () => {
      storedAnswers.set([filterRec('f-1', 1_000_000)]);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('aiSearch.historyFilterRecord');
    });

    it('reports a reopen when a stored answer is opened', () => {
      storedAnswers.set([rec('a-1', 1_000_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();

      expect(analytics.trackSearchHistoryUsed).toHaveBeenCalledWith({ action: 'reopen' });
    });
  });
  });

  describe('the question above the box (real template)', () => {
    const LOCALES = ['en', 'ja', 'tc'] as const;
    type Locale = (typeof LOCALES)[number];
    const QUESTION = {
      en: 'Ask about your transactions',
      ja: '取引について質問',
      tc: '詢問你的交易',
    } as const;
    /** The dialog's body in a 320px window: the window's width, which a dialog takes on a phone, less Material's 24px of padding on each side. */
    const PHONE_BODY_PX = 272;
    /** A body 32px narrower than the phone's, which is narrower than a scrollbar in the body leaves it. */
    const NARROW_BODY_PX = 240;

    const host = () => fixture.nativeElement as HTMLElement;
    const body = () => host().querySelector('mat-dialog-content') as HTMLElement;
    const question = () => host().querySelector<HTMLLabelElement>('label.search-label');
    const box = () => host().querySelector('input[matInput]') as HTMLInputElement;
    const field = () => host().querySelector('.search-field') as HTMLElement;
    const hint = () => host().querySelector('.hint') as HTMLElement;

    /**
     * Builds the dialog again in `locale`'s words. The translate pipe keeps
     * the words it first read from a stub that has no locale signal, so the
     * dialog the outer setup built stays in keys; it is destroyed first, since
     * the label finds its box by an id the two would share.
     */
    function openIn(locale: Locale): void {
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator(locale));
      fixture.destroy();
      fixture = TestBed.createComponent(AiSearchDialogComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    }

    /**
     * The dialog in `locale`, its body `widthPx` wide, in the pinned face at
     * the text size. The template stands outside Material's dialog container
     * here, and the container is what pads the body, so the host's width is
     * the body's.
     */
    function layOut(locale: Locale, widthPx: number, scale: 1 | 1.3): void {
      openIn(locale);
      host().style.display = 'block';
      host().style.width = `${widthPx}px`;
      body().style.display = 'block';
      pinToggleFace(host());
      if (scale === 1.3) atExtraLarge(fixture);
      fixture.detectChanges();
      settleAnimations(document);
    }

    /** Fails unless the label's words are inside the body, above the field and not cut; in en, each word whole on one line. */
    function expectWholeAboveTheField(label: HTMLElement, locale: Locale, context: string): void {
      const inside = body().getBoundingClientRect();
      const words = label.getBoundingClientRect();
      expect(words.height).withContext(`${context}: the label's height, px`).toBeGreaterThan(0);
      expect(words.left).withContext(`${context}: the label starts inside the body`).toBeGreaterThanOrEqual(inside.left - 0.5);
      expect(words.right).withContext(`${context}: the label ends inside the body`).toBeLessThanOrEqual(inside.right + 0.5);
      expect(words.top).withContext(`${context}: the label's first line inside the body`).toBeGreaterThanOrEqual(inside.top - 0.5);
      expect(words.bottom)
        .withContext(`${context}: the label's last line, px, against the field's top`)
        .toBeLessThanOrEqual(field().getBoundingClientRect().top + 0.5);
      expect(label.clientWidth).withContext(`${context}: the label's box, px`).toBeGreaterThan(0);
      expect(label.scrollWidth)
        .withContext(`${context}: the label's words, px, against its box`)
        .toBeLessThanOrEqual(label.clientWidth);
      if (locale === 'en') {
        expect(brokenWords(label)).withContext(`${context}: words split across lines`).toEqual([]);
      }
    }

    for (const locale of LOCALES) {
      it(`names the search box by the label above it, with no placeholder, and describes it by the examples line, in ${locale}`, () => {
        openIn(locale);
        const t = catalogTranslator(locale);
        const label = question();
        const describedBy = box().getAttribute('aria-describedby');

        expect(t('aiSearch.questionLabel')).withContext("the catalog's question").toBe(QUESTION[locale]);
        expect(label?.textContent?.trim()).withContext("the label's words").toBe(QUESTION[locale]);
        expect(label?.htmlFor).withContext('the box the label is for').toBe(box().id);
        expect(accessibleName(box())).withContext("the box's name").toBe(QUESTION[locale]);
        expect(box().hasAttribute('placeholder')).withContext('a placeholder on the box').toBeFalse();
        expect(describedBy).withContext('what the box is described by, once Material has synced its ids').toBeTruthy();
        expect(describedBy).withContext("the examples line's id").toBe(hint().id);
        expect(accessibleDescription(box())).withContext("the box's description").toBe(t('aiSearch.examplesHint'));

        component.isLoading.set(true);
        fixture.detectChanges();
        component.isLoading.set(false);
        fixture.detectChanges();
        expect(box().getAttribute('aria-describedby'))
          .withContext('what the box is described by, after a search has disabled it and given it back')
          .toBe(hint().id);
      });

      for (const widthPx of [PHONE_BODY_PX, NARROW_BODY_PX]) {
        for (const scale of [1, 1.3] as const) {
          it(`stands the question whole above the field in a ${widthPx}px body at text size ${scale}, in ${locale}`, () => {
            layOut(locale, widthPx, scale);
            const context = `${locale} in a ${widthPx}px body at ${scale}`;
            const label = question();
            expect(label).withContext(`${context}: the label above the box`).not.toBeNull();
            if (!label) return;

            expect(Math.round(body().getBoundingClientRect().width))
              .withContext(`${context}: the body as wide as the reading`)
              .toBe(widthPx);
            expectWholeAboveTheField(label, locale, context);
            expect(body().scrollWidth)
              .withContext(`${context}: the body's content, px, against its box`)
              .toBeLessThanOrEqual(body().clientWidth);
          });
        }
      }

      it(`wraps the question to a second line in a body too narrow for one, and cuts nothing, in ${locale}`, () => {
        layOut(locale, PHONE_BODY_PX, 1.3);
        const label = question();
        expect(label).withContext(`${locale}: the label above the box`).not.toBeNull();
        if (!label) return;

        let widthPx = PHONE_BODY_PX;
        while (textLines(label) < 2 && widthPx > 48) {
          widthPx -= 8;
          host().style.width = `${widthPx}px`;
        }

        expect(textLines(label)).withContext(`${locale}: the label's lines in a ${widthPx}px body`).toBeGreaterThanOrEqual(2);
        expectWholeAboveTheField(label, locale, `${locale} in a ${widthPx}px body at 1.3`);
      });
    }
  });

  describe('colours', () => {
    const THEMES = ['light', 'dark'] as const;
    let host: HTMLElement;

    beforeEach(() => {
      host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.background = 'var(--mat-sys-surface)';
    });

    function expectReadable(el: Element, context: string): void {
      expect(ratio(paintedColor(el), paintedBackground(el)))
        .withContext(context)
        .toBeGreaterThanOrEqual(4.5);
    }

    it('paints the hint, the interpreting line and the interpreted-as label at AA or better, in both themes', async () => {
      component.isLoading.set(true);
      fixture.detectChanges();
      const interpreting = host.querySelector('.loading span') as HTMLElement;
      for (const theme of THEMES) {
        withTheme(theme, () => expectReadable(interpreting, `${theme} interpreting line`));
      }

      component.isLoading.set(false);
      await searchWith({ kind: 'filter', filters: { type: 'expense' } });
      const hint = host.querySelector('.hint') as HTMLElement;
      const label = host.querySelector('.result-block .result-label') as HTMLElement;
      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectReadable(hint, `${theme} hint on the dialog`);
          expectReadable(label, `${theme} interpreted-as label on its block`);
        });
      }
    });

    it('paints the question above the box at AA or better on the dialog, in both themes', () => {
      const question = host.querySelector('label.search-label');
      expect(question).withContext('the label above the box').not.toBeNull();
      if (!question) return;
      for (const theme of THEMES) {
        withTheme(theme, () => expectReadable(question, `${theme} question on the dialog`));
      }
    });

    it('edges each interpreted-filter chip in the theme line colour, in both themes', async () => {
      await searchWith({ kind: 'filter', filters: { type: 'expense' } });
      const chip = host.querySelector('.summary-chip') as HTMLElement;
      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectToken(chip, '--border-primary', `${theme} chip edge`, 'border-top-color');
        });
      }
    });

    it('paints the fallback notice at AA or better on its block, in both themes', async () => {
      await searchWith({ kind: 'keywordFallback', filters: { searchQuery: 'coffee' }, reason: 'offline' });
      const notice = host.querySelector('.fallback-notice') as HTMLElement;
      for (const theme of THEMES) {
        withTheme(theme, () => expectReadable(notice, `${theme} fallback notice on its block`));
      }
    });

    it("paints a history row's meta line at AA or better, at rest and hovered, in both themes", () => {
      storedAnswers.set([{
        id: 'a-1',
        userId: 'user123',
        schemaVersion: SEARCH_ANSWER_SCHEMA_VERSION,
        kind: 'aggregate',
        query: 'question a-1',
        operation: 'sum',
        limit: 3,
        scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
        baseCurrency: 'USD',
        value: 421.5,
        currency: 'USD',
        transactionCount: 17,
        computedAt: Timestamp.fromMillis(1_000_000),
        lastUsedAt: Timestamp.fromMillis(1_000_000),
      }]);
      fixture.detectChanges();
      const open = host.querySelector('.history-open') as HTMLElement;
      const meta = host.querySelector('.history-meta') as HTMLElement;
      const hovered = hoverValue(open, '.history-open', 'background');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectReadable(meta, `${theme} meta line at rest`);
          open.style.background = hovered;
          try {
            expectReadable(meta, `${theme} meta line hovered`);
          } finally {
            open.style.background = '';
          }
        });
      }
    });
  });

  it('gives its lone action the shared row, and leaves it unstacked and unstretched under the phone rule', async () => {
    await readDialogActions(AiSearchDialogComponent, {}, container => {
      expectSharedRow(actionRowLook(container), 'Smart Search');
      expectNotStacked(stackedLook(container), 'Smart Search');
    });
  });

  it('its Close is a text button, and no button of its row is filled', async () => {
    await readDialogActions(AiSearchDialogComponent, {}, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['text']);
    });
  });
});
