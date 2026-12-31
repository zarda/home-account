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
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subscription } from 'rxjs';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { GoalService } from '../../../core/services/goal.service';
import { NlSearchService } from '../../../core/services/nl-search.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PendingFiltersService } from '../../../core/services/pending-filters.service';
import { SearchAnswerHistoryService } from '../../../core/services/search-answer-history.service';
import { TranslationService } from '../../../core/services/translation.service';
import { categoryDisplayName } from '../../../core/utils/category-display.utils';
import { isImeComposition } from '../../../core/utils/keyboard.utils';
import {
  recordToAnswer,
  recordToFilters,
  recordToIntent,
} from '../../../core/utils/search-answer.utils';
import {
  Goal,
  NlSearchResult,
  SearchRecord,
  TransactionFilters,
  isAnswerRecord,
} from '../../../models';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog.component';
import { NlAnswerCardComponent } from '../nl-answer-card/nl-answer-card.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../utils/focus-when-rendered';

/**
 * Global natural-language search dialog, opened from the app header.
 * Filter interpretations are shown for confirmation before they are
 * applied; aggregate answers are computed locally from real transaction
 * data by NlSearchService.
 */
@Component({
  selector: 'app-ai-search-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    NlAnswerCardComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ai-search-dialog.component.html',
  styleUrl: './ai-search-dialog.component.scss',
})
export class AiSearchDialogComponent implements OnInit, OnDestroy {
  private nlSearch = inject(NlSearchService);
  private pendingFilters = inject(PendingFiltersService);
  private router = inject(Router);
  private dialogRef = inject(MatDialogRef<AiSearchDialogComponent>);
  private matDialog = inject(MatDialog);
  private analytics = inject(AnalyticsService);
  private categoryService = inject(CategoryService);
  private goalService = inject(GoalService);
  private currencyService = inject(CurrencyService);
  private translationService = inject(TranslationService);
  private dateFormatService = inject(DateFormatService);
  private answerHistory = inject(SearchAnswerHistoryService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);

  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /**
   * The record a confirmed delete takes off the preview, and its row's place
   * among the rows, from the confirm until the answers come back without it.
   */
  private readonly leaving = signal<{ id: string; index: number } | null>(null);

  constructor() {
    effect(() => {
      const leaving = this.leaving();
      if (!leaving || this.answerHistory.answers().some(record => record.id === leaving.id)) return;
      untracked(() => this.focusPastDeleted(leaving.index));
    });
  }

  query = '';
  isLoading = signal(false);
  isRefreshing = signal(false);
  private result = signal<NlSearchResult | null>(null);
  private openedRecordId = signal<string | null>(null);
  private historySubscription?: Subscription;
  private categoriesSub?: Subscription;
  /** One-shot fallback for goal names when no page has published the signal. */
  private fallbackGoals = signal<Goal[]>([]);
  private goalNamesRequested = false;

  filterResult = computed(() => {
    const r = this.result();
    return r?.kind === 'filter' ? r : null;
  });
  answerResult = computed(() => {
    const r = this.result();
    return r?.kind === 'answer' ? r.answer : null;
  });
  fallbackResult = computed(() => {
    const r = this.result();
    return r?.kind === 'keywordFallback' ? r : null;
  });

  historyPreview = computed(() => this.answerHistory.answers().slice(0, 5));
  /**
   * The find survives deletion and refresh: the record is always read live
   * from the subscription, so a deleted record simply closes the snapshot.
   */
  openedRecord = computed(() =>
    this.answerHistory.answers().find(r => r.id === this.openedRecordId()) ?? null);
  snapshotAnswer = computed(() => {
    const record = this.openedRecord();
    return record && isAnswerRecord(record) ? recordToAnswer(record) : null;
  });
  openedComputedAt = computed(() => this.openedRecord()?.computedAt.toDate() ?? null);
  showHistory = computed(() =>
    !this.isLoading()
    && !this.result()
    && !this.openedRecord()
    && this.historyPreview().length > 0);

  /**
   * Holds the answer history and the category catalog while the dialog is open. A search reads the
   * catalog to interpret the question, scope a category with its children and name each group, and the
   * dialog opens from pages that never load it.
   */
  ngOnInit(): void {
    this.historySubscription = this.answerHistory.loadAnswers().subscribe();
    this.categoriesSub = this.categoryService.loadCategories().subscribe();
  }

  ngOnDestroy(): void {
    this.historySubscription?.unsubscribe();
    this.categoriesSub?.unsubscribe();
  }

