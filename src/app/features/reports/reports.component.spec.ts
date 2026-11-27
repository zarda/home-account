import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, NO_ERRORS_SCHEMA, WritableSignal } from '@angular/core';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { of, BehaviorSubject, Subject, EMPTY } from 'rxjs';
import { Timestamp } from '@angular/fire/firestore';

import { REPORT_TABS, ReportsComponent } from './reports.component';
import { TransactionService } from '../../core/services/transaction.service';
import { CategoryService } from '../../core/services/category.service';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { PendingFiltersService } from '../../core/services/pending-filters.service';
import { Transaction } from '../../models';
import { addMonths, clampToEndOfToday } from '../../core/utils/transaction-date.utils';

import {
  PeriodSelection,
  defaultPeriodSelection,
} from '../../shared/components/period-selector/period-selector.component';
import { CommonModule } from '@angular/common';
import { MatTabsModule } from '@angular/material/tabs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TabStripScrollDirective } from '../../shared/directives/tab-strip-scroll.directive';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/services/translation.service';
import { createTranslationStub, pressKey, provideNoMotion } from '../../core/services/testing';

/** Query params the sibling rendering describe re-points between cases. */
const queryParamsFor: { value: Record<string, string> } = { value: {} };

/** The rendering describe's query parameters as the open page hears them, one emission per navigation. */
let reportParamStream: BehaviorSubject<ParamMap>;

function selection(option: PeriodSelection['option'], start: Date, end: Date): PeriodSelection {
  return { option, start, end, label: '' };
}

function txn(id: string, date: Date): Transaction {
  return {
    id,
    userId: 'user1',
    type: 'expense',
    amount: 10,
    amountInBaseCurrency: 10,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat1',
    description: id,
    date: Timestamp.fromDate(date),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    isRecurring: false,
  };
}


