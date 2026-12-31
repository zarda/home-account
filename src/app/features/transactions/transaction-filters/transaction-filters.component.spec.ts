import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, SimpleChange, WritableSignal, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { DateAdapter } from '@angular/material/core';
import { MatDatepickerIntl } from '@angular/material/datepicker';
import { MatMenuTrigger } from '@angular/material/menu';
import { MatSelect } from '@angular/material/select';
import { MatTooltip } from '@angular/material/tooltip';
import { FocusMonitor } from '@angular/cdk/a11y';
import { of } from 'rxjs';
import { Timestamp } from '@angular/fire/firestore';
import { TransactionFiltersComponent } from './transaction-filters.component';
import { TransactionService } from '../../../core/services/transaction.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { DATE_FORMAT_AUTO } from '../../../core/services/date-format.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { SearchHistoryService } from '../../../core/services/search-history.service';
import { GoalService } from '../../../core/services/goal.service';
import { Category, Goal, SavedSearch, TransactionFilters } from '../../../models';
import {
  accessibleDescription,
  accessibleName,
  atExtraLarge,
  catalogTranslator,
  channels,
  chipIndicatorParts,
  chipRemoveIndicatorParts,
  chooseOption,
  contentWidthPx,
  expectEdgeFirmInHighContrast,
  expectIndicatorInEveryPalette,
  expectOneRule,
  expectPainted,
  faceInstalled,
  hoverValue,
  inPalette,
  keepThePageWhereFound,
  PALETTES,
  paintedBackground,
  paintedColor,
  placeholderWidthPx,
  pressKey,
  provideAppDatepickerForTests,
  provideNoMotion,
  ratio,
  readIndicator,
  runAxe,
  settleAnimations,
  styleRules,
  summarizeViolations,
  tokenValue,
  withTheme,
  insideEndPast,
  scrollToInlineEnd,
} from '../../../core/services/testing';

