import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild
} from '@angular/core';

import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { MatTableModule } from '@angular/material/table';
import { MatSort, MatSortModule, Sort } from '@angular/material/sort';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatCheckboxChange, MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import {
  Transaction,
  Category,
  MAX_BULK_SHARE,
  receiptImageCount,
  baseCurrencyOf,
  normalizeShares,
  sharedChipLabel,
  sharedHouseholdNames,
  signedAmountText
} from '../../../models';
import {
  TransactionWindowService,
  WindowSortDirection
} from '../../../core/services/transaction-window.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { ClientGoneService } from '../../../core/services/client-gone.service';
import { FailedRead, StaleReadsService } from '../../../core/services/stale-reads.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { CategoryHelperService } from '../../../core/services/category-helper.service';
import { TranslationService } from '../../../core/services/translation.service';
import { joinSentences, sentenceLead } from '../../../core/utils/import-review.utils';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { TransactionRowComponent } from '../../../shared/components/transaction-row/transaction-row.component';
import { CategoryChipComponent } from '../../../shared/components/category-chip/category-chip.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { NoteDialogComponent, NoteDialogData } from '../note-dialog/note-dialog.component';
import { ShareDialogComponent, ShareDialogData } from '../sharing/share-dialog.component';
import { BulkShareKind, RowSharingService, ShareOutcome } from '../../../core/services/row-sharing.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { PwaService } from '../../../core/services/pwa.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  holdsFocus,
  pageHeadingOf,
} from '../../../shared/utils/focus-when-rendered';
import { topOpenDialog } from '../../../shared/utils/open-dialog';
import { scrollerOf } from '../../../shared/utils/scroller-of';
import { ShareTarget, landedKinds, shareChange } from '../../../core/utils/share-change.utils';
import { isUntitled, quotedTransactionName, transactionDisplayName } from '../../../core/utils/transaction-display.utils';
import { uniqueElementId } from '../../../core/utils/element-id.utils';
import { openReceiptViewer } from '../receipt-viewer/receipt-viewer-dialog.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { LocationLabelPipe } from '../../../shared/pipes/location-label.pipe';
import { AmountDisplayComponent } from '../../../shared/components/amount-display/amount-display.component';
import { FitTextDirective } from '../../../shared/directives/fit-text.directive';
import { dialogSize } from '../../../core/config/dialog.config';

/**
 * How far outside the scroll container an edge may be and still trigger a
 * prefetch (matches the IntersectionObserver rootMargin).
 */
const PREFETCH_MARGIN_PX = 600;
/**
 * Pages one run of the fetch loop reads at most. With no search, tag or amount
 * it bounds a single run and nothing else: every page schedules another check,
 * and scrolling reads on. Under one of those the window counts the pages of
 * the whole search, whatever run read them, and says when to stop (`mayRead`).
 */
const MAX_AUTO_FETCHES = 10;
const HIGHLIGHT_MS = 2000;
/**
 * How long after a scroll to a row began the list still asks for it again when an anchor's write
 * ends it: longer than a glide and the page fetch that glide sets off, on a slow connection too.
 */
const LANDING_HOLD_MS = 10000;
/** What the reader does to the paging root that takes the list off a row it was scrolling to. */
const LANDING_ENDS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
const TABLE_COLUMNS = ['date', 'category', 'description', 'amount', 'actions'];

/** Where focus lands on the line that says how far a search read: its button, or the sentence that stands without one. */
const REACH_LANDINGS = ['.search-more', '.search-reach-text[tabindex]'];

/**
 * An edge row's Retry being followed: the edge whose page it loads again, and the row beside that
 * edge, which focus was handed to; no row when none was listed. `window` is the window's rows as
 * Retry was pressed: a page that lands publishes a new array, even one that adds no row.
 */
interface EdgeRetry {
  readonly edge: 'prev' | 'next';
  readonly beside?: string;
  readonly window: readonly Transaction[];
}

/** Where a row stands in the list: its index, and the ids of the rows right after and right before it. */
interface RowPlace {
  index: number;
  after?: string;
  before?: string;
}

/** Row `id`'s place in `rows`, or null when it is not listed. */
function placeOf(id: string, rows: readonly Transaction[]): RowPlace | null {
  const index = rows.findIndex(row => row.id === id);
  return index < 0 ? null : { index, after: rows[index + 1]?.id, before: rows[index - 1]?.id };
}

/**
 * The transactions page's list: a sliding window of rows, shown as a table at desktop widths and as
 * the shared transaction rows below them.
 *
 * Its host turns the browser's own scroll anchoring off (`overflow-anchor: none`): `runAnchored`
 * corrects `scrollTop` itself when rows are prepended or trimmed, and the browser's correction on top
 * of it would shift the rows twice.
 *
 * In the select bar's head the count's basis is its content's width rather than zero, so Done drops
 * to a line of its own before either is squeezed.
 *
 * The phone row's menu trigger is sized in this component's stylesheet, not in the row's: projected
 * content carries this component's encapsulation attribute, so the row's own rules cannot reach it.
 */
@Component({
  selector: 'app-transaction-list',
  standalone: true,
  imports: [
    AmountDisplayComponent,
    CategoryChipComponent,
    TransactionRowComponent,
    FitTextDirective,
    MatTableModule,
    MatSortModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatProgressSpinnerModule,
    MatProgressBarModule,
    MatCheckboxModule,
    MatTooltipModule,
    EmptyStateComponent,
    TranslatePipe,
    LocationLabelPipe
  ],
  templateUrl: './transaction-list.component.html',
  styleUrl: './transaction-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
  },
})
export class TransactionListComponent {
  /** Modern Angular 21: signal-based inputs/outputs */
  transactions = input<Transaction[]>([]);
  categories = input<Map<string, Category>>(new Map());
  /**
   * Whether the account holds any transaction at all, whatever the filters show. False words the
   * empty state as an account with none yet; true, the default until the page has an answer, keeps
   * the adjust-filters words, the default month being a filter too.
   */
  accountHasRows = input(true);
  dateSortDirection = input<WindowSortDirection>('desc');
  edit = output<Transaction>();
  delete = output<Transaction>();
  dateSortChange = output<WindowSortDirection>();
  /**
   * *Reload page* was pressed on a failed row, which stands in *Retry*'s
   * place once the client has shut down (#638). The page reloads, by the
   * same handler as its own totals' reload, so the two are one action.
   */
  reloadPage = output<void>();

  readonly windowSource = inject(TransactionWindowService);
  /**
   * Whether the Firestore client has shut down, and whether a reload can
   * help then (#638): each failed row offers one in place of a retry
   * (reloadPage), and in the native app, with no page to reload, says to
   * open the app again.
   */
  readonly client = inject(ClientGoneService);
  private staleReads = inject(StaleReadsService);
  private breakpointObserver = inject(BreakpointObserver);
  private host = inject(ElementRef) as ElementRef<HTMLElement>;
  private injector = inject(Injector);
  private destroyRef = inject(DestroyRef);
  private currencyService = inject(CurrencyService);
  private authService = inject(AuthService);
  private dateFormatService = inject(DateFormatService);
  private categoryHelperService = inject(CategoryHelperService);
  private translationService = inject(TranslationService);
  private localeFormat = inject(LocaleFormatService);
  private dialog = inject(MatDialog);
  private quickAdd = inject(QuickAddService);
  private rowSharing = inject(RowSharingService);
  private pwa = inject(PwaService);
  private announcer = inject(AnnouncerService);
  private analytics = inject(AnalyticsService);

  /**
   * Where focus goes once a confirmed delete's row has left the list and
   * taken the control that held focus with it (focusWhenRendered).
   */
  private readonly focus: FocusContext = {
    host: this.host.nativeElement,
    injector: this.injector,
    destroyRef: this.destroyRef,
  };

  /**
   * The row of a confirmed delete, from the confirm until focus has been
   * handed on past it to a row or the empty state: its id, its place in the
   * list and the rows on either side of it, kept up to date while rows load
   * or go around it.
   */
  private readonly deletedRow = signal<({ readonly id: string } & RowPlace) | null>(null);

