import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { Timestamp } from '@angular/fire/firestore';
import { Chart } from 'chart.js';

import { SpendingAnalysisComponent } from './spending-analysis.component';
import { ChartDataTableComponent } from '../../../shared/components/chart-data-table/chart-data-table.component';
import { provideAppCharts } from '../../../core/config/chart.config';
import { Transaction, Category } from '../../../models';
import { CurrencyService } from '../../../core/services/currency.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { INTL_LOCALES, SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { ChartThemeService, hexToRgba } from '../../../core/services/chart-theme.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  AUDIT_SCHEMES,
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  createTranslationStub,
  expectPainted,
  headingOutline,
  provideNoMotion,
  settleAnimations,
  tokenValue,
  withScheme,
  withTheme,
} from '../../../core/services/testing';

describe('SpendingAnalysisComponent', () => {
  let component: SpendingAnalysisComponent;
  let fixture: ComponentFixture<SpendingAnalysisComponent>;
  let localeFormat: jasmine.SpyObj<LocaleFormatService>;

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

  const mockTransactions: Transaction[] = [
    {
      id: 't1',
      userId: 'user1',
      type: 'expense',
      amount: 100,
      amountInBaseCurrency: 100,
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
      description: 'Monthly Salary',
      date: Timestamp.fromDate(new Date(2024, 5, 1)),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      isRecurring: false
    }
  ];

  let nextTxId = 0;
  function makeTransaction(type: 'income' | 'expense', amount: number, date: Date): Transaction {
    nextTxId += 1;
    return {
      id: `tx-${nextTxId}`,
      userId: 'user1',
      type,
      amount,
      amountInBaseCurrency: amount,
      exchangeRate: 1,
      currency: 'USD',
      categoryId: type === 'income' ? 'cat2' : 'cat1',
      description: type,
      date: Timestamp.fromDate(date),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      isRecurring: false
    };
  }

  const mockCurrencyService = {
    currencies: signal([
      { code: 'USD', name: 'US Dollar', symbol: '$' },
      { code: 'TWD', name: 'New Taiwan Dollar', symbol: 'NT$' }
    ]),
    getCurrencyInfo: (code: string) => {
      const currencies = [
        { code: 'USD', name: 'US Dollar', symbol: '$' },
        { code: 'TWD', name: 'New Taiwan Dollar', symbol: 'NT$' }
      ];
      return currencies.find(c => c.code === code);
    },
    convert: (amount: number) => amount,
    amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) =>
      t.amountInBaseCurrency ?? t.amount,
    formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`
  };

  const mockTranslationService = {
    t: (key: string) => {
      const translations: Record<string, string> = {
        'common.income': 'Income',
        'common.totalExpenses': 'Expenses'
      };
      return translations[key] || key;
    },
    getIntlLocale: () => 'en-US'
  };

  beforeEach(async () => {
    localeFormat = jasmine.createSpyObj('LocaleFormatService', ['formatNumber']);
    localeFormat.formatNumber.and.callFake((value, digits) => `N(${value}|${digits ?? ''})`);

    await TestBed.configureTestingModule({
      imports: [SpendingAnalysisComponent],
      providers: [
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: LocaleFormatService, useValue: localeFormat },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(SpendingAnalysisComponent, {
        set: {
          template: '<div></div>',
          providers: [{ provide: CurrencyService, useValue: mockCurrencyService }]
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(SpendingAnalysisComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('with no data', () => {
    beforeEach(() => {
      component.transactions = [];
      component.categories = [];
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should return false for hasData', () => {
      expect(component.hasData()).toBeFalse();
    });

    it('should compute totalIncome as 0', () => {
      expect(component.totalIncome()).toBe(0);
    });

    it('should compute totalExpenses as 0', () => {
      expect(component.totalExpenses()).toBe(0);
    });

    it('should compute savingsRate as 0', () => {
      expect(component.savingsRate()).toBe(0);
    });
  });

  describe('with transaction data', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should return true for hasData', () => {
      expect(component.hasData()).toBeTrue();
    });

    it('should compute totalIncome correctly', () => {
      expect(component.totalIncome()).toBe(5000);
    });

    it('should compute totalExpenses correctly', () => {
      expect(component.totalExpenses()).toBe(100);
    });

    it('should compute netSavings correctly', () => {
      expect(component.netSavings()).toBe(4900);
    });

    it('should compute savingsRate correctly', () => {
      expect(component.savingsRate()).toBe(98);
    });
  });

  describe('topCategories', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should return top expense categories', () => {
      const top = component.topCategories();
      expect(top.length).toBeGreaterThan(0);
      expect(top[0].categoryId).toBe('cat1');
    });

    it('should calculate percentage correctly', () => {
      const top = component.topCategories();
      expect(top[0].percentage).toBe(100);
    });

    it('should include category name and color', () => {
      const top = component.topCategories();
      expect(top[0].name).toBe('Food & Drinks');
      expect(top[0].color).toBe('#FF5722');
    });

    it('breaks a tie at rank five by category id', () => {
      const expenseIn = (categoryId: string, amount: number): Transaction => ({
        ...makeTransaction('expense', amount, new Date(2024, 5, 10)),
        categoryId,
      });
      component.transactions = [
        expenseIn('rank_1', 90),
        expenseIn('tie_b', 20),
        expenseIn('rank_2', 70),
        expenseIn('rank_3', 50),
        expenseIn('tie_a', 20),
        expenseIn('rank_4', 30),
      ];

      expect(component.topCategories().map(c => c.categoryId))
        .toEqual(['rank_1', 'rank_2', 'rank_3', 'rank_4', 'tie_a']);
    });
  });

  describe('chartData', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should have labels', () => {
      const data = component.chartData();
      expect(data.labels).toBeDefined();
      expect(data.labels!.length).toBeGreaterThan(0);
    });

    it('should have income and expense datasets', () => {
      const data = component.chartData();
      expect(data.datasets.length).toBe(2);
      expect(data.datasets[0].label).toBe('Income');
      expect(data.datasets[1].label).toBe('Expenses');
    });

    it('draws each line in its series edge over a faint fill of the series colour, in the theme on screen', () => {
      const chartTheme = TestBed.inject(ChartThemeService);
      const drawn = new Set<unknown>();
      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          const palette = chartTheme.palette();
          const [income, expense] = component.chartData().datasets;

          expect(income.borderColor).withContext(`${scheme} income edge`).toBe(palette.incomeEdge);
          expect(income.backgroundColor)
            .withContext(`${scheme} income fill`)
            .toBe(hexToRgba(palette.income, 0.1));
          expect(expense.borderColor).withContext(`${scheme} expense edge`).toBe(palette.expenseEdge);
          expect(expense.backgroundColor)
            .withContext(`${scheme} expense fill`)
            .toBe(hexToRgba(palette.expense, 0.1));
          drawn.add(income.borderColor);
        });
      }
      expect(drawn.size)
        .withContext('income edges drawn across the schemes; one edge for all of them would mean the palette never moved')
        .toBe(AUDIT_SCHEMES.length);
    });
  });

  describe('monthlyData', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('should aggregate monthly income and expenses', () => {
      const monthly = component.monthlyData();
      expect(monthly.length).toBeGreaterThan(0);

      const june = monthly.find(m => m.month.includes('Jun'));
      expect(june).toBeDefined();
      expect(june!.income).toBe(5000);
      expect(june!.expense).toBe(100);
    });

    it('should calculate balance for each month', () => {
      const monthly = component.monthlyData();
      const june = monthly.find(m => m.month.includes('Jun'));
      expect(june!.balance).toBe(4900);
    });
  });

  describe('monthlySavingsRates', () => {
    const singleMonthRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };

    it('computes the rate from income and expense in the same month', () => {
      component.transactions = [
        makeTransaction('income', 5000, new Date(2024, 5, 1)),
        makeTransaction('expense', 4000, new Date(2024, 5, 15))
      ];
      component.categories = mockCategories;
      component.dateRange = singleMonthRange;
      fixture.detectChanges();

      expect(component.monthlySavingsRates()[0]).toBeCloseTo(20);
    });

    it('returns null for a zero-income month rather than 0 or Infinity', () => {
      component.transactions = [makeTransaction('expense', 100, new Date(2024, 5, 15))];
      component.categories = mockCategories;
      component.dateRange = singleMonthRange;
      fixture.detectChanges();

      expect(component.monthlySavingsRates()[0]).toBeNull();
    });

    it('returns a negative rate when expenses exceed income', () => {
      component.transactions = [
        makeTransaction('income', 1000, new Date(2024, 5, 1)),
        makeTransaction('expense', 1500, new Date(2024, 5, 15))
      ];
      component.categories = mockCategories;
      component.dateRange = singleMonthRange;
      fixture.detectChanges();

      expect(component.monthlySavingsRates()[0]).toBeLessThan(0);
    });
  });

  describe('chartData savings-rate series', () => {
    const monthGranularityRange = { start: new Date(2024, 0, 1), end: new Date(2024, 2, 31) };

    it('appends a third dataset on yAxisID y1 with gap-spanning at month granularity', () => {
      component.transactions = [
        makeTransaction('income', 5000, new Date(2024, 0, 5)),
        makeTransaction('expense', 4000, new Date(2024, 0, 20))
      ];
      component.categories = mockCategories;
      component.dateRange = monthGranularityRange;
      fixture.detectChanges();

      expect(component.granularity()).toBe('month');
      const data = component.chartData();
      expect(data.datasets.length).toBe(3);
      expect(data.datasets[2].yAxisID).toBe('y1');
      expect((data.datasets[2] as { spanGaps?: boolean }).spanGaps).toBeTrue();
    });

    it('draws the savings rate in the accent of the theme on screen', () => {
      component.transactions = [
        makeTransaction('income', 5000, new Date(2024, 0, 5)),
        makeTransaction('expense', 4000, new Date(2024, 0, 20))
      ];
      component.categories = mockCategories;
      component.dateRange = monthGranularityRange;
      fixture.detectChanges();

      const chartTheme = TestBed.inject(ChartThemeService);
      const drawn = new Set<unknown>();
      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          const palette = chartTheme.palette();
          const savings = component.chartData().datasets[2];

          expect(savings.borderColor).withContext(`${scheme} edge`).toBe(palette.accentEdge);
          expect(savings.backgroundColor)
            .withContext(`${scheme} fill`)
            .toBe(hexToRgba(palette.accent, 0.1));
          drawn.add(savings.borderColor);
        });
      }
      expect(drawn.size).withContext('accent edges drawn across the schemes').toBe(AUDIT_SCHEMES.length);
    });

    it('keeps exactly two datasets at day granularity', () => {
      component.transactions = [
        makeTransaction('income', 5000, new Date(2024, 5, 1)),
        makeTransaction('expense', 4000, new Date(2024, 5, 15))
      ];
      component.categories = mockCategories;
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();

      expect(component.granularity()).toBe('day');
      expect(component.chartData().datasets.length).toBe(2);
    });

    it('omits the third dataset when every month has zero income', () => {
      component.transactions = [
        makeTransaction('expense', 100, new Date(2024, 0, 10)),
        makeTransaction('expense', 200, new Date(2024, 1, 10)),
        makeTransaction('expense', 300, new Date(2024, 2, 10))
      ];
      component.categories = mockCategories;
      component.dateRange = monthGranularityRange;
      fixture.detectChanges();

      expect(component.granularity()).toBe('month');
      expect(component.chartData().datasets.length).toBe(2);
    });
  });

  describe('each series by line and point, not by colour alone', () => {
    interface LineStyle { borderDash?: number[]; pointStyle?: unknown; pointRadius?: unknown }
    const dashOf = (dataset: LineStyle) => dataset.borderDash ?? [];

    function chartAt(granularity: 'day' | 'month'): LineStyle[] {
      component.transactions = [
        makeTransaction('income', 5000, new Date(2024, 0, 5)),
        makeTransaction('expense', 4000, new Date(2024, 0, 20)),
        makeTransaction('income', 5000, new Date(2024, 1, 5)),
        makeTransaction('expense', 3000, new Date(2024, 1, 20)),
      ];
      component.categories = mockCategories;
      component.dateRange = granularity === 'month'
        ? { start: new Date(2024, 0, 1), end: new Date(2024, 2, 31) }
        : { start: new Date(2024, 0, 1), end: new Date(2024, 0, 31) };
      fixture.detectChanges();
      expect(component.granularity()).toBe(granularity);
      return component.chartData().datasets as LineStyle[];
    }

    it('draws income as a solid line with round points and total expenses dotted with square points, by month', () => {
      const [income, expenses] = chartAt('month');

      expect(dashOf(income)).withContext('income dash').toEqual([]);
      expect(income.pointStyle).withContext('income point').toBe('circle');
      expect(income.pointRadius).withContext('income point radius').toBe(3);
      expect(dashOf(expenses)).withContext('expenses dash').toEqual([2, 3]);
      expect(expenses.pointStyle).withContext('expenses point').toBe('rect');
      expect(expenses.pointRadius).withContext('expenses point radius').toBe(3);
    });

    it('keeps the savings rate on dashes of its own, so all three lines differ pairwise by month', () => {
      const datasets = chartAt('month');

      expect(datasets.length).toBe(3);
      expect(dashOf(datasets[2])).withContext('savings rate dash').toEqual([6, 4]);
      const dashes = datasets.map(dataset => JSON.stringify(dashOf(dataset)));
      expect(new Set(dashes).size).withContext(`dashes ${dashes.join(' ')}`).toBe(3);
    });

    it('draws no points by day, where the dash alone tells income from total expenses', () => {
      const datasets = chartAt('day');

      expect(datasets.length).toBe(2);
      const [income, expenses] = datasets;
      expect(income.pointRadius).withContext('income point radius').toBe(0);
      expect(expenses.pointRadius).withContext('expenses point radius').toBe(0);
      expect(dashOf(income)).withContext('income dash').toEqual([]);
      expect(dashOf(expenses)).withContext('expenses dash').toEqual([2, 3]);
      expect(income.pointStyle).withContext('income point').toBe('circle');
      expect(expenses.pointStyle).withContext('expenses point').toBe('rect');
    });
  });

  describe('chartOptions y1 axis', () => {
    const monthGranularityRange = { start: new Date(2024, 0, 1), end: new Date(2024, 2, 31) };

    function scalesOf() {
      return component.chartOptions()!.scales as Record<
        string,
        { position?: string; ticks?: { callback?: (v: number) => string } } | undefined
      >;
    }

    beforeEach(() => {
      component.transactions = [
        makeTransaction('income', 5000, new Date(2024, 0, 5)),
        makeTransaction('expense', 4000, new Date(2024, 0, 20))
      ];
      component.categories = mockCategories;
      component.dateRange = monthGranularityRange;
      fixture.detectChanges();
    });

    it('positions the y1 axis on the right', () => {
      expect(scalesOf()['y1']!.position).toBe('right');
    });

    it('formats y1 ticks as a percentage', () => {
      expect(scalesOf()['y1']!.ticks!.callback!(12)).toBe('12%');
    });

    it('formats the currency ticks through the locale formatter', () => {
      expect(scalesOf()['y']!.ticks!.callback!(2500)).toBe('$N(2500|)');
      expect(localeFormat.formatNumber).toHaveBeenCalledOnceWith(2500);
    });

    it('omits the axis at day granularity, where nothing plots on it', () => {
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();

      expect(component.granularity()).toBe('day');
      expect(scalesOf()['y1']).toBeUndefined();
    });

    it('omits the axis when every month has zero income', () => {
      component.transactions = [
        makeTransaction('expense', 100, new Date(2024, 0, 10)),
        makeTransaction('expense', 200, new Date(2024, 1, 10)),
        makeTransaction('expense', 300, new Date(2024, 2, 10))
      ];
      fixture.detectChanges();

      expect(component.granularity()).toBe('month');
      expect(component.chartData().datasets.length).toBe(2);
      expect(scalesOf()['y1']).toBeUndefined();
    });
  });

  describe('tooltip label callback', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();
    });

    it('formats the savings-rate (y1) dataset as a percentage', () => {
      const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as (
        context: unknown
      ) => string;
      const result = label({
        dataset: { label: 'Savings Rate', yAxisID: 'y1' },
        parsed: { y: 12.345 }
      });
      expect(result).toBe('Savings Rate: 12.3%');
    });

    it("formats the currency datasets as the table's cells are, through the currency service", () => {
      const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as (
        context: unknown
      ) => string;
      const result = label({
        dataset: { label: 'Income' },
        parsed: { y: 5000 }
      });
      expect(result).toBe('Income: USD 5000.00');
      expect(localeFormat.formatNumber).not.toHaveBeenCalled();
    });

    for (const [currency, income, expense] of [
      ['USD', '$4,584.01', '$120.50'],
      ['JPY', '¥4,584', '¥121'],
      ['KWD', 'KWD\u00a04,584.010', 'KWD\u00a0120.500'],
    ] as const) {
      it(`prints the figure its table prints for the same point, in ${currency}`, () => {
        spyOn(mockCurrencyService, 'formatCurrency').and.callFake((amount: number, code: string) =>
          new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount)
        );
        component.transactions = [
          makeTransaction('income', 4584.01, new Date(2024, 5, 3)),
          makeTransaction('expense', 120.5, new Date(2024, 5, 3))
        ];
        component.currency = currency;
        fixture.detectChanges();
        const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as (
          context: unknown
        ) => string;
        const [incomeSet, expenseSet] = component.chartData().datasets;
        const at = (incomeSet.data as number[]).findIndex(value => value > 0);
        const row = component.tableRows()[at];

        const shown = [incomeSet, expenseSet].map(dataset =>
          label({ dataset, parsed: { y: dataset.data[at] } })
        );

        expect(shown).toEqual([`${incomeSet.label}: ${row.cells[0]}`, `${expenseSet.label}: ${row.cells[1]}`]);
        expect(row.cells).withContext("the table's own cells").toEqual([income, expense]);
      });
    }

    it('leaves the savings-rate line to one decimal and a percent sign, as its table cell is', () => {
      component.transactions = [
        makeTransaction('income', 1000, new Date(2024, 0, 5)),
        makeTransaction('expense', 877, new Date(2024, 0, 20)),
        makeTransaction('income', 1000, new Date(2024, 1, 5)),
        makeTransaction('expense', 800, new Date(2024, 1, 20))
      ];
      component.dateRange = { start: new Date(2024, 0, 1), end: new Date(2024, 1, 29) };
      fixture.detectChanges();
      const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as (
        context: unknown
      ) => string;
      const rate = component.chartData().datasets.find(dataset => dataset.yAxisID === 'y1')!;

      expect(label({ dataset: rate, parsed: { y: rate.data[0] } })).toBe(`${rate.label}: 12.3%`);
      expect(component.tableRows()[0].cells[2]).toBe('12.3%');
    });
  });

  describe('savingsTrend', () => {
    const threeMonthRange = { start: new Date(2024, 0, 1), end: new Date(2024, 2, 31) };

    it('is improving when the monthly rate rises', () => {
      component.transactions = [
        makeTransaction('income', 1000, new Date(2024, 0, 5)),
        makeTransaction('expense', 900, new Date(2024, 0, 20)),
        makeTransaction('income', 1000, new Date(2024, 1, 5)),
        makeTransaction('expense', 800, new Date(2024, 1, 20)),
        makeTransaction('income', 1000, new Date(2024, 2, 5)),
        makeTransaction('expense', 700, new Date(2024, 2, 20))
      ];
      component.categories = mockCategories;
      component.dateRange = threeMonthRange;
      fixture.detectChanges();

      expect(component.savingsTrend()).toBe('improving');
    });

    it('is declining when the monthly rate falls', () => {
      component.transactions = [
        makeTransaction('income', 1000, new Date(2024, 0, 5)),
        makeTransaction('expense', 700, new Date(2024, 0, 20)),
        makeTransaction('income', 1000, new Date(2024, 1, 5)),
        makeTransaction('expense', 800, new Date(2024, 1, 20)),
        makeTransaction('income', 1000, new Date(2024, 2, 5)),
        makeTransaction('expense', 900, new Date(2024, 2, 20))
      ];
      component.categories = mockCategories;
      component.dateRange = threeMonthRange;
      fixture.detectChanges();

      expect(component.savingsTrend()).toBe('declining');
    });

    it('is steady when the monthly rate holds flat', () => {
      component.transactions = [
        makeTransaction('income', 1000, new Date(2024, 0, 5)),
        makeTransaction('expense', 850, new Date(2024, 0, 20)),
        makeTransaction('income', 1000, new Date(2024, 1, 5)),
        makeTransaction('expense', 850, new Date(2024, 1, 20)),
        makeTransaction('income', 1000, new Date(2024, 2, 5)),
        makeTransaction('expense', 850, new Date(2024, 2, 20))
      ];
      component.categories = mockCategories;
      component.dateRange = threeMonthRange;
      fixture.detectChanges();

      expect(component.savingsTrend()).toBe('steady');
    });

    it('is null for a single-month (day-granularity) range', () => {
      component.transactions = [
        makeTransaction('income', 1000, new Date(2024, 5, 1)),
        makeTransaction('expense', 500, new Date(2024, 5, 15))
      ];
      component.categories = mockCategories;
      component.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      fixture.detectChanges();

      expect(component.savingsTrend()).toBeNull();
    });

    it('is null when every month has zero income', () => {
      component.transactions = [
        makeTransaction('expense', 100, new Date(2024, 0, 10)),
        makeTransaction('expense', 200, new Date(2024, 1, 10)),
        makeTransaction('expense', 300, new Date(2024, 2, 10))
      ];
      component.categories = mockCategories;
      component.dateRange = threeMonthRange;
      fixture.detectChanges();

      expect(component.savingsTrend()).toBeNull();
    });
  });

  describe('rendering a real chart', () => {
    let renderFixture: ComponentFixture<SpendingAnalysisComponent>;

    beforeEach(async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingAnalysisComponent],
        providers: [
          provideAppCharts(),
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ]
      })
        .overrideComponent(SpendingAnalysisComponent, {
          set: {
            template:
              '<canvas baseChart [type]="chartType" [data]="chartData()" [options]="chartOptions()"></canvas>',
            providers: [{ provide: CurrencyService, useValue: mockCurrencyService }]
          }
        })
        .compileComponents();

      renderFixture = TestBed.createComponent(SpendingAnalysisComponent);
      const instance = renderFixture.componentInstance;
      instance.transactions = [
        makeTransaction('income', 4000, new Date(2024, 0, 5)),
        makeTransaction('expense', 1000, new Date(2024, 0, 10)),
        makeTransaction('income', 4000, new Date(2024, 1, 5)),
        makeTransaction('expense', 2000, new Date(2024, 1, 10)),
        makeTransaction('income', 4000, new Date(2024, 2, 5)),
        makeTransaction('expense', 1500, new Date(2024, 2, 10))
      ];
      instance.categories = mockCategories;
      instance.dateRange = { start: new Date(2024, 0, 1), end: new Date(2024, 2, 31) };
      renderFixture.detectChanges();
    });

    it('draws the line chart with both axes', () => {
      const canvas = renderFixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
      const chart = Chart.getChart(canvas);

      expect(chart).toBeDefined();
      expect(chart!.options.scales?.['y']).toBeDefined();
      expect(chart!.options.scales?.['y1']).toBeDefined();
    });

    it('draws each legend swatch in its line\'s own dash: income solid, total expenses dotted, the savings rate dashed', () => {
      const canvas = renderFixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
      const chart = Chart.getChart(canvas) as Chart<'line'>;

      expect(chart.legend!.legendItems!.map(item => item.lineDash ?? [])).toEqual([[], [2, 3], [6, 4]]);
    });

    it('fills the income and expense areas', () => {
      const canvas = renderFixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
      const chart = Chart.getChart(canvas) as Chart<'line'>;

      expect(chart.data.datasets[0].fill).toBeTrue();
      expect(chart.data.datasets[1].fill).toBeTrue();
      for (const index of [0, 1]) {
        const meta = chart.getDatasetMeta(index) as unknown as { $filler?: unknown };
        expect(meta.$filler).withContext(`dataset ${index}`).toBeDefined();
      }
    });
  });

  describe('a category the catalog lacks (real template)', () => {
    it('names its row in the reader\'s language, translated once like a named one', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingAnalysisComponent],
        providers: [
          provideAppCharts(),
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: { t: (key: string) => `‹${key}›`, getIntlLocale: () => 'en-US' } },
          provideNoMotion()
        ]
      }).compileComponents();

      const renderFixture = TestBed.createComponent(SpendingAnalysisComponent);
      const instance = renderFixture.componentInstance;
      instance.transactions = [
        makeTransaction('expense', 100, new Date(2024, 5, 10)),
        { ...makeTransaction('expense', 300, new Date(2024, 5, 12)), categoryId: 'gone' }
      ];
      instance.categories = mockCategories;
      instance.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      renderFixture.detectChanges();

      const names = Array.from(
        (renderFixture.nativeElement as HTMLElement).querySelectorAll('.category-details .category-name')
      ).map(el => (el.textContent ?? '').trim());
      expect(names)
        .withContext('names from a stub that marks what it translates, so a name translated twice would read ‹‹…››')
        .toEqual(['‹common.unknownCategory›', '‹Food & Drinks›']);
    });
  });

  describe('its canvas, named (real template)', () => {
    it("is an image named by its card's heading, in the catalog's words", async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingAnalysisComponent],
        providers: [
          provideAppCharts(),
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: { ...catalogTranslationStub('en'), getIntlLocale: () => INTL_LOCALES.en } },
          provideNoMotion()
        ]
      }).compileComponents();

      const renderFixture = TestBed.createComponent(SpendingAnalysisComponent);
      const instance = renderFixture.componentInstance;
      instance.transactions = [
        makeTransaction('income', 4000, new Date(2024, 5, 5)),
        makeTransaction('expense', 100, new Date(2024, 5, 10))
      ];
      instance.categories = mockCategories;
      instance.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      renderFixture.detectChanges();

      const host = renderFixture.nativeElement as HTMLElement;
      const canvas = host.querySelector('.chart-card canvas') as HTMLCanvasElement;
      const heading = host.querySelector('.chart-card h2') as HTMLElement;
      expect(canvas.getAttribute('role')).toBe('img');
      expect(heading.id).withContext('the heading has an id').toBeTruthy();
      expect(canvas.getAttribute('aria-labelledby')).toBe(heading.id);
      expect(accessibleName(canvas)).toBe(catalogTranslator('en', { strict: true })('reports.incomeVsExpensesTrend'));
    });
  });

  describe('its trend as a table (real template)', () => {
    const dayRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
    const monthRange = { start: new Date(2024, 0, 1), end: new Date(2024, 2, 31) };
    const wideRange = { start: new Date(2024, 0, 1), end: new Date(2024, 5, 30) };

    let instance: SpendingAnalysisComponent;
    let renderFixture: ComponentFixture<SpendingAnalysisComponent>;

    async function render(
      locale: SupportedLocale,
      transactions: Transaction[],
      range: { start: Date; end: Date }
    ): Promise<void> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingAnalysisComponent],
        providers: [
          provideAppCharts(),
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] } },
          provideNoMotion()
        ]
      }).compileComponents();
      renderFixture = TestBed.createComponent(SpendingAnalysisComponent);
      instance = renderFixture.componentInstance;
      instance.transactions = transactions;
      instance.categories = mockCategories;
      instance.dateRange = range;
      renderFixture.detectChanges();
      (host().querySelector('app-chart-data-table button') as HTMLButtonElement).click();
      renderFixture.detectChanges();
    }

    const host = () => renderFixture.nativeElement as HTMLElement;
    const table = () => host().querySelector('app-chart-data-table table') as HTMLTableElement;
    const heads = () =>
      Array.from(table().querySelectorAll('thead th[scope="col"]')).map(th => th.textContent?.trim());
    const rowHeads = () =>
      Array.from(table().querySelectorAll('tbody th[scope="row"]')).map(th => th.textContent?.trim());
    const bodyRows = () =>
      Array.from(table().querySelectorAll('tbody tr')).map(tr =>
        Array.from(tr.querySelectorAll('td')).map(td => td.textContent?.trim())
      );

    const monthTransactions = () => [
      makeTransaction('income', 4000, new Date(2024, 0, 5)),
      makeTransaction('expense', 1000, new Date(2024, 0, 10)),
      makeTransaction('income', 4000, new Date(2024, 1, 5)),
      makeTransaction('expense', 2000, new Date(2024, 1, 10)),
      makeTransaction('expense', 100, new Date(2024, 2, 10))
    ];
    const dayTransactions = () => [
      makeTransaction('income', 4000, new Date(2024, 5, 5)),
      makeTransaction('expense', 100, new Date(2024, 5, 10))
    ];

    it('has a row for each day the chart plots at day granularity, headed Date, with no savings-rate column', async () => {
      await render('en', dayTransactions(), dayRange);

      expect(instance.granularity()).toBe('day');
      const labels = instance.chartData().labels as string[];
      expect(labels.length).toBe(30);
      expect(rowHeads()).toEqual(labels);
      expect(heads()).toEqual(['Date', 'Income', 'Total Expenses']);
      expect(bodyRows().every(cells => cells.length === 2)).toBeTrue();
    });

    it('hands its table rows only while the table is open', async () => {
      await render('en', monthTransactions(), monthRange);
      const child = renderFixture.debugElement.query(By.directive(ChartDataTableComponent)).componentInstance as ChartDataTableComponent;
      const toggle = host().querySelector('app-chart-data-table button') as HTMLButtonElement;

      expect(child.rows().length).withContext('open').toBe(3);

      toggle.click();
      renderFixture.detectChanges();
      expect(child.rows()).withContext('closed').toEqual([]);

      toggle.click();
      renderFixture.detectChanges();
      expect(rowHeads().length).withContext('opened again').toBe(3);
    });

    it('follows a change of language while the table is open: its button, its caption, its region and its heads turn to the new words, and its rows stay', async () => {
      const locale = signal<SupportedLocale>('en');
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingAnalysisComponent],
        providers: [
          provideAppCharts(),
          { provide: CurrencyService, useValue: mockCurrencyService },
          {
            provide: TranslationService,
            useValue: {
              ...createTranslationStub({
                t: (key, params) => catalogTranslator(locale())(key, params),
                currentLocale: locale,
              }),
              getIntlLocale: () => INTL_LOCALES[locale()],
            },
          },
          provideNoMotion()
        ]
      }).compileComponents();
      renderFixture = TestBed.createComponent(SpendingAnalysisComponent);
      instance = renderFixture.componentInstance;
      instance.transactions = monthTransactions();
      instance.categories = mockCategories;
      instance.dateRange = monthRange;
      document.body.appendChild(host());
      try {
        renderFixture.detectChanges();
        const toggle = host().querySelector('app-chart-data-table button') as HTMLButtonElement;
        toggle.click();
        renderFixture.detectChanges();
        const opened = table();
        const figures = bodyRows();
        const seen: string[][] = [];

        for (const next of ['en', 'ja', 'tc'] as const) {
          locale.set(next);
          renderFixture.detectChanges();
          const t = catalogTranslator(next, { strict: true });
          const caption = t('reports.incomeVsExpensesTrend');

          expect(table()).withContext(`${next}: the table stays open, the one that was opened`).toBe(opened);
          expect(toggle.textContent?.trim()).withContext(`${next}: the button`).toBe(t('common.hideTable'));
          expect(table().caption?.textContent?.trim()).withContext(`${next}: the caption`).toBe(caption);
          expect(host().querySelector('app-chart-data-table [hidden]')?.textContent?.trim())
            .withContext(`${next}: the region's name`)
            .toBe(t('common.tableScrollArea', { name: caption }));
          expect(heads())
            .withContext(`${next}: the column heads`)
            .toEqual([t('common.month'), t('common.income'), t('common.totalExpenses'), t('reports.savingsRate')]);
          expect(rowHeads()).withContext(`${next}: the row heads, the axis's own labels`).toEqual(instance.chartData().labels as string[]);
          expect(bodyRows()).withContext(`${next}: the figures`).toEqual(figures);
          seen.push([toggle.textContent!.trim(), ...heads().map(head => head ?? ''), ...rowHeads().map(head => head ?? '')]);
        }

        expect(seen[1]).withContext('ja reads apart from en').not.toEqual(seen[0]);
        expect(seen[2]).withContext('tc reads apart from ja').not.toEqual(seen[1]);
        expect(seen[1].slice(5)).withContext("the months' labels follow the language too").not.toEqual(seen[0].slice(5));
      } finally {
        host().remove();
      }
    });

    it('has a row for each month at month granularity, headed Month, with the savings-rate column the chart draws', async () => {
      await render('en', monthTransactions(), monthRange);

      expect(instance.granularity()).toBe('month');
      expect(instance.showSavingsSeries()).toBeTrue();
      expect(rowHeads()).toEqual(instance.chartData().labels as string[]);
      expect(rowHeads().length).toBe(3);
      expect(heads()).toEqual(['Month', 'Income', 'Total Expenses', 'Savings Rate']);
      expect(bodyRows().every(cells => cells.length === 3)).toBeTrue();
    });

    it('leaves the savings-rate column out when the chart draws no such series', async () => {
      await render('en', [makeTransaction('expense', 100, new Date(2024, 0, 10))], monthRange);

      expect(instance.granularity()).toBe('month');
      expect(instance.chartData().datasets.length).toBe(2);
      expect(heads()).toEqual(['Month', 'Income', 'Total Expenses']);
      expect(bodyRows().every(cells => cells.length === 2)).toBeTrue();
    });

    it("shows the chart's own figures: each series' value at its index, formatted, and a gap as an empty cell", async () => {
      await render('en', monthTransactions(), monthRange);

      const [income, expense, savings] = instance.chartData().datasets.map(d => d.data as (number | null)[]);
      expect(income).toEqual([4000, 4000, 0]);
      const rows = bodyRows();
      rows.forEach((cells, i) => {
        expect(cells[0]).toBe(mockCurrencyService.formatCurrency(income[i]!, 'USD'));
        expect(cells[1]).toBe(mockCurrencyService.formatCurrency(expense[i]!, 'USD'));
      });
      expect(rows[0][2]).toBe(`${savings[0]!.toFixed(1)}%`);
      expect(rows[0][2]).toBe('75.0%');
      expect(rows[1][2]).toBe('50.0%');
      expect(savings[2]).toBeNull();
      expect(rows[2][2]).toBe('');
    });

    it('draws a month with no income as an empty cell, not a figure', async () => {
      await render(
        'en',
        [
          makeTransaction('income', 4000, new Date(2024, 0, 5)),
          makeTransaction('expense', 1000, new Date(2024, 0, 10)),
          makeTransaction('expense', 100, new Date(2024, 2, 10))
        ],
        monthRange
      );

      const savings = instance.chartData().datasets[2].data as (number | null)[];
      expect(savings).toEqual([75, null, null]);
      expect(bodyRows().map(cells => cells[2])).toEqual(['75.0%', '', '']);
    });

    it("captions the table with the chart's own name, the canvas's accessible name", async () => {
      await render('en', monthTransactions(), monthRange);

      const canvas = host().querySelector('.chart-card canvas') as HTMLCanvasElement;
      expect(table().caption?.textContent?.trim()).toBe(accessibleName(canvas));
      expect(table().caption?.textContent?.trim()).toBe(
        catalogTranslator('en', { strict: true })('reports.incomeVsExpensesTrend')
      );
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`heads its columns in ${locale}'s words, from the catalog`, async () => {
        const t = catalogTranslator(locale, { strict: true });
        await render(locale, monthTransactions(), monthRange);
        expect(heads()).toEqual([
          t('common.month'),
          t('common.income'),
          t('common.totalExpenses'),
          t('reports.savingsRate')
        ]);
        expect(table().caption?.textContent?.trim()).toBe(t('reports.incomeVsExpensesTrend'));

        instance.dateRange = dayRange;
        instance.transactions = dayTransactions();
        renderFixture.detectChanges();
        expect(heads()[0]).toBe(t('common.date'));
      });
    }

    it('heads the month column 月份 in tc', async () => {
      await render('tc', monthTransactions(), monthRange);
      expect(heads()[0]).toBe('月份');
    });

    it('rebuilds its rows and swaps the first head when the range widens past 45 days', async () => {
      await render('en', dayTransactions(), dayRange);
      expect(heads()[0]).toBe('Date');
      expect(rowHeads().length).toBe(30);

      instance.dateRange = wideRange;
      renderFixture.detectChanges();

      expect(instance.granularity()).toBe('month');
      expect(heads()).toEqual(['Month', 'Income', 'Total Expenses', 'Savings Rate']);
      expect(rowHeads()).toEqual(instance.chartData().labels as string[]);
      expect(rowHeads().length).toBe(6);
    });
  });

  describe("its top categories' share, in each catalog's words (real template)", () => {
    const UNDER_ONE: Record<SupportedLocale, string> = { en: '<1%', ja: '1%未満', tc: '不到 1%' };

    async function sharesIn(locale: SupportedLocale): Promise<string[]> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingAnalysisComponent],
        providers: [
          provideAppCharts(),
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] } },
          provideNoMotion()
        ]
      }).compileComponents();

      const renderFixture = TestBed.createComponent(SpendingAnalysisComponent);
      const instance = renderFixture.componentInstance;
      instance.transactions = [
        makeTransaction('expense', 995, new Date(2024, 5, 10)),
        { ...makeTransaction('expense', 3, new Date(2024, 5, 11)), categoryId: 'small1' },
        { ...makeTransaction('expense', 2, new Date(2024, 5, 12)), categoryId: 'small2' },
      ];
      instance.categories = mockCategories;
      instance.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      renderFixture.detectChanges();
      return Array.from((renderFixture.nativeElement as HTMLElement).querySelectorAll('.percentage-text'))
        .map(el => (el.textContent ?? '').trim());
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`reads 100% for 99.5% of the spending and the under-one words for 0.3% and 0.2%, in ${locale}`, async () => {
        expect(await sharesIn(locale)).toEqual(['100%', UNDER_ONE[locale], UNDER_ONE[locale]]);
      });
    }
  });

  describe('its headings (real template)', () => {
    async function renderTab(transactions: Transaction[]): Promise<HTMLElement> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingAnalysisComponent],
        providers: [
          provideAppCharts(),
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ]
      }).compileComponents();

      const renderFixture = TestBed.createComponent(SpendingAnalysisComponent);
      const instance = renderFixture.componentInstance;
      instance.transactions = transactions;
      instance.categories = mockCategories;
      instance.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
      renderFixture.detectChanges();
      return renderFixture.nativeElement as HTMLElement;
    }

    it("heads the empty state one level under the page's own heading", async () => {
      const outline = headingOutline(await renderTab([]));
      expect(outline).toEqual(['h2 reports.noDataAvailable']);
    });

    it('offers Add Transaction from the empty state, through the quick-add seam', async () => {
      const host = await renderTab([]);
      const open = spyOn(TestBed.inject(QuickAddService), 'openAddTransaction');

      const empty = host.querySelector('app-empty-state');
      const action = empty?.querySelector<HTMLButtonElement>('button');
      expect(empty?.querySelector('p')?.textContent?.trim()).withContext('its sentence').toBe('reports.addTransactionsToSee');
      expect(action?.textContent?.replace('add', '').trim()).withContext('its words').toBe('transactions.addTransaction');

      action?.click();

      expect(open).toHaveBeenCalledTimes(1);
    });

    it("titles both cards as h2, one level under the page's own heading", async () => {
      const outline = headingOutline(await renderTab(mockTransactions));
      expect(outline).toEqual(['h2 reports.incomeVsExpensesTrend', 'h2 reports.topSpendingCategories']);
    });
  });

  describe('colours, as painted (real template)', () => {
    const THEMES = ['light', 'dark'] as const;
    let renderFixture: ComponentFixture<SpendingAnalysisComponent>;
    const part = (selector: string) =>
      (renderFixture.nativeElement as HTMLElement).querySelector(selector) as HTMLElement;

    beforeEach(async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingAnalysisComponent],
        providers: [
          provideAppCharts(),
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ]
      }).compileComponents();

      renderFixture = TestBed.createComponent(SpendingAnalysisComponent);
      const instance = renderFixture.componentInstance;
      instance.transactions = [
        makeTransaction('income', 1000, new Date(2024, 0, 5)),
        makeTransaction('expense', 850, new Date(2024, 0, 20)),
        makeTransaction('income', 1000, new Date(2024, 1, 5)),
        makeTransaction('expense', 850, new Date(2024, 1, 20)),
        makeTransaction('income', 1000, new Date(2024, 2, 5)),
        makeTransaction('expense', 850, new Date(2024, 2, 20))
      ];
      instance.categories = mockCategories;
      instance.dateRange = { start: new Date(2024, 0, 1), end: new Date(2024, 2, 31) };
      renderFixture.detectChanges();
    });

    it('paints a steady savings badge in --text-muted at AA or better on the chart card, in both themes', () => {
      expect(part('.trend-badge').classList).toContain('steady');
      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(part('.trend-badge.steady'), '--text-muted', `${theme} steady badge`);
        });
      }
    });

    it('paints the name of a top category in --text-primary and its amount and share in --text-muted, in both themes', () => {
      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(part('.category-details .category-name'), '--text-primary', `${theme} name`);
          expectPainted(part('.category-details .category-amount'), '--text-muted', `${theme} amount`);
          expectPainted(part('.percentage-text'), '--text-muted', `${theme} share`);
        });
      }
    });

    it("keeps both cards' titles in the tab's own size and weight on the h2 that carries them, in both themes", () => {
      const titles = Array.from((renderFixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.mat-mdc-card-title'));
      expect(titles.length).withContext('the chart and the categories titles').toBe(2);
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
