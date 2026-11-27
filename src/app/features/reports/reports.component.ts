import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DOCUMENT } from '@angular/common';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { MatTabGroup, MatTabsModule } from '@angular/material/tabs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';

import { TransactionService } from '../../core/services/transaction.service';
import { CategoryService } from '../../core/services/category.service';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { PendingFiltersService } from '../../core/services/pending-filters.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TabStripScrollDirective } from '../../shared/directives/tab-strip-scroll.directive';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import {
  PeriodSelectorComponent,
  PeriodSelection,
  defaultPeriodSelection,
} from '../../shared/components/period-selector/period-selector.component';
import { SpendingAnalysisComponent } from './spending-analysis/spending-analysis.component';
import { CategoryBreakdownComponent } from './category-breakdown/category-breakdown.component';
import { RecurringBreakdownComponent } from './recurring-breakdown/recurring-breakdown.component';
import { CountryBreakdownComponent } from './country-breakdown/country-breakdown.component';
import { MonthlyComparisonComponent } from './monthly-comparison/monthly-comparison.component';
import { InsightsTabComponent } from './insights/insights-tab.component';
import { ForecastComponent } from './forecast/forecast.component';
import { ExportDialogComponent } from './export-dialog/export-dialog.component';
import { Transaction, baseCurrencyOf} from '../../models';
import { AccessibilityService } from '../../core/services/accessibility.service';
import {
  sumByType,
} from '../../core/utils/transaction-aggregation.utils';
import { addMonths, clampToEndOfToday, yearWindow } from '../../core/utils/transaction-date.utils';
import { tabIndexFromParam } from '../../core/utils/tab-query-param.utils';
import { errorCode, isRefused } from '../../core/utils/firebase-error.utils';

