import { Injectable, Injector, inject } from '@angular/core';
import { locationSlotFrom, readTransactionSnapshot } from '../utils/import-dto.utils';
import { Timestamp } from '@angular/fire/firestore';

import {
  BACKUP_SCHEMA_VERSION,
  BACKUP_SECTIONS,
  ExportData,
  SUPPORTED_BACKUP_VERSIONS,
} from './export.service';
import { SaveLandedError, TransactionService } from './transaction.service';
import { CategoryService } from './category.service';
import { BudgetService } from './budget.service';
import { RecurringService } from './recurring.service';
import { InsightSnapshotService } from './insight-snapshot.service';
import { GoalService } from './goal.service';
import { SearchHistoryService } from './search-history.service';
import { SearchAnswerHistoryService } from './search-answer-history.service';
import { CategoryMemoryService } from './category-memory.service';
import { TagMemoryService } from './tag-memory.service';
import { ImportHistoryService } from './import-history.service';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import type { LedgerShareService } from './ledger-share.service';
import { markFullPass } from './ledger-journal';
import {
  Budget,
  Category,
  CategoryMemoryEntry,
  CreateTransactionDTO,
  Goal,
  ImportHistory,
  RecurringTransaction,
  SavedSearch,
  SearchRecord,
  TagMemoryEntry,
  Transaction,
  householdIndexPath,
} from '../../models';
import { parseDateInput } from '../utils/transaction-date.utils';
import type { HouseholdIndexData } from '../utils/household-index.utils';

/** Thrown when a backup's `version` is one this build cannot read. */
export const UNSUPPORTED_BACKUP_VERSION = 'UNSUPPORTED_BACKUP_VERSION';
/** Thrown when the file is not a backup at all. */
export const INVALID_BACKUP_FORMAT = 'INVALID_BACKUP_FORMAT';

/** A section a backup carries, named as the cascade step that erases it. */
export type BackupSection = (typeof BACKUP_SECTIONS)[number];

/** How many documents were written back, per section. */
export interface RestoreSummary {
  transactions: number;
  categories: number;
  budgets: number;
  recurring: number;
  goals: number;
  insightSnapshots: number;
  savedSearches: number;
  searchAnswers: number;
  categoryMemory: number;
  tagMemory: number;
  imports: number;
  /** Rows that could not be written, with the reason, for reporting. */
  skipped: { section: BackupSection; id: string; reason: string }[];
}

/** What a parsed backup contains, for the pre-restore preview. */
export interface BackupContents {
  version: string;
  exportDate: string;
  transactions: number;
  categories: number;
  budgets: number;
  recurring: number;
  goals: number;
  insightSnapshots: number;
  savedSearches: number;
  searchAnswers: number;
  categoryMemory: number;
  tagMemory: number;
  imports: number;
}

/** The live households a restore owes a full pass, and the account they are its memberships of. */
interface SharesOwed {
  userId: string;
  households: string[];
}

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (value && typeof value === 'object' && 'seconds' in value) {
    return new Date((value as { seconds: number }).seconds * 1000);
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return parseDateInput(value) ?? new Date();
  }
  return new Date();
}

function toTimestamp(value: unknown): Timestamp {
  return Timestamp.fromDate(toDate(value));
}

