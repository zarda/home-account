import { ChangeDetectionStrategy, Component, Input, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { map } from 'rxjs/operators';

import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData } from 'chart.js';

import { APP_BREAKPOINTS } from '../../../core/layout/breakpoints';

import { Transaction } from '../../../models';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { ScrollRegionDirective } from '../../../shared/directives/scroll-region.directive';
import { CurrencyService } from '../../../core/services/currency.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { ChartThemeService, hexToRgba } from '../../../core/services/chart-theme.service';
import { TranslationService } from '../../../core/services/translation.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { LocaleCurrencyPipe } from '../../../shared/pipes/locale-currency.pipe';
import { LocaleNumberPipe } from '../../../shared/pipes/locale-number.pipe';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { addMonths, monthKey, parseMonthKey } from '../../../core/utils/transaction-date.utils';
import { diagonalHatch } from '../../../core/utils/chart-pattern.utils';
import { uniqueElementId } from '../../../core/utils/element-id.utils';
import { roundsToNoChange } from '../../../core/utils/percent-change.utils';

interface MonthlyComparison {
  month: string;
  monthKey: string;
  income: number;
  expense: number;
  balance: number;
  incomeChange: number | null;
  expenseChange: number | null;
  /** Same month one year earlier; null when that month has no rows at all. */
  prevYearIncome: number | null;
  prevYearExpense: number | null;
  yoyIncomeChange: number | null;
  yoyExpenseChange: number | null;
}

