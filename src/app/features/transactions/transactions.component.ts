import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';

import { DOCUMENT } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { Subscription } from 'rxjs';
import { TransactionService, TransactionMutation } from '../../core/services/transaction.service';
import { TransactionWindowService, WindowSortDirection } from '../../core/services/transaction-window.service';
import { PeriodTotalsService } from '../../core/services/period-totals.service';
import { AuthService } from '../../core/services/auth.service';
import { CategoryService } from '../../core/services/category.service';
import { CurrencyService } from '../../core/services/currency.service';
import { LocaleFormatService } from '../../core/services/locale-format.service';
import { PendingFiltersService } from '../../core/services/pending-filters.service';
import { Transaction, TransactionFilters, Category, baseCurrencyOf } from '../../models';
import { injectIsMobileViewport } from '../../core/layout/viewport';
import { parseDayKey, yearWindow } from '../../core/utils/transaction-date.utils';
import { matchesTransactionWhere } from '../../core/utils/transaction-query.utils';
import { pinLeadingMinus, snapDisplayZero } from '../../core/utils/money-display.utils';
import { FitTextDirective } from '../../shared/directives/fit-text.directive';
import { TransactionListComponent } from './transaction-list/transaction-list.component';
import { TransactionFiltersComponent } from './transaction-filters/transaction-filters.component';
import { InsightChipsComponent } from './insight-chips/insight-chips.component';
import { TransactionFormComponent } from './transaction-form/transaction-form.component';
import { QuickAddService } from '../../core/services/quick-add.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../shared/utils/focus-when-rendered';
import { TranslationService } from '../../core/services/translation.service';
import { NotificationService } from '../../core/services/notification.service';
import { AnnouncerService } from '../../core/services/announcer.service';
import { PendingDeleteService } from '../../core/services/pending-delete.service';

/** One header money figure: a catalog label over a formatted amount. */
export interface HeaderFigure {
  labelKey: string;
  value: string;
}

/** A row hidden after its delete was confirmed (see `hidden`). */
interface HiddenRow {
  /** The row as the list showed it when its delete was confirmed. */
  readonly row: Transaction;
  /**
   * `countReadsStarted()` once the delete was carried out, or null while it waits: a count read that
   * carries a higher `seq` was started after the row left the server.
   */
  readonly settledAt: number | null;
}

/**
 * The transactions page: its header's add affordance and period totals, the filters, and the list.
 *
 * Its stylesheet keeps the header's add FAB from yielding although a Material rule already does: the
 * FAB's zero minimum width takes away the floor an automatic minimum would give it, so that rule, a
 * Material internal and not a contract, would be all that kept the button from a sliver beside the
 * totals.
 */