/** The tab strip's sections, in the order the template lays them out. */
export const REPORT_TABS = ['analysis', 'categories', 'monthly', 'insights', 'forecast'] as const;

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    PageHeaderComponent,
    PeriodSelectorComponent,
    CommonModule,
    MatTabsModule,
    TabStripScrollDirective,
    MatIconModule,
    MatButtonModule,
    LoadingSpinnerComponent,
    SpendingAnalysisComponent,
    CategoryBreakdownComponent,
    RecurringBreakdownComponent,
    CountryBreakdownComponent,
    MonthlyComparisonComponent,
    InsightsTabComponent,
    ForecastComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss',
})
export class ReportsComponent implements OnInit, OnDestroy {
  private transactionService = inject(TransactionService);
  private categoryService = inject(CategoryService);
  private authService = inject(AuthService);
  private currencyService = inject(CurrencyService);
  private dialog = inject(MatDialog);
  private analytics = inject(AnalyticsService);
  private pendingFilters = inject(PendingFiltersService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private accessibility = inject(AccessibilityService);

  isLoading = signal(true);

  /**
   * The tab shown. A ?tab= link sets it, as the page is built and while it
   * is open (the data hub links at /reports?tab=insights, and a link may
   * arrive while the page is open on another tab); after that the tab strip
   * owns it, through the two-way `selectedIndex` binding. The link is taken
   * off the URL once read, so a change of any other parameter does not drag
   * the reader back to it.
   */
  selectedTabIndex = tabIndexFromParam(this.route.snapshot.queryParamMap.get('tab'), REPORT_TABS);

  /** The strip, once the page is past its loading gate. */
  private tabStrip = viewChild(MatTabGroup);

  /** The strip's own element, to tell whether focus is on one of its tabs. */
  private tabStripElement = viewChild(MatTabGroup, { read: ElementRef<HTMLElement> });

  private document = inject(DOCUMENT);

  /** 0ms under prefers-reduced-motion (tab slide bypasses the CSS switch). */
  readonly tabAnimationDuration = this.accessibility.tabAnimationDuration;

  /**
   * The signed-in account's base currency, USD where none is set, which every
   * tab and the export total and format their amounts in.
   */
  baseCurrency = computed(() => baseCurrencyOf(this.authService.currentUser()));

  /**
   * The whole selection, not just its dates. The insights tab derives a trailing
   * window from it, which needs the option to know how far back to look.
   */
  selectedPeriod = signal<PeriodSelection>(defaultPeriodSelection());

  /**
   * The oldest month the selector's pickers offer; null until read, and for
   * good when the read fails.
   */
  pickerFloor = signal<Date | null>(null);

  /** Date range for child components; the shared period selector drives it. */
  dateRange = computed<{ start: Date; end: Date }>(() => {
    const selection = this.selectedPeriod();
    return { start: selection.start, end: selection.end };
  });

  /**
   * The selected period's rows, as getByDateRange writes them into
   * TransactionService's shared signal: every tab but Insights, and the
   * export, read them.
   */
  transactions = this.transactionService.transactions;
  categories = this.categoryService.categories;

  /**
   * The selected window shifted back a year, for the monthly comparison's
   * year-over-year figures. Kept apart from `transactions` on purpose: that
   * signal is what all four tabs render, so the prior-year rows must never
   * reach it.
   *
   * A read that answered and then stops on a shutdown (`aborted`, as when
   * the site's storage is cleared under the open page) or a refusal (the
   * sign-in it was opened under has ended) keeps what it read, as the
   * dashboard's period reads do. Any other failure, or a stop before the
   * read answered, is not a page failure either: the comparison has nothing
   * to compare against, and is empty. The clear before each read is what
   * keeps a read that never answered empty: a stop on a shutdown or a
   * refusal touches nothing, so before the first answer it leaves the
   * cleared list as it is, never the window left.
   */
  priorYearTransactions = signal<Transaction[]>([]);
  private priorYearSub?: Subscription;
  /**
   * The current window's read, held as priorYearSub is: a reload supersedes it
   * and the page's destroy releases it.
   */
  private rangeSub?: Subscription;
  /** The categories read, open while its listener lives: released on destroy. */
  private categoriesSub?: Subscription;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => this.followTabLink(params));
  }

  /**
   * Opens the tab a link names, then takes the name off the URL, as the
   * budgets page does. It names something to do once: left there, a second
   * tap on the same link would be a navigation to the URL the page is
   * already on, which the router ignores. The strip is moved as well as the
   * field: it reports a tab the reader chose a turn after it moves, and a
   * link that arrives inside that turn finds the field still on the tab the
   * last link named, so the binding alone would write nothing. A moved strip
   * emits `selectedTabChange`, so the tab is reported as a chosen one is,
   * once. The stripped URL comes back through here and does nothing.
   *
   * Focus on one of the strip's tabs goes to the tab the link opens, so the
   * focus indicator, Enter and the arrow keys start where the strip now is.
   * Left where it was, focus would stay on the old tab while the strip's
   * keys moved on: the strip's render moves its key manager to the opened
   * tab without moving focus, so Enter on the old tab chooses nothing and
   * the arrow keys move from the opened tab, not from the one that shows
   * focus. Focus moves before that render, because once the key manager is
   * on the opened tab `focusTab` finds it there and moves nothing. Focus
   * outside the strip is not moved; focus inside the panel the link leaves
   * goes with that panel's content, which the strip takes out of the page
   * when the move ends.
   */
  private followTabLink(params: ParamMap): void {
    if (!params.has('tab')) return;
    const index = tabIndexFromParam(params.get('tab'), REPORT_TABS);
    this.selectedTabIndex = index;
    const strip = this.tabStrip();
    if (strip) {
      strip.selectedIndex = index;
      if (this.focusIsOnATab()) strip.focusTab(index);
    }
    this.cdr.markForCheck();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Whether focus is on a tab of this page's strip, not on a tab of any other strip. */
  private focusIsOnATab(): boolean {
    const tab = this.document.activeElement?.closest('[role="tab"]');
    return !!tab && tab.closest('mat-tab-group') === this.tabStripElement()?.nativeElement;
  }

  /**
   * Base-currency value: write-time snapshot first (deterministic), live
   * conversion only as a legacy fallback.
   */
  private toBaseCurrency(t: Transaction): number {
    return this.currencyService.amountInBase(t, this.baseCurrency());
  }

  /** Computed totals (using dynamic conversion) */
  private typeTotals = computed(
    () => sumByType(this.transactions(), t => this.toBaseCurrency(t)));

  totalIncome = computed(() => this.typeTotals().income);
  totalExpenses = computed(() => this.typeTotals().expense);
  balance = computed(() => this.typeTotals().balance);

  ngOnInit(): void {
    // Categories are period-independent: one live subscription for the page's
    // lifetime, not one per period change inside loadData().
    this.categoriesSub = this.categoryService.loadCategories().subscribe();
    this.loadData();
    this.loadPickerFloor();
  }

  /**
   * The Firestore wrappers behind the three reads never complete, so a page
   * dropped without these unsubscribes would leave their listeners running for
   * the rest of the session.
   */
  ngOnDestroy(): void {
    // The Firestore wrappers behind these windows never complete, so dropping
    // the page without this leaves listeners running for the rest of the
    // session.
    this.priorYearSub?.unsubscribe();
    this.rangeSub?.unsubscribe();
    this.categoriesSub?.unsubscribe();
  }

  /**
   * Which report each tab index is, for reporting.
   *
   * The tabs carry no identifier of their own — they are ordered mat-tab
   * elements — so the mapping has to live somewhere, and somewhere that will
   * be noticed if a tab is inserted. Reordering the tabs without updating this
   * list silently relabels the data in GA4.
   */
  private static readonly REPORT_TYPES = [
    'spending_analysis',
    'category_breakdown',
    'monthly_comparison',
    'insights',
    'forecast',
  ] as const;

  /**
   * Tabs already reported for this component instance.
   *
   * The tab group lives inside the @else of an isLoading() guard, so changing
   * the period destroys and recreates it. MatTabGroup does not emit
   * selectedTabChange on creation, so without this the landing tab would go
   * unreported on entry — and with a naive fix it would be reported again
   * after every period change.
   */
  private reportedTabs = new Set<number>();

  onTabChange(index: number): void {
    this.reportTab(index);
  }

  private reportTab(index: number): void {
    if (this.reportedTabs.has(index)) return;
    const reportType = ReportsComponent.REPORT_TYPES[index];
    if (!reportType) return;
    this.reportedTabs.add(index);
    this.analytics.trackReportView({ report_type: reportType });
  }

  onPeriodSelection(selection: PeriodSelection): void {
    this.selectedPeriod.set(selection);
    this.loadData();
  }

  /**
   * Read once: a period change does not move the oldest row. An account with
   * no rows still gets this year, so the pickers are not left without a floor.
   */
  private loadPickerFloor(): void {
    this.transactionService.getEarliestTransactionDateFromServer().then(
      earliest => this.pickerFloor.set(earliest ?? yearWindow(new Date().getFullYear()).start),
      // Offline or refused: no floor, rather than one read from a partial cache.
      () => undefined,
    );
  }

  /**
   * A category picked in the breakdown donut: open the transaction list on the
   * rows behind it. Handing the set over as live filters (rather than a query
   * param) is what makes it arrive visible and clearable in the filter surface.
   * The type travels with the event because the tab's toggle decides which
   * side of the ledger the donut is showing.
   */
  onCategoryDrillDown(event: { categoryId: string; type: 'expense' | 'income' }): void {
    const range = this.dateRange();
    this.pendingFilters.apply({
      categoryId: event.categoryId,
      type: event.type,
      startDate: range.start,
      endDate: range.end,
    });
    void this.router.navigate(['/transactions']);
  }

  openExportDialog(): void {
    this.dialog.open(ExportDialogComponent, {
      width: '100%',
      maxWidth: '500px',
      data: {
        transactions: this.transactions(),
        categories: this.categories(),
        dateRange: this.dateRange(),
        currency: this.baseCurrency()
      }
    });
  }

  private loadData(): void {
    this.isLoading.set(true);
    const range = this.dateRange();

    // The period selector hands out whole calendar bounds, so "This Month" on
    // the 15th runs to the 31st. Shifting that end back a year unchanged would
    // weigh a month-to-date window against a complete one — roughly -50% read
    // as an improvement — and would give months that have not happened yet a
    // full year-ago figure to be "-100%" against. Clamping first makes the
    // comparison month-to-date vs month-to-date, the same semantic the
    // dashboard's getPeriodDates() documents.
    const clampedEnd = clampToEndOfToday(range.end, new Date());

    // Same window a year back, through the non-mutating reader: getByDateRange
    // would publish these rows to the shared `transactions` signal and every
    // tab would start showing last year's figures. Cleared first so a period
    // change cannot flash the old year's comparison against the new period,
    // and deliberately outside the isLoading gate — the page renders as soon
    // as the current window is in, and the comparison fills in behind it.
    this.priorYearSub?.unsubscribe();
    this.priorYearTransactions.set([]);
    this.priorYearSub = this.transactionService
      .getTransactionsInRange(addMonths(range.start, -12), addMonths(clampedEnd, -12))
      .subscribe({
        next: rows => this.priorYearTransactions.set(rows),
        error: error => {
          if (isRefused(error) || errorCode(error) === 'aborted') return;
          this.priorYearTransactions.set([]);
        },
      });

    this.rangeSub?.unsubscribe();
    this.rangeSub = this.transactionService.getByDateRange(range.start, range.end).subscribe({
      next: () => this.finishLoading(),
      error: () => this.finishLoading()
    });
  }

  private finishLoading(): void {
    this.isLoading.set(false);
    // The tab group only exists once loading finishes, and it does not emit a
    // change for the tab it opens on. Without this the landing report — the
    // most-viewed one — would look like the least-viewed.
    this.reportTab(this.selectedTabIndex);
  }
}