@Component({
  selector: 'app-monthly-comparison',
  standalone: true,
  imports: [
    StatCardComponent,
    CommonModule,
    MatCardModule,
    MatIconModule,
    MatTableModule,
    BaseChartDirective,
    EmptyStateComponent,
    LoadFailedComponent,
    ScrollRegionDirective,
    LocaleCurrencyPipe,
    LocaleNumberPipe,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './monthly-comparison.component.html',
  styleUrl: './monthly-comparison.component.scss',
})
export class MonthlyComparisonComponent {
  private currencyService = inject(CurrencyService);
  private translationService = inject(TranslationService);
  private localeFormat = inject(LocaleFormatService);
  private chartTheme = inject(ChartThemeService);
  private breakpointObserver = inject(BreakpointObserver);
  private quickAdd = inject(QuickAddService);

  /** Monthly Details' table container, while it is drawn. */
  private readonly tableRegion = viewChild(ScrollRegionDirective);

  @Input() set transactions(value: Transaction[]) {
    this._transactions.set(value);
  }

  /**
   * The same window one year earlier, fetched separately by the page. Arrives
   * after the current window, so every prior-year figure has to tolerate being
   * empty.
   */
  @Input() set priorYearTransactions(value: Transaction[]) {
    this._priorYearTransactions.set(value);
  }

  /**
   * Whether the page's read of the year before failed before it answered
   * (#640). No rows from it is also what an account with no history a year
   * ago gives, so the page says which it was: Monthly Details then says the
   * figures could not be loaded, on a phone too, where the column is never
   * drawn but the chart's bars for last year are missing all the same.
   */
  readonly priorYearFailed = input(false);

  /** The sentence's Retry was pressed: the page reads the year before again. */
  readonly retryPriorYear = output<void>();

  @Input() set dateRange(value: { start: Date; end: Date }) {
    this._dateRange.set(value);
  }

  @Input() set currency(value: string) {
    this._currency.set(value);
  }

  private _transactions = signal<Transaction[]>([]);
  private _priorYearTransactions = signal<Transaction[]>([]);
  private _dateRange = signal<{ start: Date; end: Date }>({ start: new Date(), end: new Date() });
  private _currency = signal('USD');

  /**
   * The base currency the reports page passes in, which every amount on this
   * tab is totalled and formatted in.
   */
  get currencyCode(): string {
    return this._currency();
  }

  /** Whether Monthly Details says a change in words, as one that rounds to none. */
  protected readonly noChange = roundsToNoChange;

  chartType = 'bar' as const;

  /** The id of the chart's card heading, which names its canvas (`role="img"`, `aria-labelledby`). */
  readonly chartTitleId = uniqueElementId('monthly-comparison-chart-title');

  /** Mobile drops the Trend column so the table fits without a 500px scroll. */
  private isMobile = toSignal(
    this.breakpointObserver
      .observe(APP_BREAKPOINTS.mobile)
      .pipe(map(result => result.matches)),
    { initialValue: false }
  );

  /**
   * The year-over-year column follows the rule the chart already follows for
   * its prior-year bars: with no history behind it, it is a permanent column
   * of em-dashes in a table that is already 500px wide and scrolling.
   */
  displayedColumns = computed(() => {
    if (this.isMobile()) {
      return ['month', 'income', 'expense', 'balance'];
    }
    const columns = ['month', 'income', 'expense', 'balance', 'change'];
    return this.hasPriorYearData() ? [...columns, 'yoy'] : columns;
  });

  /**
   * The base currency's symbol for the chart's axis ticks, or its code where
   * the currency has none. The axis keeps this short form; a tooltip prints
   * the figure whole, as Monthly Details does.
   */
  private getCurrencySymbol(): string {
    const info = this.currencyService.getCurrencyInfo(this._currency());
    return info?.symbol || this._currency();
  }

  /**
   * Base-currency value: write-time snapshot first (deterministic), live
   * conversion only as a legacy fallback.
   */
  private toBaseCurrency(t: Transaction): number {
    return this.currencyService.amountInBase(t, this._currency());
  }

  /** Chart options as computed signal to prevent re-renders */
  chartOptions = computed((): ChartConfiguration<'bar'>['options'] => {
    const symbol = this.getCurrencySymbol();
    const currency = this._currency();
    const axis = this.chartTheme.axis();
    const palette = this.chartTheme.palette();
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: this.chartTheme.animation(),
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: this.chartTheme.legendLabels(),
        },
        tooltip: {
          titleFont: { family: palette.fontFamily },
          bodyFont: { family: palette.fontFamily },
          callbacks: {
            /**
             * A bar of this year reads as its month's cell in Monthly
             * Details does, through `CurrencyService.formatCurrency`, so the
             * two never disagree on the grouping or a currency's decimal
             * places: the yen has none, the Kuwaiti dinar three. A bar of
             * last year has no cell to match, since the table gives last
             * year only as a percent of change; it goes through the same
             * format.
             */
            label: (context) => {
              const value = context.parsed.y ?? 0;
              return `${context.dataset.label}: ${this.currencyService.formatCurrency(value, currency)}`;
            },
          },
        },
      },
      scales: {
        x: axis,
        y: {
          beginAtZero: true,
          grid: axis.grid,
          ticks: {
            ...axis.ticks,
            callback: (value) => {
              return `${symbol}${this.localeFormat.formatNumber(Number(value))}`;
            },
          },
        },
      },
    };
  });

  /**
   * Prior-year rows bucketed by their OWN month, so a month with no history
   * is a missing key rather than a zero — the two read very differently in a
   * year-over-year column.
   */
  private priorYearBuckets = computed<Map<string, { income: number; expense: number }>>(() => {
    const buckets = new Map<string, { income: number; expense: number }>();

    for (const t of this._priorYearTransactions()) {
      const key = monthKey(t.date.toDate());
      const bucket = buckets.get(key) ?? { income: 0, expense: 0 };
      const amount = this.toBaseCurrency(t);
      if (t.type === 'income') {
        bucket.income += amount;
      } else {
        bucket.expense += amount;
      }
      buckets.set(key, bucket);
    }

    return buckets;
  });

  hasPriorYearData = computed(() => this._priorYearTransactions().length > 0);

  /** The `yyyy-MM` twelve months before `key`. */
  private priorYearKey(key: string): string | null {
    const parsed = parseMonthKey(key);
    if (!parsed) {
      return null;
    }
    return monthKey(addMonths(new Date(parsed.year, parsed.month, 1), -12));
  }

  /**
   * One entry per calendar month of the selected range, a month with no rows
   * included at zero, each with its change on the month before and on the
   * same month a year earlier, null where that month has nothing to compare
   * against.
   */
  monthlyData = computed<MonthlyComparison[]>(() => {
    const transactions = this._transactions();
    const range = this._dateRange();

    const monthlyMap = new Map<string, { income: number; expense: number }>();
    const locale = this.translationService.getIntlLocale();

    const start = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
    const end = new Date(range.end.getFullYear(), range.end.getMonth(), 1);

    const current = new Date(start);
    while (current <= end) {
      const key = monthKey(current);
      monthlyMap.set(key, { income: 0, expense: 0 });
      current.setMonth(current.getMonth() + 1);
    }

    for (const t of transactions) {
      const date = t.date.toDate();
      const key = monthKey(date);

      const existing = monthlyMap.get(key);
      if (existing) {
        const amount = this.toBaseCurrency(t);
        if (t.type === 'income') {
          existing.income += amount;
        } else {
          existing.expense += amount;
        }
      }
    }

    const sortedKeys = Array.from(monthlyMap.keys()).sort();
    const priorYear = this.priorYearBuckets();
    const result: MonthlyComparison[] = [];

    for (let i = 0; i < sortedKeys.length; i++) {
      const key = sortedKeys[i];
      const data = monthlyMap.get(key)!;
      const [year, month] = key.split('-');

      let incomeChange: number | null = null;
      let expenseChange: number | null = null;

      if (i > 0) {
        const prevKey = sortedKeys[i - 1];
        const prevData = monthlyMap.get(prevKey)!;

        if (prevData.income > 0) {
          incomeChange = ((data.income - prevData.income) / prevData.income) * 100;
        }
        if (prevData.expense > 0) {
          expenseChange = ((data.expense - prevData.expense) / prevData.expense) * 100;
        }
      }

      const lastYearKey = this.priorYearKey(key);
      const lastYear = lastYearKey ? priorYear.get(lastYearKey) : undefined;

      let yoyIncomeChange: number | null = null;
      let yoyExpenseChange: number | null = null;

      if (lastYear) {
        if (lastYear.income > 0) {
          yoyIncomeChange = ((data.income - lastYear.income) / lastYear.income) * 100;
        }
        if (lastYear.expense > 0) {
          yoyExpenseChange = ((data.expense - lastYear.expense) / lastYear.expense) * 100;
        }
      }

      const monthDate = new Date(parseInt(year), parseInt(month) - 1);
      const monthLabel = monthDate.toLocaleDateString(locale, { month: 'short', year: 'numeric' });

      result.push({
        month: monthLabel,
        monthKey: key,
        income: data.income,
        expense: data.expense,
        balance: data.income - data.expense,
        incomeChange,
        expenseChange,
        prevYearIncome: lastYear ? lastYear.income : null,
        prevYearExpense: lastYear ? lastYear.expense : null,
        yoyIncomeChange,
        yoyExpenseChange,
      });
    }

    return result;
  });

  /**
   * Chart data as computed signal to prevent re-renders. Four series are told
   * apart by two cues besides colour (#565): the year by fill, this year's
   * bars filled and last year's hollow inside a 2px edge, and the kind by
   * hatch, income plain and expenses hatched, densely over a tint this year
   * and sparsely over nothing last year. The legend draws each swatch from
   * the same fill and edge. Last year's bars are edged on every side
   * (`borderSkipped: false`): Chart.js leaves the side on the axis undrawn,
   * which a filled bar hides and a hollow one shows as three sides.
   */
  chartData = computed((): ChartData<'bar'> => {
    const data = this.monthlyData();
    const palette = this.chartTheme.palette();

    const datasets: ChartData<'bar'>['datasets'] = [
      {
        label: this.translationService.t('common.income'),
        data: data.map(d => d.income),
        backgroundColor: hexToRgba(palette.income, 0.8),
        borderColor: palette.incomeEdge,
        borderWidth: 1,
        maxBarThickness: 32,
      },
      {
        label: this.translationService.t('common.totalExpenses'),
        data: data.map(d => d.expense),
        backgroundColor: diagonalHatch(palette.expenseEdge, {
          density: 'dense',
          tint: hexToRgba(palette.expense, 0.35),
        }),
        borderColor: palette.expenseEdge,
        borderWidth: 1,
        maxBarThickness: 32,
      },
    ];

    if (this.hasPriorYearData()) {
      datasets.push(
        {
          label: this.translationService.t('reports.incomeLastYear'),
          data: data.map(d => d.prevYearIncome ?? 0),
          backgroundColor: 'transparent',
          borderColor: palette.incomeEdge,
          borderWidth: 2,
          borderSkipped: false,
          maxBarThickness: 32,
        },
        {
          label: this.translationService.t('reports.expensesLastYear'),
          data: data.map(d => d.prevYearExpense ?? 0),
          backgroundColor: diagonalHatch(palette.expenseEdge, { density: 'sparse' }),
          borderColor: palette.expenseEdge,
          borderWidth: 2,
          borderSkipped: false,
          maxBarThickness: 32,
        }
      );
    }

    return {
      labels: data.map(d => d.month),
      datasets,
    };
  });

  /** The mean monthly income over every month of the range, a month with no rows counted at zero. */
  averageIncome = computed(() => {
    const data = this.monthlyData();
    if (data.length === 0) return 0;
    return data.reduce((sum, d) => sum + d.income, 0) / data.length;
  });

  averageExpense = computed(() => {
    const data = this.monthlyData();
    if (data.length === 0) return 0;
    return data.reduce((sum, d) => sum + d.expense, 0) / data.length;
  });

  bestMonth = computed(() => {
    const data = this.monthlyData();
    if (data.length === 0) return null;
    return data.reduce((best, current) =>
      current.balance > best.balance ? current : best
    );
  });

  worstMonth = computed(() => {
    const data = this.monthlyData();
    if (data.length === 0) return null;
    return data.reduce((worst, current) =>
      current.balance < worst.balance ? current : worst
    );
  });

  hasData = computed(() => this._transactions().length > 0);

  /**
   * Measures Monthly Details' container again at once, so that a render which
   * changed the table's columns leaves it a scroll region, or not, before
   * anything looks for one. Does nothing while no table is drawn.
   */
  remeasureTable(): void {
    this.tableRegion()?.remeasure();
  }

  /** Opens the add form from the empty state, through the app's one quick-add seam. */
  addTransaction(): void {
    this.quickAdd.openAddTransaction();
  }
}
