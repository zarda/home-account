import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, NO_ERRORS_SCHEMA } from '@angular/core';
import { FocusMonitor } from '@angular/cdk/a11y';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Timestamp } from '@angular/fire/firestore';
import { BehaviorSubject } from 'rxjs';
import { Chart } from 'chart.js';

import { MonthlyComparisonComponent } from './monthly-comparison.component';
import { Transaction } from '../../../models';
import { CurrencyService } from '../../../core/services/currency.service';
import { PAGE_RELOAD } from '../../../core/services/page-reload';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { INTL_LOCALES, TranslationService } from '../../../core/services/translation.service';
import { APP_BREAKPOINTS } from '../../../core/layout/breakpoints';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { provideAppCharts } from '../../../core/config/chart.config';
import { ChartThemeService, hexToRgba } from '../../../core/services/chart-theme.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  AUDIT_SCHEMES,
  PALETTES,
  accessibleDescription,
  accessibleName,
  afterTwoFrames,
  axeOptions,
  catalogTranslationStub,
  colourChannels,
  countNear,
  isNear,
  paintedPixels,
  pixelsOf,
  createTranslationStub,
  createLocaleFormatStub,
  expectPainted,
  faceInstalled,
  headingOutline,
  inPalette,
  outlineClippedBy,
  pressKey,
  runRefusingSkips,
  settleAnimations,
  summarizeViolations,
  tokenValue,
  withScheme,
  withTheme,
  provideNoMotion,
} from '../../../core/services/testing';

function breakpointState(matches: boolean): BreakpointState {
  return { matches, breakpoints: { [APP_BREAKPOINTS.mobile]: matches } };
}

const mockTransactionSet: Transaction[] = [
  {
    id: 't1',
    userId: 'user1',
    type: 'expense',
    amount: 200,
    amountInBaseCurrency: 200,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat1',
    description: 'Groceries',
    date: Timestamp.fromDate(new Date(2024, 5, 15)),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    isRecurring: false
  },
  {
    id: 't2',
    userId: 'user1',
    type: 'income',
    amount: 5000,
    amountInBaseCurrency: 5000,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat2',
    description: 'Salary June',
    date: Timestamp.fromDate(new Date(2024, 5, 1)),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    isRecurring: false
  },
  {
    id: 't3',
    userId: 'user1',
    type: 'expense',
    amount: 300,
    amountInBaseCurrency: 300,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat1',
    description: 'May expenses',
    date: Timestamp.fromDate(new Date(2024, 4, 15)),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    isRecurring: false
  },
  {
    id: 't4',
    userId: 'user1',
    type: 'income',
    amount: 4500,
    amountInBaseCurrency: 4500,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat2',
    description: 'Salary May',
    date: Timestamp.fromDate(new Date(2024, 4, 1)),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    isRecurring: false
  }
];

const mockPriorYearSet: Transaction[] = [
  {
    id: 'p1',
    userId: 'user1',
    type: 'expense',
    amount: 160,
    amountInBaseCurrency: 160,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat1',
    description: 'Groceries last June',
    date: Timestamp.fromDate(new Date(2023, 5, 15)),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    isRecurring: false
  },
  {
    id: 'p2',
    userId: 'user1',
    type: 'income',
    amount: 4000,
    amountInBaseCurrency: 4000,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat2',
    description: 'Salary last June',
    date: Timestamp.fromDate(new Date(2023, 5, 1)),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    isRecurring: false
  },
  {
    id: 'p3',
    userId: 'user1',
    type: 'income',
    amount: 3000,
    amountInBaseCurrency: 3000,
    exchangeRate: 1,
    currency: 'USD',
    categoryId: 'cat2',
    description: 'Salary last May',
    date: Timestamp.fromDate(new Date(2023, 4, 1)),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    isRecurring: false
  }
];