  async submit(): Promise<void> {
    const query = this.query.trim();
    if (!query || this.isLoading()) return;

    this.isLoading.set(true);
    this.result.set(null);
    this.openedRecordId.set(null);
    try {
      const result = await this.nlSearch.search(query);
      this.result.set(result);
      if (result.kind === 'filter' && result.filters.goalId) {
        this.warmUpGoalNames();
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Open a record. An aggregate reopens its stored card in place; a filter
   * has no figures to show, so it applies its scope and leaves for the
   * transactions list, which is what the interpretation meant.
   */
  openRecord(record: SearchRecord): void {
    void this.answerHistory.touch(record.id);
    if (!isAnswerRecord(record)) {
      this.analytics.trackSearchHistoryUsed({ action: 'apply' });
      this.applyFilters(recordToFilters(record));
      return;
    }
    this.result.set(null);
    this.openedRecordId.set(record.id);
    this.analytics.trackSearchHistoryUsed({ action: 'reopen' });
  }

  isAnswer(record: SearchRecord): boolean {
    return isAnswerRecord(record);
  }

  closeSnapshot(): void {
    this.openedRecordId.set(null);
  }

  /**
   * Recompute the opened snapshot locally from its stored scope — no model
   * call.
   *
   * Both outcomes are reported, for the reason spelled out on the history
   * page's twin: an unchanged figure and a rejected write look identical to a
   * dead button when nothing is said either way.
   */
  async refreshOpened(): Promise<void> {
    const record = this.openedRecord();
    if (!record || !isAnswerRecord(record) || this.isRefreshing()) return;

    this.isRefreshing.set(true);
    try {
      const intent = recordToIntent(record);
      const fresh = await this.nlSearch.replayAggregate(intent.operation, intent.filters, intent.limit);
      await this.answerHistory.refreshAnswer(record.id, fresh);
      this.analytics.trackSearchHistoryUsed({ action: 'refresh' });
      this.notifications.success(this.translationService.t('aiSearch.historyRefreshed'));
    } catch (error) {
      console.error('[AiSearchDialog] Refreshing the stored answer failed:', error);
      this.notifications.error(this.failedSave.words(error, this.translationService.t('aiSearch.historyRefreshFailed')));
    } finally {
      this.isRefreshing.set(false);
    }
  }

  togglePin(record: SearchRecord): void {
    void this.answerHistory.togglePin(record.id, !record.pinned);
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
        const index = this.historyPreview().findIndex(listed => listed.id === record.id);
        this.leaving.set({ id: record.id, index });
        try {
          await this.answerHistory.deleteAnswer(record.id);
          this.notifications.success(this.translationService.t('aiSearch.historyDeleted', { query: record.query }));
        } catch (error) {
          this.notifications.error(this.failedSave.words(error, this.translationService.t('aiSearch.historyDeleteFailed', { query: record.query })));
        }
      }
    });
  }

  /**
   * Hands focus on once a deleted record's row has left the preview: to the
   * delete of the row now in its place, else of the row before it, else to
   * the search box. The confirm gives focus back to the row's own delete,
   * which leaves with the row and drops focus to the document; only then does
   * it move, and focus the reader has put anywhere else stays there.
   */
  private focusPastDeleted(index: number): void {
    this.leaving.set(null);
    const deleteOf = (place: number) => `.history-list > li:nth-child(${place}) .history-delete`;
    focusWhenRendered(this.focus, [deleteOf(index + 1), deleteOf(index), 'input[matInput]'], {
      onlyIfDropped: true,
    });
  }

  seeAllHistory(): void {
    this.dialogRef.close();
    void this.router.navigate(['/search-history']);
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

  onEnter(event: Event): void {
    if (isImeComposition(event)) return;
    void this.submit();
  }

  applyFilters(filters: TransactionFilters): void {
    this.pendingFilters.apply(filters);
    void this.router.navigate(['/transactions']);
    this.dialogRef.close();
  }

  /** Human-readable summary chips for an interpreted filter set. */
  describeFilters(filters: TransactionFilters): string[] {
    const parts: string[] = [];
    if (filters.type) {
      parts.push(this.translationService.t(
        filters.type === 'expense' ? 'common.expense' : 'common.income'));
    }
    if (filters.categoryId) {
      parts.push(categoryDisplayName(
        this.categoryService.categories(), filters.categoryId, key => this.translationService.t(key)));
    }
    if (filters.goalId) {
      parts.push(this.goalName(filters.goalId));
    }
    if (filters.startDate || filters.endDate) {
      parts.push(this.periodLabel(filters));
    }
    if (filters.minAmount !== undefined) {
      parts.push(`≥ ${filters.minAmount}`);
    }
    if (filters.maxAmount !== undefined) {
      parts.push(`≤ ${filters.maxAmount}`);
    }
    if (filters.currency) {
      parts.push(filters.currency);
    }
    if (filters.searchQuery) {
      parts.push(`"${filters.searchQuery}"`);
    }
    return parts;
  }

  /**
   * An interpreted period: a closed one as the Date format's range, an
   * open end as an ellipsis inside the language's own range pattern.
   */
  periodLabel(filters: TransactionFilters): string {
    if (filters.startDate && filters.endDate) {
      return this.dateFormatService.formatRange(filters.startDate, filters.endDate);
    }
    const start = filters.startDate ? this.dateFormatService.formatDate(filters.startDate) : '…';
    const end = filters.endDate ? this.dateFormatService.formatDate(filters.endDate) : '…';
    return this.translationService.t('common.dateRange', { start, end });
  }

  goalName(goalId: string): string {
    const goal = this.goalService.goals().find(g => g.id === goalId)
      ?? this.fallbackGoals().find(g => g.id === goalId);
    return goal?.name ?? goalId;
  }

  /**
   * The goals signal is only published by getGoals() subscriptions (ADR
   * 0009), and this dialog opens from pages that never subscribe — after a
   * goal search there, goals() is still empty and the chip would show a
   * bare id. A cache-capable read (`listAll`) fills a local fallback
   * instead; the template reads both signals through goalName, so the chip
   * renders from cache and is corrected when the live signal warms.
   */
  private warmUpGoalNames(): void {
    if (this.goalService.goals().length > 0 || this.goalNamesRequested) return;
    this.goalNamesRequested = true;
    void this.goalService.listAll()
      .then(goals => this.fallbackGoals.set(goals))
      .catch(error => console.error('[AiSearchDialog] Loading goal names failed:', error));
  }

  fallbackNoticeKey(reason: 'offline' | 'noProvider' | 'error'): string {
    switch (reason) {
      case 'offline': return 'aiSearch.offlineFallback';
      case 'noProvider': return 'aiSearch.noProviderFallback';
      case 'error': return 'aiSearch.errorFallback';
    }
  }
}