/**
 * Restores a full backup.
 *
 * Kept apart from ExportService's CSV import on purpose. The JSON restore used
 * to be squeezed through `ImportedTransaction`, a type built for bank CSV rows,
 * which is structurally why every non-transaction section was silently dropped
 * and why document ids could not survive: the shape had nowhere to put them.
 *
 * Three rules hold everywhere here:
 *
 * - **Write by the backup's own id.** Restoring the same file twice then
 *   overwrites the same documents instead of appending a second copy of every
 *   row, which used to double every balance, budget and chart while reporting
 *   success.
 * - **Stamp the current account, never the backup's.** The security rules
 *   require `userId == request.auth.uid` on create, and the service create
 *   paths already take it from auth — which is also what lets a backup be
 *   restored into a different account at all.
 * - **Merge into the document already there, do not replace it.** A backup
 *   cannot carry everything a live row holds: receipt images live in Storage
 *   and are reachable only through the transaction that names them, so a
 *   replacing write erased them and orphaned the bytes for good. Merging is
 *   what keeps them. The cost is stated rather than hidden: a restore can no
 *   longer *clear* a field the backup dropped, so a note or tag removed after
 *   the file was taken survives restoring that file. Everything a restore
 *   does write is either verbatim from the file (ids, rates, links, flags,
 *   `createdAt`) or recomputed from the restored ledger (`spent`,
 *   `linkedAmount`), with one exception stated rather than hidden:
 *   `setDocument` merges `updatedAt: Timestamp.now()` into every write it
 *   makes, so that one field does come from today. It is a stamp nothing
 *   reads for a figure, so restoring the same file twice still lands the same
 *   documents in every field that means anything.
 */
@Injectable({ providedIn: 'root' })
export class BackupRestoreService {
  private transactionService = inject(TransactionService);
  private categoryService = inject(CategoryService);
  private budgetService = inject(BudgetService);
  private recurringService = inject(RecurringService);
  private insightSnapshots = inject(InsightSnapshotService);
  private goalService = inject(GoalService);
  private searchHistory = inject(SearchHistoryService);
  private searchAnswers = inject(SearchAnswerHistoryService);
  private categoryMemory = inject(CategoryMemoryService);
  private tagMemory = inject(TagMemoryService);
  private importHistory = inject(ImportHistoryService);
  private firestore = inject(FirestoreService);
  private auth = inject(AuthService);
  private injector = inject(Injector);

  /**
   * Validate a parsed JSON file as a backup.
   *
   * `version` is checked rather than merely written: a file from a newer build
   * may carry sections this one would silently drop, and a half-restore is
   * worse than a refusal.
   */
  parse(raw: unknown): ExportData {
    if (!raw || typeof raw !== 'object') {
      throw new Error(INVALID_BACKUP_FORMAT);
    }
    const data = raw as Partial<ExportData>;
    if (!Array.isArray(data.transactions)) {
      throw new Error(INVALID_BACKUP_FORMAT);
    }

    const version = typeof data.version === 'string' ? data.version : '1.0';
    if (!(SUPPORTED_BACKUP_VERSIONS as readonly string[]).includes(version)) {
      throw new Error(UNSUPPORTED_BACKUP_VERSION);
    }

    return {
      transactions: data.transactions as Transaction[],
      categories: Array.isArray(data.categories) ? data.categories as Category[] : [],
      insightSnapshots: Array.isArray(data.insightSnapshots) ? data.insightSnapshots : [],
      budgets: Array.isArray(data.budgets) ? data.budgets as Budget[] : [],
      recurring: Array.isArray(data.recurring) ? data.recurring as RecurringTransaction[] : [],
      goals: Array.isArray(data.goals) ? data.goals as Goal[] : [],
      savedSearches: Array.isArray(data.savedSearches)
        ? data.savedSearches as SavedSearch[] : [],
      searchAnswers: Array.isArray(data.searchAnswers)
        ? data.searchAnswers as SearchRecord[] : [],
      categoryMemory: Array.isArray(data.categoryMemory)
        ? data.categoryMemory as CategoryMemoryEntry[] : [],
      tagMemory: Array.isArray(data.tagMemory) ? data.tagMemory as TagMemoryEntry[] : [],
      imports: Array.isArray(data.imports) ? data.imports as ImportHistory[] : [],
      exportDate: typeof data.exportDate === 'string' ? data.exportDate : '',
      version,
    };
  }

  /** What the file holds, for the confirmation dialog. */
  describe(data: ExportData): BackupContents {
    return {
      version: data.version,
      exportDate: data.exportDate,
      transactions: data.transactions.length,
      categories: data.categories.length,
      budgets: data.budgets?.length ?? 0,
      recurring: data.recurring?.length ?? 0,
      goals: data.goals?.length ?? 0,
      insightSnapshots: data.insightSnapshots?.length ?? 0,
      savedSearches: data.savedSearches?.length ?? 0,
      searchAnswers: data.searchAnswers?.length ?? 0,
      categoryMemory: data.categoryMemory?.length ?? 0,
      tagMemory: data.tagMemory?.length ?? 0,
      imports: data.imports?.length ?? 0,
    };
  }

