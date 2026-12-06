import { ChangeDetectionStrategy, Component, Input, computed, inject, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

import { MatIconModule } from '@angular/material/icon';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatExpansionModule } from '@angular/material/expansion';

import { CATEGORY_FALLBACK_COLOR, Transaction, Category } from '../../../models';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { CurrencyService } from '../../../core/services/currency.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { TranslationService } from '../../../core/services/translation.service';
import { groupByCategoryAndType } from '../../../core/utils/transaction-aggregation.utils';
import { categoryNameOrUnknown } from '../../../core/utils/category-display.utils';
import { LocaleCurrencyPipe } from '../../../shared/pipes/locale-currency.pipe';
import { LocaleDatePipe } from '../../../shared/pipes/locale-date.pipe';
import { LocaleNumberPipe } from '../../../shared/pipes/locale-number.pipe';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { CategoryChipComponent } from '../../../shared/components/category-chip/category-chip.component';
import { AmountDisplayComponent } from '../../../shared/components/amount-display/amount-display.component';
import { FitTextDirective } from '../../../shared/directives/fit-text.directive';
import { SpendingChartComponent } from '../../dashboard/spending-chart/spending-chart.component';

interface CategoryBreakdown {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  total: number;
  percentage: number;
  transactionCount: number;
  averageAmount: number;
}

@Component({
  selector: 'app-category-breakdown',
  standalone: true,
  imports: [
    AmountDisplayComponent,
    CategoryChipComponent,
    SpendingChartComponent,
    CommonModule,
    MatIconModule,
    MatButtonToggleModule,
    MatExpansionModule,
    EmptyStateComponent,
    LocaleCurrencyPipe,
    LocaleDatePipe,
    LocaleNumberPipe,
    TranslatePipe,
    FitTextDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category-breakdown.component.html',
  styleUrl: './category-breakdown.component.scss',
})
export class CategoryBreakdownComponent {
  private currencyService = inject(CurrencyService);
  translationService = inject(TranslationService);
  private quickAdd = inject(QuickAddService);

  @Input() set transactions(value: Transaction[]) {
    this._transactions.set(value);
  }

  @Input() set categories(value: Category[]) {
    this._categories.set(value);
  }

  @Input() set currency(value: string) {
    this._currency.set(value);
  }

  /**
   * Forwarded from the reused donut; the reports page owns the navigation.
   * Carries the active toggle state, because the donut renders whichever side
   * is selected and knows nothing about it.
   */
  categoryActivated = output<{ categoryId: string; type: 'expense' | 'income' }>();

  onChartCategoryActivated(categoryId: string): void {
    this.categoryActivated.emit({ categoryId, type: this.selectedType() });
  }

  private _transactions = signal<Transaction[]>([]);
  private _categories = signal<Category[]>([]);
  private _currency = signal('USD');

  /**
   * The base currency the reports page passes in: the totals and averages
   * here are shown in it, and a listed transaction in its own.
   */
  get currencyCode(): string {
    return this._currency();
  }

  /** Use signal for selectedType so computed signals react to changes */
  selectedType = signal<'expense' | 'income'>('expense');

  /**
   * Base-currency value of a transaction for this tab's totals. Reads the
   * write-time snapshot (docs/money-snapshots.md) rather than converting at
   * today's rate, so this tab and the exported report of the same period
   * total the same way.
   */
  private toBaseCurrency(t: Transaction): number {
    return this.currencyService.amountInBase(t, this._currency());
  }

  /**
   * The rows on the side the toggle selects, expense or income: every total,
   * panel and donut slice here counts only these.
   */
  filteredTransactions = computed(() => {
    return this._transactions().filter(t => t.type === this.selectedType());
  });

  /** Total for selected type (using dynamic conversion) */
  total = computed(() => {
    return this.filteredTransactions().reduce((sum, t) => sum + this.toBaseCurrency(t), 0);
  });

  /**
   * Category breakdown, through the shared fold: each total rounded to cents,
   * largest first, a tie by category id. Rows arrive date-descending, so a
   * local fold listed a tie by whichever row was newest (#488). The input
   * holds the selected side only, so every row comes back on that side.
   */
  categoryBreakdown = computed<CategoryBreakdown[]>(() => {
    const categories = this._categories();
    const total = this.total();

    return groupByCategoryAndType(this.filteredTransactions(), t => this.toBaseCurrency(t))
      .map(row => {
        const category = categories.find(c => c.id === row.categoryId);
        return {
          categoryId: row.categoryId,
          name: categoryNameOrUnknown(category?.name, key => this.translationService.t(key)),
          icon: category?.icon || 'category',
          color: category?.color || CATEGORY_FALLBACK_COLOR,
          total: row.total,
          percentage: total > 0 ? (row.total / total) * 100 : 0,
          transactionCount: row.count,
          averageAmount: row.total / row.count,
        };
      });
  });

  /** Get transactions for a specific category */
  getTransactionsForCategory(categoryId: string): Transaction[] {
    return this.filteredTransactions()
      .filter(t => t.categoryId === categoryId)
      .sort((a, b) => b.date.toDate().getTime() - a.date.toDate().getTime())
      .slice(0, 5);
  }

  hasData = computed(() => this.filteredTransactions().length > 0);

  /**
   * Feed the reused donut: map breakdown rows into the CategoryTotal shape it
   * expects, and pass the raw categories through so it can resolve names/colors.
   */
  chartTotals = computed(() =>
    this.categoryBreakdown().map(c => ({
      categoryId: c.categoryId,
      total: c.total,
      count: c.transactionCount,
    }))
  );

  chartCategories = computed(() => this._categories());

  /** Opens the add form from the empty state, through the app's one quick-add seam. */
  addTransaction(): void {
    this.quickAdd.openAddTransaction();
  }
}
