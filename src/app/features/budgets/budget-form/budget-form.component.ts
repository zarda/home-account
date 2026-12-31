import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSliderModule } from '@angular/material/slider';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDatepicker, MatDatepickerInput, MatDatepickerToggle } from '@angular/material/datepicker';
import { RelabelOpenCalendarDirective } from '../../../shared/directives/relabel-open-calendar.directive';

import { BudgetService } from '../../../core/services/budget.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from '../../../core/services/notification.service';
import { SaveLandedError } from '../../../core/services/transaction.service';
import { joinSentences } from '../../../core/utils/import-review.utils';
import { pendingSave } from '../../../core/utils/pending-save';
import { Budget, CreateBudgetDTO, BudgetPeriod, baseCurrencyOf} from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { CategoryGlyphPipe } from '../../../shared/pipes/category-glyph.pipe';
import { DialogHeaderComponent } from '../../../shared/components/dialog-header/dialog-header.component';

export interface BudgetFormDialogData {
  mode: 'add' | 'edit';
  budget?: Budget;
}

/**
 * The budget dialog. Its period and start date share a row on a `calc(9.5rem + 56px)` basis each,
 * 9.5rem being en's *Start Date (Optional)* in the app's face and 56px the field's inset and
 * calendar button (docs/ui-overflow.md G1), so a longer `budget.startDateOptional` in any catalog
 * re-measures the 9.5.
 *
 * Its actions row's top edge is coloured from this component's stylesheet, not styles.scss:
 * Material's dialog container draws it transparent from a sheet that loads after styles.scss, and
 * the component's encapsulated rule outranks that one.
 */
