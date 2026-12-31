import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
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
import { StoredDataService, labelKeyFor } from '../../../core/services/stored-data.service';
import { joinList } from '../../../core/utils/list-join.utils';
import { CategoryService } from '../../../core/services/category.service';
import { AuthService } from '../../../core/services/auth.service';
import { AccountDeletionService, DeletionStep } from '../../../core/services/account-deletion.service';
import { TranslationService } from '../../../core/services/translation.service';
import { baseCurrencyOf } from '../../../models';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { LocaleCurrencyPipe } from '../../../shared/pipes/locale-currency.pipe';
import { LocaleDatePipe } from '../../../shared/pipes/locale-date.pipe';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { dialogSize } from '../../../core/config/dialog.config';
import { swallowed } from '../../../core/utils/swallowed.utils';

/** Numbers each page's reasons, so their ids are the only ones in the document. */
let reasonSeq = 0;

/**
 * The data page's actions: the two exports, Smart Import, the receipt images, the backup and CSV
 * import, and the Danger Zone.
 *
 * An action with nothing to act on is disabled yet focusable, with its reason shown beside it and
 * named as its description (#589). What each acts on is read from the counts the data hub loads
 * (`StoredDataService.counts`) and the receipt image count, and unknown is not zero: a count
 * still loading, or one the server would not give, leaves its action offered. The counts are read
 * again after each transaction written or removed while the page is open, so an action held at
 * zero is offered once the account holds a row, and held again once it holds none.
 */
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
  private failedSave = inject(FailedSaveWordsService);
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
  private storedData = inject(StoredDataService);
  receiptQuota = inject(ReceiptQuotaService);

  private readonly reasonIds = `data-management-${++reasonSeq}`;
  readonly backupReasonId = `${this.reasonIds}-backup-reason`;
  readonly csvReasonId = `${this.reasonIds}-csv-reason`;
  readonly imagesReasonId = `${this.reasonIds}-images-reason`;
  readonly deleteAllReasonId = `${this.reasonIds}-delete-all-reason`;

  /** Every kind that has a count is known to count 0, so a backup would carry nothing. */
  readonly nothingToBackUp = computed(() => {
    const counts = this.storedData.counts();
    return this.storedData.kinds
      .filter(kind => kind.subcollection !== null)
      .every(kind => counts[kind.id] === 0);
  });

  /** The account is known to hold no transaction. */
  readonly noTransactions = computed(() => this.storedData.counts().transactions === 0);

  /** The account is known to hold no receipt image; false before the count is read. */
  readonly noReceiptImages = computed(() => this.receiptQuota.imageCount() === 0);

  /**
   * Whether the account's index names any household (`TransactionService.hasIndexedHouseholds`,
   * the index a wipe itself walks, ended memberships included), read once as the page is built.
   * Unknown while the read is out and after it failed, and unknown counts as in a household.
   */
  private readonly households = signal<'unknown' | 'none' | 'some'>('unknown');

  /**
   * Delete All has nothing to delete: no transaction, and no household whose copies a run would
   * purge. With no transaction and a household, or an index not read, it stays offered, since a
   * run that finds no rows is the retry after a household purge failed (`wipeTransactions`).
   */
  readonly deleteAllHeld = computed(() => this.noTransactions() && this.households() === 'none');

  /**
   * The line beside Delete All at zero transactions, as a catalog key, and null above zero or
   * before the count is known: why it is held, or what a run does while only households are left.
   */
  readonly deleteAllReasonKey = computed<string | null>(() => {
    if (!this.noTransactions()) return null;
    return this.deleteAllHeld() ? 'settings.noTransactionsToDelete' : 'settings.deleteAllHouseholdOnly';
  });
  /**
   * The transactions CSV names each row's category from the catalog signal,
   * and the CSV import matches names against it; only a live subscription
   * fills it. The read stays open while its listener lives, so it is released
   * on destroy.
   */
  private categoriesSub?: Subscription;

  /**
   * The `seq` of the last transaction write the counts on the page already follow: the one that
   * stood as the page was built, whose counts the hub reads, and then the one standing at each
   * read made here.
   */
  private countsFollowSeq = this.transactionService.lastMutation()?.seq ?? 0;

  constructor() {
    effect(() => {
      const mutation = this.transactionService.lastMutation();
      if (!mutation || mutation.seq <= this.countsFollowSeq) return;
      untracked(() => {
        if (!this.isImporting()) this.readCounts();
      });
    });
    this.receiptQuota.refreshCount().catch(() => undefined);
    this.transactionService.hasIndexedHouseholds().then(
      some => this.households.set(some ? 'some' : 'none'),
      () => undefined,
    );
  }

  ngOnInit(): void {
    this.categoriesSub = this.categoryService.loadCategories().subscribe();
  }

  ngOnDestroy(): void {
    this.categoriesSub?.unsubscribe();
  }

  /**
   * Reads the counts again, through the loader the hub opened the page with. A CSV import, a
   * restore and Delete All call it as they end, and so does every transaction written or removed
   * from elsewhere while the page is open (`TransactionService.lastMutation`: the shell's
   * quick-add, an Undo). An import's own rows are not read one by one; its closing read covers
   * them.
   */
  private readCounts(): void {
    this.countsFollowSeq = this.transactionService.lastMutation()?.seq ?? this.countsFollowSeq;
    void this.storedData.loadCounts();
  }

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translationService.t(key, params);
  }

  async openReceiptImageManager(): Promise<void> {
    if (this.noReceiptImages()) return;
    const { ReceiptImageManagerComponent } = await import(
      '../../transactions/receipt-images/receipt-image-manager.component'
    );
    this.dialog.open(ReceiptImageManagerComponent, {
      ...dialogSize('wide'),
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

  /**
   * Resolves false when the save was cancelled or failed — the account
   * deletion flow stops on that signal rather than deleting unexported data.
   * It runs whatever is stored, since that flow asks for it too; its own
   * button goes through `onFullBackup`.
   */
  async exportFullBackup(): Promise<boolean> {
    this.isExporting.set(true);
    try {
      const transactions = await this.transactionService.exportAll();
      const categories = await this.categoryService.exportAll();
      const insightSnapshots = await this.insightSnapshots.exportAll();
      const budgets = await this.budgetService.exportAll();
      const recurring = await this.recurringService.exportAll();
      const goals = await this.goalService.exportAll();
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

  /** Full Backup as its button asks for it: nothing while there is nothing to back up. */
  onFullBackup(): void {
    if (this.nothingToBackUp()) return;
    void this.exportFullBackup();
  }

  async exportTransactionsCSV(): Promise<void> {
    if (this.noTransactions()) return;
    this.isExporting.set(true);
    try {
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

        let imported = 0;
        let skipped = 0;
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
        this.readCounts();
      }
    });
  }

  /** Restore every section of a parsed backup, after confirmation. */
  private confirmRestore(backup: ExportData): void {
    const contents = this.backupContents();
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('settings.confirmRestore'),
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
        const restored = Object.values(summary).reduce<number>(
          (total, value) => total + (typeof value === 'number' ? value : 0), 0);

        if (summary.skipped.length > 0) {
          console.error('Backup restore skipped rows', summary.skipped);
          const sections = joinList(
            (key, params) => this.t(key, params),
            [...new Set(summary.skipped.map(row => row.section))]
              .map(section => this.t(labelKeyFor(section)))
          );
          this.notifications.info(this.t('settings.backupRestoredPartial', {
            count: restored, skipped: summary.skipped.length, sections,
          }));
        } else {
          this.notifications.success(
            this.t('settings.backupRestored', { count: restored })
          );
        }
      } catch (error) {
        this.failedSave.sayCutOff(error, this.t('settings.backupRestoreFailed'));
      } finally {
        this.cancelImport();
        this.isImporting.set(false);
        this.readCounts();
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
   * typed DELETE. Nothing while it is held (`deleteAllHeld`). Once a run
   * ends, whether it resolved or not, the counts are read again so the
   * actions follow what is left.
   */
  deleteAllTransactions(): void {
    if (this.deleteAllHeld()) return;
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
              const message = deleted === 0 && copiesPurged > 0
                ? this.t('settings.householdCopiesRemoved')
                : this.t('settings.allTransactionsDeleted', { count: deleted });
              this.notifications.success(message);
            } catch (error) {
              this.sayWipeFailure(error);
            } finally {
              this.readCounts();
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
  private sayWipeFailure(error: unknown): void {
    if (!(error instanceof CopiesNotPurgedError)) {
      this.failedSave.sayCutOff(error, this.t('settings.deleteTransactionsFailed'));
      return;
    }
    this.notifications.error(error.deleted > 0
      ? this.t('settings.transactionsDeletedCopiesKept', { count: error.deleted })
      : this.t('settings.householdCopiesNotPurged'));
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
              steps: joinList(
                (key, params) => this.t(key, params),
                report.failed.map(f => this.t(labelKeyFor(f.step as Exclude<DeletionStep, 'reauth'>)))
              )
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
    } catch (error) {
      swallowed(error, 'the hard reload that follows drops the state either way, and the deleted account cannot reach the cache');
    }
  }

  /** Full page load, not router.navigate: every service signal must reset. */
  private redirectToLogin(): void {
    window.location.assign('/login');
  }
}
