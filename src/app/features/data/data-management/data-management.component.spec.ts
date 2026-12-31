import { provideRouter } from '@angular/router';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import {
  BUSY_CONTROL_TIMEOUT_MS,
  accessibleDescription,
  catalogTranslator,
  computedAs,
  createTranslationStub,
  createLocaleFormatStub,
  expectBusyControl,
  expectPainted,
  headingOutline,
  hoverValue,
  paintedBackground,
  paintedColor,
  ratio,
  runAxe,
  settleAnimations,
  summarizeViolations,
  textLines,
  tokenValue,
  withTheme,
  provideNoMotion,
  TranslationStub,
} from '../../../core/services/testing';
import { silenceFirebaseWarnings } from '../../../core/services/testing/silence-firebase-warnings';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Component, WritableSignal, signal, NO_ERRORS_SCHEMA } from '@angular/core';
import { of, Subject } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';

import { DataManagementComponent } from './data-management.component';
import { ExportData, ExportService } from '../../../core/services/export.service';
import { CopiesNotPurgedError, TransactionMutation, TransactionService } from '../../../core/services/transaction.service';
import { STORED_DATA_KINDS, StoredDataCounts, StoredDataService } from '../../../core/services/stored-data.service';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { BudgetService } from '../../../core/services/budget.service';
import { RecurringService } from '../../../core/services/recurring.service';
import {
  BackupRestoreService,
  RestoreSummary,
  UNSUPPORTED_BACKUP_VERSION,
} from '../../../core/services/backup-restore.service';
import { InsightSnapshotService } from '../../../core/services/insight-snapshot.service';
import { AuthService } from '../../../core/services/auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AccountDeletionService } from '../../../core/services/account-deletion.service';
import { GoalService } from '../../../core/services/goal.service';
import { SearchHistoryService } from '../../../core/services/search-history.service';
import { SearchAnswerHistoryService } from '../../../core/services/search-answer-history.service';
import { CategoryMemoryService } from '../../../core/services/category-memory.service';
import { TagMemoryService } from '../../../core/services/tag-memory.service';
import { ImportHistoryService } from '../../../core/services/import-history.service';
import { Firestore } from '@angular/fire/firestore';
import { Category, FONT_SCALES, Transaction } from '../../../models';
import { BACKUP_SECTIONS, NOT_IN_BACKUP } from '../../../core/services/export.service';
import en from '../../../../assets/i18n/en.json';
import { CATALOGS } from '../../../core/services/testing/catalog-translator';

silenceFirebaseWarnings();