@Component({
  selector: 'app-budget-form',
  standalone: true,
  imports: [
    DialogHeaderComponent,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSliderModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatDatepicker,
    RelabelOpenCalendarDirective,
    MatDatepickerInput,
    MatDatepickerToggle,
    TranslatePipe,
    CategoryGlyphPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './budget-form.component.html',
  styleUrl: './budget-form.component.scss'
})
export class BudgetFormComponent implements OnInit {
  private fb = inject(FormBuilder);
  private dialogRef = inject(MatDialogRef<BudgetFormComponent>);
  data: BudgetFormDialogData = inject(MAT_DIALOG_DATA);
  private budgetService = inject(BudgetService);
  private categoryService = inject(CategoryService);
  private currencyService = inject(CurrencyService);
  private authService = inject(AuthService);
  private translationService = inject(TranslationService);
  private analytics = inject(AnalyticsService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);

  form!: FormGroup;
  isSubmitting = signal(false);
  /**
   * The words for a save whose write waits for a connection. The submit
   * button stays enabled while it saves, so focus is not dropped from it, and
   * a second press is turned away in `onSubmit`.
   */
  readonly pending = pendingSave({ submitting: this.isSubmitting });
  /** True once Cancel or the header's close has closed the form; a save still out then raises no notice. */
  private closedUnsaved = false;
  private categoryIdSignal = signal<string>('');

  currencies = this.currencyService.getSupportedCurrencies();
  expenseCategories = this.categoryService.expenseCategories;

  /** Computed signal for selected category (used by mat-select-trigger) */
  selectedCategory = computed(() => {
    const categoryId = this.categoryIdSignal();
    if (!categoryId) return null;
    return this.expenseCategories().find(c => c.id === categoryId) || null;
  });

  get periods(): { value: BudgetPeriod; label: string }[] {
    return [
      { value: 'weekly', label: this.translationService.t('transactions.weekly') },
      { value: 'monthly', label: this.translationService.t('transactions.monthly') },
      { value: 'yearly', label: this.translationService.t('transactions.yearly') }
    ];
  }

  /**
   * Holds a categories read of its own for as long as it is open, even when a
   * list is already cached, so the category picker follows a category another
   * device adds while the form is up. The read ends with the form.
   */
  constructor() {
    this.categoryService.loadCategories().pipe(takeUntilDestroyed()).subscribe();
  }

  ngOnInit(): void {
    this.initForm();
  }

  private initForm(): void {
    const budget = this.data.budget;
    const defaultCurrency = baseCurrencyOf(this.authService.currentUser());

    const startDate = budget?.startDate?.toDate() || null;

    this.form = this.fb.group({
      name: [budget?.name || '', Validators.required],
      categoryId: [budget?.categoryId || '', Validators.required],
      amount: [budget?.amount || '', [Validators.required, Validators.min(0.01)]],
      currency: [budget?.currency || defaultCurrency, Validators.required],
      period: [budget?.period || 'monthly', Validators.required],
      startDate: [startDate],
      alertThreshold: [budget?.alertThreshold || 80]
    });

    this.categoryIdSignal.set(budget?.categoryId || '');
    this.form.get('categoryId')?.valueChanges.subscribe((categoryId) => {
      this.categoryIdSignal.set(categoryId || '');
    });
  }

  formatThreshold(value: number): string {
    return `${value}%`;
  }

  /**
   * Sends `budget_create` only once the new budget's write has resolved, so a budget that failed to
   * save is not counted as one the user created.
   *
   * Offline the write is queued and its promise stays pending, so the form may be closed before it
   * resolves. The write then lands, or fails, with the form gone: closing it a second time does
   * nothing, and a failure is still reported, since the budget the reader was told would be saved
   * was not. A save that closes the form says what was saved, by the budget's own name; one that
   * lands after Cancel closed the form says nothing more, Cancel having said it would be saved.
   *
   * A write that landed while the recalculation of `spent` after it failed (SaveLandedError) is a
   * save made: the form closes and counts the budget as it does after any save, since a second
   * press of Save would create a second budget, and the notice adds that the spent amount was not
   * updated. *Couldn't save budget …* is said only of a write that did not land, and names the
   * budget by the name that was submitted, read before the write and not from the field after it.
   */
  async onSubmit(): Promise<void> {
    if (this.form.invalid || this.isSubmitting()) return;

    this.isSubmitting.set(true);
    const name = String(this.form.value.name ?? '').trim();
    let spentOwed = false;

    try {
      const formValue = this.form.value;

      const budgetData: CreateBudgetDTO = {
        name: formValue.name.trim(),
        categoryId: formValue.categoryId,
        amount: parseFloat(formValue.amount),
        currency: formValue.currency,
        period: formValue.period,
        alertThreshold: formValue.alertThreshold
      };

      if (formValue.startDate) {
        budgetData.startDate = formValue.startDate;
      }

      try {
        if (this.data.mode === 'add') {
          await this.budgetService.createBudget(budgetData);
        } else if (this.data.budget) {
          await this.budgetService.updateBudget(this.data.budget.id, budgetData);
        }
      } catch (error) {
        if (!(error instanceof SaveLandedError)) throw error;
        console.warn('[BudgetForm] Saved, with its spent amount not recalculated:', error);
        spentOwed = true;
      }
      if (this.data.mode === 'add') this.analytics.trackBudgetCreate();

      this.dialogRef.close(true);
      if (!this.closedUnsaved) {
        const t = (key: string, params?: Record<string, string | number>) => this.translationService.t(key, params);
        const saved = t(this.data.mode === 'add' ? 'budget.created' : 'budget.saved', { name });
        if (spentOwed) {
          this.notifications.success(joinSentences(t, saved, t('budget.spentNotUpdated')), {
            durationMs: NOTIFICATION_DURATION_MS.success + NOTICE_MS_PER_EXTRA_SENTENCE,
          });
        } else {
          this.notifications.success(saved);
        }
      }
    } catch (error) {
      console.error('[BudgetForm] Save failed:', error);
      this.notifications.error(this.failedSave.words(error, this.translationService.t('budget.saveFailed', { name })));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  /**
   * Cancel and the header's close. Closing does not take back a write that is already queued, so
   * while one waits for a connection the reader is told it will still be saved.
   */
  onCancel(): void {
    this.pending.closedWhileWaiting(this.translationService.t('budget.savedWhenOnline'));
    this.closedUnsaved = true;
    this.dialogRef.close(false);
  }
}
