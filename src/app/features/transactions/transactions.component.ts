import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild
} from '@angular/core';

import { DOCUMENT } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { Subscription, take } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { StaleReadsService } from '../../core/services/stale-reads.service';
import { TransactionService, TransactionMutation } from '../../core/services/transaction.service';
import { TransactionWindowService, WindowSortDirection } from '../../core/services/transaction-window.service';
import { PeriodTotalsService } from '../../core/services/period-totals.service';
import { AuthService } from '../../core/services/auth.service';
import { ClientGoneService } from '../../core/services/client-gone.service';
import { CategoryService } from '../../core/services/category.service';
import { CurrencyService } from '../../core/services/currency.service';
import { DateFormatService } from '../../core/services/date-format.service';
import { PendingFiltersService } from '../../core/services/pending-filters.service';
import { Transaction, TransactionFilters, Category, baseCurrencyOf } from '../../models';
import { injectIsMobileViewport } from '../../core/layout/viewport';
import { parseDayKey, yearWindow } from '../../core/utils/transaction-date.utils';
import { countSentences } from '../../core/utils/import-review.utils';
import { quotedTransactionName } from '../../core/utils/transaction-display.utils';
import { applyClientTransactionFilters, hasClientOnlyFilter, matchesTransactionWhere, onlyDatesSet } from '../../core/utils/transaction-query.utils';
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
import { FocusContext, focusWhenRendered, holdsFocus } from '../../shared/utils/focus-when-rendered';
import { TranslationService } from '../../core/services/translation.service';
import {
  NOTICE_MS_PER_EXTRA_SENTENCE,
  NOTIFICATION_DURATION_MS,
  NotificationService,
} from '../../core/services/notification.service';
import { AnnouncerService } from '../../core/services/announcer.service';
import { PendingDeleteService } from '../../core/services/pending-delete.service';
import { dialogSize } from '../../core/config/dialog.config';
import { PageArrivalService } from '../../core/services/page-arrival.service';
import { sectionFromParam } from '../../core/utils/tab-query-param.utils';

/** The sections a `?section=` link can land on, which the data hub's rows name. */
export const TRANSACTIONS_SECTIONS = ['saved-searches'] as const;

