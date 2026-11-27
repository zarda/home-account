import { TestBed } from '@angular/core/testing';
import { Timestamp } from '@angular/fire/firestore';
import { of } from 'rxjs';
import { NlSearchService } from './nl-search.service';
import { AIStrategyService } from './ai-strategy.service';
import { AnalyticsService } from './analytics.service';
import { AuthService } from './auth.service';
import { BudgetService } from './budget.service';
import { CategoryService } from './category.service';
import { CloudLLMProviderService } from './cloud-llm-provider.service';
import { CurrencyService } from './currency.service';
import { GoalService } from './goal.service';
import { PwaService } from './pwa.service';
import { SearchAnswerHistoryService } from './search-answer-history.service';
import { SearchHistoryService } from './search-history.service';
import { TransactionService } from './transaction.service';
import { TranslationService } from './translation.service';
import { SearchIntent, Transaction, User } from '../../models';
import { createCategory, createTransaction, createUser } from './testing/test-data';

describe('NlSearchService', () => {
  let service: NlSearchService;
  let aiStrategy: { canUseCloud: jasmine.Spy };
  let pwaService: { isOnline: jasmine.Spy };
  let cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService>;
  let transactionService: jasmine.SpyObj<TransactionService>;
  let searchHistory: jasmine.SpyObj<SearchHistoryService>;
  let answerHistory: jasmine.SpyObj<SearchAnswerHistoryService>;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let goalService: { goals: jasmine.Spy; exportAll: jasmine.Spy };
  let budgetService: { budgets: jasmine.Spy; exportAll: jasmine.Spy };
  let categoryService: { categories: jasmine.Spy; exportAll: jasmine.Spy };

  function expense(amount: number, categoryId: string, overrides: Partial<Transaction> = {}): Transaction {
    return createTransaction({
      type: 'expense', amount, categoryId, amountInBaseCurrency: amount, ...overrides,
    });
  }

  function mockIntent(intent: SearchIntent): void {
    cloudLLMProvider.interpretSearchQuery.and.resolveTo(intent);
  }

  beforeEach(() => {
    aiStrategy = { canUseCloud: jasmine.createSpy('canUseCloud').and.returnValue(true) };
    pwaService = { isOnline: jasmine.createSpy('isOnline').and.returnValue(true) };
    cloudLLMProvider = jasmine.createSpyObj('CloudLLMProviderService', ['interpretSearchQuery']);
    transactionService = jasmine.createSpyObj('TransactionService', [
      'getTransactionsInRange',
      'getTransactionsInRangeOnce',
    ]);
    transactionService.getTransactionsInRange.and.returnValue(of([]));
    transactionService.getTransactionsInRangeOnce.and.resolveTo([]);
    searchHistory = jasmine.createSpyObj('SearchHistoryService', ['recordRecent']);
    searchHistory.recordRecent.and.resolveTo();
    answerHistory = jasmine.createSpyObj('SearchAnswerHistoryService', [
      'recordAnswer',
      'recordFilter',
    ]);
    answerHistory.recordAnswer.and.resolveTo();
    answerHistory.recordFilter.and.resolveTo();
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackAiAssistUsed']);

    // Cold signals with a one-shot fallback, which is how the catalogs reach
    // a search opened from a page that never subscribed to either.
    goalService = {
      goals: jasmine.createSpy('goals').and.returnValue([]),
      exportAll: jasmine.createSpy('exportAll').and.resolveTo([]),
    };
    budgetService = {
      budgets: jasmine.createSpy('budgets').and.returnValue([]),
      exportAll: jasmine.createSpy('exportAll').and.resolveTo([]),
    };

    // The warm list is what a page that subscribed to categories published.
    // A cold case empties it with `categories.and.returnValue([])`, and the
    // one-shot read behind it is `exportAll`.
    categoryService = jasmine.createSpyObj('CategoryService', ['categories', 'exportAll']);
    categoryService.exportAll.and.resolveTo([]);
    categoryService.categories.and.returnValue([
      createCategory({ id: 'food', name: 'Food & Drinks', type: 'expense' }),
      createCategory({ id: 'food_groceries', name: 'Groceries', type: 'expense', parentId: 'food' }),
      createCategory({ id: 'food_restaurants', name: 'Restaurants', type: 'expense', parentId: 'food' }),
      createCategory({ id: 'transport', name: 'Transport', type: 'expense' }),
      createCategory({ id: 'transport_taxi', name: 'Taxi', type: 'expense', parentId: 'transport' }),
      createCategory({ id: 'pets', name: 'Pets', type: 'expense' }),
      createCategory({ id: 'employment', name: 'Employment', type: 'income' }),
      createCategory({ id: 'dormant', name: 'Dormant', type: 'expense', isActive: false }),
    ]);

    const currencyService = jasmine.createSpyObj('CurrencyService', ['amountInBase']);
    currencyService.amountInBase.and.callFake(
      (t: Transaction) => t.amountInBaseCurrency ?? t.amount);

    const translationService = jasmine.createSpyObj('TranslationService', ['t']);
    translationService.t.and.callFake((key: string) => key);

    const authService = {
      currentUser: () => createUser({
        preferences: { baseCurrency: 'USD' } as User['preferences'],
      }),
    };

    TestBed.configureTestingModule({
      providers: [
        NlSearchService,
        { provide: GoalService, useValue: goalService },
        { provide: BudgetService, useValue: budgetService },
        { provide: AIStrategyService, useValue: aiStrategy },
        { provide: PwaService, useValue: pwaService },
        { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
        { provide: TransactionService, useValue: transactionService },
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
        { provide: AuthService, useValue: authService },
        { provide: SearchHistoryService, useValue: searchHistory },
        { provide: SearchAnswerHistoryService, useValue: answerHistory },
        { provide: AnalyticsService, useValue: analytics },
      ],
    });

    service = TestBed.inject(NlSearchService);
  });

  describe('context sent to the model', () => {
    it('contains today, the base currency and the active catalog with parent-prefixed children', async () => {
      mockIntent({ kind: 'filter', filters: {} });
      await service.search('anything');

      const context = cloudLLMProvider.interpretSearchQuery.calls.mostRecent().args[1];
      expect(context.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(context.baseCurrency).toBe('USD');
      const groceries = context.categories.find(c => c.id === 'food_groceries');
      expect(groceries?.name).toBe('Food & Drinks / Groceries');
      expect(context.categories.some(c => c.id === 'dormant')).toBeFalse();
    });

    // Pin: the day was zero-padded by a private copy before it came from
    // `dayKey`; a single-digit month and day is the case a missing pad breaks.
    it('writes today as a zero-padded local day', async () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 0, 5, 9, 30));
      try {
        mockIntent({ kind: 'filter', filters: {} });
        await service.search('anything');

        const context = cloudLLMProvider.interpretSearchQuery.calls.mostRecent().args[1];
        expect(context.today)
          .withContext('a single-digit month and day, the case a missing pad breaks')
          .toBe('2026-01-05');
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('carries the goal and budget catalogs so a named one can be resolved', async () => {
      goalService.goals.and.returnValue([
        { id: 'g1', name: 'Japan trip', isActive: true },
        { id: 'g2', name: 'Retired goal', isActive: false },
      ]);
      budgetService.budgets.and.returnValue([
        {
          id: 'b1',
          name: 'Groceries',
          categoryId: 'food_groceries',
          period: 'monthly',
          isActive: true,
          startDate: Timestamp.fromDate(new Date(2026, 0, 10)),
        },
      ]);
      mockIntent({ kind: 'filter', filters: {} });

      await service.search('anything');

      const context = cloudLLMProvider.interpretSearchQuery.calls.mostRecent().args[1];
      expect(context.goals).toEqual([{ id: 'g1', name: 'Japan trip' }]);
      expect(context.budgets).toEqual([{
        id: 'b1',
        name: 'Groceries',
        categoryId: 'food_groceries',
        period: 'monthly',
        anchor: '2026-01-10',
      }]);
    });

    it('fetches both catalogs when no page has warmed their signals', async () => {
      // Search opens from anywhere; a cold signal would quietly reduce every
      // goal question to a keyword guess (ADR 0009).
      goalService.goals.and.returnValue([]);
      goalService.exportAll.and.resolveTo([{ id: 'g1', name: 'Japan trip', isActive: true }]);
      mockIntent({ kind: 'filter', filters: {} });

      await service.search('anything');

      expect(goalService.exportAll).toHaveBeenCalled();
      expect(budgetService.exportAll).toHaveBeenCalled();
      const context = cloudLLMProvider.interpretSearchQuery.calls.mostRecent().args[1];
      expect(context.goals).toEqual([{ id: 'g1', name: 'Japan trip' }]);
    });
  });

  describe('category catalog', () => {
    describe('when no page has warmed the signal', () => {
      // Search opens from anywhere (ADR 0009), and a signal nothing subscribed
      // to holds no built-ins either. The catalog is then the built-ins with
      // the account's stored categories merged over them, read once.
      beforeEach(() => {
        categoryService.categories.and.returnValue([]);
      });

      const customChild = () => createCategory({
        id: 'mine',
        userId: 'user-1',
        name: 'Mine',
        type: 'expense',
        parentId: 'bills',
        order: 900,
        isDefault: false,
      });

      it('rolls a built-in child into its parent in a topCategories replay', async () => {
        transactionService.getTransactionsInRangeOnce.and.resolveTo([
          expense(50, 'bills'),
          expense(30, 'bills_electricity'),
        ]);

        const answer = await service.replayAggregate('topCategories', {}, 3);

        expect(answer.groups).toEqual([{ categoryId: 'bills', total: 80 }]);
        expect(categoryService.exportAll).toHaveBeenCalledTimes(1);
      });

      it('rolls a stored custom child into its parent', async () => {
        categoryService.exportAll.and.resolveTo([customChild()]);
        transactionService.getTransactionsInRangeOnce.and.resolveTo([
          expense(50, 'mine'),
          expense(30, 'bills_electricity'),
        ]);

        const answer = await service.replayAggregate('topCategories', {}, 3);

        expect(answer.groups).toEqual([{ categoryId: 'bills', total: 80 }]);
      });

      it('narrows a replay to a parent category over its children', async () => {
        categoryService.exportAll.and.resolveTo([customChild()]);
        transactionService.getTransactionsInRangeOnce.and.resolveTo([
          expense(50, 'mine'),
          expense(30, 'bills_electricity'),
          expense(99, 'transport'),
        ]);

        const answer = await service.replayAggregate('sum', { categoryId: 'bills' }, 3);

        expect(answer.transactionCount).toBe(2);
        expect(answer.value).toBe(80);
      });

      it('matches search text against the name of a category it read', async () => {
        transactionService.getTransactionsInRangeOnce.and.resolveTo([
          expense(30, 'bills_electricity', { description: 'Monthly payment' }),
          expense(40, 'transport', { description: 'Monthly payment' }),
        ]);

        const answer = await service.replayAggregate('sum', { searchQuery: 'electricity' }, 3);

        expect(answer.transactionCount).toBe(1);
        expect(answer.value).toBe(30);
      });

      it('hands the model the built-in catalog, a child named under its parent', async () => {
        mockIntent({ kind: 'filter', filters: {} });

        await service.search('anything');

        const context = cloudLLMProvider.interpretSearchQuery.calls.mostRecent().args[1];
        expect(context.categories).toContain(jasmine.objectContaining({
          id: 'bills_electricity',
          name: 'categoryNames.bills / categoryNames.electricity',
        }));
      });

      it('reads the catalog once for an aggregate search, for the context and the answer', async () => {
        transactionService.getTransactionsInRangeOnce.and.resolveTo([
          expense(50, 'bills'),
          expense(30, 'bills_electricity'),
        ]);
        mockIntent({ kind: 'aggregate', operation: 'topCategories', filters: {}, limit: 3 });

        const result = await service.search('top categories this month');

        expect(result.kind).toBe('answer');
        if (result.kind === 'answer') {
          expect(result.answer.groups).toEqual([{ categoryId: 'bills', total: 80 }]);
        }
        expect(categoryService.exportAll).toHaveBeenCalledTimes(1);
      });

      // Pin: a sum with no category and no text never consults the catalog.
      it('does not read the catalog for a sum that names no category and no text', async () => {
        transactionService.getTransactionsInRangeOnce.and.resolveTo([
          expense(80, 'food'),
          expense(20, 'food'),
        ]);

        const answer = await service.replayAggregate('sum', {}, 3);

        expect(answer.value).toBe(100);
        expect(categoryService.exportAll).not.toHaveBeenCalled();
      });

      it('falls back to keywords, before the model is asked, when the catalog cannot be read', async () => {
        const warn = spyOn(console, 'warn');
        categoryService.exportAll.and.rejectWith(new Error('permission-denied'));
        mockIntent({ kind: 'filter', filters: {} });

        const result = await service.search('coffee');

        expect(result.kind).toBe('keywordFallback');
        if (result.kind === 'keywordFallback') {
          expect(result.reason).toBe('error');
        }
        expect(cloudLLMProvider.interpretSearchQuery).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalled();
      });

      it('counts no AI use when the catalog cannot be read, since no provider request is made', async () => {
        // ai_assist_used counts a provider request really made
        // (docs/analytics.md), and this search falls back before the model
        // is asked.
        const warn = spyOn(console, 'warn');
        categoryService.exportAll.and.rejectWith(new Error('permission-denied'));
        mockIntent({ kind: 'filter', filters: {} });

        const result = await service.search('coffee');

        expect(result.kind).toBe('keywordFallback');
        if (result.kind === 'keywordFallback') {
          expect(result.reason).toBe('error');
        }
        expect(analytics.trackAiAssistUsed).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalled();
      });

      it('rejects a topCategories replay when the catalog cannot be read', async () => {
        categoryService.exportAll.and.rejectWith(new Error('permission-denied'));

        await expectAsync(service.replayAggregate('topCategories', {}, 3))
          .toBeRejectedWithError('permission-denied');
      });
    });

    describe('when a page has warmed the signal', () => {
      // Pin: a published list is never empty (the built-ins are merged in), so
      // it is the catalog and the collection is not read.
      it('never reads the collection for a search', async () => {
        transactionService.getTransactionsInRangeOnce.and.resolveTo([
          expense(50, 'food_groceries'),
          expense(30, 'food_restaurants'),
        ]);
        mockIntent({ kind: 'aggregate', operation: 'topCategories', filters: {}, limit: 3 });

        const result = await service.search('top categories this month');

        expect(result.kind).toBe('answer');
        if (result.kind === 'answer') {
          expect(result.answer.groups).toEqual([{ categoryId: 'food', total: 80 }]);
        }
        expect(categoryService.exportAll).not.toHaveBeenCalled();
      });

      // Pin: the same for a replay, across all three reasons it would need one.
      it('never reads the collection for a replay', async () => {
        transactionService.getTransactionsInRangeOnce.and.resolveTo([
          expense(50, 'food_groceries', { description: 'Weekly shop' }),
          expense(30, 'food_restaurants', { description: 'Weekly shop' }),
        ]);

        const ranked = await service.replayAggregate('topCategories', {}, 3);
        const narrowed = await service.replayAggregate('sum', { categoryId: 'food' }, 3);
        const searched = await service.replayAggregate('sum', { searchQuery: 'Groceries' }, 3);

        expect(ranked.groups).toEqual([{ categoryId: 'food', total: 80 }]);
        expect(narrowed.value).toBe(80);
        expect(searched.value).toBe(50);
        expect(categoryService.exportAll).not.toHaveBeenCalled();
      });
    });
  });

  describe('goal-scoped aggregates', () => {
    it('counts only the rows linked to the goal', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(100, 'food', { id: 't1', goalId: 'g1' }),
        expense(40, 'food', { id: 't2', goalId: 'g1' }),
        expense(999, 'food', { id: 't3', goalId: 'g2' }),
        expense(555, 'food', { id: 't4' }),
      ]);
      mockIntent({
        kind: 'aggregate',
        operation: 'sum',
        filters: {
          goalId: 'g1',
          startDate: new Date(2026, 7, 1),
          endDate: new Date(2026, 7, 31),
        },
        limit: 3,
      });

      const result = await service.search('how much toward the Japan trip');

      expect(result.kind).toBe('answer');
      if (result.kind !== 'answer') return;
      expect(result.answer.value).toBe(140);
      expect(result.answer.transactionCount).toBe(2);
      expect(result.answer.scope.goalId).toBe('g1');
    });
  });

  describe('filter-shaped queries', () => {
    it('"show coffee purchases last month" returns the interpreted filters unchanged', async () => {
      const filters = {
        categoryId: 'food',
        startDate: new Date(2026, 5, 1),
        endDate: new Date(2026, 5, 30),
      };
      mockIntent({ kind: 'filter', filters });

      const result = await service.search('show coffee purchases last month');

      expect(result).toEqual({ kind: 'filter', filters });
      expect(searchHistory.recordRecent).not.toHaveBeenCalled();
    });

    // The model call is already paid for either way, so a filter reading is
    // worth the same slot as an aggregate: reopening it replays the scope.
    it('records the interpretation, so reopening it costs no model call', async () => {
      const filters = { categoryId: 'food', startDate: new Date(2026, 5, 1) };
      mockIntent({ kind: 'filter', filters });

      await service.search('show coffee purchases last month');

      expect(answerHistory.recordFilter).toHaveBeenCalledWith(
        'show coffee purchases last month',
        filters,
      );
      expect(answerHistory.recordAnswer).not.toHaveBeenCalled();
    });

    it('records the trimmed question, matching the aggregate path', async () => {
      mockIntent({ kind: 'filter', filters: {} });

      await service.search('   coffee last month   ');

      expect(answerHistory.recordFilter).toHaveBeenCalledWith('coffee last month', {});
    });

    it('still returns the filters when recording them fails, and logs instead of toasting', async () => {
      const consoleError = spyOn(console, 'error');
      const filters = { categoryId: 'food' };
      mockIntent({ kind: 'filter', filters });
      answerHistory.recordFilter.and.rejectWith(new Error('permission-denied'));

      const result = await service.search('coffee, whenever');
      expect(result).toEqual({ kind: 'filter', filters });

      // The write is deliberately floating; give its catch a macrotask to
      // run before asserting nothing escaped to the global handler.
      await new Promise(resolve => setTimeout(resolve));
      expect(consoleError)
        .withContext('logged by the floating write\'s catch, once it has had a macrotask to run')
        .toHaveBeenCalledWith(
          '[NlSearch] Recording the filter interpretation failed:',
          jasmine.any(Error)
        );
    });

    it('"groceries over $50 this month" keeps the amount bound', async () => {
      mockIntent({ kind: 'filter', filters: { categoryId: 'food_groceries', minAmount: 50 } });
      const result = await service.search('groceries over $50 this month');
      expect(result.kind).toBe('filter');
      if (result.kind === 'filter') {
        expect(result.filters.minAmount).toBe(50);
      }
    });

    it('"salary income this year" carries the income type', async () => {
      mockIntent({ kind: 'filter', filters: { type: 'income', startDate: new Date(2026, 0, 1) } });
      const result = await service.search('salary income this year');
      if (result.kind === 'filter') {
        expect(result.filters.type).toBe('income');
      }
    });

    it('「先月のコンビニ」 keeps the untranslated keyword', async () => {
      mockIntent({
        kind: 'filter',
        filters: {
          searchQuery: 'コンビニ',
          startDate: new Date(2026, 5, 1),
          endDate: new Date(2026, 5, 30),
        },
      });
      const result = await service.search('先月のコンビニ');
      if (result.kind === 'filter') {
        expect(result.filters.searchQuery).toBe('コンビニ');
      }
    });
  });

  describe('aggregate questions', () => {
    it('"how much did I spend on food in June" sums the parent category including child rows', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(50, 'food_groceries'),
        expense(30, 'food_restaurants'),
        expense(20, 'food'),
        expense(40, 'transport'),
        createTransaction({ type: 'income', amount: 1000, categoryId: 'employment', amountInBaseCurrency: 1000 }),
      ]);
      mockIntent({
        kind: 'aggregate',
        operation: 'sum',
        filters: { categoryId: 'food', startDate: new Date(2026, 5, 1), endDate: new Date(2026, 5, 30) },
        limit: 3,
      });

      const result = await service.search('how much did I spend on food in June');

      expect(result.kind).toBe('answer');
      if (result.kind === 'answer') {
        expect(result.answer.value).toBe(100);
        expect(result.answer.currency).toBe('USD');
        expect(result.answer.transactionCount).toBe(3);
      }
    });

    it('sums across currencies in base-currency terms', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(50, 'food'),
        expense(1000, 'food', { currency: 'JPY', amountInBaseCurrency: 7 }),
      ]);
      mockIntent({ kind: 'aggregate', operation: 'sum', filters: { categoryId: 'food' }, limit: 3 });

      const result = await service.search('total food spending');
      if (result.kind === 'answer') {
        expect(result.answer.value).toBe(57);
      }
    });

    // The model is told the base currency, so its bounds are base-denominated;
    // comparing them against raw native amounts would count a ¥5,000 lunch as
    // "over $100" and drop a €95 dinner. The answer value discriminates every
    // combination: 33 = JPY kept, 103 = EUR kept, 136 = both.
    it('applies a minimum bound in base currency, like the totals beside it', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(5000, 'food', { currency: 'JPY', amountInBaseCurrency: 33 }),
        expense(95, 'food', { currency: 'EUR', amountInBaseCurrency: 103 }),
      ]);
      mockIntent({
        kind: 'aggregate',
        operation: 'sum',
        filters: { categoryId: 'food', minAmount: 100 },
        limit: 3,
      });

      const result = await service.search('food over $100');

      expect(result.kind).toBe('answer');
      if (result.kind === 'answer') {
        expect(result.answer.transactionCount).toBe(1);
        expect(result.answer.value).toBe(103);
      }
    });

    it('applies a maximum bound in base currency too', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(5000, 'food', { currency: 'JPY', amountInBaseCurrency: 33 }),
        expense(95, 'food', { currency: 'EUR', amountInBaseCurrency: 103 }),
      ]);
      mockIntent({
        kind: 'aggregate',
        operation: 'sum',
        filters: { categoryId: 'food', maxAmount: 50 },
        limit: 3,
      });

      const result = await service.search('food under $50');

      expect(result.kind).toBe('answer');
      if (result.kind === 'answer') {
        expect(result.answer.transactionCount).toBe(1);
        expect(result.answer.value).toBe(33);
      }
    });

    it('"how many transactions last week" counts without a currency', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(5, 'food'), expense(6, 'transport'), expense(7, 'pets'),
        createTransaction({ type: 'income', amount: 10, categoryId: 'employment' }),
      ]);
      mockIntent({
        kind: 'aggregate',
        operation: 'count',
        filters: { startDate: new Date(2026, 6, 13), endDate: new Date(2026, 6, 19) },
        limit: 3,
      });

      const result = await service.search('how many transactions last week');
      if (result.kind === 'answer') {
        expect(result.answer.value).toBe(4);
        expect(result.answer.currency).toBeUndefined();
      }
    });

    it('"average restaurant bill this year" divides sum by count', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(30, 'food_restaurants'),
        expense(50, 'food_restaurants'),
        expense(999, 'transport'),
      ]);
      mockIntent({
        kind: 'aggregate',
        operation: 'average',
        filters: { categoryId: 'food_restaurants' },
        limit: 3,
      });

      const result = await service.search('average restaurant bill this year');
      if (result.kind === 'answer') {
        expect(result.answer.value).toBe(40);
        expect(result.answer.transactionCount).toBe(2);
      }
    });

    it('"biggest expense in May" returns the actual extreme transaction', async () => {
      const biggest = expense(90, 'transport', { description: 'Flight home' });
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(20, 'food'), biggest, expense(40, 'pets'),
      ]);
      mockIntent({
        kind: 'aggregate',
        operation: 'max',
        filters: { type: 'expense', startDate: new Date(2026, 4, 1), endDate: new Date(2026, 4, 31) },
        limit: 3,
      });

      const result = await service.search('biggest expense in May');
      if (result.kind === 'answer') {
        expect(result.answer.value).toBe(90);
        expect(result.answer.extremeTransaction?.description).toBe('Flight home');
      }
    });

    it('"top 3 spending categories" rolls children up to their parent', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(50, 'food_groceries'),
        expense(30, 'food_restaurants'),
        expense(40, 'transport'),
        expense(10, 'pets'),
      ]);
      mockIntent({ kind: 'aggregate', operation: 'topCategories', filters: {}, limit: 2 });

      const result = await service.search('top 3 spending categories this month');
      expect(result.kind).toBe('answer');
      if (result.kind === 'answer') {
        expect(result.answer.groups).toEqual([
          { categoryId: 'food', total: 80 },
          { categoryId: 'transport', total: 40 },
        ]);
        expect(result.answer.value).toBe(80);
      }
    });

    // Through replayAggregate, which cannot fall back to keywords: a wrong
    // answer here fails on its groups, never on a swallowed error.
    it('ranks a tie among parents at the limit by category id, not by row arrival', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(50, 'food_groceries'),
        expense(30, 'food_restaurants'),
        expense(40, 'transport'),
        expense(40, 'pets'),
      ]);

      const answer = await service.replayAggregate('topCategories', {}, 2);

      expect(answer.groups)
        .withContext('ranked through replayAggregate, which has no keyword fallback to hide an error behind')
        .toEqual([
          { categoryId: 'food', total: 80 },
          { categoryId: 'pets', total: 40 },
        ]);
    });

    // 0.1 + 0.2 folds to 0.30000000000000004 under 'transport', which would
    // outrank 'pets' at 0.3 although both are 30 cents. The noise sits on the
    // higher id, so only a cent-rounded total lets the id decide the tie.
    it('ranks a tie between cent-rounded totals by id when float noise separates the sums', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([
        expense(0.1, 'transport'),
        expense(0.2, 'transport_taxi'),
        expense(0.3, 'pets'),
      ]);

      const answer = await service.replayAggregate('topCategories', {}, 1);

      expect(answer.groups).toEqual([{ categoryId: 'pets', total: 0.3 }]);
      expect(answer.value).toBe(0.3);
    });

    it('defaults a date-less aggregate to the current month and echoes it in the scope', async () => {
      mockIntent({ kind: 'aggregate', operation: 'sum', filters: {}, limit: 3 });

      const result = await service.search('how much did I spend');

      const now = new Date();
      const expectedStart = new Date(now.getFullYear(), now.getMonth(), 1);
      if (result.kind === 'answer') {
        expect(result.answer.scope.startDate).toEqual(expectedStart);
        expect(result.answer.scope.endDate?.getMonth()).toBe(now.getMonth());
      }
      const [fetchStart] = transactionService.getTransactionsInRangeOnce.calls.mostRecent().args;
      expect(fetchStart).toEqual(expectedStart);
    });

    it('reports zero matches without inventing a value', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([]);
      mockIntent({ kind: 'aggregate', operation: 'average', filters: {}, limit: 3 });

      const result = await service.search('average of nothing');
      if (result.kind === 'answer') {
        expect(result.answer.value).toBe(0);
        expect(result.answer.transactionCount).toBe(0);
      }
    });
  });

  describe('fallbacks', () => {
    it('falls back to keyword search when offline, without calling the provider', async () => {
      aiStrategy.canUseCloud.and.returnValue(false);
      pwaService.isOnline.and.returnValue(false);

      const result = await service.search('coffee');

      expect(result).toEqual({
        kind: 'keywordFallback',
        filters: { searchQuery: 'coffee' },
        reason: 'offline',
      });
      expect(cloudLLMProvider.interpretSearchQuery).not.toHaveBeenCalled();
      expect(searchHistory.recordRecent).toHaveBeenCalledWith('coffee');
    });

    it('reports noProvider when online but unconfigured', async () => {
      aiStrategy.canUseCloud.and.returnValue(false);
      pwaService.isOnline.and.returnValue(true);

      const result = await service.search('coffee');
      expect(result.kind).toBe('keywordFallback');
      if (result.kind === 'keywordFallback') {
        expect(result.reason).toBe('noProvider');
      }
    });

    it('falls back to keyword search when interpretation throws', async () => {
      cloudLLMProvider.interpretSearchQuery.and.rejectWith(new Error('malformed JSON'));

      const result = await service.search('what is my biggest bill');

      expect(result.kind).toBe('keywordFallback');
      if (result.kind === 'keywordFallback') {
        expect(result.reason).toBe('error');
        expect(result.filters.searchQuery).toBe('what is my biggest bill');
      }
      expect(searchHistory.recordRecent).toHaveBeenCalled();
    });

    it('falls back when the aggregate fetch fails', async () => {
      transactionService.getTransactionsInRangeOnce.and.rejectWith(new Error('firestore down'));
      mockIntent({ kind: 'aggregate', operation: 'sum', filters: {}, limit: 3 });

      const result = await service.search('total spend');
      expect(result.kind).toBe('keywordFallback');
    });
  });

  describe('answer history', () => {
    it('"how much did I spend on food" records the computed answer over its resolved scope', async () => {
      mockIntent({ kind: 'aggregate', operation: 'sum', filters: { categoryId: 'food' }, limit: 3 });
      transactionService.getTransactionsInRangeOnce.and.resolveTo([expense(100, 'food')]);

      const result = await service.search('how much did I spend on food');

      expect(result.kind).toBe('answer');
      expect(analytics.trackAiAssistUsed).toHaveBeenCalledWith({ feature: 'search' });
      expect(answerHistory.recordAnswer).toHaveBeenCalledTimes(1);
      const [query, intent, answer] = answerHistory.recordAnswer.calls.mostRecent().args;
      expect(query).toBe('how much did I spend on food');
      expect(intent.operation).toBe('sum');
      // The scope handed to the record is the resolved one: a query with no
      // dates defaults to the current month, and that filled-in range is what
      // the snapshot must remember.
      expect(answer.scope.startDate)
        .withContext('a dateless query is recorded over its resolved range, the current month')
        .toBeDefined();
      expect(answer.scope.endDate)
        .withContext('a dateless query is recorded over its resolved range, the current month')
        .toBeDefined();
      expect(answer.value).toBe(100);
    });

    it('"show coffee purchases" (a filter interpretation) records no answer', async () => {
      mockIntent({ kind: 'filter', filters: { categoryId: 'food' } });
      await service.search('show coffee purchases');
      expect(answerHistory.recordAnswer).not.toHaveBeenCalled();
    });

    it('a keyword fallback records no answer', async () => {
      aiStrategy.canUseCloud.and.returnValue(false);
      await service.search('starbucks');
      expect(answerHistory.recordAnswer).not.toHaveBeenCalled();
    });

    it('a failed interpretation records no answer', async () => {
      cloudLLMProvider.interpretSearchQuery.and.rejectWith(new Error('model unavailable'));
      await service.search('how much on food');
      expect(answerHistory.recordAnswer).not.toHaveBeenCalled();
    });

    it('replayAggregate recomputes locally with no model call and no usage event', async () => {
      transactionService.getTransactionsInRangeOnce.and.resolveTo([expense(80, 'food'), expense(20, 'food')]);

      const answer = await service.replayAggregate('sum', {
        startDate: new Date(2026, 7, 1),
        endDate: new Date(2026, 7, 31, 23, 59, 59, 999),
      }, 3);

      expect(answer.value).toBe(100);
      expect(answer.transactionCount).toBe(2);
      expect(cloudLLMProvider.interpretSearchQuery).not.toHaveBeenCalled();
      // The usage event exists to weigh cloud cost; a replay costs nothing.
      expect(analytics.trackAiAssistUsed).not.toHaveBeenCalled();
      // Recording stays the caller's choice: a refresh updates its own record.
      expect(answerHistory.recordAnswer).not.toHaveBeenCalled();
    });

    // The figures computed here are written to Firestore — by recordAnswer on
    // a live search, by refreshAnswer on a Refresh — so per
    // docs/one-shot-reads.md they must enumerate the collection. The live
    // listener's first emission is the cache-served one, and on a page that
    // never browsed this window it is short or empty: the Refresh button then
    // wrote a stale or zeroed answer back over a good one.
    //
    // Seeded the way the defect presents: rows in the collection, nothing in
    // the listener's first emission.
    it('replays from the collection, never from the live listener', async () => {
      transactionService.getTransactionsInRange.and.returnValue(of([]));
      transactionService.getTransactionsInRangeOnce.and.resolveTo(
        [expense(80, 'food'), expense(20, 'food')]);

      const answer = await service.replayAggregate('sum', {
        startDate: new Date(2026, 7, 1),
        endDate: new Date(2026, 7, 31, 23, 59, 59, 999),
      }, 3);

      expect(answer.value).toBe(100);
      expect(answer.transactionCount).toBe(2);
      expect(transactionService.getTransactionsInRangeOnce).toHaveBeenCalled();
      expect(transactionService.getTransactionsInRange).not.toHaveBeenCalled();
    });
  });
});
