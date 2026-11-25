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

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';

import { RecurringService, INVALID_FREQUENCY_ERROR, RULE_ENDED_ERROR } from '../../../core/services/recurring.service';
import { CategoryService } from '../../../core/services/category.service';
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
import { NotificationService } from '../../../core/services/notification.service';
import { FocusContext, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';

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
    LocaleDatePipe,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recurring-transactions.component.html',
  styleUrl: './recurring-transactions.component.scss',
})
export class RecurringTransactionsComponent implements OnInit {
  private notifications = inject(NotificationService);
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
   * came before one (a listener that stopped).
   */
  private loadData(): void {
    this.recurringService.getRecurring()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (recurring) => {
          this.recurringTransactions.set(recurring);
          this.isLoading.set(false);
        },
        complete: () => this.isLoading.set(false)
      });

    this.categoryService.loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (categories) => this.categories.set(categories)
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
        // The refusal of a schedule that cannot advance (an interval below 1,
        // or a day, weekday or month outside its range) and the ended-rule
        // refusal each get their own copy naming the fix; every other
        // rejection (an unreadable schedule included) falls back to the
        // generic message, matching every other failed action on this page.
        const key = error instanceof Error && error.message === INVALID_FREQUENCY_ERROR
          ? 'settings.recurringResumeInvalidFrequency'
          : error instanceof Error && error.message === RULE_ENDED_ERROR
          ? 'settings.recurringResumeEnded'
          : 'settings.recurringResumeFailed';
        this.notifications.error(this.t(key));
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
        }).catch(() => {
          this.notifications.error(this.t('settings.recurringDeleteFailed'));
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
      width: '100%',
      maxWidth: '500px',
      data: {}
    });

    dialogRef.afterClosed().subscribe((result: CreateRecurringDTO | undefined) => {
      if (result) {
        this.recurringService.createRecurring(result).then(() => {
          const message = this.t('settings.recurringCreated');
          this.notifications.success(message);
        }).catch(() => {
          const message = this.t('settings.recurringCreateFailed');
          this.notifications.error(message);
        });
      }
    });
  }

  openEditDialog(recurring: RecurringTransaction): void {
    const dialogRef = this.dialog.open(RecurringFormDialogComponent, {
      width: '100%',
      maxWidth: '500px',
      data: { recurring }
    });

    dialogRef.afterClosed().subscribe((result: CreateRecurringDTO | undefined) => {
      if (result) {
        this.recurringService.updateRecurring(recurring.id, result).then(() => {
          const message = this.t('settings.recurringUpdated');
          this.notifications.success(message);
        }).catch(() => {
          const message = this.t('settings.recurringUpdateFailed');
          this.notifications.error(message);
        });
      }
    });
  }
}
