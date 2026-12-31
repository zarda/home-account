import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { map } from 'rxjs/operators';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { TransactionService } from '../../core/services/transaction.service';
import { BudgetService } from '../../core/services/budget.service';
import { GoalService } from '../../core/services/goal.service';
import { CategoryService } from '../../core/services/category.service';
import { CurrencyService } from '../../core/services/currency.service';
import { AuthService } from '../../core/services/auth.service';
import { OnboardingService } from '../../core/services/onboarding.service';
import { RecurringService } from '../../core/services/recurring.service';
import { InsightSnapshotService } from '../../core/services/insight-snapshot.service';
import { StaleReadsService } from '../../core/services/stale-reads.service';
import { TranslationService } from '../../core/services/translation.service';
import { PendingFiltersService } from '../../core/services/pending-filters.service';
import { WidgetSnapshotService } from '../../core/services/widget-snapshot.service';
import { CloudLLMProviderService } from '../../core/services/cloud-llm-provider.service';
import { WeeklyRecapService } from '../../core/services/weekly-recap.service';
import { AnnouncerService } from '../../core/services/announcer.service';
import { PageArrivalService } from '../../core/services/page-arrival.service';
import {
  Transaction,
  Category,
  CategoryTotal,
  UpcomingSchedule,
  RAG_TIER_CONFIGS,
  effectiveRagLevel,
  baseCurrencyOf,
  DashboardCardId,
  weeklyRecapEnabled,
} from '../../models';
import {
  groupExpensesByCategoryWithCounts,
  roundMoney,
  sumByType,
} from '../../core/utils/transaction-aggregation.utils';
import {
  DateWindow,
  clampWindowToNow,
  monthWindow,
  previousPeriodWindow,
  yearWindow,
} from '../../core/utils/transaction-date.utils';
import { welcomeGreeting } from '../../core/utils/person-name.utils';
import { listenerStopped, readFailed } from '../../core/utils/firebase-error.utils';
import { APP_BREAKPOINTS } from '../../core/layout/breakpoints';
import { DASHBOARD_MAIN_COLUMN, dashboardGridAreas } from './dashboard-layout.utils';
import { DashboardLayoutService } from './dashboard-layout.service';
import { FinancialSummaryComponent } from './financial-summary/financial-summary.component';
import { SpendingChartComponent } from './spending-chart/spending-chart.component';
import { RecentTransactionsComponent } from './recent-transactions/recent-transactions.component';
import { RuleFocusOutcome, UpcomingBillsComponent } from './upcoming-bills/upcoming-bills.component';
import { BudgetProgressComponent } from './budget-progress/budget-progress.component';
import { BudgetAlertBannerComponent } from './budget-alert-banner/budget-alert-banner.component';
import { WeeklyRecapComponent } from './weekly-recap/weekly-recap.component';
import { AiSummaryComponent } from './ai-summary/ai-summary.component';
import { DashboardCardMenuComponent } from './dashboard-card-menu/dashboard-card-menu.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { LoadFailedComponent } from '../../shared/components/load-failed/load-failed.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import {
  PeriodSelectorComponent,
  PeriodSelection,
  defaultPeriodSelection,
} from '../../shared/components/period-selector/period-selector.component';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  holdsFocus,
} from '../../shared/utils/focus-when-rendered';

/**
 * How far ahead the upcoming-bills card looks. A fortnight is short enough
 * that everything in it is close enough to act on, and it is deliberately
 * independent of the selected period: the card answers "what is about to
 * move", not "what happened in the window I am looking at".
 */
const UPCOMING_WINDOW_DAYS = 14;

/**
 * The heading focus stands on while the read a Retry opened is out: the
 * card's own, or the page's for the period, whose spinner replaces everything
 * under the recap.
 */