  /**
   * Write every section back.
   *
   * Order matters. Categories first, so restored transactions resolve to
   * categories that exist — a restore onto a clean account used to leave every
   * transaction pointing at a category document that was never written.
   * Budgets after transactions, because createBudget recomputes `spent` from
   * the ledger and would otherwise compute it from an empty one. The import
   * history last, because each completed record names the rows it created and
   * those ids are checked against what the transactions loop actually wrote.
   *
   * The three per-collection caps — MAX_SEARCH_ANSWERS, MAX_RECENT_SEARCHES,
   * IMPORT_HISTORY_LIMIT — are enforced on their create paths, not here, so a
   * restore into a non-empty account can leave more rows than a cap allows.
   * That is deliberate: pruning here would delete rows the user just asked to
   * have back, and the two capped collections prune themselves on their next
   * ordinary write. The import limit bounds a subscription, not the stored
   * collection, so there is nothing there to exceed.
   */
  async restore(data: ExportData): Promise<RestoreSummary> {
    const summary: RestoreSummary = {
      transactions: 0, categories: 0, budgets: 0, recurring: 0, goals: 0, insightSnapshots: 0,
      savedSearches: 0, searchAnswers: 0, categoryMemory: 0, tagMemory: 0, imports: 0,
      skipped: [],
    };

    const skip = (section: BackupSection, id: string, error: unknown): void => {
      summary.skipped.push({
        section,
        id,
        reason: error instanceof Error ? error.message : 'Unknown error',
      });
    };

    const owed = await this.markSharesOwed();

    for (const category of data.categories) {
      if (category.isDefault) continue;
      try {
        await this.categoryService.addCategory({
          name: category.name,
          icon: category.icon,
          color: category.color,
          type: category.type,
          ...(category.parentId ? { parentId: category.parentId } : {}),
        }, { id: category.id, isActive: category.isActive ?? true, order: category.order });
        this.markSharesOwedAgain(owed);
        summary.categories++;
      } catch (error) {
        skip('categories', category.id, error);
      }
    }

    const affectedExpenseCategories = new Set<string>();

    for (const transaction of data.transactions) {
      try {
        const snapshot = readTransactionSnapshot(transaction);
        const dto: CreateTransactionDTO = {
          type: transaction.type,
          amount: transaction.amount,
          currency: transaction.currency,
          categoryId: transaction.categoryId,
          description: transaction.description,
          date: toDate(transaction.date),
          isRecurring: transaction.isRecurring ?? false,
          ...(transaction.note ? { note: transaction.note } : {}),
          ...(transaction.tags?.length ? { tags: transaction.tags } : {}),
          ...(transaction.period ? { period: transaction.period } : {}),
          ...locationSlotFrom(transaction.location),
          ...(transaction.recurringId ? { recurringId: transaction.recurringId } : {}),
          ...(transaction.splitGroupId ? { splitGroupId: transaction.splitGroupId } : {}),
        };
        await this.transactionService.addTransaction(dto, {
          id: transaction.id,
          merge: true,
          skipBudgetRecalc: true,
          createdAt: toTimestamp(transaction.createdAt),
          ...(snapshot ? { snapshot } : {}),
          ...(transaction.goalId
            ? {
              goalSnapshot: {
                goalId: transaction.goalId,
                goalAmount: typeof transaction.goalAmount === 'number'
                  ? transaction.goalAmount
                  : 0,
              },
            }
            : {}),
        });
        this.markSharesOwedAgain(owed);
        summary.transactions++;
        if (transaction.type === 'expense') {
          affectedExpenseCategories.add(transaction.categoryId);
        }
      } catch (error) {
        skip('transactions', transaction.id, error);
      }
    }

    for (const budget of data.budgets ?? []) {
      try {
        await this.budgetService.createBudget({
          categoryId: budget.categoryId,
          name: budget.name,
          amount: budget.amount,
          currency: budget.currency,
          period: budget.period,
          startDate: toDate(budget.startDate),
          alertThreshold: budget.alertThreshold,
          ...(budget.endDate ? { endDate: toDate(budget.endDate) } : {}),
        }, { id: budget.id, isActive: budget.isActive ?? true });
        summary.budgets++;
      } catch (error) {
        if (error instanceof SaveLandedError) {
          console.warn('[BackupRestore] Budget restored, with its spent amount not recalculated:', budget.id, error);
          summary.budgets++;
        } else {
          skip('budgets', budget.id, error);
        }
      }
    }

    for (const categoryId of affectedExpenseCategories) {
      try {
        await this.budgetService.recalculateBudgetsForCategory(categoryId);
      } catch (error) {
        console.warn('[BackupRestore] Budget recalculation failed for', categoryId, error);
      }
    }

    for (const rule of data.recurring ?? []) {
      try {
        await this.recurringService.createRecurring({
          name: rule.name,
          type: rule.type,
          amount: rule.amount,
          currency: rule.currency,
          categoryId: rule.categoryId,
          description: rule.description,
          frequency: rule.frequency,
          startDate: toDate(rule.startDate),
          ...(rule.endDate ? { endDate: toDate(rule.endDate) } : {}),
          ...(rule.remindDaysBefore != null
            ? { remindDaysBefore: rule.remindDaysBefore }
            : {}),
        }, {
          id: rule.id,
          isActive: rule.isActive ?? true,
          ...(rule.salt ? { salt: rule.salt } : {})
        });
        summary.recurring++;
      } catch (error) {
        skip('recurring', rule.id, error);
      }
    }

    for (const goal of data.goals ?? []) {
      try {
        await this.goalService.createGoal({
          kind: goal.kind,
          name: goal.name,
          targetAmount: goal.targetAmount,
          currency: goal.currency,
          ...(goal.targetDate ? { targetDate: toDate(goal.targetDate) } : {}),
          ...(goal.items?.length ? { items: goal.items } : {}),
          ...(goal.note ? { note: goal.note } : {}),
        }, {
          id: goal.id,
          contributedAmount: goal.contributedAmount ?? 0,
          isActive: goal.isActive ?? true,
        });
        summary.goals++;
      } catch (error) {
        skip('goals', goal.id, error);
      }
    }

    const linkedGoalIds = new Set<string>();
    for (const transaction of data.transactions) {
      if (transaction.goalId) linkedGoalIds.add(transaction.goalId);
    }
    for (const goal of data.goals ?? []) {
      linkedGoalIds.add(goal.id);
    }
    for (const goalId of linkedGoalIds) {
      try {
        await this.goalService.recomputeLinkedAmount(goalId);
      } catch (error) {
        skip('goals', goalId, error);
      }
    }

    for (const snapshot of data.insightSnapshots ?? []) {
      try {
        await this.insightSnapshots.restore({
          ...snapshot,
          generatedAt: toTimestamp(snapshot.generatedAt),
          createdAt: toTimestamp(snapshot.createdAt),
        });
        summary.insightSnapshots++;
      } catch (error) {
        skip('insightSnapshots', snapshot.id, error);
      }
    }

    for (const search of data.savedSearches ?? []) {
      try {
        await this.searchHistory.restore(search);
        summary.savedSearches++;
      } catch (error) {
        skip('savedSearches', search.id, error);
      }
    }

    for (const answer of data.searchAnswers ?? []) {
      try {
        await this.searchAnswers.restore(answer);
        summary.searchAnswers++;
      } catch (error) {
        skip('searchAnswers', answer.id, error);
      }
    }

    for (const entry of data.categoryMemory ?? []) {
      try {
        await this.categoryMemory.restore(entry);
        summary.categoryMemory++;
      } catch (error) {
        skip('categoryMemory', entry.merchantKey, error);
      }
    }

    for (const entry of data.tagMemory ?? []) {
      try {
        await this.tagMemory.restore(entry);
        summary.tagMemory++;
      } catch (error) {
        skip('tagMemory', entry.merchantKey, error);
      }
    }

    const unwritten = new Set(
      summary.skipped.filter(entry => entry.section === 'transactions').map(entry => entry.id)
    );
    for (const record of data.imports ?? []) {
      try {
        await this.importHistory.restore(this.pruneUnwrittenRows(record, unwritten));
        summary.imports++;
      } catch (error) {
        skip('imports', record.id, error);
      }
    }

    await this.reconcileShares(owed);
    return summary;
  }