  /**
   * The row focus was last handed on past, with the place it left from, for
   * an Undo over it that comes too late to bring it back (deleteTooLate).
   */
  private lastLeft: ({ readonly id: string } & RowPlace) | null = null;

  /**
   * The window's resetSeq as the list's own Retry, shown in place of every
   * row, was pressed, until the load it started has landed or failed; null
   * otherwise. That Retry leaves as the load starts and takes focus with it.
   * A load that lands with no row, no empty state and no failure is still
   * filling past a search, tag or amount, and it stays set through that
   * fill, until a row, the empty state or a failed page shows.
   */
  private readonly retriedAt = signal<number | null>(null);

  /**
   * The Retry pressed in the edge row above or below the rows while it held
   * focus, until the page it asked for has landed or failed again; null
   * otherwise. A page the list starts by itself once the retried one has
   * landed is not followed, though it starts before the list is drawn again.
   * With no row listed it stays set, as retriedAt does, while the
   * list fills past a search, tag or amount.
   */
  private readonly edgeRetried = signal<EdgeRetry | null>(null);

  /**
   * The id of the sentence that says the list's load failed, unique to this
   * instance: the Retry or Reload page beside it is described by it. An edge
   * row's button says the sentence in its own words and needs no description.
   */
  protected readonly initialErrorId = uniqueElementId('transaction-list-error');

  /** The id of the sentence that says how far a search read, which the button beside it is described by. */
  protected readonly reachId = uniqueElementId('transaction-list-reach');

  /**
   * The failed row's sentence as it stands before the one that says to open
   * the app again, with the stop the catalog puts between two sentences
   * (sentenceLead): the alert on a gone client in the native app holds both.
   */
  protected readonly loadErrorBeforeReopen = computed(() => {
    const t = (key: string, params?: Record<string, string | number>): string => this.translationService.t(key, params);
    return sentenceLead(t, t('transactions.loadMoreError'), t('common.reopenApp'));
  });

  /** The account's live households, which the row menus offer to share into. */
  readonly shareTargets = toSignal(this.rowSharing.targets(), { initialValue: [] });

  /** Id to name, for the rows' share chips. */
  readonly householdNames = computed(
    () => new Map(this.shareTargets().map(target => [target.householdId, target.name]))
  );

  readonly maxBulkShare = MAX_BULK_SHARE;

  /** True while the reader is choosing rows; see `inSelectMode`. */
  private readonly selecting = signal(false);

  /**
   * The mode as the page shows it: on only while the account belongs to a
   * household, so leaving the last one ends it wherever that happened.
   */
  readonly inSelectMode = computed(() => this.selecting() && this.shareTargets().length > 0);

  /**
   * Kept after the mode is left over a list with no rows, so the toggle, and
   * the focus on it, stay; let go once the list has rows again, or loses
   * them after that.
   */
  private readonly keepBar = linkedSignal({
    source: () => this.sortedTransactions().length > 0,
    computation: () => false,
  });

  /** Offered with a household to share into and a row to choose, or while on, so it can always be left. */
  readonly showSelectBar = computed(
    () => this.shareTargets().length > 0 &&
      (this.inSelectMode() || this.sortedTransactions().length > 0 || this.keepBar())
  );

  /**
   * The chosen rows' ids in the order they were chosen. Ids rather than
   * rows: a chosen row may leave the loaded window as it scrolls, and is
   * still chosen.
   */
  private readonly selection = signal<readonly string[]>([]);
  private readonly selectedIds = computed(() => new Set(this.selection()));
  readonly selectedCount = computed(() => this.selection().length);

  /**
   * Moves each time the mode is entered or left. A run clears the rows it
   * applied only from the selection it was started from, never from one
   * made after the mode was left and entered again.
   */
  private selectSession = 0;

  /** How many rows the last choice left out for the cap; 0 hides the note. */
  readonly cappedCount = signal(0);

  /** A share or unshare of the chosen rows is running. */
  readonly bulkRunning = signal(false);

  /** How far it has got, 0 to 100. */
  readonly bulkProgress = signal(0);

  /** Share with… and Stop sharing wait for a row, and for a run to finish. */
  readonly bulkHeld = computed(() => this.selectedCount() === 0 || this.bulkRunning());

  /**
   * `read`, because the toggle is a MatButton host, whose reference is the
   * component rather than the element.
   */
  private selectToggle = viewChild('selectToggle', { read: ElementRef<HTMLElement> });

  readonly displayedColumns = computed(() => this.inSelectMode() ? ['select', ...TABLE_COLUMNS] : TABLE_COLUMNS);

  /**
   * Templates cannot call module functions, so the model helper is exposed
   * through the component.
   */
  receiptCount(transaction: Transaction): number {
    return receiptImageCount(transaction);
  }

  /** At most three tag chips in the description cell; the rest fold into "+N". */
  visibleTags(transaction: Transaction): string[] {
    return transaction.tags?.slice(0, 3) ?? [];
  }

  overflowTagCount(transaction: Transaction): number {
    return Math.max(0, (transaction.tags?.length ?? 0) - 3);
  }

  /**
   * Maps link for the location — only when coordinates exist. A name-only
   * location stays plain text: linking a typed name would send a typo to a
   * confidently wrong destination.
   */
  mapsUrl(transaction: Transaction): string | null {
    const location = transaction.location;
    if (location?.lat === undefined || location?.lng === undefined) return null;
    return `https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lng}`;
  }

  /**
   * Only one of the two views is instantiated; previously both were rendered
   * and the inactive one merely hidden with CSS, doubling the DOM.
   */
  isDesktopTable = toSignal(
    this.breakpointObserver.observe('(min-width: 768px)').pipe(map(result => result.matches)),
    { initialValue: false }
  );

  /**
   * The whole filtered result set is loaded; client-side column sorts are only
   * honest in this state.
   */
  fullyLoaded = computed(
    () => this.windowSource.reachedStart() && this.windowSource.reachedEnd()
  );

  showEmptyState = computed(
    () =>
      this.transactions().length === 0 &&
      this.fullyLoaded() &&
      !this.windowSource.isFetching() &&
      this.windowSource.loadError() === null
  );

  /**
   * How far a search that has stopped with rows unread has read, for the line
   * at the list's foot; null for no line. A failed page's row takes its place.
   * Never beside the empty state: the window has no reach to tell once every
   * row is read, and the empty state waits for just that.
   */
  protected readonly searchReach = computed(() =>
    this.windowSource.loadError() === null ? this.windowSource.searchReach() : null
  );

  /**
   * Whether the search has read back from the newest row, so that what it has
   * left is older. Read oldest first, or round a jump, it has not, and the
   * line names both ends and offers more rather than older.
   */
  protected readonly readsBack = computed(() => {
    const reach = this.searchReach();
    return !!reach && reach.fromStart && reach.first.toMillis() >= reach.last.toMillis();
  });

  protected readonly reachText = computed(() => {
    const reach = this.searchReach();
    if (!reach) return '';
    const t = (key: string, params?: Record<string, string | number>): string => this.translationService.t(key, params);
    const read = this.readsBack()
      ? t('transactions.searchedBackTo', { date: this.dateFormatService.formatDate(reach.last) })
      : t('transactions.searchedRange', { range: this.dateFormatService.formatRange(reach.first, reach.last) });
    return reach.full ? joinSentences(t, read, t('transactions.searchLimit')) : read;
  });

  /** The pages one press of the line's button asked for are being read. */
  protected readonly searchingOn = signal(false);

  /**
   * Whether the line's button is held: while the pages its press asked for
   * are read, and while any other read of the window is out: a page an edge's
   * Retry opened, a refresh or a jump. The window reads one thing at a time,
   * so a press then would open nothing and be answered at once with the reach
   * as it stood.
   */
  protected readonly searchHeld = computed(() => this.searchingOn() || this.windowSource.isReading());

  /** The rows listed as that button was last pressed, by id, so the first one it found can be told. */
  private listedAtPress: ReadonlySet<string> | null = null;