const RETRY_HEADINGS = {
  period: 'h1.page-title',
  previous: 'h1.page-title',
  recent: 'app-recent-transactions .card-title',
  bills: 'app-upcoming-bills .card-title',
  budgets: 'app-budget-progress h2',
} as const;

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    MatProgressBarModule,
    MatButtonModule,
    MatIconModule,
    PageHeaderComponent,
    PeriodSelectorComponent,
    FinancialSummaryComponent,
    SpendingChartComponent,
    RecentTransactionsComponent,
    UpcomingBillsComponent,
    BudgetProgressComponent,
    BudgetAlertBannerComponent,
    WeeklyRecapComponent,
    AiSummaryComponent,
    DashboardCardMenuComponent,
    LoadingSpinnerComponent,
    LoadFailedComponent,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private transactionService = inject(TransactionService);
  private staleReads = inject(StaleReadsService);
  private budgetService = inject(BudgetService);
  private goalService = inject(GoalService);
  private categoryService = inject(CategoryService);
  private currencyService = inject(CurrencyService);
  private authService = inject(AuthService);
  private onboarding = inject(OnboardingService);
  private recurringService = inject(RecurringService);
  private insightSnapshots = inject(InsightSnapshotService);
  private translationService = inject(TranslationService);
  private pendingFilters = inject(PendingFiltersService);
  private widgetSnapshots = inject(WidgetSnapshotService);
  private cloudLLM = inject(CloudLLMProviderService);
  private recap = inject(WeeklyRecapService);
  private announcer = inject(AnnouncerService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private arrival = inject(PageArrivalService);
  private destroyRef = inject(DestroyRef);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private readonly focus: FocusContext = {
    host: this.host.nativeElement,
    injector: this.injector,
    destroyRef: this.destroyRef,
  };

  /**
   * Lowered only by loadData's period listener, on its first answer or its error, since that is
   * when the selected window first paints; the shared transactions signal, which other code
   * writes, never lowers it.
   */
  isLoading = signal(true);
  /**
   * True once a load has painted a period; keeps period-change refetches
   * from tearing the whole page down to a spinner. A read that failed before
   * it answered painted none, so it lowers this again: the load after it, a
   * Retry or another period, has no figures to keep up while it is out.
   */
  private hasLoadedOnce = signal(false);

  /**
   * Whether the selected period's read failed before it answered (#564), on
   * the first load or on a period change. The rows the totals, the spending
   * chart and the insights card draw are TransactionService's one shared
   * list, written only by an answer, so after such a read they are another
   * period's, or nothing: the page says the read failed, with a Retry, where
   * the totals stand, and draws neither of those cards. A refusal or an
   * abort never sets it, nor does a stop after the period's own answer, and
   * each load starts by clearing it. The cards that read for themselves are
   * drawn as they are.
   */
  readonly periodReadFailed = signal(false);

  /**
   * Whether the Recent Transactions card's own read failed before it
   * answered, latched as the period's is. The card then says so, with a
   * Retry of its own, where its rows or its empty state would stand: with
   * nothing read, "No transactions yet" is not something the page knows. A
   * refusal or an abort never sets it, nor does a stop after the read's own
   * answer, which leaves the rows as they stood; each opening of the read
   * clears it.
   */
  readonly recentReadFailed = signal(false);

  /**
   * Whether a read of the recent rows is out that nothing has answered yet. It
   * is up from each opening of the read to its first answer, to its error,
   * whatever the code, or to the card being hidden, so the card draws its
   * spinner where "No transactions yet" would stand.
   */
  readonly recentFirstReadOut = signal(false);

  /**
   * Whether the rules read behind Upcoming Bills stands failed (#637): it
   * stopped, before it answered, on a failure (readFailed). The card then
   * says so, with a Retry, in place of "Nothing scheduled". A refusal or an
   * abort never sets it, nor does a stop after the read's own answer, which
   * keeps the rows; each opening of the read clears it, a Retry's included.
   */
  readonly billsReadFailed = signal(false);

  /**
   * Whether the upcoming bills are not read: their read failed before it
   * answered and nothing has answered since. Unlike `billsReadFailed` it
   * stays up while a Retry is out, so the card draws a spinner then and
   * nothing reads the empty window as "none due". Lowered by an answer, or
   * when the read is no longer wanted (the card hidden and the recap off). A
   * reopened read that stops unanswered, a refusal included, leaves it up
   * (stoppedFailed).
   */
  readonly billsNotRead = signal(false);

  /**
   * Whether the rules read has answered since it was last opened as wanted,
   * so the window held is one somebody read. It is down from the page's
   * opening until the first answer, where `billsNotRead` rises only on a
   * failure, and down again once the read is no longer wanted; a read
   * reopened over an answer keeps it up. The widget waits on it
   * (`widgetHeld`).
   */
  private billsAnswered = signal(false);

  /**
   * Whether a rules read is out that nothing has answered yet. It is up from
   * the read's opening to its first answer, or to its end without one, so
   * the card draws its spinner where "Nothing scheduled" would stand and the
   * recap counts no bills. A read reopened over an answer
   * (`confirmBillAbsent`) leaves it down, since the rows drawn stay drawn.
   */
  private billsFirstReadOut = signal(false);

  /**
   * Whether the budgets read stands failed, kept as `billsReadFailed` is.
   * BudgetService's list is shared, so a page visited earlier may have left
   * budgets held: what a reader is shown follows `budgetsNotRead`.
   */
  readonly budgetsReadFailed = signal(false);

  /** The budgets read failed before it answered and none has answered since, whatever is held. */
  private budgetsUnanswered = signal(false);

  /** Whether this page's budgets read has answered, kept as `billsAnswered` is; the read is always wanted. */
  private budgetsAnswered = signal(false);

  /**
   * Whether a budgets read is out that nothing has answered yet, kept as
   * `billsFirstReadOut` is: up from the read's opening to its first answer,
   * or to its end without one, a failure, a refusal and an abort alike, and
   * down for a read reopened over an answer or over a failure
   * (`budgetsUnanswered`): a Retry of a failed read is no first read, and
   * raising this for it would take a written summary off the card and ask
   * for another each time the Retry failed. `budgetsNotRead` rises only on
   * a failure, so until then the recap could say that every budget is on
   * track with none read (recapBudgetsNotRead), and AI Insights wrote a
   * summary without the budgets and then a second with them.
   */
  readonly budgetsFirstReadOut = signal(false);

  /**
   * Whether the budgets are not read: their read failed before it answered,
   * nothing has answered since, and no budget is held from another page.
   * It stays up while a Retry is out; an answer lowers it. Budget Progress
   * keeps its place in the grid while it is up, and nothing may read the
   * empty list as "no budgets" meanwhile.
   */
  readonly budgetsNotRead = computed(
    () => this.budgetsUnanswered() && this.budgetService.budgets().length === 0
  );

  /** Whether the goals read stands failed, kept as `budgetsReadFailed` is. */
  readonly goalsReadFailed = signal(false);

  /** The goals read failed before it answered and none has answered since, whatever is held. */
  private goalsUnanswered = signal(false);

  /**
   * Whether the goals are not read, by the budgets' rule: their read failed
   * before it answered, nothing has answered since, and no goal is held from
   * another page. It stays up while a Retry is out; an answer lowers it.
   */
  readonly goalsNotRead = computed(
    () => this.goalsUnanswered() && this.goalService.goals().length === 0
  );

  /** Upcoming Bills draws its failed state: the read stands failed. */
  readonly billsLoadFailed = computed(() => this.billsNotRead() && this.billsReadFailed());
  /** Upcoming Bills draws its spinner: its first answer is awaited, or it is not read, with a Retry out. */
  readonly billsLoading = computed(
    () => this.billsFirstReadOut() || (this.billsNotRead() && !this.billsReadFailed())
  );
  /** The weekly recap leaves its bills line out: the first answer is awaited, or the read failed before one. */
  readonly recapBillsNotRead = computed(() => this.billsFirstReadOut() || this.billsNotRead());
  /**
   * The weekly recap leaves its budgets line out, by the bills' rule: the
   * first answer is awaited, or the read failed before one. Budgets held
   * from another page are read ones, so the line stays over them, as
   * `budgetsNotRead` already lets it.
   */
  readonly recapBudgetsNotRead = computed(
    () => (this.budgetsFirstReadOut() && this.budgetService.budgets().length === 0) || this.budgetsNotRead()
  );
  /** Budget Progress draws its failed state: not read, and the read stands failed. */
  readonly budgetsLoadFailed = computed(() => this.budgetsNotRead() && this.budgetsReadFailed());
  /** Budget Progress draws its spinner: not read, with a Retry out. */
  readonly budgetsLoading = computed(() => this.budgetsNotRead() && !this.budgetsReadFailed());

  /**
   * Whether AI Insights' note offers its Retry: a read the summary leaves
   * out, the goals or the budgets, stands failed. False while every such
   * read has been reopened and is out.
   */
  readonly insightsCanRetry = computed(() =>
    (this.goalsNotRead() && this.goalsReadFailed()) ||
    (this.budgetsNotRead() && this.budgetsReadFailed())
  );

  /**
   * Whether the iOS widget is told nothing for now (#637): the bills read
   * has not answered (`billsAnswered`), or the budgets read has not
   * (`budgetsAnswered`) and no budget is held from another page, and that
   * read's card is not hidden. It is up from the page's opening, not from a
   * failure: the period's read can answer first, and a snapshot published
   * then would say "no budgets" or "nothing scheduled" of a list nobody had
   * read yet, which a failure after it would leave on the home screen. So
   * the widget keeps its last figures until the read answers, through a
   * failure, a Retry held open and a refusal alike; an account with no
   * budget and no rule is published once both reads have answered empty. A
   * hidden card is left out of the snapshot whatever its read did, so it
   * holds nothing back and leaves the home screen at once; the rules read is
   * opened whenever its card is shown and the budgets read always, so
   * neither waits on a read nobody asked for.
   */
  private widgetHeld = computed(() => {
    const hiddenCards = this.layout().hidden;
    const billsMissing = !this.billsAnswered();
    const budgetsMissing = !this.budgetsAnswered() && this.budgetService.budgets().length === 0;
    return (billsMissing && !hiddenCards.includes('upcoming')) ||
      (budgetsMissing && !hiddenCards.includes('budgets'));
  });

  /**
   * Whether a period's read is out over a page already painted: over figures,
   * or over the failed state of a period that another control opened again.
   */
  private refetchesOverPage = computed(() => this.hasLoadedOnce() || this.periodReadFailed());
  /** Full-page spinner on the first load, and on the load after a failed one. */
  showInitialSpinner = computed(() => this.isLoading() && !this.refetchesOverPage());
  /** Subtle indicator while refetching after content is already painted. */
  isRefetching = computed(() => this.isLoading() && this.refetchesOverPage());

  /** Current selection from the shared period selector (calendar bounds). */
  private currentPeriod = signal<PeriodSelection>(defaultPeriodSelection());

  /**
   * The oldest month the selector's pickers offer; null until read, and for
   * good when the read fails.
   */
  pickerFloor = signal<Date | null>(null);

  /**
   * Every stream below wraps a Firestore onSnapshot that never completes, so
   * each period change must supersede the previous listener or they stack —
   * and a write matching an old period would repaint the current one (the
   * reports page holds priorYearSub for exactly this reason). takeUntilDestroyed
   * covers leaving the page; these fields cover staying on it.
   */
  private periodSub?: Subscription;
  private prevPeriodSub?: Subscription;
  private baselineSub?: Subscription;
  /**
   * These two follow no period. They are held so that a hidden card's
   * listener can be closed when nothing else on the page reads it.
   */
  private recentSub?: Subscription;
  private upcomingSub?: Subscription;
  /** Held so that a Retry closes the listener it replaces. */
  private budgetsSub?: Subscription;
  private goalsSub?: Subscription;

  /**
   * The period the loaded rows actually belong to — not the one the selector is
   * on. It feeds the AI summary's cache key and prompt context, and the two have
   * to name the same window: currentPeriod flips synchronously on click while
   * `transactions` only flips when getByDateRange's snapshot lands, so binding
   * the selection paired a new label with the previous period's rows for one
   * change-detection pass. Long enough for the summary to describe last month
   * using this month's data, and to cache the answer under the new key.
   */
  publishedPeriodOption = signal<string>(defaultPeriodSelection().option);

  /**
   * Counts this-month paints of the window above, and only those — not the
   * shared transactions signal, which other code can write and which must
   * not trigger a publish to the widget. publishedPeriodOption alone cannot
   * gate the publishing effect below: it already starts at 'thisMonth', so a
   * change to it can't be told apart from the initial, still-unloaded state.
   */
  private thisMonthPaints = signal(0);

  /**
   * The first day of the window the last this-month paint summed: the month
   * the widget is told its figures belong to. Not the clock's, which a page
   * left open past the month's end has moved on from; and not
   * currentPeriod's, which a click moves before the new period's rows land,
   * and a failed load leaves moved while this month's rows stay on the page.
   */
  private thisMonthPaintStart = this.currentPeriod().start;

  /**
   * The welcome line, whole: the catalog writes the sentence around the first
   * name, and the template prints it as it is. The page load the first-run
   * welcome opened in welcomes nobody back.
   */
  greeting = computed(() =>
    welcomeGreeting(
      this.authService.currentUser()?.displayName,
      (key, params) => this.translationService.t(key, params),
      this.onboarding.isFirstVisit()
    )
  );

  baseCurrency = computed(() => baseCurrencyOf(this.authService.currentUser()));

  /**
   * The selected period's rows, as getByDateRange writes them into TransactionService's shared
   * signal, which other code can write too.
   */
  transactions = this.transactionService.transactions;
  recentTransactions = signal<Transaction[]>([]);
  previousPeriodData = signal<{ income: number; expense: number } | null>(null);
  previousPeriodByCategory = signal<CategoryTotal[] | null>(null);

  /**
   * Whether the read of the period before stands failed (#675): it stopped,
   * before it answered, on a failure (readFailed), or it was reopened over
   * such a failure and stopped unanswered again (stoppedFailed). The totals
   * then stand with no comparison, and a line under them says why, with a
   * Retry, where the comparison used to leave without a word. A refusal or
   * an abort of a first read never sets it, nor does a stop after an
   * answer; each opening of the read clears it.
   */
  readonly previousPeriodFailed = signal(false);
  /** Trailing-window expenses feeding the AI anomaly baseline (window sized by tier) */
  historicalExpenses = signal<Transaction[] | null>(null);

  /** RAG grounding depth; sizes the anomaly-baseline window below. */
  private ragLevel = computed(() => effectiveRagLevel(this.authService.currentUser()?.preferences));

  /**
   * Trailing window (in months) for the AI spending-anomaly baseline. 0 means
   * the tier needs no history (off has no grounding; light has no anomaly
   * section), so the Firestore query is skipped entirely.
   */
  private baselineWindowMonths = computed(() => {
    const level = this.ragLevel();
    return level === 'off' ? 0 : RAG_TIER_CONFIGS[level].baselineWindowMonths;
  });

  /**
   * Totals use the write-time base-currency snapshot (deterministic across
   * loads), falling back to live conversion only for legacy rows. One fold —
   * sumByType through amountInBase — shared with reports and the
   * transactions header, so the surfaces cannot disagree.
   */
  private typeTotals = computed(() =>
    sumByType(this.transactions(), t => this.currencyService.amountInBase(t, this.baseCurrency()))
  );

  totalIncome = computed(() => this.typeTotals().income);

  totalExpenses = computed(() => this.typeTotals().expense);

  balance = computed(() => this.typeTotals().balance);

  /**
   * The shared category fold, so an exact tie orders by category id rather
   * than by whichever row the listener delivered first.
   */
  categoryTotals = computed(() => {
    const baseCurrency = this.baseCurrency();
    return groupExpensesByCategoryWithCounts(
      this.transactions(),
      t => this.currencyService.amountInBase(t, baseCurrency)
    );
  });

  /**
   * The built-in categories with the account's own merged over them; they follow no period, so
   * ngOnInit opens their one listener.
   */
  categories = this.categoryService.categories;

  categoriesMap = computed(() => {
    const map = new Map<string, Category>();
    for (const cat of this.categories()) {
      map.set(cat.id, cat);
    }
    return map;
  });

  /**
   * The account's active budgets, from the budgets listener ngOnInit opens; Budget Progress is
   * arranged only while there is at least one, or while the budgets are not read (budgetsNotRead).
   */
  activeBudgets = this.budgetService.activeBudgets;
  /**
   * The banner injects BudgetService and reads this for itself; the recap card
   * is dumb like the rest of the page's children and takes it as an input.
   */
  budgetAlerts = this.budgetService.budgetAlerts;
  activeGoals = this.goalService.activeGoals;

  /**
   * The account's own arrangement of the five grid cards (#87). Absent
   * preferences resolve to today's fixed order, so an account that has never
   * opened the editor sees nothing different. Held while a change is saving,
   * so a hidden card leaves the page at once rather than when its write lands.
   */
  private layout = inject(DashboardLayoutService).layout;

  /**
   * The cards actually rendered: the account's order, minus anything hidden,
   * minus budgets when there is nothing to show it — the same condition the
   * fixed layout applied via *ngIf today, now folded into one list so the
   * desktop area math and the DOM agree on what exists. Budgets that are not
   * read (budgetsNotRead) are not "nothing to show": the card keeps its place
   * and says the read failed, or that it is out again. Minus, too, the two
   * cards drawn from the period's rows alone while that period's read has
   * failed (periodReadFailed): the spending chart and the insights.
   */
  arrangedCards = computed<DashboardCardId[]>(() => {
    const layout = this.layout();
    const hasBudgets = this.activeBudgets().length > 0 || this.budgetsNotRead();
    const periodFailed = this.periodReadFailed();
    return layout.order.filter(id =>
      !layout.hidden.includes(id) &&
      (id !== 'budgets' || hasBudgets) &&
      !(periodFailed && (id === 'chart' || id === 'insights'))
    );
  });

  insightsShown = computed(() => this.arrangedCards().includes('insights'));

  /**
   * The insights card renders nothing without a provider, so it carries no
   * menu then, and a move steps over it as over any card that renders
   * nothing.
   */
  insightsHasContent = computed(() => this.cloudLLM.hasAnyCloudProvider());

  /** The cards that carry a menu, in page order. */
  menuCards = computed(() =>
    this.arrangedCards().filter(id => id !== 'insights' || this.insightsHasContent())
  );

  /** The width at which the grid draws its two columns (dashboard.component.scss). */
  private isDesktop = toSignal(
    inject(BreakpointObserver).observe(APP_BREAKPOINTS.desktop).pipe(map(result => result.matches)),
    { initialValue: false }
  );

  /**
   * What each menu moves and counts over: the column its card is drawn in
   * where the grid draws two (dashboardGridAreas), the page where it draws
   * one. A step across columns would change nothing on screen.
   */
  private menuColumns = computed(() => {
    const cards = this.menuCards();
    if (!this.isDesktop()) return { main: cards, rail: cards };
    return {
      main: cards.filter(id => DASHBOARD_MAIN_COLUMN.includes(id)),
      rail: cards.filter(id => !DASHBOARD_MAIN_COLUMN.includes(id)),
    };
  });

  /** The cards `card`'s menu moves and counts over, in the order drawn. */
  menuCardsFor(card: DashboardCardId): readonly DashboardCardId[] {
    const columns = this.menuColumns();
    return DASHBOARD_MAIN_COLUMN.includes(card) ? columns.main : columns.rail;
  }

  /**
   * Booleans, so a change to another card or another preference never
   * reopens a listener. The recent rows are read by their card alone. The
   * upcoming window also feeds the recap; the widget reads it only while the
   * card is shown, since it leaves out a card the account hid.
   */
  private recentWanted = computed(() => !this.layout().hidden.includes('recent'));
  private upcomingWanted = computed(() =>
    !this.layout().hidden.includes('upcoming') ||
    weeklyRecapEnabled(this.authService.currentUser()?.preferences)
  );

  gridAreas = computed(() => dashboardGridAreas(this.arrangedCards()));

  /**
   * Scheduled money for the next UPCOMING_WINDOW_DAYS, with the count of the
   * occurrences that fell behind the window's floor. Occurrences dated before
   * today are kept as far back as that floor: they are due but not yet
   * posted, and dropping them would hide money about to move on exactly the
   * occasion — a failed catch-up — when the user most needs to see it
   * (ADR 0091). Older than the floor is a rule that stalled long ago, which
   * the card names rather than lists (ADR 0141).
   */
  upcomingSchedule = signal<UpcomingSchedule>({ occurrences: [], olderCount: 0 });

  /**
   * A bill link (#446) waits here for the upcoming listener's first emission:
   * the signal's initial empty schedule would have the card answer "absent"
   * for every rule. Reset whenever a listener is opened or closed. Over a
   * read that failed it goes on waiting, and lands once a Retry is answered.
   */
  private requestedBill: string | null = null;
  private upcomingArrived = false;
  /**
   * The rule the server listed after the card first said "absent": a second
   * "absent" for it is final, so the two never ask each other in a loop.
   */
  private billOnServer: string | null = null;
  /**
   * Counts the links followed, so a server answer can tell that a later link
   * has overtaken the one it was asked for.
   */
  private linksFollowed = 0;

  /** The rule the upcoming card is asked to bring into view; cleared once it answers. */
  billInFocus = signal<string | null>(null);

  upcomingOccurrences = computed(() => this.upcomingSchedule().occurrences);

  /**
   * Live conversion, unlike every other total on this page: a scheduled
   * occurrence has not been written yet, so there is no amountInBaseCurrency
   * snapshot to prefer. Same idiom as the reports forecast, which projects
   * the same stream.
   */
  upcomingNet = computed(() => {
    const baseCurrency = this.baseCurrency();
    const net = this.upcomingOccurrences().reduce((sum, occurrence) => {
      const amount = this.currencyService.convert(
        occurrence.amount, occurrence.currency, baseCurrency);
      return occurrence.type === 'income' ? sum + amount : sum - amount;
    }, 0);
    return roundMoney(net);
  });

  constructor() {
    effect(() => {
      this.currentPeriod();
      const months = this.baselineWindowMonths();
      const insightsShown = this.insightsShown();
      if (months === 0 || !insightsShown) {
        this.baselineSub?.unsubscribe();
        this.historicalExpenses.set(null);
        return;
      }
      untracked(() => this.loadHistoricalBaseline(months));
    });

    effect(() => {
      if (!this.recentWanted()) {
        this.recentSub?.unsubscribe();
        this.recentSub = undefined;
        this.recentTransactions.set([]);
        this.recentReadFailed.set(false);
        this.recentFirstReadOut.set(false);
        return;
      }
      untracked(() => this.loadRecentTransactions());
    });

    effect(() => {
      if (!this.upcomingWanted()) {
        this.upcomingSub?.unsubscribe();
        this.upcomingSub = undefined;
        this.upcomingArrived = false;
        this.upcomingSchedule.set({ occurrences: [], olderCount: 0 });
        this.billsReadFailed.set(false);
        this.billsNotRead.set(false);
        this.billsAnswered.set(false);
        this.billsFirstReadOut.set(false);
        return;
      }
      untracked(() => this.loadUpcomingSchedule());
    });

    effect(() => {
      const paints = this.thisMonthPaints();
      const baseCurrency = this.baseCurrency();
      const hidden = this.layout().hidden;
      this.translationService.translationsVersion();
      this.activeBudgets();
      this.upcomingOccurrences();
      if (this.widgetHeld()) return;
      if (paints === 0 || untracked(() => this.publishedPeriodOption()) !== 'thisMonth') return;
      untracked(() => this.widgetSnapshots.publish({
        spent: this.totalExpenses(),
        net: this.balance(),
        baseCurrency,
        budgets: this.activeBudgets(),
        upcoming: this.upcomingOccurrences(),
        hidden,
        month: this.thisMonthPaintStart,
      }));
    });
  }

  /**
   * The recurring catch-up and the closed months' snapshots are not awaited, and a failure of either
   * is let go: the dashboard still renders with the data it has, and snapshots are history, not a
   * precondition for anything.
   *
   * The snapshots are generated here as well as from the Insights tab because the dashboard is the
   * landing route, so history builds up even for an account that never opens Reports.
   */
  ngOnInit(): void {
    this.loadBudgets();
    this.loadGoals();

    this.categoryService.loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();

    this.loadData();
    this.loadPickerFloor();
    this.recurringService.catchUpRecurringTransactions().catch(() => undefined);

    this.insightSnapshots.generateClosedMonths().catch(() => undefined);

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => this.followLink(params));
  }

  onPeriodSelection(selection: PeriodSelection): void {
    this.currentPeriod.set(selection);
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
   * Opens the period's read, and the comparison's. A stop of the period's
   * read before its first answer that is a failure (readFailed) is owned up
   * to, on the first load and on a period change alike; a refusal or an
   * abort is not, and a stop after an answer leaves the page as it stood.
   * `retried` marks the read a Retry opened, whose landing hands focus on.
   *
   * A read that replaces a retried one before that answered, as a period
   * change does, takes its landing over (landingOwed): the Retry's button is
   * gone and its hold may still stand focus on the page's heading, and the
   * read that answers in its place is the one that can hand it on. The
   * comparison's own Retry is taken over the same way, its hold with it,
   * since this opens the period before's read anew; what is owed then is the
   * period's landing. The period's own Retry has made a hold of its own by
   * then (retryPeriod), which stands in place of the comparison's.
   *
   * `aside` marks a failed read that another control opened again: a card's
   * Retry, or the shell's Refresh. The failed state stays until that read
   * lands, under the thin bar a refetch draws, since the page's spinner would
   * take the cards off the page, and with them the heading a card's Retry
   * stands focus on. Its landing moves no focus but the reader's own on the
   * period's Retry, which that landing can take away (handOnFromPeriodRetry).
   */
  private loadData({ retried = false, aside = false } = {}): void {
    let answered = false;
    const previousFailed = this.previousPeriodFailed();
    const lands = retried || this.landingOwed !== null;
    if (this.landingOwed === 'previous' && !retried) {
      this.holds.period = this.holds.previous;
      this.holds.previous = null;
    }
    this.landingOwed = lands ? 'period' : null;
    this.isLoading.set(true);
    if (!aside) this.periodReadFailed.set(false);
    const { start, end } = this.getPeriodDates();

    this.periodSub?.unsubscribe();
    this.periodSub = this.transactionService.getByDateRange(start, end)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          const first = !answered;
          answered = true;
          if (aside) this.handOnFromPeriodRetry();
          this.periodReadFailed.set(false);
          this.isLoading.set(false);
          this.hasLoadedOnce.set(true);
          this.publishedPeriodOption.set(this.currentPeriod().option);
          if (this.currentPeriod().option === 'thisMonth') {
            this.thisMonthPaintStart = this.currentPeriod().start;
            this.thisMonthPaints.update(count => count + 1);
          }
          if (first && lands) this.focusAfterRetry();
        },
        error: (error: unknown) => {
          const failed = !answered && readFailed(error);
          if (aside && !failed) this.handOnFromPeriodRetry();
          if (failed) this.handOnFromPreviousRetry();
          this.periodReadFailed.set(failed);
          this.isLoading.set(false);
          this.hasLoadedOnce.set(!failed);
          if (!answered && lands) this.focusAfterRetry();
        }
      });

    this.loadPreviousPeriodData({ reopened: (retried || aside) && previousFailed });
  }

  /**
   * Reads the period before again, on a new listener, from its line's own
   * Retry. Focus stands on the page's heading while the read is out, taken
   * without a scroll, as for the period's.
   */
  retryPreviousPeriod(): void {
    this.holdFocusOn('previous');
    this.staleReads.reopenStopped(this.failedReads.previous);
  }

  /**
   * Once the read the comparison's Retry opened has landed, focus, held on
   * the page's heading meanwhile, goes to the Retry again if the read failed
   * again; else, the line gone and the comparison drawn among totals that
   * hold no control, to the chosen period in the selector, which is what the
   * comparison is of. Focus the reader has put anywhere else stays there.
   */
  private focusAfterPreviousRetry(): void {
    this.landingOwed = null;
    this.handFocusOnFrom('previous', [
      '.previous-period-failed .load-failed-landing',
      'app-financial-summary :is(button, a[href], [tabindex="0"]):not([disabled])',
      'app-period-selector .mat-button-toggle-checked button',
      'app-period-selector .picker-btn',
    ]);
  }

  /**
   * The page's reads as the shell's Refresh and each Retry reach them while
   * they stand failed (StaleReadsService.reopenStopped): one press, wherever
   * it is made, opens every one of them on a new listener, and the reads held
   * stale with them. Focus follows the pressed Retry's own read alone. The
   * period before is opened by itself only while its period stands, being
   * opened with a failed one. A new read of the page's that says it failed
   * takes its place here.
   */
  private readonly failedReads = {
    period: this.staleReads.registerFailed({
      stands: () => this.periodReadFailed(),
      reopen: retried => this.loadData({ retried, aside: !retried }),
    }),
    previous: this.staleReads.registerFailed({
      stands: () => this.previousPeriodFailed() && !this.periodReadFailed(),
      reopen: retried => this.loadPreviousPeriodData({ retried, reopened: true }),
    }),
    recent: this.staleReads.registerFailed({
      stands: () => this.recentReadFailed(),
      reopen: retried => this.loadRecentTransactions(retried),
    }),
    bills: this.staleReads.registerFailed({
      stands: () => this.billsReadFailed(),
      reopen: retried => this.loadUpcomingSchedule(retried),
    }),
    budgets: this.staleReads.registerFailed({
      stands: () => this.budgetsReadFailed(),
      reopen: retried => this.loadBudgets(retried),
    }),
    goals: this.staleReads.registerFailed({
      stands: () => this.goalsReadFailed(),
      reopen: () => this.loadGoals(),
    }),
  };

  /**
   * Runs the selected period's reads again, on new listeners, as a period
   * change runs them, and with them every other read that stopped
   * (`failedReads`). Focus stands on the page's heading while the period's
   * read is out.
   */
  retryPeriod(): void {
    this.holdFocusOn('period');
    this.staleReads.reopenStopped(this.failedReads.period);
  }

  /**
   * Opens the rules read behind Upcoming Bills again, on a new listener,
   * from the card's own Retry; does nothing while the read is not wanted.
   */
  retryBills(): void {
    if (!this.upcomingWanted()) return;
    this.holdFocusOn('bills');
    this.staleReads.reopenStopped(this.failedReads.bills);
  }

  /** Opens the budgets read again, on a new listener, from Budget Progress's own Retry. */
  retryBudgets(): void {
    this.holdFocusOn('budgets');
    this.staleReads.reopenStopped(this.failedReads.budgets);
  }

  /**
   * From the Retry in AI Insights' note: opens again every read that stopped,
   * the goals and the budgets the summary leaves out among them. It names
   * none as its own. Focus is the insights card's to place, so the budgets
   * read is not opened as Budget Progress's own Retry opens it.
   */
  retryInsights(): void {
    this.staleReads.reopenStopped();
  }

  /**
   * The account's budgets, which follow no period. BudgetService passes a
   * stop before the first answer on as an error: a failure (readFailed) is
   * owned up to (budgetsReadFailed, budgetsNotRead), a refusal or an abort
   * is not, and after an answer no stop arrives (StaleReadsService). A
   * reopened read that stops unanswered on one of those two stands failed
   * again (stoppedFailed). The service can answer as it is subscribed to, so
   * `budgetsFirstReadOut` is raised before that, for a read opened over
   * neither an answer nor a failure, and every ending lowers it. `retried`
   * marks the read Budget Progress's Retry opened, whose landing hands
   * focus on.
   */
  private loadBudgets(retried = false): void {
    let answered = false;
    const stopped = listenerStopped('Dashboard', 'budgets');
    this.budgetsReadFailed.set(false);
    this.budgetsSub?.unsubscribe();
    this.budgetsFirstReadOut.set(!this.budgetsAnswered() && !this.budgetsUnanswered());
    this.budgetsSub = this.budgetService.getBudgets()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          const first = !answered;
          answered = true;
          this.budgetsUnanswered.set(false);
          this.budgetsAnswered.set(true);
          this.budgetsFirstReadOut.set(false);
          if (first && retried) this.focusAfterBudgetsRetry();
        },
        complete: () => this.budgetsFirstReadOut.set(false),
        error: (error: unknown) => {
          stopped(error);
          this.budgetsFirstReadOut.set(false);
          if (answered || !this.stoppedFailed(readFailed(error), this.budgetsUnanswered())) return;
          this.budgetsReadFailed.set(true);
          this.budgetsUnanswered.set(true);
          if (retried) this.focusAfterBudgetsRetry();
        },
      });
  }

  /**
   * Whether a read that stopped before it answered stands failed. A failure
   * (readFailed) does. A refusal or an abort leaves a first load as it
   * stood. Over a read that was already not read, reopened by its card's
   * Retry or the period's, either one stands failed again, as any other
   * failure does: the list is no more read than before, so the card keeps
   * its failed state and its Retry, or, on a client that shut down, the
   * reload, where letting the read go would draw "nothing scheduled" with no
   * way back.
   */
  private stoppedFailed(failed: boolean, notRead: boolean): boolean {
    return failed || notRead;
  }

  /**
   * Once the read Budget Progress's Retry opened has landed, focus, held on
   * the card's heading meanwhile, goes to the Retry again if the read failed
   * again, else to the card's Manage link, the one control its rows stand
   * under. An answer with no budget takes the card off the page: focus then
   * goes on as it does from a card that was hidden, to the next card's menu
   * in page order or, past the last, to Customize. Focus the reader has put
   * anywhere else stays there.
   */
  private focusAfterBudgetsRetry(): void {
    const order = this.layout().order;
    const later = this.menuCards().filter(id => order.indexOf(id) > order.indexOf('budgets'));
    this.handFocusOnFrom('budgets', [
      'app-budget-progress .load-failed-landing',
      'app-budget-progress .view-all-link',
      ...later.map(id => `.dashboard-grid > .area-${id} .card-menu-trigger`),
      '.customize-link',
    ]);
  }

  /**
   * The account's goals, which follow no period. GoalService ends a stop
   * before the first answer as a completion and says inside it whether the
   * stop was a failure (lastStopFailed); one that was is owned up to
   * (goalsReadFailed, goalsNotRead), and a reopened read that stops
   * unanswered otherwise stands failed again (stoppedFailed).
   */
  private loadGoals(): void {
    let answered = false;
    this.goalsReadFailed.set(false);
    this.goalsSub?.unsubscribe();
    this.goalsSub = this.goalService.getGoals()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          answered = true;
          this.goalsUnanswered.set(false);
        },
        complete: () => {
          if (answered || !this.stoppedFailed(this.goalService.lastStopFailed, this.goalsUnanswered())) return;
          this.goalsReadFailed.set(true);
          this.goalsUnanswered.set(true);
        },
      });
  }

  /** Opens the recent rows' read again, on a new listener, from the card's own Retry. */
  retryRecent(): void {
    this.holdFocusOn('recent');
    this.staleReads.reopenStopped(this.failedReads.recent);
  }

  /**
   * Stands focus on the heading of what a Retry reads again, as the button
   * leaves the page with focus on it, until the read lands and hands focus
   * on (handFocusOnFrom). Called before the read is opened: one that answers
   * as it is subscribed to queues both landings for one render, and they run
   * in the order they were queued. Focus the reader holds anywhere else
   * stays there.
   *
   * A card's heading stands right above what the Retry reads again, and the
   * browser scrolls to it as to any focus. The period's is the page's own,
   * which a phone with the weekly recap drawn has a screen or more above the
   * failed state: scrolling to it would take the spinner out of view while
   * the read is out, and a second failure would scroll back down to Retry. So
   * for the period the page stays where it was read.
   */
  private holdFocusOn(read: keyof typeof RETRY_HEADINGS): void {
    this.holds[read] = holdFocusWhenRendered(this.focus, RETRY_HEADINGS[read], this.holds[read], {
      scrollTo: read !== 'period' && read !== 'previous',
    });
  }

  /**
   * The hold each read's last Retry made, for that read's landing to end
   * (handFocusOnFrom): it knows whether focus on the heading is still the
   * hold's or the reader's own, and where the press was made.
   */
  private holds: Partial<Record<keyof typeof RETRY_HEADINGS, FocusHold | null>> = {};

  /**
   * The landing a Retry of the period's or of the period before's is still
   * owed: set as its read opens, kept across a read that replaces that one,
   * and cleared as the landing is queued. Null when neither is out. The
   * comparison's Retry can be pressed while a period's read owed a landing is
   * still out: the comparison's is the one owed from then on, and the period's
   * read landing first leaves it owed.
   */
  private landingOwed: 'period' | 'previous' | null = null;

  /**
   * Hands focus to the first of `landings` once the read a Retry opened has
   * landed, from the heading it stood on meanwhile (holdFocusOn) or from the
   * document, should the heading have left the page. Focus the reader has put
   * anywhere else stays there, the heading included: the hold tells focus it
   * put there from focus the reader put there or came back with. A landing
   * out of view, as the period selector is from a failed state far down a
   * short screen, is focused where it stands, the page left with the reader,
   * while the place the Retry was pressed from is still in view.
   */
  private handFocusOnFrom(read: keyof typeof RETRY_HEADINGS, landings: readonly string[]): void {
    const held = this.holds[read] ?? null;
    this.holds[read] = null;
    focusWhenRendered(this.focus, landings, { onlyIfDropped: true, held });
  }

  /**
   * Once the read a Retry opened has landed, focus, held on the page's
   * heading meanwhile, goes to the Retry again if the read failed again. Over
   * the totals it goes to the first control among them, should they come to
   * hold one; else to the chosen period in the selector, or to its picker
   * for a month or a year chosen there. Focus the reader has put anywhere
   * else stays there, on the page's heading itself too.
   */
  private focusAfterRetry(): void {
    if (this.landingOwed === 'period') this.landingOwed = null;
    this.handFocusOnFrom('period', [
      'app-financial-summary :is(button, a[href], [tabindex="0"]):not([disabled])',
      '.period-load-failed .load-failed-landing',
      'app-period-selector .mat-button-toggle-checked button',
      'app-period-selector .picker-btn',
    ]);
  }

  /**
   * Hands focus on from the period's Retry as a read another control opened
   * lands under it: the button stays drawn, and a tab stop, while that read
   * is out, and leaves by itself as it answers. Focus goes where it would had
   * the reader pressed that Retry and been answered at once: the page is left
   * where they are while that Retry is in view, and scrolls to the landing
   * where they had scrolled away from it. Called before the render that takes
   * the button away, and not for a read that failed again, which leaves the
   * button and the focus on it. Focus anywhere else stays there.
   */
  private handOnFromPeriodRetry(): void {
    this.handOnFromRetryIn('.period-load-failed');
  }

  /**
   * Hands focus on from the comparison's Retry as the period's own read fails
   * over it: the totals leave for the period's failed state and take the
   * comparison's line with them, by itself, under a reader who stands on its
   * Retry. Focus goes to the period's Retry, drawn in their place. Called
   * before the render that takes the line away. Focus anywhere else stays
   * there.
   */
  private handOnFromPreviousRetry(): void {
    this.handOnFromRetryIn('.previous-period-failed');
  }

  /** Lands focus held in `state`, a failed state about to leave, where the period's Retry lands it. */
  private handOnFromRetryIn(state: string): void {
    if (!holdsFocus(this.focus.host.querySelector(state))) return;
    this.holdFocusOn('period');
    this.focusAfterRetry();
  }

  /**
   * The latest rows, whatever the selected period. A stop of the read before
   * its first answer that is a failure (readFailed) is owned up to in the
   * card (recentReadFailed); a refusal or an abort is not, and a stop after
   * an answer leaves the rows as they stood. The service can answer as it is
   * subscribed to, so `recentFirstReadOut` is raised before that. `retried`
   * marks the read the card's Retry opened, whose landing hands focus on.
   */
  private loadRecentTransactions(retried = false): void {
    let answered = false;
    const stopped = listenerStopped('Dashboard', 'recent transactions');
    this.recentReadFailed.set(false);
    this.recentSub?.unsubscribe();
    this.recentFirstReadOut.set(true);
    this.recentSub = this.transactionService.getRecentTransactions(5)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (transactions) => {
          const first = !answered;
          answered = true;
          this.recentFirstReadOut.set(false);
          this.recentTransactions.set(transactions);
          if (first && retried) this.focusAfterRecentRetry();
        },
        error: (error: unknown) => {
          stopped(error);
          this.recentFirstReadOut.set(false);
          this.recentReadFailed.set(!answered && readFailed(error));
          if (!answered && retried) this.focusAfterRecentRetry();
        },
      });
  }

  /**
   * Once the read the card's Retry opened has landed, focus, held on the
   * card's heading meanwhile, goes to the first row's button; with no row,
   * to the empty state's button; and to the Retry again if the read failed
   * again. Focus the reader has put anywhere else stays there.
   */
  private focusAfterRecentRetry(): void {
    this.handFocusOnFrom('recent', [
      'app-recent-transactions app-transaction-row .row-activate',
      'app-recent-transactions app-empty-state button',
      'app-recent-transactions .load-failed-landing',
    ]);
  }

  /**
   * Anchored to today, not to the selected period. RecurringService ends a
   * stop before the first answer as a completion and says inside it whether
   * the stop was a failure (lastStopFailed); one that was is owned up to in
   * the card (billsReadFailed, billsNotRead), and a reopened read that stops
   * unanswered otherwise stands failed again (stoppedFailed). The service can
   * answer as it is subscribed to, so `billsFirstReadOut` is raised before
   * that. `retried` marks the read the card's Retry opened, whose landing
   * hands focus on, unless a bill link that waited on the read is about to
   * take focus to its own row.
   */
  private loadUpcomingSchedule(retried = false): void {
    let answered = false;
    this.billsReadFailed.set(false);
    this.upcomingSub?.unsubscribe();
    this.upcomingArrived = false;
    this.billsFirstReadOut.set(!this.billsAnswered());
    this.upcomingSub = this.recurringService.getUpcomingSchedule(UPCOMING_WINDOW_DAYS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: schedule => {
          const first = !answered;
          answered = true;
          this.billsNotRead.set(false);
          this.billsAnswered.set(true);
          this.billsFirstReadOut.set(false);
          this.upcomingSchedule.set(schedule);
          this.upcomingArrived = true;
          this.bindRequestedBill();
          if (first && retried && this.billInFocus() === null) this.focusAfterBillsRetry();
        },
        complete: () => {
          this.billsFirstReadOut.set(false);
          if (answered || !this.stoppedFailed(this.recurringService.lastStopFailed, this.billsNotRead())) return;
          this.billsReadFailed.set(true);
          this.billsNotRead.set(true);
          if (retried) this.focusAfterBillsRetry();
        },
      });
  }

  /**
   * Once the read Upcoming Bills' Retry opened has landed, focus, held on
   * the card's heading meanwhile, goes to the Retry again if the read failed
   * again; else to the first row, which takes focus from code as a bill
   * link's row does; with no row, to the empty state's button. Focus the
   * reader has put anywhere else stays there.
   */
  private focusAfterBillsRetry(): void {
    this.handFocusOnFrom('bills', [
      'app-upcoming-bills .load-failed-landing',
      'app-upcoming-bills .bill-row',
      'app-upcoming-bills app-empty-state button',
    ]);
  }

  /**
   * A reminder's link (#446): `?bill=<rule id>` brings that rule's row into
   * view on the upcoming card, `?recap=<week key>` the weekly recap. Each
   * names something to do once, so both leave the URL as soon as they are
   * read (ADR 0082); the stripped URL comes back through here and does
   * nothing. A followed bill link claims the arrival, so the page heading does
   * not take focus from the row. A recap link makes no claim: it places focus
   * only once the recap has loaded and shows, so on an arrival the heading
   * takes focus first and the recap takes it from the heading, and when the
   * recap does not show (another week, switched off, a failed load) the
   * heading keeps it. Where focus stands is read here, before the load, so the
   * landing can tell focus the reader has moved since from focus left alone.
   */
  private followLink(params: ParamMap): void {
    if (!params.has('bill') && !params.has('recap')) return;
    this.linksFollowed++;
    const bill = params.get('bill');
    const week = params.get('recap');

    if (bill && this.layout().hidden.includes('upcoming')) {
      this.showRecurringRules(this.translationService.t('dashboard.billLinkCardHidden'));
      return;
    }

    if (bill) this.arrival.claim();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { bill: null, recap: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });

    if (bill) {
      this.billOnServer = null;
      this.requestedBill = bill;
      this.bindRequestedBill();
    }
    if (week) void this.focusRecap(week, this.heldOnPage());
  }

  /** The element of the page focus stands on, if it stands on one. */
  private heldOnPage(): Element | null {
    const active = document.activeElement;
    return active && this.focus.host.contains(active) ? active : null;
  }

  private bindRequestedBill(): void {
    if (this.requestedBill === null || !this.upcomingArrived) return;
    this.billInFocus.set(this.requestedBill);
    this.requestedBill = null;
  }

  /**
   * The upcoming card's answer to `billInFocus`. A rule with no row on the
   * card — due past the fortnight, already posted, or deleted — is sent to
   * the recurring rules, which list every rule that still exists.
   */
  onBillFocus(outcome: RuleFocusOutcome): void {
    const ruleId = this.billInFocus();
    this.billInFocus.set(null);
    if (outcome === 'absent' && ruleId !== null) void this.confirmBillAbsent(ruleId);
  }

  /**
   * The card answers from whatever the listener holds, and its first emission
   * can be this device's cache from before the rule was made or moved into
   * the fortnight. Sending the user away is done once, so "absent" is asked
   * of the server before it is acted on (ADR 0139). Offline the read rejects
   * and the rules page, which lists every rule there is, is still the answer.
   */
  private async confirmBillAbsent(ruleId: string): Promise<void> {
    if (this.billOnServer !== ruleId) {
      const link = this.linksFollowed;
      let listed = false;
      try {
        const schedule = await this.recurringService.getUpcomingScheduleFromServer(UPCOMING_WINDOW_DAYS);
        listed = schedule.occurrences.some(occurrence => occurrence.recurringId === ruleId);
      } catch {
        listed = false;
      }
      if (this.destroyRef.destroyed || link !== this.linksFollowed) return;
      if (listed) {
        this.billOnServer = ruleId;
        this.requestedBill = ruleId;
        if (this.upcomingOccurrences().some(occurrence => occurrence.recurringId === ruleId)) {
          this.bindRequestedBill();
        } else if (this.upcomingWanted()) {
          this.loadUpcomingSchedule();
        }
        return;
      }
    }
    this.showRecurringRules(this.translationService.t('dashboard.billLinkNotUpcoming'));
  }

  /**
   * Replacing the entry, so Back from the rules does not land on the link
   * again and come straight back.
   *
   * The reason is said once the rules page is open, never before. The
   * announcer places messages in the order it gets them. On a cold start the
   * budgets chunk is fetched while the navigation is pending, and the recap's
   * composition lands in that window and queues its own sentence: with the
   * reason said first, the recap's sentence is placed after it and the live
   * region ends on that stale one. After the landing the dashboard and its
   * cards are gone, so nothing on them can follow the reason. A navigation
   * that did not land (a newer one superseded it, or a guard refused it)
   * resolves false, and the reason would then describe a page the user is not
   * on, so it is not said. One a guard redirected resolves with the
   * redirect's outcome.
   */
  private showRecurringRules(reason: string): void {
    void this.router
      .navigate(['/budgets'], { queryParams: { tab: 'recurring' }, replaceUrl: true })
      .then(landed => {
        if (landed) this.announcer.announce(reason);
      });
  }

  /**
   * The card's own load is the same single-flight composition, so this waits
   * for it rather than starting another. A link to another week, or to a week
   * the card does not show, has nothing to bring into view.
   *
   * The recap takes focus only from `held`, where it stood on the page as the
   * link was followed, or, when it stood nowhere on the page, from the page
   * heading an arrival focuses; and from the document, where focus is dropped.
   * Anywhere else the reader has moved it during the load, it stays.
   */
  private async focusRecap(week: string, held: Element | null): Promise<void> {
    await this.recap.load();
    if (this.recap.weekKey() !== week || !this.recap.visible()) return;
    focusWhenRendered(this.focus, 'app-weekly-recap [role="region"]', {
      onlyIfDropped: true,
      from: held ?? this.focus.host.querySelector('h1.page-title'),
    });
  }

  /**
   * Closes the last period's comparison listener first, even when the new selection has no window
   * to compare against, so that listener cannot keep writing the figures this call clears.
   *
   * A read that answered keeps its figures whatever stops it later: a refusal or an abort arrives
   * here and is let go, and any other failure is held under the stale mark (StaleReadsService) and
   * never arrives. A stop before the first answer clears them: a period change opens a new read
   * without clearing them, so until it answers they still belong to the period left.
   *
   * That stop is owned up to when it is a failure (previousPeriodFailed), and, for a read
   * `reopened` over one that stood failed, whatever it is (stoppedFailed). `retried` marks the
   * read the line's own Retry opened, whose landing hands focus on.
   */
  private loadPreviousPeriodData({ retried = false, reopened = false } = {}): void {
    this.prevPeriodSub?.unsubscribe();
    this.previousPeriodFailed.set(false);

    const prevDates = this.getPreviousPeriodDates();
    if (!prevDates) {
      this.previousPeriodData.set(null);
      this.previousPeriodByCategory.set(null);
      return;
    }

    let answered = false;
    if (retried) this.landingOwed = 'previous';
    this.prevPeriodSub = this.transactionService.getPeriodCategoryTotals(prevDates.start, prevDates.end)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (totals) => {
          const first = !answered;
          answered = true;
          this.previousPeriodData.set({ income: totals.income, expense: totals.expense });
          this.previousPeriodByCategory.set(totals.byCategory);
          if (first && retried) this.focusAfterPreviousRetry();
        },
        error: (error: unknown) => {
          if (answered) return;
          this.previousPeriodData.set(null);
          this.previousPeriodByCategory.set(null);
          this.previousPeriodFailed.set(this.stoppedFailed(readFailed(error), reopened));
          if (retried) this.focusAfterPreviousRetry();
        }
      });
  }

  /** Insights' baseline; once answered it is kept through any later stop, as the comparison is. */
  private loadHistoricalBaseline(months: number): void {
    const { start, end } = this.getBaselineWindowDates(months);

    this.baselineSub?.unsubscribe();
    let answered = false;
    this.baselineSub = this.transactionService.getExpensesInRange(start, end)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (expenses) => {
          answered = true;
          this.historicalExpenses.set(expenses);
        },
        error: () => {
          if (answered) return;
          this.historicalExpenses.set(null);
        }
      });
  }

  /**
   * Trailing baseline window: from `months` before the current period's end up
   * to that end, but never starting after the current period's start — so the
   * window always covers the whole current period.
   */
  private getBaselineWindowDates(months: number): DateWindow {
    const { start: periodStart, end } = this.getPeriodDates();
    const windowStart = monthWindow(
      { year: end.getFullYear(), month: end.getMonth() - months }).start;
    return {
      start: windowStart < periodStart ? windowStart : periodStart,
      end
    };
  }

  private getPreviousPeriodDates(): DateWindow | null {
    return previousPeriodWindow(this.currentPeriod(), new Date());
  }

  /**
   * A hidden card takes its menu with it, so focus would fall to the page.
   * It goes on to the next card with a menu in page order, which is the
   * focus order whichever column a card is drawn in, or, past the last of
   * them, to the editor's link.
   *
   * The landings are listed when the menu reports the hide, which the
   * layout already holds: the trigger of each later card with a menu, in
   * page order, then the link, and the first of them the next render draws
   * takes focus.
   */
  focusAfterHide(card: DashboardCardId): void {
    const order = this.layout().order;
    const later = this.menuCards().filter(id => order.indexOf(id) > order.indexOf(card));
    focusWhenRendered(this.focus, [
      ...later.map(id => `.dashboard-grid > .area-${id} .card-menu-trigger`),
      '.customize-link',
    ]);
  }

  /**
   * A category picked in the spending chart: open the transaction list on
   * exactly the rows that slice was computed from. The pending-filters
   * channel hands the set over as live filters, so it lands in the filter
   * surface visible and clearable rather than as an invisible query param.
   */
  onCategoryActivated(categoryId: string): void {
    const dates = this.getPeriodDates();
    this.pendingFilters.apply({
      categoryId,
      type: 'expense',
      startDate: dates.start,
      endDate: dates.end,
    });
    void this.router.navigate(['/transactions']);
  }

  /**
   * The selector emits full calendar bounds; the dashboard clamps periods
   * that extend into the future to end-of-today so period-over-period
   * deltas compare like-for-like month-to-date windows.
   */
  private getPeriodDates(): DateWindow {
    return clampWindowToNow(this.currentPeriod(), new Date());
  }
}
