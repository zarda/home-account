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
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Subscription } from 'rxjs';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { NlSearchService } from '../../../core/services/nl-search.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PendingFiltersService } from '../../../core/services/pending-filters.service';
import { SearchAnswerHistoryService } from '../../../core/services/search-answer-history.service';
import { SmartSearchOpenerService } from '../../../core/services/smart-search-opener.service';
import { StaleReadsService } from '../../../core/services/stale-reads.service';
import { TranslationService } from '../../../core/services/translation.service';
import {
  recordToAnswer,
  recordToFilters,
  recordToIntent,
} from '../../../core/utils/search-answer.utils';
import {
  SearchRecord,
  TransactionFilters,
  isAnswerRecord,
} from '../../../models';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { NlAnswerCardComponent } from '../../../shared/components/nl-answer-card/nl-answer-card.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
} from '../../../shared/utils/focus-when-rendered';

/** The heading focus stands on while the read a Retry opened is out. */
const PAGE_HEADING = 'h1.page-title';

/**
 * Every stored smart-search answer, newest first — the "see all" behind the
 * dialog's five-record preview. A row expands into the shared answer card:
 * the snapshot as computed, labeled with its computed-at date, with a
 * token-free local refresh and a confirmed delete.
 */
@Component({
  selector: 'app-search-answer-history',
  standalone: true,
  imports: [
    EmptyStateComponent,
    LoadFailedComponent,
    LoadingSpinnerComponent,
    MatButtonModule,
    MatIconModule,
    NlAnswerCardComponent,
    PageHeaderComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search-answer-history.component.html',
  styleUrl: './search-answer-history.component.scss',
})
export class SearchAnswerHistoryComponent implements OnInit, OnDestroy {
  private nlSearch = inject(NlSearchService);
  private pendingFilters = inject(PendingFiltersService);
  private router = inject(Router);
  private matDialog = inject(MatDialog);
  private analytics = inject(AnalyticsService);
  private categoryService = inject(CategoryService);
  private currencyService = inject(CurrencyService);
  private translationService = inject(TranslationService);
  private dateFormatService = inject(DateFormatService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private staleReads = inject(StaleReadsService);
  private smartSearch = inject(SmartSearchOpenerService);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };
  history = inject(SearchAnswerHistoryService);

  /**
   * The saved answer a confirmed delete takes off the list, and its row's
   * place among the rows, from the confirm until the list comes back
   * without it.
   */
  private readonly leaving = signal<{ id: string; index: number } | null>(null);

  isRefreshing = signal(false);

  /**
   * Whether the page's read of the saved answers is still out. The service's
   * list starts empty, so until the read lands or ends an empty list says
   * nothing about the account, and the page shows a spinner rather than
   * the empty state. Answers the service already holds from an earlier
   * visit show at once.
   */
  readonly isLoading = signal(true);

  /**
   * Whether the page's read of the saved answers failed before it answered
   * (#564). The page says so, with a Retry, only while it holds no answer to
   * show: the list is the service's, and the search dialog's read may have
   * filled it.
   */
  readonly loadFailed = signal(false);
  private expandedId = signal<string | null>(null);
  private subscription?: Subscription;
  private categoriesSub?: Subscription;

  /**
   * Read live from the subscription: a record deleted elsewhere collapses
   * instead of lingering as stale data.
   */
  expandedRecord = computed(() =>
    this.history.answers().find(r => r.id === this.expandedId()) ?? null);
  expandedAnswer = computed(() => {
    const record = this.expandedRecord();
    return record && isAnswerRecord(record) ? recordToAnswer(record) : null;
  });
  expandedComputedAt = computed(() => this.expandedRecord()?.computedAt.toDate() ?? null);

  constructor() {
    effect(() => {
      const leaving = this.leaving();
      if (!leaving || this.history.answers().some(record => record.id === leaving.id)) return;
      untracked(() => this.focusPastDeleted(leaving.index));
    });
  }

  ngOnInit(): void {
    this.loadAnswers();
    this.categoriesSub = this.categoryService.loadCategories().subscribe();
  }

  /**
   * Opens the saved answers read. The spinner falls with the first list, or
   * with a completion that came before one: the service ends a stopped read
   * as a completion, and says inside it whether the stop was a failure
   * (lastStopFailed), which the page then owns up to. `retried` marks the
   * read a Retry opened, whose landing hands focus on.
   */
  private loadAnswers(retried = false): void {
    let answered = false;
    this.isLoading.set(true);
    this.subscription = this.history.loadAnswers().subscribe({
      next: () => {
        const first = !answered;
        answered = true;
        this.isLoading.set(false);
        if (first && retried) this.focusAfterRetry();
      },
      complete: () => {
        this.loadFailed.set(!answered && !!this.history.lastStopFailed);
        this.isLoading.set(false);
        if (!answered && retried) this.focusAfterRetry();
      }
    });
  }

  /**
   * The saved answers read as the shell's *Refresh* and *Retry* reach it while it stands
   * failed: run again, on a new listener, as a first load runs.
   */
  private readonly failedAnswers = this.staleReads.registerFailed({
    stands: () => this.loadFailed(),
    reopen: retried => {
      this.loadFailed.set(false);
      this.subscription?.unsubscribe();
      this.loadAnswers(retried);
    },
  });

  /** Opens the saved answers read again, and with it every other read of the app that stopped. */
  retry(): void {
    this.holdFocusOnHeading();
    this.staleReads.reopenStopped(this.failedAnswers);
  }

  /**
   * Stands focus on the page's heading as the Retry leaves the page with
   * focus on it, until the read lands and hands focus on (focusAfterRetry).
   * Called before the read is opened: one that answers as it is subscribed
   * to queues both landings for one render, and they run in the order they
   * were queued. The heading stands above everything the read draws, so the
   * page is not scrolled to it. Focus the reader holds anywhere else stays
   * there.
   */
  private holdFocusOnHeading(): void {
    this.hold = holdFocusWhenRendered(this.focus, PAGE_HEADING, this.hold);
  }

  /**
   * The hold the last Retry made, for the landing of its read to end
   * (focusAfterRetry): it knows whether focus on the heading is still the
   * hold's or the reader's own, and where the press was made.
   */
  private hold: FocusHold | null = null;

  /**
   * Once the read a Retry opened has landed, focus, held on the page's
   * heading meanwhile, goes to the first row's own button; with no answer, to
   * the empty state's Open Smart Search; and to the Retry again if the read
   * failed again. Focus the reader has put anywhere else stays there. Focus on the heading
   * moves on only while it is the hold's: a reader who went to the heading
   * themselves, or left it and came back, stays. A landing out of view is
   * focused where it stands, the page left with the reader, while the place
   * the Retry was pressed from is still in view.
   */
  private focusAfterRetry(): void {
    focusWhenRendered(
      this.focus,
      ['.history-list .history-open', 'app-empty-state button', 'app-empty-state', '.load-failed-landing'],
      { onlyIfDropped: true, held: this.hold }
    );
  }

  /** Opens Smart Search from the empty state, where an answer to keep is asked for. */
  openSmartSearch(): void {
    this.smartSearch.open();
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    this.categoriesSub?.unsubscribe();
  }

  /**
   * Open a record. An aggregate expands into its stored card; a filter has no
   * figures to show, so it goes straight to the transactions it describes —
   * applying the scope is what the interpretation meant in the first place.
   */
  toggle(record: SearchRecord): void {
    if (!isAnswerRecord(record)) {
      void this.history.touch(record.id);
      this.analytics.trackSearchHistoryUsed({ action: 'apply' });
      this.viewTransactions(recordToFilters(record));
      return;
    }
    if (this.expandedId() === record.id) {
      this.expandedId.set(null);
      return;
    }
    this.expandedId.set(record.id);
    void this.history.touch(record.id);
    this.analytics.trackSearchHistoryUsed({ action: 'reopen' });
  }

  isExpanded(record: SearchRecord): boolean {
    return this.expandedId() === record.id;
  }

  isAnswer(record: SearchRecord): boolean {
    return isAnswerRecord(record);
  }

  /**
   * Recompute the expanded snapshot locally from its stored scope — no model
   * call.
   *
   * Both outcomes are reported. A refresh whose figures happen to be
   * unchanged is indistinguishable from a button that did nothing, and a
   * rejected replay or write used to become an unhandled rejection while the
   * spinner cleared — the same silence either way.
   *
   * Refresh is held while this runs (disabledInteractive) rather than
   * disabled: a disabled button gives up focus to the page, so a keyboard
   * press left focus nowhere once the answer was updated. A press while it
   * is held returns here at once.
   */
  async refreshExpanded(): Promise<void> {
    const record = this.expandedRecord();
    if (!record || this.isRefreshing()) return;

    if (!isAnswerRecord(record)) return;

    this.isRefreshing.set(true);
    try {
      const intent = recordToIntent(record);
      const fresh = await this.nlSearch.replayAggregate(intent.operation, intent.filters, intent.limit);
      await this.history.refreshAnswer(record.id, fresh);
      this.analytics.trackSearchHistoryUsed({ action: 'refresh' });
      this.notifications.success(this.translationService.t('aiSearch.historyRefreshed'));
    } catch (error) {
      console.error('[SearchAnswerHistory] Refreshing the stored answer failed:', error);
      this.notifications.error(this.failedSave.words(error, this.translationService.t('aiSearch.historyRefreshFailed')));
    } finally {
      this.isRefreshing.set(false);
    }
  }

  togglePin(record: SearchRecord): void {
    void this.history.togglePin(record.id, !record.pinned);
  }

  deleteRecord(record: SearchRecord): void {
    const confirmRef = this.matDialog.open(ConfirmDialogComponent, {
      data: {
        title: this.translationService.t('aiSearch.historyDeleteTitle'),
        message: this.translationService.t('aiSearch.historyDeleteMessage'),
        confirmLabel: this.translationService.t('common.delete'),
        confirmColor: 'warn',
      },
    });
    confirmRef.afterClosed().subscribe(async confirmed => {
      if (confirmed) {
        const index = this.history.answers().findIndex(listed => listed.id === record.id);
        this.leaving.set({ id: record.id, index });
        try {
          await this.history.deleteAnswer(record.id);
          this.notifications.success(this.translationService.t('aiSearch.historyDeleted', { query: record.query }));
        } catch (error) {
          this.notifications.error(this.failedSave.words(error, this.translationService.t('aiSearch.historyDeleteFailed', { query: record.query })));
        }
      }
    });
  }

  /**
   * Hands focus on once a deleted answer's row has left the list: to the
   * delete of the row now in its place, else of the row before it, else to
   * the empty state, which says the list is empty. The
   * confirm gives focus back to the row's own delete, which leaves with the
   * row and drops focus to the document; only then does it move, and focus
   * the reader has put anywhere else stays there.
   */
  private focusPastDeleted(index: number): void {
    this.leaving.set(null);
    const deleteOf = (place: number) => `.history-list > li:nth-child(${place}) .history-delete`;
    focusWhenRendered(this.focus, [deleteOf(index + 1), deleteOf(index), 'app-empty-state'], {
      onlyIfDropped: true,
    });
  }

  viewTransactions(scope: TransactionFilters): void {
    this.pendingFilters.apply(scope);
    void this.router.navigate(['/transactions']);
  }

  /** The figures line under a stored answer. Filter records have none. */
  recordValueLabel(record: SearchRecord): string {
    if (!isAnswerRecord(record)) return '';
    if (record.operation === 'count') {
      return `${record.value}`;
    }
    return record.currency
      ? this.currencyService.formatCurrency(record.value, record.currency)
      : `${record.value}`;
  }

  recordDateLabel(record: SearchRecord): string {
    return this.dateFormatService.formatDate(record.computedAt.toDate());
  }

  emptyTitle(): string {
    return this.translationService.t('aiSearch.historyEmpty');
  }

  emptyHint(): string {
    return this.translationService.t('aiSearch.historyEmptyHint');
  }
}
