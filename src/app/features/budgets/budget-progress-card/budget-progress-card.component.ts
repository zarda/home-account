import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';

import { MatCardModule } from '@angular/material/card';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';

import { Budget, BudgetPeriod } from '../../../models';
import { CATEGORY_FALLBACK_COLOR, Category } from '../../../models';
import { getBudgetAlertSeverity } from '../../../core/utils/budget-alert.utils';
import { TranslationService } from '../../../core/services/translation.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { CategoryChipComponent } from '../../../shared/components/category-chip/category-chip.component';
import { FitTextDirective } from '../../../shared/directives/fit-text.directive';

@Component({
  selector: 'app-budget-progress-card',
  standalone: true,
  imports: [
    CategoryChipComponent,
    CommonModule,
    FitTextDirective,
    MatCardModule,
    MatProgressBarModule,
    MatIconModule,
    MatMenuModule,
    MatButtonModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './budget-progress-card.component.html',
  styleUrls: ['./budget-progress-card.component.scss']
})
export class BudgetProgressCardComponent {
  private translationService = inject(TranslationService);
  private currencyService = inject(CurrencyService);

  /** Modern Angular 21: signal-based inputs/outputs */
  budget = input.required<Budget>();
  category = input<Category | undefined>();

  protected readonly fallbackColor = CATEGORY_FALLBACK_COLOR;

  edit = output<void>();
  delete = output<void>();

  /**
   * True utilization — deliberately uncapped so overspend reads honestly
   * ("117%" next to "$50.49 over"), with a capped companion for the
   * progress bar's [value] binding.
   */
  percentage = computed(() => {
    const budget = this.budget();
    if (!budget || budget.amount === 0) return 0;
    return (budget.spent / budget.amount) * 100;
  });

  barValue = computed(() => Math.min(this.percentage(), 100));

  remaining = computed(() => {
    const budget = this.budget();
    return Math.max(budget.amount - budget.spent, 0);
  });

  isOverBudget = computed(() => {
    const budget = this.budget();
    return budget.spent > budget.amount;
  });

  alertSeverity = computed(() =>
    getBudgetAlertSeverity(this.percentage(), this.budget().alertThreshold)
  );

  /**
   * Bar, percentage text and status chip all derive from the one severity
   * above so the card can never send mixed signals for a single state. The
   * bar's tone is a class the stylesheet colours, and none under the
   * threshold.
   */
  barTone = computed((): 'near' | 'over' | null => {
    switch (this.alertSeverity()) {
      case 'exceeded':
        return 'over';
      case 'critical':
      case 'warning':
        return 'near';
      default:
        return null;
    }
  });

  /**
   * Critical shares the warning colour, as the bar does: the theme has no
   * orange text token, and the alert's own words name the severity.
   */
  statusClass = computed(() => {
    switch (this.alertSeverity()) {
      case 'exceeded':
        return 'text-error-text font-semibold';
      case 'critical':
      case 'warning':
        return 'text-warning-text';
      default:
        return 'text-success-text';
    }
  });

  showAlert = computed(() => this.alertSeverity() !== null);

  alertText = computed(() => {
    switch (this.alertSeverity()) {
      case 'exceeded':
        return this.translationService.t('budget.budgetExceeded');
      case 'critical':
        return this.translationService.t('budget.almostAtLimit');
      case 'warning':
        return this.translationService.t('budget.approachingLimit');
      default:
        return this.translationService.t('budget.approachingLimit');
    }
  });

  getPeriodLabel(period: BudgetPeriod): string {
    switch (period) {
      case 'weekly':
        return this.translationService.t('transactions.weekly');
      case 'monthly':
        return this.translationService.t('transactions.monthly');
      case 'yearly':
        return this.translationService.t('transactions.yearly');
      default:
        return this.translationService.t('transactions.monthly');
    }
  }

  /**
   * Delegates to the app-wide formatter so budget cards can never drift
   * from the canonical decimal rules ($93.10, never $93.1).
   */
  formatCurrency(amount: number): string {
    return this.currencyService.formatCurrency(amount, this.budget().currency);
  }

  getRemainingText(): string {
    const budget = this.budget();
    if (this.isOverBudget()) {
      const over = budget.spent - budget.amount;
      return this.translationService.t('budget.amountOver', { amount: this.formatCurrency(over) });
    }
    return this.translationService.t('budget.amountLeft', { amount: this.formatCurrency(this.remaining()) });
  }
}