describe('TransactionFiltersComponent', () => {
  let component: TransactionFiltersComponent;
  let fixture: ComponentFixture<TransactionFiltersComponent>;
  let mockTransactionService: {
    getTransactionDatesForMonth: jasmine.Spy;
  };
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let locale: WritableSignal<SupportedLocale>;
  let dateFormat: WritableSignal<string>;
  let mockCurrencyService: jasmine.SpyObj<CurrencyService>;
  let mockSearchHistory: {
    savedSearches: ReturnType<typeof signal<SavedSearch[]>>;
    recentSearches: ReturnType<typeof signal<SavedSearch[]>>;
    loadSearches: jasmine.Spy;
    recordRecent: jasmine.Spy;
    saveSearch: jasmine.Spy;
    touch: jasmine.Spy;
    deleteSearch: jasmine.Spy;
  };
  let mockGoalService: {
    goals: ReturnType<typeof signal<Goal[]>>;
    activeGoals: ReturnType<typeof signal<Goal[]>>;
    getGoals: jasmine.Spy;
  };

  const goal = (id: string, overrides: Partial<Goal> = {}): Goal => ({
    id,
    userId: 'user123',
    kind: 'saving',
    name: `Goal ${id}`,
    targetAmount: 1000,
    contributedAmount: 0,
    currency: 'USD',
    isActive: true,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides
  });

  const savedSearch = (id: string, query: string, overrides: Partial<SavedSearch> = {}): SavedSearch => ({
    id,
    userId: 'user123',
    query,
    pinned: false,
    lastUsedAt: Timestamp.fromMillis(1_800_000_000_000),
    ...overrides
  });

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

  const mockIncomeCategories: Category[] = [
    {
      id: 'income1',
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

  beforeEach(async () => {
    mockTransactionService = {
      getTransactionDatesForMonth: jasmine.createSpy('getTransactionDatesForMonth').and.returnValue(of(new Map()))
    };

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => {
      const translations: Record<string, string> = {
        'transactions.today': 'Today',
        'transactions.week': 'Week',
        'transactions.month': 'Month',
        'transactions.addTransaction': 'Add',
        'transactions.type': 'Type',
        'transactions.category': 'Category',
        'transactions.search': 'Search',
        'transactions.minAmount': 'Min Amount',
        'transactions.maxAmount': 'Max Amount',
        'transactions.clearFilters': 'Clear Filters',
        'transactions.filters': 'Filters',
        'common.income': 'Income',
        'common.expense': 'Expense'
      };
      return translations[key] || key;
    });

    mockCurrencyService = jasmine.createSpyObj('CurrencyService', ['getSupportedCurrencies']);
    mockCurrencyService.getSupportedCurrencies.and.returnValue([
      { code: 'USD', nameKey: 'currencies.usd', symbol: '$' },
      { code: 'EUR', nameKey: 'currencies.eur', symbol: '€' }
    ]);

    mockSearchHistory = {
      savedSearches: signal<SavedSearch[]>([]),
      recentSearches: signal<SavedSearch[]>([]),
      loadSearches: jasmine.createSpy('loadSearches').and.returnValue(of([])),
      recordRecent: jasmine.createSpy('recordRecent').and.resolveTo(),
      saveSearch: jasmine.createSpy('saveSearch').and.resolveTo('saved-id'),
      touch: jasmine.createSpy('touch').and.resolveTo(),
      deleteSearch: jasmine.createSpy('deleteSearch').and.resolveTo()
    };

    mockGoalService = {
      goals: signal<Goal[]>([]),
      activeGoals: signal<Goal[]>([]),
      getGoals: jasmine.createSpy('getGoals').and.returnValue(of([]))
    };

    locale = signal<SupportedLocale>('en');
    dateFormat = signal(DATE_FORMAT_AUTO);

    await TestBed.configureTestingModule({
      imports: [TransactionFiltersComponent],
      providers: [
        { provide: TransactionService, useValue: mockTransactionService },
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: SearchHistoryService, useValue: mockSearchHistory },
        { provide: GoalService, useValue: mockGoalService },
        provideNoMotion(),
        provideAppDatepickerForTests({ dateFormat, locale, t: mockTranslationService.t }),
        { provide: MatDatepickerIntl, useValue: Object.assign(new MatDatepickerIntl(), { openCalendarLabel: 'root' }) }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionFiltersComponent);
    component = fixture.componentInstance;
    component.categories = mockCategories;
    component.incomeCategories = mockIncomeCategories;
    fixture.detectChanges();
  });

  describe('initialization', () => {
    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('should default to the current month on init', fakeAsync(() => {
      const freshFixture = TestBed.createComponent(TransactionFiltersComponent);
      const freshComponent = freshFixture.componentInstance;
      freshComponent.categories = mockCategories;
      freshComponent.incomeCategories = mockIncomeCategories;
      freshFixture.detectChanges();
      tick();

      const now = new Date();
      expect(freshComponent.filters.startDate?.getDate()).toBe(1);
      expect(freshComponent.filters.startDate?.getMonth()).toBe(now.getMonth());
      expect(freshComponent.filters.startDate?.getFullYear()).toBe(now.getFullYear());
    }));

    it('should set thisMonth as active quick filter', fakeAsync(() => {
      const freshFixture = TestBed.createComponent(TransactionFiltersComponent);
      const freshComponent = freshFixture.componentInstance;
      freshComponent.categories = mockCategories;
      freshComponent.incomeCategories = mockIncomeCategories;
      freshFixture.detectChanges();
      tick();

      expect(freshComponent.isQuickFilterActive('thisMonth')).toBe(true);
    }));

    it('should start with expanded as false', () => {
      expect(component.expanded()).toBe(false);
    });

    it('should load supported currencies from CurrencyService', () => {
      expect(mockCurrencyService.getSupportedCurrencies).toHaveBeenCalled();
      expect(component.currencies.length).toBe(2);
      expect(component.currencies[0].code).toBe('USD');
    });
  });

  describe('setQuickFilter', () => {
    it('should set today filter correctly', () => {
      component.setQuickFilter('today');

      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      expect(component.filters.startDate).toEqual(startOfDay);
      expect(component.filters.endDate).toEqual(endOfDay);
      expect(component.isQuickFilterActive('today')).toBe(true);
    });

    it('should set thisWeek filter correctly', () => {
      component.setQuickFilter('thisWeek');

      const now = new Date();
      const dayOfWeek = now.getDay();
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);

      expect(component.filters.startDate?.getDate()).toBe(monday.getDate());
      expect(component.isQuickFilterActive('thisWeek')).toBe(true);
    });

    it('should set thisMonth filter correctly', () => {
      component.setQuickFilter('thisMonth');

      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

      expect(component.filters.startDate).toEqual(startOfMonth);
      expect(component.filters.endDate).toEqual(endOfMonth);
      expect(component.isQuickFilterActive('thisMonth')).toBe(true);
    });

    it('should emit filters when quick filter is set', () => {
      spyOn(component.filtersChanged, 'emit');

      component.setQuickFilter('today');

      expect(component.filtersChanged.emit).toHaveBeenCalled();
    });
  });

  describe('setDateFilter', () => {
    it('should set single date filter', () => {
      const testDate = new Date(2024, 5, 15);
      component.setDateFilter(testDate);

      const expectedStart = new Date(2024, 5, 15, 0, 0, 0, 0);
      const expectedEnd = new Date(2024, 5, 15, 23, 59, 59, 999);

      expect(component.filters.startDate).toEqual(expectedStart);
      expect(component.filters.endDate).toEqual(expectedEnd);
    });

    it('should clear active quick filter when date is selected', () => {
      component.setQuickFilter('today');
      expect(component.isQuickFilterActive('today')).toBe(true);

      component.setDateFilter(new Date(2024, 5, 15));
      expect(component.isQuickFilterActive('today')).toBe(false);
    });

    it('should not set filter if date is null', () => {
      const originalStart = component.filters.startDate;
      component.setDateFilter(null);
      expect(component.filters.startDate).toEqual(originalStart);
    });

    it('should emit filters when date is selected', () => {
      spyOn(component.filtersChanged, 'emit');

      component.setDateFilter(new Date(2024, 5, 15));

      expect(component.filtersChanged.emit).toHaveBeenCalled();
    });
  });

  describe('tag filter chips', () => {
    const chipInput = () => ({ clear: jasmine.createSpy('clear') });

    it('adds a normalized chip and emits filters carrying it', () => {
      spyOn(component.filtersChanged, 'emit');

      component.addTagFilter({ value: '  Travel ', chipInput: chipInput() } as never);

      expect(component.filters.tags).toEqual(['travel']);
      const emitted = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent()
        .args[0] as { tags?: string[] };
      expect(emitted.tags).toEqual(['travel']);
    });

    it('ignores duplicates and blank input', () => {
      component.filters.tags = ['travel'];
      spyOn(component.filtersChanged, 'emit');

      component.addTagFilter({ value: 'TRAVEL', chipInput: chipInput() } as never);
      component.addTagFilter({ value: '   ', chipInput: chipInput() } as never);

      expect(component.filters.tags).toEqual(['travel']);
      expect(component.filtersChanged.emit).not.toHaveBeenCalled();
    });

    it('removing the last chip drops tags from the emitted filters', () => {
      component.filters.tags = ['travel'];
      spyOn(component.filtersChanged, 'emit');

      component.removeTagFilter('travel');

      const emitted = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent()
        .args[0] as { tags?: string[] };
      expect(emitted.tags).toBeUndefined();
      expect(component.filters.tags).toBeUndefined();
    });

    it('clearFilters clears the chips too', () => {
      component.filters.tags = ['travel'];
      component.clearFilters();
      expect(component.filters.tags).toBeUndefined();
    });
  });

  describe('goal filter', () => {
    it('owns a goals subscription: the signal is only warm if a page subscribed', () => {
      expect(mockGoalService.getGoals).toHaveBeenCalled();
    });

    it('offers the active goals', () => {
      mockGoalService.activeGoals.set([goal('g1'), goal('g2')]);
      expect(component.goalOptions.map(g => g.id)).toEqual(['g1', 'g2']);
    });

    it('offers nothing when the account has no goals, so the field hides', () => {
      expect(component.goalOptions).toEqual([]);
    });

    it('keeps a since-deactivated goal the filter already names', () => {
      const retired = goal('g9', { isActive: false });
      mockGoalService.goals.set([retired]);
      mockGoalService.activeGoals.set([goal('g1')]);
      component.filters = { goalId: 'g9' };

      expect(component.goalOptions.map(g => g.id)).toEqual(['g1', 'g9']);
    });

    it('does not duplicate a filtered goal that is still active', () => {
      const active = goal('g1');
      mockGoalService.goals.set([active]);
      mockGoalService.activeGoals.set([active]);
      component.filters = { goalId: 'g1' };

      expect(component.goalOptions.map(g => g.id)).toEqual(['g1']);
    });

    it('emits the goal filter and drops it once cleared', () => {
      const emitted: TransactionFilters[] = [];
      component.filtersChanged.subscribe(filters => emitted.push(filters));

      component.filters = { goalId: 'g1' };
      component.onFilterChange();
      expect(emitted[0].goalId).toBe('g1');

      component.filters = { goalId: undefined };
      component.onFilterChange();
      expect('goalId' in emitted[1]).toBeFalse();
    });

    it('arrives from a preset and lands in the panel unwindowed', () => {
      const emitted: TransactionFilters[] = [];
      component.filtersChanged.subscribe(filters => emitted.push(filters));

      component.presetFilters = { goalId: 'g1' };
      component.ngOnChanges({
        presetFilters: new SimpleChange(undefined, { goalId: 'g1' }, true)
      });

      expect(component.filters.goalId).toBe('g1');
      expect(emitted[0]).toEqual({ goalId: 'g1' });
      expect(component.activeQuickFilter()).toBeNull();
    });
  });

  describe('activeFilterCount', () => {
    it('counts the range a quick filter sets as one filter, its start and its end together', () => {
      component.setQuickFilter('today');
      expect(component.activeFilterCount()).toBe(1);
    });

    it('counts a range with a start alone, or an end alone, as one filter', () => {
      component.filters = { startDate: new Date(2026, 10, 1) };
      expect(component.activeFilterCount()).withContext('From alone').toBe(1);
      component.filters = { endDate: new Date(2026, 10, 30) };
      expect(component.activeFilterCount()).withContext('To alone').toBe(1);
    });

    it('counts a range and a type as two filters', () => {
      component.filters = { startDate: new Date(2026, 10, 1), endDate: new Date(2026, 10, 30), type: 'expense' };
      expect(component.activeFilterCount()).toBe(2);
    });

    it('should count type filter', () => {
      component.filters = { type: 'expense' };
      expect(component.activeFilterCount()).toBe(1);
    });

    it('should count categoryId filter', () => {
      component.filters = { categoryId: 'cat1' };
      expect(component.activeFilterCount()).toBe(1);
    });

    it('should count searchQuery filter', () => {
      component.filters = { searchQuery: 'test' };
      expect(component.activeFilterCount()).toBe(1);
    });

    it('should count minAmount filter', () => {
      component.filters = { minAmount: 100 };
      expect(component.activeFilterCount()).toBe(1);
    });

    it('should count maxAmount filter', () => {
      component.filters = { maxAmount: 500 };
      expect(component.activeFilterCount()).toBe(1);
    });

    it('counts the tag filter once regardless of chip count', () => {
      component.filters = { tags: ['travel', 'reimbursable'] };
      expect(component.activeFilterCount()).toBe(1);
    });

    it('does not count a cleared amount box, which ngModel leaves as null', () => {
      component.filters = {
        minAmount: null as unknown as number,
        maxAmount: null as unknown as number,
      };
      expect(component.activeFilterCount()).toBe(0);
    });

    it('should count currency filter', () => {
      component.filters = { currency: 'USD' };
      expect(component.activeFilterCount()).toBe(1);
    });

    it('should count goal filter', () => {
      component.filters = { goalId: 'g1' };
      expect(component.activeFilterCount()).toBe(1);
    });

    it('should count multiple filters', () => {
      component.filters = {
        type: 'expense',
        categoryId: 'cat1',
        searchQuery: 'test',
        minAmount: 100,
        maxAmount: 500,
        currency: 'USD'
      };
      expect(component.activeFilterCount()).toBe(6);
    });
  });

  describe('cleared amount inputs', () => {
    it('emits neither bound after both boxes are cleared', () => {
      spyOn(component.filtersChanged, 'emit');
      component.filters = {
        minAmount: null as unknown as number,
        maxAmount: null as unknown as number,
      };

      component.onFilterChange();

      const emitted = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent()
        .args[0] as Record<string, unknown>;
      expect('minAmount' in emitted).toBeFalse();
      expect('maxAmount' in emitted).toBeFalse();
    });

    it('still emits a genuine zero bound', () => {
      spyOn(component.filtersChanged, 'emit');
      component.filters = { minAmount: 0 };

      component.onFilterChange();

      const emitted = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent()
        .args[0] as Record<string, unknown>;
      expect(emitted['minAmount']).toBe(0);
    });
  });

  describe('onFilterChange', () => {
    it('should clear active quick filter', () => {
      component.setQuickFilter('today');
      expect(component.isQuickFilterActive('today')).toBe(true);

      component.onFilterChange();
      expect(component.isQuickFilterActive('today')).toBe(false);
    });

    it('should emit filters', () => {
      spyOn(component.filtersChanged, 'emit');

      component.onFilterChange();

      expect(component.filtersChanged.emit).toHaveBeenCalled();
    });
  });

  describe('search debounce', () => {
    /**
     * A fresh component made inside the case's fakeAsync zone, so tick() spends
     * ngOnInit's setTimeout, the first filter emission, before anything is spied on.
     */
    function createSettledComponent(): TransactionFiltersComponent {
      const freshFixture = TestBed.createComponent(TransactionFiltersComponent);
      const fresh = freshFixture.componentInstance;
      fresh.categories = mockCategories;
      fresh.incomeCategories = mockIncomeCategories;
      freshFixture.detectChanges();
      tick();
      return fresh;
    }

    it('emits once after typing pauses for 250ms', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      fresh.filters.searchQuery = 'c';
      fresh.onSearchInput();
      tick(100);
      fresh.filters.searchQuery = 'co';
      fresh.onSearchInput();
      tick(100);
      fresh.filters.searchQuery = 'cof';
      fresh.onSearchInput();

      tick(249);
      expect(emitSpy).not.toHaveBeenCalled();

      tick(1);
      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(emitSpy.calls.mostRecent().args[0]?.searchQuery).toBe('cof');
    }));

    it('flushes immediately on Enter/blur without a later duplicate', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      fresh.filters.searchQuery = 'coffee';
      fresh.onSearchInput();
      tick(50);
      fresh.flushSearch();
      expect(emitSpy).toHaveBeenCalledTimes(1);

      tick(300);
      expect(emitSpy).toHaveBeenCalledTimes(1);
    }));

    it('absorbs a pending debounce when another filter emits first', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      fresh.filters.searchQuery = 'abc';
      fresh.onSearchInput();
      tick(50);
      fresh.setQuickFilter('today');
      expect(emitSpy).toHaveBeenCalledTimes(1);

      tick(300);
      expect(emitSpy).toHaveBeenCalledTimes(1);
    }));

    it('does not emit when the flushed query equals the last emitted one', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      fresh.flushSearch();
      expect(emitSpy).not.toHaveBeenCalled();
    }));

    it('keeps non-search filter changes synchronous', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      fresh.filters.type = 'expense';
      fresh.onFilterChange();
      expect(emitSpy).toHaveBeenCalledTimes(1);
    }));

    it('ignores Enter pressed to confirm an IME composition', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      fresh.filters.searchQuery = 'スタ';
      fresh.onSearchEnter(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      expect(emitSpy).not.toHaveBeenCalled();
      expect(mockSearchHistory.recordRecent).not.toHaveBeenCalled();

      fresh.onSearchEnter(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(emitSpy).toHaveBeenCalledTimes(1);

      flush();
    }));
  });

  describe('amount debounce', () => {
    /**
     * A fresh component made inside the case's fakeAsync zone, so tick() spends
     * ngOnInit's setTimeout, the first filter emission, before anything is spied on.
     */
    function createSettledComponent(): TransactionFiltersComponent {
      const freshFixture = TestBed.createComponent(TransactionFiltersComponent);
      const fresh = freshFixture.componentInstance;
      fresh.categories = mockCategories;
      fresh.incomeCategories = mockIncomeCategories;
      freshFixture.detectChanges();
      tick();
      return fresh;
    }

    it('emits once for a multi-digit amount, not once per digit', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      for (const value of [1, 15, 150, 1500]) {
        fresh.filters.minAmount = value;
        fresh.onAmountInput();
        tick(100);
      }
      expect(emitSpy).not.toHaveBeenCalled();

      tick(250);
      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(emitSpy).toHaveBeenCalledWith(jasmine.objectContaining({ minAmount: 1500 }));
    }));

    it('commits immediately when the box loses focus', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      fresh.filters.maxAmount = 20;
      fresh.onAmountInput();
      fresh.flushAmounts();

      expect(emitSpy).toHaveBeenCalledTimes(1);

      flush();
      expect(emitSpy).toHaveBeenCalledTimes(1);
    }));

    it('emits when a bound is cleared', fakeAsync(() => {
      const fresh = createSettledComponent();
      fresh.filters.minAmount = 50;
      fresh.onAmountInput();
      tick(250);

      const emitSpy = spyOn(fresh.filtersChanged, 'emit');
      fresh.filters.minAmount = null as unknown as undefined;
      fresh.onAmountInput();
      tick(250);

      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(emitSpy.calls.mostRecent().args[0]?.minAmount).toBeUndefined();
    }));

    it('absorbs a pending tick when another filter has already emitted', fakeAsync(() => {
      const fresh = createSettledComponent();
      const emitSpy = spyOn(fresh.filtersChanged, 'emit');

      fresh.filters.minAmount = 30;
      fresh.onAmountInput();
      fresh.filters.type = 'expense';
      fresh.onFilterChange();
      expect(emitSpy).toHaveBeenCalledTimes(1);

      tick(250);
      expect(emitSpy).toHaveBeenCalledTimes(1);
    }));
  });

  describe('recent and saved searches', () => {
    it('loads the search history on init', () => {
      expect(mockSearchHistory.loadSearches).toHaveBeenCalled();
    });

    it('shows the panel only when focused, empty, and there is something to show', () => {
      expect(component.showSearchPanel()).toBeFalse();

      mockSearchHistory.recentSearches.set([savedSearch('r1', 'gym')]);
      component.onSearchFocus();
      expect(component.showSearchPanel()).toBeTrue();

      component.filters.searchQuery = 'gym';
      expect(component.showSearchPanel()).toBeFalse();
    });

    it('stays hidden with no history to show', () => {
      component.onSearchFocus();
      expect(component.showSearchPanel()).toBeFalse();
    });

    it('applies a remembered search in one tap', () => {
      spyOn(component.filtersChanged, 'emit');
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'starbucks')]);
      component.onSearchFocus();

      component.applySearch(savedSearch('r1', 'starbucks'));

      expect(component.filters.searchQuery).toBe('starbucks');
      const emitted = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent().args[0];
      expect(emitted.searchQuery).toBe('starbucks');
      expect(mockSearchHistory.touch).toHaveBeenCalledWith('r1');
      expect(component.showSearchPanel()).toBeFalse();
    });

    it('records a committed query exactly once', fakeAsync(() => {
      component.filters.searchQuery = 'starbucks';
      component.flushSearch();
      component.flushSearch();
      tick();

      expect(mockSearchHistory.recordRecent).toHaveBeenCalledTimes(1);
      expect(mockSearchHistory.recordRecent).toHaveBeenCalledWith('starbucks');
    }));

    it('does not re-record a query applied from the panel', () => {
      component.applySearch(savedSearch('r1', 'starbucks'));
      component.flushSearch();

      expect(mockSearchHistory.recordRecent).not.toHaveBeenCalled();
    });

    it('removes an entry without emitting filters', () => {
      spyOn(component.filtersChanged, 'emit');
      const event = new Event('click');
      spyOn(event, 'stopPropagation');

      component.removeSearch(savedSearch('r1', 'gym'), event);

      expect(event.stopPropagation).toHaveBeenCalled();
      expect(mockSearchHistory.deleteSearch).toHaveBeenCalledWith('r1');
      expect(component.filtersChanged.emit).not.toHaveBeenCalled();
    });

    it('saves the current query with a label', () => {
      component.filters.searchQuery = 'utilities';
      component.toggleSaveMode();
      expect(component.saveMode()).toBeTrue();
      expect(component.saveLabel).toBe('utilities');

      component.saveLabel = 'Bills';
      component.confirmSaveSearch();

      expect(mockSearchHistory.saveSearch).toHaveBeenCalledWith('utilities', 'Bills');
      expect(component.saveMode()).toBeFalse();
    });

    it('ignores save confirmation without a query', () => {
      component.filters.searchQuery = '';
      component.confirmSaveSearch();

      expect(mockSearchHistory.saveSearch).not.toHaveBeenCalled();
    });

    it('ignores an IME-composition Enter on the save-label input', () => {
      component.filters.searchQuery = 'utilities';
      component.toggleSaveMode();
      component.onSaveLabelEnter(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      expect(mockSearchHistory.saveSearch).not.toHaveBeenCalled();

      component.onSaveLabelEnter(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(mockSearchHistory.saveSearch).toHaveBeenCalled();
    });

    it('keeps the panel open while focus moves inside the search area', () => {
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'gym')]);
      component.onSearchFocus();
      expect(component.showSearchPanel()).toBeTrue();

      const wrapper = document.createElement('div');
      const inside = document.createElement('button');
      wrapper.appendChild(inside);
      const event = { currentTarget: wrapper, relatedTarget: inside } as unknown as FocusEvent;
      component.onSearchAreaFocusout(event);
      expect(component.showSearchPanel()).toBeTrue();

      const outsideEvent = { currentTarget: wrapper, relatedTarget: document.body } as unknown as FocusEvent;
      component.onSearchAreaFocusout(outsideEvent);
      expect(component.showSearchPanel()).toBeFalse();
    });

    it('closes the panel on Escape', () => {
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'gym')]);
      component.onSearchFocus();
      expect(component.showSearchPanel()).toBeTrue();

      component.onSearchEscape();
      expect(component.showSearchPanel()).toBeFalse();
    });

    it('regains panel visibility when typing resumes after a panel tap', () => {
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'gym')]);
      component.applySearch(savedSearch('r1', 'gym'));
      expect(component.showSearchPanel()).toBeFalse();

      component.filters.searchQuery = '';
      component.onSearchInput();
      expect(component.showSearchPanel())
        .withContext('the panel, back once typing resumes: input comes only from a focused box, so it sets again the focus flag applySearch dropped')
        .toBeTrue();
    });
  });

  describe('search template wiring', () => {
    function renderExpanded(): { input: HTMLInputElement; root: HTMLElement } {
      component.expanded.set(true);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const input = root.querySelector<HTMLInputElement>('.search-input')!;
      expect(input).withContext('search input').toBeTruthy();
      return { input, root };
    }

    it('debounces real input events into one emission', fakeAsync(() => {
      const { input } = renderExpanded();
      tick();
      const emitSpy = spyOn(component.filtersChanged, 'emit');

      input.value = 'cof';
      input.dispatchEvent(new Event('input'));
      input.value = 'coff';
      input.dispatchEvent(new Event('input'));

      tick(249);
      expect(emitSpy).not.toHaveBeenCalled();
      tick(1);
      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(emitSpy.calls.mostRecent().args[0]?.searchQuery).toBe('coff');
    }));

    it('renders the panel on focus and applies a suggestion on click', fakeAsync(() => {
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'starbucks')]);
      const { input, root } = renderExpanded();
      tick();
      const emitSpy = spyOn(component.filtersChanged, 'emit');

      input.dispatchEvent(new Event('focus'));
      fixture.detectChanges();

      const apply = root.querySelector<HTMLButtonElement>('.suggestion-apply');
      expect(apply).withContext('suggestion row').toBeTruthy();
      apply!.click();

      expect(emitSpy.calls.mostRecent().args[0]?.searchQuery).toBe('starbucks');
      expect(mockSearchHistory.touch).toHaveBeenCalledWith('r1');
      flush();
    }));

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names each suggestion's remove by its search in ${l}`, fakeAsync(() => {
        const t = catalogTranslator(l, { strict: true });
        mockTranslationService.t.and.callFake(catalogTranslator(l));
        locale.set(l);
        mockSearchHistory.savedSearches.set([
          savedSearch('s1', 'utilities', { label: 'Bills' }),
          savedSearch('s2', 'gym'),
        ]);
        mockSearchHistory.recentSearches.set([savedSearch('r1', 'starbucks')]);
        const { input, root } = renderExpanded();
        tick();

        input.dispatchEvent(new Event('focus'));
        fixture.detectChanges();

        expect(Array.from(root.querySelectorAll('.suggestion-remove')).map(accessibleName))
          .withContext('each remove names its search in the words its row shows')
          .toEqual([
            t('transactions.removeSavedSearch', { name: 'Bills' }),
            t('transactions.removeSavedSearch', { name: 'gym' }),
            t('transactions.removeRecentSearch', { query: 'starbucks' }),
          ]);
        flush();
      }));
    }

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names the search box with its placeholder taken away, in ${l}`, () => {
        const t = catalogTranslator(l, { strict: true });
        mockTranslationService.t.and.callFake(catalogTranslator(l));
        locale.set(l);
        TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
        const { input } = renderExpanded();
        expect(input.placeholder).withContext('the hint it shows').toBe(t('transactions.searchPlaceholder'));

        input.removeAttribute('placeholder');

        const name = accessibleName(input);
        expect(name).withContext('the name, with no placeholder').toBe(t('transactions.searchBoxLabel'));
        expect(name)
          .withContext("the placeholder's own words, its ellipsis left out")
          .toBe(t('transactions.searchPlaceholder').replace(/(?:…|\.\.\.)$/, ''));
      });
    }

    it('keeps each 40px suggestion remove and its touch target on its own row, and the panel never scrolls sideways', fakeAsync(() => {
      mockSearchHistory.savedSearches.set([
        savedSearch('s1', 'utilities', { label: 'Bills' }),
        savedSearch('s2', 'gym'),
      ]);
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'starbucks')]);
      const { input, root } = renderExpanded();
      tick();
      input.dispatchEvent(new Event('focus'));
      fixture.detectChanges();

      const panel = root.querySelector<HTMLElement>('.search-suggestions');
      expect(panel).withContext('the suggestions panel').not.toBeNull();
      const rows = Array.from(panel!.querySelectorAll<HTMLElement>('.suggestion-row'));
      expect(rows.length).withContext('two saved rows and one recent').toBe(3);

      root.style.display = 'block';
      pinFieldFace();
      for (const width of [712, 336]) {
        root.style.width = `${width}px`;
        const at = `a ${width} px host`;
        expect(panel!.scrollWidth)
          .withContext(`${at}: the panel's scroll width against its client width, px`)
          .toBeLessThanOrEqual(panel!.clientWidth);
        rows.forEach((row, i) => {
          const shown = `${at}: row ${i + 1}`;
          const remove = row.querySelector('.suggestion-remove')!;
          const box = remove.getBoundingClientRect();
          expect([box.width, box.height]).withContext(`${shown}'s remove, px`).toEqual([40, 40]);
          expect(row.scrollWidth)
            .withContext(`${shown}'s scroll width against its client width, px`)
            .toBeLessThanOrEqual(row.clientWidth);
          expect(row.scrollHeight)
            .withContext(`${shown}'s scroll height against its client height, px`)
            .toBeLessThanOrEqual(row.clientHeight);
          const own = row.getBoundingClientRect();
          const apply = row.querySelector('.suggestion-apply')!.getBoundingClientRect();
          const target = remove.querySelector('.mat-mdc-button-touch-target')!.getBoundingClientRect();
          const room: readonly [string, number][] = [
            ["top, inside the row's", target.top - own.top],
            ["bottom, inside the row's", own.bottom - target.bottom],
            ["start, clear of the apply's end", target.left - apply.right],
            ["end, inside the row's", own.right - target.right],
          ];
          for (const [edge, px] of room) {
            expect(px).withContext(`${shown}'s remove, its touch target's ${edge}, px`).toBeGreaterThanOrEqual(-0.5);
          }
        });
      }
      flush();
    }));

    it('moves focus into the panel on ArrowDown', fakeAsync(() => {
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'starbucks')]);
      const { input, root } = renderExpanded();
      tick();

      input.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));

      expect(document.activeElement).toBe(root.querySelector('.suggestion-apply'));
      flush();
    }));

    it('does not flush on an IME-composition Enter dispatched to the input', fakeAsync(() => {
      const { input } = renderExpanded();
      tick();
      const emitSpy = spyOn(component.filtersChanged, 'emit');

      input.value = 'スタ';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      expect(emitSpy).not.toHaveBeenCalled();

      flush();
    }));
  });

  describe('clearFilters', () => {
    it('should clear all filters', () => {
      component.filters = {
        type: 'expense',
        categoryId: 'cat1',
        startDate: new Date(),
        endDate: new Date(),
        searchQuery: 'test',
        currency: 'USD'
      };

      component.clearFilters();

      expect(component.filters).toEqual({});
    });

    it('should clear active quick filter', () => {
      component.setQuickFilter('today');
      component.clearFilters();

      expect(component.isQuickFilterActive('today')).toBe(false);
    });

    it('should emit empty filters', () => {
      spyOn(component.filtersChanged, 'emit');

      component.clearFilters();

      expect(component.filtersChanged.emit).toHaveBeenCalledWith({});
    });
  });

  describe('isQuickFilterActive', () => {
    it('should return true for active filter', () => {
      component.setQuickFilter('thisMonth');
      expect(component.isQuickFilterActive('thisMonth')).toBe(true);
    });

    it('should return false for inactive filter', () => {
      component.setQuickFilter('today');
      expect(component.isQuickFilterActive('thisMonth')).toBe(false);
    });
  });

  describe('dateClass (calendar highlighting)', () => {
    it('should return empty string for date without transactions', () => {
      const date = new Date(2024, 5, 15);
      expect(component.dateClass(date)).toBe('');
    });

    it('should trigger loading for uncached months', () => {
      const date = new Date(2024, 5, 15);
      component.dateClass(date);

      expect(mockTransactionService.getTransactionDatesForMonth).toHaveBeenCalledWith(2024, 5);
    });

    it('should return has-income for income date', fakeAsync(() => {
      const transactionDates = new Map<string, 'income' | 'expense' | 'both'>();
      transactionDates.set('2024-5-15', 'income');

      mockTransactionService.getTransactionDatesForMonth.and.returnValue(of(transactionDates));

      const date = new Date(2024, 5, 15);
      component.dateClass(date);
      tick();

      expect(component.dateClass(date)).toBe('has-income');
    }));

    it('should return has-expense for expense date', fakeAsync(() => {
      const transactionDates = new Map<string, 'income' | 'expense' | 'both'>();
      transactionDates.set('2024-5-15', 'expense');

      mockTransactionService.getTransactionDatesForMonth.and.returnValue(of(transactionDates));

      const date = new Date(2024, 5, 15);
      component.dateClass(date);
      tick();

      expect(component.dateClass(date)).toBe('has-expense');
    }));

    it('should return has-both for date with both types', fakeAsync(() => {
      const transactionDates = new Map<string, 'income' | 'expense' | 'both'>();
      transactionDates.set('2024-5-15', 'both');

      mockTransactionService.getTransactionDatesForMonth.and.returnValue(of(transactionDates));

      const date = new Date(2024, 5, 15);
      component.dateClass(date);
      tick();

      expect(component.dateClass(date)).toBe('has-both');
    }));

    it('should cache month data and not reload', fakeAsync(() => {
      const transactionDates = new Map<string, 'income' | 'expense' | 'both'>();
      mockTransactionService.getTransactionDatesForMonth.and.returnValue(of(transactionDates));

      const date1 = new Date(2024, 5, 15);
      const date2 = new Date(2024, 5, 20);

      component.dateClass(date1);
      tick();
      component.dateClass(date2);
      tick();

      expect(mockTransactionService.getTransactionDatesForMonth).toHaveBeenCalledTimes(1);
    }));
  });

  describe('expanded state', () => {
    it('should toggle expanded state', () => {
      expect(component.expanded()).toBe(false);

      component.expanded.set(true);
      expect(component.expanded()).toBe(true);

      component.expanded.set(false);
      expect(component.expanded()).toBe(false);
    });
  });

  describe('the filter toggle (real template)', () => {
    function toggleIn(root: HTMLElement): HTMLButtonElement {
      const toggle = root.querySelector<HTMLButtonElement>('.filter-toggle');
      expect(toggle).withContext('the filter toggle').not.toBeNull();
      return toggle!;
    }

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`is named by the filters it opens, and how many are set, in ${l}`, () => {
        const t = catalogTranslator(l, { strict: true });
        mockTranslationService.t.and.callFake(catalogTranslator(l));
        locale.set(l);
        TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        const toggle = toggleIn(root);

        expect(accessibleName(toggle)).withContext('no filter set').toBe(t('transactions.filtersToggle'));

        root.querySelector<HTMLButtonElement>('.quick-btn')!.click();
        fixture.detectChanges();
        expect(component.activeFilterCount()).withContext('the one range Today sets, its start and its end').toBe(1);
        expect(accessibleName(toggle))
          .withContext('one filter set')
          .toBe(t('transactions.filtersToggleActive', { active: 1 }));
        const badge = toggle.querySelector('.filter-badge');
        expect(badge?.textContent?.trim()).withContext('the badge still shows the number').toBe('1');
        expect(badge?.getAttribute('aria-hidden'))
          .withContext('the badge, whose number the name already reads')
          .toBe('true');
      });
    }

    it("reads a plain visit's month, the one range the panel shows, as one filter set, in the name and on the badge", fakeAsync(() => {
      mockTranslationService.t.and.callFake(catalogTranslator('en'));
      const visit = TestBed.createComponent(TransactionFiltersComponent);
      visit.componentInstance.categories = mockCategories;
      visit.componentInstance.incomeCategories = mockIncomeCategories;
      visit.detectChanges();
      tick();
      visit.detectChanges();
      expect(visit.componentInstance.isQuickFilterActive('thisMonth')).withContext('the default Month').toBeTrue();

      const toggle = toggleIn(visit.nativeElement as HTMLElement);
      expect(accessibleName(toggle)).withContext("the toggle's name").toBe('Filters, 1 active');
      expect(toggle.querySelector('.filter-badge')?.textContent?.trim()).withContext('the badge').toBe('1');
      visit.destroy();
    }));

    it('says whether the panel is open, before and after a click', () => {
      const root = fixture.nativeElement as HTMLElement;
      const toggle = toggleIn(root);
      expect(toggle.getAttribute('aria-expanded')).withContext('before a click').toBe('false');

      toggle.click();
      fixture.detectChanges();
      expect(root.querySelector('.filter-panel')).withContext('the panel the click opens').not.toBeNull();
      expect(toggle.getAttribute('aria-expanded')).withContext('after a click').toBe('true');

      toggle.click();
      fixture.detectChanges();
      expect(root.querySelector('.filter-panel')).withContext('the panel the second click closes').toBeNull();
      expect(toggle.getAttribute('aria-expanded')).withContext('after a second click').toBe('false');
    });
  });

  describe("the quick filters' chosen range (real template)", () => {
    it("says which quick filter is chosen by its pressed state, not by its fill alone: Month on a plain visit, the one pressed after it, none for a day picked", fakeAsync(() => {
      const visit = TestBed.createComponent(TransactionFiltersComponent);
      visit.componentInstance.categories = mockCategories;
      visit.componentInstance.incomeCategories = mockIncomeCategories;
      visit.detectChanges();
      tick();
      visit.detectChanges();
      const root = visit.nativeElement as HTMLElement;
      const pressed = () =>
        Array.from(root.querySelectorAll<HTMLButtonElement>('.quick-btn:not(.custom-btn)')).map(
          button => `${button.textContent?.trim()} ${button.getAttribute('aria-pressed')}`
        );

      expect(pressed()).withContext('a plain visit').toEqual(['Today false', 'Week false', 'Month true']);

      root.querySelectorAll<HTMLButtonElement>('.quick-btn')[1].click();
      visit.detectChanges();
      expect(pressed()).withContext('after Week').toEqual(['Today false', 'Week true', 'Month false']);

      visit.componentInstance.setDateFilter(new Date(2026, 10, 3));
      visit.detectChanges();
      expect(pressed()).withContext('a day picked through Custom').toEqual(['Today false', 'Week false', 'Month false']);
      expect(root.querySelector('.custom-btn')?.hasAttribute('aria-pressed'))
        .withContext('Custom, which opens a menu and is no toggle')
        .toBeFalse();
      visit.destroy();
    }));
  });

  describe('Clear all at the 40px floor (real template)', () => {
    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`is a 40px target on one line, its focus outline inside the clipping container, in ${l}`, () => {
        const t = catalogTranslator(l, { strict: true });
        mockTranslationService.t.and.callFake(catalogTranslator(l));
        locale.set(l);
        TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
        pinFieldFace();
        const root = fixture.nativeElement as HTMLElement;
        root.style.display = 'block';
        root.style.width = '336px';
        component.expanded.set(true);
        fixture.detectChanges();
        root.querySelector<HTMLButtonElement>('.quick-btn')!.click();
        fixture.detectChanges();

        const clear = root.querySelector<HTMLButtonElement>('.clear-btn');
        expect(clear).withContext('Clear all, with two filters set').not.toBeNull();
        if (!clear) return;
        const label = Array.from(clear.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
        expect(label?.textContent?.trim()).withContext("Clear all's words").toBe(t('transactions.clearAll'));
        const box = clear.getBoundingClientRect();
        expect(box.height).withContext('height vs the 40px floor').toBeGreaterThanOrEqual(40);
        expect(box.width).withContext('width vs the 40px floor').toBeGreaterThanOrEqual(40);
        const range = document.createRange();
        range.selectNodeContents(label!);
        expect(new Set(Array.from(range.getClientRects()).map(rect => Math.round(rect.top))).size)
          .withContext("Clear all's words, lines")
          .toBe(1);

        const container = root.querySelector('.filters-container')!;
        expect(getComputedStyle(container).overflow).withContext('the container clips').toBe('hidden');
        const edges = container.getBoundingClientRect();
        const outline = 2 + 3;
        expect([box.left - outline - edges.left, edges.right - box.right - outline, box.top - outline - edges.top, edges.bottom - box.bottom - outline]
          .map(px => px >= -0.5))
          .withContext('room for the outline on its start, end, top and bottom inside the container')
          .toEqual([true, true, true, true]);
      });
    }
  });

  describe('focus after Clear all, a suggestion or the save-search box takes the pressed control away (real template)', () => {
    const root = () => fixture.nativeElement as HTMLElement;

    /** The render a press asks for, then its render hooks, where a focus request lands. */
    function render(): void {
      fixture.detectChanges();
      TestBed.tick();
    }

    function find<T extends HTMLElement>(selector: string, what: string): T {
      const found = root().querySelector<T>(selector);
      expect(found).withContext(what).not.toBeNull();
      return found!;
    }

    /** A scripted click focuses nothing, so a press is focus() then click(), as a key or Chrome's pointer gives one. */
    function press(button: HTMLButtonElement): void {
      button.focus();
      expect(document.activeElement).withContext('the button, focused before the press').toBe(button);
      button.click();
      render();
    }

    /** The panel open over `query`, and the Save search beside it. */
    function openOver(query: string): HTMLButtonElement {
      component.filters.searchQuery = query;
      component.expanded.set(true);
      render();
      return find<HTMLButtonElement>('.save-search-button', 'Save search, beside a query');
    }

    /** The open box's Save and Cancel, in that order. */
    function rowButtons(): HTMLButtonElement[] {
      const buttons = Array.from(root().querySelectorAll<HTMLButtonElement>('.save-search-row button'));
      expect(buttons.length).withContext("the row's Save and Cancel").toBe(2);
      return buttons;
    }

    /** A key as the box's own listener reads it, cancelable as a real keydown is. */
    function keydown(box: HTMLInputElement, init: KeyboardEventInit): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
      box.dispatchEvent(event);
      render();
      return event;
    }

    it('hands focus to the filter toggle when Clear all clears the last filter', () => {
      component.expanded.set(true);
      render();
      find<HTMLButtonElement>('.quick-btn', 'Today').click();
      render();

      press(find<HTMLButtonElement>('.clear-btn', 'Clear all, with two filters set'));

      expect(root().querySelector('.clear-btn')).withContext('Clear all, with nothing left to clear').toBeNull();
      expect(root().querySelector('.filter-panel')).withContext('the panel, still open').not.toBeNull();
      expect(document.activeElement)
        .withContext('focus, after Clear all')
        .toBe(find('.filter-toggle', 'the filter toggle'));
    });

    describe('an Enter held down through the hand-off', () => {
      function clearAllByEnter(): HTMLButtonElement {
        component.expanded.set(true);
        render();
        find<HTMLButtonElement>('.quick-btn', 'Today').click();
        render();
        const clear = find<HTMLButtonElement>('.clear-btn', 'Clear all, with two filters set');
        clear.focus();
        pressKey(clear, 'Enter');
        render();
        const toggle = find<HTMLButtonElement>('.filter-toggle', 'the filter toggle');
        expect(document.activeElement).withContext('focus, after Clear all').toBe(toggle);
        return toggle;
      }

      it('keeps the panel open through the repeats of an Enter held down on Clear all', () => {
        const toggle = clearAllByEnter();

        for (const n of [1, 2, 3]) {
          const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true });
          render();
          expect(repeat.defaultPrevented).withContext(`repeat ${n}, cancelled`).toBeTrue();
          expect(root().querySelector('.filter-panel')).withContext(`the panel, after repeat ${n}`).not.toBeNull();
          expect(pressKey(document.activeElement!, ' ', { repeat: true }).defaultPrevented)
            .withContext(`a held Space's repeat ${n}, cancelled`)
            .toBeTrue();
        }
        expect(toggle.getAttribute('aria-expanded')).withContext('the toggle, after the repeats').toBe('true');
      });

      it('closes the panel on a fresh Enter on the toggle once the Enter held on Clear all is let go (pin)', () => {
        const toggle = clearAllByEnter();
        toggle.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));

        const fresh = pressKey(toggle, 'Enter');
        render();

        expect(fresh.defaultPrevented).withContext('a fresh Enter, cancelled').toBeFalse();
        expect(root().querySelector('.filter-panel')).withContext('the panel, after a fresh Enter').toBeNull();
      });

      it('lets a held key repeat again once the Enter held on Clear all is let go (pin)', () => {
        const toggle = clearAllByEnter();
        toggle.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));

        const later = pressKey(toggle, ' ', { repeat: true });

        expect(later.defaultPrevented).withContext('a repeat after the key is let go').toBeFalse();
      });

      const heldCloses = [
        { where: 'in the box', key: (box: HTMLInputElement): HTMLElement => box, saves: 1 },
        { where: "on the row's Save", key: (): HTMLElement => rowButtons()[0], saves: 1 },
        { where: "on the row's Cancel", key: (): HTMLElement => rowButtons()[1], saves: 0 },
      ] as const;
      for (const { where, key, saves } of heldCloses) {
        it(`keeps the box shut through the repeats of an Enter held down ${where}`, fakeAsync(() => {
          const bookmark = openOver('utilities');
          press(bookmark);
          flush();
          const held = key(find<HTMLInputElement>('.save-label-input', 'the save-search box'));
          held.focus();
          pressKey(held, 'Enter');
          render();
          flush();
          expect(root().querySelector('.save-search-row')).withContext(`the box, after an Enter ${where}`).toBeNull();
          expect(document.activeElement).withContext(`focus, after an Enter ${where}`).toBe(bookmark);

          for (const n of [1, 2, 3]) {
            const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true });
            render();
            flush();
            expect(repeat.defaultPrevented).withContext(`repeat ${n}, cancelled`).toBeTrue();
            expect(root().querySelector('.save-search-row')).withContext(`the box, after repeat ${n}`).toBeNull();
          }
          expect(mockSearchHistory.saveSearch).withContext('saves').toHaveBeenCalledTimes(saves);
          flush();
        }));
      }
    });

    it('leaves focus where it is when the panel clears itself to show every transaction (pin)', fakeAsync(() => {
      const elsewhere = document.body.appendChild(document.createElement('button'));
      try {
        elsewhere.focus();
        const shown = TestBed.createComponent(TransactionFiltersComponent);
        const clear = spyOn(shown.componentInstance, 'clearFilters').and.callThrough();
        shown.componentInstance.showAll = true;
        shown.detectChanges();
        tick();
        shown.detectChanges();
        TestBed.tick();

        expect(clear).withContext('the showAll start').toHaveBeenCalled();
        expect(document.activeElement).withContext('focus, after the panel cleared itself').toBe(elsewhere);
      } finally {
        elsewhere.remove();
      }
    }));

    it('keeps focus in the search box once a suggestion reached by ArrowDown applies', fakeAsync(() => {
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'starbucks')]);
      component.expanded.set(true);
      render();
      const search = find<HTMLInputElement>('.search-input', 'the search box');
      search.focus();
      search.dispatchEvent(new Event('focus'));
      render();
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
      const apply = find<HTMLButtonElement>('.suggestion-apply', 'the suggestion');
      expect(document.activeElement).withContext('focus, on the suggestion').toBe(apply);

      apply.click();
      render();

      expect(component.filters.searchQuery).withContext('the query the suggestion applies').toBe('starbucks');
      expect(root().querySelector('.search-suggestions')).withContext('the suggestions, once one applies').toBeNull();
      expect(document.activeElement).withContext('focus, once the suggestion applies').toBe(search);
      flush();
    }));

    const enter = (box: HTMLInputElement) => {
      keydown(box, { key: 'Enter' });
    };
    const closes: readonly {
      how: string;
      /** What the box holds before the close: a typed name, or null for the query it opened with. */
      typed: string | null;
      close: (box: HTMLInputElement) => void;
      saved: readonly [query: string, label: string] | null;
    }[] = [
      { how: 'Enter in the box', typed: 'Bills', close: enter, saved: ['utilities', 'Bills'] },
      { how: 'Enter in the box, its suggested name kept', typed: null, close: enter, saved: ['utilities', 'utilities'] },
      { how: 'Enter in the box, its name emptied', typed: '', close: enter, saved: ['utilities', 'utilities'] },
      { how: "the row's Save", typed: 'Bills', close: () => press(rowButtons()[0]), saved: ['utilities', 'Bills'] },
      { how: "the row's Cancel", typed: 'Bills', close: () => press(rowButtons()[1]), saved: null },
      { how: 'Escape in the box', typed: 'Bills', close: box => keydown(box, { key: 'Escape' }), saved: null },
    ];
    for (const { how, typed, close, saved } of closes) {
      it(`gives focus back to Save search once ${how} closes the box`, fakeAsync(() => {
        const bookmark = openOver('utilities');
        press(bookmark);
        flush();
        const box = find<HTMLInputElement>('.save-label-input', 'the save-search box');
        box.focus();
        expect(document.activeElement).withContext('the box, focused before the close').toBe(box);
        if (typed === null) {
          expect(box.value).withContext('the box, holding the query as its name').toBe('utilities');
        } else {
          box.value = typed;
          box.dispatchEvent(new Event('input'));
        }

        close(box);

        expect(root().querySelector('.save-search-row')).withContext(`the box, after ${how}`).toBeNull();
        if (saved) expect(mockSearchHistory.saveSearch).toHaveBeenCalledOnceWith(...saved);
        else expect(mockSearchHistory.saveSearch).not.toHaveBeenCalled();
        expect(document.activeElement).withContext(`focus, after ${how}`).toBe(bookmark);
        flush();
      }));
    }

    it('gives focus to the search box, which opens its suggestions, once Cancel closes the box over an emptied query', fakeAsync(() => {
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'gym')]);
      press(openOver('utilities'));
      flush();
      const search = find<HTMLInputElement>('.search-input', 'the search box');
      search.focus();
      search.value = '';
      search.dispatchEvent(new Event('input'));
      render();
      expect(root().querySelector('.save-search-button')).withContext('Save search, with no query to save').toBeNull();

      press(rowButtons()[1]);
      fixture.detectChanges();

      expect(root().querySelector('.save-search-row')).withContext('the box, after Cancel').toBeNull();
      expect(document.activeElement).withContext('focus, after Cancel').toBe(search);
      expect(root().querySelector('.search-suggestions'))
        .withContext('the suggestions, under the emptied search box')
        .not.toBeNull();
      flush();
    }));

    it('cancels the Enter that saves, and leaves an Enter that ends a composition to the IME', fakeAsync(() => {
      press(openOver('utilities'));
      flush();
      const box = find<HTMLInputElement>('.save-label-input', 'the save-search box');

      const composing = keydown(box, { key: 'Enter', isComposing: true });
      expect(mockSearchHistory.saveSearch).withContext('a save, on an Enter that ends a composition').not.toHaveBeenCalled();
      expect(composing.defaultPrevented).withContext('an Enter that ends a composition, cancelled').toBeFalse();

      const plain = keydown(box, { key: 'Enter' });
      expect(mockSearchHistory.saveSearch).withContext('a save, on a plain Enter').toHaveBeenCalledTimes(1);
      expect(plain.defaultPrevented).withContext('the Enter that saves, cancelled').toBeTrue();
      flush();
    }));

    describe('the save-search box, as it opens', () => {
      it('takes focus, its suggested name selected', fakeAsync(() => {
        press(openOver('utilities'));
        flush();
        fixture.detectChanges();
        const box = find<HTMLInputElement>('.save-label-input', 'the save-search box');

        expect(document.activeElement).withContext('focus, as the box opens').toBe(box);
        expect(box.value).withContext('the box, holding the query as its name').toBe('utilities');
        expect([box.selectionStart, box.selectionEnd])
          .withContext('the selection, over the whole name')
          .toEqual([0, 'utilities'.length]);
      }));

      it('takes a typed name in place of its suggested one, and saves under it', fakeAsync(() => {
        const bookmark = openOver('utilities');
        press(bookmark);
        flush();
        const box = find<HTMLInputElement>('.save-label-input', 'the save-search box');

        document.execCommand('insertText', false, 'Bills');
        expect(box.value).withContext('the box, after typing').toBe('Bills');
        keydown(box, { key: 'Enter' });

        expect(mockSearchHistory.saveSearch).toHaveBeenCalledOnceWith('utilities', 'Bills');
        expect(document.activeElement).withContext('focus, after Enter').toBe(bookmark);
        flush();
      }));

      it('stays open through an Escape that ends a composition, and closes on a plain one', fakeAsync(() => {
        press(openOver('utilities'));
        flush();
        const box = find<HTMLInputElement>('.save-label-input', 'the save-search box');

        keydown(box, { key: 'Escape', isComposing: true });
        expect(root().querySelector('.save-search-row'))
          .withContext('the box, after an Escape that ends a composition')
          .not.toBeNull();

        keydown(box, { key: 'Escape' });
        expect(root().querySelector('.save-search-row')).withContext('the box, after a plain Escape').toBeNull();
        flush();
      }));

      it('gives focus back to Save search once a second press on it closes the box, focus still in the box', fakeAsync(() => {
        const bookmark = openOver('utilities');
        press(bookmark);
        flush();
        const box = find<HTMLInputElement>('.save-label-input', 'the save-search box');
        expect(document.activeElement).withContext('the box, focused before the second press').toBe(box);

        bookmark.click();
        render();

        expect(root().querySelector('.save-search-row')).withContext('the box, after the second press').toBeNull();
        expect(mockSearchHistory.saveSearch).not.toHaveBeenCalled();
        expect(document.activeElement).withContext('focus, after the second press').toBe(bookmark);
        flush();
      }));

      it('stays shut through the repeats of an Enter held down on Save search to close the box', fakeAsync(() => {
        const bookmark = openOver('utilities');
        press(bookmark);
        flush();
        bookmark.focus();

        pressKey(bookmark, 'Enter');
        render();
        flush();
        expect(root().querySelector('.save-search-row')).withContext('the box, after the press that closes it').toBeNull();

        for (const n of [1, 2, 3]) {
          const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true });
          render();
          flush();
          expect(repeat.defaultPrevented).withContext(`repeat ${n}, cancelled`).toBeTrue();
          expect(root().querySelector('.save-search-row')).withContext(`the box, after repeat ${n}`).toBeNull();
        }
        expect(document.activeElement).withContext('focus, after the repeats').toBe(bookmark);
        expect(mockSearchHistory.saveSearch).not.toHaveBeenCalled();
      }));

      it('lets a key held in the box repeat after a tap opened it (pin)', fakeAsync(() => {
        press(openOver('utilities'));
        flush();
        const box = find<HTMLInputElement>('.save-label-input', 'the save-search box');

        keydown(box, { key: ' ' });
        const held = keydown(box, { key: ' ', repeat: true });

        expect(held.defaultPrevented).withContext('a held Space typed in the box').toBeFalse();
        flush();
      }));

      it('saves nothing on the repeat of an Enter held down from Save search', fakeAsync(() => {
        press(openOver('utilities'));
        flush();
        const box = find<HTMLInputElement>('.save-label-input', 'the save-search box');

        keydown(box, { key: 'Enter', repeat: true });

        expect(mockSearchHistory.saveSearch).withContext("a save, on a held Enter's repeat").not.toHaveBeenCalled();
        expect(root().querySelector('.save-search-row')).withContext('the box, after the repeat').not.toBeNull();
        flush();
      }));
    });

    describe('Save search and the box it opens, told apart', () => {
      it('says whether its box is open, through a press, a second press and the Enter that saves', fakeAsync(() => {
        const bookmark = openOver('utilities');
        expect(bookmark.getAttribute('aria-expanded')).withContext('before a press').toBe('false');

        press(bookmark);
        flush();
        expect(root().querySelector('.save-search-row')).withContext('the box a press opens').not.toBeNull();
        expect(bookmark.getAttribute('aria-expanded')).withContext('the box open').toBe('true');

        press(bookmark);
        expect(root().querySelector('.save-search-row')).withContext('the box a second press closes').toBeNull();
        expect(bookmark.getAttribute('aria-expanded')).withContext('after a second press').toBe('false');

        press(bookmark);
        flush();
        keydown(find<HTMLInputElement>('.save-label-input', 'the box, open again'), { key: 'Enter' });
        expect(mockSearchHistory.saveSearch).toHaveBeenCalledOnceWith('utilities', 'utilities');
        expect(bookmark.getAttribute('aria-expanded')).withContext('after the Enter that saves').toBe('false');
        flush();
      }));

      for (const l of ['en', 'ja', 'tc'] as const) {
        it(`names the box's Save apart from Save search, which keeps its name open or closed, in ${l}`, fakeAsync(() => {
          const t = catalogTranslator(l, { strict: true });
          mockTranslationService.t.and.callFake(catalogTranslator(l));
          locale.set(l);
          TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
          const bookmark = openOver('utilities');
          expect(accessibleName(bookmark)).withContext('Save search, the box closed').toBe(t('transactions.saveSearch'));

          press(bookmark);
          flush();
          const [save, cancel] = rowButtons();
          expect(accessibleName(bookmark)).withContext('Save search, the box open').toBe(t('transactions.saveSearch'));
          expect(accessibleName(save)).withContext("the box's Save").toBe(t('common.save'));
          expect(accessibleName(cancel)).withContext("the box's Cancel").toBe(t('common.cancel'));
          expect(new Set([bookmark, save, cancel].map(accessibleName)).size)
            .withContext('Save search, Save and Cancel, each its own name')
            .toBe(3);
        }));
      }
    });
  });

  describe('a press on the search pill, which a reader sees as the box (real template)', () => {
    /**
     * Opens the panel in the 336 px host a 375 px phone gives, the face pinned, and returns the pill and its
     * box. The host is pinned to the window's top left, over anything an earlier spec left in the document,
     * so a point read off the pill's box is in the window and lands on the pill.
     */
    function openOnAPhone(): { pill: HTMLElement; input: HTMLInputElement } {
      const root = fixture.nativeElement as HTMLElement;
      Object.assign(root.style, { display: 'block', width: '336px', position: 'fixed', top: '0', left: '0', zIndex: '1000' });
      pinFieldFace();
      component.expanded.set(true);
      fixture.detectChanges();
      const pill = root.querySelector<HTMLElement>('.filter-panel > .search-wrapper');
      const input = pill?.querySelector<HTMLInputElement>('.search-input') ?? null;
      expect(pill).withContext('the search pill').not.toBeNull();
      expect(input).withContext('the search box').not.toBeNull();
      return { pill: pill!, input: input! };
    }

    /** A primary press at a point, on whatever the page has there, as a pointer's mousedown arrives. */
    function pressAt(x: number, y: number): { target: Element | null; prevented: boolean } {
      const target = document.elementFromPoint(x, y);
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
      target?.dispatchEvent(press);
      fixture.detectChanges();
      return { target, prevented: press.defaultPrevented };
    }

    const named = (el: Element | null) => (el ? `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}` : 'nothing');

    it("focuses the search box from the pill's padding and from its glyph, the press's own move to the page held back", () => {
      const { pill, input } = openOnAPhone();
      const box = pill.getBoundingClientRect();
      const glyph = pill.querySelector('.search-icon')!.getBoundingClientRect();
      const points: readonly [string, number, number][] = [
        ['4px inside its top edge', box.left + box.width / 2, box.top + 4],
        ['its search glyph', glyph.left + glyph.width / 2, glyph.top + glyph.height / 2],
      ];
      for (const [where, x, y] of points) {
        input.blur();
        const { target, prevented } = pressAt(x, y);
        expect(target !== null && target !== input && pill.contains(target))
          .withContext(`${where}: ${named(target)}, inside the pill and not the box`)
          .toBeTrue();
        expect(named(document.activeElement)).withContext(`${where}: what holds focus after the press`).toBe(named(input));
        expect(prevented)
          .withContext(`${where}: the press's own focus move, which takes focus to the page before a click lands`)
          .toBeTrue();
      }
    });

    it('leaves a press on the box itself to the browser, which puts the caret where it lands', () => {
      const { input } = openOnAPhone();
      const box = input.getBoundingClientRect();
      const { target, prevented } = pressAt(box.left + box.width / 2, box.top + box.height / 2);
      expect(named(target)).withContext('the element under the press').toBe(named(input));
      expect(prevented).withContext("the browser's own handling of the press").toBeFalse();
    });

    it('is a target at least 40px tall, as every other control in the toolbar and the panel', () => {
      const { pill } = openOnAPhone();
      expect(pill.getBoundingClientRect().height).withContext('the search pill, px').toBeGreaterThanOrEqual(40);
    });

    it('stands the search box itself 24px tall or more, and its pill no taller for it', () => {
      const { pill, input } = openOnAPhone();
      expect(input.getBoundingClientRect().height).withContext('the search box, px').toBeGreaterThanOrEqual(24);
      expect(pill.getBoundingClientRect().height).withContext('the search pill, px').toBeCloseTo(40, 1);
    });

    it('stands the save-search box 24px tall or more', () => {
      component.filters.searchQuery = 'utilities';
      openOnAPhone();
      const root = fixture.nativeElement as HTMLElement;
      root.querySelector<HTMLButtonElement>('.save-search-button')!.click();
      fixture.detectChanges();
      const label = root.querySelector<HTMLInputElement>('.save-label-input');
      expect(label).withContext('the save-search box').not.toBeNull();
      expect(label!.getBoundingClientRect().height).withContext('the save-search box, px').toBeGreaterThanOrEqual(24);
    });
  });

  describe("the two text boxes' ring (real template)", () => {
    type Pill = 'search-wrapper' | 'save-search-row';
    const BOX: Record<Pill, string> = { 'search-wrapper': 'search-input', 'save-search-row': 'save-label-input' };

    /** The pill's ring while its box has keyboard focus, plain and under high contrast, and the box's own. */
    function ringRules(pill: Pill): { plain: CSSStyleRule[]; wide: CSSStyleRule[]; own: CSSStyleRule[] } {
      const box = BOX[pill];
      const rules = styleRules()
        .filter(({ media }) => media === null)
        .map(({ rule }) => rule);
      const ring = rules.filter(rule =>
        new RegExp(`(?:^|[\\s,])\\.${pill}\\[_ngcontent-[^\\]]+\\]:has\\(\\.${box}(?:\\[_ngcontent-[^\\]]+\\])?:focus-visible\\)`)
          .test(rule.selectorText));
      return {
        plain: ring.filter(rule => !rule.selectorText.includes('.high-contrast')),
        wide: ring.filter(rule => rule.selectorText.includes('.high-contrast')),
        own: rules.filter(rule => new RegExp(`^\\.${box}\\[_ngcontent-[^\\]]+\\]:focus-visible$`).test(rule.selectorText))
      };
    }

    /**
     * How far the pill's widest ring reaches past its edge, px: the ring under
     * high contrast less its inset, and none while the inset is the deeper.
     */
    function ringReach(pill: Pill): number {
      const { plain, wide } = ringRules(pill);
      expectOneRule(plain);
      expectOneRule(wide);
      const width = Math.max(parseFloat(plain[0]?.style.outline ?? ''), parseFloat(wide[0]?.style.outlineWidth ?? ''));
      return Math.max(0, width + parseFloat(plain[0]?.style.outlineOffset ?? ''));
    }

    /** Renders, runs the render hooks a press asks for, lets each select take its value, and settles the labels' float. */
    function render(): void {
      fixture.detectChanges();
      TestBed.tick();
      flush();
      fixture.detectChanges();
      settleAnimations(document);
    }

    /**
     * An outlined field floats a filled field's label onto its top border, so
     * half the label stands above the filter grid's own box. The pill over
     * the grid ends, its ring included, at or above every floated label's top,
     * or its fill and its ring run through them.
     */
    function expectClearOfFloatedLabels(pill: Pill): void {
      const host = fixture.nativeElement as HTMLElement;
      const found = host.querySelector(`.filter-panel > .${pill}`);
      expect(found).withContext(`the ${pill}`).not.toBeNull();
      const edge = found!.getBoundingClientRect().bottom + ringReach(pill);
      const labels = Array.from(host.querySelectorAll<HTMLElement>('.filter-grid .mdc-floating-label--float-above'));
      expect(labels.length).withContext('floated labels in the grid').toBeGreaterThanOrEqual(2);
      for (const label of labels) {
        expect(edge)
          .withContext(`the ${pill}'s lower edge and its ring's reach, px, against the top of the floated ${label.textContent?.trim()} label`)
          .toBeLessThanOrEqual(label.getBoundingClientRect().top);
      }
    }

    it("rings the search pill and the save-search pill while their box has keyboard focus, inset, 3px under high contrast, and clears each box's own ring", () => {
      component.expanded.set(true);
      fixture.detectChanges();
      for (const pill of ['search-wrapper', 'save-search-row'] as const) {
        const box = BOX[pill];
        const { plain, wide, own } = ringRules(pill);

        expectOneRule(plain);
        expect([plain[0]?.style.outline, plain[0]?.style.outlineOffset])
          .withContext(`the ${pill} ring, then its offset`)
          .toEqual(['2px solid var(--color-primary)', '-2px']);
        expectOneRule(wide);
        expect(wide[0]?.style.outlineWidth).withContext(`the ${pill} ring under high contrast`).toBe('3px');
        expectOneRule(own);
        expect(own[0]?.style.outlineStyle).withContext(`the ${box}'s own ring`).toBe('none');
      }
    });

    it("ends the search pill, its ring included, above the filter grid's floated labels (pin)", fakeAsync(() => {
      pinFieldFace();
      component.expanded.set(true);
      render();

      expect((fixture.nativeElement as HTMLElement).querySelector('.save-search-row'))
        .withContext('the save-search box, closed')
        .toBeNull();
      expectClearOfFloatedLabels('search-wrapper');
    }));

    it("ends the open save-search pill, its ring included, above the filter grid's floated labels", fakeAsync(() => {
      pinFieldFace();
      component.filters.searchQuery = 'utilities';
      component.expanded.set(true);
      render();
      const bookmark = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.save-search-button');
      expect(bookmark).withContext('Save search, beside a query').not.toBeNull();
      bookmark!.click();
      render();

      expectCaptionShown(captionOf((fixture.nativeElement as HTMLElement).querySelector('.save-search-row')));
      expectClearOfFloatedLabels('save-search-row');
    }));
  });

  /** The save-search pill's caption: its one `<label>`. */
  function captionOf(pill: Element | null): HTMLLabelElement | null {
    const labels = pill ? Array.from(pill.querySelectorAll('label')) : [];
    expect(labels.length).withContext("the pill's caption, one <label>").toBe(1);
    return labels[0] ?? null;
  }

  /**
   * The caption is on the screen at its full height: no box clipped to a
   * pixel, as the off-screen text the app keeps for screen readers alone is.
   */
  function expectCaptionShown(caption: HTMLElement | null, at = 'the caption'): void {
    expect(caption).withContext(at).not.toBeNull();
    if (!caption) return;
    const style = getComputedStyle(caption);
    const box = caption.getBoundingClientRect();
    expect([style.display, style.visibility, style.clipPath])
      .withContext(`${at}: display, visibility, clip`)
      .toEqual([jasmine.stringMatching(/^(?!none$)/), 'visible', 'none']);
    expect(box.height).withContext(`${at}: its height against its font size, px`)
      .toBeGreaterThanOrEqual(parseFloat(style.fontSize));
    expect(box.width).withContext(`${at}: its width, px`).toBeGreaterThan(1);
  }

  describe("the save-search box's caption (real template)", () => {
    const root = () => fixture.nativeElement as HTMLElement;

    /** The panel open over `query`, Save search pressed, and the box holding the query. */
    function openOver(query: string): { pill: HTMLElement; caption: HTMLLabelElement; box: HTMLInputElement } {
      component.filters.searchQuery = query;
      component.expanded.set(true);
      fixture.detectChanges();
      const bookmark = root().querySelector<HTMLButtonElement>('.save-search-button');
      expect(bookmark).withContext('Save search, beside a query').not.toBeNull();
      bookmark!.click();
      fixture.detectChanges();
      TestBed.tick();
      flush();
      fixture.detectChanges();
      settleAnimations(document);
      const pill = root().querySelector<HTMLElement>('.save-search-row');
      expect(pill).withContext('the save-search pill').not.toBeNull();
      const box = pill!.querySelector<HTMLInputElement>('.save-label-input');
      expect(box).withContext('the save-search box').not.toBeNull();
      expect(box!.value).withContext('the box, holding the query').toBe(query);
      return { pill: pill!, caption: captionOf(pill)!, box: box! };
    }

    function inLocale(l: SupportedLocale): (key: string) => string {
      mockTranslationService.t.and.callFake(catalogTranslator(l));
      locale.set(l);
      TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
      return catalogTranslator(l, { strict: true });
    }

    /** `inner`'s box lies inside `outer`'s, to half a pixel. */
    function expectInside(inner: Element, outer: Element, what: string): void {
      const a = inner.getBoundingClientRect();
      const b = outer.getBoundingClientRect();
      expect([a.left - b.left, b.right - a.right, a.top - b.top, b.bottom - a.bottom].map(px => px >= -0.5))
        .withContext(`${what}: room on its start, end, top and bottom inside the pill`)
        .toEqual([true, true, true, true]);
    }

    it("names each panel's box by that panel's own caption, with two on the page", fakeAsync(() => {
      const one = openOver('utilities');
      fixture = TestBed.createComponent(TransactionFiltersComponent);
      component = fixture.componentInstance;
      const other = openOver('travel');

      for (const { caption, box } of [one, other]) {
        expect(box.id).withContext("the box's id").not.toBe('');
        expect(caption.htmlFor).withContext("the caption's for, its own box's id").toBe(box.id);
      }
      expect(one.box.id).not.toBe(other.box.id);
    }));

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names the box by its caption, shown above the query the box holds and after it is emptied, in ${l}`, fakeAsync(() => {
        const t = inLocale(l);
        const { caption, box } = openOver('utilities');

        expect(caption.textContent?.trim()).withContext("the caption's words").toBe(t('transactions.saveNameLabel'));
        expect(box.id).withContext("the box's id").not.toBe('');
        expect(caption.htmlFor).withContext("the caption's for, the box's id").toBe(box.id);
        expect(accessibleName(box)).withContext("the box's name").toBe(t('transactions.saveNameLabel'));
        expect(box.hasAttribute('placeholder')).withContext('a placeholder in the box').toBeFalse();
        expectCaptionShown(caption, 'the caption, the box holding the query');
        expect(caption.getBoundingClientRect().bottom)
          .withContext("the caption's foot against the box's top, px")
          .toBeLessThanOrEqual(box.getBoundingClientRect().top + 0.5);

        box.value = '';
        box.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expectCaptionShown(caption, 'the caption, the box emptied');
        expect(accessibleName(box)).withContext("the emptied box's name").toBe(t('transactions.saveNameLabel'));
      }));

      it(`keeps the caption whole and Save and Cancel 40px inside the pill at a 336 px host, in ${l}`, fakeAsync(() => {
        inLocale(l);
        pinFieldFace();
        root().style.display = 'block';
        root().style.width = '336px';
        const { pill, caption, box } = openOver('utilities');

        expect(pill.getBoundingClientRect().width).withContext("the pill's width, px").toBeCloseTo(312, 0);
        expectCaptionShown(caption);
        expect(caption.scrollWidth).withContext("the caption's scroll width against its client width, px")
          .toBeLessThanOrEqual(caption.clientWidth);
        expect(caption.scrollHeight).withContext("the caption's scroll height against its client height, px")
          .toBeLessThanOrEqual(caption.clientHeight);
        expectInside(caption, pill, 'the caption');
        expectInside(box, pill, 'the box');
        const buttons = Array.from(pill.querySelectorAll<HTMLButtonElement>('button'));
        expect(buttons.length).withContext("the pill's Save and Cancel").toBe(2);
        for (const [i, button] of buttons.entries()) {
          const what = i === 0 ? 'Save' : 'Cancel';
          const own = button.getBoundingClientRect();
          expect([own.width, own.height]).withContext(`${what}, px`).toEqual([40, 40]);
          expectInside(button, pill, what);
        }
      }));
    }

    it('paints the caption in --text-muted, at AA on the pill, in the four palettes', fakeAsync(() => {
      const { caption } = openOver('utilities');
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => expectPainted(caption, '--text-muted', `${name}: the caption`));
      }
    }));
  });

  describe('the focus indicator of the search pills\' icon buttons (real template)', () => {
    const root = () => fixture.nativeElement as HTMLElement;

    it('Save and Cancel in the save-search pill: inside, in their own text colour, 3:1 or better on the pill', fakeAsync(() => {
      component.filters.searchQuery = 'utilities';
      component.expanded.set(true);
      fixture.detectChanges();
      root().querySelector<HTMLButtonElement>('.save-search-button')?.click();
      fixture.detectChanges();
      TestBed.tick();
      flush();
      fixture.detectChanges();

      const buttons = Array.from(root().querySelectorAll<HTMLElement>('.save-search-row button'));
      expect(buttons.length).withContext("the pill's Save and Cancel").toBe(2);
      expectIndicatorInEveryPalette(buttons[0] ?? null, 'Save in the save-search pill');
      expectIndicatorInEveryPalette(buttons[1] ?? null, 'Cancel in the save-search pill');
    }));

    it("each suggestion's remove: inside, in its own text colour, 3:1 or better on the panel, cut off by nothing", fakeAsync(() => {
      mockSearchHistory.savedSearches.set([savedSearch('s1', 'utilities', { label: 'Bills' })]);
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'starbucks')]);
      component.expanded.set(true);
      fixture.detectChanges();
      tick();
      root().querySelector<HTMLInputElement>('.search-input')?.dispatchEvent(new Event('focus'));
      fixture.detectChanges();

      const removes = Array.from(root().querySelectorAll<HTMLElement>('.search-suggestions .suggestion-remove'));
      expect(removes.length).withContext('a saved and a recent suggestion, each with its remove').toBe(2);
      for (const [i, remove] of removes.entries()) {
        expectIndicatorInEveryPalette(remove, `the remove of suggestion ${i + 1}`);
      }
      flush();
    }));
  });

  describe('the edge of the open suggestions (real template)', () => {
    it('is the border token: 3:1 on the panel in both high-contrast palettes, as it was in light and dark', fakeAsync(() => {
      mockSearchHistory.savedSearches.set([savedSearch('s1', 'utilities', { label: 'Bills' })]);
      mockSearchHistory.recentSearches.set([savedSearch('r1', 'starbucks')]);
      component.expanded.set(true);
      fixture.detectChanges();
      tick();
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('.search-input')?.dispatchEvent(new Event('focus'));
      fixture.detectChanges();

      const panel = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.search-suggestions');
      expect(panel).withContext('the open suggestions').not.toBeNull();
      expectEdgeFirmInHighContrast(panel!, 'border-top-color', 'the suggestions panel edge');
      flush();
    }));
  });

  describe('the focus indicator of a tag chip and its remove (real template)', () => {
    it('each, focused by the keyboard: shown, in its own text colour, 3:1 on the panel and cut off by nothing, in every palette', () => {
      component.filters.tags = ['travel'];
      component.expanded.set(true);
      fixture.detectChanges();
      const row = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.tags-field mat-chip-row');
      expect(row).withContext('the tag chip').not.toBeNull();
      if (!row) return;
      expect(row.classList)
        .withContext('a chip with a trailing action, its remove')
        .toContain('mdc-evolution-chip--with-trailing-action');
      const primary = row.querySelector<HTMLElement>('.mdc-evolution-chip__action--primary');
      const remove = row.querySelector<HTMLElement>('.mat-mdc-chip-remove');
      expect(primary).withContext("the chip's own action").not.toBeNull();
      expect(remove).withContext("the chip's remove").not.toBeNull();
      if (!primary || !remove) return;
      try {
        for (const [target, control, label, parts] of [
          [primary, row, 'the tag chip', chipIndicatorParts(row)],
          [remove, remove, "the tag chip's remove", chipRemoveIndicatorParts(remove)],
        ] as const) {
          TestBed.inject(FocusMonitor).focusVia(target, 'keyboard');
          fixture.detectChanges();
          expect(document.activeElement).withContext(`${label}: focus, where the key took it`).toBe(target);
          expect(readIndicator(control, parts).content).withContext(`${label}: its show rule holds`).toBe('""');
          expectIndicatorInEveryPalette(control, label, { parts });
        }
      } finally {
        (document.activeElement as HTMLElement | null)?.blur();
      }
    });
  });

  describe("the focus indicator of the Custom menu's items (real template)", () => {
    it('each item, the menu opened by the keyboard: shown, in its own text colour, 3:1 on the menu and cut off by nothing, in every palette', () => {
      const custom = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.custom-btn');
      expect(custom).withContext('the Custom button').not.toBeNull();
      if (!custom) return;
      const trigger = fixture.debugElement.query(By.css('.custom-btn')).injector.get(MatMenuTrigger);
      try {
        custom.focus();
        pressKey(custom, 'Enter', { legacyKeyCode: true });
        fixture.detectChanges();
        TestBed.tick();
        const items = [...document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item')];
        const labelOf = (item: HTMLElement) => item.querySelector(':scope > span')?.textContent?.trim() ?? '';
        expect(items.map(labelOf))
          .withContext("the menu's three items")
          .toEqual(['transactions.pickDay', 'dashboard.selectMonth', 'dashboard.selectYear']);
        expect(document.activeElement).withContext('focus, on the first item').toBe(items[0] ?? null);
        for (const item of items) {
          TestBed.inject(FocusMonitor).focusVia(item, 'keyboard');
          fixture.detectChanges();
          expect(item.classList).withContext('focused by the keyboard').toContain('cdk-keyboard-focused');
          expectIndicatorInEveryPalette(item, `the Custom menu's ${labelOf(item)}`, {
            parts: { indicator: item, layer: item, layerPart: '' },
          });
        }
      } finally {
        trigger.closeMenu();
        fixture.detectChanges();
      }
    });
  });

  /** An element as a failure names it: its tag and its classes. */
  const nameOf = (el: Element | null) =>
    el ? `${el.tagName.toLowerCase()}${[...el.classList].map(each => `.${each}`).join('')}` : 'nothing';

  /** Lets the menu leave the page and the calendar focus its active cell, each a task after a render. */
  const settle = async () => {
    fixture.detectChanges();
    TestBed.tick();
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };

  /**
   * Opens Custom's menu by the keyboard and chooses `entry` by Enter, as a
   * keyboard user does, and gives back Custom and the calendar cell holding
   * focus once the menu, the entry with it, has left the page. By then the
   * panel's own first filter, This Month a task after it renders, is
   * applied, so a filter emitted after this is the picker's.
   */
  const openFromTheMenu = async (entry: string) => {
    const custom = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.custom-btn');
    expect(custom).withContext('the Custom button').not.toBeNull();
    custom!.focus();
    pressKey(custom!, 'Enter', { legacyKeyCode: true });
    fixture.detectChanges();
    TestBed.tick();
    expect(custom!.getAttribute('aria-expanded')).withContext("Custom's menu, open").toBe('true');
    const item = [...document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item')]
      .find(each => each.querySelector(':scope > span')?.textContent?.trim() === entry);
    expect(item).withContext(`the menu's ${entry}`).toBeDefined();
    item!.focus();
    pressKey(item!, 'Enter', { legacyKeyCode: true });
    await settle();
    expect(item!.isConnected).withContext('the entry, gone with its menu').toBeFalse();
    const cell = document.activeElement as HTMLElement;
    expect(cell.matches('.mat-datepicker-content .mat-calendar-body-active'))
      .withContext(`focus, on the calendar's active cell, found on ${nameOf(cell)}`)
      .toBeTrue();
    return { custom: custom!, cell };
  };

  describe('hands focus back to Custom once a picker its menu opened closes (real template)', () => {
    /** The window from the start of `from`'s day to the last millisecond of `last`'s, as times. */
    const through = (from: Date, last: Date) => [
      new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime(),
      new Date(last.getFullYear(), last.getMonth(), last.getDate(), 23, 59, 59, 999).getTime(),
    ];

    const pickers = [
      { picker: 'day', entry: 'transactions.pickDay', held: (now: Date) => through(now, now) },
      {
        picker: 'month',
        entry: 'dashboard.selectMonth',
        held: (now: Date) =>
          through(new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      },
      {
        picker: 'year',
        entry: 'dashboard.selectYear',
        held: (now: Date) => through(new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear(), 11, 31)),
      },
    ] as const;

    /** A key on the calendar's focused cell, with the legacy keyCode Material's calendar and its overlay read. */
    const keyOnCell = (cell: Element, type: 'keydown' | 'keyup', key: 'Escape' | 'Enter') =>
      cell.dispatchEvent(
        new KeyboardEvent(type, { key, keyCode: key === 'Escape' ? 27 : 13, bubbles: true, cancelable: true })
      );

    afterEach(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });

    for (const { picker, entry, held } of pickers) {
      it(`the ${picker} picker, closed by Escape`, async () => {
        const { custom, cell } = await openFromTheMenu(entry);
        const emitted = spyOn(component.filtersChanged, 'emit');

        keyOnCell(cell, 'keydown', 'Escape');
        await settle();

        expect(document.querySelector('.mat-datepicker-content')).withContext('the picker, closed').toBeNull();
        expect(emitted).withContext('no date applied').not.toHaveBeenCalled();
        expect(document.activeElement)
          .withContext(`focus, on Custom, found on ${nameOf(document.activeElement)}`)
          .toBe(custom);
      });

      it(`the ${picker} picker, closed by a pick`, async () => {
        const { custom, cell } = await openFromTheMenu(entry);
        const emitted = spyOn(component.filtersChanged, 'emit');

        pressKey(cell, 'Enter', { legacyKeyCode: true });
        keyOnCell(cell, 'keyup', 'Enter');
        await settle();

        expect(document.querySelector('.mat-datepicker-content')).withContext('the picker, closed').toBeNull();
        expect(emitted).withContext(`the ${picker} picked, applied once`).toHaveBeenCalledTimes(1);
        const applied = emitted.calls.mostRecent()?.args[0];
        expect([applied?.startDate?.getTime(), applied?.endDate?.getTime()])
          .withContext(`the ${picker} the calendar held active, applied`)
          .toEqual(held(new Date()));
        expect(document.activeElement)
          .withContext(`focus, on Custom, found on ${nameOf(document.activeElement)}`)
          .toBe(custom);
      });
    }
  });

  describe('where each Custom picker opens, against Custom (real template)', () => {
    /**
     * The filters' card as two windows leave it: 712px in a 1024px window, less the docked 256px
     * sidebar, an 8px scrollbar and the page's two 24px gutters, and 280px in a 320px one, less the
     * scrollbar and two 16px gutters. Karma's own window stays 756px wide whatever the card's width,
     * so the 280px card has room at Custom's right that a 320px window does not give: there the
     * overlay is pushed in from the window's edge by its 8px margin, which a browser reads, not this.
     */
    const CARDS = [
      { card: 712, windowWidth: 1024 },
      { card: 280, windowWidth: 320 },
    ] as const;

    const ENTRIES = [
      ['day', 'transactions.pickDay'],
      ['month', 'dashboard.selectMonth'],
      ['year', 'dashboard.selectYear'],
    ] as const;

    /**
     * Lays the card out `width` px wide, 16px in from the window's start, and lifts it until
     * Custom's top is the window's. The overlay counts its room from the window's top to the
     * window's height less its 8px margin twice, 397px of Karma's 413px, and a calendar is 354px
     * tall: it fits under a Custom whose foot is no lower than 43px, and the toolbar's own 10px
     * above Custom would put that foot at 50px.
     */
    const layOutCard = (width: number) => {
      const host = fixture.nativeElement as HTMLElement;
      Object.assign(host.style, { position: 'fixed', top: '0px', left: '16px', width: `${width}px` });
      const custom = host.querySelector<HTMLButtonElement>('.custom-btn');
      expect(custom).withContext('the Custom button').not.toBeNull();
      host.style.top = `${-(custom?.getBoundingClientRect().top ?? 0)}px`;
    };

    afterEach(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
    });

    for (const { card, windowWidth } of CARDS) {
      for (const [picker, entry] of ENTRIES) {
        it(`opens the ${picker} picker under Custom, from its left edge, not over the window's top corner, in the ${card}px card a ${windowWidth}px window leaves`, async () => {
          layOutCard(card);
          const { custom } = await openFromTheMenu(entry);

          const pane = document.querySelector('.mat-datepicker-content')?.closest('.cdk-overlay-pane');
          expect(pane).withContext(`the ${picker} picker's pane`).not.toBeNull();
          const row = custom.closest('.quick-filters')?.getBoundingClientRect();
          expect(row).withContext("Custom's row").toBeDefined();
          if (!pane || !row) return;
          const at = pane.getBoundingClientRect();
          const by = custom.getBoundingClientRect();
          const reading = `pane ${at.left},${at.top} ${at.width}x${at.height}; Custom ${by.left},${by.top} ${by.width}x${by.height}; window ${innerWidth}x${innerHeight}`;
          expect(by.left >= row.left - 0.5 && by.left < row.right)
            .withContext(`Custom's left edge, in view in its row, which scrolls sideways (row ${row.left} to ${row.right}; ${reading})`)
            .toBeTrue();
          const { clientWidth, clientHeight } = document.documentElement;
          expect(by.bottom + at.height)
            .withContext(`a pane under Custom, inside the height the overlay counts as its room, the window's less its 8px margin twice, which this case needs (${reading})`)
            .toBeLessThanOrEqual(clientHeight - 16);
          expect(by.left + at.width)
            .withContext(`a pane from Custom's left edge, inside the width the overlay counts as its room, the window's less its 8px margin twice, which this case needs (${reading})`)
            .toBeLessThanOrEqual(clientWidth - 16);
          expect(at.top).withContext(`the pane's top, on Custom's foot (${reading})`).toBeCloseTo(by.bottom, 0);
          expect(at.left).withContext(`the pane's left edge, on Custom's (${reading})`).toBeCloseTo(by.left, 0);
          expect([at.left, at.top])
            .withContext(`the pane, off the window's top corner, where an origin with no box left it (${reading})`)
            .not.toEqual([0, 0]);
        });
      }
    }

    for (const scale of [1, 1.3] as const) {
      it(`holds the anchor and the three pickers' inputs to Custom's own box, the inputs out of sight, taking no focus and no press, and the row clean under axe, in the 280px card, whose row scrolls sideways, at text size ${scale}`, async () => {
        if (scale === 1.3) atExtraLarge(fixture);
        layOutCard(280);
        const host = fixture.nativeElement as HTMLElement;
        const custom = host.querySelector<HTMLButtonElement>('.custom-btn');
        const row = host.querySelector<HTMLElement>('.quick-filters');
        const anchor = custom?.parentElement;
        expect(row).withContext("Custom's row").not.toBeNull();
        expect(anchor?.parentElement === row)
          .withContext(`Custom's anchor, an item of the row, found in ${nameOf(anchor?.parentElement ?? null)}`)
          .toBeTrue();
        if (!custom || !row || !anchor) return;
        expect(row.scrollWidth).withContext('the row, wider than its card leaves it, so it scrolls').toBeGreaterThan(row.clientWidth);
        custom.scrollIntoView({ block: 'nearest', inline: 'center' });

        const box = (el: Element) => {
          const { left, top, width, height } = el.getBoundingClientRect();
          return [left, top, width, height];
        };
        const onCustom = (el: Element, what: string) =>
          box(el).forEach((value, index) =>
            expect(value)
              .withContext(`${what}: ${['left', 'top', 'width', 'height'][index]}, against Custom's (${box(el)} against ${box(custom)})`)
              .toBeCloseTo(box(custom)[index], 0)
          );

        onCustom(anchor, 'the anchor');
        const inputs = [...row.querySelectorAll<HTMLInputElement>('input')];
        expect(inputs.map(input => input.parentElement === anchor))
          .withContext('the day, month and year inputs, each in the anchor')
          .toEqual([true, true, true]);
        for (const [index, input] of inputs.entries()) {
          const which = `the ${ENTRIES[index]?.[0]} picker's input`;
          onCustom(input, which);
          expect(getComputedStyle(input).visibility).withContext(`${which}: out of sight and of the accessibility tree`).toBe('hidden');
          input.focus();
          expect(document.activeElement === input).withContext(`${which}: focus, which it does not take`).toBeFalse();
        }

        const [left, top, width, height] = box(custom);
        const pressed = document.elementFromPoint(left + width / 2, top + height / 2);
        expect(pressed === custom || custom.contains(pressed))
          .withContext(`a press at Custom's centre, on Custom, found on ${nameOf(pressed)}`)
          .toBeTrue();
        expect(summarizeViolations(await runAxe(row))).withContext("axe, over Custom's row").toEqual([]);
      });
    }
  });

  describe("the quick filters' row ends at Custom (real template)", () => {
    /**
     * Lays the card out `width` px wide in Verdana, and gives back the row, Custom and the row's end
     * padding. Karma serves no web font, so each case compares boxes it reads, never a width in px.
     */
    const layOutRow = (width: number, dir: 'ltr' | 'rtl' = 'ltr') => {
      const host = fixture.nativeElement as HTMLElement;
      host.dir = dir;
      Object.assign(host.style, { display: 'block', width: `${width}px` });
      pinFieldFace();
      const row = host.querySelector<HTMLElement>('.quick-filters')!;
      const custom = host.querySelector<HTMLElement>('.custom-btn')!;
      return { host, row, custom, endPadding: parseFloat(getComputedStyle(row).paddingInlineEnd) };
    };

    /** How far the row's inside runs past Custom's end edge and its own end padding, px, by the row's direction. */
    const pastCustom = ({ row, custom, endPadding }: ReturnType<typeof layOutRow>) => insideEndPast(row, custom) - endPadding;

    for (const dir of ['ltr', 'rtl'] as const) {
      it(`scrolls nothing in the narrowest card that holds every quick filter, read ${dir}`, () => {
        const WIDE_PX = 1200;
        const laid = layOutRow(WIDE_PX, dir);
        const spare = pastCustom(laid);
        expect(spare).withContext(`room after Custom in a ${WIDE_PX}px card, which this case takes away`).toBeGreaterThan(1);

        laid.host.style.width = `${WIDE_PX - Math.floor(spare)}px`;

        const left = pastCustom(laid);
        expect(left).withContext('room after Custom, none short').toBeGreaterThanOrEqual(0);
        expect(left).withContext('room after Custom, under a pixel').toBeLessThan(1);
        expect(laid.row.scrollWidth).withContext('the row: scrollWidth against clientWidth').toBe(laid.row.clientWidth);
      });

      it(`ends its scroll at Custom's end edge in the 280px card a 320px window leaves, read ${dir}`, () => {
        const laid = layOutRow(280, dir);
        expect(getComputedStyle(laid.row).direction).withContext("the row's direction").toBe(dir);
        expect(laid.row.scrollWidth).withContext('the row, wider than its card leaves it').toBeGreaterThan(laid.row.clientWidth);

        const moved = scrollToInlineEnd(laid.row);

        expect(moved).withContext('the row, scrolled to its end').toBeGreaterThan(0);
        expect(Math.abs(pastCustom(laid))).withContext("the row's inside past Custom at the end of its scroll, px").toBeLessThanOrEqual(1);
      });
    }

    it("keeps the panel's own From and To calendars' hosts displayed, while the row takes its three out of its line", () => {
      component.expanded.set(true);
      const { host } = layOutRow(712);
      fixture.detectChanges();
      const displays = (selector: string) =>
        Array.from(host.querySelectorAll(selector), picker => getComputedStyle(picker).display);

      expect(displays('.quick-filters mat-datepicker')).withContext("the row's hosts").toEqual(['none', 'none', 'none']);
      const own = displays('.filter-grid mat-datepicker');
      expect(own.length).withContext("the panel's hosts, From and To").toBe(2);
      expect(own).withContext("the panel's hosts").not.toContain('none');
    });

    for (const [index, field] of (['From', 'To'] as const).entries()) {
      it(`leaves the panel's own ${field} calendar opening under its field, from its calendar button (pin)`, async () => {
        component.expanded.set(true);
        const { host } = layOutRow(712);
        Object.assign(host.style, { position: 'fixed', left: '16px', top: '0px' });
        fixture.detectChanges();
        const toggle = host.querySelectorAll<HTMLButtonElement>('.filter-grid mat-datepicker-toggle button')[index];
        expect(toggle).withContext(`the ${field} calendar button`).toBeDefined();
        const box = toggle!.closest('mat-form-field')!.querySelector<HTMLElement>('.mat-mdc-text-field-wrapper')!;
        host.style.top = `${-box.getBoundingClientRect().top}px`;

        toggle!.click();
        await settle();

        const pane = document.querySelector('.mat-datepicker-content')?.closest('.cdk-overlay-pane');
        expect(pane).withContext(`the ${field} calendar's pane`).toBeTruthy();
        const at = pane!.getBoundingClientRect();
        const by = box.getBoundingClientRect();
        const reading = `pane ${at.left},${at.top} ${at.width}x${at.height}; field ${by.left},${by.top} ${by.width}x${by.height}`;
        expect(at.height).withContext(`the calendar, drawn (${reading})`).toBeGreaterThan(0);
        expect(at.top).withContext(`the pane's top, on the field's foot (${reading})`).toBeCloseTo(by.bottom, 0);
        expect((index === 0 ? component.startPicker : component.endPicker).opened).withContext(`the ${field} picker`).toBeTrue();

        document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
      });
    }
  });

  describe('output events', () => {
    it('should emit filtersChanged with clean filters', () => {
      spyOn(component.filtersChanged, 'emit');

      component.filters = {
        type: 'expense',
        categoryId: undefined as unknown as string,
        startDate: new Date(),
        searchQuery: ''
      };

      component.onFilterChange();

      const emittedFilters = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent().args[0];
      expect(emittedFilters.type).toBe('expense');
      expect(emittedFilters.startDate).toBeDefined();
      expect(emittedFilters.categoryId).toBeUndefined();
      expect(emittedFilters.searchQuery).toBeUndefined();
      expect(emittedFilters.currency).toBeUndefined();
    });

    it('should include currency in emitted filters', () => {
      spyOn(component.filtersChanged, 'emit');

      component.filters = { currency: 'EUR' };

      component.onFilterChange();

      const emittedFilters = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent().args[0];
      expect(emittedFilters.currency).toBe('EUR');
    });
  });

  describe('UI rendering', () => {
    it('should display quick filter buttons', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent?.includes('Today') || compiled.textContent?.includes('transactions.today')).toBe(true);
      expect(compiled.textContent?.includes('Week') || compiled.textContent?.includes('transactions.week')).toBe(true);
      expect(compiled.textContent?.includes('Month') || compiled.textContent?.includes('transactions.month')).toBe(true);
    });

    it('should display filter toggle button', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('[mat-icon-button]') || compiled.querySelector('button')).toBeTruthy();
    });

    it('should show filter panel when expanded', () => {
      component.expanded.set(true);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const filterPanel = compiled.querySelector('.filter-panel');
      expect(filterPanel).toBeTruthy();
    });

    it('should render currency select in filter panel', () => {
      component.expanded.set(true);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const selects = compiled.querySelectorAll('.filter-grid mat-select');
      expect(selects.length).toBe(4);
    });

    it('should emit the chosen currency when an option is picked in the rendered dropdown', fakeAsync(() => {
      spyOn(component.filtersChanged, 'emit');
      component.expanded.set(true);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const triggers = compiled.querySelectorAll<HTMLElement>('.filter-grid mat-select .mat-mdc-select-trigger');
      const currencyTrigger = triggers[2];
      expect(currencyTrigger).withContext('currency select trigger').toBeTruthy();
      currencyTrigger.click();
      fixture.detectChanges();
      flush();

      const options = Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
      const eurOption = options.find(option => option.textContent?.trim() === 'EUR');
      expect(eurOption).withContext('EUR option from CurrencyService').toBeTruthy();
      eurOption!.click();
      fixture.detectChanges();
      flush();

      expect(component.filters.currency).toBe('EUR');
      const emitted = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent().args[0];
      expect(emitted).toEqual(jasmine.objectContaining({ currency: 'EUR' }));
    }));

    it('should hide filter panel when collapsed', () => {
      component.expanded.set(false);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const filterPanel = compiled.querySelector('.filter-panel');
      expect(filterPanel).toBeFalsy();
    });

    it('gives the quick-filters strip a gutter for its kept scrollbar', () => {
      const host = fixture.nativeElement as HTMLElement;
      document.body.appendChild(host);

      const strip = host.querySelector('.quick-filters') as HTMLElement;
      expect(getComputedStyle(strip).paddingBlockEnd)
        .withContext('.quick-filters: padding-block-end — the gutter the kept scrollbar is drawn in')
        .toBe('12px');

      host.remove();
    });

    describe('the month and year pickers\' bounds', () => {
      const year = new Date().getFullYear();
      const endOfNextYear = new Date(year + 1, 11, 31, 23, 59, 59, 999);

      const boundedInputs = () => [component.monthPicker, component.yearPicker]
        .map(picker => picker.datepickerInput);

      it('gives both the floor\'s month and 31 December next year', () => {
        fixture.componentRef.setInput('floor', new Date(year - 2, 5, 15, 9));
        fixture.detectChanges();

        for (const input of boundedInputs()) {
          expect(input.min).toEqual(new Date(year - 2, 5, 1));
          expect(input.max).toEqual(endOfNextYear);
        }
      });

      it('caps both and leaves the floor open with no floor input', () => {
        for (const input of boundedInputs()) {
          expect(input.min).toBeNull();
          expect(input.max).toEqual(endOfNextYear);
        }
      });
    });
  });

  describe("a filter's All option", () => {
    /** Renders, then lets ngModel hand each select its value, which it does a microtask later. */
    const render = () => {
      fixture.detectChanges();
      flush();
      fixture.detectChanges();
    };

    /** What the field labelled `label` shows: its select's trigger text and whether its label floats. */
    function shown(label: string): { text: string | undefined; floated: boolean } {
      const field = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.filter-grid mat-form-field'))
        .find(each => each.querySelector('mat-label')?.textContent?.trim() === label);
      expect(field).withContext(`the ${label} field`).toBeTruthy();
      return {
        text: field!.querySelector('.mat-mdc-select-value')?.textContent?.trim(),
        floated: field!.querySelector('.mdc-floating-label--float-above') !== null
      };
    }

    const selectIn = (label: string): MatSelect =>
      fixture.debugElement
        .queryAll(By.directive(MatSelect))
        .find(node => (node.nativeElement as HTMLElement).closest('mat-form-field')
          ?.querySelector('mat-label')?.textContent?.trim() === label)!
        .injector.get(MatSelect);

    it('shows All in Type, Category, Currency and Country with no filter set', fakeAsync(() => {
      component.expanded.set(true);
      render();

      for (const label of ['Type', 'Category', 'settings.currency', 'transactions.countryFilter']) {
        expect(shown(label)).withContext(label).toEqual({ text: 'transactions.all', floated: true });
      }
    }));

    it('shows All in Goal too once there is a goal to filter by', fakeAsync(() => {
      mockGoalService.activeGoals.set([goal('g1')]);
      component.expanded.set(true);
      render();

      expect(component.goalOptions.map(each => each.id)).toEqual(['g1']);
      expect(shown('transactions.goalFilter')).toEqual({ text: 'transactions.all', floated: true });
    }));

    it('writes undefined, emits no type and shows All once All is picked after Income', fakeAsync(() => {
      const emit = spyOn(component.filtersChanged, 'emit');
      component.expanded.set(true);
      render();

      chooseOption(selectIn('Type'), 'income', render);
      expect(component.filters.type).toBe('income');
      expect(shown('Type').text).toBe('Income');
      const emitted = emit.calls.count();

      chooseOption(selectIn('Type'), undefined, render);

      expect(component.filters.type).toBeUndefined();
      expect(emit).toHaveBeenCalledTimes(emitted + 1);
      expect('type' in emit.calls.mostRecent().args[0]!).toBeFalse();
      expect(shown('Type')).toEqual({ text: 'transactions.all', floated: true });
    }));

    it('shows All again once Clear all empties the filters', fakeAsync(() => {
      component.expanded.set(true);
      render();
      chooseOption(selectIn('Type'), 'income', render);
      expect(shown('Type').text).toBe('Income');

      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.clear-btn')!.click();
      render();

      expect(component.filters).toEqual({});
      expect(shown('Type')).toEqual({ text: 'transactions.all', floated: true });
    }));

    it('shows the type, currency and country a preset names (pin)', fakeAsync(() => {
      component.expanded.set(true);
      fixture.componentRef.setInput('presetFilters', { type: 'expense', currency: 'EUR', country: 'JP' });
      render();

      expect(shown('Type')).toEqual({ text: 'Expense', floated: true });
      expect(shown('settings.currency')).toEqual({ text: 'EUR', floated: true });
      expect(shown('transactions.countryFilter')).toEqual({ text: 'Japan', floated: true });
    }));
  });

  describe('presetFilters input', () => {
    const preset = (): TransactionFilters => ({
      type: 'expense',
      categoryId: 'cat1',
      startDate: new Date(2026, 6, 1),
      endDate: new Date(2026, 6, 31, 23, 59, 59, 999),
    });

    function applyPreset(filters: TransactionFilters): void {
      component.presetFilters = filters;
      component.ngOnChanges({
        presetFilters: new SimpleChange(undefined, filters, false),
      });
    }

    it('replaces the current filters and emits them once', () => {
      const emitSpy = spyOn(component.filtersChanged, 'emit');
      component.filters = { searchQuery: 'old', minAmount: 5 };

      applyPreset(preset());

      expect(component.filters.categoryId).toBe('cat1');
      expect(component.filters.searchQuery).toBeUndefined();
      expect(component.filters.minAmount).toBeUndefined();
      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(emitSpy.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        type: 'expense',
        categoryId: 'cat1',
      }));
    });

    it('clears the active quick filter', () => {
      component.setQuickFilter('thisMonth');
      expect(component.activeQuickFilter()).toBe('thisMonth');

      applyPreset(preset());

      expect(component.activeQuickFilter()).toBeNull();
    });

    it('suppresses the delayed default month filter', fakeAsync(() => {
      const freshFixture = TestBed.createComponent(TransactionFiltersComponent);
      const freshComponent = freshFixture.componentInstance;
      freshComponent.categories = mockCategories;
      freshComponent.incomeCategories = mockIncomeCategories;
      const emitSpy = spyOn(freshComponent.filtersChanged, 'emit');
      freshFixture.detectChanges();

      freshComponent.presetFilters = preset();
      freshComponent.ngOnChanges({
        presetFilters: new SimpleChange(undefined, freshComponent.presetFilters, true),
      });
      tick();

      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(emitSpy.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        categoryId: 'cat1',
      }));
      flush();
    }));

    it('re-emits when the same filter content arrives as a new reference', () => {
      const emitSpy = spyOn(component.filtersChanged, 'emit');

      applyPreset(preset());
      applyPreset(preset());

      expect(emitSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('the country filter', () => {
    it('lists the countries the bundled table knows, named and ordered by name', () => {
      const options = component.countryOptions;

      expect(options.length).toBeGreaterThan(50);
      expect(options.map(o => o.code)).toContain('KR');
      const names = options.map(o => o.name);
      expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
    });

    it('keeps a selected country that the table does not cover', () => {
      component.filters.country = 'VA';

      expect(component.countryOptions.map(o => o.code)).toContain('VA');
    });

    it('counts an active country as a filter and emits it', () => {
      spyOn(component.filtersChanged, 'emit');
      component.filters.country = 'KR';

      component.onFilterChange();

      expect(component.filtersChanged.emit).toHaveBeenCalledWith(
        jasmine.objectContaining({ country: 'KR' })
      );
    });

    it('drops the country from the emitted filters once cleared', () => {
      spyOn(component.filtersChanged, 'emit');
      component.filters.country = undefined;

      component.onFilterChange();

      const emitted = (component.filtersChanged.emit as jasmine.Spy).calls.mostRecent().args[0];
      expect('country' in emitted).toBeFalse();
    });
  });

  describe("a compact field's label", () => {
    /** Renders, lets ngModel hand each select its value a microtask later, then settles the label's float. */
    const render = () => {
      fixture.detectChanges();
      flush();
      fixture.detectChanges();
      settleAnimations(document);
    };

    function field(label: string): { label: DOMRect; box: DOMRect; floated: boolean } {
      const found = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.filter-grid mat-form-field'))
        .find(each => each.querySelector('mat-label')?.textContent?.trim() === label);
      expect(found).withContext(`the ${label} field`).toBeTruthy();
      const floating = found!.querySelector('.mdc-floating-label')!;
      return {
        label: floating.getBoundingClientRect(),
        box: found!.querySelector('.mat-mdc-text-field-wrapper')!.getBoundingClientRect(),
        floated: floating.classList.contains('mdc-floating-label--float-above')
      };
    }

    const centre = (rect: DOMRect) => rect.top + rect.height / 2;

    it("rests an empty field's label at the centre of its box", fakeAsync(() => {
      component.expanded.set(true);
      render();

      const minAmount = field('Min Amount');
      expect(minAmount.floated).withContext('the empty Min Amount label rests').toBeFalse();
      expect(minAmount.box.height).withContext('the compact box, px').toBeCloseTo(40, 0);
      expect(Math.abs(centre(minAmount.label) - centre(minAmount.box)))
        .withContext('resting label centre off the box centre, px')
        .toBeLessThanOrEqual(2);
    }));

    it('floats a filled field\'s label onto the top edge of its box, where it already sat (pin)', fakeAsync(() => {
      component.expanded.set(true);
      render();

      const type = field('Type');
      expect(type.floated).withContext('Type reads All, so its label floats').toBeTrue();
      expect(Math.abs(centre(type.label) - type.box.top))
        .withContext('floated label centre off the box top edge, px')
        .toBeLessThanOrEqual(1);
    }));
  });

  function pinFieldFace(face = "Verdana, 'DejaVu Sans', sans-serif"): void {
    const host = fixture.nativeElement as HTMLElement;
    host.style.fontFamily = face;
    for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
      host.style.setProperty(token, face);
    }
  }

  /** Constrains the component's host so the grid inside the panel's padding is `width` px wide. */
  function layOutGrid(width: number): HTMLElement {
    const host = fixture.nativeElement as HTMLElement;
    const panel = getComputedStyle(host.querySelector('.filter-panel')!);
    host.style.width = `${width + parseFloat(panel.paddingInlineStart) + parseFloat(panel.paddingInlineEnd)}px`;
    const grid = host.querySelector<HTMLElement>('.filter-grid')!;
    expect(grid.getBoundingClientRect().width).withContext('the grid width, px').toBeCloseTo(width, 0);
    return grid;
  }

  function gridColumns(grid: HTMLElement): number {
    return getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  }

  /**
   * Lays the grid out at the narrowest width that still sets two fields side
   * by side, where each track is at its floor, and returns that width. It is
   * searched for rather than worked out from the floor, since tracks stretch
   * to fill whatever width they are given and a floor too small would pass at
   * any width computed from the right one.
   */
  function layOutNarrowestTwoColumnGrid(): number {
    const SEARCH_FROM_PX = 400;
    const SEARCH_DOWN_TO_PX = 200;
    expect(gridColumns(layOutGrid(SEARCH_FROM_PX)))
      .withContext(`columns in a ${SEARCH_FROM_PX} px grid, where the search starts`)
      .toBe(2);
    let width = SEARCH_FROM_PX;
    while (width > SEARCH_DOWN_TO_PX && gridColumns(layOutGrid(width - 1)) === 2) {
      width--;
    }
    expect(gridColumns(layOutGrid(width - 1)))
      .withContext(`columns in a ${width - 1} px grid, the widest that no longer holds two`)
      .toBe(1);
    expect(gridColumns(layOutGrid(width))).withContext(`columns in a ${width} px grid, 1 px wider`).toBe(2);
    return width;
  }

  describe("a select's label in a narrow compact field", () => {
    const FIELD_WIDTH_PX = 108;

    beforeEach(() => {
      const labels: Record<string, string> = {
        'transactions.category': 'Category',
        'settings.currency': 'Currency'
      };
      mockTranslationService.t.and.callFake((key: string) => labels[key] ?? key);
    });

    /** Renders at a pinned width and face, lets ngModel hand each select its value, then settles the label's float. */
    function render(): void {
      const host = fixture.nativeElement as HTMLElement;
      pinFieldFace();
      component.expanded.set(true);
      fixture.detectChanges();
      for (const each of Array.from(host.querySelectorAll<HTMLElement>('.filter-grid mat-form-field'))) {
        each.style.width = `${FIELD_WIDTH_PX}px`;
      }
      flush();
      fixture.detectChanges();
      settleAnimations(document);
    }

    function selectField(label: string): HTMLElement {
      const found = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.filter-grid mat-form-field'))
        .find(each => each.querySelector('mat-label')?.textContent?.trim() === label);
      expect(found).withContext(`the ${label} field`).toBeTruthy();
      expect(found!.querySelector('mat-select')).withContext(`the ${label} field holds a select`).toBeTruthy();
      return found!;
    }

    it('shows the whole of a floated label, however narrow the field', fakeAsync(() => {
      render();

      for (const label of ['Category', 'Currency']) {
        const field = selectField(label);
        const floating = field.querySelector<HTMLElement>('.mdc-floating-label')!;
        expect(field.getBoundingClientRect().width).withContext(`${label} field width, px`).toBeCloseTo(FIELD_WIDTH_PX, 0);
        expect(floating.classList.contains('mdc-floating-label--float-above'))
          .withContext(`${label} reads All, so its label floats`)
          .toBeTrue();
        expect(floating.scrollWidth).withContext(`${label} label: laid-out width, px`).toBeGreaterThan(0);
        expect(floating.scrollWidth)
          .withContext(`${label} label: width of the text, px, against the width left to draw it in`)
          .toBeLessThanOrEqual(floating.clientWidth);
      }
    }));

    it("keeps the arrow's room for a resting label (pin)", fakeAsync(() => {
      component.filters.currency = 'ZZZ';
      render();

      const field = selectField('Currency');
      expect(field.querySelector('.mdc-floating-label')!.classList.contains('mdc-floating-label--float-above'))
        .withContext('an empty select rests its label')
        .toBeFalse();
      expect(field.querySelector('.mdc-notched-outline')!.classList.contains('mdc-notched-outline--notched'))
        .withContext('a resting label leaves no notch cut in the border')
        .toBeFalse();
      expect(getComputedStyle(field.querySelector('.mdc-notched-outline__notch')!).maxWidth)
        .withContext('the notch of a resting label: max-width')
        .toBe('calc(100% - 60px)');
    }));
  });

  describe("the pickers' adapter and labels", () => {
    it('the From picker reads the root adapter and the root labels', () => {
      component.expanded.set(true);
      fixture.detectChanges();

      const from = fixture.debugElement.query(By.css('.filter-grid input.mat-datepicker-input'));
      expect(from).withContext('the From input').not.toBeNull();
      expect(from.injector.get(DateAdapter) === TestBed.inject(DateAdapter))
        .withContext("the From input's adapter is the root's")
        .toBeTrue();

      const toggles = fixture.debugElement.queryAll(By.css('.filter-grid mat-datepicker-toggle'));
      expect(toggles.length).withContext('the From and To calendar buttons').toBe(2);
      toggles.forEach((toggle, index) =>
        expect(toggle.injector.get(MatDatepickerIntl) === TestBed.inject(MatDatepickerIntl))
          .withContext(`the ${index === 0 ? 'From' : 'To'} calendar button's labels are the root's`)
          .toBeTrue()
      );
    });
  });

  describe('the From and To calendar buttons (real template)', () => {
    const pinned = {
      en: ['Open calendar: From', 'Open calendar: To'],
      ja: ['カレンダーを開く：開始', 'カレンダーを開く：終了'],
      tc: ['開啟日曆：從', '開啟日曆：至'],
    } as const;

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names each calendar button for its own date field, in ${l}`, () => {
        const t = catalogTranslator(l);
        mockTranslationService.t.and.callFake(catalogTranslator(l));
        locale.set(l);
        TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
        component.expanded.set(true);
        fixture.detectChanges();

        const toggles = Array.from(
          (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.filter-grid mat-datepicker-toggle button')
        );
        expect(toggles.length).withContext('the From and To calendar buttons').toBe(2);
        const names = toggles.map(toggle => accessibleName(toggle));
        toggles.forEach((toggle, i) => {
          const label = toggle.closest('mat-form-field')!.querySelector('mat-label')!.textContent!.trim();
          expect(label).withContext(`field ${i}'s label`).toBe(t(['transactions.from', 'transactions.to'][i]));
          expect(names[i]).withContext(`"${names[i]}" names its field, "${label}"`).toContain(label);
          expect(names[i]).withContext(`"${names[i]}" says it opens the calendar`).toContain(t('datepicker.openCalendar'));
        });
        expect(names[0]).withContext('the two names, apart').not.toBe(names[1]);
        expect(names).withContext('pinned').toEqual([...pinned[l]]);
        const strict = catalogTranslator(l, { strict: true });
        expect(names)
          .withContext("the one slotted name, filled with each field's label")
          .toEqual(
            ['transactions.from', 'transactions.to'].map(field => strict('datepicker.openCalendarFor', { field: strict(field) }))
          );
      });
    }
  });

  describe('a filter date beside its calendar button', () => {
    /**
     * The panel's inner widths near what three panes leave it, rather than each measured: 312 px
     * read on a 375 px phone, 257 px with that phone's chrome taken from a 320 px one, and 702 px a
     * little over the 696 px a 1024 px pane leaves beside its sidebar. Fixed tracks, six to a row at
     * that pane, once left a date 86 px wide 40 px of its input, and a phone's two cut one by 2 px.
     */
    const GRID_WIDTHS_PX = [702, 312, 257] as const;

    const RENDERINGS: readonly { name: string; language: SupportedLocale; format: string; shown: string }[] = [
      { name: 'auto in English', language: 'en', format: DATE_FORMAT_AUTO, shown: '10/12/2026' },
      { name: 'auto in Japanese', language: 'ja', format: DATE_FORMAT_AUTO, shown: '2026/10/12' },
      { name: 'MM/DD/YYYY', language: 'en', format: 'MM/DD/YYYY', shown: '10/12/2026' },
      { name: 'DD/MM/YYYY', language: 'en', format: 'DD/MM/YYYY', shown: '12/10/2026' },
      { name: 'YYYY-MM-DD', language: 'en', format: 'YYYY-MM-DD', shown: '2026-10-12' }
    ];

    const host = () => fixture.nativeElement as HTMLElement;

    /** Opens the panel on 12 October 2026 to 12 October 2026, then lets ngModel hand each date input its value. */
    function render(): void {
      host().style.display = 'block';
      pinFieldFace();
      const filters: TransactionFilters = { startDate: new Date(2026, 9, 12), endDate: new Date(2026, 9, 12) };
      component.presetFilters = filters;
      component.ngOnChanges({ presetFilters: new SimpleChange(undefined, filters, false) });
      component.expanded.set(true);
      fixture.detectChanges();
      flush();
      fixture.detectChanges();
      settleAnimations(document);
    }

    /**
     * Turns the reader to a rendering's language and format, and lets the date
     * inputs follow. The pickers built the adapter inside the Angular zone, so
     * its effect is flushed there, by fixture.detectChanges().
     */
    function readAs(rendering: (typeof RENDERINGS)[number]): void {
      locale.set(rendering.language);
      dateFormat.set(rendering.format);
      fixture.detectChanges();
    }

    function dateInputs(): HTMLInputElement[] {
      const inputs = Array.from(host().querySelectorAll<HTMLInputElement>('.filter-grid input.mat-datepicker-input'));
      expect(inputs.length).withContext('the From and To inputs').toBe(2);
      return inputs;
    }

    function wrapperOf(element: Element): HTMLElement {
      return element.closest('mat-form-field')!.querySelector<HTMLElement>('.mat-mdc-text-field-wrapper')!;
    }

    /** What a date field needs, read off the page: its start padding, its calendar button and ten digits of the input's own font. */
    function dateFieldNeedPx(input: HTMLInputElement): number {
      const start = parseFloat(getComputedStyle(wrapperOf(input)).paddingInlineStart);
      const button = input.closest('mat-form-field')!.querySelector('.mat-mdc-form-field-icon-suffix')!.getBoundingClientRect().width;
      expect(start + button).withContext('start padding and calendar button, px').toBeCloseTo(56, 0);
      const probe = document.createElement('span');
      probe.style.cssText = 'position: absolute; visibility: hidden; width: 10ch';
      input.parentElement!.appendChild(probe);
      const tenDigits = probe.getBoundingClientRect().width;
      probe.remove();
      expect(tenDigits).withContext("ten digits of the input's font, px").toBeGreaterThan(0);
      return start + button + tenDigits;
    }

    it('sets the tracks in one rule that no media query overrides', () => {
      const unconditional: string[] = [];
      const underMedia: string[] = [];
      for (const { media, rule } of styleRules()) {
        if (!/\.filter-grid(?![\w-])/.test(rule.selectorText) || !rule.style.gridTemplateColumns) continue;
        if (media === null) {
          unconditional.push(rule.style.gridTemplateColumns);
        } else {
          underMedia.push(`@media ${media} { ${rule.style.gridTemplateColumns} }`);
        }
      }

      expect(underMedia)
        .withContext('.filter-grid tracks set under a media query, which reads the viewport, not the grid')
        .toEqual([]);
      expect(unconditional)
        .withContext('.filter-grid tracks set outside any media query')
        .toEqual([jasmine.stringMatching(/^repeat\(auto-fit, minmax\(min\(100%, .+\), 1fr\)\)$/)]);
    });

    it('shows From in Japanese once the reader turns to it, without a reload', fakeAsync(() => {
      render();
      const [from] = dateInputs();
      expect(from.value).withContext('in English').toBe('10/12/2026');

      locale.set('ja');
      fixture.detectChanges();

      expect(from.value).withContext('in Japanese').toBe('2026/10/12');
    }));

    it('shows From in the date format the reader chose', fakeAsync(() => {
      render();

      dateFormat.set('DD/MM/YYYY');
      fixture.detectChanges();

      expect(dateInputs()[0].value).toBe('12/10/2026');
    }));

    it("reads a date typed into From in the order the reader's format names its fields", fakeAsync(() => {
      render();
      dateFormat.set('DD/MM/YYYY');
      fixture.detectChanges();
      const emitted = spyOn(component.filtersChanged, 'emit');
      const [from] = dateInputs();

      from.value = '19/08/2026';
      from.dispatchEvent(new Event('input'));
      from.dispatchEvent(new Event('change'));

      expect(emitted).withContext('filters emitted').toHaveBeenCalledTimes(1);
      expect(emitted.calls.mostRecent().args[0]?.startDate).withContext('the start date').toEqual(new Date(2026, 7, 19));
    }));

    describe('text that is no date', () => {
      const describedBy = (input: HTMLInputElement): string =>
        (input.getAttribute('aria-describedby') ?? '')
          .split(/\s+/)
          .filter(Boolean)
          .map(id => document.getElementById(id)?.textContent?.trim() ?? '')
          .join(' ')
          .trim();
      const type = (input: HTMLInputElement, text: string, leave = true): void => {
        input.value = text;
        input.dispatchEvent(new Event('input'));
        if (leave) input.dispatchEvent(new Event('blur'));
        fixture.detectChanges();
        tick();
        fixture.detectChanges();
      };
      const reason = () => TestBed.inject(TranslationService).t('datepicker.dateInvalid');

      it('describes From by why it is refused, once the reader leaves the field', fakeAsync(() => {
        render();
        const [from] = dateInputs();
        expect(describedBy(from)).withContext('a date that reads').toBe('');

        type(from, 'next tuesday');

        expect(describedBy(from)).toBe(reason());
      }));

      it('describes To the same way, by a text of its own', fakeAsync(() => {
        render();
        const [from, to] = dateInputs();

        type(to, '31/31/2026');

        expect(describedBy(to)).toBe(reason());
        expect(describedBy(from)).withContext('From is not what was refused').toBe('');
        expect(to.getAttribute('aria-describedby')).not.toBe(from.getAttribute('aria-describedby'));
      }));

      it("describes each panel's From and To by that panel's own texts, with two on the page", fakeAsync(() => {
        const errorIds = (): string[] => {
          render();
          const texts = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.date-error'));
          expect(texts.length).withContext("From's text and To's").toBe(2);
          return dateInputs().map((input, at) => {
            expect(input.getAttribute('aria-describedby')?.split(/\s+/)).withContext('described by its own text').toContain(texts[at].id);
            return texts[at].id;
          });
        };

        const one = errorIds();
        fixture = TestBed.createComponent(TransactionFiltersComponent);
        component = fixture.componentInstance;
        const other = errorIds();

        expect(new Set([...one, ...other]).size).withContext(`four ids: ${[...one, ...other].join(', ')}`).toBe(4);
      }));

      it('says nothing while the reader is still typing, as the outline does not show yet', fakeAsync(() => {
        render();
        const [from] = dateInputs();
        from.dispatchEvent(new Event('focus'));

        type(from, '1', false);

        expect(describedBy(from)).toBe('');
      }));

      it('takes the reason away once the text is a date again', fakeAsync(() => {
        render();
        const [from] = dateInputs();
        type(from, 'next tuesday');
        expect(describedBy(from)).withContext('precondition').toBe(reason());

        type(from, '10/13/2026');

        expect(describedBy(from)).toBe('');
      }));

      it("a language switch drops From's outline and its described reason", fakeAsync(() => {
        render();
        const [from] = dateInputs();
        const field = from.closest('mat-form-field')!;
        type(from, 'next tuesday');
        expect(field.classList).withContext('precondition: marked as refused').toContain('mat-form-field-invalid');
        expect(describedBy(from)).withContext('precondition: described by why').toBe(reason());

        locale.set('ja');
        fixture.detectChanges();
        expect(describedBy(from)).withContext('the reason never re-said in the new language').toBe('');
        tick();
        fixture.detectChanges();

        expect(from.value).withContext('the text, cleared as From is written again in Japanese').toBe('');
        expect(field.classList).withContext('no longer marked as refused').not.toContain('mat-form-field-invalid');
        expect(describedBy(from)).withContext('no reason left to say').toBe('');
      }));

      describe('on every entry, not the first alone', () => {
        /** Opens the panel in a language, the catalog's own words for the reason. */
        function renderIn(l: SupportedLocale): void {
          mockTranslationService.t.and.callFake(catalogTranslator(l));
          locale.set(l);
          TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
          render();
        }

        /** The reader comes back to a field, by Tab or a click, and has typed nothing yet. */
        function comeBackTo(input: HTMLInputElement): void {
          input.dispatchEvent(new Event('focus'));
          fixture.detectChanges();
          tick();
          fixture.detectChanges();
        }

        const refusedIn = (l: SupportedLocale) => catalogTranslator(l, { strict: true })('datepicker.dateInvalid');
        const marked = (input: HTMLInputElement) =>
          input.closest('mat-form-field')!.classList.contains('mat-form-field-invalid');

        for (const l of ['en', 'ja', 'tc'] as const) {
          for (const [which, index] of [['From', 0], ['To', 1]] as const) {
            it(`${which}, refused once and left: a new keystroke says nothing and marks nothing, and leaving again says why, in ${l}`, fakeAsync(() => {
              renderIn(l);
              const input = dateInputs()[index];
              type(input, 'next tuesday');
              expect(describedBy(input)).withContext('precondition: refused at the first blur').toBe(refusedIn(l));
              expect(input.getAttribute('aria-invalid')).withContext('precondition: aria-invalid').toBe('true');

              type(input, '1', false);

              expect(describedBy(input)).withContext('the description at the keystroke').toBe('');
              expect(input.getAttribute('aria-invalid')).withContext('aria-invalid at the keystroke').toBe('false');
              expect(marked(input)).withContext('the outline marked at the keystroke').toBeFalse();

              type(input, '1x', false);

              expect(describedBy(input)).withContext('the description at the next keystroke').toBe('');
              expect(input.getAttribute('aria-invalid')).withContext('aria-invalid at the next keystroke').toBe('false');

              input.dispatchEvent(new Event('blur'));
              fixture.detectChanges();

              expect(describedBy(input)).withContext('the description on the second blur itself').toBe(refusedIn(l));
              expect(input.getAttribute('aria-invalid')).withContext('aria-invalid on the second blur').toBe('true');
              expect(marked(input)).withContext('the outline marked on the second blur').toBeTrue();
            }));

            it(`${which}, come back to while it still holds the refused text: keeps the reason and the outline before any key, in ${l}`, fakeAsync(() => {
              renderIn(l);
              const input = dateInputs()[index];
              type(input, 'next tuesday');

              comeBackTo(input);

              expect(describedBy(input)).toBe(refusedIn(l));
              expect(input.getAttribute('aria-invalid')).withContext('aria-invalid').toBe('true');
              expect(marked(input)).withContext('the outline marked').toBeTrue();
            }));

            it(`${which}, refused: a day picked from the calendar takes the reason and the outline away, in ${l}`, fakeAsync(() => {
              renderIn(l);
              const input = dateInputs()[index];
              const other = dateInputs()[1 - index];
              type(input, 'next tuesday');
              expect(describedBy(input)).withContext('precondition').toBe(refusedIn(l));

              (index === 0 ? component.startPicker : component.endPicker).select(new Date(2026, 9, 20));
              fixture.detectChanges();
              tick();
              fixture.detectChanges();

              expect(input.value).withContext('the picked day, written in').not.toBe('next tuesday');
              expect(describedBy(input)).toBe('');
              expect(input.getAttribute('aria-invalid')).withContext('aria-invalid').toBe('false');
              expect(marked(input)).withContext('the outline marked').toBeFalse();
              expect(describedBy(other)).withContext('the other field').toBe('');
            }));
          }
        }

        it('a day picked while refused text is still being typed leaves nothing held back for the next entry', fakeAsync(() => {
          renderIn('en');
          const [from] = dateInputs();
          type(from, 'next tuesday');
          type(from, 'next', false);

          component.startPicker.select(new Date(2026, 9, 20));
          fixture.detectChanges();
          tick();
          fixture.detectChanges();
          expect(describedBy(from)).withContext('after the pick').toBe('');

          from.dispatchEvent(new Event('blur'));
          fixture.detectChanges();
          expect(describedBy(from)).withContext('left holding the picked day').toBe('');

          type(from, 'soon');
          expect(describedBy(from)).withContext('refused text typed and left after the pick').toBe(refusedIn('en'));
        }));

        it("a language switch while From's refused text is being typed again leaves no reason and none held back", fakeAsync(() => {
          renderIn('en');
          const [from] = dateInputs();
          type(from, 'next tuesday');
          type(from, 'next', false);

          mockTranslationService.t.and.callFake(catalogTranslator('ja'));
          locale.set('ja');
          fixture.detectChanges();
          tick();
          fixture.detectChanges();

          expect(from.value).withContext('the text, cleared as From is written again in Japanese').toBe('');
          expect(describedBy(from)).withContext('after the switch').toBe('');
          expect(marked(from)).withContext('the outline marked after the switch').toBeFalse();

          from.dispatchEvent(new Event('blur'));
          fixture.detectChanges();
          expect(describedBy(from)).withContext('left empty').toBe('');

          type(from, 'あした');
          expect(describedBy(from)).withContext('refused text typed and left in Japanese').toBe(refusedIn('ja'));
        }));
      });

      it('keeps the reason off the screen and in the accessibility tree', fakeAsync(() => {
        render();
        const [from] = dateInputs();
        type(from, 'next tuesday');
        const text = document.getElementById(from.getAttribute('aria-describedby')!.split(/\s+/)[0])!;
        const style = getComputedStyle(text);

        expect(style.display).not.toBe('none');
        expect(style.visibility).toBe('visible');
        expect(text.getBoundingClientRect().width).toBeLessThanOrEqual(1);
        expect(text.getAttribute('aria-live')).toBe('polite');
      }));
    });

    it('shows the whole of a ten-character date beside its calendar button in every rendering, at a 1024 px pane and on both phones', fakeAsync(() => {
      render();

      for (const rendering of RENDERINGS) {
        readAs(rendering);
        for (const width of GRID_WIDTHS_PX) {
          layOutGrid(width);
          dateInputs().forEach((input, index) => {
            const which = `${index === 0 ? 'From' : 'To'}, ${rendering.name}, in a ${width} px grid`;
            expect(input.value).withContext(`${which}: the date shown`).toBe(rendering.shown);
            expect(input.clientWidth).withContext(`${which}: the input's laid-out width, px`).toBeGreaterThan(0);
            expect(input.scrollWidth)
              .withContext(`${which}: width of the date, px, against the input's`)
              .toBeLessThanOrEqual(input.clientWidth);
          });
        }
      }
    }));

    it("gives a date field's end padding to its date, as Material does beside an icon suffix", fakeAsync(() => {
      render();
      layOutGrid(GRID_WIDTHS_PX[0]);

      for (const input of dateInputs()) {
        const wrapper = getComputedStyle(wrapperOf(input));
        expect(wrapper.paddingInlineStart).withContext('a date field: start padding').toBe('12px');
        expect(wrapper.paddingInlineEnd).withContext('a date field: end padding, beside the calendar button').toBe('0px');
      }
    }));

    it('keeps the end padding of a compact field with no calendar button (pin)', fakeAsync(() => {
      render();
      layOutGrid(GRID_WIDTHS_PX[0]);

      const minAmount = Array.from(host().querySelectorAll('.filter-grid mat-form-field'))
        .find(each => each.querySelector('mat-label')?.textContent?.trim() === 'Min Amount');
      expect(minAmount).withContext('the Min Amount field').toBeTruthy();
      expect(minAmount!.querySelector('.mat-mdc-form-field-icon-suffix')).withContext('Min Amount has no suffix').toBeNull();
      const wrapper = getComputedStyle(wrapperOf(minAmount!));
      expect(wrapper.paddingInlineStart).withContext('Min Amount: start padding').toBe('12px');
      expect(wrapper.paddingInlineEnd).withContext('Min Amount: end padding').toBe('12px');
    }));

    it('lays a 702 px grid out in more than one column, no field narrower than a date needs (pin)', fakeAsync(() => {
      render();
      const grid = layOutGrid(GRID_WIDTHS_PX[0]);

      expect(gridColumns(grid)).withContext('columns in a 702 px grid').toBeGreaterThan(1);

      const need = dateFieldNeedPx(dateInputs()[0]);
      for (const field of Array.from(grid.querySelectorAll('mat-form-field'))) {
        const label = field.querySelector('mat-label')?.textContent?.trim();
        expect(field.getBoundingClientRect().width)
          .withContext(`${label} field width, px, against what a date needs`)
          .toBeGreaterThanOrEqual(need - 0.5);
      }
    }));

    it('shows the whole of a date in every rendering in the narrowest grid that holds two columns (pin)', fakeAsync(() => {
      render();
      const width = layOutNarrowestTwoColumnGrid();

      const need = dateFieldNeedPx(dateInputs()[0]);
      for (const rendering of RENDERINGS) {
        readAs(rendering);
        dateInputs().forEach((input, index) => {
          const which = `${index === 0 ? 'From' : 'To'}, ${rendering.name}, in a ${width} px grid`;
          expect(input.value).withContext(`${which}: the date shown`).toBe(rendering.shown);
          expect(input.clientWidth).withContext(`${which}: the input's laid-out width, px`).toBeGreaterThan(0);
          expect(input.scrollWidth)
            .withContext(`${which}: width of the date, px, against the input's`)
            .toBeLessThanOrEqual(input.clientWidth);
          expect(input.closest('mat-form-field')!.getBoundingClientRect().width)
            .withContext(`${which}: field width, px, against what a date needs`)
            .toBeGreaterThanOrEqual(need - 0.5);
        });
      }
    }));
  });

  describe("the Tags field's hint", () => {
    const GRID_WIDTHS_PX = [312, 944] as const;
    const host = () => fixture.nativeElement as HTMLElement;

    /** Opens the panel in a language, with the face pinned, and returns the Tags input. */
    function render(l: SupportedLocale): HTMLInputElement {
      mockTranslationService.t.and.callFake(catalogTranslator(l));
      locale.set(l);
      TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
      host().style.display = 'block';
      pinFieldFace();
      component.expanded.set(true);
      fixture.detectChanges();
      flush();
      fixture.detectChanges();
      settleAnimations(document);
      const input = host().querySelector<HTMLInputElement>('.tags-field input.mat-mdc-chip-input');
      expect(input).withContext('the Tags input').not.toBeNull();
      return input!;
    }

    /** Where the hint is drawn, px: the input's content box, as far as its field's infix reaches. */
    const roomPx = (input: HTMLInputElement) => contentWidthPx(input, input.closest('.mat-mdc-form-field-infix')!);

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`fits its input on a 375 px phone, in a 1280 px pane and in the narrowest two-column grid, in ${l}`, fakeAsync(() => {
        const input = render(l);
        expect(input.placeholder)
          .withContext("the hint, in the catalog's words")
          .toBe(catalogTranslator(l, { strict: true })('transactions.tagsPlaceholderShort'));
        const hint = placeholderWidthPx(input);
        expect(hint).withContext('the hint, px').toBeGreaterThan(0);

        for (const width of [...GRID_WIDTHS_PX, layOutNarrowestTwoColumnGrid()]) {
          layOutGrid(width);
          const room = roomPx(input);
          expect(room).withContext(`in a ${width} px grid: the room, px`).toBeGreaterThan(0);
          expect(hint)
            .withContext(`in a ${width} px grid: "${input.placeholder}", px, against its room`)
            .toBeLessThanOrEqual(room);
        }
      }));
    }
  });

  describe("the Tags field's words under it, which say what the tag filter keeps (real template)", () => {
    const host = () => fixture.nativeElement as HTMLElement;

    /** Opens the panel in a language, with the face pinned, and returns the Tags field. */
    function render(l: SupportedLocale): HTMLElement {
      mockTranslationService.t.and.callFake(catalogTranslator(l));
      locale.set(l);
      TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
      host().style.display = 'block';
      pinFieldFace();
      component.expanded.set(true);
      fixture.detectChanges();
      flush();
      fixture.detectChanges();
      settleAnimations(document);
      const field = host().querySelector<HTMLElement>('mat-form-field.tags-field');
      expect(field).withContext('the Tags field').not.toBeNull();
      return field!;
    }

    it('shows them under the field and describes its input by them, with nothing left to hover for', fakeAsync(() => {
      const field = render('en');
      const input = field.querySelector<HTMLInputElement>('input.mat-mdc-chip-input');
      const words = catalogTranslator('en', { strict: true })('transactions.tagFilterHint');
      expect(field.querySelector('mat-hint')?.textContent?.trim())
        .withContext('the words shown under the field')
        .toBe(words);
      expect(input ? accessibleDescription(input) : null)
        .withContext('what a screen reader hears after the name, on a Tab into the input alone')
        .toBe(words);
      expect(fixture.debugElement.queryAll(By.directive(MatTooltip)).length)
        .withContext('a tooltip on the field, which neither a Tab into the input nor a touch shows')
        .toBe(0);
    }));

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`keeps every line of them inside the field on a 375 px phone, in a 1280 px pane and in the narrowest two-column grid, in ${l}`, fakeAsync(() => {
        const field = render(l);
        const hint = field.querySelector<HTMLElement>('mat-hint');
        expect(hint).withContext('the words under the Tags field').not.toBeNull();
        if (!hint) return;
        expect(hint.textContent?.trim())
          .withContext("the catalog's words")
          .toBe(catalogTranslator(l, { strict: true })('transactions.tagFilterHint'));

        for (const width of [312, 944, layOutNarrowestTwoColumnGrid()]) {
          layOutGrid(width);
          const box = hint.getBoundingClientRect();
          expect(box.height).withContext(`in a ${width} px grid: the words' height, px`).toBeGreaterThan(0);
          expect(hint.scrollWidth)
            .withContext(`in a ${width} px grid: the words, px, against their box`)
            .toBeLessThanOrEqual(hint.clientWidth);
          expect(box.bottom)
            .withContext(`in a ${width} px grid: the words' last line, px, against the field's bottom`)
            .toBeLessThanOrEqual(field.getBoundingClientRect().bottom + 0.5);
          expect(box.right)
            .withContext(`in a ${width} px grid: the words' end, px, against the field's end`)
            .toBeLessThanOrEqual(field.getBoundingClientRect().right + 0.5);
        }
      }));
    }
  });

  describe("the fields that share a row with the Tags field's words, each outline its own height (real template)", () => {
    const host = () => fixture.nativeElement as HTMLElement;

    /**
     * The grid a 1024 px pane leaves (1024 less the docked 256 px sidebar, an
     * 8 px scrollbar, the page's two 24 px gutters and the panel's two 12 px),
     * where Goal and Tags are the last row's only two fields of four tracks,
     * and a 1280 px pane's, where they end a row of five.
     */
    const GRID_WIDTHS_PX = [688, 944] as const;

    /** Opens the panel in a language with a goal to offer, so the Goal field shows beside Tags, the face pinned. */
    function render(l: SupportedLocale): void {
      mockGoalService.activeGoals.set([goal('g1')]);
      mockTranslationService.t.and.callFake(catalogTranslator(l));
      locale.set(l);
      TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
      host().style.display = 'block';
      pinFieldFace();
      component.expanded.set(true);
      fixture.detectChanges();
      flush();
      fixture.detectChanges();
      settleAnimations(document);
    }

    const centre = (rect: DOMRect) => rect.top + rect.height / 2;

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`keeps every field's outline 40 px tall and the Goal field's value at its centre beside the Tags field's words, in a 688 px grid, a 944 px grid and the narrowest two-column grid, in ${l}`, fakeAsync(() => {
        render(l);
        const words = catalogTranslator(l, { strict: true });
        const fields = Array.from(host().querySelectorAll<HTMLElement>('.filter-grid mat-form-field'));
        const tags = host().querySelector<HTMLElement>('mat-form-field.tags-field');
        const goalField = fields.find(each => each.querySelector('mat-label')?.textContent?.trim() === words('transactions.goalFilter'));
        expect(tags).withContext('the Tags field').not.toBeNull();
        expect(goalField).withContext('the Goal field, shown for an account with a goal').toBeTruthy();
        if (!tags || !goalField) return;
        const hint = tags.querySelector<HTMLElement>('mat-hint');
        const input = tags.querySelector<HTMLInputElement>('input.mat-mdc-chip-input');

        for (const width of [...GRID_WIDTHS_PX, layOutNarrowestTwoColumnGrid()]) {
          layOutGrid(width);
          const tagsBox = tags.getBoundingClientRect();
          expect(goalField.getBoundingClientRect().top)
            .withContext(`in a ${width} px grid: the Goal field's top, px, against the Tags field's, on its row`)
            .toBeCloseTo(tagsBox.top, 0);
          expect(tagsBox.height)
            .withContext(`in a ${width} px grid: the Tags field with its words under it, px, taller than a 40 px field`)
            .toBeGreaterThan(41);
          expect(hint?.textContent?.trim())
            .withContext(`in a ${width} px grid: the words still shown under the Tags field`)
            .toBe(words('transactions.tagFilterHint'));
          expect(hint!.getBoundingClientRect().bottom)
            .withContext(`in a ${width} px grid: the words' last line, px, against the Tags field's bottom`)
            .toBeLessThanOrEqual(tagsBox.bottom + 0.5);
          expect(input ? accessibleDescription(input) : null)
            .withContext(`in a ${width} px grid: what the Tags input is described by`)
            .toBe(words('transactions.tagFilterHint'));

          for (const field of fields) {
            const name = field.querySelector('mat-label')?.textContent?.trim();
            const wrapper = field.querySelector<HTMLElement>('.mat-mdc-text-field-wrapper')!.getBoundingClientRect();
            const outline = field.querySelector<HTMLElement>('.mdc-notched-outline')!.getBoundingClientRect();
            expect(wrapper.height)
              .withContext(`in a ${width} px grid: ${name}'s box, px, whatever its row's tallest field holds`)
              .toBeCloseTo(40, 0);
            expect(outline.height)
              .withContext(`in a ${width} px grid: ${name}'s outline, px`)
              .toBeCloseTo(40, 0);
          }

          const box = goalField.querySelector<HTMLElement>('.mat-mdc-text-field-wrapper')!.getBoundingClientRect();
          const value = goalField.querySelector<HTMLElement>('.mat-mdc-select-value')!.getBoundingClientRect();
          expect(Math.abs(centre(value) - centre(box)))
            .withContext(`in a ${width} px grid: the Goal field's value centre off its box's centre, px`)
            .toBeLessThanOrEqual(2);
        }
      }));
    }
  });

  describe('the Tags input, which stands after its chip grid (real template)', () => {
    const ENTER_KEY = 13;
    const COMMA_KEY = 188;
    const BACKSPACE_KEY = 8;

    const host = () => fixture.nativeElement as HTMLElement;
    const tagsField = () => host().querySelector<HTMLElement>('mat-form-field.tags-field')!;
    const tagsInput = () => tagsField().querySelector<HTMLInputElement>('input.mat-mdc-chip-input')!;
    const chips = () => Array.from(tagsField().querySelectorAll<HTMLElement>('mat-chip-row'));

    /** Opens the panel in a language with these tags filtered by, the face pinned. */
    function render(tags: string[], l: SupportedLocale = 'en', face?: string): void {
      mockGoalService.activeGoals.set([goal('g1')]);
      mockTranslationService.t.and.callFake(catalogTranslator(l));
      locale.set(l);
      TestBed.inject(TranslationService).translationsVersion.update(version => version + 1);
      host().style.display = 'block';
      pinFieldFace(face);
      if (tags.length > 0) component.filters.tags = tags;
      component.expanded.set(true);
      fixture.detectChanges();
      flush();
      fixture.detectChanges();
      settleAnimations(document);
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

    it("holds nothing in the grid but its rows, so axe's children rule passes with a tag filtered by", async () => {
      fakeAsync(() => render(['travel', 'reimbursable']))();

      const grid = tagsField().querySelector<HTMLElement>('mat-chip-grid')!;
      expect(grid.querySelector('input')).withContext('an input inside the grid').toBeNull();
      expect(tagsInput().closest('mat-form-field')).withContext("the input's form field").toBe(tagsField());
      expect(await childrenViolations()).toEqual([]);
    });

    it("passes axe's children rule with text typed and no tag yet, the grid empty", async () => {
      fakeAsync(() => render([]))();
      const input = tagsInput();
      input.value = 'tra';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(await childrenViolations()).toEqual([]);
    });

    it('adds a tag on Enter and on a comma, and empties the input each time', fakeAsync(() => {
      render([]);
      const emitted = spyOn(component.filtersChanged, 'emit');

      typeTag('Travel', ENTER_KEY);
      expect(component.filters.tags).withContext('after Enter').toEqual(['travel']);
      expect(tagsInput().value).withContext('the input after Enter').toBe('');

      typeTag('reimbursable', COMMA_KEY);
      expect(component.filters.tags).withContext('after a comma').toEqual(['travel', 'reimbursable']);
      expect(tagsInput().value).withContext('the input after a comma').toBe('');
      expect(chips().length).withContext('chips shown').toBe(2);
      expect(emitted).withContext('filters emitted, once a tag').toHaveBeenCalledTimes(2);
    }));

    it("removes a tag by its chip's remove", fakeAsync(() => {
      render(['travel', 'reimbursable']);

      chips()[0].querySelector<HTMLButtonElement>('button[matChipRemove]')!.click();
      fixture.detectChanges();

      expect(component.filters.tags).toEqual(['reimbursable']);
      expect(chips().length).withContext('chips shown').toBe(1);
    }));

    it('Backspace in the empty input moves focus to the last chip', fakeAsync(() => {
      render(['travel', 'reimbursable']);
      const input = tagsInput();
      input.focus();

      keydown(input, BACKSPACE_KEY);

      expect(chips()[1].contains(document.activeElement)).withContext('focus inside the last chip').toBeTrue();
      expect(component.filters.tags).withContext('nothing removed by the key').toEqual(['travel', 'reimbursable']);
    }));

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`the field's label still points at the input and its words under it still describe it, with a tag, in ${l}`, fakeAsync(() => {
        render(['travel'], l);
        const words = catalogTranslator(l, { strict: true });
        const input = tagsInput();
        const label = tagsField().querySelector<HTMLLabelElement>('label')!;

        expect(input.id).withContext("the input's id").not.toBe('');
        expect(label.htmlFor).withContext("the label's for").toBe(input.id);
        expect(accessibleName(input)).withContext('what the input is named by').toBe(words('transactions.tags'));
        expect(accessibleDescription(input))
          .withContext('what the input is described by')
          .toBe(words('transactions.tagFilterHint'));
      }));
    }

    it('a click on the field focuses the input while there is no tag', fakeAsync(() => {
      render([]);

      tagsField().querySelector<HTMLElement>('.mat-mdc-text-field-wrapper')!.click();
      flush();
      fixture.detectChanges();

      expect(document.activeElement).toBe(tagsInput());
    }));

    it('a click on the field focuses a chip once there are tags, as the chip grid rules', fakeAsync(() => {
      render(['travel', 'reimbursable']);

      tagsField().querySelector<HTMLElement>('.mat-mdc-text-field-wrapper')!.click();
      flush();
      fixture.detectChanges();

      expect(chips()[0].contains(document.activeElement)).withContext('focus inside the first chip').toBeTrue();
    }));

    /**
     * The grids a 1024 px and a 1280 px pane leave, where a track is too narrow
     * for a chip and the input's 150 px side by side, so the input takes the
     * line under the chip, as it did inside the grid.
     */
    const NARROW_TRACK_GRIDS_PX = [688, 944] as const;

    /**
     * The grid a 375 px phone leaves. A track's floor is 56 px and ten of the
     * face's zeros, so the face decides how many columns stand in it: Verdana's
     * zero sets one column, with room for a chip and the input on one line,
     * and Arial's narrower zero sets two, each too narrow for both.
     */
    const PHONE_GRID_PX = 312;

    /**
     * The faces a width-sensitive case runs itself under, since no lane pins
     * one: a wide face, a narrow one and the Linux runner's. On a machine
     * without one of them that face's case is pending, not run in the generic
     * face under its name.
     */
    const FACES = ['Verdana', 'Arial', "'DejaVu Sans'"] as const;

    const INPUT_LINE_PX = 24;
    const FIELD_PADDING_PX = 16;

    /**
     * The line a chip takes, px: its own height and the margins Material sets
     * over and under it. It is read off the chip rather than written down, so
     * a Material release that moves those margins moves what is expected with
     * it; the 22.2 one made the line 48 px where it had been 40.
     */
    function chipLinePx(): number {
      const chip = chips()[0];
      const margins = getComputedStyle(chip);
      const line = chip.getBoundingClientRect().height + parseFloat(margins.marginTop) + parseFloat(margins.marginBottom);
      expect(line).withContext("a chip's line, px: taller than the chip").toBeGreaterThan(chip.getBoundingClientRect().height);
      return line;
    }

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`with a tag, keeps the Tags outline at a chip line and an input line, the input inside the field and every other outline 40 px, in a 688 px grid, a 944 px grid and the narrowest two-column grid, in ${l}`, fakeAsync(() => {
        render(['travel'], l);
        const fields = Array.from(host().querySelectorAll<HTMLElement>('.filter-grid mat-form-field'));
        const tags = tagsField();
        const input = tagsInput();

        for (const width of [...NARROW_TRACK_GRIDS_PX, layOutNarrowestTwoColumnGrid()]) {
          layOutGrid(width);
          const chip = chips()[0].getBoundingClientRect();
          const infix = tags.querySelector<HTMLElement>('.mat-mdc-form-field-infix')!.getBoundingClientRect();
          const box = input.getBoundingClientRect();
          expect(tags.querySelector<HTMLElement>('.mdc-notched-outline')!.getBoundingClientRect().height)
            .withContext(`in a ${width} px grid: the Tags outline, px`)
            .toBeCloseTo(chipLinePx() + INPUT_LINE_PX + FIELD_PADDING_PX, 0);
          expect(chip.left).withContext(`in a ${width} px grid: the chip's start, px, at the field's`).toBeCloseTo(infix.left, 0);
          expect(box.top).withContext(`in a ${width} px grid: the input's top, px, under the chip`).toBeGreaterThanOrEqual(chip.bottom);
          expect(box.left).withContext(`in a ${width} px grid: the input's start, px, at the field's`).toBeCloseTo(infix.left, 0);
          expect(box.right)
            .withContext(`in a ${width} px grid: the input's end, px, against the field's`)
            .toBeLessThanOrEqual(infix.right + 0.5);

          for (const field of fields.filter(each => each !== tags)) {
            const name = field.querySelector('mat-label')?.textContent?.trim();
            expect(field.querySelector<HTMLElement>('.mdc-notched-outline')!.getBoundingClientRect().height)
              .withContext(`in a ${width} px grid: ${name}'s outline, px`)
              .toBeCloseTo(40, 0);
          }
        }
      }));
    }

    for (const face of FACES) {
      it(`with a tag, keeps the input on the chip line where the field has the room for both and under the chip where it has not, on a 375 px phone and in the widest one-column grid, in ${face}`, fakeAsync(() => {
        if (!faceInstalled(face)) pending(`${face} is not installed on this machine`);
        render(['travel'], 'en', `${face}, sans-serif`);
        const tags = tagsField();
        const widestOneColumnPx = layOutNarrowestTwoColumnGrid() - 1;

        for (const width of [PHONE_GRID_PX, widestOneColumnPx]) {
          const grid = layOutGrid(width);
          const infixNode = tags.querySelector<HTMLElement>('.mat-mdc-form-field-infix')!;
          const infix = infixNode.getBoundingClientRect();
          const chip = chips()[0].getBoundingClientRect();
          const box = tagsInput().getBoundingClientRect();
          const outline = tags.querySelector<HTMLElement>('.mdc-notched-outline')!.getBoundingClientRect().height;
          const gap = parseFloat(getComputedStyle(infixNode).columnGap);
          const basis = parseFloat(getComputedStyle(tagsInput()).flexBasis);
          const room = infix.width - tags.querySelector<HTMLElement>('.mat-mdc-chip-grid')!.getBoundingClientRect().width - gap;
          expect(gap).withContext(`in a ${width} px grid: the gap between the chips and the input, px`).toBe(8);
          expect(basis).withContext(`in a ${width} px grid: the width the input asks for before it takes a line, px`).toBeGreaterThan(0);

          if (width === widestOneColumnPx) {
            expect(gridColumns(grid)).withContext(`columns in a ${width} px grid`).toBe(1);
            expect(room)
              .withContext(`in a ${width} px grid: the room after the chip, px, against the ${basis} px the input asks for`)
              .toBeGreaterThanOrEqual(basis);
          }

          if (room >= basis) {
            expect(outline)
              .withContext(`in a ${width} px grid, ${room} px after the chip: the Tags outline, px: one chip line`)
              .toBeCloseTo(chipLinePx() + FIELD_PADDING_PX, 0);
            expect(box.top)
              .withContext(`in a ${width} px grid: the input's top, px, against the chip's bottom`)
              .toBeLessThan(chip.bottom);
            expect(box.left)
              .withContext(`in a ${width} px grid: the input's start, px, 8 px after the chip`)
              .toBeCloseTo(chip.right + gap, 0);
            expect(box.right).withContext(`in a ${width} px grid: the input's end, px, at the field's`).toBeCloseTo(infix.right, 0);
          } else {
            expect(outline)
              .withContext(`in a ${width} px grid, ${room} px after the chip: the Tags outline, px: a chip line and an input line`)
              .toBeCloseTo(chipLinePx() + INPUT_LINE_PX + FIELD_PADDING_PX, 0);
            expect(box.top)
              .withContext(`in a ${width} px grid: the input's top, px, under the chip`)
              .toBeGreaterThanOrEqual(chip.bottom);
            expect(box.left).withContext(`in a ${width} px grid: the input's start, px, at the field's`).toBeCloseTo(infix.left, 0);
            expect(box.right)
              .withContext(`in a ${width} px grid: the input's end, px, against the field's`)
              .toBeLessThanOrEqual(infix.right + 0.5);
          }
        }
      }));
    }

    it('with no tag, starts the input where the field starts, as wide as the field', fakeAsync(() => {
      render([]);
      layOutGrid(PHONE_GRID_PX);
      const infix = tagsField().querySelector<HTMLElement>('.mat-mdc-form-field-infix')!.getBoundingClientRect();
      const box = tagsInput().getBoundingClientRect();

      expect(box.left).withContext("the input's start, px").toBeCloseTo(infix.left, 0);
      expect(box.right).withContext("the input's end, px").toBeCloseTo(infix.right, 0);
    }));

    describe("two tags on two lines, each chip's remove wrapped by Material in a 48px-tall press area", () => {
      keepThePageWhereFound();

      it("holds each remove's press area clear of the chip's words and on its own line: starting at the button's edge, 40px or more each way, no taller than the lines stand apart, a press 1px inside each of its four edges reaching the remove, in a 300px field", () => {
        fakeAsync(() => render(['reimbursable-invoice', 'net-30-reimbursable']))();
        host().style.margin = '24px';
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

  describe('grid tracks (#450)', () => {
    it('lays the filter grid out in more than one column once expanded', () => {
      component.expanded.set(true);
      fixture.detectChanges();

      const grid = fixture.nativeElement.querySelector('.filter-grid') as HTMLElement;
      expect(grid.getBoundingClientRect().width)
        .withContext("the grid in Karma's window, px: room for two date fields")
        .toBeGreaterThan(400);
      expect(getComputedStyle(grid).gridTemplateColumns.split(' ').length)
        .withContext('.filter-grid computed column count')
        .toBeGreaterThan(1);
    });
  });

  describe('colours', () => {
    function expectAA(el: Element, label: string): void {
      expect(ratio(paintedColor(el), paintedBackground(el)))
        .withContext(`${label} at AA on what is under it`)
        .toBeGreaterThanOrEqual(4.5);
    }

    it('paints the toolbar and the search box in their tokens, at AA, in both themes', () => {
      component.expanded.set(true);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const quick = root.querySelector('.quick-btn:not(.active)') as HTMLElement;
      const toggle = root.querySelector('.filter-toggle') as HTMLElement;
      const panel = root.querySelector('.filter-panel') as HTMLElement;
      const input = root.querySelector('.search-input') as HTMLInputElement;
      const icon = root.querySelector('.search-icon') as HTMLElement;

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          settleAnimations(document);
          const border = tokenValue('--border-primary');
          expect(getComputedStyle(quick).color).withContext(`${theme} quick filter`).toBe(tokenValue('--text-muted'));
          expectAA(quick, `${theme} quick filter`);
          expect(getComputedStyle(quick).borderBlockStartColor).withContext(`${theme} quick filter border`).toBe(border);
          expect(getComputedStyle(toggle).borderBlockStartColor).withContext(`${theme} toggle border`).toBe(border);
          expect(getComputedStyle(panel).borderBlockStartColor).withContext(`${theme} panel rule`).toBe(border);

          expect(getComputedStyle(input).color).withContext(`${theme} query`).toBe(tokenValue('--text-primary'));
          expectAA(input, `${theme} query`);
          const placeholder = getComputedStyle(input, '::placeholder').color;
          expect(placeholder).withContext(`${theme} placeholder`).toBe(tokenValue('--text-muted'));
          expect(ratio(channels(placeholder).rgb, paintedBackground(input)))
            .withContext(`${theme} placeholder at AA on the search box`)
            .toBeGreaterThanOrEqual(4.5);
          expect(getComputedStyle(icon).color).withContext(`${theme} search icon`).toBe(tokenValue('--text-muted'));
          expectAA(icon, `${theme} search icon`);
        });
      }
    });

    it("strengthens a quick filter's border on hover to --border-strong, in both themes", () => {
      const quick = (fixture.nativeElement as HTMLElement).querySelector('.quick-btn:not(.active)') as HTMLElement;

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          try {
            quick.style.borderColor = hoverValue(quick, '.quick-btn', 'border-color');
            settleAnimations(document);
            expect(getComputedStyle(quick).borderBlockStartColor)
              .withContext(`${theme} hovered border`)
              .toBe(tokenValue('--border-strong'));
          } finally {
            quick.style.removeProperty('border-color');
          }
        });
      }
    });

    it('paints the suggestion heading and its icons in --text-muted, at AA, in both themes', fakeAsync(() => {
      mockSearchHistory.savedSearches.set([savedSearch('s1', 'coffee')]);
      component.expanded.set(true);
      fixture.detectChanges();
      tick();
      const root = fixture.nativeElement as HTMLElement;
      root.querySelector<HTMLInputElement>('.search-input')!.dispatchEvent(new Event('focus'));
      fixture.detectChanges();

      const heading = root.querySelector('.suggestion-heading') as HTMLElement;
      const icon = root.querySelector('.suggestion-icon') as HTMLElement;
      expect(heading).withContext('the saved-search heading').toBeTruthy();
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          settleAnimations(document);
          for (const [label, el] of [['heading', heading], ['icon', icon]] as const) {
            expect(getComputedStyle(el).color).withContext(`${theme} ${label}`).toBe(tokenValue('--text-muted'));
            expectAA(el, `${theme} ${label}`);
          }
        });
      }
      flush();
    }));
  });

  describe('openSearch(), which a link to the saved searches calls (real template)', () => {
    let root: HTMLElement;

    function open(): void {
      root = fixture.nativeElement as HTMLElement;
      document.body.appendChild(root);
      component.openSearch();
      fixture.detectChanges();
      TestBed.tick();
      fixture.detectChanges();
    }

    afterEach(() => {
      root?.remove();
    });

    it('opens the panel and focuses the search field', () => {
      open();

      expect(component.expanded()).toBeTrue();
      expect(document.activeElement).toBe(root.querySelector('.search-input'));
    });

    it('shows the saved searches under the field when the account has some', () => {
      mockSearchHistory.savedSearches.set([savedSearch('s1', 'utilities', { label: 'Bills' })]);
      open();

      expect(document.activeElement).toBe(root.querySelector('.search-input'));
      expect(Array.from(root.querySelectorAll('.search-suggestions .suggestion-text'), el => el.textContent?.trim()))
        .toEqual(['Bills']);
    });

    it('shows no list under the focused field when the account has no searches', () => {
      open();

      expect(document.activeElement).toBe(root.querySelector('.search-input'));
      expect(root.querySelector('.search-suggestions')).toBeNull();
    });
  });
});