  /** The reach line's words as last announced; null while there is no line to tell. */
  private toldReach: string | null = null;

  /** Whether the list has said all it has to say with no row in it. */
  private readonly saidWithNoRow = computed(() => this.showEmptyState() || this.searchReach() !== null);

  highlightedId = signal<string | null>(null);

  private topSentinel = viewChild<ElementRef<HTMLElement>>('topSentinel');
  private bottomSentinel = viewChild<ElementRef<HTMLElement>>('bottomSentinel');

  private scrollParent: HTMLElement | null = null;
  private fetching = false;
  /** The loop's latest run (maybeFetch), which a press of the reach line's button waits on. */
  private run: Promise<void> = Promise.resolve();
  private fetchCheckScheduled = false;

  /**
   * The row a scroll is out to and the root it scrolls, from scrollToTarget until the reader moves
   * that root themselves, another row is named, or LANDING_HOLD_MS has gone by. No event gives a
   * glide's end where it is cut short, so the list does not try to know it: an anchor's write inside
   * the hold asks for the scroll again (resumeLanding), which moves nothing once the row stands in
   * the middle.
   */
  private landing: { id: string; root: HTMLElement; until: number } | null = null;

  private readonly letGoOfLanding = (): void => {
    const landing = this.landing;
    if (!landing) return;
    this.landing = null;
    for (const type of LANDING_ENDS) landing.root.removeEventListener(type, this.letGoOfLanding);
  };

  /**
   * Sort state: 'date' delegates to the server-ordered window (pass-through);
   * amount/description sort the loaded rows client-side and are enabled only
   * when the window holds the complete result set.
   */
  protected sortActive = signal<string>('date');
  private sorter = viewChild(MatSort);
  private clientSortDirection = signal<'asc' | 'desc'>('desc');

  /**
   * The direction the table's headers are told: the page's for the date
   * order, the list's own for a column it sorts itself. The table is built
   * again whenever the list empties, fails its first load or crosses 768px,
   * and a table told a fixed "date, descending" then read that over rows in
   * another order, with a first Date press that asked for the order already
   * shown.
   */
  protected sortDirection = computed<'asc' | 'desc'>(() =>
    this.sortActive() === 'date' ? this.dateSortDirection() : this.clientSortDirection()
  );

  sortedTransactions = computed(() => {
    const transactions = this.transactions();
    const active = this.sortActive();
    if (active === 'date') return transactions;

    const dir = this.clientSortDirection() === 'asc' ? 1 : -1;
    return [...transactions].sort((a, b) => {
      switch (active) {
        case 'amount':
          return (a.amount - b.amount) * dir;
        case 'description':
          return this.localeFormat.compare(a.description, b.description) * dir;
        default:
          return 0;
      }
    });
  });

  trackById = (_: number, transaction: Transaction): string => transaction.id;

  constructor() {
    afterNextRender(() => this.setupEdgeObserver());
    this.destroyRef.onDestroy(this.letGoOfLanding);

    const sharedAt = this.rowSharing.revision();
    effect(() => {
      if (this.rowSharing.revision() === sharedAt) return;
      untracked(() => void this.windowSource.refresh());
    });

    effect(() => {
      this.windowSource.window();
      this.windowSource.reachedStart();
      this.windowSource.reachedEnd();
      untracked(() => this.scheduleFetchCheck());
    });

    effect(() => {
      const target = this.windowSource.scrollTarget();
      if (!target) return;
      untracked(() => this.scrollToTarget(target.id));
    });

    effect(() => {
      if (this.windowSource.loadError() === 'initial') untracked(() => this.focusRetryInPlaceOfRows());
    });

    effect(() => {
      if (this.client.gone()) untracked(() => this.focusInPlaceOfRetry());
    });

    effect(() => {
      const reach = this.searchReach();
      if (!reach || reach.full) untracked(() => this.focusInPlaceOfSearchMore());
    });

    effect(() => {
      const pressedAt = this.retriedAt();
      if (pressedAt === null) return;
      const failed = this.windowSource.loadError();
      if (this.windowSource.resetSeq() === pressedAt && failed === null) return;
      if (failed === null && this.sortedTransactions().length === 0 && !this.saidWithNoRow()) return;
      untracked(() => {
        this.retriedAt.set(null);
        const held = this.hold;
        this.hold = null;
        this.focusAfterRetry(held);
      });
    });

    effect(() => {
      const retried = this.edgeRetried();
      if (!retried) return;
      const failed = this.windowSource.loadError();
      const landed = this.windowSource.window() !== retried.window;
      if (failed === null) {
        const waiting = retried.beside === undefined
          ? this.sortedTransactions().length === 0 && !this.saidWithNoRow()
          : !landed && this.windowSource.fetchingEdge() !== null;
        if (waiting) return;
      }
      untracked(() => {
        this.edgeRetried.set(null);
        if (retried.beside === undefined) this.focusAfterRetry();
        else if (!landed && failed === retried.edge) this.focusEdgeRetryAgain(retried.beside);
      });
    });

    effect(() => {
      const deleted = this.deletedRow();
      if (!deleted) return;
      const rows = this.sortedTransactions();
      const place = placeOf(deleted.id, rows);
      if (place) {
        Object.assign(deleted, place);
        return;
      }
      const failed = this.windowSource.loadError();
      if (rows.length === 0 && !this.saidWithNoRow() && failed === null) return;
      const atRetry = failed === 'initial' || (failed !== null && rows.length === 0);
      untracked(() => {
        if (!atRetry) this.deletedRow.set(null);
        this.lastLeft = deleted;
        this.focusAfterDelete(deleted, rows);
      });
    });
  }

  /**
   * A column's third press clears its sort, and the rows go back to date
   * order, newest first. The table is told so as well, so that the Date
   * header says descending again: left to itself it kept the cleared column
   * as its active one and every header read none over rows in date order.
   * Telling it raises this handler again with the date sort, which asks the
   * page for that order. The Date header itself never clears
   * (`disableClear`): its first press from descending would have said none
   * over rows still newest first.
   */
  onSortChange(sort: Sort): void {
    const sorter = this.sorter();
    if (!sort.direction && sorter) {
      sorter.sort({ id: 'date', start: 'desc', disableClear: true });
      return;
    }
    if (!sort.direction || sort.active === 'date') {
      this.sortActive.set('date');
      this.dateSortChange.emit((sort.direction || 'desc') as WindowSortDirection);
      return;
    }
    this.sortActive.set(sort.active);
    this.clientSortDirection.set(sort.direction as 'asc' | 'desc');
  }

  /**
   * Retry, above the rows, below them or in place of them. The list's own,
   * in place of every row, is followed until its load lands or fails
   * (retriedAt). One above or below the rows that held focus hands it to the
   * row beside it as it leaves (focusBesideEdge) and is followed until its
   * page lands or fails (edgeRetried); a press that opened no fetch has no
   * page to follow. While a delete is being followed neither is, since its
   * hand-off already waits through that load.
   *
   * Every other read that stopped is opened with it
   * (StaleReadsService.reopenStopped), the page's totals among them, and
   * none of those moves focus.
   */
  onRetry(): void {
    const failed = this.windowSource.loadError();
    const following = this.deletedRow() !== null;
    const held = this.edgeRetryHeldFocus();
    const window = this.windowSource.window();
    if (failed === 'initial' && !following) {
      this.holdFocusOnPageHeading();
      this.retriedAt.set(this.windowSource.resetSeq());
    }
    this.staleReads.reopenStopped(this.failedPage);
    if ((failed !== 'prev' && failed !== 'next') || following || !held) return;
    const beside = this.sortedTransactions().at(failed === 'prev' ? 0 : -1)?.id;
    this.focusBesideEdge(beside);
    if (this.windowSource.fetchingEdge() !== null) this.edgeRetried.set({ edge: failed, beside, window });
  }

  /**
   * The page of the window that failed, as the list's Retry opens it again:
   * the first or one at an edge. The Transactions page registers the first
   * for every other control (StaleReadsService.registerFailed), so this one
   * is not registered: the window drops its failure as it starts to load, and
   * the page's registration no longer stands by its turn.
   */
  private readonly failedPage: FailedRead = {
    stands: () => this.windowSource.loadError() !== null,
    reopen: () => void this.windowSource.retry(),
  };