describe('MonthlyComparisonComponent', () => {
  let component: MonthlyComparisonComponent;
  let fixture: ComponentFixture<MonthlyComparisonComponent>;
  let breakpoint$: BehaviorSubject<BreakpointState>;
  let localeFormat: jasmine.SpyObj<LocaleFormatService>;

  const mockTransactions = mockTransactionSet;

  const mockPriorYearTransactions = mockPriorYearSet;

  beforeEach(async () => {
    const mockCurrencyService = {
      currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
      getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
      convert: (amount: number) => amount,
    amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) =>
      t.amountInBaseCurrency ?? t.amount,
      formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`,
    };

    const mockTranslationService = {
      t: (key: string) => {
        const translations: Record<string, string> = {
          'common.income': 'Income',
          'common.totalExpenses': 'Expenses',
          'reports.incomeLastYear': 'Income (last year)',
          'reports.expensesLastYear': 'Expenses (last year)'
        };
        return translations[key] || key;
      },
      getIntlLocale: () => 'en-US'
    };

    breakpoint$ = new BehaviorSubject<BreakpointState>(breakpointState(false));

    localeFormat = jasmine.createSpyObj('LocaleFormatService', ['formatNumber']);
    localeFormat.formatNumber.and.callFake((value, digits) => `N(${value}|${digits ?? ''})`);

    await TestBed.configureTestingModule({
      imports: [MonthlyComparisonComponent],
      providers: [
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: LocaleFormatService, useValue: localeFormat },
        { provide: BreakpointObserver, useValue: { observe: () => breakpoint$.asObservable() } },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(MonthlyComparisonComponent, {
        set: { template: '<div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(MonthlyComparisonComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('with no data', () => {
    beforeEach(() => {
      component.transactions = [];
      component.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should return false for hasData', () => {
      expect(component.hasData()).toBeFalse();
    });

    it('should compute averageIncome as 0', () => {
      expect(component.averageIncome()).toBe(0);
    });

    it('should compute averageExpense as 0', () => {
      expect(component.averageExpense()).toBe(0);
    });
  });

  describe('with transaction data', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should return true for hasData', () => {
      expect(component.hasData()).toBeTrue();
    });

    it('should have 2 months of data', () => {
      const monthly = component.monthlyData();
      expect(monthly.length).toBe(2);
    });
  });

  describe('monthlyData computation', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should aggregate income per month', () => {
      const monthly = component.monthlyData();
      const june = monthly.find(m => m.month.includes('Jun'));
      expect(june?.income).toBe(5000);
    });

    it('should aggregate expenses per month', () => {
      const monthly = component.monthlyData();
      const june = monthly.find(m => m.month.includes('Jun'));
      expect(june?.expense).toBe(200);
    });

    it('should calculate balance per month', () => {
      const monthly = component.monthlyData();
      const june = monthly.find(m => m.month.includes('Jun'));
      expect(june?.balance).toBe(4800);
    });

    it('should calculate income change percentage', () => {
      const monthly = component.monthlyData();
      const june = monthly.find(m => m.month.includes('Jun'));
      expect(june?.incomeChange).toBeCloseTo(11.11, 1);
    });

    it('should calculate expense change percentage', () => {
      const monthly = component.monthlyData();
      const june = monthly.find(m => m.month.includes('Jun'));
      expect(june?.expenseChange).toBeCloseTo(-33.33, 1);
    });

    it('should have null change for first month', () => {
      const monthly = component.monthlyData();
      const may = monthly.find(m => m.month.includes('May'));
      expect(may?.incomeChange).toBeNull();
      expect(may?.expenseChange).toBeNull();
    });
  });

  describe('summary statistics', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should calculate average income', () => {
      expect(component.averageIncome()).toBe(4750);
    });

    it('should calculate average expense', () => {
      expect(component.averageExpense()).toBe(250);
    });

    it('should find best month', () => {
      const best = component.bestMonth();
      expect(best?.month).toContain('Jun');
    });

    it('should find worst month', () => {
      const worst = component.worstMonth();
      expect(worst?.month).toContain('May');
    });
  });

  describe('chartData', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should have labels for each month', () => {
      const data = component.chartData();
      expect(data.labels?.length).toBe(2);
    });

    it('should have income and expense datasets', () => {
      const data = component.chartData();
      expect(data.datasets.length).toBe(2);
      expect(data.datasets[0].label).toBe('Income');
      expect(data.datasets[1].label).toBe('Expenses');
    });

    it('should have correct data values', () => {
      const data = component.chartData();
      expect(data.datasets[0].data[0]).toBe(4500);
      expect(data.datasets[1].data[0]).toBe(300);
    });

    it('fills income plain from the chart palette, hatches expenses, and edges each bar in its series edge', () => {
      const palette = TestBed.inject(ChartThemeService).palette();
      const [income, expense] = component.chartData().datasets;

      expect(income.borderColor).toBe(palette.incomeEdge);
      expect(income.backgroundColor).toBe(hexToRgba(palette.income, 0.8));
      expect(expense.borderColor).toBe(palette.expenseEdge);
      expect(expense.backgroundColor).toBeInstanceOf(CanvasPattern);
    });

    it('re-reads the palette when ThemeService flips the theme', () => {
      const chartTheme = TestBed.inject(ChartThemeService);
      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          const [income, expense] = component.chartData().datasets;
          expect(income.borderColor).withContext(`${scheme} income`).toBe(chartTheme.palette().incomeEdge);
          expect(expense.borderColor).withContext(`${scheme} expense`).toBe(chartTheme.palette().expenseEdge);
        });
      }
    });
  });

  describe('chart number formatting', () => {
    type LabelCallback = (context: unknown) => string;
    type TickCallback = (value: number | string) => string;

    beforeEach(() => {
      component.transactions = mockTransactions;
      component.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it("prints a tooltip figure as Monthly Details prints its cell, through the currency service", () => {
      const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as LabelCallback;

      expect(label({ dataset: { label: 'Income' }, parsed: { y: 5000 } })).toBe('Income: USD 5000.00');
      expect(localeFormat.formatNumber).not.toHaveBeenCalled();
    });

    for (const [currency, income, expense] of [
      ['USD', '$4,584.01', '$120.50'],
      ['JPY', '¥4,584', '¥121'],
      ['KWD', 'KWD\u00a04,584.010', 'KWD\u00a0120.500'],
    ] as const) {
      it(`prints a month's bars in ${currency} with that currency's own decimals`, () => {
        spyOn(TestBed.inject(CurrencyService), 'formatCurrency').and.callFake((amount: number, code: string) =>
          new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount)
        );
        component.transactions = [
          { ...mockTransactions[0], type: 'income', amount: 4584.01, amountInBaseCurrency: 4584.01, date: Timestamp.fromDate(new Date(2024, 4, 3)) },
          { ...mockTransactions[0], type: 'expense', amount: 120.5, amountInBaseCurrency: 120.5, date: Timestamp.fromDate(new Date(2024, 4, 3)) },
        ];
        component.currency = currency;
        fixture.detectChanges();
        const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as LabelCallback;
        const [incomeSet, expenseSet] = component.chartData().datasets;
        const at = (incomeSet.data as number[]).findIndex(value => value > 0);

        expect([incomeSet, expenseSet].map(dataset => label({ dataset, parsed: { y: dataset.data[at] } })))
          .toEqual([`${incomeSet.label}: ${income}`, `${expenseSet.label}: ${expense}`]);
      });
    }

    it('formats a tick through the locale formatter', () => {
      const y = (component.chartOptions()!.scales as Record<string, { ticks?: { callback?: unknown } }>)['y'];
      const tick = y.ticks!.callback as TickCallback;

      expect(tick(2500)).toBe('$N(2500|)');
      expect(localeFormat.formatNumber).toHaveBeenCalledOnceWith(2500);
    });
  });

  describe('year-over-year comparison', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.priorYearTransactions = mockPriorYearTransactions;
      component.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should bucket prior-year transactions by their own month', () => {
      const monthly = component.monthlyData();
      const june = monthly.find(m => m.month.includes('Jun'));
      const may = monthly.find(m => m.month.includes('May'));

      expect(june?.prevYearIncome).toBe(4000);
      expect(june?.prevYearExpense).toBe(160);
      expect(may?.prevYearIncome).toBe(3000);
      expect(may?.prevYearExpense).toBe(0);
    });

    it('should calculate the expense change against the same month last year', () => {
      const june = component.monthlyData().find(m => m.month.includes('Jun'));
      expect(june?.yoyExpenseChange).toBeCloseTo(25);
    });

    it('should calculate the income change against the same month last year', () => {
      const june = component.monthlyData().find(m => m.month.includes('Jun'));
      expect(june?.yoyIncomeChange).toBeCloseTo(25);
    });

    it('should leave the change null when last year had nothing of that type', () => {
      const may = component.monthlyData().find(m => m.month.includes('May'));
      expect(may?.yoyExpenseChange).toBeNull();
      expect(may?.yoyIncomeChange).toBeCloseTo(50);
    });

    it('should leave last year null for a month with no prior-year data at all', () => {
      component.priorYearTransactions = mockPriorYearTransactions.filter(t => t.id !== 'p3');
      fixture.detectChanges();

      const may = component.monthlyData().find(m => m.month.includes('May'));
      expect(may?.prevYearIncome).toBeNull();
      expect(may?.prevYearExpense).toBeNull();
      expect(may?.yoyIncomeChange).toBeNull();
      expect(may?.yoyExpenseChange).toBeNull();
    });

    it('should report prior-year data as available', () => {
      expect(component.hasPriorYearData()).toBeTrue();
    });

    it("adds last year's income and expenses to the chart", () => {
      const data = component.chartData();
      expect(data.datasets.length).toBe(4);
      expect(data.datasets[2].label).toBe('Income (last year)');
      expect(data.datasets[3].label).toBe('Expenses (last year)');
      expect(data.datasets[3].data).toEqual([0, 160]);
      expect(data.datasets[2].data).toEqual([3000, 4000]);
    });

    it('draws last year hollow and this year filled, each edged in its series edge', () => {
      const palette = TestBed.inject(ChartThemeService).palette();
      const [income, expenses, incomeLastYear, expensesLastYear] = component.chartData().datasets;

      expect(income.backgroundColor).withContext('income fill').toBe(hexToRgba(palette.income, 0.8));
      expect(expenses.backgroundColor).withContext('expenses fill').toBeInstanceOf(CanvasPattern);
      expect(pixelsOf(paintedPixels(incomeLastYear.backgroundColor)).every(pixel => pixel[3] === 0))
        .withContext("last year's income paints nothing inside its edge")
        .toBeTrue();
      expect(expensesLastYear.backgroundColor).withContext("last year's expenses fill").toBeInstanceOf(CanvasPattern);
      expect(incomeLastYear.borderColor).toBe(palette.incomeEdge);
      expect(incomeLastYear.borderWidth).withContext("last year's income edge").toBe(2);
      expect(expensesLastYear.borderColor).toBe(palette.expenseEdge);
      expect(expensesLastYear.borderWidth).withContext("last year's expenses edge").toBe(2);
    });

    it("edges last year's bars on every side, the one on the axis too, and leaves this year's as Chart.js draws them", () => {
      const [income, expenses, incomeLastYear, expensesLastYear] = component.chartData().datasets;

      expect([incomeLastYear.borderSkipped, expensesLastYear.borderSkipped]).withContext("last year's").toEqual([false, false]);
      expect([income.borderSkipped, expenses.borderSkipped]).withContext("this year's").toEqual([undefined, undefined]);
    });

    it("keeps this year's bars on their 1px edge, so the 2px edge is last year's alone", () => {
      const [income, expenses] = component.chartData().datasets;

      expect(income.borderWidth).withContext('income edge').toBe(1);
      expect(expenses.borderWidth).withContext('expenses edge').toBe(1);
    });

    it("hatches this year's expenses densely over a tint and last year's sparsely over nothing", () => {
      const palette = TestBed.inject(ChartThemeService).palette();
      const [, expenses, , expensesLastYear] = component.chartData().datasets;
      const hatch = colourChannels(palette.expenseEdge);
      const tint = colourChannels(hexToRgba(palette.expense, 0.35));
      const thisYear = paintedPixels(expenses.backgroundColor, 48);
      const lastYear = paintedPixels(expensesLastYear.backgroundColor, 48);
      const total = thisYear.width * thisYear.height;

      expect(pixelsOf(thisYear).filter(pixel => pixel[3] === 0).length)
        .withContext("clear pixels in this year's hatch")
        .toBe(0);
      expect(countNear(thisYear, tint)).withContext("tint pixels in this year's hatch").toBeGreaterThan(total * 0.1);
      expect(countNear(thisYear, hatch)).withContext("line pixels in this year's hatch").toBeGreaterThan(0);

      expect(pixelsOf(lastYear).filter(pixel => pixel[3] === 0).length)
        .withContext("clear pixels in last year's hatch")
        .toBeGreaterThan(total * 0.25);
      expect(countNear(lastYear, tint)).withContext("tint pixels in last year's hatch").toBe(0);
      expect(countNear(lastYear, hatch)).withContext("line pixels in last year's hatch").toBeGreaterThan(0);

      expect(countNear(thisYear, hatch))
        .withContext('a dense hatch paints a clearly larger share of lines than a sparse one')
        .toBeGreaterThan(countNear(lastYear, hatch) * 1.5);
    });

    it('draws new hatches in the new colours when ThemeService flips the theme', () => {
      const chartTheme = TestBed.inject(ChartThemeService);
      const seen: unknown[] = [];
      const edges: string[] = [];
      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          const edge = chartTheme.palette().expenseEdge;
          const [, expenses, , expensesLastYear] = component.chartData().datasets;
          for (const [name, fill] of [['this year', expenses.backgroundColor], ['last year', expensesLastYear.backgroundColor]] as const) {
            expect(fill).withContext(`${scheme} ${name}`).toBeInstanceOf(CanvasPattern);
            expect(seen.some(earlier => earlier === fill)).withContext(`${scheme} ${name} is a new pattern`).toBeFalse();
            expect(countNear(paintedPixels(fill), colourChannels(edge)))
              .withContext(`${scheme} ${name} paints ${edge}`)
              .toBeGreaterThan(0);
            for (const earlier of edges) {
              expect(countNear(paintedPixels(fill), colourChannels(earlier)))
                .withContext(`${scheme} ${name} no longer paints ${earlier}`)
                .toBe(0);
            }
            seen.push(fill);
          }
          edges.push(edge);
        });
      }
      expect(new Set(edges).size).withContext('the expense edge moved with the theme').toBe(AUDIT_SCHEMES.length);
    });

    it('should keep the chart at two datasets without prior-year data', () => {
      component.priorYearTransactions = [];
      fixture.detectChanges();

      expect(component.hasPriorYearData()).toBeFalse();
      expect(component.chartData().datasets.length).toBe(2);
    });
  });

  describe('displayedColumns', () => {
    it('should show the year-over-year column on desktop once there is history', () => {
      component.priorYearTransactions = mockPriorYearTransactions;
      fixture.detectChanges();

      expect(component.displayedColumns()).toContain('yoy');
    });

    it('should drop the year-over-year column on mobile with the trend column', () => {
      component.priorYearTransactions = mockPriorYearTransactions;
      breakpoint$.next(breakpointState(true));
      fixture.detectChanges();

      expect(component.displayedColumns()).not.toContain('yoy');
      expect(component.displayedColumns()).not.toContain('change');
    });

    it('should withhold the year-over-year column without prior-year data', () => {
      component.priorYearTransactions = [];
      fixture.detectChanges();

      expect(component.displayedColumns()).not.toContain('yoy');
      expect(component.displayedColumns()).toContain('change');
    });
  });
});

describe('MonthlyComparisonComponent, through its own template', () => {
  let fixture: ComponentFixture<MonthlyComparisonComponent>;
  let breakpoint$: BehaviorSubject<BreakpointState>;

  function render(
    transactions: Transaction[],
    priorYear: Transaction[] = [],
    range = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) },
  ): void {
    fixture.componentInstance.transactions = transactions;
    fixture.componentInstance.priorYearTransactions = priorYear;
    fixture.componentInstance.currency = 'USD';
    fixture.componentInstance.dateRange = range;
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const statCards = () => Array.from(el().querySelectorAll('app-stat-card')) as HTMLElement[];
  const statLabels = () =>
    statCards().map(c => c.querySelector('.stat-label')?.textContent?.trim());
  const cardByLabel = (label: string) =>
    statCards().find(c => c.querySelector('.stat-label')?.textContent?.trim().startsWith(label));
  const headers = () =>
    Array.from(el().querySelectorAll('th[mat-header-cell]')).map(h => h.textContent?.trim());
  const bodyRows = () => Array.from(el().querySelectorAll('tr[mat-row]')) as HTMLElement[];

  beforeEach(async () => {
    breakpoint$ = new BehaviorSubject<BreakpointState>(breakpointState(false));

    await TestBed.configureTestingModule({
      imports: [MonthlyComparisonComponent],
      providers: [
        provideAppCharts(),
        {
          provide: CurrencyService,
          useValue: {
            currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
            getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
            convert: (amount: number) => amount,
            amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) =>
              t.amountInBaseCurrency ?? t.amount,
            formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`,
          },
        },
        {
          provide: TranslationService,
          useValue: { ...createTranslationStub(), getIntlLocale: () => 'en-US' },
        },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        { provide: BreakpointObserver, useValue: { observe: () => breakpoint$.asObservable() } },
        { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MonthlyComparisonComponent);
  });

  it('shows the empty state instead of an empty chart with no rows', () => {
    render([]);

    const empty = el().querySelector('app-empty-state') as HTMLElement;
    expect(empty).not.toBeNull();
    expect(empty.textContent).toContain('reports.noDataAvailable');
    expect(empty.textContent).toContain('reports.addTransactionsToCompare');
    expect(el().querySelector('.monthly-comparison')).toBeNull();
    expect(el().querySelector('canvas')).toBeNull();
  });

  it("heads the empty state one level under the page's own heading", () => {
    render([]);

    const outline = headingOutline(el());
    expect(outline).toEqual(['h2 reports.noDataAvailable']);
  });

  it('offers Add Transaction from the empty state, through the quick-add seam, in words of its own', () => {
    const open = spyOn(TestBed.inject(QuickAddService), 'openAddTransaction');
    render([]);

    const empty = el().querySelector('app-empty-state');
    const action = empty?.querySelector<HTMLButtonElement>('button');
    expect(empty?.querySelector('p')?.textContent?.trim()).withContext('its sentence').toBe('reports.addTransactionsToCompare');
    expect(action?.textContent?.replace('add', '').trim()).withContext('its words').toBe('transactions.addTransaction');

    action?.click();

    expect(open).toHaveBeenCalledTimes(1);
  });

  it("titles both cards as h2, one level under the page's own heading", () => {
    render(mockTransactionSet);

    expect(headingOutline(el())).toEqual(['h2 reports.monthlyIncomeVsExpenses', 'h2 reports.monthlyDetails']);
  });

  it('always shows the two averages, formatted in the page currency', () => {
    render(mockTransactionSet);

    expect(statLabels()[0]).toContain('reports.avgMonthlyIncome');
    expect(statLabels()[1]).toContain('reports.avgMonthlyExpenses');
    expect(cardByLabel('reports.avgMonthlyIncome')?.querySelector('.stat-value')?.textContent)
      .toContain('USD 4750.00');
    expect(cardByLabel('reports.avgMonthlyExpenses')?.querySelector('.stat-value')?.textContent)
      .toContain('USD 250.00');
  });

  it("routes a yen amount through the account's currency formatter", () => {
    render(mockTransactionSet);
    fixture.componentInstance.currency = 'JPY';
    fixture.detectChanges();

    expect(cardByLabel('reports.avgMonthlyIncome')?.querySelector('.stat-value')?.textContent)
      .toContain('JPY 4750');
  });

  it('marks a profitable worst month positive, not negative', () => {
    render(mockTransactionSet);

    const worst = cardByLabel('reports.worstMonth') as HTMLElement;
    const detail = worst.querySelector('.stat-detail') as HTMLElement;
    expect(detail.textContent?.trim().startsWith('+')).toBeTrue();
    expect(detail.classList).toContain('detail-positive');
    expect(detail.classList).not.toContain('detail-negative');
  });

  it("shows the best month's deficit as a deficit when every month is in deficit", () => {
    render(
      [{ ...mockTransactionSet[0], id: 't8', amount: 345, amountInBaseCurrency: 345 }],
      [],
      { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) },
    );

    const detail = (cardByLabel('reports.bestMonth') as HTMLElement)
      .querySelector('.stat-detail') as HTMLElement;
    expect(detail.textContent?.trim())
      .withContext("the one month is the best and the worst at once, and no '+' stands before the formatter's minus")
      .toBe('USD -345.00');
    expect(detail.classList).toContain('detail-negative');
    expect(detail.classList).not.toContain('detail-positive');
  });

  it('keeps the best month a signed surplus when it is one', () => {
    render(mockTransactionSet);

    const detail = (cardByLabel('reports.bestMonth') as HTMLElement)
      .querySelector('.stat-detail') as HTMLElement;
    expect(detail.textContent?.trim()).toBe('+USD 4800.00');
    expect(detail.classList).toContain('detail-positive');
    expect(detail.classList).not.toContain('detail-negative');
  });

  it('marks a loss-making worst month negative', () => {
    render(
      [
        ...mockTransactionSet,
        {
          ...mockTransactionSet[0],
          id: 't9',
          amount: 9000,
          amountInBaseCurrency: 9000,
          date: Timestamp.fromDate(new Date(2024, 3, 10)),
        },
      ],
      [],
      { start: new Date(2024, 3, 1), end: new Date(2024, 5, 30) },
    );

    const detail = (cardByLabel('reports.worstMonth') as HTMLElement)
      .querySelector('.stat-detail') as HTMLElement;
    expect(detail.textContent?.trim()).toBe('USD -9000.00');
    expect(detail.classList).toContain('detail-negative');
  });

  it('draws the bar chart on a real canvas', () => {
    render(mockTransactionSet);

    const canvas = el().querySelector('canvas') as HTMLCanvasElement;
    expect(canvas).not.toBeNull();
    expect(canvas.getAttribute('ng-reflect-type') ?? fixture.componentInstance.chartType).toBe('bar');
    expect(fixture.componentInstance.chartData().datasets.length).toBeGreaterThan(0);
    expect(el().querySelectorAll('.mat-mdc-card-title')[0].textContent?.trim())
      .toBe('reports.monthlyIncomeVsExpenses');
  });

  it("names its canvas an image by its card's heading, and describes it by the Monthly Details table shown with it", () => {
    render(mockTransactionSet);

    const canvas = el().querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.getAttribute('role')).toBe('img');
    expect(accessibleName(canvas)).toBe('reports.monthlyIncomeVsExpenses');
    const described = canvas.getAttribute('aria-describedby');
    expect(described).withContext('described by an element').toBeTruthy();
    expect(document.getElementById(described!)).withContext('that is in the document').not.toBeNull();
    expect(accessibleDescription(canvas)).toBe('reports.monthlyDetails');
  });

  it("draws each legend swatch from its series' own fill and edge: plain, hatched, hollow and hatched over nothing", () => {
    render(mockTransactionSet, mockPriorYearSet);
    const chart = Chart.getChart(el().querySelector('canvas') as HTMLCanvasElement) as Chart<'bar'>;
    const items = chart.legend!.legendItems!;

    expect(items.length).toBe(4);
    expect(typeof items[0].fillStyle).withContext('income swatch').toBe('string');
    expect(items[1].fillStyle).withContext('expenses swatch').toBeInstanceOf(CanvasPattern);
    expect(pixelsOf(paintedPixels(items[2].fillStyle)).every(pixel => pixel[3] === 0))
      .withContext("last year's income swatch is hollow")
      .toBeTrue();
    expect(items[3].fillStyle).withContext("last year's expenses swatch").toBeInstanceOf(CanvasPattern);
    expect(items.map(item => item.lineWidth)).withContext('swatch edges').toEqual([1, 1, 2, 2]);
  });

  it("paints the bottom edge of last year's hollow income bar, on the axis, and nothing inside it", async () => {
    const holder = fixture.nativeElement as HTMLElement;
    holder.style.cssText = 'display: block; inline-size: 800px;';
    document.body.appendChild(holder);
    try {
      render(mockTransactionSet, mockPriorYearSet);
      const canvas = el().querySelector('.chart-container canvas') as HTMLCanvasElement;
      const chart = Chart.getChart(canvas) as Chart<'bar'>;
      chart.resize();
      chart.update('none');
      const palette = TestBed.inject(ChartThemeService).palette();
      const edge = colourChannels(palette.incomeEdge);
      const bars = chart.getDatasetMeta(2).data.map(bar => bar.getProps(['x', 'y', 'base', 'width'], true));
      const bar = bars.find(props => props['base'] - props['y'] > 24)!;
      expect(bar).withContext('a bar of last year tall enough to read inside').toBeDefined();
      const ratio = chart.currentDevicePixelRatio;
      chart.draw();
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      const at = (x: number, y: number): [number, number, number, number] => {
        const [r, g, b, a] = context.getImageData(Math.round(x * ratio), Math.round(y * ratio), 1, 1).data;
        return [r, g, b, a];
      };

      expect(isNear(at(bar['x'], bar['y']), edge, 24)).withContext('the top edge').toBeTrue();
      expect(isNear(at(bar['x'], bar['base'] - 1), edge, 24)).withContext('the bottom edge, on the axis').toBeTrue();
      const inside = Array.from({ length: Math.floor(bar['base'] - bar['y']) - 8 }, (_, row) => at(bar['x'], bar['y'] + 4 + row));
      expect(inside.filter(pixel => isNear(pixel, edge, 24)).length).withContext('rows inside the edge painted in its colour').toBe(0);
      expect(inside.filter(pixel => pixel[3] === 0).length)
        .withContext('rows inside the edge that are clear, all but the grid lines behind the bar')
        .toBeGreaterThan(inside.length * 0.9);
    } finally {
      holder.remove();
    }
  });

  it('renders one table row per month', () => {
    render(mockTransactionSet);

    expect(bodyRows().length).toBe(2);
    expect(headers()).toEqual([
      'common.month', 'common.income', 'common.totalExpenses', 'common.balance', 'reports.trend',
    ]);
  });

  it('adds the year-over-year column only when there is a year behind it', () => {
    render(mockTransactionSet);
    expect(headers()).not.toContain('reports.yoyChange');

    render(mockTransactionSet, mockPriorYearSet);
    expect(headers()).toContain('reports.yoyChange');
  });

  it('drops the trend and year-over-year columns on a phone', () => {
    render(mockTransactionSet, mockPriorYearSet);
    breakpoint$.next(breakpointState(true));
    fixture.detectChanges();

    expect(headers()).toEqual([
      'common.month', 'common.income', 'common.totalExpenses', 'common.balance',
    ]);
  });

  describe("when last year's figures could not be loaded (#640)", () => {
    const failed = () => el().querySelector('.prior-year-failed') as HTMLElement | null;

    function renderFailed(phone: boolean): void {
      breakpoint$.next(breakpointState(phone));
      fixture.componentRef.setInput('priorYearFailed', true);
      render(mockTransactionSet);
    }

    for (const [where, phone] of [['on a desktop', false], ['on a phone, where the column is never drawn', true]] as const) {
      it(`says so, with a Retry, under the Monthly Details heading and over the table, ${where}`, () => {
        renderFailed(phone);

        const content = el().querySelector('.table-card mat-card-content') as HTMLElement;
        expect(failed()?.parentElement).withContext("the sentence's place").toBe(content);
        expect(content.firstElementChild).withContext("the card's first line under its heading").toBe(failed());
        expect(failed()?.nextElementSibling?.classList).withContext('what follows it').toContain('table-container');
        expect(failed()?.querySelector('[role="alert"]')?.textContent?.trim()).toBe('reports.priorYearLoadFailed');
        expect(failed()?.querySelector('button')?.textContent).toContain('common.retry');
        expect(headers()).withContext('the column heads').not.toContain('reports.yoyChange');
        expect(bodyRows().length).withContext("the period's rows, still drawn").toBe(2);
      });
    }

    it('says nothing until it is told the read failed, with a year behind it or without', () => {
      render(mockTransactionSet);
      expect(failed()).withContext('with no rows a year ago').toBeNull();

      render(mockTransactionSet, mockPriorYearSet);
      expect(failed()).withContext('with rows a year ago').toBeNull();
    });

    it('says nothing in the empty state, where there is no month to compare', () => {
      fixture.componentRef.setInput('priorYearFailed', true);
      render([]);

      expect(el().querySelector('app-empty-state')).not.toBeNull();
      expect(failed()).toBeNull();
    });

    it('asks the page to read the year before again when its Retry is pressed', () => {
      const asked = jasmine.createSpy('retryPriorYear');
      fixture.componentInstance.retryPriorYear.subscribe(asked);
      renderFailed(false);

      failed()!.querySelector<HTMLButtonElement>('button')!.click();

      expect(asked).toHaveBeenCalledTimes(1);
    });

    it('leaves the sentence once the page says the read is no longer failed', () => {
      renderFailed(false);

      fixture.componentRef.setInput('priorYearFailed', false);
      render(mockTransactionSet, mockPriorYearSet);

      expect(failed()).toBeNull();
      expect(headers()).toContain('reports.yoyChange');
    });
  });

  it('reads a rise in expenses as negative while the same rise in income is positive', () => {
    render([
      ...mockTransactionSet,
      {
        ...mockTransactionSet[0],
        id: 't5',
        amount: 400,
        amountInBaseCurrency: 400,
        date: Timestamp.fromDate(new Date(2024, 5, 20)),
      },
    ]);

    const june = bodyRows()[1];
    const income = june.querySelector('.income-cell .change-indicator') as HTMLElement;
    const expense = june.querySelector('.expense-cell .change-indicator') as HTMLElement;

    expect(income.querySelector('mat-icon')?.textContent?.trim()).toBe('arrow_upward');
    expect(income.classList).toContain('positive');
    expect(expense.querySelector('mat-icon')?.textContent?.trim()).toBe('arrow_upward');
    expect(expense.classList).toContain('negative');
    expect(june.querySelector('.trend-icon')?.textContent?.trim()).toBe('trending_up');
  });

  it('reads a fall in expenses as positive, the same arrow the other way', () => {
    render(mockTransactionSet);

    const june = bodyRows()[1];
    const expense = june.querySelector('.expense-cell .change-indicator') as HTMLElement;

    expect(expense.querySelector('mat-icon')?.textContent?.trim()).toBe('arrow_downward');
    expect(expense.classList).toContain('positive');
    expect(june.querySelector('.trend-icon')?.textContent?.trim()).toBe('trending_down');
  });

  it('shows an em-dash rather than a change on the first month', () => {
    render(mockTransactionSet);

    const first = bodyRows()[0];
    expect(first.querySelector('.change-indicator')).toBeNull();
    expect(first.querySelector('.no-data')?.textContent?.trim()).toBe('—');
  });

  it('signs a surplus balance and classes it positive', () => {
    render(mockTransactionSet);

    const balance = bodyRows()[0].querySelectorAll('td[mat-cell]')[3] as HTMLElement;
    expect(balance.textContent?.trim().startsWith('+')).toBeTrue();
    expect(balance.classList).toContain('positive');
  });

  it("lets the keys reach the table a phone scrolls sideways, as a region named by its card's title", async () => {
    const host = el();
    host.style.width = '287px';
    document.body.appendChild(host);
    try {
      render(mockTransactionSet);
      TestBed.tick();
      const scroller = host.querySelector('.table-container') as HTMLElement;

      expect(scroller.scrollWidth)
        .withContext('the 500px table runs past its container, so the container scrolls')
        .toBeGreaterThan(scroller.clientWidth);
      expect(scroller.tabIndex).withContext('a tab stop of its own, since nothing in the table takes focus').toBe(0);
      expect(scroller.getAttribute('role')).withContext('role').toBe('region');
      expect(accessibleName(scroller)).withContext("named by the table card's title").toBe('reports.monthlyDetails');

      const results = await runRefusingSkips(scroller, {
        ...axeOptions(),
        runOnly: { type: 'rule', values: ['scrollable-region-focusable'] },
      });
      expect(summarizeViolations(results)).withContext('axe on the scroller').toEqual([]);
    } finally {
      host.remove();
    }
  });

  it("scrolls Monthly Details to Balance on End and back to Month on Home, in a 287px host with a phone's columns, each key cancelled so the page behind the table stays put", () => {
    const host = el();
    host.style.width = '287px';
    document.body.appendChild(host);
    try {
      breakpoint$.next(breakpointState(true));
      render(mockTransactionSet);
      TestBed.tick();
      const scroller = host.querySelector('.table-container') as HTMLElement;
      const column = (name: string) =>
        Array.from(scroller.querySelectorAll('th[mat-header-cell]')).find(th => th.textContent?.trim() === name) as HTMLElement;
      const month = column('common.month');
      const balance = column('common.balance');
      const container = () => scroller.getBoundingClientRect();
      const reach = scroller.scrollWidth - scroller.clientWidth;

      expect(headers())
        .withContext("a phone's columns, Balance the last")
        .toEqual(['common.month', 'common.income', 'common.totalExpenses', 'common.balance']);
      expect(reach).withContext('the table, at least 500px wide, runs past its container').toBeGreaterThan(1);
      expect(scroller.scrollHeight)
        .withContext('the container has nothing to scroll downward, so the browser gives End and Home to the page')
        .toBeLessThanOrEqual(scroller.clientHeight);
      expect(scroller.tabIndex).withContext('a tab stop').toBe(0);
      expect(accessibleName(scroller)).withContext("named by the card's title").toBe('reports.monthlyDetails');
      expect(balance.getBoundingClientRect().right)
        .withContext("Balance's far edge before any key, out past the container's")
        .toBeGreaterThan(container().right + 1);

      scroller.focus();
      expect(document.activeElement).withContext('focus, on the region').toBe(scroller);

      const end = pressKey(scroller, 'End');
      expect(end.defaultPrevented).withContext('End, cancelled').toBeTrue();
      expect(scroller.scrollLeft).withContext('End: scrollWidth less clientWidth').toBe(reach);
      expect(balance.getBoundingClientRect().right)
        .withContext("Balance's far edge, inside the container's")
        .toBeLessThanOrEqual(container().right + 0.5);
      expect(balance.getBoundingClientRect().left)
        .withContext("Balance's near edge, inside it too: the column is whole")
        .toBeGreaterThanOrEqual(container().left - 0.5);

      const home = pressKey(scroller, 'Home');
      expect(home.defaultPrevented).withContext('Home, cancelled').toBeTrue();
      expect(scroller.scrollLeft).withContext('Home').toBe(0);
      expect(month.getBoundingClientRect().left)
        .withContext("Month's near edge, inside the container's")
        .toBeGreaterThanOrEqual(container().left - 0.5);
    } finally {
      host.remove();
    }
  });

  it("draws the app's focus outline whole round the Monthly Details region a key focused in a 287px host: nothing round the container cuts it", () => {
    const host = el();
    host.style.width = '287px';
    document.body.appendChild(host);
    try {
      render(mockTransactionSet);
      TestBed.tick();
      const scroller = host.querySelector('.table-container') as HTMLElement;

      TestBed.inject(FocusMonitor).focusVia(scroller, 'keyboard');
      expect(document.activeElement).withContext('focus took').toBe(scroller);
      expect(scroller.matches(':focus-visible')).withContext('focused as a key press does').toBeTrue();
      const focused = getComputedStyle(scroller);
      expect({
        style: focused.outlineStyle,
        width: focused.outlineWidth,
        offset: focused.outlineOffset,
        colour: focused.outlineColor,
      })
        .withContext("the app's own outline, 2px wide and 2px outside the container, in --color-primary")
        .toEqual({ style: 'solid', width: '2px', offset: '2px', colour: tokenValue('--color-primary') });
      expect(outlineClippedBy(scroller)).withContext('the ancestors that cut the outline').toEqual([]);
    } finally {
      host.remove();
    }
  });

  it('gives the Monthly Details table no tab stop, no role and no name in a 1280px host, where it fits in the widest face a run draws it in, and takes no key there; the same table becomes a region when the host narrows to 287px and gives that up when it widens', async () => {
    const host = el();
    host.style.width = '1280px';
    document.body.appendChild(host);
    try {
      render(mockTransactionSet);
      TestBed.tick();
      const scroller = host.querySelector('.table-container') as HTMLElement;
      const given = () => ['tabindex', 'role', 'aria-labelledby'].map(name => scroller.getAttribute(name));

      expect(host.getBoundingClientRect().width).withContext("the host's own width, whatever the window's").toBe(1280);
      expect(scroller.scrollWidth).withContext('the table, inside its container').toBeLessThanOrEqual(scroller.clientWidth);
      expect(given()).withContext('at the first render').toEqual([null, null, null]);
      expect(scroller.tabIndex).withContext('no tab stop').toBe(-1);
      for (const key of ['End', 'Home'] as const) {
        expect(pressKey(scroller, key).defaultPrevented).withContext(`${key}, left to the page`).toBeFalse();
      }
      const results = await runRefusingSkips(scroller, {
        ...axeOptions(),
        runOnly: { type: 'rule', values: ['scrollable-region-focusable'] },
      });
      expect(summarizeViolations(results)).withContext('axe on the container').toEqual([]);

      host.style.width = '287px';
      await afterTwoFrames();
      expect(scroller.scrollWidth).withContext('at 287px the table runs past its container').toBeGreaterThan(scroller.clientWidth + 1);
      expect(given()).withContext('narrowed to 287px').toEqual(['0', 'region', 'monthly-details-title']);

      host.style.width = '1280px';
      await afterTwoFrames();
      expect(given()).withContext('widened again').toEqual([null, null, null]);
    } finally {
      host.remove();
    }
  });

  it('draws the bars in the palette of the theme on screen, and redraws them when it flips', () => {
    render(mockTransactionSet);
    const chartTheme = TestBed.inject(ChartThemeService);

    for (const scheme of AUDIT_SCHEMES) {
      withScheme(TestBed.inject(ThemeService), scheme, () => {
        fixture.detectChanges();
        const chart = Chart.getChart(el().querySelector('canvas') as HTMLCanvasElement) as Chart<'bar'>;
        const palette = chartTheme.palette();
        expect(chart.data.datasets.map(d => d.borderColor))
          .withContext(`${scheme} edges`)
          .toEqual([palette.incomeEdge, palette.expenseEdge]);
        const [income, expenses] = chart.data.datasets;
        expect(income.backgroundColor).withContext(`${scheme} income fill`).toBe(hexToRgba(palette.income, 0.8));
        expect(expenses.backgroundColor).withContext(`${scheme} expenses fill`).toBeInstanceOf(CanvasPattern);
        expect(countNear(paintedPixels(expenses.backgroundColor), colourChannels(palette.expenseEdge)))
          .withContext(`${scheme} expenses hatch`)
          .toBeGreaterThan(0);
      });
    }
  });

  describe('colours, as painted', () => {
    const THEMES = ['light', 'dark'] as const;

    it('paints the column headers and the dash of the first month in --text-muted at AA or better on the table, in both themes', () => {
      render(mockTransactionSet);
      const columns = Array.from(el().querySelectorAll('th[mat-header-cell]')) as HTMLElement[];
      expect(columns.length).withContext('the header cells').toBe(5);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          columns.forEach(th =>
            expectPainted(th, '--text-muted', `${theme} ${th.textContent?.trim()} header`)
          );
          expectPainted(bodyRows()[0].querySelector('.no-data'), '--text-muted', `${theme} dash`);
        });
      }
    });

    it("keeps both cards' titles in the tab's own size and weight on the h2 that carries them, in both themes", () => {
      render(mockTransactionSet);
      const titles = Array.from(el().querySelectorAll<HTMLElement>('.mat-mdc-card-title'));
      expect(titles.length).withContext('the chart and the table titles').toBe(2);
      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          for (const title of titles) {
            const style = getComputedStyle(title);
            const at = `${theme} ${title.textContent?.trim()}`;
            expect(style.fontSize).withContext(`${at}: size`).toBe(tokenValue('--text-lg', 'font-size'));
            expect(style.fontWeight).withContext(`${at}: weight`).toBe('600');
            expect(style.lineHeight)
              .withContext(`${at}: line height, Material's own for a card title`)
              .toBe(tokenValue('--mat-sys-title-large-line-height', 'line-height'));
            expect(style.margin).withContext(`${at}: margin`).toBe('0px');
            expect(style.color).withContext(`${at}: colour`).toBe(tokenValue('--text-primary'));
          }
        });
      }
    });
  });
});