  /**
   * Owes a full pass (ledger-journal.ts) to each live household in the
   * account's index (users/{uid}/households), before the restore writes
   * anything: a merged row keeps its share keys while its revealed fields
   * may change, and a restored category may change what a copy shows. The
   * mark outlives a restore that stops part-way, a device offline at its end
   * and a full pass that cannot start; the next sweep runs the pass and
   * clears it. Answers the households owed one, null for none. Never
   * rejects: a restore is not refused for want of a mark, and the weekly
   * full pass is the floor.
   */
  private async markSharesOwed(): Promise<SharesOwed | null> {
    try {
      const userId = this.auth.userId();
      if (!userId) return null;
      const index = await this.firestore.getCollection<HouseholdIndexData>(householdIndexPath(userId));
      const households = index.filter(entry => entry.endedAt === undefined).map(entry => entry.id);
      if (households.length === 0) return null;
      for (const hid of households) markFullPass(userId, hid);
      return { userId, households };
    } catch (error) {
      console.warn('[BackupRestore] The household index was not read; the copies wait for the weekly full pass', error);
      return null;
    }
  }

  /**
   * Marks the owed households again once a category or row write has
   * landed. A full pass that read the categories or listed the rows before
   * the write reached the server (a sweep in this tab or another) began
   * before this mark, so its end leaves it: the mark is cleared only by a
   * pass that sees the write, this restore's own last one or the next
   * sweep's.
   */
  private markSharesOwedAgain(owed: SharesOwed | null): void {
    if (!owed) return;
    for (const hid of owed.households) markFullPass(owed.userId, hid);
  }