  /**
   * The hold the list's own Retry made (holdFocusWhenRendered), for the
   * landing after the load to end: it knows whether focus on the heading is
   * still the hold's or the reader's own, and where the press was made. Null
   * when that Retry was not pressed, or the list is drawn outside a page,
   * and again once that landing is queued.
   */
  private hold: FocusHold | null = null;

  /**
   * The list's own Retry leaves as its load starts and takes focus with it,
   * so focus stands meanwhile on the heading of the page the list is drawn
   * in, the list having none of its own, and focusAfterRetry hands it on
   * once the load lands. Asked for before the load is: a load that lands at
   * once queues both landings for one render, and they run in the order they
   * were queued. The page is not scrolled to its heading, and focus the
   * reader holds anywhere else stays there. An edge row's Retry keeps the
   * row beside it instead (focusBesideEdge).
   */
  private holdFocusOnPageHeading(): void {
    const heading = pageHeadingOf(this.host.nativeElement);
    this.hold?.release();
    this.hold = heading && holdFocusWhenRendered(this.focus, heading);
  }

  /** Whether focus is on the button of the edge row above or below the rows. */
  private edgeRetryHeldFocus(): boolean {
    const host = this.host.nativeElement;
    const active = host.ownerDocument.activeElement;
    return host.contains(active) && !!active?.closest('.edge-row:not(.initial-error) button');
  }

  /**
   * An edge row's Retry leaves as its page starts to load and takes focus
   * with it, so focus stands on the row beside that edge meanwhile: the
   * first row for the edge above, the last for the edge below. With no row
   * listed, the landings are those of the list's own Retry.
   */
  private focusBesideEdge(beside: string | undefined): void {
    if (beside === undefined) {
      this.focusAfterRetry();
      return;
    }
    focusWhenRendered(this.focus, this.landingsOf(beside), { onlyIfDropped: true });
  }

  /**
   * The page an edge row's Retry asked for failed again: focus goes back to
   * that Retry, off the row it was handed to while the page was out or from
   * the document. Focus the reader has put anywhere else stays there. The
   * row's landings are tried one by one, in the order focus was handed to
   * them: on a desktop a row being chosen holds its checkbox ahead of its menu
   * button, and one selector for both would find the checkbox.
   */
  private focusEdgeRetryAgain(beside: string): void {
    const host = this.host.nativeElement;
    const from = this.landingsOf(beside).map(landing => host.querySelector(landing)).find(found => found !== null);
    focusWhenRendered(this.focus, '.edge-row:not(.initial-error) .load-failed-landing', { onlyIfDropped: true, from });
  }

  /**
   * Once the load the list's own Retry started has landed, focus, held on
   * the page's heading meanwhile (`held`) or dropped as that Retry left, goes
   * to the first row's menu button, or its checkbox
   * while rows are being chosen; with no row, to the empty state's button;
   * and to the Retry again if the load failed again. A load still filling
   * past a search, tag or amount is waited for (retriedAt) until its first
   * row or its empty state shows; a page that fails during that fill hands
   * focus to that page's Retry. Focus the reader has put anywhere else stays
   * there, the heading included where they went to it themselves or came
   * back to it. A landing out of view is focused where it stands while the
   * place the Retry was pressed from is still in view.
   */
  private focusAfterRetry(held: FocusHold | null = null): void {
    const first = this.sortedTransactions()[0]?.id;
    focusWhenRendered(
      this.focus,
      [...this.landingsOf(first), 'app-empty-state button', ...REACH_LANDINGS, '.initial-error .load-failed-landing', '.edge-row .load-failed-landing'],
      { onlyIfDropped: true, held }
    );
  }

  /**
   * The empty-state CTA (shown both for a genuinely empty list and for
   * filters that match nothing) opens the same quick-add seam as the bottom
   * nav and the page's own add button.
   */
  onAddFromEmptyState(): void {
    this.quickAdd.openAddTransaction();
  }

  /** Helper methods - these are called from template, so they're fine as methods */
  getCategoryName(categoryId: string): string {
    return this.categoryHelperService.getCategoryName(categoryId, this.categories());
  }

  getCategoryIcon(categoryId: string): string {
    return this.categoryHelperService.getCategoryIcon(categoryId, this.categories());
  }

  getCategoryColor(categoryId: string): string {
    return this.categoryHelperService.getCategoryColor(categoryId, this.categories());
  }

  formatAmount(amount: number, currency: string): string {
    return this.currencyService.formatCurrency(amount, currency);
  }

  /**
   * Secondary line for foreign-currency rows: what the row counts as in the
   * user's base currency (write-time snapshot; live conversion for legacy
   * rows). Null for rows already in the base currency.
   */
  convertedAmount(transaction: Transaction): string | null {
    const baseCurrency = baseCurrencyOf(this.authService.currentUser());
    if (transaction.currency === baseCurrency) return null;
    const inBase = this.currencyService.amountInBase(transaction, baseCurrency);
    return `≈ ${this.currencyService.formatCurrency(inBase, baseCurrency)}`;
  }

  formatDate(date: Date | Timestamp): string {
    return this.dateFormatService.formatDate(date);
  }

  formatRelativeDate(date: Date | Timestamp): string {
    return this.dateFormatService.formatRelativeDate(date);
  }

  /**
   * Open the note at full length.
   *
   * One handler behind three doors — the icon in the description cell, the
   * desktop actions menu and the phone's trailing menu — because the note is
   * the same note from all three and only the tooltip was ever desktop-only.
   */
  openNote(transaction: Transaction): void {
    this.dialog.open(NoteDialogComponent, {
      data: {
        note: transaction.note ?? '',
        description: transaction.description,
      } as NoteDialogData,
    });
  }

  /**
   * Open the receipt viewer for one transaction.
   *
   * One handler behind three doors — the icon in the description cell, the
   * desktop actions menu and the phone's trailing menu — same as `openNote`.
   * `slot` is only ever passed by a caller that already knows which image it
   * means; the icon and both menus mean "the transaction", not one image.
   */
  openReceipt(transaction: Transaction, slot?: number): void {
    openReceiptViewer(this.dialog, { transaction, slot });
  }

  /** The live households a row is shared with, by name; null for a private row. */
  sharedNames(transaction: Transaction): string[] | null {
    return sharedHouseholdNames(transaction.sharedWith, this.householdNames());
  }

  /** A share chip's name: every household, where the chip shows only the first. */
  sharedLabel(names: readonly string[]): string {
    return sharedChipLabel(names, (key, params) => this.translationService.t(key, params));
  }

  /**
   * Who one row is shared with, chosen in a dialog set from the row. The
   * difference becomes one share per household added and one unshare per
   * household taken off, as the transaction form's chips do; a failure is
   * reported by RowSharingService.
   */
  openShare(transaction: Transaction): void {
    const targets = this.shareTargets();
    const shared = normalizeShares(transaction.sharedWith);
    this.dialog
      .open<ShareDialogComponent, ShareDialogData, string[]>(ShareDialogComponent, {
        ...dialogSize('compact'),
        data: { description: transaction.description, targets, shared },
      })
      .afterClosed()
      .subscribe(chosen => {
        if (!chosen) return;
        const change = shareChange(shared, chosen, targets.map(target => target.householdId));
        void this.rowSharing.apply(transaction.id, change, targets).then(outcome => this.reportShares(outcome));
      });
  }

