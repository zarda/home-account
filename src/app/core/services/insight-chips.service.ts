import { DestroyRef, Injectable, Signal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from './auth.service';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { TransactionService } from './transaction.service';
import { TranslationService } from './translation.service';
import { CategoryTotal, RAG_TIER_CONFIGS, Transaction, TransactionFilters, baseCurrencyOf} from '../../models';
import { categoryDisplayName } from '../utils/category-display.utils';
import {
  computeAmountAnomalies,
  computeCategoryDeltas,
} from '../utils/spending-insight.utils';
import { groupExpensesByCategoryWithCounts } from '../utils/transaction-aggregation.utils';
import {
  DateWindow,
  dateOf,
  monthWindow,
} from '../utils/transaction-date.utils';
import { matchesTransactionWhere } from '../utils/transaction-query.utils';
import { errorCode, isRefused } from '../utils/firebase-error.utils';

export type InsightChipKind = 'anomaly' | 'newCategory' | 'topCategory';

export interface InsightChip {
  /** Stable identity for template tracking, e.g. `anomaly:food`. */
  id: string;
  kind: InsightChipKind;
  labelKey: string;
  labelParams: Record<string, string | number>;
  icon: string;
  /** The filter set applied when the chip is tapped. */
  filters: TransactionFilters;
}

/**
 * What the analysis found for one chip, before it is worded: the category is
 * kept as its id and named only when the chip is read.
 */
type InsightFinding = Omit<InsightChip, 'labelParams'> & { categoryId: string };

/** The expense rows of the chips' one read, with the bounds of last month and of this one. */
interface ChipRead {
  readonly rows: Transaction[];
  readonly previous: DateWindow;
  readonly monthStart: Date;
  readonly monthEnd: Date;
}

/**
 * Expense totals by category over the rows whose date `window` holds, as
 * `TransactionService.getPeriodCategoryTotals` answers for the same window: the window is the
 * clauses that query sends (`matchesTransactionWhere`, a Timestamp compared to the nanosecond), only
 * an expense row counts, each through `toBase`, summed in row order and left unrounded, a category
 * listed where its first row stands. Over the rows of a wider read, so a month the chips already hold
 * is folded from them rather than read again.
 */
export function periodCategoryTotals(
  rows: readonly Transaction[],
  window: DateWindow,
  toBase: (row: Transaction) => number,
): CategoryTotal[] {
  const filters: TransactionFilters = { startDate: window.start, endDate: window.end };
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.type !== 'expense' || !matchesTransactionWhere(row, filters)) continue;
    totals.set(row.categoryId, (totals.get(row.categoryId) ?? 0) + toBase(row));
  }
  return [...totals].map(([categoryId, total]) => ({ categoryId, total }));
}

/**
 * Turns the spending analysis behind the AI-insights grounding (amount
 * anomalies, category deltas, top category) into tappable quick-filter
 * chips for the current month. Pure local computation — no LLM involved —
 * so the chips are always on, independent of the RAG insights preference.
 *
 * Provided by InsightChipsComponent (page-scoped) so the live Firestore
 * subscriptions tear down when the Transactions page is left.
 */
@Injectable()
export class InsightChipsService {
  private transactionService = inject(TransactionService);
  private categoryService = inject(CategoryService);
  private currencyService = inject(CurrencyService);
  private translationService = inject(TranslationService);
  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  private static readonly MAX_CHIPS = 4;
  private static readonly MAX_ANOMALY_CHIPS = 2;
  /** A top-category chip needs at least this many transactions to matter. */
  private static readonly TOP_CATEGORY_MIN_COUNT = 3;

  /**
   * What the one read answered, with the months it is cut into; null until it answers, and once it
   * fails. A read that answered and then stops on a shutdown (`aborted`, as when the site's storage is
   * cleared under the open page) or a refusal (the sign-in it was opened under has ended) has not
   * failed: it keeps what it answered, as the dashboard's period reads do, so the chips stay.
   */
  private readonly read = signal<ChipRead | null>(null);

  /** The ids every chip leaves out: the rows the page hides while their delete waits. Handed in by `load`. */
  private exclude: Signal<ReadonlySet<string>> = signal<ReadonlySet<string>>(new Set());

  /**
   * The chips as found, before they are worded, over the rows read less the ids left out: a row the
   * page hides leaves every chip, last month's totals included, at once and with no read, and is back
   * on Undo the same way.
   */
  private readonly findings = computed<InsightFinding[]>(() => {
    const read = this.read();
    if (!read) return [];
    const exclude = this.exclude();
    const rows = exclude.size === 0 ? read.rows : read.rows.filter(row => !exclude.has(row.id));
    return this.findChips(rows, read.previous, read.monthStart, read.monthEnd);
  });

  /**
   * The chips as a reader sees them. The category inside each one is named
   * here, where it is read, and not when the chips were found: a name stored
   * then stays in the language and the catalog of categories of that moment,
   * while the sentence around it follows a language switch (ADR 0182). The
   * catalog version is read explicitly, so a switch renames the category even
   * when a `t` reads no signal of its own.
   */
  readonly chips = computed<InsightChip[]>(() => {
    this.translationService.translationsVersion();
    const categories = this.categoryService.categories();
    return this.findings().map(({ categoryId, ...chip }) => ({
      ...chip,
      labelParams: {
        category: categoryDisplayName(categories, categoryId, key => this.translationService.t(key)),
      },
    }));
  });
  readonly isLoading = signal<boolean>(false);