  /**
   * The full pass markSharesOwed owed, run as the restore ends and awaited
   * (LedgerShareService.reconcileAll('restore')), so a finished restore has
   * its copies settled; it clears the marks. Only when a household is owed
   * one, and only by a dynamic import, so the sharing code stays out of the
   * initial bundle. Never rejects: the rows are written, and the marks keep
   * the pass owed to the next sweep.
   */
  private async reconcileShares(owed: SharesOwed | null): Promise<void> {
    if (!owed) return;
    try {
      const ledger = await this.ledgerShare();
      await ledger.reconcileAll('restore');
    } catch (error) {
      console.warn('[BackupRestore] The household copies were not reconciled; the next sweep runs the full pass', error);
    }
  }

  private async ledgerShare(): Promise<LedgerShareService> {
    const { LedgerShareService } = await import('./ledger-share.service');
    return this.injector.get(LedgerShareService);
  }

  /**
   * Drop the transaction ids this restore offered and could not write.
   *
   * `successCount` moves with them, because `transactionIds.length ===
   * successCount` is the field's stated contract and the history page reads
   * both. An id the file never carried is left alone: it was never offered to
   * this restore, so it is not a row the restore skipped — the account it is
   * being restored into may well hold it already.
   */
  private pruneUnwrittenRows(record: ImportHistory, unwritten: Set<string>): ImportHistory {
    const ids = record.transactionIds;
    if (!ids?.length || unwritten.size === 0) return record;

    const carried = ids.filter(id => !unwritten.has(id));
    if (carried.length === ids.length) return record;

    return { ...record, transactionIds: carried, successCount: carried.length };
  }

  /** The version this build writes, for the exporter. */
  get currentVersion(): string {
    return BACKUP_SCHEMA_VERSION;
  }
}
