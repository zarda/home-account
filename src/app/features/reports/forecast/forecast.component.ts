import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  Input,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData } from 'chart.js';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';

import { CurrencyService } from '../../../core/services/currency.service';
import { RecurringService } from '../../../core/services/recurring.service';
import { ChartThemeService, hexToRgba } from '../../../core/services/chart-theme.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { StaleReadsService } from '../../../core/services/stale-reads.service';
import { TranslationService } from '../../../core/services/translation.service';
import { ForecastSeries, buildForecastSeries } from '../../../core/utils/forecast-series.utils';
import { dateOf, parseDayKey } from '../../../core/utils/transaction-date.utils';
import { RecurringOccurrence, Transaction } from '../../../models';
import { ChartDataTableComponent, ChartTableRow, NO_CHART_ROWS } from '../../../shared/components/chart-data-table/chart-data-table.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  pageHeadingOf,
} from '../../../shared/utils/focus-when-rendered';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

export type ForecastHorizon = 30 | 60 | 90;

/**
 * The Forecast tab: scheduled occurrences blended with the period's actuals
 * into a running-net line. The projection baselines at zero on today — the
 * app has no account-balance concept, so the chart shows change, never a
 * balance (ADR 0022). The dataset split at today's tick is the marker: the
 * solid actual line ends where the dashed projection begins.
 *
 * Lives behind matTabContent like the Insights tab: getNextOccurrences opens
 * a live listener that republishes the shared recurring signal, so it must
 * only exist while the tab does, and the subscription is re-made — old one
 * first closed — whenever the horizon changes.
 */
