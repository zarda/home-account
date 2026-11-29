import { Timestamp } from '@angular/fire/firestore';

/**
 * The union is derived from the tuple so the two cannot drift: anything that
 * has to enumerate the periods at runtime — the CSV importer, the form's
 * picker — reads BUDGET_PERIODS rather than pinning the list a second time.
 */
export const BUDGET_PERIODS = ['weekly', 'monthly', 'yearly'] as const;

export type BudgetPeriod = typeof BUDGET_PERIODS[number];

export function isBudgetPeriod(value: unknown): value is BudgetPeriod {
  return typeof value === 'string' && (BUDGET_PERIODS as readonly string[]).includes(value);
}

export interface Budget {
  id: string;
  userId: string;
  categoryId: string;
  name: string;
  amount: number;
  currency: string;
  period: BudgetPeriod;
  startDate: Timestamp;
  endDate?: Timestamp;
  spent: number;
  /**
   * The dayKey of the period start `spent` was computed for. Absent on docs written before the field
   * existed, which read as stale.
   */
  spentPeriod?: string;
  isActive: boolean;
  alertThreshold: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface BudgetSummary {
  budgetId: string;
  period: string;
  totalBudget: number;
  totalSpent: number;
  remaining: number;
  percentUsed: number;
  transactions: number;
}

export type BudgetAlertSeverity = 'warning' | 'critical' | 'exceeded';

export interface BudgetAlert {
  budgetId: string;
  budgetName: string;
  percentUsed: number;
  remaining: number;
  severity: BudgetAlertSeverity;
  /**
   * The budget's `spentPeriod`, carried so a consumer that must not repeat itself has a period to scope
   * that decision to. Absent where the budget was written before the field existed.
   */
  spentPeriod?: string;
}

export interface CreateBudgetDTO {
  categoryId: string;
  name: string;
  amount: number;
  currency: string;
  period: BudgetPeriod;
  startDate?: Date;
  endDate?: Date;
  alertThreshold?: number;
}
