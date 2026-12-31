import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DOCUMENT } from '@angular/common';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { MatTabGroup, MatTabsModule } from '@angular/material/tabs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';

import { StaleReadsService } from '../../core/services/stale-reads.service';
import { TransactionService } from '../../core/services/transaction.service';
import { CategoryService } from '../../core/services/category.service';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { PendingFiltersService } from '../../core/services/pending-filters.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { LoadFailedComponent } from '../../shared/components/load-failed/load-failed.component';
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
import { readFailed } from '../../core/utils/firebase-error.utils';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  holdsFocus,
} from '../../shared/utils/focus-when-rendered';
import { dialogSize } from '../../core/config/dialog.config';
import { uniqueElementId } from '../../core/utils/element-id.utils';

/** The tab strip's sections, in the order the template lays them out. */
export const REPORT_TABS = ['analysis', 'categories', 'monthly', 'insights', 'forecast'] as const;

/** The heading focus stands on while the read the period's Retry opened is out. */
const PAGE_HEADING = 'h1.page-title';

/** The heading focus stands on while the read the comparison's own Retry opened is out. */
const COMPARISON_HEADING = 'app-monthly-comparison #monthly-details-title';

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
    LoadFailedComponent,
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
  private staleReads = inject(StaleReadsService);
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
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  isLoading = signal(true);

  private readonly periodFailed = signal(false);

  /** The id of the line that says why Export is held, which the button names as its description. */
  readonly exportHintId = uniqueElementId('reports-export-hint');

  /**
   * Why Export has nothing to act on, as a catalog key, or null when it has: the period's read is
   * still out, it failed, or it answered with no row. While it is set the button is disabled yet
   * focusable, the reason stands beside it as its description, and a press opens nothing.
   */
  readonly exportHeldKey = computed<string | null>(() => {
    if (this.isLoading()) return 'reports.exportLoading';
    if (this.periodReadFailed()) return 'reports.exportLoadFailed';
    return this.transactions().length === 0 ? 'reports.exportNothing' : null;
  });

  /**
   * Whether the selected period's read failed before it answered (#564).
   * The rows the tabs draw are TransactionService's one shared list, written
   * only by an answer, so after such a read they are another period's, or
   * another page's: every tab fed by them alone says the read failed, with a
   * Retry, in place of its figures, whatever that list holds. A refusal or an
   * abort never sets it, nor does a stop after the period's own answer, and
   * each load starts by clearing it. Patterns reads for itself and is drawn
   * as it is. The forecast reads its own occurrences, but its actuals are
   * the period's rows, so it is held back with the tabs the period feeds.
   */
  readonly periodReadFailed = this.periodFailed.asReadonly();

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

  /** The Monthly tab's comparison, once its tab has been drawn. */
  private monthlyComparison = viewChild(MonthlyComparisonComponent);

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
   * dashboard's period reads do. A failure after an answer never reaches
   * this page: the read is held (StaleReadsService), keeps what it read and
   * is marked stale for the shell's Refresh. Only a failure before the read
   * answered leaves the comparison with nothing to compare against, and
   * empty, and that one is said in the Monthly tab (`priorYearFailed`). The
   * clear before each read is what keeps a read that never answered empty: a
   * stop on a shutdown or a refusal touches nothing, so before the first
   * answer it leaves the cleared list as it is, never the window left.
   */
  priorYearTransactions = signal<Transaction[]>([]);
  private priorYearSub?: Subscription;

  /**
   * Whether the read of the year before failed before it answered (#640).
   * An empty list alone reads as an account with no history a year ago, so
   * the Monthly tab says the comparison could not be loaded, with a Retry of
   * its own: the period's Retry is not on screen when the period itself
   * loaded. A refusal or an abort never sets it, and each load, a period
   * change included, starts by clearing it.
   */
  readonly priorYearFailed = signal(false);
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
   * inside the panel the link leaves would go with that panel's content,
   * which the strip takes out of the page when the move ends, so a link
   * that changes the tab hands it to the opened tab once the render has
   * settled, if it has dropped by then or is still inside the strip, in
   * the leaving panel Material keeps while its move animates. Where focus
   * was is read before the switch. Focus elsewhere, the page itself included, is not moved, and a
   * link to the tab already shown moves nothing.
   */
  private followTabLink(params: ParamMap): void {
    if (!params.has('tab')) return;
    const index = tabIndexFromParam(params.get('tab'), REPORT_TABS);
    this.selectedTabIndex = index;
    const strip = this.tabStrip();
    if (strip) {
      const group = this.tabStripElement()?.nativeElement ?? null;
      const leavesBody = index !== strip.selectedIndex && !this.focusIsOnATab() && holdsFocus(group);
      strip.selectedIndex = index;
      if (this.focusIsOnATab()) strip.focusTab(index);
      if (leavesBody) {
        focusWhenRendered(this.focus, '.reports-tabs > mat-tab-header [role="tab"][aria-selected="true"]', {
          onlyIfDropped: true,
          from: group,
        });
      }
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

  /** Opens the export dialog over the period's rows; nothing while Export is held (`exportHeldKey`). */
  openExportDialog(): void {
    if (this.exportHeldKey() !== null) return;
    this.dialog.open(ExportDialogComponent, {
      ...dialogSize('form'),
      data: {
        transactions: this.transactions(),
        categories: this.categories(),
        dateRange: this.dateRange(),
        currency: this.baseCurrency()
      }
    });
  }

  /**
   * Opens the period's read, and the read of the same window a year back
   * (loadPriorYear).
   * A stop of the period's read before its first answer that is a failure
   * (readFailed) is owned up to, on a first load and on a period change
   * alike; a refusal or an abort is not, and a stop after an answer leaves
   * the page as it stood. `retried` marks the read a Retry opened, whose
   * landing hands focus on.
   *
   * A read that replaces a retried one before that answered, as a period
   * change does, takes its landing over (landingOwed): the Retry's button is
   * gone and its hold may still stand focus on a heading, and the read that
   * answers in its place is the one that can hand it on. The comparison's
   * own Retry is taken over the same way, since this opens the year
   * before's read anew and draws the spinner over Monthly Details; what is
   * owed then is the period's landing.
   *
   * `aside` marks a failed read that another control opened again. The page
   * stays as it is drawn, the failed state included, until that read lands:
   * the spinner would take the tab strip off the page, and with it the tab
   * the reader stands on or the *Try again* they pressed. Its landing moves
   * no focus but the reader's own on the period's Retry, which that landing
   * can take away (handOnFromPeriodRetry).
   */
  private loadData({ retried = false, aside = false } = {}): void {
    let answered = false;
    const lands = retried || this.landingOwed !== null;
    this.landingOwed = lands ? 'period' : null;
    if (!aside) {
      this.isLoading.set(true);
      this.periodFailed.set(false);
    }
    const range = this.dateRange();

    this.loadPriorYear();

    this.rangeSub?.unsubscribe();
    this.rangeSub = this.transactionService.getByDateRange(range.start, range.end).subscribe({
      next: () => {
        const first = !answered;
        answered = true;
        if (aside) this.handOnFromPeriodRetry();
        this.periodFailed.set(false);
        this.finishLoading();
        if (first && lands) this.focusAfterRetry();
      },
      error: (error: unknown) => {
        const failed = !answered && readFailed(error);
        if (aside && !failed) this.handOnFromPeriodRetry();
        this.periodFailed.set(failed);
        this.finishLoading();
        if (!answered && lands) this.focusAfterRetry();
      }
    });
  }

  /**
   * Opens the read of the selected window a year back, closing the one
   * before it. A stop before its first answer that is a failure (readFailed)
   * is owned up to in the Monthly tab; a refusal or an abort is not.
   * `retried` marks the read the comparison's own Retry opened, whose landing
   * hands focus on.
   */
  private loadPriorYear(retried = false): void {
    let answered = false;
    if (retried) this.landingOwed = 'priorYear';
    const range = this.dateRange();
    const clampedEnd = clampToEndOfToday(range.end, new Date());

    this.priorYearSub?.unsubscribe();
    this.priorYearTransactions.set([]);
    this.priorYearFailed.set(false);
    this.priorYearSub = this.transactionService
      .getTransactionsInRange(addMonths(range.start, -12), addMonths(clampedEnd, -12))
      .subscribe({
        next: rows => {
          const first = !answered;
          answered = true;
          this.priorYearTransactions.set(rows);
          if (first && retried) this.focusAfterPriorYearRetry();
        },
        error: (error: unknown) => {
          if (readFailed(error)) {
            this.priorYearTransactions.set([]);
            this.priorYearFailed.set(true);
          }
          if (!answered && retried) this.focusAfterPriorYearRetry();
        },
      });
  }

  /**
   * The period's read as the shell's *Refresh* and *Retry* reach it while it
   * stands failed. It opens the year before's with it.
   */
  private readonly failedPeriod = this.staleReads.registerFailed({
    stands: () => this.periodFailed(),
    reopen: retried => this.loadData({ retried, aside: !retried }),
  });

  /**
   * The read of the year before, in the same way, on its own while the
   * period's stands: over a failed period it is opened with that one.
   */
  private readonly failedPriorYear = this.staleReads.registerFailed({
    stands: () => this.priorYearFailed() && !this.periodFailed(),
    reopen: retried => this.loadPriorYear(retried),
  });

  /**
   * Runs the read of the year before again, on a new listener, and with it
   * every other read of the app that stopped; the period's own, which
   * answered, is left.
   */
  retryPriorYear(): void {
    this.holdFocusOn(COMPARISON_HEADING);
    this.staleReads.reopenStopped(this.failedPriorYear);
  }

  /**
   * The landing a Retry is still owed: set as its read opens, kept across a
   * read that replaces that one, and cleared as the landing is queued. Null
   * when no retried read is out.
   */
  private landingOwed: 'period' | 'priorYear' | null = null;

  /**
   * The hold the last Retry made, the period's or the comparison's, for the
   * landing of its read to end: it knows whether focus on the heading is
   * still the hold's or the reader's own, and where the press was made.
   */
  private hold: FocusHold | null = null;

  /**
   * Stands focus on `heading` as a Retry leaves the page with focus on it,
   * until its read lands and hands focus on: the page's heading for the
   * period's Retry, whose spinner replaces the tab strip and every body, and
   * Monthly Details' own for the comparison's, which stands right above the
   * sentence that left. Called before the read is opened: one that answers
   * as it is subscribed to queues both landings for one render, and they run
   * in the order they were queued. The page is not scrolled to either, and
   * focus the reader holds anywhere else stays there.
   */
  private holdFocusOn(heading: string): void {
    this.hold = holdFocusWhenRendered(this.focus, heading, this.hold);
  }

  /**
   * Once the read the comparison's Retry opened has landed, focus, held on
   * Monthly Details' heading meanwhile, goes to Monthly Details' table where that is a
   * scroll region, a tab stop of its own; where the table fits, to the
   * Monthly tab's label. A read that failed again draws the Retry again, and
   * focus goes back to it. Focus the reader has put anywhere else stays
   * there, on the heading too where they went to it themselves or came back
   * to it. The tab's label can stand a screen above the table the reader
   * pressed in: out of view, it is focused where it stands and the page is
   * left with the reader, while the place of the press is still in view.
   *
   * The column the read brings back can be what makes the table scroll, and
   * the region measures itself only as sizes are reported, a frame later. So
   * it is measured in a render hook registered ahead of the hand-off's: hooks
   * of one phase run in the order they were registered.
   */
  private focusAfterPriorYearRetry(): void {
    if (this.focus.destroyRef.destroyed) return;
    this.landingOwed = null;
    const held = this.hold;
    this.hold = null;
    afterNextRender(() => this.monthlyComparison()?.remeasureTable(), { injector: this.focus.injector });
    focusWhenRendered(
      this.focus,
      [
        'app-monthly-comparison .prior-year-failed .load-failed-landing',
        'app-monthly-comparison .table-container[tabindex="0"]',
        '.mat-mdc-tab[aria-selected="true"]',
      ],
      { onlyIfDropped: true, held }
    );
  }

  /**
   * Runs the selected period's reads again, on new listeners, as a period
   * change runs them, and with them every other read of the app that stopped.
   */
  retry(): void {
    this.holdFocusOn(PAGE_HEADING);
    this.staleReads.reopenStopped(this.failedPeriod);
  }

  /**
   * Once the read a Retry opened has landed, focus, held on the page's
   * heading while the strip gave way to the spinner, goes to the first control in the body of the tab
   * shown; where that body has none, to the tab's own label in the strip.
   * A read that failed again draws the Retry as that first control. Focus
   * the reader has put anywhere else stays there, on the heading too where
   * they went to it themselves or came back to it. A first control out of
   * view is focused where it stands, the page left with the reader, while
   * the place of the press is still in view.
   */
  private focusAfterRetry(): void {
    this.landingOwed = null;
    const held = this.hold;
    this.hold = null;
    const control = ':is(button, a[href], input, select, textarea, [tabindex="0"]):not([disabled])';
    focusWhenRendered(
      this.focus,
      [`.mat-mdc-tab-body-active ${control}`, '.mat-mdc-tab[aria-selected="true"]', '.load-failed-landing'],
      { onlyIfDropped: true, held }
    );
  }

  /**
   * Hands focus on from the period's Retry in the tab shown as a read another
   * control opened lands under it: the button stays drawn, and a tab stop,
   * while that read is out, and leaves by itself as it answers. Focus goes
   * where it would had the reader pressed that Retry and been answered at
   * once: the page is left where they are while that Retry is in view, and
   * scrolls to the landing where they had scrolled away from it. Called
   * before the render that takes the button away, and not for a read that
   * failed again, which leaves the button and the focus on it. Focus anywhere
   * else stays there.
   */
  private handOnFromPeriodRetry(): void {
    if (!this.document.activeElement?.closest('.period-load-failed')) return;
    this.holdFocusOn(PAGE_HEADING);
    this.focusAfterRetry();
  }

  private finishLoading(): void {
    this.isLoading.set(false);
    this.reportTab(this.selectedTabIndex);
  }
}
