import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { AppLockService } from './app-lock.service';
import { OfflineQueueService } from './offline-queue.service';
import { TransactionService } from './transaction.service';
import { CategoryService } from './category.service';
import { BudgetService } from './budget.service';
import { RecurringService } from './recurring.service';
import { SearchHistoryService } from './search-history.service';
import { SearchAnswerHistoryService } from './search-answer-history.service';
import { CategoryMemoryService } from './category-memory.service';
import { TagMemoryService } from './tag-memory.service';
import { GoalService } from './goal.service';
import { ImportHistoryService } from './import-history.service';
import { InsightSnapshotService } from './insight-snapshot.service';
import { ProviderKeyService } from './provider-key.service';
import { FeedbackService } from './feedback.service';
import { SecurityLogService } from './security-log.service';
import { ShareIntakeService } from './share-intake.service';
import { FirestoreService } from './firestore.service';
import { HouseholdService } from './household.service';
import { clearReminderDeviceState } from './reminder.service';
import { clearWeeklyRecapDeviceState } from '../utils/weekly-recap.utils';

/**
 * Every step the cascade can report a failure for, in execution order.
 *
 * A list rather than a bare union because the data hub's catalogue is checked
 * against it: a new stored kind has to be given a door, or an explicit reason
 * for not having one, and only a runtime list can enforce that.
 */
export const DELETION_STEPS = [
  'reauth',
  'appLock',
  'offlineQueue',
  'shareStash',
  'reminders',
  'weeklyRecap',
  'household',
  'transactions',
  'categories',
  'budgets',
  'recurring',
  'goals',
  'savedSearches',
  'searchAnswers',
  'categoryMemory',
  'tagMemory',
  'imports',
  'insightSnapshots',
  'secrets',
  'feedback',
  'securityEvents',
  'userDoc',
  'authUser'
] as const;

export type DeletionStep = (typeof DELETION_STEPS)[number];

export interface DeletionReport {
  ok: boolean;
  failed: { step: DeletionStep; error: unknown }[];
}

/**
 * Permanent account erasure as a client-side cascade: the household
 * memberships and the invites to and from the account, every users/{uid}
 * subcollection, the receipts in Storage (swept per transaction), the
 * device-local state keyed by the uid, the user document, and finally the
 * Firebase Auth user. No server code runs a step of it: the Firestore rules
 * grant only the owner, so the signed-in session is the one principal that
 * can do this work. The two household clean-up triggers (ADR 0161) fire on
 * the member and household deletes this cascade makes and sweep what those
 * leave behind, but only as a backstop: nothing here waits on them, and the
 * cascade is complete without them.
 *
 * Best-effort by design: a mid-cascade failure (offline, revoked token)
 * reports the failed steps and leaves the session signed in so the user can
 * retry; every sweep is idempotent. The auth user is only deleted once every
 * cloud step succeeded, because deleting it earlier would sign the session
 * out and strand whatever rows remain behind owner-only rules.
 */
@Injectable({ providedIn: 'root' })
export class AccountDeletionService {
  private authService = inject(AuthService);
  private appLock = inject(AppLockService);
  private offlineQueue = inject(OfflineQueueService);
  private shareIntake = inject(ShareIntakeService);
  private transactionService = inject(TransactionService);
  private categoryService = inject(CategoryService);
  private budgetService = inject(BudgetService);
  private recurringService = inject(RecurringService);
  private searchHistory = inject(SearchHistoryService);
  private searchAnswers = inject(SearchAnswerHistoryService);
  private categoryMemory = inject(CategoryMemoryService);
  private tagMemory = inject(TagMemoryService);
  private goalService = inject(GoalService);
  private importHistory = inject(ImportHistoryService);
  private insightSnapshots = inject(InsightSnapshotService);
  private providerKeys = inject(ProviderKeyService);
  private feedbackService = inject(FeedbackService);
  private securityLog = inject(SecurityLogService);
  private firestoreService = inject(FirestoreService);
  private householdService = inject(HouseholdService);

  /**
   * Runs the steps in the order docs/account-deletion.md gives the reasons
   * for, every cloud step even after one fails, so a retry has less left to
   * do. The household step runs once more just before the auth user goes,
   * because the invite callable can address an invite to the account for as
   * long as that user exists.
   */
  async deleteAccount(): Promise<DeletionReport> {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');

    const failed: DeletionReport['failed'] = [];

    try {
      await this.authService.reauthenticate();
    } catch (error) {
      return { ok: false, failed: [{ step: 'reauth', error }] };
    }

    await this.attempt('appLock', () => this.appLock.clearCredential(), failed);
    await this.attempt('offlineQueue', () => this.offlineQueue.clearAll(), failed);
    await this.attempt('shareStash', () => this.shareIntake.clearAll(), failed);
    await this.attempt('reminders', () => clearReminderDeviceState(userId), failed);
    await this.attempt('weeklyRecap', () => clearWeeklyRecapDeviceState(userId), failed);

    const cloudSteps: [DeletionStep, () => Promise<unknown>][] = [
      ['household', () => this.householdService.deleteAll()],
      ['transactions', () => this.transactionService.deleteAllTransactions()],
      ['categories', () => this.categoryService.deleteAll()],
      ['budgets', () => this.budgetService.deleteAll()],
      ['recurring', () => this.recurringService.deleteAll()],
      ['goals', () => this.goalService.deleteAll()],
      ['savedSearches', () => this.searchHistory.deleteAll()],
      ['searchAnswers', () => this.searchAnswers.deleteAll()],
      ['categoryMemory', () => this.categoryMemory.deleteAll()],
      ['tagMemory', () => this.tagMemory.deleteAll()],
      ['imports', () => this.importHistory.clearImportHistory()],
      ['insightSnapshots', () => this.insightSnapshots.deleteAll()],
      ['secrets', () => this.providerKeys.deleteAll()],
      ['feedback', () => this.feedbackService.deleteAll()],
      ['securityEvents', () => this.securityLog.deleteAll(userId)],
      ['userDoc', () => this.firestoreService.deleteDocument(`users/${userId}`)]
    ];

    let cloudFailed = false;
    for (const [step, run] of cloudSteps) {
      const ok = await this.attempt(step, run, failed);
      cloudFailed = cloudFailed || !ok;
    }

    if (!cloudFailed && (await this.attempt('household', () => this.householdService.deleteAll(), failed))) {
      await this.attempt('authUser', () => this.authService.deleteFirebaseUser(), failed);
    }

    return { ok: failed.length === 0, failed };
  }

  private async attempt(
    step: DeletionStep,
    run: () => Promise<unknown> | void,
    failed: DeletionReport['failed']
  ): Promise<boolean> {
    try {
      await run();
      return true;
    } catch (error) {
      failed.push({ step, error });
      return false;
    }
  }
}