describe('MonthlyComparisonComponent, its Monthly Details headers in the three catalogs', () => {
  const HEADS = { en: 'Month', ja: '月', tc: '月份' } as const;

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`heads the month column "${HEADS[locale]}" in ${locale}, a column of months and not this month`, async () => {
      await TestBed.configureTestingModule({
        imports: [MonthlyComparisonComponent],
        providers: [
          provideAppCharts(),
          {
            provide: CurrencyService,
            useValue: {
              currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
              getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
              convert: (amount: number) => amount,
              amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount,
              formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`,
            },
          },
          { provide: TranslationService, useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] } },
          { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
          { provide: BreakpointObserver, useValue: { observe: () => new BehaviorSubject(breakpointState(false)).asObservable() } },
          provideNoMotion(),
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(MonthlyComparisonComponent);
      fixture.componentInstance.transactions = mockTransactionSet;
      fixture.componentInstance.currency = 'USD';
      fixture.componentInstance.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();

      const first = (fixture.nativeElement as HTMLElement).querySelector('.monthly-table th[mat-header-cell]');
      expect(first?.textContent?.trim()).toBe(HEADS[locale]);
    });
  }
});

describe("MonthlyComparisonComponent, the sentence for last year's figures in the three catalogs (#640)", () => {
  const WORDS = {
    en: "Couldn't load last year's figures to compare with",
    ja: '比較に使う前年の数値を読み込めませんでした',
    tc: '無法載入用來比較的去年數字',
  } as const;
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";

  afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`reads "${WORDS[locale]}" in ${locale}, and wraps whole with its Retry inside the card in a 320px page at text size 1.3`, async () => {
      await TestBed.configureTestingModule({
        imports: [MonthlyComparisonComponent],
        providers: [
          provideAppCharts(),
          {
            provide: CurrencyService,
            useValue: {
              currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
              getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
              convert: (amount: number) => amount,
              amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount,
              formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`,
            },
          },
          { provide: TranslationService, useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] } },
          { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
          { provide: BreakpointObserver, useValue: { observe: () => new BehaviorSubject(breakpointState(true)).asObservable() } },
          { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') },
          provideNoMotion(),
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(MonthlyComparisonComponent);
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = '288px';
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-medium-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      document.body.appendChild(host);
      try {
        fixture.componentInstance.transactions = mockTransactionSet;
        fixture.componentInstance.currency = 'USD';
        fixture.componentInstance.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
        fixture.componentRef.setInput('priorYearFailed', true);
        fixture.detectChanges();

        const alert = host.querySelector('.prior-year-failed [role="alert"]') as HTMLElement;
        const button = host.querySelector('.prior-year-failed button') as HTMLElement;
        const card = (host.querySelector('.table-card mat-card-content') as HTMLElement).getBoundingClientRect();
        expect(alert.textContent?.trim()).toBe(WORDS[locale]);
        expect(getComputedStyle(alert).fontFamily).withContext('the face pinned').toContain('Verdana');
        expect(alert.scrollWidth).withContext('the sentence, clipped sideways').toBeLessThanOrEqual(alert.clientWidth);
        for (const [name, box] of [['the sentence', alert.getBoundingClientRect()], ['the Retry', button.getBoundingClientRect()]] as const) {
          expect(box.left).withContext(`${name}, inside the card's start`).toBeGreaterThanOrEqual(card.left - 0.5);
          expect(box.right).withContext(`${name}, inside the card's end`).toBeLessThanOrEqual(card.right + 0.5);
        }
        const text = alert.firstChild as Text;
        const words = WORDS[locale];
        let at = 0;
        for (const word of words.split(' ')) {
          const start = text.data.indexOf(word, at);
          const range = document.createRange();
          range.setStart(text, start);
          range.setEnd(text, start + word.length);
          const tops = new Set(Array.from(range.getClientRects()).map(rect => Math.round(rect.top)));
          if (locale === 'en') expect(tops.size).withContext(`lines "${word}" stands on`).toBe(1);
          at = start + word.length;
        }
        expect(button.getBoundingClientRect().top)
          .withContext('the Retry, below the sentence')
          .toBeGreaterThanOrEqual(alert.getBoundingClientRect().bottom - 0.5);
      } finally {
        host.remove();
      }
    });
  }
});

describe('MonthlyComparisonComponent, a month that did not change', () => {
  const CHANGES = [
    ['the income on the month before', '.income-cell'],
    ['the expenses on the month before', '.expense-cell'],
    ['the trend', '.mat-column-change'],
    ['the expenses on the year before', '.yoy-cell'],
  ] as const;

  /** May and June with `june` over May's 10,000 of each kind, and June a year before at 10,000 of expenses. */
  function render(locale: 'en' | 'ja' | 'tc', june: number): ComponentFixture<MonthlyComparisonComponent> {
    TestBed.configureTestingModule({
      imports: [MonthlyComparisonComponent],
      providers: [
        provideAppCharts(),
        {
          provide: CurrencyService,
          useValue: {
            currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
            getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
            convert: (amount: number) => amount,
            amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount,
            formatCurrency: (amount: number, code: string) => `${code} ${amount.toFixed(2)}`,
          },
        },
        { provide: TranslationService, useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] } },
        { provide: BreakpointObserver, useValue: { observe: () => new BehaviorSubject(breakpointState(false)).asObservable() } },
        { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') },
        provideNoMotion(),
      ],
    });
    const row = (id: string, type: Transaction['type'], amount: number, date: Date): Transaction => ({
      ...mockTransactionSet[0], id, type, amount, amountInBaseCurrency: amount, date: Timestamp.fromDate(date),
    });
    const fixture = TestBed.createComponent(MonthlyComparisonComponent);
    fixture.componentInstance.transactions = [
      row('may-in', 'income', 10000, new Date(2024, 4, 3)),
      row('may-out', 'expense', 10000, new Date(2024, 4, 3)),
      row('june-in', 'income', june, new Date(2024, 5, 3)),
      row('june-out', 'expense', june, new Date(2024, 5, 3)),
    ];
    fixture.componentInstance.priorYearTransactions = [row('last-june', 'expense', 10000, new Date(2023, 5, 3))];
    fixture.componentInstance.currency = 'USD';
    fixture.componentInstance.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
    fixture.detectChanges();
    return fixture;
  }

  const juneCell = (fixture: ComponentFixture<MonthlyComparisonComponent>, at: string): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelectorAll('tr[mat-row]')[1].querySelector<HTMLElement>(at)!;

  for (const [locale, words] of [['en', 'No change'], ['ja', '変化なし'], ['tc', '沒有變化']] as const) {
    for (const june of [10000, 10004, 9996]) {
      it(`says so in words, with no arrow, no figure and no verdict, for ${june} after 10000, in ${locale}`, () => {
        const fixture = render(locale, june);

        for (const [name, at] of CHANGES) {
          const cell = juneCell(fixture, at);
          const said = cell.querySelector('.unchanged');
          expect(said?.textContent?.trim()).withContext(`${name}, read and shown`).toBe(words);
          expect(cell.textContent).withContext(`${name}: a percent`).not.toContain('%');
          expect(cell.querySelector('mat-icon, [aria-hidden]')).withContext(`${name}: an arrow, or words hidden from a reader`).toBeNull();
          expect(cell.querySelector('.positive, .negative')).withContext(`${name}: a verdict`).toBeNull();
        }
      });
    }
  }

  it('keeps the words on one line in every cell', () => {
    const fixture = render('en', 10000);

    for (const [name, at] of CHANGES) {
      expect(getComputedStyle(juneCell(fixture, at).querySelector('.unchanged')!).whiteSpace).withContext(name).toBe('nowrap');
    }
  });

  it('still draws the smallest change it can state, a tenth of a percent, as the rise or the fall it is', () => {
    for (const [june, arrow, trend, income, expense] of [
      [10010, 'arrow_upward', 'trending_up', 'positive', 'negative'],
      [9990, 'arrow_downward', 'trending_down', 'negative', 'positive'],
    ] as const) {
      TestBed.resetTestingModule();
      const fixture = render('en', june);
      for (const [name, at] of CHANGES) {
        const cell = juneCell(fixture, at);
        const icon = cell.querySelector('mat-icon');
        const verdict = cell.querySelector('.positive, .negative');
        expect(cell.querySelector('.unchanged')).withContext(`${june}, ${name}`).toBeNull();
        expect(icon?.textContent?.trim()).withContext(`${june}, ${name}`).toBe(at === '.mat-column-change' ? trend : arrow);
        expect(verdict?.classList).withContext(`${june}, ${name}`).toContain(at === '.income-cell' ? income : expense);
        if (at !== '.mat-column-change') expect(cell.textContent).withContext(`${june}, ${name}`).toContain('0.1%');
      }
    }
  });

  it('paints it in --text-secondary, at AA, in the four palettes', () => {
    const fixture = render('en', 10000);
    document.body.appendChild(fixture.nativeElement);
    try {
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          for (const [change, at] of CHANGES) {
            expectPainted(juneCell(fixture, at).querySelector('.unchanged'), '--text-secondary', `${change}, ${name}`);
          }
        });
      }
    } finally {
      fixture.nativeElement.remove();
    }
  });
});