describe('ReportsComponent', () => {
  let component: ReportsComponent;
  let fixture: ComponentFixture<ReportsComponent>;
  let mockTransactionService: jasmine.SpyObj<TransactionService>;
  let mockCategoryService: jasmine.SpyObj<CategoryService>;
  let mockAuthService: jasmine.SpyObj<AuthService>;
  let mockPendingFilters: jasmine.SpyObj<PendingFiltersService>;
  let mockRouter: jasmine.SpyObj<Router>;

  // Read lazily, so a test can set the params after TestBed is configured but
  // before the component reads them at construction.
  /**
   * The query parameters the stubbed route answers with. Its getters read
   * them lazily, so a case can set them after TestBed is configured and
   * before the component reads them at construction.
   */
  let queryParams: Record<string, string> = {};
  const activatedRouteStub = {
    get snapshot() {
      return { queryParamMap: convertToParamMap(queryParams) };
    },
    get queryParamMap() {
      return of(convertToParamMap(queryParams));
    }
  };

  beforeEach(async () => {
    queryParams = {};
    mockTransactionService = jasmine.createSpyObj(
      'TransactionService',
      {
        getByDateRange: of([]),
        getTransactionsInRange: of([]),
        getEarliestTransactionDateFromServer: Promise.resolve(null),
      },
      { transactions: signal<Transaction[]>([]) }
    );

    mockCategoryService = jasmine.createSpyObj('CategoryService', ['loadCategories'], {
      categories: signal([])
    });
    mockCategoryService.loadCategories.and.returnValue(of([]));

    mockAuthService = jasmine.createSpyObj('AuthService', [], {
      currentUser: signal({ preferences: { baseCurrency: 'USD' } })
    });

    const mockCurrencyService = {
      currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
      getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
      amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) =>
        t.amountInBaseCurrency ?? t.amount
    };

    mockPendingFilters = jasmine.createSpyObj('PendingFiltersService', ['apply', 'consume']);
    mockRouter = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });
    mockRouter.navigate.and.returnValue(Promise.resolve(true));

    await TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [
        { provide: TransactionService, useValue: mockTransactionService },
        { provide: CategoryService, useValue: mockCategoryService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: PendingFiltersService, useValue: mockPendingFilters },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: activatedRouteStub },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(ReportsComponent, {
        set: { template: '<div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(ReportsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should start on the default This Month range', () => {
      const expected = defaultPeriodSelection();
      expect(component.dateRange().start.getTime()).toBe(expected.start.getTime());
      expect(component.dateRange().end.getTime()).toBe(expected.end.getTime());
    });

    it('should load data on init', () => {
      expect(mockTransactionService.getByDateRange).toHaveBeenCalled();
      expect(mockCategoryService.loadCategories).toHaveBeenCalled();
    });

    it('should have default tab index of 0', () => {
      expect(component.selectedTabIndex).toBe(0);
    });

    it('subscribes to categories once, not again on each period change', () => {
      component.onPeriodSelection(selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30)));
      component.onPeriodSelection(selection('custom', new Date(2024, 6, 1), new Date(2024, 6, 31)));
      expect(mockCategoryService.loadCategories).toHaveBeenCalledTimes(1);
    });

    it('releases the window and category listeners on destroy', () => {
      const range$ = new Subject<never[]>();
      const categories$ = new Subject<never[]>();
      mockTransactionService.getByDateRange.and.returnValue(range$);
      mockCategoryService.loadCategories.and.returnValue(categories$);

      const freshFixture = TestBed.createComponent(ReportsComponent);
      freshFixture.detectChanges();
      expect(range$.observed).toBeTrue();
      expect(categories$.observed).toBeTrue();

      freshFixture.destroy();
      expect(range$.observed).toBeFalse();
      expect(categories$.observed).toBeFalse();
    });

    it('supersedes the previous window listener on a period change', () => {
      const created: Subject<never[]>[] = [];
      mockTransactionService.getByDateRange.and.callFake(() => {
        const stream = new Subject<never[]>();
        created.push(stream);
        return stream;
      });

      component.onPeriodSelection(selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30)));
      component.onPeriodSelection(selection('custom', new Date(2024, 6, 1), new Date(2024, 6, 31)));

      expect(created.length).toBe(2);
      expect(created[0].observed).toBeFalse();
      expect(created[1].observed).toBeTrue();
    });
  });

  describe('period selection', () => {
    it('should update the date range and reload from a selector emission', () => {
      mockTransactionService.getByDateRange.calls.reset();
      const start = new Date(2024, 5, 1);
      const end = new Date(2024, 5, 30, 23, 59, 59);

      component.onPeriodSelection(selection('custom', start, end));

      expect(component.dateRange()).toEqual({ start, end });
      expect(mockTransactionService.getByDateRange).toHaveBeenCalledWith(start, end);
    });

    it('should retain the selected option, which the insights tab needs', () => {
      const start = new Date(2024, 5, 1);
      const end = new Date(2024, 5, 30, 23, 59, 59);

      component.onPeriodSelection(selection('custom', start, end));

      // dateRange used to be the only thing kept, which dropped the option the
      // trailing insight window is derived from.
      expect(component.selectedPeriod().option).toBe('custom');
      expect(component.selectedPeriod().start).toBe(start);
    });
  });

  // The selector itself is left unrendered here; the build checks the binding.
  describe('the period pickers\' floor', () => {
    async function floorAfterInit(): Promise<Date | null> {
      const fresh = TestBed.createComponent(ReportsComponent);
      fresh.detectChanges();
      await fresh.whenStable();
      return fresh.componentInstance.pickerFloor();
    }

    it('is the date of the oldest row', async () => {
      const oldest = new Date(2024, 11, 5, 12);
      mockTransactionService.getEarliestTransactionDateFromServer.and.resolveTo(oldest);

      expect(await floorAfterInit()).toEqual(oldest);
    });

    it('is the start of the current year for an account with no rows', async () => {
      mockTransactionService.getEarliestTransactionDateFromServer.and.resolveTo(null);

      expect(await floorAfterInit()).toEqual(new Date(new Date().getFullYear(), 0, 1));
    });

    it('is open when the read fails', async () => {
      mockTransactionService.getEarliestTransactionDateFromServer
        .and.rejectWith(new Error('unavailable'));

      expect(await floorAfterInit()).toBeNull();
    });

    it('is read once on init, not again on each period change', () => {
      component.onPeriodSelection(selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30)));
      component.onPeriodSelection(selection('custom', new Date(2024, 6, 1), new Date(2024, 6, 31)));

      expect(mockTransactionService.getEarliestTransactionDateFromServer).toHaveBeenCalledTimes(1);
    });
  });

  describe('prior-year window', () => {
    it('should fetch the same window shifted back twelve months on init', () => {
      const expected = defaultPeriodSelection();
      const [start, end] = mockTransactionService.getTransactionsInRange.calls.mostRecent().args;

      expect(start.getTime()).toBe(addMonths(expected.start, -12).getTime());
      // Clamped: "This Month" runs to the end of the calendar month, and a
      // whole month a year ago is not comparable with a month-to-date one.
      expect(end.getTime()).toBe(
        addMonths(clampToEndOfToday(expected.end, new Date()), -12).getTime()
      );
    });

    it('should stop the prior-year window at today when the period runs past it', () => {
      mockTransactionService.getTransactionsInRange.calls.reset();
      const now = new Date();
      const endOfToday = new Date(
        now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const futureEnd = new Date(now.getFullYear() + 1, 0, 31, 23, 59, 59);

      component.onPeriodSelection(selection('custom', start, futureEnd));

      const [, end] = mockTransactionService.getTransactionsInRange.calls.mostRecent().args;
      // Unclamped, months that have not happened yet compare an empty bucket
      // against a full year-ago one and render a green "-100%".
      expect(end.getTime()).toBe(addMonths(endOfToday, -12).getTime());
    });

    it('should refetch the shifted window when the period changes', () => {
      mockTransactionService.getTransactionsInRange.calls.reset();
      const start = new Date(2024, 5, 1);
      const end = new Date(2024, 5, 30, 23, 59, 59);

      component.onPeriodSelection(selection('custom', start, end));

      expect(mockTransactionService.getTransactionsInRange).toHaveBeenCalledWith(
        addMonths(start, -12),
        addMonths(end, -12)
      );
    });

    it('should fill priorYearTransactions without disturbing the shared signal', () => {
      const seeded = [txn('current-row', new Date(2024, 5, 10))];
      (mockTransactionService.transactions as WritableSignal<Transaction[]>).set(seeded);
      const priorRows = [txn('prior-row', new Date(2023, 5, 10))];
      mockTransactionService.getTransactionsInRange.and.returnValue(of(priorRows));

      component.onPeriodSelection(
        selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30))
      );

      expect(component.priorYearTransactions()).toEqual(priorRows);
      // The shared signal feeds every report tab; the prior-year fetch must
      // not have written to it.
      expect(mockTransactionService.transactions()).toEqual(seeded);
    });

    it('should clear the prior-year rows before the new window arrives', () => {
      mockTransactionService.getTransactionsInRange.and.returnValue(
        of([txn('prior-june', new Date(2023, 5, 10))])
      );
      component.onPeriodSelection(
        selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30))
      );
      expect(component.priorYearTransactions().length).toBe(1);

      const pending = new Subject<Transaction[]>();
      mockTransactionService.getTransactionsInRange.and.returnValue(pending);
      component.onPeriodSelection(
        selection('custom', new Date(2024, 6, 1), new Date(2024, 6, 31))
      );

      // Stale year-ago figures next to a new period would read as real data.
      expect(component.priorYearTransactions()).toEqual([]);

      pending.next([txn('prior-july', new Date(2023, 6, 10))]);
      expect(component.priorYearTransactions().map(t => t.id)).toEqual(['prior-july']);
    });

    it('should stop listening to the prior-year window once destroyed', () => {
      const pending = new Subject<Transaction[]>();
      mockTransactionService.getTransactionsInRange.and.returnValue(pending);
      component.onPeriodSelection(
        selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30))
      );

      fixture.destroy();
      pending.next([txn('late-row', new Date(2023, 5, 10))]);

      // The Firestore wrapper never completes, so an unmanaged subscription
      // would leave a listener behind for the life of the session.
      expect(component.priorYearTransactions()).toEqual([]);
      expect(pending.observed).toBeFalse();
    });

    const failure = (code: string) => Object.assign(new Error(`Firestore ${code}`), { code });

    it("keeps last year's figures when the prior-year read stops on a shutdown or a refusal", () => {
      for (const code of ['aborted', 'permission-denied']) {
        const read = new Subject<Transaction[]>();
        mockTransactionService.getTransactionsInRange.and.returnValue(read);
        component.onPeriodSelection(selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30)));
        const rows = [txn(`prior-${code}`, new Date(2023, 5, 10))];
        read.next(rows);

        read.error(failure(code));

        expect(component.priorYearTransactions())
          .withContext(`the rows read before the read stopped with ${code}`)
          .toEqual(rows);
      }
    });

    it("ends with no prior-year figures when the next window's read stops on a shutdown or a refusal before it answered", () => {
      for (const code of ['aborted', 'permission-denied']) {
        const left = new Subject<Transaction[]>();
        const next = new Subject<Transaction[]>();
        mockTransactionService.getTransactionsInRange.and.returnValues(left, next);
        component.onPeriodSelection(selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30)));
        left.next([txn('prior-june', new Date(2023, 5, 10))]);

        component.onPeriodSelection(selection('custom', new Date(2024, 6, 1), new Date(2024, 6, 31)));
        next.error(failure(code));

        expect(component.priorYearTransactions())
          .withContext(`the window left, once the next read stopped with ${code}`)
          .toEqual([]);
      }
    });

    it('ends with no prior-year figures when a read that answered fails in another way', () => {
      const read = new Subject<Transaction[]>();
      mockTransactionService.getTransactionsInRange.and.returnValue(read);
      component.onPeriodSelection(selection('custom', new Date(2024, 5, 1), new Date(2024, 5, 30)));
      read.next([txn('prior-june', new Date(2023, 5, 10))]);

      read.error(failure('unavailable'));

      expect(component.priorYearTransactions()).toEqual([]);
    });
  });

  describe('category drill-down', () => {
    it('should hand the selected window and category to the transactions page', () => {
      const start = new Date(2024, 5, 1);
      const end = new Date(2024, 5, 30, 23, 59, 59);
      component.onPeriodSelection(selection('custom', start, end));

      component.onCategoryDrillDown({ categoryId: 'cat1', type: 'expense' });

      expect(mockPendingFilters.apply).toHaveBeenCalledWith({
        categoryId: 'cat1',
        type: 'expense',
        startDate: start,
        endDate: end
      });
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/transactions']);
    });

    it('should follow the breakdown onto the income side of the toggle', () => {
      const start = new Date(2024, 5, 1);
      const end = new Date(2024, 5, 30, 23, 59, 59);
      component.onPeriodSelection(selection('custom', start, end));

      component.onCategoryDrillDown({ categoryId: 'cat3', type: 'income' });

      // Forcing expense here would open a list that cannot contain the income
      // slice the user just clicked.
      expect(mockPendingFilters.apply).toHaveBeenCalledWith({
        categoryId: 'cat3',
        type: 'income',
        startDate: start,
        endDate: end
      });
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/transactions']);
    });
  });

  describe('computed values', () => {
    it('should return baseCurrency from user preferences', () => {
      expect(component.baseCurrency()).toBe('USD');
    });

    it('should compute totalIncome as 0 with no transactions', () => {
      expect(component.totalIncome()).toBe(0);
    });

    it('should compute totalExpenses as 0 with no transactions', () => {
      expect(component.totalExpenses()).toBe(0);
    });

    it('should compute balance as 0 with no transactions', () => {
      expect(component.balance()).toBe(0);
    });
  });

  describe('?tab=', () => {
    it('opens the analysis tab by default', () => {
      expect(component.selectedTabIndex).toBe(0);
    });

    it('opens the tab the data hub links at', () => {
      queryParams = { tab: 'insights' };

      const fresh = TestBed.createComponent(ReportsComponent);

      expect(fresh.componentInstance.selectedTabIndex).toBe(REPORT_TABS.indexOf('insights'));
    });

    it('opens the first tab for a name it does not have', () => {
      queryParams = { tab: 'nonsense' };

      const fresh = TestBed.createComponent(ReportsComponent);

      expect(fresh.componentInstance.selectedTabIndex).toBe(0);
    });
  });

});

