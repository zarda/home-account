import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';

import { RecurringService, INVALID_FREQUENCY_ERROR, RULE_ENDED_ERROR } from '../../../core/services/recurring.service';
import { CategoryService } from '../../../core/services/category.service';
import { StaleReadsService } from '../../../core/services/stale-reads.service';
import { TranslationService } from '../../../core/services/translation.service';
import { CATEGORY_FALLBACK_COLOR, RecurringTransaction, Category, CreateRecurringDTO } from '../../../models';
import { toDate } from '../../../core/utils/transaction-date.utils';
import { categoryDisplayName } from '../../../core/utils/category-display.utils';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { RecurringFormDialogComponent } from './recurring-form-dialog/recurring-form-dialog.component';
import { LocaleDatePipe } from '../../../shared/pipes/locale-date.pipe';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { AmountDisplayComponent } from '../../../shared/components/amount-display/amount-display.component';
import { CategoryChipComponent } from '../../../shared/components/category-chip/category-chip.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  pageHeadingOf,
} from '../../../shared/utils/focus-when-rendered';
import { dialogSize } from '../../../core/config/dialog.config';

@Component({
  selector: 'app-recurring-transactions',
  standalone: true,
  imports: [
    LoadingSpinnerComponent,
    AmountDisplayComponent,
    CategoryChipComponent,
    CommonModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatChipsModule,
    EmptyStateComponent,
    LoadFailedComponent,
    LocaleDatePipe,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recurring-transactions.component.html',
  styleUrl: './recurring-transactions.component.scss',
})
export class RecurringTransactionsComponent implements OnInit {
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private staleReads = inject(StaleReadsService);
  private recurringService = inject(RecurringService);
  private categoryService = inject(CategoryService);
  private translationService = inject(TranslationService);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: this.destroyRef,
  };

  /**
   * The rule a confirmed delete takes off the grid, and its card's place
   * among the cards, from the confirm until the rules come back without it.
   */
  private readonly leaving = signal<{ id: string; index: number } | null>(null);

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translationService.t(key, params);
  }

  recurringTransactions = signal<RecurringTransaction[]>([]);
  categories = signal<Category[]>([]);
  isLoading = signal(true);

  /**
   * Whether the rules read failed before it answered (#564): the tab says
   * so, with a Retry, in place of the empty state.
   */
  readonly loadFailed = signal(false);

  private rulesSub?: Subscription;
  private categoriesSub?: Subscription;

  constructor() {
    effect(() => {
      const leaving = this.leaving();
      if (!leaving || this.recurringTransactions().some(rule => rule.id === leaving.id)) return;
      untracked(() => this.focusPastDeleted(leaving.index));
    });
  }

  ngOnInit(): void {
    this.loadData();
  }

  /**
   * Holds the live rules and categories until the page goes: both reads stay
   * open while their listeners live, so without the destroy hook a closed
   * settings page would keep its listeners for the rest of the session. The
   * spinner falls with the first list of rules, or with a completion that
   * came before one (a listener that stopped). The service ends a stopped
   * read as a completion, and says inside it whether the stop was a failure
   * (lastStopFailed); one that came before the first list is owned up to.
   * `retried` marks the reads a Retry opened: they replace the ones before
   * them, and the landing of the rules hands focus on.
   */
  private loadData(retried = false): void {
    let answered = false;
    this.rulesSub?.unsubscribe();
    this.categoriesSub?.unsubscribe();
    this.isLoading.set(true);
    this.rulesSub = this.recurringService.getRecurring()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (recurring) => {
          const first = !answered;
          answered = true;
          this.recurringTransactions.set(recurring);
          this.isLoading.set(false);
          if (first && retried) this.focusAfterRetry();
        },
        complete: () => {
          this.loadFailed.set(!answered && !!this.recurringService.lastStopFailed);
          this.isLoading.set(false);
          if (!answered && retried) this.focusAfterRetry();
        }
      });

    this.categoriesSub = this.categoryService.loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (categories) => this.categories.set(categories)
      });
  }

  /**
   * The rules read as the shell's *Refresh* and *Retry* reach it while it stands
   * failed: run again, on a new listener, as a first load runs.
   */
  private readonly failedRules = this.staleReads.registerFailed({
    stands: () => this.loadFailed(),
    reopen: retried => {
      this.loadFailed.set(false);
      this.loadData(retried);
    },
  });

  /** Opens the rules read again, and with it every other read of the app that stopped. */
  retry(): void {
    this.holdFocusOnPageHeading();
    this.staleReads.reopenStopped(this.failedRules);
  }

  /**
   * The hold the last Retry made (holdFocusWhenRendered), for the landing
   * after the read to end: it knows whether focus on the heading is still
   * the hold's or the reader's own, and where the press was made. Null when
   * Retry was not pressed, or the tab is
   * drawn outside a page.
   */
  private hold: FocusHold | null = null;

  /**
   * Stands focus on the heading of the page this tab is drawn in as the
   * Retry leaves with focus on it, until the read lands and hands focus on
   * (focusAfterRetry). The tab has no heading of its own. The heading is looked
   * for at the press, not at construction: a tab's body is attached to the
   * page only while its tab is the one shown. Called before the read is
   * opened: one that answers as it is subscribed to queues both landings for
   * one render, and they run in the order they were queued. The page is not
   * scrolled to its heading, and focus the reader holds anywhere else stays
   * there.
   */
  private holdFocusOnPageHeading(): void {
    const heading = pageHeadingOf(this.focus.host);
    this.hold?.release();
    this.hold = heading && holdFocusWhenRendered(this.focus, heading);
  }

  /**
   * Once the read a Retry opened has landed, focus, held on the page's
   * heading meanwhile, goes to the first card's menu button; with no rule, to the
   * empty state's Add recurring; and to the Retry again if the read failed
   * again. Focus the reader has put anywhere else stays there, and so does
   * focus the reader put on the heading themselves or came back to it with.
   * The hold is let go as the landing is queued, so no later landing moves
   * focus from the heading. A landing out of view is focused where it
   * stands while the place the Retry was pressed from is still in view.
   */
  private focusAfterRetry(): void {
    const held = this.hold;
    this.hold = null;
    focusWhenRendered(this.focus, ['.recurring-grid .action-btn', 'app-empty-state button', '.load-failed-landing'], {
      onlyIfDropped: true,
      held,
    });
  }

  getCategoryName(categoryId: string): string {
    return categoryDisplayName(this.categories(), categoryId, key => this.translationService.t(key));
  }

  getCategoryIcon(categoryId: string): string {
    const category = this.categories().find(c => c.id === categoryId);
    return category?.icon || 'category';
  }

  getCategoryColor(categoryId: string): string {
    const category = this.categories().find(c => c.id === categoryId);
    return category?.color || CATEGORY_FALLBACK_COLOR;
  }

  getFrequencyText(recurring: RecurringTransaction): string {
    return this.recurringService.getFrequencyText(recurring.frequency);
  }

  /**
   * The rule's pointer as a date, or null when the stored value is not a
   * timestamp the readers can make sense of. A restore or a hand edit can
   * leave it holding anything, and this page is the route back for such a
   * rule, so the card has to keep rendering without it.
   */
  nextOccurrenceDate(recurring: RecurringTransaction): Date | null {
    return toDate(recurring.nextOccurrence);
  }

  async toggleActive(recurring: RecurringTransaction): Promise<void> {
    if (recurring.isActive) {
      await this.recurringService.pauseRecurring(recurring.id);
      const message = this.t('settings.recurringPaused');
      this.notifications.success(message);
    } else {
      try {
        await this.recurringService.resumeRecurring(recurring.id);
        this.notifications.success(this.t('settings.recurringResumed'));
      } catch (error) {
        const key = error instanceof Error && error.message === INVALID_FREQUENCY_ERROR
          ? 'settings.recurringResumeInvalidFrequency'
          : error instanceof Error && error.message === RULE_ENDED_ERROR
          ? 'settings.recurringResumeEnded'
          : 'settings.recurringResumeFailed';
        this.notifications.error(this.failedSave.words(error, this.t(key)));
      }
    }
  }

  deleteRecurring(recurring: RecurringTransaction): void {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('settings.deleteRecurringTitle'),
        message: this.t('settings.deleteRecurringMessage', { name: recurring.name }),
        confirmLabel: this.t('common.delete'),
        confirmColor: 'warn',
      }
    });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (confirmed) {
        const index = this.recurringTransactions().findIndex(rule => rule.id === recurring.id);
        this.leaving.set({ id: recurring.id, index });
        this.recurringService.deleteRecurring(recurring.id).then(() => {
          const message = this.t('settings.recurringDeleted');
          this.notifications.success(message);
        }).catch((error: unknown) => {
          this.notifications.error(this.failedSave.words(error, this.t('settings.recurringDeleteFailed')));
        });
      }
    });
  }

  /**
   * Hands focus on once a deleted rule's card has left the grid: to the menu
   * button of the card now in its place, else of the card before it, else to
   * the empty state's Add recurring. The confirm gives focus back to the
   * card's own menu button, which leaves with the card and drops focus to the
   * document; only then does it move, and focus the reader has put anywhere
   * else stays there.
   */
  private focusPastDeleted(index: number): void {
    this.leaving.set(null);
    const menuOf = (place: number) => `.recurring-grid > :nth-child(${place}) .action-btn`;
    focusWhenRendered(this.focus, [menuOf(index + 1), menuOf(index), 'app-empty-state button'], {
      onlyIfDropped: true,
    });
  }

  openAddDialog(): void {
    const dialogRef = this.dialog.open(RecurringFormDialogComponent, {
      ...dialogSize('form'),
      data: {}
    });

    dialogRef.afterClosed().subscribe((result: CreateRecurringDTO | undefined) => {
      if (result) {
        this.recurringService.createRecurring(result).then(() => {
          const message = this.t('settings.recurringCreated');
          this.notifications.success(message);
        }).catch((error: unknown) => {
          const message = this.failedSave.words(error, this.t('settings.recurringCreateFailed'));
          this.notifications.error(message);
        });
      }
    });
  }

  openEditDialog(recurring: RecurringTransaction): void {
    const dialogRef = this.dialog.open(RecurringFormDialogComponent, {
      ...dialogSize('form'),
      data: { recurring }
    });

    dialogRef.afterClosed().subscribe((result: CreateRecurringDTO | undefined) => {
      if (result) {
        this.recurringService.updateRecurring(recurring.id, result).then(() => {
          const message = this.t('settings.recurringUpdated');
          this.notifications.success(message);
        }).catch((error: unknown) => {
          const message = this.failedSave.words(error, this.t('settings.recurringUpdateFailed'));
          this.notifications.error(message);
        });
      }
    });
  }
}