/** The group that holds the period totals: the header's slot, or the phone's line. One is drawn at a time. */
const TOTALS_GROUP = '.period-totals-slot, .period-totals-line';
/** The unavailable totals' *Retry*, or the *Reload page* drawn in its place once the client is gone. */
const TOTALS_RETRY = '.period-totals-retry, .period-totals-retry-link';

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
  providers: [TransactionWindowService, PeriodTotalsService],
  host: {
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
})
export class TransactionsComponent implements OnInit, OnDestroy {
  private transactionService = inject(TransactionService);
  private staleReads = inject(StaleReadsService);
  readonly windowSource = inject(TransactionWindowService);
  readonly periodTotals = inject(PeriodTotalsService);
  /**
   * Whether the Firestore client has shut down, and the reload that helps
   * then (#638): the totals' failed line offers it in place of a retry, and
   * in the native app says to open the app again. The list's failed rows
   * ask for the same reload through its `reloadPage`.
   */
  readonly client = inject(ClientGoneService);
  private authService = inject(AuthService);
  private categoryService = inject(CategoryService);
  private currencyService = inject(CurrencyService);
  private dateFormat = inject(DateFormatService);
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
  private arrival = inject(PageArrivalService);
  private readonly filtersPanel = viewChild(TransactionFiltersComponent);
  private readonly list = viewChild(TransactionListComponent);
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
    if (!hasClientOnlyFilter(this.currentFilters())) {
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
   * Which range the mobile figures describe, its two dates written as the
   * filters' From and To write them (the account's Date format). Rendered
   * only when the filter carries both bounds — an open-ended or show-all set
   * has no honest range caption, and the figures are still correct without
   * one.
   */
  readonly periodCaption = computed(() => {
    const { startDate, endDate } = this.currentFilters();
    return startDate && endDate ? this.dateFormat.formatRange(startDate, endDate) : '';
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
   * must not replay it. A landing that cleared the filters to show its row
   * parks the id here again, for the reset the cleared filters cause; a
   * later such landing takes the place of one still parked.
   */
  private pendingOpenTxId: string | null = null;
  /**
   * Whether the pending id waits on a reset its own landing caused by
   * clearing the filters: that landing never clears a second time (see
   * openLinkedTransaction).
   */
  private pendingOpenClearedFilters = false;
  /**
   * The cleared set that landing handed the filters panel, as the page holds
   * it (externalFilters): while the page still holds this very object, the
   * panel is to take it and send an empty set, and anything else it sends
   * first was on its way before the clear (see onFiltersChanged).
   */
  private pendingOpenClear: TransactionFilters | undefined;
  /**
   * The ?tx= the page was built with, until the route's first answer has
   * carried it: that one is opened after the first window seed, and every
   * ?tx= after it is opened where the page stands (see ngOnInit).
   */
  private arrivalTxId: string | null = null;

  initialDate = signal<Date | undefined>(undefined);
  showAll = signal<boolean>(false);
  pickerFloor = signal<Date | null>(null);

  /**
   * Whether the account holds any transaction, which words the list's empty state: true until the
   * server says otherwise, so a new account's words never flash over an account that has rows. The
   * server's answer to the oldest-row read sets it (`readEarliest`), an add or an import turns it
   * true whatever month the row is dated in, and a row the list shows proves it. A delete asks the
   * server again only once it has been carried out, so while its Undo is offered the list keeps the
   * adjust-filters words.
   */
  private readonly accountHasRowsAnswer = signal(true);
  readonly accountHasRows = this.accountHasRowsAnswer.asReadonly();
  /** Counts the oldest-row reads and the adds, so an answer asked for before either is dropped. */
  private rowsAnswerSeq = 0;

  /**
   * Filters pushed from outside the filters panel (insight chips, smart
   * search). Always set with a fresh object so the panel's ngOnChanges fires
   * even when the same filter set is applied twice.
   */
  externalFilters = signal<TransactionFilters | undefined>(undefined);

  constructor() {
    const initialSeq = this.transactionService.lastMutation()?.seq ?? 0;
    effect(() => {
      const mutation = this.transactionService.lastMutation();
      if (!mutation || mutation.seq <= initialSeq) return;
      untracked(() => void this.onTransactionMutated(mutation));
    });

    effect(() => {
      if (this.transactions().length > 0) untracked(() => this.noteAccountHasRows());
    });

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
        this.announcer.announce(
          state === 'hidden'
            ? countText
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

    this.staleReads.registerFailed({
      stands: () => this.windowSource.loadError() === 'initial',
      reopen: () => void this.windowSource.retry(),
    });

    this.client.offersWayOut(
      () => this.totalsState() === 'unavailable' || this.windowSource.loadError() !== null
    );

    effect(() => {
      if (this.client.gone()) untracked(() => this.focusInPlaceOfRetryTotals());
    });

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
   * Reads the page's query params and starts the category load and the pickers' floor read. A
   * `?section=saved-searches` link claims the arrival and, once the filters panel has rendered,
   * opens its search field; the parameter is read once and left in the address. It loads
   * no transactions: the filters panel emits its first filter set right after init and
   * onFiltersChanged seeds the window from it, while the window's isInitialLoading, true from the
   * start, keeps the spinner up in between.
   *
   * A `?tx=` that arrives while the page is already up, as a saved transaction's View sends from
   * the notice when the reader is on this page, is opened in place: the window is seeded by then,
   * so nothing waits for onFiltersChanged, and the parameter is stripped as the first one is.
   */
  ngOnInit(): void {
    this.pendingOpenTxId = this.route.snapshot.queryParamMap.get('tx');
    this.arrivalTxId = this.pendingOpenTxId;
    if (this.pendingOpenTxId) {
      this.showAll.set(true);
      this.stripConsumedParams();
    }

    const showAllParam = this.route.snapshot.queryParamMap.get('showAll');
    if (showAllParam === 'true') {
      this.showAll.set(true);
    }

    if (!this.pendingOpenTxId) {
      const dateParam = this.route.snapshot.queryParamMap.get('date');
      if (dateParam) {
        const date = parseDayKey(dateParam);
        if (date) {
          this.initialDate.set(date);
        }
      }
    }

    this.categoriesSub = this.categoryService.loadCategories().subscribe();

    this.loadPickerFloor();

    if (sectionFromParam(this.route.snapshot.queryParamMap.get('section'), TRANSACTIONS_SECTIONS)) {
      this.arrival.claim();
      afterNextRender(() => this.filtersPanel()?.openSearch(), { injector: this.injector });
    }

    this.route.queryParams.subscribe(params => {
      if (params['action'] === 'add') {
        setTimeout(() => this.openAddDialog(), 100);
        this.stripConsumedParams();
      }
      const tx = params['tx'];
      if (!tx) return;
      if (tx === this.arrivalTxId) {
        this.arrivalTxId = null;
        return;
      }
      this.stripConsumedParams();
      void this.openLinkedTransaction(tx).catch(() => this.sayViewFailed());
    });
  }

  ngOnDestroy(): void {
    this.categoriesSub?.unsubscribe();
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
   * The same answer says whether the account holds any row (`accountHasRows`).
   */
  private loadPickerFloor(): void {
    void this.readEarliest().then(answer => {
      if (answer) this.pickerFloor.set(answer.earliest ?? yearWindow(new Date().getFullYear()).start);
    });
  }

  /**
   * Asks the server for the oldest row and keeps whether there is one. Resolves with the answer, or
   * with null when the read failed, which leaves the last answer standing. An answer that an add or
   * a later read has overtaken is handed back but not kept.
   */
  private async readEarliest(): Promise<{ earliest: Date | null } | null> {
    const seq = ++this.rowsAnswerSeq;
    let earliest: Date | null;
    try {
      earliest = await this.transactionService.getEarliestTransactionDateFromServer();
    } catch {
      return null;
    }
    if (seq === this.rowsAnswerSeq) this.accountHasRowsAnswer.set(earliest !== null);
    return { earliest };
  }

  /** A row is known to exist: an add landed, or the list shows one. Overtakes any read still out. */
  private noteAccountHasRows(): void {
    this.rowsAnswerSeq++;
    this.accountHasRowsAnswer.set(true);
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

  /**
   * The filters panel's emission: resets the window and the totals under the
   * new set, and lands the pending id, if any, once that reset is in.
   *
   * An arrival's id lands on the first set the panel sends, whatever it
   * holds. An id parked by a landing that cleared the filters lands only on
   * a set with no filter in it, the cleared one, and never on a set that
   * holds a filter.
   *
   * Such a set can reach the page before the cleared one in two ways. The
   * panel takes the cleared set at the next render, and one of its own
   * timers can fire first: the search box and the amount boxes commit what
   * was typed a quarter of a second after the last key, and send the old
   * filters with it. That set is not the reader changing the filters since
   * the clear, and the panel still takes the cleared set and sends it next,
   * so the id stays parked for it (#678). It used to be let go there, which
   * left the filters cleared and said and no row opened. The other way is a
   * set handed to the panel in the cleared one's place, an insight chip or
   * filters from another page: the page then no longer holds the cleared set
   * it parked with (pendingOpenClear), no empty set will follow, and the id
   * is let go, so no form opens later under filters the reader chose.
   */
  onFiltersChanged(filters: TransactionFilters): void {
    this.currentFilters.set(filters);
    const reset = this.windowSource.reset(filters, this.sortDirection());
    void this.periodTotals.reset(filters);
    this.scrollToTop();

    const pending = this.pendingOpenTxId;
    if (!pending) return;
    const filtersCleared = this.pendingOpenClearedFilters;
    if (filtersCleared && this.hasFilterSet() && this.externalFilters() === this.pendingOpenClear) return;
    this.pendingOpenTxId = null;
    this.pendingOpenClearedFilters = false;
    this.pendingOpenClear = undefined;
    if (filtersCleared && this.hasFilterSet()) return;
    void reset
      .then(() => this.openLinkedTransaction(pending, filtersCleared))
      .catch(() => this.sayViewFailed());
  }

  applyExternalFilters(filters: TransactionFilters): void {
    this.externalFilters.set({ ...filters });
  }

  onDateSortChange(direction: WindowSortDirection): void {
    if (direction === this.sortDirection()) return;
    this.sortDirection.set(direction);
    void this.windowSource.reset(this.currentFilters(), direction);
    this.scrollToTop();
  }

  async onCalculateTotals(): Promise<void> {
    await this.followTotals(() => this.periodTotals.calculate());
  }

  /**
   * The totals' *Retry*: a recount, followed as `followTotals` says, and with
   * it every other read of the app that stopped, the list's failed first page
   * among them. A failed page at an edge of the list is left to its own
   * *Retry*, which keeps the rows in place as it fetches: opened from here,
   * its rows would trim the other end and move the list under the reader.
   */
  async onRetryTotals(): Promise<void> {
    this.staleReads.reopenStopped(this.failedTotals);
    await this.recount;
  }

  /** The recount the totals' *Retry* last asked for, as it is followed. */
  private recount: Promise<void> = Promise.resolve();

  /**
   * The totals as the shell's *Refresh* and their own *Retry* reach them
   * while they stand unavailable. Only *Retry* has its recount followed: a
   * *Refresh* is pressed for the page, and says and moves nothing for them.
   */
  private readonly failedTotals = this.staleReads.registerFailed({
    stands: () => this.totalsState() === 'unavailable',
    reopen: retried => {
      if (retried) this.recount = this.followTotals(() => this.periodTotals.retry());
      else void this.periodTotals.retry();
    },
  });

  /**
   * Runs a sweep the totals' own button asked for, and announces the line it
   * settles on. The button leaves as the sweep opens, so focus that stood in
   * the totals is read before then: it goes to the group that holds them for
   * as long as the sweep is out, and stays there once it settles, unless it
   * ends unavailable, which hands it to the *Retry* drawn then. Focus the
   * reader moved elsewhere meanwhile stays, and a press that held none in the
   * totals moves none. A superseded sweep, or a page left before it settles,
   * says and moves nothing.
   */
  private async followTotals(sweep: () => Promise<boolean>): Promise<void> {
    const held = holdsFocus(this.totalsGroup());
    if (held) focusWhenRendered(this.focus, TOTALS_GROUP, { onlyIfDropped: true });
    if (!(await sweep()) || this.destroyRef.destroyed) return;
    this.announcer.announce(this.totalsAnnouncementText(), 'polite', 'replace');
    if (!held) return;
    const failed = this.totalsState() === 'unavailable';
    focusWhenRendered(this.focus, failed ? [TOTALS_RETRY, TOTALS_GROUP] : TOTALS_GROUP, {
      onlyIfDropped: true,
      from: failed ? this.totalsGroup() : null,
    });
  }

  private totalsGroup(): HTMLElement | null {
    return this.focus.host.querySelector<HTMLElement>(TOTALS_GROUP);
  }

  /**
   * The client shutting down takes the totals' Retry away, and focus on it
   * goes to the *Reload page* in its place, or on a device, which draws none,
   * to the totals themselves, as a recount's does. Where focus stands is read
   * before the button goes: focus on anything else stays. One placement is
   * drawn at a time, so the button found is the one that held focus.
   */
  private focusInPlaceOfRetryTotals(): void {
    if (!holdsFocus(this.focus.host.querySelector(TOTALS_RETRY))) return;
    focusWhenRendered(this.focus, [TOTALS_RETRY, TOTALS_GROUP], { onlyIfDropped: true });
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

    if (kind === 'add') this.noteAccountHasRows();

    void this.periodTotals.refresh();

    if ((kind === 'add' || kind === 'update') && date && !this.windowSource.isInLoadedRange(date)) {
      await this.windowSource.jumpTo(date);
    } else {
      await this.windowSource.refresh();
    }

    if (kind !== 'delete') {
      this.windowSource.requestScrollTo(id);
    }

    if (kind === 'add') this.handFocusToAdded(id);
  }

  /**
   * An add is published while its form is still open, and the form gives
   * focus back as it closes: to the page heading after an `?action=add`
   * arrival, or to nothing once the empty state's button that opened it has
   * gone with the new row, which drops it to the document. So once the
   * refresh has drawn the row and every dialog has closed (afterAllClosed
   * answers at once when none is open), the list is asked to hand focus to
   * the new row, with the heading counted as dropped (TransactionListComponent.rowAdded).
   * A page gone by then takes the hand-off with it.
   */
  private handFocusToAdded(id: string): void {
    if (this.destroyRef.destroyed) return;
    this.dialog.afterAllClosed.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.list()?.rowAdded(id, this.host.nativeElement.querySelector('h1.page-title'));
    });
  }

  /**
   * Opens the transaction named by the tx query param (the import-history
   * shortcut) once the window it lands in is settled. getTransactionOnce
   * returns null for a deleted doc — an explicit tap earns an explicit toast,
   * unlike the silent-skip precedent for passive lists.
   *
   * The row may not be listed. A date the window does not hold is jumped to;
   * one it holds is refreshed first, since a row just saved is not in the
   * window until its refresh lands. If the row is still not listed, a filter
   * is set and the filters are what hide it (filtersHide), they are cleared
   * through the filters panel, one notice names the row they were cleared
   * for, and the landing runs again after the reset the panel's emission
   * causes (onFiltersChanged), told not to clear a second time. A row the
   * filters let through, or one missing with no filter set, is missing for
   * another reason, such as a day with more rows than the window holds, the
   * window's edge falling inside it: its date is jumped to, and nothing is
   * cleared or said. That jump is made with a filter set and with none, and
   * on the pass after a clear as on the first (#678); a date already jumped
   * to is not jumped to twice, unless that jump was replaced before it
   * landed, by a flipped date sort say, and the window that settled does not
   * hold the date: it is then jumped to once more. After that jump the row is looked for once
   * more, and the filters are cleared if it came in unlisted: a row that
   * answers the search by its typo pass alone is let through while the
   * window lacks it, and is left out once the jump brings it in beside a row
   * that answers exactly, the typo pass being read over the whole window
   * (filtersHide). Nothing is cleared, jumped to or said while
   * the refresh or the jump has failed (the window's loadError), since the
   * list then says nothing of the filters, nor for a row already listed.
   *
   * The notice says which it was. With dates alone set (onlyDatesSet, read
   * before the clear) it says all dates are shown: the panel opens on this
   * month, which no reader chose, and *filters cleared* would name a filter
   * they never set. With any other key set it says the filters were cleared.
   *
   * Neither notice here is raised while a delete waits on its Undo: its
   * sentence is announced instead (sayForView). The filters are still
   * cleared and the row still opened.
   *
   * A row the page hides, its own delete confirmed, counts as gone: a form
   * over it would edit a row being deleted. The reads above leave time to
   * confirm one after View was pressed, so it is looked for after the first
   * read and again before the form opens, and no filter is cleared for it.
   *
   * The window is never read while another read of it is out (#678). A save
   * refreshes the window as it lands, and View can be pressed inside that
   * refresh: read then, the window is the one from before the save, and the
   * landing's own refresh and the save's would cross, the later replacing
   * the earlier unanswered. So the landing waits for the window to settle
   * before its first look, and again after each read of its own (landed).
   * A transaction that is gone is said so before any of that.
   *
   * The pass after a clear opens nothing under a filter. The cleared set lets
   * the parked id go as that pass begins (onFiltersChanged), so a search the
   * reader commits while it still reads the window is applied with nothing
   * parked to stop on it: the pass looks once its last wait is over, and with
   * a filter set it scrolls to nothing and opens nothing, as a set that
   * reaches the page before the pass does (#678). The clear was already said.
   *
   * A page left while any of those reads was out does none of this: it clears
   * nothing, says nothing and opens nothing over the page the reader went to.
   * So every wait here ends in a look at whether the page still stands.
   *
   * A transaction form that is already open is left alone, since it has no
   * check for unsaved typing and a second form would stack on it: the row is
   * scrolled to and highlighted and nothing is opened. That holds for a View
   * pressed on this page and for one that arrives from another page with a
   * form still open, as a navigation closes no dialog.
   */
  private async openLinkedTransaction(id: string, filtersCleared = false): Promise<void> {
    const transaction = await this.transactionService.getTransactionOnce(id);
    if (this.destroyRef.destroyed) return;
    const sayGone = () => this.sayForView(this.translationService.t('import.linkedTransactionGone'));
    if (!transaction || this.hidden().has(id)) {
      sayGone();
      return;
    }
    await this.windowSource.settled();
    if (this.destroyRef.destroyed) return;
    const inRange = this.windowSource.isInLoadedRange(transaction.date);
    if (!inRange) {
      await this.landed(this.windowSource.jumpTo(transaction.date));
    } else if (!this.isListed(id)) {
      await this.landed(this.windowSource.refresh());
    }
    if (this.destroyRef.destroyed) return;
    const mayClear = !filtersCleared && !this.hidden().has(id);
    if (this.stillToFind(id)) {
      if (mayClear && this.clearedFiltersFor(transaction)) return;
      if (inRange || !this.windowSource.isInLoadedRange(transaction.date)) {
        await this.landed(this.windowSource.jumpTo(transaction.date));
        if (this.destroyRef.destroyed) return;
        if (mayClear && this.stillToFind(id) && this.clearedFiltersFor(transaction)) return;
      }
    }
    if (this.hidden().has(id)) {
      sayGone();
      return;
    }
    if (filtersCleared && this.hasFilterSet()) return;
    this.windowSource.requestScrollTo(id);
    if (this.transactionFormIsOpen()) return;
    this.handFocusToOpened(id, this.openEditDialog(transaction));
  }

  /**
   * A form View opened gives focus back, as it closes, to a notice that has
   * left, which drops it to the document, or to the heading the arrival from
   * another page focused. So once it has closed, saved or not, the list is
   * asked to hand focus to the row it was opened for, or to the heading where
   * the row is not listed (TransactionListComponent.rowOpened). A save
   * refreshes the window as it lands and can move the row, which would drop
   * focus again, so the hand-off waits for the window to settle.
   */
  private handFocusToOpened(id: string, form: MatDialogRef<TransactionFormComponent>): void {
    form.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(async () => {
      await this.windowSource.settled();
      if (this.destroyRef.destroyed) return;
      this.list()?.rowOpened(id, this.host.nativeElement.querySelector<HTMLElement>('h1.page-title'));
    });
  }

  /**
   * Whether View has yet to find its row and may still look: the window does
   * not list it, the page does not hide it as a row being deleted, and the
   * last read did not fail, since the list then shows that error and a
   * second read would take it down.
   */
  private stillToFind(id: string): boolean {
    return !this.isListed(id) && !this.hidden().has(id) && !this.windowSource.loadError();
  }

  /**
   * Clears the filters for a row they hide and says so, parking the row for
   * the reset the cleared set causes (onFiltersChanged). False, with nothing
   * done, when no filter is set or the filters let the row through.
   */
  private clearedFiltersFor(transaction: Transaction): boolean {
    if (!this.hasFilterSet() || !this.filtersHide(transaction)) return false;
    const t = (key: string, params?: Record<string, string | number>) => this.translationService.t(key, params);
    const datesAlone = onlyDatesSet(this.currentFilters());
    this.pendingOpenTxId = transaction.id;
    this.pendingOpenClearedFilters = true;
    this.applyExternalFilters({});
    this.pendingOpenClear = this.externalFilters();
    const description = quotedTransactionName(transaction.description, t);
    this.sayForView(
      datesAlone
        ? t('transactions.datesWidenedToShow', { description })
        : t('transactions.filtersClearedToShow', { description })
    );
    return true;
  }

  /**
   * Waits for a read of the window View asked for, and then for the window
   * to settle: a newer read, a save's refresh or a changed sort, replaces
   * this one unanswered, and the rows to decide on are the ones it draws.
   */
  private async landed(read: Promise<void>): Promise<void> {
    await read;
    await this.windowSource.settled();
  }

  /**
   * Says what View did: in a notice, or, while a delete waits on its Undo
   * (deleteAwaitsUndo), to the live region alone, since a notice that takes
   * the Undo notice's place makes that delete real. It is announced as an
   * event, which no later count drops.
   */
  private sayForView(text: string): void {
    if (!this.deleteAwaitsUndo()) {
      this.notifications.info(text);
      return;
    }
    this.announcer.announce(text);
  }

  /**
   * Says that a read View needed has failed, unless the page has been left: in
   * an error notice, or, while a delete waits on its Undo (deleteAwaitsUndo),
   * to the live region alone, for the reason sayForView does, and assertively,
   * as an error notice is announced.
   */
  private sayViewFailed(): void {
    if (this.destroyRef.destroyed) return;
    const text = this.translationService.t('transactions.viewFailed');
    if (this.deleteAwaitsUndo()) {
      this.announcer.announce(text, 'assertive');
      return;
    }
    this.notifications.error(text, {
      durationMs: NOTIFICATION_DURATION_MS.error + (countSentences(text) - 1) * NOTICE_MS_PER_EXTRA_SENTENCE,
    });
  }

  /** Whether the window lists the row, the filters the client applies counted. */
  private isListed(id: string): boolean {
    return this.windowSource.visibleWindow().some(row => row.id === id);
  }

  /**
   * Whether a delete this page confirmed has yet to end: its Undo notice is
   * up, or its window has run out and the delete is on its way. Read from
   * the rows the page hides, which hold a row from its confirmation until
   * its delete is carried out, undone or failed.
   */
  private deleteAwaitsUndo(): boolean {
    for (const { settledAt } of this.hidden().values()) {
      if (settledAt === null) return true;
    }
    return false;
  }

  /**
   * Whether the filters in force keep an unlisted row out of the list, read
   * from the row with the query's own clauses (`matchesTransactionWhere`)
   * and the window's own client filters (`applyClientTransactionFilters`).
   * A row the window holds and does not list is hidden by the client's
   * filters whatever it would answer alone, since the search's typo pass is
   * read over the whole window.
   */
  private filtersHide(transaction: Transaction): boolean {
    const filters = this.currentFilters();
    if (!matchesTransactionWhere(transaction, filters)) return true;
    if (this.windowSource.window().some(row => row.id === transaction.id)) return true;
    const categoryNames = new Map(
      this.categories().map(category => [category.id, this.translationService.t(category.name)])
    );
    return applyClientTransactionFilters([transaction], filters, { categoryNames }).length === 0;
  }

  /**
   * Whether the filters panel last sent any filter: a key with nothing in
   * it (an emptied amount box, an empty tag list or search) is none.
   */
  private hasFilterSet(): boolean {
    return Object.values(this.currentFilters()).some(
      value => value != null && value !== '' && !(Array.isArray(value) && value.length === 0)
    );
  }

  /**
   * Whether a transaction form is open and staying: one that is closing, or
   * a dialog of another kind, does not count.
   */
  private transactionFormIsOpen(): boolean {
    return this.dialog.openDialogs.some(
      ref => ref.componentInstance instanceof TransactionFormComponent && ref.getState() === MatDialogState.OPEN
    );
  }

  private scrollToTop(): void {
    document.querySelector('.main-container')?.scrollTo({ top: 0 });
  }

  openAddDialog(): void {
    this.quickAdd.openAddTransaction();
  }

  openEditDialog(transaction: Transaction): MatDialogRef<TransactionFormComponent> {
    return this.dialog.open(TransactionFormComponent, {
      ...dialogSize('form'),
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
   * `hidden`); the lastMutation effect refreshes the window, and the server
   * is asked again whether the account still holds a row. A delete that
   * fails brings the row back, which PendingDeleteService names in the error
   * notice, and the list, which hands focus on as a row leaves, is told it
   * is back.
   *
   * An Undo that came too late, over a row the kept deletes' finish had
   * deleted, leaves the row as gone as a delete carried out. The count
   * published by then may already lack the row, and no mutation follows to
   * start another, so the window is refreshed here: its count read, started
   * after the row left the server, is the one that lets the hidden row go
   * (`hiddenCounted`), where the header would have stayed one too low. The
   * list is told, to hand on the focus the Undo notice drops as it leaves.
   *
   * A window that ended over such a row, with no Undo pressed
   * ('deleted-before'), is the same case with nothing to say: the page sent
   * no delete, so no mutation follows, and the window is refreshed for the
   * same count read. No notice is opened and the list is told nothing, the
   * Undo notice having left on its own.
   *
   * A delete a client that has shut down refused ('kept') leaves the row
   * hidden: the device makes the delete at the start after the reload, which
   * PendingDeleteService says, and no read on this page can answer until then.
   */
  async onDeleteTransaction(
    transaction: Transaction,
    list: Pick<TransactionListComponent, 'deleteFailed' | 'deleteUndone' | 'deleteTooLate'>
  ): Promise<void> {
    this.hide(transaction);
    const outcome = await this.pendingDelete.defer(transaction);
    if (outcome === 'deleted' || outcome === 'deleted-before' || outcome === 'too-late') {
      this.markDeleted(transaction.id);
      if (this.destroyRef.destroyed) return;
      void this.readEarliest();
      if (outcome !== 'deleted') void this.windowSource.refresh();
      if (outcome === 'too-late') list.deleteTooLate(transaction.id);
      return;
    }

    if (outcome === 'kept') return;

    this.unhide(transaction.id);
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
