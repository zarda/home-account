import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatDialog } from '@angular/material/dialog';
import { Firestore, clearIndexedDbPersistence, terminate } from '@angular/fire/firestore';

import {
  BACKUP_SCHEMA_VERSION,
  ExportData,
  ExportService,
  ImportedTransaction,
} from '../../../core/services/export.service';
import {
  BackupContents,
  BackupRestoreService,
  UNSUPPORTED_BACKUP_VERSION,
} from '../../../core/services/backup-restore.service';
import { BudgetService } from '../../../core/services/budget.service';
import { GoalService } from '../../../core/services/goal.service';
import { RecurringService } from '../../../core/services/recurring.service';
import { InsightSnapshotService } from '../../../core/services/insight-snapshot.service';
import { SearchHistoryService } from '../../../core/services/search-history.service';
import { SearchAnswerHistoryService } from '../../../core/services/search-answer-history.service';
import { CategoryMemoryService } from '../../../core/services/category-memory.service';
import { TagMemoryService } from '../../../core/services/tag-memory.service';
import { ImportHistoryService } from '../../../core/services/import-history.service';
import { CopiesNotPurgedError, TransactionService } from '../../../core/services/transaction.service';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import { CategoryService } from '../../../core/services/category.service';
import { AuthService } from '../../../core/services/auth.service';
import { AccountDeletionService } from '../../../core/services/account-deletion.service';
import { TranslationService } from '../../../core/services/translation.service';
import { baseCurrencyOf } from '../../../models';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { LocaleCurrencyPipe } from '../../../shared/pipes/locale-currency.pipe';
import { LocaleDatePipe } from '../../../shared/pipes/locale-date.pipe';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-data-management',
  standalone: true,
  imports: [
    LoadingSpinnerComponent,
    LocaleCurrencyPipe,
    RouterLink,
    MatIconModule,
    MatButtonModule,
    MatProgressBarModule,
    LocaleDatePipe,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './data-management.component.html',
  styleUrl: './data-management.component.scss',
})
export class DataManagementComponent implements OnInit, OnDestroy {
  private notifications = inject(NotificationService);
  private exportService = inject(ExportService);
  private insightSnapshots = inject(InsightSnapshotService);
  private transactionService = inject(TransactionService);
  private categoryService = inject(CategoryService);
  private budgetService = inject(BudgetService);
  private goalService = inject(GoalService);
  private recurringService = inject(RecurringService);
  private searchHistory = inject(SearchHistoryService);
  private searchAnswers = inject(SearchAnswerHistoryService);
  private categoryMemory = inject(CategoryMemoryService);
  private tagMemory = inject(TagMemoryService);
  private importHistory = inject(ImportHistoryService);
  private backupRestore = inject(BackupRestoreService);
  private authService = inject(AuthService);
  private accountDeletion = inject(AccountDeletionService);
  private firestore = inject(Firestore);
  private translationService = inject(TranslationService);
  private dialog = inject(MatDialog);
  receiptQuota = inject(ReceiptQuotaService);
  /**
   * The transactions CSV names each row's category from the catalog signal,
   * and the CSV import matches names against it; only a live subscription
   * fills it. The read stays open while its listener lives, so it is released
   * on destroy.
   */
  private categoriesSub?: Subscription;

  constructor() {
    // Best-effort usage load for the receipt images section
    this.receiptQuota.refreshCount().catch(() => undefined);
  }

  ngOnInit(): void {
    this.categoriesSub = this.categoryService.loadCategories().subscribe();
  }