  /**
   * Reads the six months before this one and this one through one live read, and finds the chips over
   * its rows less the ids `exclude` holds, again whenever either moves.
   */
  load(exclude: Signal<ReadonlySet<string>> = signal<ReadonlySet<string>>(new Set())): void {
    this.exclude = exclude;
    const now = new Date();
    const { start: monthStart, end: monthEnd } = monthWindow(now);
    // Same trailing window the standard RAG tier uses for its anomaly baseline.
    const baselineMonths = RAG_TIER_CONFIGS.standard.baselineWindowMonths;
    const baselineStart = monthWindow(
      { year: now.getFullYear(), month: now.getMonth() - baselineMonths }).start;
    const previous = monthWindow({ year: now.getFullYear(), month: now.getMonth() - 1 });

    this.isLoading.set(true);
    let answered = false;
    this.transactionService.getExpensesInRange(baselineStart, monthEnd)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: rows => {
          answered = true;
          this.isLoading.set(false);
          this.read.set({ rows, previous, monthStart, monthEnd });
        },
        error: error => {
          if (answered && (isRefused(error) || errorCode(error) === 'aborted')) return;
          this.isLoading.set(false);
          this.read.set(null);
        },
      });
  }

  private findChips(
    baselineExpenses: Transaction[],
    previous: DateWindow,
    monthStart: Date,
    monthEnd: Date,
  ): InsightFinding[] {
    const currentExpenses = baselineExpenses.filter(t => dateOf(t) >= monthStart);
    if (currentExpenses.length === 0) {
      return [];
    }

    const baseCurrency = baseCurrencyOf(this.authService.currentUser());
    const toBase = (t: Transaction) => this.currencyService.amountInBase(t, baseCurrency);
    const monthFilters: TransactionFilters = {
      type: 'expense',
      startDate: monthStart,
      endDate: monthEnd,
    };

    const chips: InsightFinding[] = [];
    const usedCategories = new Set<string>();

    // Unusual amounts: one chip per anomalous category, largest amount first.
    const anomalies = computeAmountAnomalies(
      currentExpenses, baselineExpenses, toBase, RAG_TIER_CONFIGS.standard.anomalies);
    for (const anomaly of anomalies) {
      const categoryId = anomaly.transaction.categoryId;
      if (usedCategories.has(categoryId)) continue;
      usedCategories.add(categoryId);

      const filters: TransactionFilters = { ...monthFilters, categoryId };
      // minAmount filters raw native-currency amounts while the threshold is
      // in base currency; only narrow by amount when they are comparable.
      if (this.categoryAllInCurrency(currentExpenses, categoryId, baseCurrency)) {
        filters.minAmount = Math.floor(anomaly.threshold);
      }

      chips.push({
        id: `anomaly:${categoryId}`,
        kind: 'anomaly',
        labelKey: 'transactions.chipUnusual',
        categoryId,
        icon: 'trending_up',
        filters,
      });
      if (chips.length >= InsightChipsService.MAX_ANOMALY_CHIPS) break;
    }

    // First category that appeared this month without previous-period spending.
    const deltas = computeCategoryDeltas(
      currentExpenses,
      periodCategoryTotals(baselineExpenses, previous, toBase),
      toBase,
      RAG_TIER_CONFIGS.standard.categoryDeltas);
    const emerged = deltas.find(d => d.isNew && d.current > 0 && !usedCategories.has(d.categoryId));
    if (emerged) {
      usedCategories.add(emerged.categoryId);
      chips.push({
        id: `new:${emerged.categoryId}`,
        kind: 'newCategory',
        labelKey: 'transactions.chipNewCategory',
        categoryId: emerged.categoryId,
        icon: 'fiber_new',
        filters: { ...monthFilters, categoryId: emerged.categoryId },
      });
    }

    // Biggest spending category of the month, when it has enough activity.
    // The shared fold breaks an exact tie by category id, so a tie names the
    // same category on every load.
    const [top] = groupExpensesByCategoryWithCounts(currentExpenses, toBase);
    if (
      top &&
      top.total > 0 &&
      top.count >= InsightChipsService.TOP_CATEGORY_MIN_COUNT &&
      !usedCategories.has(top.categoryId)
    ) {
      chips.push({
        id: `top:${top.categoryId}`,
        kind: 'topCategory',
        labelKey: 'transactions.chipTopCategory',
        categoryId: top.categoryId,
        icon: 'leaderboard',
        filters: { ...monthFilters, categoryId: top.categoryId },
      });
    }

    return chips.slice(0, InsightChipsService.MAX_CHIPS);
  }

  private categoryAllInCurrency(
    expenses: Transaction[],
    categoryId: string,
    currency: string,
  ): boolean {
    return expenses
      .filter(t => t.categoryId === categoryId)
      .every(t => t.currency === currency);
  }
}