describe('DataManagementComponent', () => {
  let component: DataManagementComponent;
  let fixture: ComponentFixture<DataManagementComponent>;
  let mockExportService: jasmine.SpyObj<ExportService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let mockTransactionService: jasmine.SpyObj<TransactionService>;
  let mockCategoryService: jasmine.SpyObj<CategoryService>;
  let mockInsightSnapshots: jasmine.SpyObj<InsightSnapshotService>;
  let mockAuthService: jasmine.SpyObj<AuthService>;
  let mockDialog: jasmine.SpyObj<MatDialog>;
  let mockSnackBar: jasmine.SpyObj<MatSnackBar>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let mockAnnouncer: jasmine.SpyObj<AnnouncerService>;
  let mockBudgetService: jasmine.SpyObj<BudgetService>;
  let mockRecurringService: jasmine.SpyObj<RecurringService>;
  let mockBackupRestore: jasmine.SpyObj<BackupRestoreService>;
  let mockAccountDeletion: jasmine.SpyObj<AccountDeletionService>;
  let mockGoalService: jasmine.SpyObj<GoalService>;
  let mockSearchHistory: jasmine.SpyObj<SearchHistoryService>;
  let mockSearchAnswers: jasmine.SpyObj<SearchAnswerHistoryService>;
  let mockCategoryMemory: jasmine.SpyObj<CategoryMemoryService>;
  let mockTagMemory: jasmine.SpyObj<TagMemoryService>;
  let mockImportHistory: jasmine.SpyObj<ImportHistoryService>;

  beforeEach(async () => {
    mockExportService = jasmine.createSpyObj('ExportService', [
      'exportToJSON',
      'exportToCSV',
      'downloadBlob',
      'downloadBlobWithPicker',
      'importFromCSV',
      'parseImportedData'
    ]);
    mockExportService.exportToJSON.and.returnValue(new Blob(['{}'], { type: 'application/json' }));
    mockExportService.exportToCSV.and.returnValue(new Blob(['csv'], { type: 'text/csv' }));
    mockExportService.downloadBlobWithPicker.and.returnValue(Promise.resolve(true));
    mockExportService.importFromCSV.and.returnValue(Promise.resolve([]));
    mockExportService.parseImportedData.and.returnValue([]);

    mockTransactionService = jasmine.createSpyObj(
      'TransactionService',
      ['addTransaction', 'wipeTransactions', 'exportAll', 'hasIndexedHouseholds'],
      { transactions: signal([]), lastMutation: signal<TransactionMutation | null>(null) }
    );
    mockTransactionService.hasIndexedHouseholds.and.resolveTo(false);
    mockTransactionService.addTransaction.and.returnValue(Promise.resolve('new-id'));
    mockTransactionService.wipeTransactions.and.resolveTo({ deleted: 0, copiesPurged: 0 });
    mockTransactionService.exportAll.and.resolveTo([]);

    mockCategoryService = jasmine.createSpyObj('CategoryService', ['exportAll', 'loadCategories'], {
      categories: signal([])
    });
    mockCategoryService.exportAll.and.returnValue(Promise.resolve([]));
    mockCategoryService.loadCategories.and.returnValue(of([]));

    mockBudgetService = jasmine.createSpyObj('BudgetService', [
      'exportAll', 'createBudget', 'recalculateBudgetsForCategory'
    ]);
    mockBudgetService.exportAll.and.returnValue(Promise.resolve([]));
    mockBudgetService.recalculateBudgetsForCategory.and.resolveTo();
    mockRecurringService = jasmine.createSpyObj('RecurringService', ['exportAll', 'createRecurring']);
    mockRecurringService.exportAll.and.returnValue(Promise.resolve([]));
    mockGoalService = jasmine.createSpyObj('GoalService', ['exportAll', 'createGoal']);
    mockGoalService.exportAll.and.resolveTo([]);
    mockSearchHistory = jasmine.createSpyObj('SearchHistoryService', ['exportAll']);
    mockSearchHistory.exportAll.and.resolveTo([]);
    mockSearchAnswers = jasmine.createSpyObj('SearchAnswerHistoryService', ['exportAll']);
    mockSearchAnswers.exportAll.and.resolveTo([]);
    mockCategoryMemory = jasmine.createSpyObj('CategoryMemoryService', ['exportAll']);
    mockCategoryMemory.exportAll.and.resolveTo([]);
    mockTagMemory = jasmine.createSpyObj('TagMemoryService', ['exportAll']);
    mockTagMemory.exportAll.and.resolveTo([]);
    mockImportHistory = jasmine.createSpyObj('ImportHistoryService', ['exportAll']);
    mockImportHistory.exportAll.and.resolveTo([]);
    mockBackupRestore = jasmine.createSpyObj('BackupRestoreService', ['parse', 'describe', 'restore']);

    mockInsightSnapshots = jasmine.createSpyObj('InsightSnapshotService', ['exportAll', 'deleteAll']);
    mockInsightSnapshots.exportAll.and.returnValue(Promise.resolve([]));
    mockInsightSnapshots.deleteAll.and.returnValue(Promise.resolve());

    mockAuthService = jasmine.createSpyObj('AuthService', ['signOut', 'currentUser']);
    mockAuthService.currentUser.and.returnValue(null);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    mockAccountDeletion = jasmine.createSpyObj('AccountDeletionService', ['deleteAccount']);
    mockAccountDeletion.deleteAccount.and.resolveTo({ ok: true, failed: [] });

    mockDialog = jasmine.createSpyObj('MatDialog', ['open']);
    mockSnackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    mockAnnouncer = jasmine.createSpyObj('AnnouncerService', ['announce']);

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => key === 'common.listSeparator' ? ', ' : key);

    const mockReceiptQuota = jasmine.createSpyObj(
      'ReceiptQuotaService',
      ['refreshCount', 'hasUnlimitedImages', 'imageLimit'],
      { imageCount: signal<number | null>(null) }
    );
    mockReceiptQuota.refreshCount.and.resolveTo(0);
    mockReceiptQuota.hasUnlimitedImages.and.returnValue(false);
    mockReceiptQuota.imageLimit.and.returnValue(200);

    await TestBed.configureTestingModule({
      imports: [DataManagementComponent],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: ExportService, useValue: mockExportService },
        { provide: TransactionService, useValue: mockTransactionService },
        {
          provide: StoredDataService,
          useValue: {
            kinds: STORED_DATA_KINDS,
            counts: signal<StoredDataCounts>({}),
            loadCounts: jasmine.createSpy('loadCounts').and.resolveTo(),
          },
        },
        { provide: CategoryService, useValue: mockCategoryService },
        { provide: BudgetService, useValue: mockBudgetService },
        { provide: RecurringService, useValue: mockRecurringService },
        { provide: GoalService, useValue: mockGoalService },
        { provide: SearchHistoryService, useValue: mockSearchHistory },
        { provide: SearchAnswerHistoryService, useValue: mockSearchAnswers },
        { provide: CategoryMemoryService, useValue: mockCategoryMemory },
        { provide: TagMemoryService, useValue: mockTagMemory },
        { provide: ImportHistoryService, useValue: mockImportHistory },
        { provide: BackupRestoreService, useValue: mockBackupRestore },
        { provide: InsightSnapshotService, useValue: mockInsightSnapshots },
        { provide: AuthService, useValue: mockAuthService },
        { provide: AccountDeletionService, useValue: mockAccountDeletion },
        { provide: Firestore, useValue: {} },
        { provide: MatDialog, useValue: mockDialog },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: AnnouncerService, useValue: mockAnnouncer },
        { provide: ReceiptQuotaService, useValue: mockReceiptQuota },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(DataManagementComponent, {
        set: {
          template: '<div></div>',
          providers: [
        { provide: NotificationService, useValue: notifications },
            { provide: MatDialog, useValue: mockDialog },
            { provide: MatSnackBar, useValue: mockSnackBar },
            { provide: TranslationService, useValue: mockTranslationService },
            { provide: ReceiptQuotaService, useValue: mockReceiptQuota }
          ]
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(DataManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should not be exporting initially', () => {
      expect(component.isExporting()).toBeFalse();
    });

    it('should not be importing initially', () => {
      expect(component.isImporting()).toBeFalse();
    });

    it('should have zero import progress initially', () => {
      expect(component.importProgress()).toBe(0);
    });

    it('should not show import preview initially', () => {
      expect(component.showImportPreview()).toBeFalse();
    });
  });

  describe('the category catalog', () => {
    it('is subscribed to when the page opens', () => {
      const catalog$ = new Subject<Category[]>();
      mockCategoryService.loadCategories.and.returnValue(catalog$);

      const page = TestBed.createComponent(DataManagementComponent);
      page.detectChanges();

      expect(mockCategoryService.loadCategories).toHaveBeenCalled();
      expect(catalog$.observed).toBeTrue();
      page.destroy();
    });

    it('is released when the page closes', () => {
      const catalog$ = new Subject<Category[]>();
      mockCategoryService.loadCategories.and.returnValue(catalog$);

      const page = TestBed.createComponent(DataManagementComponent);
      page.detectChanges();
      expect(catalog$.observed)
        .withContext('subscribed while open, or the release below would pass for a page that never subscribed')
        .toBeTrue();

      page.destroy();

      expect(catalog$.observed).toBeFalse();
    });
  });

  describe('exportFullBackup', () => {
    it('should call exportToJSON with transactions and categories', fakeAsync(() => {
      component.exportFullBackup();
      tick();

      expect(mockExportService.exportToJSON).toHaveBeenCalled();
      expect(mockExportService.downloadBlobWithPicker).toHaveBeenCalled();
    }));

    it('should show success snackbar', fakeAsync(() => {
      component.exportFullBackup();
      tick();

      expect(notifications.success).toHaveBeenCalledWith('settings.backupExported');
    }));

    it('should set isExporting to false after completion', fakeAsync(() => {
      component.exportFullBackup();
      tick();

      expect(component.isExporting()).toBeFalse();
    }));

    it('reads every section the file carries, one-shot and server-only', fakeAsync(() => {
      component.exportFullBackup();
      tick();

      const sections: [string, jasmine.Spy][] = [
        ['transactions', mockTransactionService.exportAll],
        ['categories', mockCategoryService.exportAll],
        ['insightSnapshots', mockInsightSnapshots.exportAll],
        ['budgets', mockBudgetService.exportAll],
        ['recurring', mockRecurringService.exportAll],
        ['goals', mockGoalService.exportAll],
        ['savedSearches', mockSearchHistory.exportAll],
        ['searchAnswers', mockSearchAnswers.exportAll],
        ['categoryMemory', mockCategoryMemory.exportAll],
        ['tagMemory', mockTagMemory.exportAll],
        ['imports', mockImportHistory.exportAll],
      ];

      expect(sections.length).toBe(11);
      expect(sections.filter(([, spy]) => spy.calls.count() === 1).map(([name]) => name))
        .toEqual(sections.map(([name]) => name));
    }));

    it('hands the blob every section it read', fakeAsync(() => {
      mockSearchHistory.exportAll.and.resolveTo([{ id: 's-1' }] as never);
      mockSearchAnswers.exportAll.and.resolveTo([{ id: 'a-1' }] as never);
      mockCategoryMemory.exportAll.and.resolveTo([{ merchantKey: 'starbucks' }] as never);
      mockTagMemory.exportAll.and.resolveTo([{ merchantKey: 'starbucks' }] as never);
      mockImportHistory.exportAll.and.resolveTo([{ id: 'i-1' }] as never);

      component.exportFullBackup();
      tick();

      expect(mockExportService.exportToJSON).toHaveBeenCalledWith(
        jasmine.objectContaining({
          savedSearches: [{ id: 's-1' }],
          searchAnswers: [{ id: 'a-1' }],
          categoryMemory: [{ merchantKey: 'starbucks' }],
          tagMemory: [{ merchantKey: 'starbucks' }],
          imports: [{ id: 'i-1' }],
        }) as never
      );
    }));
  });

  describe('exportTransactionsCSV', () => {
    it('should call exportToCSV', fakeAsync(() => {
      component.exportTransactionsCSV();
      tick();

      expect(mockExportService.exportToCSV).toHaveBeenCalled();
      expect(mockExportService.downloadBlobWithPicker).toHaveBeenCalled();
    }));

    it('should show success snackbar', fakeAsync(() => {
      component.exportTransactionsCSV();
      tick();

      expect(notifications.success).toHaveBeenCalledWith('settings.transactionsExported');
    }));

    it('writes the one-shot read, not the window the signal holds', fakeAsync(() => {
      const full = [{ id: 't1' }, { id: 't2' }, { id: 't3' }] as Transaction[];
      mockTransactionService.transactions.set([full[0]]);
      mockTransactionService.exportAll.and.resolveTo(full);

      component.exportTransactionsCSV();
      tick();

      expect(mockExportService.exportToCSV).toHaveBeenCalledWith(full);
    }));

    it('shows the error notification when the server read fails', fakeAsync(() => {
      mockTransactionService.exportAll.and.rejectWith(new Error('unavailable'));

      component.exportTransactionsCSV();
      tick();

      expect(mockExportService.exportToCSV).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledWith('settings.transactionsExportFailed');
    }));
  });

  describe('onFileSelected', () => {
    it('should reject non-CSV and non-JSON files', () => {
      const event = {
        target: {
          files: [{ name: 'test.txt' }],
          value: ''
        }
      } as unknown as Event;

      component.onFileSelected(event);

      expect(notifications.error).toHaveBeenCalledWith('settings.selectCsvOrJson');
    });

    it('should handle no file selected', () => {
      const event = {
        target: {
          files: [],
          value: ''
        }
      } as unknown as Event;

      component.onFileSelected(event);

      expect(mockExportService.importFromCSV).not.toHaveBeenCalled();
    });

    it('hands a backup file to the restore service and previews every section', async () => {
      const parsed = {
        transactions: [], categories: [], budgets: [], recurring: [],
        insightSnapshots: [], exportDate: '2026-08-01', version: '1.2',
      };
      const contents = {
        version: '1.2', exportDate: '2026-08-01',
        transactions: 12, categories: 3, budgets: 2, recurring: 1, goals: 0, insightSnapshots: 4,
        savedSearches: 0, searchAnswers: 0, categoryMemory: 0, tagMemory: 0, imports: 0,
      };
      mockBackupRestore.parse.and.returnValue(parsed);
      mockBackupRestore.describe.and.returnValue(contents);

      const file = new File([JSON.stringify({ transactions: [], version: '1.2' })],
        'backup.json', { type: 'application/json' });
      component.onFileSelected({ target: { files: [file], value: '' } } as unknown as Event);

      const deadline = Date.now() + 3000;
      while (!component.backupContents() && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }

      expect(mockBackupRestore.parse).toHaveBeenCalled();
      expect(component.pendingBackup()).toBe(parsed);
      expect(component.backupContents()).toEqual(contents);
      expect(component.showImportPreview()).toBeTrue();
    });

    it('refuses a backup written by a newer build instead of half-reading it', async () => {
      mockBackupRestore.parse.and.throwError(new Error(UNSUPPORTED_BACKUP_VERSION));

      const file = new File([JSON.stringify({ transactions: [], version: '9.9' })],
        'backup.json', { type: 'application/json' });
      component.onFileSelected({ target: { files: [file], value: '' } } as unknown as Event);

      const deadline = Date.now() + 3000;
      while (!notifications.error.calls.any() && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }

      expect(notifications.error).toHaveBeenCalledWith('settings.unsupportedBackupVersion');
      expect(component.pendingBackup()).toBeNull();
      expect(component.showImportPreview()).toBeFalse();
    });
  });

  describe('the CSV bulk import', () => {
    /** Stage parsed rows and a confirmed dialog, then run the import. */
    async function importRows(rows: { type: string; categoryId: string }[]): Promise<void> {
      component.pendingBackup.set(null);
      component.importedTransactions.set(rows.map(() => ({}) as never));
      mockExportService.parseImportedData.and.returnValue(rows as never);
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.confirmImport();

      const deadline = Date.now() + 3000;
      while (!notifications.success.calls.any() && !notifications.info.calls.any()
        && !notifications.error.calls.any() && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    }

    it('recalculates once per affected category, not once per row', async () => {
      await importRows(Array.from({ length: 50 }, (_, i) => ({
        type: 'expense',
        categoryId: i % 2 === 0 ? 'food_restaurants' : 'housing_rent',
      })));

      expect(mockTransactionService.addTransaction).toHaveBeenCalledTimes(50);
      expect(mockTransactionService.addTransaction.calls.allArgs()
        .every(args => args[1]?.skipBudgetRecalc === true)).toBeTrue();
      expect(mockBudgetService.recalculateBudgetsForCategory.calls.allArgs()
        .map(args => args[0]).sort())
        .toEqual(['food_restaurants', 'housing_rent']);
    });

    it('counts only the expense rows it actually wrote', async () => {
      mockTransactionService.addTransaction.and.callFake(async (dto: { categoryId: string }) => {
        if (dto.categoryId === 'housing_rent') throw new Error('invalid amount');
        return 'id';
      });

      await importRows([
        { type: 'expense', categoryId: 'food_restaurants' },
        { type: 'expense', categoryId: 'housing_rent' },
        { type: 'income', categoryId: 'salary' },
      ]);

      expect(mockBudgetService.recalculateBudgetsForCategory.calls.allArgs())
        .toEqual([['food_restaurants']]);
    });

    it('a lagging counter never fails an import that already wrote its rows', async () => {
      mockBudgetService.recalculateBudgetsForCategory.and.rejectWith(new Error('offline'));

      await importRows([{ type: 'expense', categoryId: 'food_restaurants' }]);

      expect(notifications.success).toHaveBeenCalledWith('settings.transactionsImported');
      expect(notifications.error).not.toHaveBeenCalled();
    });
  });

  describe('confirmRestore', () => {
    const emptySummary = {
      transactions: 0, categories: 0, budgets: 0, recurring: 0, goals: 0,
      insightSnapshots: 0,
      savedSearches: 0, searchAnswers: 0, categoryMemory: 0, tagMemory: 0, imports: 0,
      skipped: [] as RestoreSummary['skipped'],
    };

    const emptyContents = {
      version: '1.5', exportDate: '2026-08-01',
      transactions: 0, categories: 0, budgets: 0, recurring: 0, goals: 0, insightSnapshots: 0,
      savedSearches: 0, searchAnswers: 0, categoryMemory: 0, tagMemory: 0, imports: 0,
    };

    /** Stage a parsed backup and a confirmed dialog, then run the restore. */
    async function restoreWith(
      summary: Partial<typeof emptySummary>,
      contents: Partial<typeof emptyContents> = {},
    ): Promise<void> {
      component.pendingBackup.set({
        transactions: [], categories: [], exportDate: '2026-08-01', version: '1.4',
      } as never);
      component.backupContents.set({ ...emptyContents, ...contents } as never);
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockBackupRestore.restore.and.resolveTo({ ...emptySummary, ...summary });

      component.confirmImport();

      const deadline = Date.now() + 3000;
      while (!notifications.success.calls.any() && !notifications.info.calls.any()
        && !notifications.error.calls.any() && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    }

    describe('what the dialogs say the file covers', () => {
      it('interpolates a count for every section the backup carries', async () => {
        await restoreWith({}, {
          transactions: 12, categories: 3, budgets: 2, recurring: 1, goals: 4,
          insightSnapshots: 6, savedSearches: 5, searchAnswers: 7,
          categoryMemory: 8, tagMemory: 9, imports: 10,
        });

        const call = mockTranslationService.t.calls.all()
          .find(c => c.args[0] === 'settings.confirmRestoreMessage');
        expect(call).toBeDefined();
        const params = call!.args[1] as Record<string, number>;
        expect(Object.keys(params).sort()).toEqual([...BACKUP_SECTIONS].sort());
        expect(params['savedSearches']).toBe(5);
        expect(params['imports']).toBe(10);
      });

      it('names every section the file carries, in the message itself', () => {
        const message = en.settings.confirmRestoreMessage;
        const missing = BACKUP_SECTIONS.filter(section => !message.includes(`{{${section}}}`));

        expect(missing).toEqual([]);
      });

      it('stops calling the backup a full one, and names what it cannot carry', () => {
        const offer = en.settings.deleteAccountBackupMessage.toLowerCase();

        const named: Record<string, string> = {
          secrets: 'keys',
          securityEvents: 'sign-in history',
          feedback: 'feedback',
        };
        expect(Object.keys(named).sort()).toEqual(Object.keys(NOT_IN_BACKUP).sort());

        const unmentioned = Object.entries(named)
          .filter(([, word]) => !offer.includes(word))
          .map(([kind]) => kind);

        expect(unmentioned).toEqual([]);
        expect(offer).not.toContain('full backup');
      });

      it('says the backup carries neither the shares nor what belongs to a household', () => {
        const offer = en.settings.deleteAccountBackupMessage.toLowerCase();

        const missing = [
          'which households your transactions are shared with',
          'anything that belongs to a household',
          'come back private',
        ].filter(phrase => !offer.includes(phrase));

        expect(missing).toEqual([]);
      });

      it('warns about the kinds the cascade removes that the old wording left out', () => {
        const warning = en.settings.deleteAccountWarning.toLowerCase();

        const missing = [
          'goals', 'stored answers', 'merchant', 'import history', 'feedback',
          'household memberships', 'the transactions you shared into them', 'every member',
          "the household budgets and goals you made in a household you don't own stay with that household",
          "the contributions you recorded on the goals of a household you're still in",
          "as do the contributions you recorded in a household you've left or been removed from",
        ].filter(word => !warning.includes(word));

        expect(missing).toEqual([]);
      });
    });

    it('counts the goals it restored, in a backup that holds nothing else', async () => {
      await restoreWith({ goals: 12 });

      expect(notifications.success).toHaveBeenCalledWith('settings.backupRestored');
      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'settings.backupRestored', { count: 12 });
    });

    it('totals every section, so the toast matches the preview panel', async () => {
      await restoreWith({
        transactions: 12, categories: 3, budgets: 2, recurring: 1, goals: 4,
        insightSnapshots: 5,
      });

      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'settings.backupRestored', { count: 27 });
    });

    it('names the goal count in the confirmation dialog', async () => {
      await restoreWith({}, { transactions: 12, goals: 4 });

      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'settings.confirmRestoreMessage',
        jasmine.objectContaining({ transactions: 12, goals: 4 }));
    });

    it('names the sections a partial restore could not write', async () => {
      await restoreWith({
        transactions: 8,
        skipped: [
          { section: 'insightSnapshots', id: '2026-06', reason: 'PERMISSION_DENIED' },
          { section: 'insightSnapshots', id: '2026-07', reason: 'PERMISSION_DENIED' },
          { section: 'goals', id: 'g-1', reason: 'offline' },
        ],
      });

      expect(notifications.info).toHaveBeenCalledWith('settings.backupRestoredPartial');
      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'settings.backupRestoredPartial',
        { count: 8, skipped: 3, sections: 'data.kinds.insightSnapshots.label, data.kinds.goals.label' });
    });

    for (const [locale, separator] of [
      ['en', ', '],
      ['ja', '、'],
      ['tc', '、'],
    ] as const) {
      it(`names a partial restore's skipped sections in ${locale}, joined as ${locale} lists them, and no raw id`, async () => {
        mockTranslationService.t.and.callFake(catalogTranslator(locale));

        await restoreWith({
          transactions: 8,
          skipped: [
            { section: 'categories', id: 'c-1', reason: 'offline' },
            { section: 'goals', id: 'g-1', reason: 'offline' },
            { section: 'categories', id: 'c-2', reason: 'offline' },
          ],
        });

        const kinds = CATALOGS[locale].data.kinds;
        const message = notifications.info.calls.mostRecent().args[0] as string;
        expect(message).toContain(`${kinds.categories.label}${separator}${kinds.goals.label}`);
        expect(message).not.toMatch(/categories|goals/);
      });
    }

    it('still reports a partial restore when a skipped section has no words, naming it by its id', async () => {
      mockTranslationService.t.and.callFake(catalogTranslator('en'));

      await restoreWith({
        transactions: 8,
        skipped: [
          { section: 'goals', id: 'g-1', reason: 'offline' },
          { section: 'retiredSection' as never, id: 'r-1', reason: 'offline' },
        ],
      });

      expect(notifications.error).withContext('the failure notice').not.toHaveBeenCalled();
      const message = notifications.info.calls.mostRecent()?.args[0];
      expect(message).withContext('the partial notice').toContain(`${CATALOGS.en.data.kinds.goals.label}, retiredSection`);
    });

    it('leaves a failed section out of the total and reports it as skipped', async () => {
      await restoreWith({
        transactions: 3, goals: 0,
        skipped: [{ section: 'goals', id: 'g-1', reason: 'offline' }],
      });

      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'settings.backupRestoredPartial',
        jasmine.objectContaining({ count: 3, skipped: 1 }));
    });

    it('says the restore failed, and to reload, when the client shuts down under it', async () => {
      component.pendingBackup.set({ transactions: [], categories: [], exportDate: '2026-08-01', version: '1.4' } as never);
      component.backupContents.set(emptyContents as never);
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockBackupRestore.restore.and.rejectWith(new ClientShutDownError());

      component.confirmImport();
      await new Promise(resolve => setTimeout(resolve, 40));

      expect(notifications.error).toHaveBeenCalledTimes(1);
      const [message] = notifications.error.calls.mostRecent().args;
      expect(message).toContain('settings.backupRestoreFailed');
      expect(message).toContain('insights.clientGoneTitle');
    });

    it('does nothing at all when the dialog is dismissed', async () => {
      component.pendingBackup.set({
        transactions: [], categories: [], exportDate: '2026-08-01', version: '1.4',
      } as never);
      component.backupContents.set(emptyContents as never);
      mockDialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

      component.confirmImport();
      await new Promise(resolve => setTimeout(resolve, 40));

      expect(mockBackupRestore.restore).not.toHaveBeenCalled();
    });
  });

  describe('cancelImport', () => {
    it('should reset import state', () => {
      component.importedTransactions.set([{ description: 'test', amount: 100, date: new Date(), type: 'expense' }]);
      component.showImportPreview.set(true);
      component.importProgress.set(50);

      component.cancelImport();

      expect(component.importedTransactions().length).toBe(0);
      expect(component.showImportPreview()).toBeFalse();
      expect(component.importProgress()).toBe(0);
    });
  });

  describe('deleteAllTransactions', () => {
    it('should open confirm dialog', () => {
      const mockDialogRef = { afterClosed: () => of(false) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.deleteAllTransactions();

      expect(mockDialog.open).toHaveBeenCalled();
    });

    it('reports the number of transactions actually deleted', fakeAsync(() => {
      mockTransactionService.wipeTransactions.and.resolveTo({ deleted: 488, copiesPurged: 0 });
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.deleteAllTransactions();
      tick();

      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'settings.allTransactionsDeleted', { count: 488 }
      );
      expect(notifications.success).toHaveBeenCalled();
    }));

    it('says the rows are deleted and that households still show them when the copies were not purged', fakeAsync(() => {
      mockTransactionService.wipeTransactions.and.rejectWith(
        new CopiesNotPurgedError(40, { cause: new Error('unavailable') }));
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.deleteAllTransactions();
      tick();

      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'settings.transactionsDeletedCopiesKept', { count: 40 }
      );
      expect(notifications.error).toHaveBeenCalledOnceWith('settings.transactionsDeletedCopiesKept');
      expect(notifications.error).not.toHaveBeenCalledWith('settings.deleteTransactionsFailed');
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('says households still show deleted transactions when a run with no rows left fails to purge', fakeAsync(() => {
      mockTransactionService.wipeTransactions.and.rejectWith(
        new CopiesNotPurgedError(0, { cause: new Error('unavailable') }));
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.deleteAllTransactions();
      tick();

      expect(notifications.error).toHaveBeenCalledOnceWith('settings.householdCopiesNotPurged');
      expect(mockTranslationService.t).not.toHaveBeenCalledWith(
        'settings.transactionsDeletedCopiesKept', jasmine.anything());
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('says the households no longer show the rows when a run with no rows left purges their copies', fakeAsync(() => {
      mockTransactionService.wipeTransactions.and.resolveTo({ deleted: 0, copiesPurged: 40 });
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.deleteAllTransactions();
      tick();

      expect(notifications.success).toHaveBeenCalledOnceWith('settings.householdCopiesRemoved');
      expect(mockTranslationService.t).not.toHaveBeenCalledWith(
        'settings.allTransactionsDeleted', jasmine.anything());
    }));

    it('reports 0 deleted for an account that had nothing to delete', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.deleteAllTransactions();
      tick();

      expect(mockTranslationService.t).toHaveBeenCalledWith('settings.allTransactionsDeleted', { count: 0 });
      expect(notifications.success).toHaveBeenCalledOnceWith('settings.allTransactionsDeleted');
    }));

    it('says the delete failed, and to reload, when the client shuts down partway', fakeAsync(() => {
      mockTransactionService.wipeTransactions.and.rejectWith(new ClientShutDownError());
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.deleteAllTransactions();
      tick();

      expect(notifications.error).toHaveBeenCalledTimes(1);
      const [message] = notifications.error.calls.mostRecent().args;
      expect(message).toContain('settings.deleteTransactionsFailed');
      expect(message).toContain('insights.clientGoneTitle');
    }));

    it('keeps saying the delete failed for any other rejection', fakeAsync(() => {
      mockTransactionService.wipeTransactions.and.rejectWith(new Error('unavailable'));
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.deleteAllTransactions();
      tick();

      expect(notifications.error).toHaveBeenCalledOnceWith('settings.deleteTransactionsFailed');
      expect(mockTranslationService.t).not.toHaveBeenCalledWith(
        'settings.transactionsDeletedCopiesKept', jasmine.anything());
    }));
  });

  describe('exportFullBackup', () => {
    it('resolves true when the picker saves the file', fakeAsync(() => {
      let result: boolean | undefined;
      component.exportFullBackup().then(r => (result = r));
      tick();

      expect(result).toBeTrue();
    }));

    it('resolves false when the picker is cancelled', fakeAsync(() => {
      mockExportService.downloadBlobWithPicker.and.resolveTo(false);

      let result: boolean | undefined;
      component.exportFullBackup().then(r => (result = r));
      tick();

      expect(result).toBeFalse();
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('writes the one-shot read, not the window the signal holds', fakeAsync(() => {
      const full = [{ id: 't1' }, { id: 't2' }, { id: 't3' }] as Transaction[];
      mockTransactionService.transactions.set([full[0]]);
      mockTransactionService.exportAll.and.resolveTo(full);

      component.exportFullBackup();
      tick();

      const payload = mockExportService.exportToJSON.calls.mostRecent()
        .args[0] as { transactions: Transaction[] };
      expect(payload.transactions).toEqual(full);
    }));

    it('resolves false and notifies when the transactions read fails', fakeAsync(() => {
      mockTransactionService.exportAll.and.rejectWith(new Error('unavailable'));

      let result: boolean | undefined;
      component.exportFullBackup().then(r => (result = r));
      tick();

      expect(result).toBeFalse();
      expect(mockExportService.exportToJSON).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledWith('settings.backupExportFailed');
    }));
  });

  describe('deleteAccount', () => {
    function redirectSpy(): jasmine.Spy {
      return spyOn(
        component as unknown as { redirectToLogin: () => void },
        'redirectToLogin'
      );
    }

    function stubDialogs(...results: (boolean | undefined)[]): void {
      const refs = results.map(r => ({ afterClosed: () => of(r) }));
      mockDialog.open.and.returnValues(...(refs as never[]));
    }

    it('runs the cascade only after the backup offer, warning, and typed confirmation', fakeAsync(() => {
      const redirect = redirectSpy();
      stubDialogs(false, true, true);

      component.deleteAccount();
      tick();

      expect(mockDialog.open).toHaveBeenCalledTimes(3);
      const typedConfig = mockDialog.open.calls.argsFor(2)[1] as { data: { requireText?: string } };
      expect(typedConfig.data.requireText).toBe('DELETE');
      expect(mockExportService.downloadBlobWithPicker).not.toHaveBeenCalled();
      expect(mockAccountDeletion.deleteAccount).toHaveBeenCalledTimes(1);
      expect(redirect).toHaveBeenCalled();
    }));

    it('aborts when the backup offer is dismissed', fakeAsync(() => {
      const redirect = redirectSpy();
      stubDialogs(undefined);

      component.deleteAccount();
      tick();

      expect(mockDialog.open).toHaveBeenCalledTimes(1);
      expect(mockAccountDeletion.deleteAccount).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    }));

    it('stops when the chosen backup export is cancelled', fakeAsync(() => {
      const redirect = redirectSpy();
      mockExportService.downloadBlobWithPicker.and.resolveTo(false);
      stubDialogs(true);

      component.deleteAccount();
      tick();

      expect(mockDialog.open).toHaveBeenCalledTimes(1);
      expect(mockAccountDeletion.deleteAccount).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    }));

    it('stops when the chosen backup export fails to read the account', fakeAsync(() => {
      const redirect = redirectSpy();
      mockTransactionService.exportAll.and.rejectWith(new Error('unavailable'));
      stubDialogs(true);

      component.deleteAccount();
      tick();

      expect(mockDialog.open).toHaveBeenCalledTimes(1);
      expect(mockAccountDeletion.deleteAccount).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    }));

    it('reports the failed steps and stays signed in on a partial failure', fakeAsync(() => {
      const redirect = redirectSpy();
      mockAccountDeletion.deleteAccount.and.resolveTo({
        ok: false,
        failed: [
          { step: 'budgets', error: new Error('offline') },
          { step: 'userDoc', error: new Error('offline') }
        ]
      });
      stubDialogs(false, true, true);

      component.deleteAccount();
      tick();

      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'settings.deleteAccountFailedSteps', { steps: 'data.kinds.budgets.label, settings.profile' }
      );
      expect(notifications.error).toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
      expect(component.isDeletingAccount()).toBeFalse();
    }));

    for (const [locale, expected] of [
      ['en', 'App Lock, Offline Queue'],
      ['ja', 'アプリロック、オフラインキュー'],
      ['tc', '應用程式鎖定、離線佇列'],
    ] as const) {
      it(`names an unfinished deletion's failed steps in ${locale}, joined as ${locale} lists them, and no raw id`, fakeAsync(() => {
        mockTranslationService.t.and.callFake(catalogTranslator(locale));
        redirectSpy();
        mockAccountDeletion.deleteAccount.and.resolveTo({
          ok: false,
          failed: [
            { step: 'appLock', error: new Error('offline') },
            { step: 'offlineQueue', error: new Error('offline') }
          ]
        });
        stubDialogs(false, true, true);

        component.deleteAccount();
        tick();

        const message = notifications.error.calls.mostRecent().args[0] as string;
        expect(message).toContain(expected);
        expect(message).not.toMatch(/appLock|offlineQueue/);
      }));
    }

    it("still shows an unfinished deletion's notice when a failed step has no words, naming it by its id", fakeAsync(() => {
      mockTranslationService.t.and.callFake(catalogTranslator('en'));
      redirectSpy();
      mockAccountDeletion.deleteAccount.and.resolveTo({
        ok: false,
        failed: [
          { step: 'budgets', error: new Error('offline') },
          { step: 'retiredStep' as never, error: new Error('offline') }
        ]
      });
      stubDialogs(false, true, true);

      component.deleteAccount();
      tick();

      expect(notifications.error).toHaveBeenCalledTimes(1);
      const message = notifications.error.calls.mostRecent()?.args[0];
      expect(message).toContain(`${CATALOGS.en.data.kinds.budgets.label}, retiredStep`);
      expect(component.isDeletingAccount()).toBeFalse();
    }));

    it('surfaces a reauthentication failure as nothing-deleted', fakeAsync(() => {
      const redirect = redirectSpy();
      mockAccountDeletion.deleteAccount.and.resolveTo({
        ok: false,
        failed: [{ step: 'reauth', error: new Error('popup closed') }]
      });
      stubDialogs(false, true, true);

      component.deleteAccount();
      tick();

      expect(notifications.error).toHaveBeenCalledWith('settings.deleteAccountReauthFailed');
      expect(redirect).not.toHaveBeenCalled();
    }));
  });
});

describe('DataManagementComponent, through its own template', () => {
  let fixture: ComponentFixture<DataManagementComponent>;
  let component: DataManagementComponent;
  let backupRestore: jasmine.SpyObj<BackupRestoreService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let quota: {
    imageCount: ReturnType<typeof signal<number | null>>;
    refreshCount: jasmine.Spy;
    hasUnlimitedImages: jasmine.Spy;
    imageLimit: jasmine.Spy;
  };
  let counts: ReturnType<typeof signal<StoredDataCounts>>;
  let loadCounts: jasmine.Spy;
  let transactions: jasmine.SpyObj<TransactionService>;
  let lastMutation: WritableSignal<TransactionMutation | null>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const button = (label: string): HTMLButtonElement | undefined =>
    (Array.from(el().querySelectorAll('button')) as HTMLButtonElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );
  const link = (label: string): HTMLElement | undefined =>
    (Array.from(el().querySelectorAll('[routerlink], a, button')) as HTMLElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );
  /**
   * A preview row by the key in its description. Looked up by key rather than
   * by index so widening the backup with further sections does not move it.
   */
  const previewRow = (key: string): string | null => {
    const row = (Array.from(el().querySelectorAll('.preview-item')) as HTMLElement[]).find(
      item => item.querySelector('.preview-desc')?.textContent?.trim() === key
    );
    return row?.querySelector('.preview-amount')?.textContent?.trim() ?? null;
  };

  const spy = (name: string, methods: string[], resolve: unknown = []) => {
    const obj = jasmine.createSpyObj(name, methods);
    methods.forEach(m => (obj[m] as jasmine.Spy).and.resolveTo(resolve));
    return obj;
  };

  beforeEach(async () => {
    backupRestore = jasmine.createSpyObj('BackupRestoreService', ['parse', 'describe', 'restore']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    quota = {
      imageCount: signal<number | null>(null),
      refreshCount: jasmine.createSpy('refreshCount').and.resolveTo(0),
      hasUnlimitedImages: jasmine.createSpy('hasUnlimitedImages').and.returnValue(false),
      imageLimit: jasmine.createSpy('imageLimit').and.returnValue(200),
    };
    counts = signal<StoredDataCounts>({});
    loadCounts = jasmine.createSpy('loadCounts').and.resolveTo();
    transactions = spy('TransactionService', ['exportAll', 'addTransaction', 'wipeTransactions']);
    transactions.hasIndexedHouseholds = jasmine.createSpy('hasIndexedHouseholds').and.resolveTo(false);
    lastMutation = signal<TransactionMutation | null>(null);
    Object.assign(transactions, { lastMutation });

    await TestBed.configureTestingModule({
      imports: [DataManagementComponent],
      providers: [
        provideRouter([]),
        { provide: NotificationService, useValue: spy('NotificationService', ['success', 'error', 'info']) },
        { provide: ExportService, useValue: spy('ExportService', ['exportToJSON', 'exportTransactionsToCSV', 'downloadFile', 'parseImportFile']) },
        { provide: TransactionService, useValue: transactions },
        { provide: StoredDataService, useValue: { kinds: STORED_DATA_KINDS, counts, loadCounts } },
        {
          provide: CategoryService,
          useValue: Object.assign(spy('CategoryService', ['exportAll']), {
            loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
          }),
        },
        { provide: BudgetService, useValue: spy('BudgetService', ['exportAll']) },
        { provide: RecurringService, useValue: spy('RecurringService', ['exportAll']) },
        { provide: GoalService, useValue: spy('GoalService', ['exportAll']) },
        { provide: SearchHistoryService, useValue: spy('SearchHistoryService', ['exportAll']) },
        { provide: SearchAnswerHistoryService, useValue: spy('SearchAnswerHistoryService', ['exportAll']) },
        { provide: CategoryMemoryService, useValue: spy('CategoryMemoryService', ['exportAll']) },
        { provide: TagMemoryService, useValue: spy('TagMemoryService', ['exportAll']) },
        { provide: ImportHistoryService, useValue: spy('ImportHistoryService', ['exportAll']) },
        { provide: BackupRestoreService, useValue: backupRestore },
        { provide: InsightSnapshotService, useValue: spy('InsightSnapshotService', ['exportAll', 'deleteAll']) },
        { provide: AuthService, useValue: { signOut: jasmine.createSpy('signOut'), currentUser: signal(null) } },
        { provide: AccountDeletionService, useValue: spy('AccountDeletionService', ['deleteAccount'], { ok: true, failed: [] }) },
        { provide: Firestore, useValue: {} },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}` },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: ReceiptQuotaService, useValue: quota },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DataManagementComponent);
    component = fixture.componentInstance;
  });

  it('offers both exports, and locks them both while one runs', () => {
    fixture.detectChanges();

    const exports = Array.from(el().querySelectorAll('.export-btn')) as HTMLButtonElement[];
    expect(exports.length).toBe(2);
    expect(exports.map(b => b.querySelector('.btn-title')?.textContent?.trim()))
      .toEqual(['settings.fullBackup', 'settings.transactionsCsv']);
    expect(exports.every(b => !b.disabled)).toBeTrue();

    component.isExporting.set(true);
    fixture.detectChanges();

    expect((Array.from(el().querySelectorAll('.export-btn')) as HTMLButtonElement[])
      .every(b => b.disabled)).toBeTrue();
  });

  it("heads each of its five sections one level under the page's own heading", () => {
    fixture.detectChanges();

    const outline = headingOutline(el());
    expect(outline).toEqual([
      'h2 settings.exportData',
      'h2 import.smartImport',
      'h2 receiptImages.title',
      'h2 settings.importData',
      'h2 settings.dangerZone',
    ]);
  });

  it('routes into the import wizard and its history', () => {
    fixture.detectChanges();

    expect(link('import.startSmartImport')?.getAttribute('routerlink')).toBe('/import/file');
    expect(link('import.viewHistory')?.getAttribute('routerlink')).toBe('/import/history');
  });

  it('says nothing about receipt usage until the count is known', () => {
    fixture.detectChanges();
    expect(text('.receipt-usage')).toBe('');

    quota.imageCount.set(12);
    fixture.detectChanges();
    expect(text('.receipt-usage')).toBe('receiptImages.usage:{"used":12,"limit":200}');
  });

  it('drops the limit from the usage line when there is no limit', () => {
    quota.hasUnlimitedImages.and.returnValue(true);
    quota.imageCount.set(12);
    fixture.detectChanges();

    expect(text('.receipt-usage')).toBe('receiptImages.usageUnlimited:{"used":12}');
  });

  it('offers the dropzone as a keyboard-reachable target, and a spinner while it reads', () => {
    fixture.detectChanges();

    const dropzone = el().querySelector('.import-dropzone') as HTMLElement;
    expect(dropzone.getAttribute('role')).toBe('button');
    expect(dropzone.getAttribute('tabindex')).toBe('0');
    expect(text('.dropzone-text')).toBe('settings.uploadPrompt');

    component.isImporting.set(true);
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')).not.toBeNull();
    expect(el().querySelector('.dropzone-text')).toBeNull();
  });

  it('says the dropzone is busy while it reads a file, its spinner taking no focus', async () => {
    fixture.detectChanges();
    const dropzone = el().querySelector('.import-dropzone') as HTMLElement;
    expect(dropzone.getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

    component.isImporting.set(true);
    fixture.detectChanges();

    await expectBusyControl(dropzone, 'settings.processingFile', 'the dropzone');
  }, BUSY_CONTROL_TIMEOUT_MS);

  it("hides the reading dropzone's arc from assistive technology, and the busy dropzone passes axe", async () => {
    component.isImporting.set(true);
    fixture.detectChanges();
    const dropzone = el().querySelector('.import-dropzone') as HTMLElement;
    const arc = dropzone.querySelector('mat-spinner') as HTMLElement;

    expect(arc.getAttribute('aria-hidden')).toBe('true');
    expect(arc.getAttribute('aria-label')).toBeNull();
    expect(summarizeViolations(await runAxe(dropzone))).toEqual([]);
  }, BUSY_CONTROL_TIMEOUT_MS);

  describe('the backup upload area, pressed or clicked', () => {
    let area: HTMLElement;
    let picker: jasmine.Spy;

    beforeEach(() => {
      fixture.detectChanges();
      area = el().querySelector('.import-dropzone') as HTMLElement;
      picker = spyOn(el().querySelector('input[type="file"]') as HTMLInputElement, 'click').and.callThrough();
    });

    /** A key's keydown on the area, the way the browser delivers it. */
    function press(key: 'Enter' | ' '): KeyboardEvent {
      const keydown = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      area.dispatchEvent(keydown);
      return keydown;
    }

    it('cancels Space\'s keydown, so the page does not scroll under it', () => {
      expect(press(' ').defaultPrevented).withContext('Space\'s keydown cancelled').toBeTrue();
    });

    it('asks the input once for a press or a click, though the input\'s own click bubbles', () => {
      const words = el().querySelector<HTMLElement>('.dropzone-text');
      expect(words).withContext('the area\'s words').toBeTruthy();
      const actions: readonly (readonly [string, () => void])[] = [
        ['Space', () => press(' ')],
        ['Enter', () => press('Enter')],
        ['a click on the area', () => area.click()],
        ['a click on its words', () => words?.click()],
      ];

      for (const [action, act] of actions) {
        const before = picker.calls.count();
        act();
        expect(picker.calls.count() - before).withContext(`picker requests for ${action}`).toBe(1);
      }
    });
  });

  it('previews a full backup as its section counts, and offers a restore', () => {
    fixture.detectChanges();
    component.backupContents.set({
      version: '1.4', exportDate: '2026-03-04',
      transactions: 42, categories: 8, budgets: 3, recurring: 2, goals: 1, insightSnapshots: 6,
    } as never);
    component.showImportPreview.set(true);
    fixture.detectChanges();

    expect(text('.preview-header span')).toBe('settings.previewBackup:{"version":"1.4"}');
    expect(previewRow('settings.sectionTransactions')).toBe('42');
    expect(previewRow('settings.sectionCategories')).toBe('8');
    expect(previewRow('settings.sectionInsightSnapshots')).toBe('6');
    expect(button('settings.restoreBackup')).toBeDefined();
    expect(button('settings.importTransactions')).toBeUndefined();
  });

  it('previews a CSV as its first five rows and counts the rest', () => {
    fixture.detectChanges();
    component.importedTransactions.set(
      Array.from({ length: 7 }, (_, i) => ({
        date: new Date('2026-03-04T00:00:00Z'),
        description: `Row ${i}`,
        amount: 10 + i,
        type: 'expense' as const,
        currency: 'USD',
      })) as never
    );
    component.showImportPreview.set(true);
    fixture.detectChanges();

    expect(text('.preview-header span')).toBe('settings.previewTransactions:{"count":7}');
    expect(el().querySelectorAll('.preview-item').length).toBe(5);
    expect(text('.preview-more')).toBe('settings.moreTransactions:{"count":2}');
    expect(text('.preview-item .preview-amount')).toBe('-USD 10.00');
    expect(text('.preview-item .preview-date')).toBe('2026-03-04');
    expect(button('settings.importTransactions')).toBeDefined();
  });

  it('counts the rows that will land on the catch-all category', () => {
    fixture.detectChanges();
    component.importedTransactions.set([
      { date: new Date(), description: 'Lunch', amount: 12, type: 'expense', category: 'Restaurants', categoryId: 'food_restaurants' },
      { date: new Date(), description: 'Widget', amount: 8, type: 'expense', category: 'Nonexistent' },
      { date: new Date(), description: 'Gadget', amount: 5, type: 'expense', category: '' },
    ] as never);
    component.showImportPreview.set(true);
    fixture.detectChanges();

    expect(text('.unmatched-categories')).toBe('settings.csvUnmatchedCategories:{"count":2}');
  });

  it('says nothing about unmatched categories when the file carries no Category column at all', () => {
    fixture.detectChanges();
    component.importedTransactions.set([
      { date: new Date(), description: 'Lunch', amount: 12, type: 'expense' },
    ] as never);
    component.showImportPreview.set(true);
    fixture.detectChanges();

    expect(el().querySelector('.unmatched-categories')).toBeNull();
  });

  it('shows the progress bar only while an import is partway through', () => {
    fixture.detectChanges();
    component.showImportPreview.set(true);
    fixture.detectChanges();
    expect(el().querySelector('mat-progress-bar')).toBeNull();

    component.importProgress.set(40);
    fixture.detectChanges();
    expect(el().querySelector('mat-progress-bar')).not.toBeNull();
    expect(text('.progress-text')).toBe('settings.importingProgress:{"progress":40}');
    expect(el().querySelector('mat-progress-bar')?.getAttribute('aria-label'))
      .toBe('settings.importProgressLabel:{"progress":40}');

    component.importProgress.set(100);
    fixture.detectChanges();
    expect(el().querySelector('mat-progress-bar')).toBeNull();
  });

  it('carries both danger-zone actions, and locks account deletion while it runs', () => {
    fixture.detectChanges();

    const items = Array.from(el().querySelectorAll('.danger-item')) as HTMLElement[];
    expect(items.length).toBe(2);
    expect(items[0].querySelector('.danger-title')?.textContent?.trim())
      .toBe('settings.deleteAllTransactions');
    expect(el().querySelector('.danger-zone mat-progress-bar')).toBeNull();

    component.isDeletingAccount.set(true);
    fixture.detectChanges();

    const deleteAccount = (Array.from(el().querySelectorAll('.danger-item button')) as HTMLButtonElement[])[1];
    expect(deleteAccount.disabled).toBeTrue();
    const bar = el().querySelector('.danger-zone mat-progress-bar');
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute('aria-label')).toBe('common.loading');
  });

  it('reaches the receipt image manager from its own button', () => {
    const open = spyOn(component, 'openReceiptImageManager').and.resolveTo();
    fixture.detectChanges();

    button('receiptImages.manage')?.click();

    expect(open).toHaveBeenCalled();
  });

  describe('an action with nothing to act on', () => {
    const COUNTABLE = STORED_DATA_KINDS.filter(kind => kind.subcollection !== null).map(kind => kind.id);
    const everyKindAt = (count: number | null): StoredDataCounts =>
      Object.fromEntries(COUNTABLE.map(id => [id, count]));

    const fullBackup = () => (Array.from(el().querySelectorAll('.export-btn')) as HTMLButtonElement[])[0];
    const transactionsCsv = () => (Array.from(el().querySelectorAll('.export-btn')) as HTMLButtonElement[])[1];
    const manageImages = () => button('receiptImages.manage') as HTMLButtonElement;
    const deleteAll = () => (Array.from(el().querySelectorAll('.danger-item button')) as HTMLButtonElement[])[0];

    /** The page as the hub mounts it, once its read of the households has settled. */
    async function mount(): Promise<void> {
      fixture = TestBed.createComponent(DataManagementComponent);
      component = fixture.componentInstance;
      document.body.appendChild(fixture.nativeElement);
      await settle();
    }

    async function settle(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    function expectHeldWith(control: HTMLButtonElement, reason: string, where: string): void {
      expect(control.getAttribute('aria-disabled')).withContext(`${where}: aria-disabled`).toBe('true');
      expect(control.disabled).withContext(`${where}: natively disabled, which would take it out of the tab order`).toBeFalse();
      control.focus();
      expect(document.activeElement).withContext(`${where}: focus`).toBe(control);
      const hint = document.getElementById(control.getAttribute('aria-describedby') ?? '');
      expect(hint?.textContent?.trim()).withContext(`${where}: the reason shown`).toBe(reason);
      expect(hint?.getBoundingClientRect().height).withContext(`${where}: the reason, drawn`).toBeGreaterThan(0);
      expect(el().contains(hint)).withContext(`${where}: the reason, on the page`).toBeTrue();
      expect(accessibleDescription(control)).withContext(`${where}: the description`).toBe(reason);
    }

    function expectOffered(control: HTMLButtonElement, where: string): void {
      expect(control.getAttribute('aria-disabled')).withContext(`${where}: aria-disabled`).toBeNull();
      expect(control.disabled).withContext(`${where}: disabled`).toBeFalse();
      expect(control.getAttribute('aria-describedby')).withContext(`${where}: a description`).toBeNull();
    }

    it('describes each held action by the reason on its own page, with two pages in the document', async () => {
      counts.set(everyKindAt(0));
      quota.imageCount.set(0);
      transactions.hasIndexedHouseholds.and.resolveTo(false);
      const reasonIds = async (): Promise<(string | null)[]> => {
        await mount();
        return [fullBackup(), transactionsCsv(), manageImages(), deleteAll()].map(control => {
          const id = control.getAttribute('aria-describedby');
          expect(el().querySelector(`.action-reason[id="${id}"]`)).withContext(`the reason ${id} names, on its own page`).not.toBeNull();
          return id;
        });
      };

      const ids = [...(await reasonIds()), ...(await reasonIds())];

      expect(new Set(ids).size).withContext(`eight ids: ${ids.join(', ')}`).toBe(8);
    });

    describe('Full Backup', () => {
      it('is held, with its reason, once every countable kind counts 0', async () => {
        counts.set(everyKindAt(0));
        await mount();

        expectHeldWith(fullBackup(), 'settings.nothingToBackUp', 'Full Backup');

        fullBackup().click();
        await settle();
        expect(transactions.exportAll).withContext('a backup read').not.toHaveBeenCalled();
      });

      it('takes no count from secrets, which has none', async () => {
        expect(COUNTABLE).not.toContain('secrets');
        counts.set(everyKindAt(0));
        await mount();

        expect(counts().secrets).toBeUndefined();
        expectHeldWith(fullBackup(), 'settings.nothingToBackUp', 'Full Backup');
      });

      for (const kind of COUNTABLE) {
        it(`stays offered while ${kind} alone holds a record`, async () => {
          counts.set({ ...everyKindAt(0), [kind]: 1 });
          await mount();

          expectOffered(fullBackup(), 'Full Backup');
        });
      }

      it('stays offered while one count is still loading, and while one is unavailable', async () => {
        const loading = everyKindAt(0);
        delete loading.goals;
        counts.set(loading);
        await mount();
        expectOffered(fullBackup(), 'Full Backup, a count loading');

        counts.set({ ...everyKindAt(0), goals: null });
        fixture.detectChanges();
        expectOffered(fullBackup(), 'Full Backup, a count unavailable');
      });

      it('stays offered before any count has landed', async () => {
        await mount();

        expectOffered(fullBackup(), 'Full Backup');
        expect(el().querySelector('.action-reason')).withContext('a reason, anywhere').toBeNull();
      });

      it('still runs for the account deletion that offers a backup, whatever is stored', async () => {
        counts.set(everyKindAt(0));
        await mount();

        await component.exportFullBackup();

        expect(transactions.exportAll).toHaveBeenCalledTimes(1);
      });

      it('is locked outright, as before, while an export runs', async () => {
        counts.set(everyKindAt(0));
        await mount();
        component.isExporting.set(true);
        fixture.detectChanges();

        expect(fullBackup().disabled).toBeTrue();
        expect(transactionsCsv().disabled).toBeTrue();
      });
    });

    describe('Transactions CSV', () => {
      it('is held, with its reason, at a ready count of 0, whatever else is stored', async () => {
        counts.set({ ...everyKindAt(3), transactions: 0 });
        await mount();

        expectHeldWith(transactionsCsv(), 'settings.noTransactionsToExport', 'Transactions CSV');
        expectOffered(fullBackup(), 'Full Backup');

        transactionsCsv().click();
        await component.exportTransactionsCSV();
        expect(transactions.exportAll).withContext('a read of the rows').not.toHaveBeenCalled();
      });

      it('stays offered while its count is loading, unavailable, or above 0', async () => {
        await mount();
        expectOffered(transactionsCsv(), 'loading');

        counts.set({ transactions: null });
        fixture.detectChanges();
        expectOffered(transactionsCsv(), 'unavailable');

        counts.set({ transactions: 2 });
        fixture.detectChanges();
        expectOffered(transactionsCsv(), 'two rows');
      });
    });

    describe('Manage receipt images', () => {
      it('is held, with its reason, once the image count is known to be 0', async () => {
        quota.imageCount.set(0);
        await mount();

        expectHeldWith(manageImages(), 'receiptImages.noneYet', 'Manage receipt images');

        manageImages().click();
        await component.openReceiptImageManager();
        expect(dialog.open).not.toHaveBeenCalled();
      });

      it('stays offered before the image count is known, and with an image', async () => {
        await mount();
        expectOffered(manageImages(), 'before the count');

        quota.imageCount.set(1);
        fixture.detectChanges();
        expectOffered(manageImages(), 'one image');
      });
    });

    describe('Delete All', () => {
      it('is held, with its reason, at a ready count of 0 for an account whose index names no household', async () => {
        counts.set({ transactions: 0 });
        transactions.hasIndexedHouseholds.and.resolveTo(false);
        await mount();

        expectHeldWith(deleteAll(), 'settings.noTransactionsToDelete', 'Delete All');

        deleteAll().click();
        component.deleteAllTransactions();
        expect(dialog.open).not.toHaveBeenCalled();
        expect(transactions.wipeTransactions).not.toHaveBeenCalled();
      });

      const inAHousehold: readonly [string, () => void][] = [
        ['its index names a household', () => transactions.hasIndexedHouseholds.and.resolveTo(true)],
        [
          'the read of its index is still out',
          () => transactions.hasIndexedHouseholds.and.returnValue(new Promise<boolean>(() => undefined)),
        ],
        ['the read of its index failed', () => transactions.hasIndexedHouseholds.and.rejectWith(new Error('unavailable'))],
      ];

      for (const [state, arrange] of inAHousehold) {
        it(`stays offered at a ready count of 0 when ${state}, described by what the run does`, async () => {
          counts.set({ transactions: 0 });
          arrange();
          await mount();

          const control = deleteAll();
          expect(control.getAttribute('aria-disabled')).toBeNull();
          expect(control.disabled).toBeFalse();
          const hint = document.getElementById(control.getAttribute('aria-describedby') ?? '');
          expect(hint?.textContent?.trim()).withContext('the line shown').toBe('settings.deleteAllHouseholdOnly');
          expect(hint?.getBoundingClientRect().height).withContext('the line, drawn').toBeGreaterThan(0);
          expect(hint?.closest('.danger-item')).withContext('the line, beside the button').toBe(control.closest('.danger-item'));
          expect(accessibleDescription(control)).toBe('settings.deleteAllHouseholdOnly');
        });
      }

      it('still runs the wipe through both confirms for an account with no rows whose index names a household', async () => {
        counts.set({ transactions: 0 });
        transactions.hasIndexedHouseholds.and.resolveTo(true);
        transactions.wipeTransactions.and.resolveTo({ deleted: 0, copiesPurged: 3 });
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        await mount();

        deleteAll().click();
        await settle();

        expect(dialog.open).withContext('the two confirms').toHaveBeenCalledTimes(2);
        expect(dialog.open.calls.mostRecent().args[1]?.data).toEqual(jasmine.objectContaining({ requireText: 'DELETE' }));
        expect(transactions.wipeTransactions).toHaveBeenCalledTimes(1);
        expect(TestBed.inject(NotificationService).success).toHaveBeenCalledOnceWith('settings.householdCopiesRemoved');
      });

      it('is offered with no description while the account holds rows, whatever its index names', async () => {
        counts.set({ transactions: 4 });
        await mount();
        expectOffered(deleteAll(), 'no household');
        expect(el().querySelector('.danger-item .action-reason')).toBeNull();
      });

      it('is offered with no description while the count is loading or unavailable', async () => {
        await mount();
        expectOffered(deleteAll(), 'loading');

        counts.set({ transactions: null });
        fixture.detectChanges();
        expectOffered(deleteAll(), 'unavailable');
      });

      it('leaves Delete account as it was', async () => {
        counts.set(everyKindAt(0));
        await mount();

        const deleteAccount = (Array.from(el().querySelectorAll('.danger-item button')) as HTMLButtonElement[])[1];
        expectOffered(deleteAccount, 'Delete account');
      });
    });

    describe('the counts, read again', () => {
      beforeEach(() => {
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      });

      it('after a wipe', async () => {
        counts.set({ transactions: 4 });
        transactions.wipeTransactions.and.resolveTo({ deleted: 4, copiesPurged: 0 });
        await mount();
        expect(loadCounts).withContext('before the wipe').not.toHaveBeenCalled();

        deleteAll().click();
        await settle();

        expect(transactions.wipeTransactions).toHaveBeenCalledTimes(1);
        expect(loadCounts).toHaveBeenCalledTimes(1);
      });

      it('after a wipe that left copies in a household', async () => {
        counts.set({ transactions: 4 });
        transactions.wipeTransactions.and.rejectWith(new CopiesNotPurgedError(4, { cause: new Error('unavailable') }));
        await mount();

        deleteAll().click();
        await settle();

        expect(loadCounts).toHaveBeenCalledTimes(1);
      });

      it('not for a wipe that was never confirmed', async () => {
        counts.set({ transactions: 4 });
        dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
        await mount();

        deleteAll().click();
        await settle();

        expect(transactions.wipeTransactions).not.toHaveBeenCalled();
        expect(loadCounts).not.toHaveBeenCalled();
      });

      it('after a backup is restored', async () => {
        backupRestore.restore.and.resolveTo({ transactions: 2, skipped: [] } as never);
        await mount();
        component.pendingBackup.set({} as ExportData);

        await component.confirmImport();
        await settle();

        expect(backupRestore.restore).toHaveBeenCalledTimes(1);
        expect(loadCounts).toHaveBeenCalledTimes(1);
      });

      it('after a CSV import', async () => {
        const exports = TestBed.inject(ExportService) as jasmine.SpyObj<ExportService>;
        exports.parseImportedData = jasmine.createSpy('parseImportedData').and.returnValue([]);
        await mount();
        component.importedTransactions.set([
          { date: new Date(2026, 0, 2), description: 'Coffee', amount: 4.5, type: 'expense' },
        ]);

        await component.confirmImport();
        await settle();

        expect(loadCounts).toHaveBeenCalledTimes(1);
      });
    });

    describe('the counts, after a transaction is written or removed while the page is open', () => {
      it('are not read as the page is built, whatever was written before it', async () => {
        lastMutation.set({ kind: 'add', id: 'earlier', seq: 7 });
        counts.set(everyKindAt(0));
        await mount();

        expect(loadCounts).withContext('a read by the actions, beside the one the hub makes').not.toHaveBeenCalled();
        expectHeldWith(transactionsCsv(), 'settings.noTransactionsToExport', 'Transactions CSV');
      });

      it('are read once, and the held actions are offered once the new counts land', async () => {
        counts.set(everyKindAt(0));
        await mount();
        expectHeldWith(fullBackup(), 'settings.nothingToBackUp', 'Full Backup, at zero');
        expectHeldWith(transactionsCsv(), 'settings.noTransactionsToExport', 'Transactions CSV, at zero');
        expectHeldWith(deleteAll(), 'settings.noTransactionsToDelete', 'Delete All, at zero');
        loadCounts.and.callFake(async () => counts.set({ ...everyKindAt(0), transactions: 1 }));

        lastMutation.set({ kind: 'add', id: 'quick-add', seq: 1 });
        await settle();

        expect(loadCounts).withContext('reads of the counts').toHaveBeenCalledTimes(1);
        expectOffered(fullBackup(), 'Full Backup, with a row');
        expectOffered(transactionsCsv(), 'Transactions CSV, with a row');
        expectOffered(deleteAll(), 'Delete All, with a row');
      });

      it('are read once more when the last row is removed, and the actions are held again', async () => {
        counts.set({ ...everyKindAt(0), transactions: 1 });
        await mount();
        expectOffered(transactionsCsv(), 'Transactions CSV, with a row');
        loadCounts.and.callFake(async () => counts.set(everyKindAt(0)));

        lastMutation.set({ kind: 'delete', id: 'only-row', seq: 1 });
        await settle();

        expect(loadCounts).withContext('reads of the counts').toHaveBeenCalledTimes(1);
        expectHeldWith(transactionsCsv(), 'settings.noTransactionsToExport', 'Transactions CSV, at zero');
        expectHeldWith(deleteAll(), 'settings.noTransactionsToDelete', 'Delete All, at zero');
      });

      it('are read once for each write that follows', async () => {
        await mount();

        lastMutation.set({ kind: 'add', id: 'first', seq: 1 });
        await settle();
        lastMutation.set({ kind: 'update', id: 'first', seq: 2 });
        await settle();

        expect(loadCounts).withContext('reads of the counts').toHaveBeenCalledTimes(2);
      });

      it('are not read row by row while an import runs, nor when the account signs out', async () => {
        await mount();
        component.isImporting.set(true);

        lastMutation.set({ kind: 'add', id: 'imported', seq: 1 });
        await settle();
        expect(loadCounts).withContext('a read for an imported row').not.toHaveBeenCalled();

        component.isImporting.set(false);
        lastMutation.set(null);
        await settle();
        expect(loadCounts).withContext('a read at sign-out').not.toHaveBeenCalled();
      });

      it('are read once, not twice, by an import whose own rows are the last writes', async () => {
        const exports = TestBed.inject(ExportService) as jasmine.SpyObj<ExportService>;
        exports.parseImportedData = jasmine.createSpy('parseImportedData').and.returnValue([
          { type: 'income', amount: 4.5, currency: 'USD', categoryId: 'salary', description: 'Coffee', date: new Date(2026, 0, 2) },
        ]);
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        transactions.addTransaction.and.callFake(async () => {
          lastMutation.set({ kind: 'add', id: 'imported', seq: 1 });
          return 'imported';
        });
        await mount();
        component.importedTransactions.set([
          { date: new Date(2026, 0, 2), description: 'Coffee', amount: 4.5, type: 'income' },
        ]);

        await component.confirmImport();
        await settle();

        expect(transactions.addTransaction).toHaveBeenCalledTimes(1);
        expect(loadCounts).withContext('reads of the counts').toHaveBeenCalledTimes(1);
      });
    });

    it('says each reason in English as it was agreed, and holds it in every catalog', () => {
      const agreed: Record<string, string> = {
        'settings.nothingToBackUp': 'There is nothing stored to back up yet.',
        'settings.noTransactionsToExport': 'There are no transactions to export yet.',
        'receiptImages.noneYet': 'There are no receipt images yet.',
        'settings.noTransactionsToDelete': 'There are no transactions to delete.',
        'settings.deleteAllHouseholdOnly':
          'You have no transactions of your own. Delete All will remove your rows from your households.',
      };
      for (const [key, words] of Object.entries(agreed)) {
        expect(catalogTranslator('en', { strict: true })(key)).toBe(words);
        for (const locale of ['ja', 'tc'] as const) {
          expect(catalogTranslator(locale, { strict: true })(key)).withContext(`${locale} ${key}`).not.toBe(words);
        }
      }
    });
  });

  describe('a CSV preview date, in each language', () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    /** What `localeDate`'s medium style renders, by language and ISO day. */
    const MEDIUM: Record<string, Record<string, string>> = {
      en: { '2026-05-10': 'May 10, 2026', '2026-03-04': 'Mar 4, 2026' },
      ja: { '2026-10-17': '2026年10月17日', '2026-03-04': '2026年3月4日' },
    };

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    /**
     * The preview a CSV of one row per day in `MEDIUM[language]` reaches, the
     * rows' amounts in that order.
     */
    function preview(
      language: string,
      amounts = [10, 11]
    ): { row: HTMLElement; date: HTMLElement; description: HTMLElement; amount: HTMLElement }[] {
      const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
      translation.currentLocale.set(language);
      spyOn(TestBed.inject(LocaleFormatService), 'formatDate').and.callFake(
        value => MEDIUM[translation.currentLocale()][(value as Date).toISOString().slice(0, 10)] ?? ''
      );
      el().style.fontFamily = FACE;
      fixture.detectChanges();
      component.importedTransactions.set(
        Object.keys(MEDIUM[language]).map((day, i) => ({
          date: new Date(`${day}T00:00:00Z`),
          description: `Row ${i}`,
          amount: amounts[i],
          type: 'expense' as const,
          currency: 'USD',
        })) as never
      );
      component.showImportPreview.set(true);
      fixture.detectChanges();

      return (Array.from(el().querySelectorAll('.preview-item')) as HTMLElement[]).map(row => ({
        row,
        date: row.querySelector('.preview-date') as HTMLElement,
        description: row.querySelector('.preview-desc') as HTMLElement,
        amount: row.querySelector('.preview-amount') as HTMLElement,
      }));
    }

    /**
     * Where the laid-out text ends, which a box that does not wrap can overrun.
     * Verdana's digits are wider than the app's PT Sans and a CJK glyph falls
     * back to whatever face the machine has, so the Japanese case holds only
     * that its date ends before the description.
     */
    function textEnd(element: Element): number {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().right;
    }

    it('keeps a Japanese date on one line, ending before its description, in boxes of one width', () => {
      const rows = preview('ja');
      expect(rows.map(row => row.date.textContent?.trim())).toEqual(['2026年10月17日', '2026年3月4日']);

      for (const { date, description } of rows) {
        const shown = date.textContent?.trim();
        expect(textLines(date)).withContext(`${shown} lines`).toBe(1);
        expect(textEnd(date))
          .withContext(`${shown} text end against its description's start, px`)
          .toBeLessThanOrEqual(description.getBoundingClientRect().left);
      }
      expect(rows[1].date.getBoundingClientRect().width)
        .withContext('the short date box against the long one, px')
        .toBe(rows[0].date.getBoundingClientRect().width);
    });

    /** The English dates, each on one line inside its box, the boxes of one width. */
    function expectEnglishDatesHeld(where: string): void {
      const rows = preview('en');
      expect(rows.map(row => row.date.textContent?.trim())).toEqual(['May 10, 2026', 'Mar 4, 2026']);

      for (const { date } of rows) {
        const shown = `${where}: ${date.textContent?.trim()}`;
        expect(textLines(date)).withContext(`${shown} lines`).toBe(1);
        expect(date.scrollWidth).withContext(`${shown} text width against its box, px`).toBeLessThanOrEqual(date.clientWidth);
      }
      expect(rows[1].date.getBoundingClientRect().width)
        .withContext(`${where}: the short date box against the long one, px`)
        .toBe(rows[0].date.getBoundingClientRect().width);
    }

    it('keeps an English date on one line, inside its box, in boxes of one width', () => {
      expectEnglishDatesHeld('at the default font scale');
    });

    it('keeps an English date inside its box at the Extra large font scale (pin)', () => {
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      expectEnglishDatesHeld('at Extra large');
    });

    describe('the row at a 320 px phone', () => {
      /**
       * The description's floor in the stylesheet. A 320 px phone leaves the
       * preview 256 px and each row 224 px with 200 of content, too little at
       * any font scale for the date, this floor and -USD 12345.67 on one line,
       * so the case holds a row that wraps.
       */
      const DESCRIPTION_FLOOR_PX = 56;

      it('keeps every part inside the row at every font scale, the description at its floor or wider', () => {
        const host = el();
        host.style.display = 'block';
        host.style.width = '256px';
        const rows = preview('en', [12345.67, 4.5]);
        expect(rows.map(({ amount }) => amount.textContent?.trim())).toEqual(['-USD 12345.67', '-USD 4.50']);

        for (const scale of FONT_SCALES) {
          document.documentElement.style.setProperty('--app-font-scale', String(scale));
          for (const { row, date, description, amount } of rows) {
            const shown = `at ${scale}: ${amount.textContent?.trim()}`;
            const edges = row.getBoundingClientRect();
            expect(edges.width).withContext(`${shown}: the row, px`).toBeCloseTo(224, 0);
            const contentEnd = edges.right - parseFloat(getComputedStyle(row).paddingRight);
            for (const [name, part] of [['date', date], ['description', description], ['amount', amount]] as const) {
              expect(part.getBoundingClientRect().right)
                .withContext(`${shown}: the ${name}'s end against the row's content edge, px`)
                .toBeLessThanOrEqual(contentEnd);
            }
            expect(amount.getBoundingClientRect().right)
              .withContext(`${shown}: the amount's end, on whichever line, against the row's content edge, px`)
              .toBeCloseTo(contentEnd, 0);
            expect(description.getBoundingClientRect().width)
              .withContext(`${shown}: the description's width, px`)
              .toBeGreaterThanOrEqual(DESCRIPTION_FLOOR_PX);
          }
        }
      });
    });
  });

  describe('the Smart Import actions at phone width', () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    const ROW_WIDTH_PX = 261;
    /** The section's 20 px padding and 1 px border, a side. */
    const SECTION_INSET_PX = 21;

    /**
     * The row in a section `sectionWidth` px wide, with each action's label
     * checked to be one line inside it. Returns the line each action stands
     * on, by its top edge.
     */
    function actionLines(sectionWidth: number, where: string): number[] {
      (TestBed.inject(TranslationService) as unknown as TranslationStub).t = catalogTranslator('en');
      const host = el();
      host.style.display = 'block';
      host.style.width = `${sectionWidth}px`;
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
      fixture.detectChanges();

      const row = el().querySelector('.smart-import-actions') as HTMLElement;
      const edges = row.getBoundingClientRect();
      expect(edges.width).withContext(`${where}: the row, px`).toBeCloseTo(sectionWidth - 2 * SECTION_INSET_PX, 0);

      const actions = Array.from(row.querySelectorAll<HTMLElement>('button'));
      const label = (action: HTMLElement) => action.querySelector('.mdc-button__label') as HTMLElement;
      expect(actions.map(action => label(action).textContent?.trim())).toEqual(['Start Smart Import', 'View History']);
      for (const action of actions) {
        const shown = `${where}: ${label(action).textContent?.trim()}`;
        const box = action.getBoundingClientRect();
        expect(textLines(label(action))).withContext(`${shown}: label lines`).toBe(1);
        expect(box.left).withContext(`${shown}: start against the row's, px`).toBeGreaterThanOrEqual(edges.left);
        expect(box.right).withContext(`${shown}: end against the row's, px`).toBeLessThanOrEqual(edges.right);
      }
      return actions.map(action => Math.round(action.getBoundingClientRect().top));
    }

    it('puts each action on one line inside the 261 px row, in English', () => {
      actionLines(ROW_WIDTH_PX + 2 * SECTION_INSET_PX, 'at 375 px');
    });

    it('keeps both actions side by side where the row holds them, in English (pin)', () => {
      const lines = actionLines(600, 'in a 600 px section');
      expect(new Set(lines).size).withContext('lines the two actions stand on').toBe(1);
    });
  });

  describe('colours, as painted', () => {
    const THEMES = ['light', 'dark'] as const;

    /** Runs `fn` with `value` laid inline on `node` as `property`, then takes it off again. */
    function withInline(node: HTMLElement, property: string, value: string, fn: () => void): void {
      node.style.setProperty(property, value);
      try {
        settleAnimations(document);
        fn();
      } finally {
        node.style.removeProperty(property);
      }
    }

    it('paints the danger zone as an error tint on the card, its items on the card, and its copy at AA, in both themes', () => {
      fixture.detectChanges();
      const zone = el().querySelector('.danger-zone') as HTMLElement;
      const items = Array.from(zone.querySelectorAll('.danger-item')) as HTMLElement[];
      expect(items.length).withContext('the two danger items').toBe(2);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          const zoneStyle = getComputedStyle(zone);
          expect(zoneStyle.backgroundColor)
            .withContext(`${theme} zone fill`)
            .toBe(computedAs('color-mix(in srgb, var(--color-error) 8%, var(--surface-card))', 'background-color'));
          expect(zoneStyle.borderTopColor)
            .withContext(`${theme} zone edge`)
            .toBe(computedAs('color-mix(in srgb, var(--color-error) 30%, transparent)', 'border-top-color'));

          expectPainted(zone.querySelector('.section-header h2'), '--text-primary', `${theme} heading`);
          expectPainted(zone.querySelector('.section-description'), '--text-muted', `${theme} description`);
          expectPainted(zone.querySelector('.section-icon.danger'), '--color-error', `${theme} warning glyph`, 3);

          items.forEach((item, i) => {
            expect(getComputedStyle(item).backgroundColor)
              .withContext(`${theme} item ${i} fill`)
              .toBe(tokenValue('--surface-card', 'background-color'));
            expectPainted(item.querySelector('.danger-title'), '--text-primary', `${theme} item ${i} title`);
            expectPainted(item.querySelector('.danger-desc'), '--text-muted', `${theme} item ${i} description`);
          });
        });
      }
    });

    it('tints Smart Import from accent to AI over the page, with its AI glyphs in --color-ai and its copy at AA at both ends, in both themes', () => {
      fixture.detectChanges();
      const section = el().querySelector('.smart-import-section') as HTMLElement;
      const features = Array.from(section.querySelectorAll('.feature-item')) as HTMLElement[];
      expect(features.length).withContext('the four features').toBe(4);
      /**
       * The tint's two ends. The painted helpers do not see a gradient, so each
       * end is laid under the section in turn as a flat fill and the copy is
       * measured on both.
       */
      const ends = {
        start: 'color-mix(in srgb, var(--color-accent) 10%, var(--surface-background))',
        end: 'color-mix(in srgb, var(--color-ai) 10%, var(--surface-background))',
      };

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          const style = getComputedStyle(section);
          expect(style.backgroundImage)
            .withContext(`${theme} tint`)
            .toBe(computedAs(`linear-gradient(to right, ${ends.start}, ${ends.end})`, 'background-image'));
          expect(style.borderTopColor)
            .withContext(`${theme} edge`)
            .toBe(computedAs('color-mix(in srgb, var(--color-accent) 30%, transparent)', 'border-top-color'));

          for (const [name, end] of Object.entries(ends)) {
            withInline(section, 'background', end, () => {
              const at = `${theme}, at the ${name}`;
              expectPainted(section.querySelector('.section-header h2'), '--text-primary', `${at}: heading`);
              expectPainted(section.querySelector('.section-description'), '--text-muted', `${at}: description`);
              expectPainted(section.querySelector('.section-icon.ai-icon'), '--color-ai', `${at}: AI glyph`, 3);
              features.forEach((feature, i) => {
                expectPainted(feature.querySelector('span'), '--text-secondary', `${at}: feature ${i}`);
                expectPainted(feature.querySelector('mat-icon'), '--color-ai', `${at}: feature ${i} glyph`, 3);
              });
            });
          }
        });
      }
    });

    it('paints the export buttons in the text tokens on the page, edged in --border-primary, in both themes', () => {
      fixture.detectChanges();
      const buttons = Array.from(el().querySelectorAll('.export-btn')) as HTMLElement[];
      expect(buttons.length).withContext('the two exports').toBe(2);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          buttons.forEach((exportButton, i) => {
            settleAnimations(document);
            expect(getComputedStyle(exportButton).borderTopColor)
              .withContext(`${theme} export ${i} edge`)
              .toBe(tokenValue('--border-primary', 'border-top-color'));
            expectPainted(exportButton.querySelector('.btn-title'), '--text-primary', `${theme} export ${i} title`);
            expectPainted(exportButton.querySelector('.btn-subtitle'), '--text-muted', `${theme} export ${i} subtitle`);
          });
        });
      }
    });

    it('tints a hovered export button with the primary over the page, its copy still at AA, in both themes', () => {
      fixture.detectChanges();
      const exportButton = el().querySelector('.export-btn') as HTMLElement;
      const fill = hoverValue(exportButton, '.export-btn', 'background-color');
      const edge = hoverValue(exportButton, '.export-btn', 'border-color');
      expect(fill).withContext('the hover fill').toBe('color-mix(in srgb, var(--color-primary) 10%, var(--surface-background))');
      expect(edge)
        .withContext('the hover edge')
        .toBe('var(--tinted-edge-firm, color-mix(in srgb, var(--color-primary) 40%, transparent))');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          withInline(exportButton, 'background-color', fill, () => {
            expectPainted(exportButton.querySelector('.btn-title'), '--text-primary', `${theme} hovered title`);
            expectPainted(exportButton.querySelector('.btn-subtitle'), '--text-muted', `${theme} hovered subtitle`);
          });
        });
      }
    });

    it('paints the dropzone in the text tokens on its subtle fill, at rest and hovered, in both themes', () => {
      fixture.detectChanges();
      const zone = el().querySelector('.import-dropzone') as HTMLElement;
      const glyph = zone.querySelector('mat-icon') as HTMLElement;
      const fill = hoverValue(zone, '.import-dropzone', 'background');
      const edge = hoverValue(zone, '.import-dropzone', 'border-color');
      const hoveredGlyph = hoverValue(glyph, '.import-dropzone', 'color');
      expect(fill).withContext('the hover fill').toBe('color-mix(in srgb, var(--color-primary) 10%, var(--surface-subtle))');
      expect(edge)
        .withContext('the hover edge')
        .toBe('var(--tinted-edge-firm, color-mix(in srgb, var(--color-primary) 40%, transparent))');
      expect(hoveredGlyph).withContext('the hovered glyph').toBe('var(--color-primary)');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          const style = getComputedStyle(zone);
          expect(style.borderTopColor).withContext(`${theme} edge`).toBe(tokenValue('--border-primary', 'border-top-color'));
          expect(style.borderTopStyle).withContext(`${theme} edge style`).toBe('dashed');
          expect(style.backgroundColor).withContext(`${theme} fill`).toBe(tokenValue('--surface-subtle', 'background-color'));
          expectPainted(glyph, '--text-muted', `${theme} glyph`, 3);
          expectPainted(zone.querySelector('.dropzone-text'), '--text-secondary', `${theme} prompt`);
          expectPainted(zone.querySelector('.dropzone-hint'), '--text-muted', `${theme} hint`);

          withInline(zone, 'background', fill, () => {
            withInline(glyph, 'color', hoveredGlyph, () => {
              expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
                .withContext(`${theme} hovered glyph on the hovered fill`)
                .toBeGreaterThanOrEqual(3);
            });
            expectPainted(zone.querySelector('.dropzone-text'), '--text-secondary', `${theme} hovered prompt`);
            expectPainted(zone.querySelector('.dropzone-hint'), '--text-muted', `${theme} hovered hint`);
          });
        });
      }
    });

    it('paints a CSV preview in the text tokens, divided from its actions by --border-primary, in both themes', () => {
      fixture.detectChanges();
      component.importedTransactions.set(
        Array.from({ length: 6 }, (_, i) => ({
          date: new Date('2026-03-04T00:00:00Z'),
          description: `Row ${i}`,
          amount: 10 + i,
          type: 'expense' as const,
          currency: 'USD',
        })) as never
      );
      component.showImportPreview.set(true);
      fixture.detectChanges();
      const row = el().querySelector('.preview-item') as HTMLElement;
      const actions = el().querySelector('.preview-actions') as HTMLElement;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(el().querySelector('.preview-header'), '--text-secondary', `${theme} header`);
          expectPainted(row.querySelector('.preview-date'), '--text-muted', `${theme} date`);
          expectPainted(row.querySelector('.preview-desc'), '--text-secondary', `${theme} description`);
          expectPainted(el().querySelector('.preview-more'), '--text-muted', `${theme} the rest`);
          expect(getComputedStyle(actions).borderTopColor)
            .withContext(`${theme} actions divider`)
            .toBe(tokenValue('--border-primary', 'border-top-color'));
        });
      }
    });
  });
});