describe('MonthlyComparisonComponent, Monthly Details with its change rounded as the app rounds it, in a narrowed host (#671)', () => {
  /**
   * The faces Monthly Details is read in as the app prints it: the change
   * beside a figure goes through the real number format, to one decimal, and
   * the figures through a currency format. The cases above stand an echo in
   * for `localeNumber`, which prints the change as the division left it,
   * *11.11111111111111%*, in a table that needs 973px in a Mac's face and
   * 1070px on the runner, and says nothing about the app's (#671). Each case
   * here holds the width in two readings: the table's computed least width
   * is 500px, and what it needs in a 500px container is under 680px. It
   * needs 600px in Verdana and 537px in Arial; DejaVu Sans, the runner's
   * face, has Verdana's figures and letters a little wider, and the padding
   * between cells does not grow with a face, so a tenth more, 660px, is the
   * most it can ask and 680px leaves it room while failing a column added
   * or a change printed long. The two later widths, one past what the table
   * needs and 8px short of it, hold no width: they are found from the
   * measurement and test only that the scroll region is given and taken
   * away as the table fits, in whatever face.
   */
  const FACES = ['Verdana', 'Arial', "'DejaVu Sans'"] as const;
  const HOST_PX = 640;

  for (const face of FACES) {
    it(`prints the change to one decimal, keeps its 500px least width and needs under 680px, is a scroll region where it does not fit and none in a container as wide as it needs, in ${face}`, async () => {
      if (!faceInstalled(face)) pending(`${face} is not installed on this machine`);
      const pinned = `${face}, sans-serif`;
      await TestBed.configureTestingModule({
        imports: [MonthlyComparisonComponent],
        providers: [
          provideAppCharts(),
          {
            provide: CurrencyService,
            useValue: {
              currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
              getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
              convert: (amount: number) => amount,
              amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount,
              formatCurrency: (amount: number, code: string) =>
                new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount),
            },
          },
          { provide: TranslationService, useValue: { ...catalogTranslationStub('en'), getIntlLocale: () => INTL_LOCALES.en } },
          { provide: BreakpointObserver, useValue: { observe: () => new BehaviorSubject(breakpointState(false)).asObservable() } },
          { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') },
          provideNoMotion(),
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(MonthlyComparisonComponent);
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${HOST_PX}px`;
      host.style.fontFamily = pinned;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-medium-font', '--mat-sys-label-large-font', '--mat-sys-title-small-font']) {
        host.style.setProperty(token, pinned);
      }
      document.body.appendChild(host);
      try {
        fixture.componentInstance.transactions = mockTransactionSet;
        fixture.componentInstance.currency = 'USD';
        fixture.componentInstance.dateRange = { start: new Date(2024, 4, 1), end: new Date(2024, 5, 30) };
        fixture.detectChanges();
        TestBed.tick();
        const scroller = host.querySelector('.table-container') as HTMLElement;
        const table = host.querySelector('table.monthly-table') as HTMLElement;
        const around = HOST_PX - scroller.clientWidth;
        const given = () => ['tabindex', 'role', 'aria-labelledby'].map(name => scroller.getAttribute(name));
        const containerOf = async (width: number): Promise<void> => {
          host.style.width = `${width + around}px`;
          await afterTwoFrames();
          expect(scroller.clientWidth).withContext(`the container, set to ${width}px`).toBe(width);
        };

        const changes = Array.from(host.querySelectorAll<HTMLElement>('.change-indicator')).map(indicator =>
          Array.from(indicator.childNodes).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent?.trim()).join('')
        );
        expect(changes).withContext("June's income and expenses against May's, each to one decimal").toEqual(['11.1%', '-33.3%']);
        for (const cell of Array.from(table.querySelectorAll<HTMLElement>('th, td, .change-indicator'))) {
          expect(getComputedStyle(cell).fontFamily).withContext(`the face pinned on ${cell.tagName} ${cell.textContent?.trim()}`).toBe(pinned.replace(/'/g, '"'));
        }

        expect(getComputedStyle(table).minWidth).withContext("the table's least width").toBe('500px');
        await containerOf(500);
        const needed = scroller.scrollWidth;
        expect(needed).withContext('the table needs more than its least width, 500px').toBeGreaterThan(500);
        expect(needed).withContext('and little more than the 600px it takes in Verdana, far from the 973px the echoed change took').toBeLessThan(680);
        expect(given()).withContext('at 500px the table scrolls sideways, a region the keyboard reaches').toEqual(['0', 'region', 'monthly-details-title']);

        await containerOf(needed + 1);
        expect(scroller.scrollWidth).withContext('in a container as wide as it needs, the table is inside it').toBeLessThanOrEqual(scroller.clientWidth);
        expect(given()).withContext('and is no region').toEqual([null, null, null]);

        await containerOf(needed - 8);
        expect(scroller.scrollWidth).withContext('8px narrower, it runs past its container').toBeGreaterThan(scroller.clientWidth + 1);
        expect(given()).withContext('and is a region again').toEqual(['0', 'region', 'monthly-details-title']);
      } finally {
        host.remove();
      }
    });
  }
});