  ngOnDestroy(): void {
    this.categoriesSub?.unsubscribe();
  }

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translationService.t(key, params);
  }

  async openReceiptImageManager(): Promise<void> {
    const { ReceiptImageManagerComponent } = await import(
      '../../transactions/receipt-images/receipt-image-manager.component'
    );
    this.dialog.open(ReceiptImageManagerComponent, {
      width: '560px',
      maxWidth: '95vw',
      autoFocus: false,
    });
  }

  /** What an imported row with no currency of its own becomes. */
  baseCurrency = computed(() => baseCurrencyOf(this.authService.currentUser()));

  isExporting = signal(false);
  isImporting = signal(false);
  isDeletingAccount = signal(false);
  importProgress = signal(0);
  importedTransactions = signal<ImportedTransaction[]>([]);
  showImportPreview = signal(false);

  /**
   * Rows the confirm step will file under a type's catch-all rather than a
   * category the file itself named — a cell the file carried but nothing in
   * the catalog matched, or no cell at all in a file that carries the column.
   * `category` is set on a row only when the file has a Category column at
   * all (parseCSV), so a file with no Category column leaves every row's
   * `category` undefined: it named no categories, so it has none unmatched,
   * and this count is zero and the preview renders nothing for it.
   */
  unmatchedCategoryCount = computed(() =>
    this.importedTransactions().filter(t => t.category !== undefined && t.categoryId === undefined).length
  );

  /** A parsed backup awaiting confirmation; null for the CSV import path. */
  pendingBackup = signal<ExportData | null>(null);
  backupContents = signal<BackupContents | null>(null);

  // Export Functions

  /** Resolves false when the save was cancelled or failed — the account
   *  deletion flow stops on that signal rather than deleting unexported data. */
  async exportFullBackup(): Promise<boolean> {
    this.isExporting.set(true);
    try {
      // Every section is read one-shot from the database, server-only, never
      // from a live signal or the cache — a signal only holds whatever a
      // subscription happened to deliver, and a cache hit is not a backup.
      // Transactions still go first: offline, that read rejects and the
      // whole export fails before anything is written, so the deletion gate
      // below holds.
      const transactions = await this.transactionService.exportAll();
      const categories = await this.categoryService.exportAll();
      const insightSnapshots = await this.insightSnapshots.exportAll();
      const budgets = await this.budgetService.exportAll();
      const recurring = await this.recurringService.exportAll();
      const goals = await this.goalService.exportAll();
      // The five backup 1.5 added. Read after the six above rather than
      // beside them for the same reason transactions go first: the whole
      // export fails on the first server read that rejects, and the deletion
      // gate below reads that failure.
      const savedSearches = await this.searchHistory.exportAll();
      const searchAnswers = await this.searchAnswers.exportAll();
      const categoryMemory = await this.categoryMemory.exportAll();
      const tagMemory = await this.tagMemory.exportAll();
      const imports = await this.importHistory.exportAll();

      const blob = this.exportService.exportToJSON({
        transactions,
        categories,
        insightSnapshots,
        budgets,
        recurring,
        goals,
        savedSearches,
        searchAnswers,
        categoryMemory,
        tagMemory,
        imports,
        exportDate: new Date().toISOString(),
        version: BACKUP_SCHEMA_VERSION
      });

      // The local day, so the filename names the day the user is having.
      const date = dayKey(new Date());
      const success = await this.exportService.downloadBlobWithPicker(
        blob,
        `home-account-backup-${date}.json`
      );

      if (success) {
        const message = this.t('settings.backupExported');
        this.notifications.success(message);
      }
      return success;
    } catch {
      const message = this.t('settings.backupExportFailed');
      this.notifications.error(message);
      return false;
    } finally {
      this.isExporting.set(false);
    }
  }

  async exportTransactionsCSV(): Promise<void> {
    this.isExporting.set(true);
    try {
      // Fetch ALL transactions from the server (not just what's loaded in the
      // signal, and never a cached subset the file would silently truncate to)
      const transactions = await this.transactionService.exportAll();
      const blob = this.exportService.exportToCSV(transactions);

      const date = dayKey(new Date());
      const success = await this.exportService.downloadBlobWithPicker(
        blob,
        `transactions-${date}.csv`
      );

      if (success) {
        const message = this.t('settings.transactionsExported');
        this.notifications.success(message);
      }
    } catch {
      const message = this.t('settings.transactionsExportFailed');
      this.notifications.error(message);
    } finally {
      this.isExporting.set(false);
    }
  }

  /**
   * Reads a chosen `.csv` into the import preview or a `.json` backup into the
   * restore preview, then empties the picker so the same file can be chosen
   * again; any other file is refused.
   */
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) return;

    const isCSV = file.name.endsWith('.csv');
    const isJSON = file.name.endsWith('.json');

    if (!isCSV && !isJSON) {
      const message = this.t('settings.selectCsvOrJson');
      this.notifications.error(message);
      return;
    }

    if (isCSV) {
      this.importCSV(file);
    } else {
      this.importJSON(file);
    }

    // Reset input
    input.value = '';
  }

  private async importCSV(file: File): Promise<void> {
    this.isImporting.set(true);
    try {
      const transactions = await this.exportService.importFromCSV(file);
      this.importedTransactions.set(transactions);
      this.showImportPreview.set(true);
    } catch {
      const message = this.t('settings.csvParseFailed');
      this.notifications.error(message);
    } finally {
      this.isImporting.set(false);
    }
  }

  private importJSON(file: File): void {
    this.isImporting.set(true);
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        // A backup keeps its own shape all the way through the restore. It
        // used to be flattened into the CSV importer's row type here, which is
        // why categories, snapshots, budgets and recurring rules were dropped
        // and why document ids could not survive.
        const backup = this.backupRestore.parse(JSON.parse(e.target?.result as string));

        this.pendingBackup.set(backup);
        this.backupContents.set(this.backupRestore.describe(backup));
        this.showImportPreview.set(true);
      } catch (error) {
        const key = error instanceof Error && error.message === UNSUPPORTED_BACKUP_VERSION
          ? 'settings.unsupportedBackupVersion'
          : 'settings.invalidBackupFormat';
        this.notifications.error(this.t(key));
      } finally {
        this.isImporting.set(false);
      }
    };

    reader.onerror = () => {
      const message = this.t('settings.fileReadFailed');
      this.notifications.error(message);
      this.isImporting.set(false);
    };

    reader.readAsText(file);
  }

  /**
   * Restores a parsed backup, or writes the previewed CSV rows once the user
   * confirms. A row whose write fails is skipped and counted, so one unusable
   * row, a zero amount from a stray column say, never leaves the rest of the
   * file half-imported.
   */
  async confirmImport(): Promise<void> {
    const backup = this.pendingBackup();
    if (backup) {
      this.confirmRestore(backup);
      return;
    }

    const transactions = this.importedTransactions();
    if (transactions.length === 0) return;

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('settings.confirmImport'),
        message: this.t('settings.confirmImportMessage', { count: transactions.length }),
        confirmLabel: this.t('common.import'),
        confirmColor: 'primary'
      }
    });

    dialogRef.afterClosed().subscribe(async (confirmed) => {
      if (confirmed) {
        this.isImporting.set(true);
        this.importProgress.set(0);

        const parsed = this.exportService.parseImportedData(transactions, this.baseCurrency());

        // One unusable row (a zero amount from a stray CSV column, say) must
        // not abandon the rest of the file half-imported.
        let imported = 0;
        let skipped = 0;
        // addTransaction recomputes a category's budgets on every write by
        // default, so a fifty-row file read and rewrote the same budgets fifty
        // times. The recalculation this suppresses runs once per category
        // after the loop.
        const affectedExpenseCategories = new Set<string>();
        for (let i = 0; i < parsed.length; i++) {
          try {
            await this.transactionService.addTransaction(parsed[i], { skipBudgetRecalc: true });
            imported++;
            if (parsed[i].type === 'expense') {
              affectedExpenseCategories.add(parsed[i].categoryId);
            }
          } catch (error) {
            skipped++;
            console.error('Failed to import transaction', parsed[i], error);
          }
          this.importProgress.set(Math.round(((i + 1) / parsed.length) * 100));
        }

        // One recalculation per distinct category the loop actually posted to,
        // the same shape the AI import uses. A failure here must not fail an
        // import that already wrote its rows: a spent counter that lagged is
        // recovered by the next recalculation.
        for (const categoryId of affectedExpenseCategories) {
          try {
            await this.budgetService.recalculateBudgetsForCategory(categoryId);
          } catch (error) {
            console.warn('Budget recalculation failed for', categoryId, error);
          }
        }

        if (skipped > 0) {
          this.notifications.info(
            this.t('settings.transactionsImportedPartial', { count: imported, skipped })
          );
        } else {
          this.notifications.success(
            this.t('settings.transactionsImported', { count: imported })
          );
        }
        this.cancelImport();
        this.isImporting.set(false);
      }
    });
  }

  /** Restore every section of a parsed backup, after confirmation. */
  private confirmRestore(backup: ExportData): void {
    const contents = this.backupContents();
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('settings.confirmRestore'),
        // One count per section the file carries. Six of the eleven were
        // named here before 1.5, so the confirmation described a third of
        // what it was about to write.
        message: this.t('settings.confirmRestoreMessage', {
          transactions: contents?.transactions ?? 0,
          categories: contents?.categories ?? 0,
          budgets: contents?.budgets ?? 0,
          recurring: contents?.recurring ?? 0,
          goals: contents?.goals ?? 0,
          insightSnapshots: contents?.insightSnapshots ?? 0,
          savedSearches: contents?.savedSearches ?? 0,
          searchAnswers: contents?.searchAnswers ?? 0,
          categoryMemory: contents?.categoryMemory ?? 0,
          tagMemory: contents?.tagMemory ?? 0,
          imports: contents?.imports ?? 0,
        }),
        confirmLabel: this.t('common.import'),
        confirmColor: 'primary'
      }
    });

    dialogRef.afterClosed().subscribe(async (confirmed) => {
      if (!confirmed) return;

      this.isImporting.set(true);
      this.importProgress.set(0);
      try {
        const summary = await this.backupRestore.restore(backup);
        // Every numeric field, rather than a hand-listed five: goals were
        // dropped from the total that way, and the next section added to a
        // backup would have gone the same way. `skipped` stays out because it
        // is an array, not because it is named here.
        const restored = Object.values(summary).reduce<number>(
          (total, value) => total + (typeof value === 'number' ? value : 0), 0);

        if (summary.skipped.length > 0) {
          console.error('Backup restore skipped rows', summary.skipped);
          // Name the sections. A bare count told the user something went wrong
          // and nothing about where, which is the whole complaint.
          const sections = [...new Set(summary.skipped.map(row => row.section))].join(', ');
          this.notifications.info(this.t('settings.backupRestoredPartial', {
            count: restored, skipped: summary.skipped.length, sections,
          }));
        } else {
          this.notifications.success(
            this.t('settings.backupRestored', { count: restored })
          );
        }
      } catch {
        this.notifications.error(this.t('settings.backupRestoreFailed'));
      } finally {
        this.cancelImport();
        this.isImporting.set(false);
      }
    });
  }

  cancelImport(): void {
    this.pendingBackup.set(null);
    this.backupContents.set(null);
    this.importedTransactions.set([]);
    this.showImportPreview.set(false);
    this.importProgress.set(0);
  }

  /**
   * Deletes every transaction the account holds, and their copies in its
   * households, after two confirmations, the second holding the user to a
   * typed DELETE.
   */
  deleteAllTransactions(): void {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('settings.deleteAllTransactions'),
        message: this.t('settings.deleteAllConfirmMessage'),
        confirmLabel: this.t('settings.deleteAll'),
        confirmColor: 'warn'
      }
    });

    dialogRef.afterClosed().subscribe(async (confirmed) => {
      if (confirmed) {
        // Second confirmation. The message has always asked for typed DELETE;
        // requireText makes the dialog actually hold the user to it.
        const secondConfirm = this.dialog.open(ConfirmDialogComponent, {
          data: {
            title: this.t('settings.finalConfirmation'),
            message: this.t('settings.typeDeleteConfirm'),
            confirmLabel: this.t('settings.confirmDelete'),
            confirmColor: 'warn',
            requireText: 'DELETE'
          }
        });

        secondConfirm.afterClosed().subscribe(async (finalConfirm) => {
          if (finalConfirm) {
            try {
              const { deleted, copiesPurged } = await this.transactionService.wipeTransactions();
              // A run that found no rows yet took copies out is finishing
              // what a failed purge left: "0 deleted" would not say the
              // households are clear.
              const message = deleted === 0 && copiesPurged > 0
                ? this.t('settings.householdCopiesRemoved')
                : this.t('settings.allTransactionsDeleted', { count: deleted });
              this.notifications.success(message);
            } catch (error) {
              this.notifications.error(this.wipeFailure(error));
            }
          }
        });
      }
    });
  }

  /**
   * After a CopiesNotPurgedError the rows are gone and the list is empty, so
   * "failed" would contradict the screen: what failed is taking their copies
   * out of the households, which another run finishes. That run finds no
   * rows, so its count of 0 is not named.
   */
  private wipeFailure(error: unknown): string {
    if (!(error instanceof CopiesNotPurgedError)) return this.t('settings.deleteTransactionsFailed');
    return error.deleted > 0
      ? this.t('settings.transactionsDeletedCopiesKept', { count: error.deleted })
      : this.t('settings.householdCopiesNotPurged');
  }

  /**
   * GDPR erasure, gated three times: an offer to export a backup first, a
   * consequences warning, and a typed-DELETE confirmation. Only the explicit
   * "skip" button bypasses the backup — dismissing the dialog aborts, and a
   * cancelled save picker aborts, so data is never deleted unexported by
   * accident.
   */
  deleteAccount(): void {
    const backupOffer = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('settings.deleteAccountBackupTitle'),
        message: this.t('settings.deleteAccountBackupMessage'),
        confirmLabel: this.t('settings.deleteAccountBackupExport'),
        cancelLabel: this.t('settings.deleteAccountBackupSkip'),
        confirmColor: 'primary',
        icon: 'download'
      }
    });

    backupOffer.afterClosed().subscribe(async (wantsBackup) => {
      if (wantsBackup === undefined) return;
      if (wantsBackup === true && !(await this.exportFullBackup())) return;
      this.confirmAccountDeletion();
    });
  }

  private confirmAccountDeletion(): void {
    const warning = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('settings.deleteAccountTitle'),
        message: this.t('settings.deleteAccountWarning'),
        confirmLabel: this.t('settings.deleteAccountConfirm'),
        confirmColor: 'warn',
        icon: 'warning'
      }
    });

    warning.afterClosed().subscribe((confirmed) => {
      if (!confirmed) return;

      const typed = this.dialog.open(ConfirmDialogComponent, {
        data: {
          title: this.t('settings.finalConfirmation'),
          message: this.t('settings.deleteAccountTypeConfirm'),
          confirmLabel: this.t('settings.deleteAccountFinal'),
          confirmColor: 'warn',
          requireText: 'DELETE'
        }
      });

      typed.afterClosed().subscribe((finalConfirm) => {
        if (finalConfirm) void this.runAccountDeletion();
      });
    });
  }

  private async runAccountDeletion(): Promise<void> {
    this.isDeletingAccount.set(true);
    try {
      const report = await this.accountDeletion.deleteAccount();

      if (report.ok) {
        await this.clearLocalFirestoreCache();
        this.redirectToLogin();
        return;
      }

      const message =
        report.failed[0]?.step === 'reauth'
          ? this.t('settings.deleteAccountReauthFailed')
          : this.t('settings.deleteAccountFailedSteps', {
              steps: report.failed.map(f => f.step).join(', ')
            });
      this.notifications.error(message);
    } finally {
      this.isDeletingAccount.set(false);
    }
  }

  /**
   * Best-effort: the persistent cache still holds the deleted user's rows
   * until cleared, and clearing requires terminating the SDK first. Errors
   * are swallowed because the hard reload below drops the in-memory state
   * either way, and stale cache rows are unreachable without the deleted
   * account's credentials.
   */
  private async clearLocalFirestoreCache(): Promise<void> {
    try {
      await terminate(this.firestore);
      await clearIndexedDbPersistence(this.firestore);
    } catch {
      // The reload still detaches everything; stale cache rows are
      // unreachable without the deleted account's credentials.
    }
  }

  /** Full page load, not router.navigate: every service signal must reset. */
  private redirectToLogin(): void {
    window.location.assign('/login');
  }
}