  /**
   * Stops sharing one row with every live household it names, once
   * confirmed. The confirm says what an unshare takes away: the household's
   * view of the row and any of its goals counting it; offline, that the
   * household keeps seeing the row until the device reconnects. A key for a
   * membership that has ended is left alone, as the share dialog leaves it.
   */
  stopSharing(transaction: Transaction): void {
    const targets = this.shareTargets();
    const names = this.sharedNames(transaction);
    const change = shareChange(normalizeShares(transaction.sharedWith), [], targets.map(target => target.householdId));
    if (!names || change.unshare.length === 0) return;
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        ...dialogSize('compact'),
        data: {
          title: this.translationService.t('transactions.share.stopTitle', {
            names: names.join(this.translationService.t('transactions.share.separator')),
          }),
          message: this.stopSharingMessage(transaction),
          confirmLabel: this.translationService.t('transactions.share.stop'),
          cancelLabel: this.translationService.t('common.cancel'),
          icon: 'group_remove',
        },
      })
      .afterClosed()
      .subscribe(confirmed => {
        if (confirmed) void this.rowSharing.apply(transaction.id, change, targets).then(outcome => this.reportShares(outcome));
      });
  }

  /**
   * What a stop-sharing confirm says the household loses, online or
   * offline. A row with a description is quoted by it; an untitled row is
   * "this untitled transaction", since the catalog's words for one, in
   * quotes, would read as the row's own name.
   */
  private stopSharingMessage(transaction: Transaction): string {
    const online = this.pwa.isOnline();
    if (isUntitled(transaction.description)) {
      return this.translationService.t(
        online ? 'transactions.share.stopUntitledMessage' : 'transactions.share.stopUntitledMessageOffline'
      );
    }
    return this.translationService.t(online ? 'transactions.share.stopMessage' : 'transactions.share.stopMessageOffline', {
      description: this.transactionName(transaction),
    });
  }

  private reportShares({ landed }: ShareOutcome): void {
    for (const action of landedKinds(landed)) this.analytics.trackHouseholdAction({ action });
  }

  /**
   * Enters the mode or, from Done, leaves it. The toggle is one element in
   * both states, so focus stays on it either way.
   */
  toggleSelectMode(): void {
    if (this.inSelectMode()) {
      this.leaveSelectMode();
      return;
    }
    this.selectSession++;
    this.selecting.set(true);
    this.selection.set([]);
    this.cappedCount.set(0);
    this.announceCount();
  }

  /**
   * Escape leaves the mode, from anywhere in the list, and hands focus back
   * to the toggle. An Escape from outside the list, or one an overlay has
   * already taken, is not the list's.
   */
  onEscape(event: Event): void {
    if (!this.inSelectMode() || event.defaultPrevented) return;
    if (!this.host.nativeElement.contains(event.target as Node | null)) return;
    this.leaveSelectMode();
    this.selectToggle()?.nativeElement.focus();
  }

  private leaveSelectMode(): void {
    this.selectSession++;
    this.selecting.set(false);
    this.selection.set([]);
    this.cappedCount.set(0);
    this.keepBar.set(this.sortedTransactions().length === 0);
  }

  isSelected(transaction: Transaction): boolean {
    return this.selectedIds().has(transaction.id);
  }

  /** A row's click, and Enter on its button: it opens the row, or in the mode chooses it. */
  onRowActivate(transaction: Transaction): void {
    if (this.inSelectMode()) this.toggleRow(transaction);
    else this.edit.emit(transaction);
  }

  /**
   * A row's checkbox. A row past the cap is refused, and the box is set
   * back, since its binding has not changed and would leave it checked.
   */
  onRowChecked(transaction: Transaction, event: MatCheckboxChange): void {
    if (event.checked === this.isSelected(transaction)) return;
    if (!this.toggleRow(transaction)) event.source.checked = false;
  }

  /** Chooses a row or lets it go; false when the cap refused it. */
  toggleRow(transaction: Transaction): boolean {
    if (this.isSelected(transaction)) {
      this.selection.update(ids => ids.filter(id => id !== transaction.id));
      this.cappedCount.set(0);
      this.announceCount();
      return true;
    }
    if (this.selectedCount() >= MAX_BULK_SHARE) {
      this.cappedCount.set(1);
      this.announceCount();
      return false;
    }
    this.selection.update(ids => [...ids, transaction.id]);
    this.cappedCount.set(0);
    this.announceCount();
    return true;
  }

  /**
   * Chooses every row the loaded window holds, after those already chosen,
   * up to MAX_BULK_SHARE; the note says how many it left out.
   */
  selectAllShown(): void {
    const held = this.selection();
    const chosen = new Set(held);
    const shown = this.sortedTransactions().map(row => row.id).filter(id => !chosen.has(id));
    const room = Math.max(0, MAX_BULK_SHARE - held.length);
    this.selection.set([...held, ...shown.slice(0, room)]);
    this.cappedCount.set(Math.max(0, shown.length - room));
    this.announceCount();
  }

  /**
   * The count, followed by the cap's note when a choice was refused, as one
   * message that replaces any not yet spoken: each refused choice still says
   * why, and a run of them never piles up notes behind the count. Only a
   * reader's own change is announced: the result of a run is told by its
   * notification.
   */
  private announceCount(): void {
    const count = this.translationService.t('transactions.select.count', { count: this.selectedCount() });
    const capped = this.cappedCount();
    const message = capped > 0
      ? `${count} ${this.translationService.t('transactions.select.capped', { max: MAX_BULK_SHARE, count: capped })}`
      : count;
    this.announcer.announce(message, 'polite', 'replace');
  }

  /** Share with…: the households to share the chosen rows into; the only one is offered checked. */
  shareSelected(): void {
    if (this.bulkHeld()) return;
    const targets = this.shareTargets();
    this.chooseHouseholds('share', targets.length === 1 ? [targets[0].householdId] : []);
  }

  /**
   * Stop sharing: the households to take the chosen rows out of, checked
   * where a chosen row the list holds is shared with them. The dialog says
   * what that takes away, and offline that it waits for the device.
   */
  stopSharingSelected(): void {
    if (this.bulkHeld()) return;
    const offered = new Set(this.shareTargets().map(target => target.householdId));
    const chosen = this.selectedIds();
    const named = new Set(this.transactions()
      .filter(row => chosen.has(row.id))
      .flatMap(row => normalizeShares(row.sharedWith)));
    this.chooseHouseholds('unshare', [...offered].filter(id => named.has(id)));
  }

  private chooseHouseholds(kind: BulkShareKind, suggested: string[]): void {
    const targets = this.shareTargets();
    const ids = [...this.selection()];
    const session = this.selectSession;
    this.dialog
      .open<ShareDialogComponent, ShareDialogData, string[]>(ShareDialogComponent, {
        ...dialogSize('compact'),
        data: {
          description: this.translationService.t('transactions.select.dialogRows', { count: ids.length }),
          targets,
          shared: suggested,
          mode: kind,
        },
      })
      .afterClosed()
      .subscribe(households => {
        if (households?.length) void this.runBulk(kind, ids, households, targets, session);
      });
  }

  /**
   * Runs the change for the rows chosen when the dialog opened. The rows it
   * went through for leave the selection; a row chosen meanwhile stays, and
   * so does a whole selection made after the mode was left and entered
   * again. A failure keeps them all, to be tried again. Focus stays in the
   * bar: the held buttons keep it (disabledInteractive), and if it was lost
   * anyway it goes to the bar's first control, the toggle. Focus the reader
   * moved elsewhere meanwhile is left where it is.
   */
  private async runBulk(
    kind: BulkShareKind,
    ids: string[],
    households: string[],
    targets: ShareTarget[],
    session: number
  ): Promise<void> {
    if (this.bulkRunning()) return;
    this.bulkRunning.set(true);
    this.bulkProgress.set(0);
    try {
      const outcome = await this.rowSharing.applyToRows(kind, ids, households, targets, fraction =>
        this.bulkProgress.set(Math.round(Math.min(1, Math.max(0, fraction)) * 100)));
      if (outcome.landed.length > 0) this.analytics.trackHouseholdAction({ action: kind });
      if (!outcome.failed && session === this.selectSession) {
        const applied = new Set(ids);
        this.selection.update(held => held.filter(id => !applied.has(id)));
        this.cappedCount.set(0);
      }
    } finally {
      this.bulkRunning.set(false);
    }
    if (this.destroyRef.destroyed || !this.inSelectMode()) return;
    focusWhenRendered(this.focus, '.select-toggle', { onlyIfDropped: true });
  }

  /**
   * The transaction a row's menu trigger and checkbox name: its
   * description, or the catalog's words for an untitled one, through the
   * one rule every control that names its transaction reads. Its note and
   * receipt buttons name it the same way, in the reader's own quotation
   * marks (quotedName). The delete and stop-sharing confirms quote it only
   * when it has a description (isUntitled); an untitled row's confirm has a
   * sentence of its own. The note and share dialogs are handed the
   * description as stored, and the receipt viewer the transaction; each
   * names it by the same rule in its own template, so the name follows a
   * language switch made while it is open. The template reads it, which is
   * why it is protected.
   */
  protected transactionName(transaction: Transaction): string {
    return transactionDisplayName(transaction.description, key => this.translationService.t(key));
  }

  /**
   * The transaction as its note and receipt buttons name it, whose keys only
   * tc quotes: its description in the reader's own quotation marks, or the
   * catalog's words for an untitled one, bare (quotedTransactionName). The
   * template reads it, which is why it is protected.
   */
  protected quotedName(transaction: Transaction): string {
    return quotedTransactionName(transaction.description, (key, params) => this.translationService.t(key, params));
  }

  /** The row's name for its checkbox: what, how much and when, as the row's own button says it. */
  rowLabel(transaction: Transaction): string {
    return this.translationService.t('transactions.rowLabel', {
      description: this.transactionName(transaction),
      amount: signedAmountText(transaction, (amount, currency) => this.formatAmount(amount, currency)),
      date: this.formatRelativeDate(transaction.date),
    });
  }

  /**
   * Asks before a row is deleted, from any of its three doors: the desktop
   * actions menu, the phone's trailing menu and the swipe drawer. Once
   * confirmed, the row is followed until it leaves the list, which the page
   * makes it do at once, so focus can be handed on then (focusAfterDelete);
   * where it stands is read as the confirm closes, and where it stood as the
   * confirm opened stands in for a row that went while it was open. An edge
   * row's Retry pressed before it is followed no more. If it
   * comes back (its Undo, or a delete that failed), the page says so
   * (deleteUndone, deleteFailed).
   *
   * The drawer shuts as its Delete is pressed, which hides that button and
   * moves it off-canvas, so a confirm the drawer opened, cancelled or not,
   * gives focus to the row's menu button instead, where the menus' confirms
   * give it back. A selector, read as the confirm closes: the view the list
   * shows can change while it is open, and a row gone by then is passed over.
   */
  confirmDelete(transaction: Transaction, from: 'menu' | 'drawer' = 'menu'): void {
    const opened = placeOf(transaction.id, this.sortedTransactions());
    const part = !!transaction.splitGroupId;
    const message = isUntitled(transaction.description)
      ? this.translationService.t(
          part ? 'transactions.deleteUntitledSplitPartMessage' : 'transactions.deleteUntitledMessage'
        )
      : this.translationService.t(part ? 'transactions.deleteSplitPartMessage' : 'transactions.deleteConfirmMessage', {
          description: this.transactionName(transaction),
        });
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      ...dialogSize('compact'),
      ...(from === 'drawer' ? { restoreFocus: this.menuButtonsOf(transaction.id).join(', ') } : {}),
      data: {
        title: this.translationService.t('transactions.deleteTransaction'),
        message,
        confirmLabel: this.translationService.t('common.delete'),
        cancelLabel: this.translationService.t('common.cancel'),
        confirmColor: 'warn',
        icon: 'delete',
      } as ConfirmDialogData,
    });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      const place = placeOf(transaction.id, this.sortedTransactions()) ?? opened ?? { index: -1 };
      this.edgeRetried.set(null);
      this.deletedRow.set({ id: transaction.id, ...place });
      this.delete.emit(transaction);
    });
  }

  /**
   * The page's word that the delete of row `id` did not happen: the page
   * lists the row again (rowBack). If it is the one being followed it is
   * followed no more, so a later reason for it to leave, such as a filter or
   * the window trimming it as the reader scrolls, hands no focus on.
   */
  deleteFailed(id: string): void {
    this.rowBack(id);
  }

  /**
   * The page's word that row `id`'s delete was taken back by its Undo: the
   * page lists the row again (rowBack).
   */
  deleteUndone(id: string): void {
    this.rowBack(id);
  }

  /**
   * The page's word that row `id`'s Undo came too late: the row was deleted
   * under it and stays gone. Focus the Undo notice held as it was pressed
   * drops when the notice has played its way out, so it is handed on as a
   * row leaving hands it (focusAfterDelete), from the place the row was last
   * listed at. Focus the reader has put anywhere else stays there, and so
   * does all of it while another row's delete, confirmed since, waits to
   * hand focus on, or while a dialog is open over the list.
   */
  deleteTooLate(id: string): void {
    const left = this.lastLeft;
    if (this.deletedRow() || left?.id !== id || topOpenDialog(this.dialog)) return;
    const leaving = this.host.nativeElement.ownerDocument.activeElement
      ?.closest('.mat-mdc-snack-bar-container[mat-exit]');
    this.focusAfterDelete(left, this.sortedTransactions(), leaving ?? null);
  }

  /**
   * The page's word that row `id` was just added and its form has closed.
   * A row is not focusable, so focus goes to its menu button, in either
   * view; with the row hidden by the filters it never renders, and focus
   * goes to the empty state's button, or the reach line's, when that is up
   * instead. Only focus that dropped to the document, or was given back to
   * `heading`, the page heading an `?action=add` arrival focused before the
   * form opened, moves: focus the form gave back to a control still on
   * screen, such as the add button that opened it, stays there.
   */
  rowAdded(id: string, heading: Element | null): void {
    focusWhenRendered(this.focus, [...this.menuButtonsOf(id), 'app-empty-state button', ...REACH_LANDINGS], {
      onlyIfDropped: true,
      from: heading,
    });
  }

  /**
   * The page's word that the form a View opened over row `id` has closed.
   * Focus goes to where it can stand on the row (landingsOf), or to `heading`,
   * the page's, where the row is not listed: a changed date or a filter can
   * have left it out. Only focus that dropped to the document, or was given
   * back to `heading`, moves.
   */
  rowOpened(id: string, heading: HTMLElement | null): void {
    const host = this.host.nativeElement;
    const landing = (): HTMLElement | null =>
      this.landingsOf(id).map(at => host.querySelector<HTMLElement>(at)).find(Boolean) ?? heading;
    focusWhenRendered(this.focus, landing, { onlyIfDropped: true, from: heading });
  }

  /**
   * A row whose delete was confirmed is listed again: the page hid it the
   * moment the confirm closed, and it is back. It is followed no more; it is
   * scrolled to, and focus goes to its menu button if focus dropped, or was
   * left in a notice on its way out, such as the Undo notice just pressed,
   * which keeps focus while it plays its way out and then drops it. Focus the
   * reader has put anywhere else stays there, a notice still up included: a
   * failure arrives late, when the notice up is the next row's, whose Undo
   * the reader may be about to press.
   *
   * While another row's delete, confirmed since, waits to hand focus on, that
   * hand-off, the reader's latest, decides where focus goes, and the view is
   * left where it is. So it is while a dialog is open over the list, whose
   * Undo the pointer can still reach (NotificationService): the reader is in
   * the dialog, the notice gives focus back to it, and the dialog gives it
   * back to the page as it closes.
   */
  private rowBack(id: string): void {
    const followed = this.deletedRow();
    if (followed && followed.id !== id) return;
    this.deletedRow.set(null);
    if (topOpenDialog(this.dialog)) return;
    this.windowSource.requestScrollTo(id);
    const leaving = this.host.nativeElement.ownerDocument.activeElement
      ?.closest('.mat-mdc-snack-bar-container[mat-exit]');
    focusWhenRendered(this.focus, this.landingsOf(id), { onlyIfDropped: true, from: leaving ?? null });
  }

  /**
   * Hands focus on once a deleted row has left the list: to the menu button
   * of the row that followed it as it was last listed, else of the row
   * before it, wherever rows that loaded or went in the change it left in
   * have moved them; with neither listed any more, of the row now at its
   * index, else of the row before that index; else to the empty state's
   * button. Its neighbours come ahead of its index, which a page loaded
   * above it in that same change would point at a row above it. The
   * confirm gives focus back to the row's menu button, from the drawer too
   * (confirmDelete), and that button leaves with the row, which drops focus
   * to the document. Only then does it move: focus the reader has put
   * anywhere else stays there.
   *
   * The menu button rather than the drawer's own Delete, which is shut by
   * then, so a swipe lands where a menu does. Both views' buttons are named,
   * since only one renders and the view the list shows can change between
   * the confirm and the refresh. There is no list heading to fall back on,
   * and the select toggle shows only for an account in a household, so
   * neither is a landing.
   *
   * The row leaves the moment the confirm closes, since the page hides it
   * while its delete waits out the Undo window; until then its place is
   * followed (deletedRow). A list it leaves with no row, no empty state and
   * no failed load is still loading past a search, tag or amount only the
   * loaded rows are matched against, and the hand-off waits for its first
   * row or its empty state. Once a load has failed it waits no longer: the
   * last landing is the Retry of that load, the one edge row that holds a
   * button. Focus rests there, and the row is still followed: that Retry
   * leaves as soon as a load starts, the reader's press of it or the
   * refresh the delete itself starts as its Undo window ends, and the
   * hand-off then waits for that load and lands as it would have, or on the
   * Retry of a load that failed again. The list's own Retry shows in place
   * of every row, so it is the landing even with rows left; the Retry above
   * or below the rows, of a page that failed, is one only once no row is
   * left. A spinner's edge row holds no button, so it is never a landing.
   */
  private focusAfterDelete({ index, after, before }: RowPlace, rows: readonly Transaction[], from: Element | null = null): void {
    const rowIds = [after, before, rows[index]?.id, rows[Math.min(index, rows.length) - 1]?.id];
    focusWhenRendered(
      this.focus,
      [...rowIds.flatMap(id => this.menuButtonsOf(id)), 'app-empty-state button', ...REACH_LANDINGS, '.edge-row .load-failed-landing'],
      { onlyIfDropped: true, from }
    );
  }

  /**
   * A load that fails while focus is in the list shows the list's Retry in
   * place of every row, and the control that held focus leaves with them:
   * the menu button of the row a delete handed focus to, once the refresh
   * that delete starts at the end of its Undo window has failed, or any
   * other row's control. Focus then goes to that Retry once it renders.
   * Where focus stands is read before the rows go, as the failure is first
   * seen: focus nowhere in the list, as on a first load that fails, is left
   * where it is, and so is focus on a control the failure leaves standing.
   * It is moved from nowhere else either: focus an arrival stood on the
   * page's heading stays there when the first load fails.
   */
  private focusRetryInPlaceOfRows(): void {
    if (!holdsFocus(this.host.nativeElement)) return;
    focusWhenRendered(this.focus, '.initial-error .load-failed-landing', { onlyIfDropped: true });
  }

  /**
   * The client shutting down takes a failed row's Retry away, and focus on it
   * goes to what stands in its place in that row: *Reload page*, or on a
   * device the sentence. Where focus stands is read before the button goes,
   * as focusRetryInPlaceOfRows reads it: focus on anything else stays. One
   * failure stands at a time, so the edge row on screen is the one that held
   * focus.
   */
  private focusInPlaceOfRetry(): void {
    const host = this.host.nativeElement;
    const active = host.ownerDocument.activeElement;
    const row = active?.closest('button.load-failed-landing')?.closest('.edge-row');
    if (!row || !host.contains(row)) return;
    const landing = row.classList.contains('initial-error')
      ? '.initial-error .load-failed-landing'
      : '.edge-row:not(.initial-error) .load-failed-landing';
    focusWhenRendered(this.focus, landing, { onlyIfDropped: true });
  }

  /**
   * The reach line's button leaves with the line, once every row is read or a
   * page fails, or by itself, once the search may read no further. Focus on it
   * goes to what the reader pressed for: the failed page's Retry, the sentence
   * left standing, the first row the press found, the last row listed, or the
   * empty state's button. Where focus stands is read before the button goes,
   * as focusRetryInPlaceOfRows reads it: focus on anything else stays.
   */
  private focusInPlaceOfSearchMore(): void {
    const host = this.host.nativeElement;
    const active = host.ownerDocument.activeElement;
    if (!host.contains(active) || !active?.closest('.search-more')) return;
    const landing = (): HTMLElement | null => {
      const rows = this.sortedTransactions();
      const listed = this.listedAtPress;
      const found = listed && rows.find(row => !listed.has(row.id));
      return [
        '.edge-row .load-failed-landing',
        ...REACH_LANDINGS,
        ...this.landingsOf(found?.id),
        ...this.landingsOf(rows.at(-1)?.id),
        'app-empty-state button',
      ].map(at => host.querySelector<HTMLElement>(at)).find(Boolean) ?? null;
    };
    focusWhenRendered(this.focus, landing, { onlyIfDropped: true });
  }

  /** The menu button of the row with this id, in the desktop table and in the phone list. */
  private menuButtonsOf(id: string | undefined): string[] {
    if (id === undefined) return [];
    const scope = `[data-tx-id="${CSS.escape(id)}"]`;
    return [`${scope} .action-btn`, `${scope} .row-menu-btn`];
  }

  /**
   * Where focus can stand on the row with this id: its menu button or, on the
   * phone view while rows are being chosen and it has none, its checkbox.
   */
  private landingsOf(id: string | undefined): string[] {
    if (id === undefined) return [];
    return [...this.menuButtonsOf(id), `[data-tx-id="${CSS.escape(id)}"] .row-select input`];
  }

  /**
   * Adopts the paging root and watches both sentinels within the prefetch margin. The observer only
   * wakes the fetch loop, which measures the edges itself, so a stale intersection can neither stall
   * the loop nor make it fetch too much.
   */
  private setupEdgeObserver(): void {
    this.scrollParent = scrollerOf(this.host.nativeElement);

    const observer = new IntersectionObserver(() => void this.maybeFetch(), {
      root: this.scrollParent,
      rootMargin: `${PREFETCH_MARGIN_PX}px 0px`
    });

    const top = this.topSentinel()?.nativeElement;
    const bottom = this.bottomSentinel()?.nativeElement;
    if (top) observer.observe(top);
    if (bottom) observer.observe(bottom);
    this.destroyRef.onDestroy(() => observer.disconnect());

    void this.maybeFetch();
  }

  private get scrollEl(): HTMLElement {
    return this.scrollParent ?? ((document.scrollingElement as HTMLElement) ?? document.documentElement);
  }

  /**
   * Runs the fetch loop once after the next render, however many changes ask for it before then. The
   * constructor asks whenever the window's rows or edges change, since a sentinel that stayed in view
   * through the change never fires the IntersectionObserver again.
   */
  private scheduleFetchCheck(): void {
    if (this.fetchCheckScheduled) return;
    this.fetchCheckScheduled = true;
    afterNextRender(
      () => {
        this.fetchCheckScheduled = false;
        void this.maybeFetch();
      },
      { injector: this.injector }
    );
  }

  /**
   * The reach line's button: reads up to ten pages more (`readOn`), then says
   * aloud what is listed and how far the search has got. The button is held
   * until they are in (searchHeld) and keeps focus meanwhile.
   */
  protected async searchOn(): Promise<void> {
    if (this.searchHeld()) return;
    this.listedAtPress = new Set(this.sortedTransactions().map(row => row.id));
    this.searchingOn.set(true);
    const search = this.windowSource.resetSeq();
    this.windowSource.readOn();
    try {
      await this.maybeFetch();
    } finally {
      this.searchingOn.set(false);
    }
    if (this.windowSource.loadError() === null) this.announceReach(search);
  }

  /**
   * Announces how far a search has read once it stops by itself, at either
   * edge, and once for each wording of the line: a refresh that moves the last
   * row read and leaves the line as it was tells nothing new.
   */
  private tellReach(): void {
    const reach = this.searchReach();
    if (!reach) {
      this.toldReach = null;
      return;
    }
    if (this.searchingOn() || (this.windowSource.mayRead('next') && this.windowSource.mayRead('prev'))) return;
    if (this.toldReach !== this.reachText()) this.announceReach();
  }

  /**
   * The rows listed and the reach line as one message, once the rows are
   * drawn. Queued rather than replacing: the page's own count for the search,
   * which reads the first page alone, may still be waiting. With no row and no
   * line the empty state stands, which is a status of its own. Nothing is said
   * once another search than `search`, a resetSeq, has landed, which the page
   * announces, nor with no line and rows unread, where one is on its way.
   */
  private announceReach(search = this.windowSource.resetSeq()): void {
    this.toldReach = this.searchReach() && this.reachText();
    if (this.destroyRef.destroyed) return;
    afterNextRender(
      () => {
        if (this.windowSource.resetSeq() !== search || this.showEmptyState()) return;
        if (!this.searchReach() && !this.windowSource.readWhole()) return;
        const t = (key: string, params?: Record<string, string | number>): string => this.translationService.t(key, params);
        const count = t('transactions.resultCountAnnouncement', { count: this.transactions().length });
        this.announcer.announce(joinSentences(t, count, this.reachText()));
      },
      { injector: this.injector }
    );
  }

  /**
   * Keep pulling pages while an edge is inside the prefetch margin. Covers
   * fast flings (a batch lands, the edge is still near, fetch again) and
   * batches emptied entirely by client-only filters (no height change, so the
   * observer alone would never re-fire). A search that has read its pages
   * stops here, with or without a row listed, until the reader asks it to read
   * on (`mayRead`). One that stopped round a jump then reads up before it
   * reads down, so matches newer than the jump come back first.
   */
  private maybeFetch(): Promise<void> {
    if (this.fetching) return this.run;
    if (this.windowSource.isInitialLoading()) return Promise.resolve();
    this.run = this.fetchWhileNear();
    return this.run;
  }

  /** One run of maybeFetch's loop; a run asked for while it is out waits on this one. */
  private async fetchWhileNear(): Promise<void> {
    this.fetching = true;
    if (!this.searchReach()) this.toldReach = null;
    try {
      for (let i = 0; i < MAX_AUTO_FETCHES; i++) {
        const source = this.windowSource;
        if (source.loadError()) break;

        const down = this.isNearEdge('bottom') && !source.reachedEnd() && source.mayRead('next');
        const up = this.isNearEdge('top') && !source.reachedStart() && source.mayRead('prev');
        if (up && (!down || this.searchReach()?.fromStart === false)) {
          if ((await this.runAnchored(() => source.fetchPrev())) === 0 && !source.reachedStart()) break;
        } else if (down) {
          if ((await this.runAnchored(() => source.fetchNext())) === 0) break;
        } else {
          break;
        }
      }
    } finally {
      this.fetching = false;
      this.tellReach();
    }
  }

  private isNearEdge(edge: 'top' | 'bottom'): boolean {
    const sentinel = edge === 'top' ? this.topSentinel() : this.bottomSentinel();
    const el = sentinel?.nativeElement;
    if (!el) return false;

    const rect = el.getBoundingClientRect();
    let rootTop = 0;
    let rootBottom = window.innerHeight;
    if (this.scrollParent) {
      const rootRect = this.scrollParent.getBoundingClientRect();
      rootTop = rootRect.top;
      rootBottom = rootRect.bottom;
    }
    return (
      rect.bottom >= rootTop - PREFETCH_MARGIN_PX &&
      rect.top <= rootBottom + PREFETCH_MARGIN_PX
    );
  }

  /**
   * Scroll-anchor compensation: measure the first row visible at the container
   * top before the window mutates, re-measure it after render but before
   * paint, and shift scrollTop by the drift. Handles prepend (positive delta),
   * head-trim (negative) and append/tail-trim (zero) uniformly, with no
   * fixed-row-height assumption. Trims always happen far outside the viewport
   * (see TRIM_THRESHOLD math), so the anchor row itself is never removed.
   *
   * The drift is measured in the list's own content, the row's place on
   * screen plus how far the box is scrolled, at both ends. A page takes time
   * to arrive and the box can scroll meanwhile, by the reader's wheel or by
   * the smooth scroll to a row View named (scrollToTarget): measured on
   * screen alone, that scroll was read as drift and taken back, which pulled
   * the list away from the row it was on its way to and ended the smooth
   * scroll where it stood (#678). An appended page that trims nothing moves
   * no row, so it writes no scroll position at all.
   *
   * Where the box stood is read once the page is in and before it renders,
   * and the drift is added to that. A page that trims more above the anchor
   * than it adds makes the content shorter, and near the bottom the browser
   * pulls the box up at layout to fit: read after the render, that pull was
   * taken for the reader's own scroll and the trim was made up for twice. A
   * drift under one pixel writes nothing.
   *
   * A write of the scroll position ends a smooth scroll that is under way,
   * so one made while the list is still on its way to a row asks for that
   * scroll again (resumeLanding).
   */
  private async runAnchored(fetch: () => Promise<number>): Promise<number> {
    const containerTop = this.scrollParent
      ? this.scrollParent.getBoundingClientRect().top
      : 0;

    let anchorId: string | null = null;
    let anchorTop = 0;
    const rows = this.host.nativeElement.querySelectorAll<HTMLElement>('[data-tx-id]');
    for (const row of Array.from(rows)) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom > containerTop) {
        anchorId = row.dataset['txId'] ?? null;
        anchorTop = rect.top + this.scrollEl.scrollTop;
        break;
      }
    }

    const added = await fetch();
    if (this.destroyRef.destroyed) return added;
    if (added === 0 || !anchorId) return added;
    const stableAnchorId = anchorId;
    const scrolledTo = this.scrollEl.scrollTop;

    await new Promise<void>(resolve => {
      afterNextRender(
        () => {
          const el = this.host.nativeElement.querySelector<HTMLElement>(
            `[data-tx-id="${CSS.escape(stableAnchorId)}"]`
          );
          if (el) {
            const delta = el.getBoundingClientRect().top + this.scrollEl.scrollTop - anchorTop;
            if (Math.abs(delta) >= 1) {
              this.scrollEl.scrollTop = scrolledTo + delta;
              this.resumeLanding();
            }
          }
          resolve();
        },
        { injector: this.injector }
      );
    });
    return added;
  }

  private scrollToTarget(id: string): void {
    if (this.destroyRef.destroyed) return;
    afterNextRender(
      () => {
        const el = this.host.nativeElement.querySelector<HTMLElement>(
          `[data-tx-id="${CSS.escape(id)}"]`
        );
        if (el) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          this.holdLanding(id);
          this.highlightedId.set(id);
          setTimeout(() => {
            if (this.highlightedId() === id) this.highlightedId.set(null);
          }, HIGHLIGHT_MS);
        }
        this.windowSource.clearScrollTarget();
      },
      { injector: this.injector }
    );
  }

  /**
   * Takes up the row a scroll has just been started to, in the place of any before it, and listens
   * on the paging root for the reader moving it themselves: a wheel, a touch, a press (the scrollbar's
   * included) or a key.
   */
  private holdLanding(id: string): void {
    this.letGoOfLanding();
    const root = this.scrollEl;
    this.landing = { id, root, until: performance.now() + LANDING_HOLD_MS };
    for (const type of LANDING_ENDS) root.addEventListener(type, this.letGoOfLanding, { passive: true });
  }

  /**
   * Asks again for the scroll to the row the list is on its way to, after an anchor's write has
   * ended it short. The row gone from the window, or the hold run out, lets the landing go.
   */
  private resumeLanding(): void {
    const landing = this.landing;
    if (!landing) return;
    const row =
      performance.now() <= landing.until
        ? this.host.nativeElement.querySelector<HTMLElement>(`[data-tx-id="${CSS.escape(landing.id)}"]`)
        : null;
    if (!row) {
      this.letGoOfLanding();
      return;
    }
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