/**
 * Every text-label appearance Material offers, each alone in a flex row of
 * the probe's width, once bare and once with a leading icon, which moves a
 * text button onto Material's own icon padding rule. Then the controls the
 * rule must not reach: an icon button, a FAB and a mini FAB.
 */
@Component({
  standalone: true,
  imports: [MatButtonModule, MatIconModule],
  template: `
    @for (appearance of appearances; track appearance) {
      @for (icon of [false, true]; track icon) {
        <div class="probe-row" [style.width.px]="width()">
          <button type="button" [matButton]="appearance" [attr.data-probe]="appearance + (icon ? ' with an icon' : '')">
            @if (icon) {
              <mat-icon>upload</mat-icon>
            }
            {{ label() }}
          </button>
        </div>
      }
    }
    <div class="probe-row">
      <button type="button" mat-icon-button data-untouched="icon button" aria-label="Upload"><mat-icon>upload</mat-icon></button>
      <button type="button" mat-fab data-untouched="FAB" aria-label="Upload"><mat-icon>upload</mat-icon></button>
      <button type="button" mat-mini-fab data-untouched="mini FAB" aria-label="Upload"><mat-icon>upload</mat-icon></button>
    </div>
  `,
  styles: `.probe-row { display: flex; }`,
})
class ButtonLabelProbeComponent {
  readonly appearances = ['text', 'filled', 'elevated', 'outlined', 'tonal'] as const;
  readonly width = signal(90);
  readonly label = signal('Start Smart Import');
}