@Component({
  selector: 'app-forecast',
  standalone: true,
  imports: [
    BaseChartDirective,
    ChartDataTableComponent,
    MatButtonToggleModule,
    MatCardModule,
    EmptyStateComponent,
    LoadFailedComponent,
    LoadingSpinnerComponent,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forecast.component.html',
  styleUrl: './forecast.component.scss'
})
export class ForecastComponent implements OnInit, OnDestroy {
  private recurringService = inject(RecurringService);
  private staleReads = inject(StaleReadsService);
  private currencyService = inject(CurrencyService);
  private chartTheme = inject(ChartThemeService);
  private translationService = inject(TranslationService);
  private localeFormat = inject(LocaleFormatService);
  private router = inject(Router);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  @Input() set transactions(value: Transaction[]) {
    this._transactions.set(value);
  }

  @Input() set dateRange(value: { start: Date; end: Date }) {
    this._dateRange.set(value);
  }

  @Input() set currency(value: string) {
    this._currency.set(value);
  }

  private _transactions = signal<Transaction[]>([]);
  private _dateRange = signal<{ start: Date; end: Date }>({ start: new Date(), end: new Date() });
  private _currency = signal('USD');

  readonly horizon = signal<ForecastHorizon>(30);
  readonly horizons: ForecastHorizon[] = [30, 60, 90];
  private occurrences = signal<RecurringOccurrence[]>([]);

  /**
   * The horizon the occurrences held were read for, which is the one the
   * chart, its table and the projected net are drawn over. It follows the
   * horizon chosen only once that horizon's read answers: the old occurrences
   * spread over the new window would be a figure for neither.
   */
  private readonly drawnHorizon = signal<ForecastHorizon>(30);
  private occurrenceSub: Subscription | null = null;

  /**
   * Whether any read has answered since the tab opened, so that figures
   * stand behind whatever state is drawn now: a failed state lowered by a
   * refusal puts them back on screen.
   */
  private drawn = false;

  /**
   * Whether the rules read behind the horizon shown failed before it
   * answered (#564): the tab says so, with a Retry, in place of the empty
   * state and of a projection that would add up to zero.
   */
  readonly loadFailed = signal(false);

  /**
   * Whether the tab's first read, or one a Retry opened, is still out (#639):
   * the tab names what is loading in place of the empty state and of a chart
   * with nothing projected. A horizon change does not raise it, since the
   * spinner would take the place of the toggle just pressed and drop focus.
   */
  readonly isLoading = signal(false);

  chartType = 'line' as const;

  /** Active rules arrive through the same listener the occurrences do. */
  readonly hasRules = computed(() => this.recurringService.activeRecurring().length > 0);

  get currencyCode(): string {
    return this._currency();
  }

  ngOnInit(): void {
    this.subscribeOccurrences({ loading: true });
  }

  ngOnDestroy(): void {
    this.occurrenceSub?.unsubscribe();
  }

  /** Opens the Recurring tab of Budgets, where a rule is added. */
  addRecurring(): void {
    void this.router.navigate(['/budgets'], { queryParams: { tab: 'recurring' } });
  }

  setHorizon(days: ForecastHorizon): void {
    if (this.horizon() === days) return;
    this.horizon.set(days);
    this.subscribeOccurrences({ changed: true });
  }

  /**
   * The stream stays open while its listener lives (it is an onSnapshot under
   * the hood), so the previous subscription must be closed before a new
   * window opens — a horizon toggle must swap listeners, not stack them.
   *
   * The service ends a stopped read as a completion, and says inside it
   * whether the stop was a failure (lastStopFailed); one that came before
   * this window's first answer is owned up to, on a horizon change as on the
   * first load. `retried` marks the read a Retry opened, whose landing hands
   * focus on; a read that replaces that one before it answered takes the
   * landing over (landingOwed). `loading` draws the loading state until the read answers or
   * stops, a refusal included, so that no stop leaves the spinner behind.
   * A stop before the answer that is no failure, a refusal or an abort,
   * draws no failed state, so it puts the horizon chosen back on the one
   * drawn: the toggle would otherwise name a window the chart is not of.
   * `changed` marks the read a horizon change opened: its failure takes the
   * toggle just pressed off the page with the chart, so focus dropped there
   * is handed to the Retry, as after a retried read. The first read's
   * failure follows no press, and moves no focus.
   *
   * A refusal that comes once figures have been drawn (`drawn`) leaves them
   * on screen with no listener behind them, the old one closed and the new
   * one ended, so they followed no later change to the rules until a
   * horizon was pressed (#675). That is a refused horizon change, and as
   * much the refused Retry of a horizon change that failed, whose refusal
   * lowers the failed state over the old horizon's figures. The read of the
   * horizon drawn is opened again, once: `reopened` marks that read, and a
   * refusal of it opens nothing more, so a refusal that repeats, as on an
   * account signing out, cannot loop. Its failure is owned up to as a
   * horizon change's is. A refused first read, or the refused Retry of one
   * that failed, has no figures to keep live and opens nothing.
   *
   * The subscription is held before the read is subscribed to, since a read
   * that ends as it is subscribed to opens the next one from inside that
   * call, and the one held must then be the newer.
   */
  private subscribeOccurrences({ retried = false, loading = false, changed = false, reopened = false } = {}): void {
    let answered = false;
    const lands = retried || this.landingOwed;
    this.landingOwed = lands;
    const horizon = this.horizon();
    this.occurrenceSub?.unsubscribe();
    this.loadFailed.set(false);
    this.isLoading.set(loading);
    const held = new Subscription();
    this.occurrenceSub = held;
    held.add(this.recurringService
      .getNextOccurrences(horizon)
      .subscribe({
        next: occurrences => {
          const first = !answered;
          answered = true;
          this.drawn = true;
          this.occurrences.set(occurrences);
          this.drawnHorizon.set(horizon);
          this.isLoading.set(false);
          if (first && lands) this.focusAfterRetry(true);
        },
        complete: () => {
          const failed = !answered && !!this.recurringService.lastStopFailed;
          this.isLoading.set(false);
          this.loadFailed.set(failed);
          const refused = !answered && !failed;
          if (refused) this.horizon.set(this.drawnHorizon());
          if (!answered && (lands || (changed && failed))) this.focusAfterRetry(lands);
          if (refused && this.drawn && !reopened) this.subscribeOccurrences({ changed: true, reopened: true });
        },
      }));
  }

  /**
   * The rules read as the shell's *Refresh* and *Retry* reach it while it
   * stands failed: run again for the horizon chosen, on a new listener.
   */
  private readonly failedRules = this.staleReads.registerFailed({
    stands: () => this.loadFailed(),
    reopen: retried => this.subscribeOccurrences({ retried, loading: true }),
  });

  /** Opens the rules read again, and with it every other read of the app that stopped. */
  retry(): void {
    this.holdFocusOnPageHeading();
    this.staleReads.reopenStopped(this.failedRules);
  }

  /**
   * Whether a Retry's landing is still owed: set as its read opens, kept
   * across a read that replaces that one, and cleared as the landing is
   * queued.
   */
  private landingOwed = false;

  /**
   * The hold the last Retry made (holdFocusWhenRendered), for the landing
   * after the read to end: it knows whether focus on the heading is still
   * the hold's or the reader's own, and where the press was made. Null when
   * Retry was not pressed, or the
   * forecast is drawn outside a page.
   */
  private hold: FocusHold | null = null;

  /**
   * Stands focus on the heading of the page the forecast is drawn in, having
   * none of its own, as the Retry leaves with focus on it, until the read
   * lands and hands focus on (focusAfterRetry). The Retry of a horizon change
   * whose read failed is the same Retry, and is held the same way. Called
   * before the read is opened: one that answers as it is subscribed to queues
   * both landings for one render, and they run in the order they were
   * queued. The page is not scrolled to its heading, and focus the reader
   * holds anywhere else stays there.
   */
  private holdFocusOnPageHeading(): void {
    const heading = pageHeadingOf(this.focus.host);
    this.hold?.release();
    this.hold = heading && holdFocusWhenRendered(this.focus, heading);
  }

  /**
   * Once the read a Retry opened has landed, focus, held on the page's
   * heading meanwhile, goes to the chosen horizon; with no rule to project, to
   * the empty state's button where it has one; and to the Retry again if the
   * read failed again. A horizon change whose read failed lands on the Retry
   * the same way, its toggle gone, but from the document alone: no Retry
   * stood focus on the heading for it (`retried`), and a reader standing
   * there stays, unless it replaced a retried read that had not answered. Focus the reader has put anywhere else stays there, and so
   * does focus the reader put on the heading themselves or came back to it
   * with. The hold is let go as the landing is queued, so no later landing
   * moves focus from the heading. A retried read's landing out of view is
   * focused where it stands while the place the Retry was pressed from is
   * still in view.
   */
  private focusAfterRetry(retried: boolean): void {
    this.landingOwed = false;
    const held = this.hold;
    this.hold = null;
    if (!retried) held?.release();
    focusWhenRendered(
      this.focus,
      ['.horizon-toggle .mat-button-toggle-checked button', 'app-empty-state button', '.load-failed-landing'],
      { onlyIfDropped: true, held: retried ? held : null }
    );
  }

  /**
   * The period's actuals and the horizon's occurrences, each as its own
   * running net on one axis of days. A row whose date does not read falls
   * back to the epoch, which lands before any period start and so drops out
   * of the window.
   */
  readonly series = computed<ForecastSeries>(() => {
    const currency = this._currency();
    return buildForecastSeries({
      today: new Date(),
      horizonDays: this.drawnHorizon(),
      periodStart: this._dateRange().start,
      actuals: this._transactions().map(t => ({
        date: dateOf(t),
        amount: this.currencyService.amountInBase(t, currency),
        type: t.type
      })),
      occurrences: this.occurrences().map(o => ({
        date: o.date,
        amount: this.currencyService.convert(o.amount, o.currency, currency),
        type: o.type
      }))
    });
  });

  /** Net change the schedule adds up to by the end of the horizon. */
  readonly projectedNet = computed(() => {
    const projected = this.series().projectedCumulative;
    for (let i = projected.length - 1; i >= 0; i -= 1) {
      const value = projected[i];
      if (value !== null) return value;
    }
    return 0;
  });

  readonly projectedNetLabel = computed(() =>
    this.currencyService.formatCurrency(this.projectedNet(), this._currency())
  );

  /** Days each plotted point spans; 1 while the period fits the ceiling. */
  readonly bucketDays = computed(() => this.series().bucketDays);

  /**
   * One formatter over at most MAX_FORECAST_POINTS entries — the bucketing is
   * what bounds this. A period opening in 2015 used to format a few thousand
   * labels on every recompute.
   *
   * The year is carried only when the span needs it: a chart that opens and
   * closes in the same calendar year reads better without it repeated on
   * every tick.
   */
  private readonly bucketLabels = computed(() => {
    const ends = this.series().bucketEnds;
    const dates = ends.map(key => parseDayKey(key));
    const years = new Set(dates.map(date => date?.getFullYear()).filter(year => year != null));

    const format = new Intl.DateTimeFormat(this.translationService.getIntlLocale(), {
      month: 'short',
      day: 'numeric',
      ...(years.size > 1 ? { year: 'numeric' as const } : {})
    });
    return dates.map((date, i) => (date ? format.format(date) : ends[i]));
  });

  chartOptions = computed((): ChartConfiguration<'line'>['options'] => {
    const axis = this.chartTheme.axis();
    const palette = this.chartTheme.palette();
    const currency = this._currency();
    const symbol = this.currencyService.getCurrencyInfo(currency)?.symbol ?? currency;

    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: this.chartTheme.animation(),
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: this.chartTheme.legendLabels() },
        tooltip: {
          titleFont: { family: palette.fontFamily },
          bodyFont: { family: palette.fontFamily },
          callbacks: {
            /**
             * A point reads as its table cell does, behind its series' name,
             * through `CurrencyService.formatCurrency`: left to the chart, it
             * was a bare grouped number with no currency. A point with no
             * finite value prints no line, as its table cell stays empty: a
             * zero there would be a figure the series never held.
             */
            label: context => {
              const value = context.parsed.y;
              return typeof value === 'number' && Number.isFinite(value)
                ? `${context.dataset.label}: ${this.currencyService.formatCurrency(value, currency)}`
                : '';
            }
          }
        }
      },
      scales: {
        x: { ...axis },
        y: {
          ...axis,
          ticks: {
            ...axis.ticks,
            callback: value => `${symbol}${this.localeFormat.formatNumber(Number(value))}`
          }
        }
      }
    };
  });

  chartData = computed((): ChartData<'line'> => {
    const series = this.series();
    const palette = this.chartTheme.palette();
    return {
      labels: this.bucketLabels(),
      datasets: [
        {
          label: this.translationService.t('reports.forecastActualSeries'),
          data: series.actualCumulative,
          borderColor: palette.accentEdge,
          backgroundColor: hexToRgba(palette.accent, 0.1),
          pointRadius: 0,
          tension: 0.25,
          fill: false
        },
        {
          label: this.translationService.t('reports.forecastProjectedSeries'),
          data: series.projectedCumulative,
          borderColor: palette.incomeEdge,
          backgroundColor: hexToRgba(palette.income, 0.1),
          borderDash: [6, 4],
          pointRadius: 0,
          tension: 0.25,
          fill: false
        }
      ]
    };
  });

  /** The table's column headers: the date, then the chart's two series by their legend's words. */
  readonly tableColumns = computed(() => [
    this.translationService.t('common.date'),
    this.translationService.t('reports.forecastActualSeries'),
    this.translationService.t('reports.forecastProjectedSeries')
  ]);

  /**
   * The chart's points as table rows, from the series and the axis labels
   * the chart reads: one per bucket, headed by the axis's own date, with the
   * actuals to date and the projection in the reader's currency, and no
   * value where the series has none (the actuals after today, the
   * projection before it).
   */
  readonly tableRows = computed((): ChartTableRow[] => {
    const series = this.series();
    const currency = this._currency();
    const format = (value: number | null) =>
      value === null ? null : this.currencyService.formatCurrency(value, currency);
    return this.bucketLabels().map((header, i) => ({
      header,
      cells: [format(series.actualCumulative[i]), format(series.projectedCumulative[i])]
    }));
  });

  /** Whether the table under the chart is open. The table writes it. */
  readonly tableOpen = signal(false);

  /**
   * What the table is handed: its rows while it is open and none while it is
   * closed, so `tableRows` is not computed, and no figure formatted, for a
   * table nobody is reading.
   */
  readonly shownTableRows = computed((): readonly ChartTableRow[] =>
    this.tableOpen() ? this.tableRows() : NO_CHART_ROWS
  );
}