/**
 * The cases above override the template to `<div></div>`, so the page's own
 * chrome is unproven: the loading gate that decides whether a tab group
 * exists at all, the five tab labels, the export button's `(click)`, and —
 * the one thing nothing else can see — the `<ng-template matTabContent>`
 * wrappers on Insights and Forecast. Those exist precisely so the two live
 * Firestore listeners behind them do not open on every visit to Reports
 * (`reports.component.html:80-84`, `:101-103`). Only a rendered tab group can
 * prove a child is absent until its header is clicked.
 *
 * Partial render: the component's own `imports` are narrowed so the seven
 * feature children and the period selector stay unresolved. None of them is
 * asserted about — the assertions are about this shell's own markup, and the
 * lazy-tab case asserts *absence then presence* of a child element, which an
 * unresolved custom element answers exactly as a real one would.
 */
describe('ReportsComponent, through its own template, its seven feature children and the period selector left unresolved', () => {
  let fixture: ComponentFixture<ReportsComponent>;
  let component: ReportsComponent;

  const el = () => fixture.nativeElement as HTMLElement;
  const tabHeaders = () => Array.from(el().querySelectorAll('.mdc-tab')) as HTMLElement[];
  const tabLabels = () =>
    Array.from(el().querySelectorAll('.tab-label')).map(n => n.textContent?.trim());

  beforeEach(async () => {
    queryParamsFor.value = {};
    reportParamStream = new BehaviorSubject<ParamMap>(convertToParamMap({}));

    await TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [
        {
          provide: TransactionService,
          useValue: jasmine.createSpyObj(
            'TransactionService',
            {
              getByDateRange: of([]),
              getTransactionsInRange: of([]),
              getEarliestTransactionDateFromServer: Promise.resolve(null),
            },
            { transactions: signal<Transaction[]>([]) }
          ),
        },
        {
          provide: CategoryService,
          useValue: jasmine.createSpyObj('CategoryService', { loadCategories: of([]) }, {
            categories: signal([]),
          }),
        },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ preferences: { baseCurrency: 'USD' } }) },
        },
        {
          provide: CurrencyService,
          useValue: {
            currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
            getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
            amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) =>
              t.amountInBaseCurrency ?? t.amount,
          },
        },
        { provide: PendingFiltersService, useValue: jasmine.createSpyObj('PendingFiltersService', ['apply', 'consume']) },
        {
          provide: Router,
          useValue: jasmine.createSpyObj('Router', { navigate: Promise.resolve(true) }, { events: EMPTY }),
        },
        {
          provide: ActivatedRoute,
          useValue: {
            get snapshot() { return { queryParamMap: convertToParamMap(queryParamsFor.value) }; },
            get queryParamMap() { return reportParamStream; },
          },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(ReportsComponent, {
        set: {
          imports: [
            CommonModule,
            MatTabsModule,
            TabStripScrollDirective,
            MatIconModule,
            MatButtonModule,
            LoadingSpinnerComponent,
            PageHeaderComponent,
            TranslatePipe,
          ],
          // A standalone component's template is governed by its own schemas,
          // not the TestBed's. The seven feature children and the period
          // selector are deliberately left unrendered: each has its own spec,
          // and none of them is asserted about here.
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ReportsComponent);
    component = fixture.componentInstance;
  });

  it('shows the spinner instead of the tabs while the page is loading', () => {
    // The mocked reads all resolve synchronously, so ngOnInit has already
    // cleared the flag by the first pass — put it back to see the gate.
    fixture.detectChanges();
    component.isLoading.set(true);
    fixture.detectChanges();

    const spinner = el().querySelector('app-loading-spinner') as HTMLElement;
    expect(spinner).not.toBeNull();
    expect(spinner.textContent).toContain('reports.loadingData');
    expect(el().querySelector('mat-tab-group')).toBeNull();
  });

  it('swaps the spinner for the tab group once loading finishes', () => {
    fixture.detectChanges();
    component.isLoading.set(true);
    fixture.detectChanges();
    expect(el().querySelector('mat-tab-group')).toBeNull();

    component.isLoading.set(false);
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')).toBeNull();
    expect(el().querySelector('mat-tab-group')).not.toBeNull();
  });

  it('renders one header per report tab, in order', () => {
    fixture.detectChanges();
    component.isLoading.set(false);
    fixture.detectChanges();

    expect(tabHeaders().length).toBe(REPORT_TABS.length);
    expect(tabLabels()).toEqual([
      'reports.spendingAnalysis',
      'reports.categoryBreakdown',
      'reports.monthlyComparison',
      'reports.insights',
      'reports.forecast',
    ]);
  });

  it('reaches the export dialog from its own button', () => {
    const open = spyOn(component, 'openExportDialog');
    fixture.detectChanges();

    (el().querySelector('.export-btn') as HTMLButtonElement).click();

    expect(open).toHaveBeenCalled();
  });

  it('keeps Insights and Forecast out of the DOM until their header is clicked', () => {
    // The two `<ng-template matTabContent>` wrappers are the only thing
    // stopping a six-month Firestore listener and a live recurring listener
    // opening on every visit to Reports. A stubbed template cannot see this.
    fixture.detectChanges();
    component.isLoading.set(false);
    fixture.detectChanges();

    expect(el().querySelector('app-spending-analysis')).not.toBeNull();
    expect(el().querySelector('app-insights-tab')).toBeNull();
    expect(el().querySelector('app-forecast')).toBeNull();

    tabHeaders()[REPORT_TABS.indexOf('insights')].click();
    fixture.detectChanges();

    expect(el().querySelector('app-insights-tab')).not.toBeNull();
    expect(el().querySelector('app-forecast')).toBeNull();

    tabHeaders()[REPORT_TABS.indexOf('forecast')].click();
    fixture.detectChanges();

    expect(el().querySelector('app-forecast')).not.toBeNull();
  });

  it('carries the accessibility tab-animation duration into the strip', () => {
    fixture.detectChanges();
    component.isLoading.set(false);
    fixture.detectChanges();

    // Material forwards the binding to two CSS custom properties on the
    // group, which is what the strip and the body actually read.
    const group = el().querySelector('mat-tab-group') as HTMLElement;
    expect(group.style.getPropertyValue('--mat-tab-header-animation-duration').trim())
      .toBe(component.tabAnimationDuration());
    expect(group.style.getPropertyValue('--mat-tab-body-animation-duration').trim())
      .toBe(component.tabAnimationDuration());
  });

  describe('a ?tab= link followed while the page is open', () => {
    const activeTab = () => tabHeaders().findIndex(header => header.classList.contains('mdc-tab--active'));
    const forecast = REPORT_TABS.indexOf('forecast');
    const insights = REPORT_TABS.indexOf('insights');
    let navigate: jasmine.Spy;
    let reported: jasmine.Spy;

    function render(): void {
      fixture.detectChanges();
      component.isLoading.set(false);
      fixture.detectChanges();
    }

    async function follow(tab: string): Promise<void> {
      reportParamStream.next(convertToParamMap({ tab }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /** The strip reports the tab it moved to a turn after the click. */
    async function choose(index: number): Promise<void> {
      tabHeaders()[index].click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    beforeEach(() => {
      navigate = TestBed.inject(Router).navigate as jasmine.Spy;
      reported = spyOn(TestBed.inject(AnalyticsService), 'trackReportView');
    });

    it('switches from a tab the reader chose', async () => {
      render();
      await choose(forecast);
      expect(activeTab()).withContext('precondition: on Forecast').toBe(forecast);

      await follow('insights');

      expect(activeTab()).toBe(insights);
    });

    it("switches before the strip reports the reader's choice", () => {
      render();
      tabHeaders()[forecast].click();
      fixture.detectChanges();
      expect(activeTab()).withContext('precondition: the strip is on Forecast').toBe(forecast);
      expect(component.selectedTabIndex).withContext('precondition: the page has not heard yet').toBe(0);

      reportParamStream.next(convertToParamMap({ tab: 'analysis' }));
      fixture.detectChanges();

      expect(activeTab()).withContext('the tab the link names, which the page still held').toBe(0);
    });

    it('switches again for the same link', async () => {
      render();
      await follow('insights');
      expect(activeTab()).withContext('the first time').toBe(insights);
      expect(navigate).withContext('the parameter taken off the URL once read').toHaveBeenCalledOnceWith([], jasmine.objectContaining({
        queryParams: { tab: null }, queryParamsHandling: 'merge', replaceUrl: true,
      }));

      await choose(forecast);
      reportParamStream.next(convertToParamMap({}));
      await follow('insights');

      expect(activeTab()).withContext('the second time').toBe(insights);
      expect(reported.calls.allArgs().filter(([params]) => params.report_type === 'insights').length)
        .withContext('the tab a link opens is reported once, however often the link is followed')
        .toBe(1);
    });

    it('leaves the reader when no tab is named', async () => {
      render();
      await choose(forecast);

      reportParamStream.next(convertToParamMap({ other: 'x' }));
      fixture.detectChanges();

      expect(activeTab()).toBe(forecast);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('a tab link that arrives while focus is on a tab moves focus to the tab it opens, so Enter and the arrows start from there', async () => {
      render();
      await choose(forecast);
      tabHeaders()[forecast].focus();
      expect(document.activeElement).withContext('precondition: focus on the Forecast tab').toBe(tabHeaders()[forecast]);

      await follow('insights');

      expect(activeTab()).withContext('the tab the link opened').toBe(insights);
      expect(document.activeElement).withContext('focus after the link').toBe(tabHeaders()[insights]);
      expect(tabHeaders()[insights].getAttribute('tabindex')).withContext("the strip's tab stop").toBe('0');

      const focused = tabHeaders().indexOf(document.activeElement as HTMLElement);
      expect(focused).withContext('focus on one of the tabs after the link').toBeGreaterThan(0);
      async function press(key: () => void): Promise<void> {
        key();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      }

      await press(() => pressKey(document.activeElement!, 'Enter', { legacyKeyCode: true }));
      expect(activeTab()).withContext('Enter on the focused tab leaves it chosen').toBe(focused);

      await press(() => document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', keyCode: 37, bubbles: true, cancelable: true })));
      expect(document.activeElement).withContext('focus after ArrowLeft from the focused tab').toBe(tabHeaders()[focused - 1]);

      await press(() => pressKey(document.activeElement!, 'Enter', { legacyKeyCode: true }));
      expect(activeTab()).withContext('the tab Enter chose, the one before the focused tab').toBe(focused - 1);
    });

    it('a tab link moves no focus that was outside the strip', async () => {
      render();
      await choose(forecast);
      const exportButton = el().querySelector('.export-btn') as HTMLButtonElement;
      exportButton.focus();
      expect(document.activeElement).withContext('precondition: focus on Export, outside the strip').toBe(exportButton);

      await follow('insights');

      expect(activeTab()).withContext('the tab the link opened').toBe(insights);
      expect(document.activeElement).withContext('focus after the link').toBe(exportButton);
    });
  });

  it('opens on the tab the query parameter names', () => {
    queryParamsFor.value = { tab: 'monthly' };
    fixture = TestBed.createComponent(ReportsComponent);
    fixture.componentInstance.isLoading.set(false);
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedTabIndex).toBe(REPORT_TABS.indexOf('monthly'));
  });
});