/**
 * Two outlined buttons with one-line labels in an open expansion panel, whose
 * content Material sets in `--mat-sys-body-large-line-height`, 1.5rem: a
 * length, so it grows with the account's font scale and not with a label's
 * own size. One at Material's own 40 px, and one as the duplicate warning
 * styles its actions (duplicate-warning.component.scss): 34 px tall, a 0.75rem
 * label and a 1em icon at 1rem.
 */
@Component({
  standalone: true,
  imports: [MatButtonModule, MatExpansionModule, MatIconModule],
  template: `
    <mat-expansion-panel [expanded]="true">
      <div class="probe-row">
        <button type="button" matButton="outlined" data-in-panel="40">Test</button>
        <button type="button" matButton="outlined" class="compact" data-in-panel="34"><mat-icon>block</mat-icon>Test</button>
      </div>
    </mat-expansion-panel>
  `,
  styles: `
    .probe-row { display: flex; gap: 8px; }
    .compact { font-size: var(--text-xs); height: 34px; }
    .compact mat-icon { font-size: var(--text-base); width: 1em; height: 1em; }
  `,
})
class PanelButtonProbeComponent {}

describe('a Material button whose label wraps', () => {
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";
  let fixture: ComponentFixture<ButtonLabelProbeComponent>;

  function pinFace(host: HTMLElement): void {
    host.style.display = 'block';
    host.style.fontFamily = FACE;
    for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
      host.style.setProperty(token, FACE);
    }
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ButtonLabelProbeComponent, PanelButtonProbeComponent],
      providers: [provideNoMotion()],
    }).compileComponents();
    fixture = TestBed.createComponent(ButtonLabelProbeComponent);
    pinFace(fixture.nativeElement as HTMLElement);
  });

  afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

  const probes = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-probe]'));
  const label = (button: HTMLElement) => button.querySelector('.mdc-button__label') as HTMLElement;

  /** Where the label's text is drawn: the union of its laid-out glyph boxes. */
  function ink(button: HTMLElement): DOMRect {
    const range = document.createRange();
    range.selectNodeContents(label(button));
    return range.getBoundingClientRect();
  }

  it('grows a button around a label wrapped in a 90 px row, in every appearance', () => {
    fixture.detectChanges();

    expect(probes().length).withContext('five appearances, bare and with an icon').toBe(10);
    for (const button of probes()) {
      const name = button.dataset['probe'];
      const box = button.getBoundingClientRect();
      const drawn = ink(button);
      expect(textLines(label(button))).withContext(`${name}: the label wraps`).toBeGreaterThan(1);
      expect(box.height).withContext(`${name}: height, px`).toBeGreaterThanOrEqual(40);
      expect(drawn.top).withContext(`${name}: ink top against the button's top edge, px`).toBeGreaterThanOrEqual(box.top);
      expect(drawn.bottom).withContext(`${name}: ink bottom against the button's bottom edge, px`).toBeLessThanOrEqual(box.bottom);
      expect(drawn.left).withContext(`${name}: ink start against the button's start edge, px`).toBeGreaterThanOrEqual(box.left);
      expect(drawn.right).withContext(`${name}: ink end against the button's end edge, px`).toBeLessThanOrEqual(box.right);
      if (name !== 'text with an icon') {
        expect(drawn.top - box.top).withContext(`${name}: room above the ink, px`).toBeGreaterThanOrEqual(4);
        expect(box.bottom - drawn.bottom).withContext(`${name}: room below the ink, px`).toBeGreaterThanOrEqual(4);
      }
    }
  });

  for (const scale of ['1', '1.3'] as const) {
    it(`keeps a one-line label's button at exactly 40 px in every appearance at scale ${scale} (pin)`, () => {
      document.documentElement.style.setProperty('--app-font-scale', scale);
      fixture.componentInstance.width.set(400);
      fixture.componentInstance.label.set('Test');
      fixture.detectChanges();

      for (const button of probes()) {
        const name = button.dataset['probe'];
        expect(textLines(label(button))).withContext(`${name}: label lines`).toBe(1);
        expect(button.getBoundingClientRect().height).withContext(`${name}: height, px`).toBe(40);
      }
    });
  }

  describe('in an expansion panel', () => {
    let panel: ComponentFixture<PanelButtonProbeComponent>;

    beforeEach(() => {
      panel = TestBed.createComponent(PanelButtonProbeComponent);
      pinFace(panel.nativeElement as HTMLElement);
    });

    for (const scale of [1.15, 1.3]) {
      it(`keeps a one-line label's outlined button at its own height at scale ${scale}`, () => {
        document.documentElement.style.setProperty('--app-font-scale', String(scale));
        panel.detectChanges();

        const root = panel.nativeElement as HTMLElement;
        const body = root.querySelector('.mat-expansion-panel-body') as HTMLElement;
        expect(parseFloat(getComputedStyle(body).lineHeight))
          .withContext("the panel body's line height, px")
          .toBeCloseTo(24 * scale, 1);
        const buttons = Array.from(root.querySelectorAll<HTMLElement>('[data-in-panel]'));
        expect(buttons.map(button => button.dataset['inPanel'])).toEqual(['40', '34']);
        for (const button of buttons) {
          const height = Number(button.dataset['inPanel']);
          expect(textLines(label(button))).withContext(`the ${height} px button: label lines`).toBe(1);
          expect(button.getBoundingClientRect().height).withContext(`the ${height} px button: height, px`).toBe(height);
        }
      });
    }
  });

  it('leaves icon buttons and FABs as Material sizes them (pin)', () => {
    fixture.detectChanges();

    const untouched = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-untouched]')
    );
    expect(untouched.map(button => button.dataset['untouched'])).toEqual(['icon button', 'FAB', 'mini FAB']);
    for (const button of untouched) {
      expect(getComputedStyle(button).minHeight).withContext(`${button.dataset['untouched']}: min-height`).toBe('auto');
    }
    expect(untouched.map(button => button.getBoundingClientRect().height)).toEqual([40, 56, 40]);
  });
});