@Component({
  selector: 'app-transactions',
  standalone: true,
  imports: [
    PageHeaderComponent,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    TransactionListComponent,
    TransactionFiltersComponent,
    InsightChipsComponent,
    LoadingSpinnerComponent,
    FitTextDirective,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transactions.component.html',
  styleUrl: './transactions.component.scss',
  // Page-scoped: window state (cursors, loaded range) and the swept totals
  // reset on every visit; the window is shared with the child list component
  // through the injector.
  providers: [TransactionWindowService, PeriodTotalsService],
  host: {
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
})
export class TransactionsComponent implements OnInit, OnDestroy {
  private transactionService = inject(TransactionService);
  readonly windowSource = inject(TransactionWindowService);
  readonly periodTotals = inject(PeriodTotalsService);
  private authService = inject(AuthService);
  private categoryService = inject(CategoryService);
  private currencyService = inject(CurrencyService);
  private localeFormat = inject(LocaleFormatService);
  private dialog = inject(MatDialog);
  private quickAdd = inject(QuickAddService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private translationService = inject(TranslationService);
  private notifications = inject(NotificationService);
  private announcer = inject(AnnouncerService);
  private pendingFilters = inject(PendingFiltersService);
  private pendingDelete = inject(PendingDeleteService);
  private document = inject(DOCUMENT);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private destroyRef = inject(DestroyRef);
  private readonly focus: FocusContext = {
    host: this.host.nativeElement,
    injector: this.injector,
    destroyRef: this.destroyRef,
  };

  /**
   * The layout gate for both the add affordance and the totals. The
   * bottom-nav "+" that replaces the header FAB binds to this same query,
   * so exactly one of the two is on screen at every width.
   */
  readonly isMobileViewport = injectIsMobileViewport();

  /**
   * Rows whose delete was confirmed, by id, hidden while the delete waits out its Undo window
   * (PendingDeleteService) and after, with the row and when its delete was carried out. A row whose
   * delete is done stays until the published count was read after that delete and the loaded window
   * no longer holds it, or the page goes: the window holds the row until a refresh lands without it,
   * a refresh can fail without a word, and until then the count holds the row too. The first count
   * started after a delete to land lets go of every such row the window lacks, so the map keeps no
   * more than the rows the window holds and those deleted since a count last landed. The totals leave
   * the same rows out.
   */
  private readonly hidden = signal<ReadonlyMap<string, HiddenRow>>(new Map());

  transactions = computed(() => {
    const rows = this.windowSource.visibleWindow();
    // Not `hidden`: Tailwind would read its negation as a utility made
    // important, and ship the rule.
    const hiddenRows = this.hidden();
    return hiddenRows.size === 0 ? rows : rows.filter(row => !hiddenRows.has(row.id));
  });
  isInitialLoading = this.windowSource.isInitialLoading;

  /**
   * The header's count, or null for none. Under the server's filters alone it is the server's count
   * of the filtered set less the waiting rows that count holds (`hiddenCounted`). Under a filter only
   * the client applies there is no exact total, so it is the listed rows, with a "+" while more pages
   * remain. While the list's first page has failed (`loadError` 'initial'), no rows are listed and the
   * rows still loaded may be those of the filters before a reset whose page failed, so only a server
   * count is shown, and with none there is no count.
   */
  transactionCount = computed<string | null>(() => {
    const filters = this.currentFilters();
    const hasClientOnlyFilter =
      // typeof: a cleared amount box arrives as null and is not a filter, so
      // the header keeps showing the exact server count.
      typeof filters.minAmount === 'number' ||
      typeof filters.maxAmount === 'number' ||
      !!filters.searchQuery ||
      !!filters.tags?.length;

    if (!hasClientOnlyFilter) {
      const total = this.windowSource.totalCount();
      if (total !== null) return `${Math.max(0, total - this.hiddenCounted())}`;
    }
    if (this.windowSource.loadError() === 'initial') return null;

    const loaded = this.transactions().length;
    const complete = this.windowSource.reachedStart() && this.windowSource.reachedEnd();
    return complete ? `${loaded}` : `${loaded}+`;
  });

  /**
   * How many hidden rows the published server count holds, read from its basis
   * (`TransactionWindowService.countBasis`) and never from the window, so a scroll page moves
   * nothing. A row is counted when the filters that count was read under hold it
   * (`matchesTransactionWhere`, the query's own clauses) and the read was started before the row left
   * the server: its delete still waits, or the read was started no later than the delete was carried
   * out. A read started while the delete was on its way may already lack the row; it is taken to hold
   * it, which leaves the header one low until the next count lands.
   */
  private readonly hiddenCounted = computed(() => {
    const hidden = this.hidden();
    const basis = this.windowSource.countBasis();
    if (hidden.size === 0 || !basis) return 0;
    let counted = 0;
    for (const { row, settledAt } of hidden.values()) {
      if (settledAt !== null && basis.seq > settledAt) continue;
      if (matchesTransactionWhere(row, basis.filters)) counted++;
    }
    return counted;
  });

  /**
   * Header totals render state. 'ready' additionally requires a non-null
   * fold, so a figure can never render from a sweep that was invalidated
   * between the status settling and the template reading it.
   */
  readonly totalsState = computed<'hidden' | 'computing' | 'ready' | 'unavailable' | 'overCap'>(() => {
    switch (this.periodTotals.status().kind) {
      case 'idle':
        return 'hidden';
      case 'computing':
        return 'computing';
      case 'over-cap':
        return 'overCap';
      case 'unavailable':
        return 'unavailable';
      case 'ready':
        return this.periodTotals.totals() ? 'ready' : 'computing';
    }
  });

  /**
   * Under a type filter only the meaningful figure renders: with expenses
   * only, Net is identically minus Spent; with income only, Spent would
   * print a zero over a list of salary rows.
   */
  readonly totalsFigures = computed<HeaderFigure[]>(() => {
    const totals = this.periodTotals.totals();
    if (this.totalsState() !== 'ready' || !totals) return [];
    const base = this.baseCurrency();
    const figure = (labelKey: string, raw: number): HeaderFigure => ({
      labelKey,
      value: pinLeadingMinus(this.currencyService.formatCurrency(snapDisplayZero(raw, base), base))
    });
    const type = this.currentFilters().type;
    if (type === 'expense') return [figure('common.totalExpenses', totals.expense)];
    if (type === 'income') return [figure('common.totalIncome', totals.income)];
    return [
      figure('common.totalExpenses', totals.expense),
      figure('common.netBalance', totals.balance)
    ];
  });

  private baseCurrency = computed(() => baseCurrencyOf(this.authService.currentUser()));

  /**
   * Which range the mobile figures describe. Rendered only when the filter
   * carries both bounds — an open-ended or show-all set has no honest range
   * caption, and the figures are still correct without one.
   */
  readonly periodCaption = computed(() => {
    const { startDate, endDate } = this.currentFilters();
    return startDate && endDate ? this.localeFormat.formatRange(startDate, endDate, 'medium') : '';
  });

  expenseCategories = this.categoryService.expenseCategories;
  incomeCategories = this.categoryService.incomeCategories;
  categories = this.categoryService.categories;

  categoriesMap = computed(() => {
    const map = new Map<string, Category>();
    for (const cat of this.categories()) {
      map.set(cat.id, cat);
    }
    return map;
  });

  private currentFilters = signal<TransactionFilters>({});
  sortDirection = signal<WindowSortDirection>('desc');
  private categoriesSub?: Subscription;
  private lastAnnouncedResetSeq = 0;
  /**
   * The transaction id named by ?tx=, read once at init and consumed after
   * the first window seed (see onFiltersChanged) — a later filter change
   * must not replay it.
   */
  private pendingOpenTxId: string | null = null;

  initialDate = signal<Date | undefined>(undefined);
  showAll = signal<boolean>(false);
  pickerFloor = signal<Date | null>(null);

  /**
   * Filters pushed from outside the filters panel (insight chips, smart
   * search). Always set with a fresh object so the panel's ngOnChanges fires
   * even when the same filter set is applied twice.
   */
  externalFilters = signal<TransactionFilters | undefined>(undefined);

  constructor() {
    // React to writes made anywhere in the app while this page is open
    // (form dialog, bottom-nav quick add, camera import): update the window
    // based on whether the mutated row falls inside the loaded range.
    const initialSeq = this.transactionService.lastMutation()?.seq ?? 0;
    effect(() => {
      const mutation = this.transactionService.lastMutation();
      if (!mutation || mutation.seq <= initialSeq) return;
      untracked(() => void this.onTransactionMutated(mutation));
    });

    // Announce the result count and the settled totals to assistive
    // technology as one combined message, once per filter/sort change
    // (resetSeq) — not per scrolled page, and not again when a later rates
    // or language change refolds the same figures. If the reset lands while
    // the sweep is still computing, the effect waits for the settled state;
    // if the sweep settles first, the seq bump fires it. Either ordering
    // announces exactly once, guarded by lastAnnouncedResetSeq.
    effect(() => {
      const seq = this.windowSource.resetSeq();
      const state = this.totalsState();
      if (seq === 0 || state === 'computing') return;
      if (seq === this.lastAnnouncedResetSeq) return;
      this.lastAnnouncedResetSeq = seq;
      untracked(() => {
        const countText = this.translationService.t('transactions.resultCountAnnouncement', {
          count: this.transactions().length
        });
        // Current state, which the next filter or sort change makes stale,
        // so it replaces any count still waiting to be spoken.
        this.announcer.announce(
          state === 'hidden'
            ? countText // totals not wired for this reset (e.g. signed out)
            : this.translationService.t('transactions.resultWithTotalsAnnouncement', {
                countText,
                totalsText: this.totalsAnnouncementText()
              }),
          'polite',
          'replace'
        );
      });
    });

    effect(() => {
      const hidden = this.hidden();
      const basis = this.windowSource.countBasis();
      if (hidden.size === 0 || !basis) return;
      const held = new Set(this.windowSource.window().map(row => row.id));
      const gone = [...hidden]
        .filter(([id, { settledAt }]) => settledAt !== null && basis.seq > settledAt && !held.has(id))
        .map(([id]) => id);
      if (gone.length > 0) untracked(() => this.unhide(...gone));
    });

    // Filters handed off from the smart-search dialog: works both when this
    // page is freshly created by the navigation and when it was already open.
    effect(() => {
      const pending = this.pendingFilters.pending();
      if (!pending) return;
      untracked(() => {
        const filters = this.pendingFilters.consume();
        if (filters) {
          this.applyExternalFilters(filters);
        }
      });
    });
  }

  /**
   * Reads the page's query params and starts the category load and the pickers' floor read. It loads
   * no transactions: the filters panel emits its first filter set right after init and
   * onFiltersChanged seeds the window from it, while the window's isInitialLoading, true from the
   * start, keeps the spinner up in between.
   */
  ngOnInit(): void {
    // Check for a transaction to open (from the import-history shortcut).
    // A one-shot snapshot read, deliberately not the re-firing
    // route.queryParams subscription action=add uses below — replaying this
    // on every later filter change would reopen the dialog behind the user.
    // Read ahead of showAll/date below: the target may live outside any
    // default date box, and jumpTo seeds through the active filters, so the
    // window must carry none — tx forces show-all and skips the date
    // pre-filter entirely.
    this.pendingOpenTxId = this.route.snapshot.queryParamMap.get('tx');
    if (this.pendingOpenTxId) {
      this.showAll.set(true);
      this.stripConsumedParams();
    }

    // Check for showAll query param (from "View All" link)
    const showAllParam = this.route.snapshot.queryParamMap.get('showAll');
    if (showAllParam === 'true') {
      this.showAll.set(true);
    }

    // Check for date query param to pre-filter
    // The producer writes a local day key; new Date() would read it back as
    // UTC, pre-filtering to the neighbouring day west of UTC. parseDayKey is
    // the exact inverse, and returns null rather than an Invalid Date.
    if (!this.pendingOpenTxId) {
      const dateParam = this.route.snapshot.queryParamMap.get('date');
      if (dateParam) {
        const date = parseDayKey(dateParam);
        if (date) {
          this.initialDate.set(date);
        }
      }
    }

    // Load categories (only once)
    this.categoriesSub = this.categoryService.loadCategories().subscribe();

    this.loadPickerFloor();

    // No transaction load here: the filters component always emits its initial
    // filter set (thisMonth / cleared / initialDate) right after init, and
    // onFiltersChanged seeds the window from it. isInitialLoading starts true
    // so the spinner covers the gap.

    // Check for add action in query params
    this.route.queryParams.subscribe(params => {
      if (params['action'] === 'add') {
        setTimeout(() => this.openAddDialog(), 100);
        this.stripConsumedParams();
      }
    });
  }

  ngOnDestroy(): void {
    this.categoriesSub?.unsubscribe();
    // A delete waiting for its Undo window is made real as the page goes:
    // its Undo leaves with the page.
    void this.pendingDelete.flush();
  }

  /**
   * Hidden, the page may never be shown again (an app swiped away, a tab
   * closed), so a delete waiting for its Undo window is made real now.
   */
  onVisibilityChange(): void {
    if (this.document.visibilityState === 'hidden') void this.pendingDelete.flush();
  }

  /**
   * Read once: a filter change does not move the oldest row. An account with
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
   * One-shot action params perform their action once; leaving them in the
   * URL replays it on reload, and replaceUrl keeps Back pointing where the
   * user came from rather than at the un-stripped URL. State-describing
   * params (showAll, date) survive the merge untouched.
   */
  private stripConsumedParams(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tx: null, action: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onFiltersChanged(filters: TransactionFilters): void {
    this.currentFilters.set(filters);
    const reset = this.windowSource.reset(filters, this.sortDirection());
    void this.periodTotals.reset(filters);
    this.scrollToTop();

    // Consumed on the FIRST window seed only: cleared before the reset
    // settles, so a filter change fired while it is still pending cannot
    // pick it up again.
    const pending = this.pendingOpenTxId;
    if (pending) {
      this.pendingOpenTxId = null;
      void reset
        .then(() => this.openLinkedTransaction(pending))
        .catch(() => this.notifications.error(this.translationService.t('common.error')));
    }
  }

  applyExternalFilters(filters: TransactionFilters): void {
    this.externalFilters.set({ ...filters });
  }

  onDateSortChange(direction: WindowSortDirection): void {
    if (direction === this.sortDirection()) return;
    this.sortDirection.set(direction);
    // Deliberately no periodTotals reset: sums are order-independent.
    void this.windowSource.reset(this.currentFilters(), direction);
    this.scrollToTop();
  }

  async onCalculateTotals(): Promise<void> {
    // False means superseded or failed — either way another path owns the
    // next announcement, so this one stays silent.
    if (!(await this.periodTotals.calculate())) return;
    // Figures, like the reset's count: a state message, not an event.
    this.announcer.announce(this.totalsAnnouncementText(), 'polite', 'replace');
  }

  async onRetryTotals(): Promise<void> {
    // False means superseded or nothing to retry: another path owns the next
    // announcement. The page may also have gone while the recount was out, and
    // a render hook registered on a destroyed injector throws (NG0911).
    if (!(await this.periodTotals.retry()) || this.destroyRef.destroyed) return;
    this.announcer.announce(this.totalsAnnouncementText(), 'polite', 'replace');
    // The Retry button left with the state it sat in, dropping focus on the
    // document. Focus lands on the settled line once it renders, unless the
    // viewer has put it somewhere else meanwhile.
    focusWhenRendered(this.focus, '.period-totals-slot, .period-totals-line', { onlyIfDropped: true });
  }

  /**
   * The totals as translated prose. Amounts are spoken without the WORD
   * JOINER, and a negative value becomes a translated word rather than a
   * '−' glyph, which screen readers drop at default punctuation verbosity.
   */
  private totalsAnnouncementText(): string {
    const state = this.totalsState();
    if (state === 'overCap') {
      return this.translationService.t('transactions.totalsOverCapAnnouncement');
    }
    if (state === 'unavailable') {
      return this.translationService.t('transactions.totalsUnavailable');
    }
    const totals = this.periodTotals.totals();
    if (state !== 'ready' || !totals) return '';

    const base = this.baseCurrency();
    const spoken = (raw: number): string => {
      const snapped = snapDisplayZero(raw, base);
      const amount = this.currencyService.formatCurrency(Math.abs(snapped), base);
      return snapped < 0
        ? this.translationService.t('transactions.negativeAmount', { amount })
        : amount;
    };

    const type = this.currentFilters().type;
    if (type === 'expense' || type === 'income') {
      return this.translationService.t('transactions.totalsAnnouncementSingle', {
        label: this.translationService.t(
          type === 'expense' ? 'common.totalExpenses' : 'common.totalIncome'
        ),
        value: spoken(type === 'expense' ? totals.expense : totals.income)
      });
    }
    return this.translationService.t('transactions.totalsAnnouncement', {
      spent: spoken(totals.expense),
      net: spoken(totals.balance)
    });
  }

  private async onTransactionMutated(mutation: TransactionMutation): Promise<void> {
    const { kind, id, date } = mutation;

    // Unconditionally: a row jumped to outside the loaded range still
    // changes the period's totals.
    void this.periodTotals.refresh();

    if ((kind === 'add' || kind === 'update') && date && !this.windowSource.isInLoadedRange(date)) {
      // The row landed outside the loaded range: jump the window to it.
      await this.windowSource.jumpTo(date);
    } else {
      await this.windowSource.refresh();
    }

    if (kind !== 'delete') {
      this.windowSource.requestScrollTo(id);
    }
  }

  /**
   * Opens the transaction named by the tx query param (the import-history
   * shortcut) once the window it lands in is settled. getTransactionOnce
   * returns null for a deleted doc — an explicit tap earns an explicit toast,
   * unlike the silent-skip precedent for passive lists.
   */
  private async openLinkedTransaction(id: string): Promise<void> {
    const transaction = await this.transactionService.getTransactionOnce(id);
    if (!transaction) {
      this.notifications.info(this.translationService.t('import.linkedTransactionGone'));
      return;
    }
    if (!this.windowSource.isInLoadedRange(transaction.date)) {
      await this.windowSource.jumpTo(transaction.date);
    }
    this.windowSource.requestScrollTo(id);
    this.openEditDialog(transaction);
  }

  private scrollToTop(): void {
    // The app scrolls inside .main-container (see main-layout), not the window.
    document.querySelector('.main-container')?.scrollTo({ top: 0 });
  }

  openAddDialog(): void {
    // The window updates via the service's lastMutation signal on save.
    this.quickAdd.openAddTransaction();
  }

  openEditDialog(transaction: Transaction): void {
    this.dialog.open(TransactionFormComponent, {
      width: '500px',
      maxWidth: '95vw',
      disableClose: true,
      data: { mode: 'edit', transaction },
    });
  }

  /**
   * A confirmed delete from one of the list's three row doors. The row
   * leaves the list, the count, the totals and the insight chips at once,
   * and the delete itself waits out its Undo window (PendingDeleteService):
   * Undo only shows the row again, since nothing was touched. Once the
   * delete is carried out the row stays hidden until a count read started
   * after the delete has landed and the window no longer holds the row (see
   * `hidden`); the lastMutation effect refreshes the window. A delete that
   * fails brings the row back, which PendingDeleteService names in the error
   * notice, and the list, which hands focus on as a row leaves, is told it
   * is back.
   */
  async onDeleteTransaction(
    transaction: Transaction,
    list: Pick<TransactionListComponent, 'deleteFailed' | 'deleteUndone'>
  ): Promise<void> {
    this.hide(transaction);
    const outcome = await this.pendingDelete.defer(transaction);
    if (outcome === 'deleted') {
      this.markDeleted(transaction.id);
      return;
    }

    this.unhide(transaction.id);
    // Signed out, or someone else signed in: nobody to hand focus to.
    if (outcome === 'signed-out' || this.destroyRef.destroyed) return;
    if (outcome === 'failed') list.deleteFailed(transaction.id);
    else list.deleteUndone(transaction.id);
  }

  private hide(row: Transaction): void {
    const next = new Map(this.hidden());
    next.set(row.id, { row, settledAt: null });
    this.setHidden(next);
  }

  private markDeleted(id: string): void {
    const entry = this.hidden().get(id);
    if (!entry) return;
    const next = new Map(this.hidden());
    next.set(id, { ...entry, settledAt: this.windowSource.countReadsStarted() });
    this.setHidden(next);
  }

  private unhide(...ids: string[]): void {
    const next = new Map(this.hidden());
    for (const id of ids) next.delete(id);
    this.setHidden(next);
  }

  private setHidden(next: ReadonlyMap<string, HiddenRow>): void {
    this.hidden.set(next);
    this.periodTotals.exclude.set(new Set(next.keys()));
  }

  navigateToImportFile(): void {
    this.quickAdd.openImportPhotos();
  }

  openCameraDialog(): void {
    this.quickAdd.openScanReceipt();
  }
}
