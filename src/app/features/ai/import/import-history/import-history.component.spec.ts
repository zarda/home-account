import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Router } from '@angular/router';
import { of, EMPTY, Subject, firstValueFrom } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { By } from '@angular/platform-browser';
import { provideAppDialogs } from '../../../../core/config/dialog.config';

import { FAILURE_SENTENCE_KEYS, ImportHistoryComponent, OWN_SENTENCE_KEYS } from './import-history.component';
import { ROW_FAILURE_KEYS, WHOLE_IMPORT_FAILURE_KEYS } from '../../../../core/utils/import-review.utils';
import { classifyReceiptFailure, provenanceOf } from '../../../../core/services/receipt-attempt.service';
import { AI_CLOUD_UNAVAILABLE, ReceiptProcessingError } from '../../../../core/utils/ai-error.utils';
import en from '../../../../../assets/i18n/en.json';
import { FitTextDirective } from '../../../../shared/directives/fit-text.directive';
import { FitTextRegistry } from '../../../../shared/directives/fit-text.registry';
import { ImportHistoryService } from '../../../../core/services/import-history.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { AnnouncerService } from '../../../../core/services/announcer.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import { DateFormatService } from '../../../../core/services/date-format.service';
import { ImportCompletion, ImportError, ImportHistory } from '../../../../models';
import { NotificationService } from '../../../../core/services/notification.service';
import { ClientShutDownError } from '../../../../core/utils/firebase-error.utils';
import { CurrencyService } from '../../../../core/services/currency.service';
import { AuthService } from '../../../../core/services/auth.service';
import {
  accessibleName,
  atExtraLarge,
  catalogTranslationStub,
  catalogTranslator,
  channels,
  closeEveryDialog,
  createLocaleFormatStub,
  createTranslationStub,
  expectGlyphSquare,
  expectIconHeld,
  expectPainted,
  headingOutline,
  holdsShownWords,
  overflowOf,
  paintedBackground,
  provideNoMotion,
  settleAnimations,
  textLines,
  tokenValue,
  withTheme,
  expectStandsAtShellEdge,
  withAppCascade,
  PALETTES,
  expectEdgeFirmInHighContrast,
  inPalette,
} from '../../../../core/services/testing';

/**
 * The real CurrencyService is root-provided and fetches rates from its
 * constructor, and the real AuthService injects Firebase `Auth` and
 * `Firestore`. Both suites below need the pair: the second one renders the
 * real template, so a missing fake fails it at construction rather than in an
 * assertion. The formatter's code-and-figure shape is what every expectation
 * here reads.
 */
const currencyStub = { formatCurrency: (amount: number, code: string) => `${code} ${amount}` };
const authStub = { currentUser: () => ({ preferences: { baseCurrency: 'TWD' } }) };

describe('ImportHistoryComponent', () => {
  let component: ImportHistoryComponent;
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let mockImportHistoryService: jasmine.SpyObj<ImportHistoryService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let mockSnackBar: jasmine.SpyObj<MatSnackBar>;
  let mockAnnouncer: jasmine.SpyObj<AnnouncerService>;
  let mockDialog: jasmine.SpyObj<MatDialog>;
  let mockRouter: jasmine.SpyObj<Router>;
  let mockLocaleFormat: jasmine.SpyObj<LocaleFormatService>;

  const mockTimestamp = {
    seconds: 1704067200,
    nanoseconds: 0,
    toDate: () => new Date(1704067200 * 1000)
  } as Timestamp;

  const mockHistory: ImportHistory[] = [
    {
      id: 'import1',
      userId: 'user1',
      importedAt: mockTimestamp,
      source: 'csv',
      fileType: 'generic_csv',
      fileName: 'transactions.csv',
      fileSize: 2048,
      transactionCount: 10,
      successCount: 10,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 5000,
      totalExpenses: 1000,
      duplicatesSkipped: 0,
      status: 'completed'
    },
    {
      id: 'import2',
      userId: 'user1',
      importedAt: mockTimestamp,
      source: 'image',
      fileType: 'receipt_image',
      fileName: 'receipt.jpg',
      fileSize: 512000,
      transactionCount: 1,
      successCount: 1,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 0,
      totalExpenses: 50,
      duplicatesSkipped: 0,
      status: 'completed',
      door: 'camera', engine: 'cloud', fellBackFrom: 'native', provider: 'gemini', durationMs: 4321,
    }
  ];

  beforeEach(async () => {
    mockImportHistoryService = jasmine.createSpyObj('ImportHistoryService', [
      'getImportHistory',
      'deleteImportHistory',
      'clearImportHistory'
    ]);
    mockImportHistoryService.getImportHistory.and.returnValue(of(mockHistory));
    mockImportHistoryService.deleteImportHistory.and.returnValue(Promise.resolve());
    mockImportHistoryService.clearImportHistory.and.returnValue(Promise.resolve());

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    mockTranslationService.t.and.callFake((key: string) => key);

    mockSnackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    mockAnnouncer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    mockDialog = jasmine.createSpyObj('MatDialog', ['open']);
    mockRouter = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });
    mockLocaleFormat = jasmine.createSpyObj('LocaleFormatService', ['formatDate', 'formatTime', 'formatFileSize']);
    mockLocaleFormat.formatDate.and.returnValue('DAY-FROM-FORMATTER');
    mockLocaleFormat.formatTime.and.returnValue('TIME-FROM-FORMATTER');

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: LocaleFormatService, useValue: mockLocaleFormat },
        { provide: ImportHistoryService, useValue: mockImportHistoryService },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: AnnouncerService, useValue: mockAnnouncer },
        { provide: MatDialog, useValue: mockDialog },
        { provide: Router, useValue: mockRouter },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(ImportHistoryComponent, {
        set: {
          template: '<div></div>',
          providers: [
        { provide: NotificationService, useValue: notifications },
            { provide: MatDialog, useValue: mockDialog },
            { provide: MatSnackBar, useValue: mockSnackBar },
            { provide: TranslationService, useValue: mockTranslationService }
          ]
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should load import history on init', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      expect(mockImportHistoryService.getImportHistory).toHaveBeenCalled();
      expect(component.importHistory().length).toBe(2);
    }));

    it('should set isLoading to false after loading', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      expect(component.isLoading()).toBeFalse();
    }));
  });

  describe('getStatusIcon', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should return check_circle for completed', () => {
      expect(component.getStatusIcon('completed')).toBe('check_circle');
    });

    it('should return warning for partial', () => {
      expect(component.getStatusIcon('partial')).toBe('warning');
    });

    it('should return error for failed', () => {
      expect(component.getStatusIcon('failed')).toBe('error');
    });

    it('should return hourglass_empty for processing', () => {
      expect(component.getStatusIcon('processing')).toBe('hourglass_empty');
    });
  });

  describe('getStatusClass', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should return status as class', () => {
      expect(component.getStatusClass('completed')).toBe('completed');
      expect(component.getStatusClass('failed')).toBe('failed');
    });
  });

  describe('getStatusLabel', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should return translated label for completed', () => {
      expect(component.getStatusLabel('completed')).toBe('import.statusCompleted');
    });

    it('should return translated label for partial', () => {
      expect(component.getStatusLabel('partial')).toBe('import.statusPartial');
    });

    it('should return translated label for failed', () => {
      expect(component.getStatusLabel('failed')).toBe('import.statusFailed');
    });

    it('should return translated label for processing', () => {
      expect(component.getStatusLabel('processing')).toBe('import.statusProcessing');
    });
  });

  describe('getFileTypeLabel', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('names each kind after what was actually processed', () => {
      expect(component.getFileTypeLabel('receipt_image')).toBe('import.kindReceipt');
      expect(component.getFileTypeLabel('screenshot')).toBe('import.kindStatement');
      expect(component.getFileTypeLabel('bank_pdf')).toBe('import.kindPdf');
      expect(component.getFileTypeLabel('backup_json')).toBe('import.kindBackup');
      expect(component.getFileTypeLabel('generic_csv')).toBe('import.kindCsv');
      expect(component.getFileTypeLabel('bank_csv')).toBe('import.kindCsv');
    });
  });

  describe('getFileTypeIcon', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('pairs each kind with its icon', () => {
      expect(component.getFileTypeIcon('receipt_image')).toBe('receipt_long');
      expect(component.getFileTypeIcon('screenshot')).toBe('photo_library');
      expect(component.getFileTypeIcon('bank_pdf')).toBe('picture_as_pdf');
      expect(component.getFileTypeIcon('backup_json')).toBe('settings_backup_restore');
      expect(component.getFileTypeIcon('generic_csv')).toBe('table_view');
    });
  });

  describe('formatDate', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should format timestamp to date string', () => {
      const formatted = component.formatDate(mockTimestamp);
      expect(formatted).toBeTruthy();
      expect(typeof formatted).toBe('string');
    });

    it('joins the formatter\'s short day and its time of day', () => {
      expect(component.formatDate(mockTimestamp)).toBe('DAY-FROM-FORMATTER TIME-FROM-FORMATTER');
      expect(mockLocaleFormat.formatDate).toHaveBeenCalledOnceWith(mockTimestamp.toDate(), 'short');
      expect(mockLocaleFormat.formatTime).toHaveBeenCalledOnceWith(mockTimestamp.toDate());
    });

    it("builds the buttons' date from the Date format's day and time, so a button names the record by the date its header shows", () => {
      const dateTime = spyOn(TestBed.inject(DateFormatService), 'formatDateTime').and.callThrough();

      expect(component.formatDate(mockTimestamp))
        .toBe(`${component.formatDay(mockTimestamp)} ${component.formatTimeOfDay(mockTimestamp)}`);
      expect(dateTime).toHaveBeenCalledOnceWith(mockTimestamp.toDate());
    });
  });

  describe('formatFileSize', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('hands the size to the locale formatter', () => {
      mockLocaleFormat.formatFileSize.and.returnValue('SIZE-FROM-FORMATTER');
      expect(component.formatFileSize(2048)).toBe('SIZE-FROM-FORMATTER');
      expect(mockLocaleFormat.formatFileSize).toHaveBeenCalledOnceWith(2048);
    });
  });

  describe('deleteHistory', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should announce the deletion when confirmed', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.deleteHistory(mockHistory[0]);
      tick();

      expect(mockImportHistoryService.deleteImportHistory).toHaveBeenCalledWith('import1');
      expect(notifications.success).toHaveBeenCalledWith('import.historyDeleted');
    }));

    it('should announce failures assertively', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockImportHistoryService.deleteImportHistory.and.returnValue(Promise.reject(new Error('fail')));

      component.deleteHistory(mockHistory[0]);
      tick();

      expect(notifications.error).toHaveBeenCalledWith('import.deleteHistoryFailed');
    }));

    it('says to reload when a shut-down client refuses the delete (#675)', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockImportHistoryService.deleteImportHistory.and.rejectWith(new ClientShutDownError());

      component.deleteHistory(mockHistory[0]);
      tick();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
    }));
  });

  describe('clearHistory', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should clear all history when confirmed', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.clearHistory();
      tick();

      expect(mockImportHistoryService.clearImportHistory).toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledWith('import.historyCleared');
    }));

    it('should not clear history when cancelled', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

      component.clearHistory();
      tick();

      expect(mockImportHistoryService.clearImportHistory).not.toHaveBeenCalled();
    }));

    it('should notify when clearing fails', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockImportHistoryService.clearImportHistory.and.returnValue(Promise.reject(new Error('fail')));

      component.clearHistory();
      tick();

      expect(notifications.error).toHaveBeenCalledWith('import.clearHistoryFailed');
    }));

    it('says to reload when a shut-down client refuses the clearing (#675)', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockImportHistoryService.clearImportHistory.and.rejectWith(new ClientShutDownError());

      component.clearHistory();
      tick();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
    }));
  });

  describe('navigation', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should navigate to settings on goBack', () => {
      component.goBack();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/settings']);
    });

    it('should navigate to import on goToImport', () => {
      component.goToImport();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/settings/import']);
    });
  });

  describe('ngOnDestroy', () => {
    it('should unsubscribe from subscription', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      expect(() => component.ngOnDestroy()).not.toThrow();
    }));
  });

  describe('attempt chips', () => {
    beforeEach(() => { fixture.detectChanges(); });

    it('labels the engine, and the pair when one fell back', () => {
      expect(component.getEngineLabel({ engine: 'cloud' })).toBe('import.engineCloud');
      expect(component.getEngineLabel({ engine: 'native' })).toBe('import.engineNative');
      expect(component.getEngineLabel({ engine: 'cloud', fellBackFrom: 'native' })).toBe('import.engineCloudAfterNative');
      expect(component.getEngineLabel({ engine: 'native', fellBackFrom: 'cloud' })).toBe('import.engineNativeAfterCloud');
    });

    it('names the provider as it brands itself, untranslated', () => {
      expect(component.getProviderLabel('gemini')).toBe('Gemini');
      expect(component.getProviderLabel('openai')).toBe('OpenAI');
      expect(component.getProviderLabel('claude')).toBe('Claude');
      expect(component.getProviderLabel('openrouter')).toBe('OpenRouter');
    });

    it('shows the duration in whole seconds', () => {
      expect(component.formatDuration(4321)).toBe('import.durationSeconds');
      expect(mockTranslationService.t).toHaveBeenCalledWith('import.durationSeconds', { seconds: 4 });
    });

    it('says a sub-second pass was fast rather than rendering it as 0 s', () => {
      expect(component.formatDuration(400)).toBe('import.durationUnderOneSecond');
      expect(mockTranslationService.t).not.toHaveBeenCalledWith('import.durationSeconds', jasmine.anything());
    });

    it('labels every failure class', () => {
      const classes = ['rate_limit', 'auth', 'network', 'quota', 'server', 'timeout',
        'no_provider', 'nothing_extracted', 'queue_write', 'unknown'] as const;
      const labels = classes.map(c => component.getFailureLabel(c));
      expect(labels).toEqual([
        'import.failureRateLimit', 'import.failureAuth', 'import.failureNetwork', 'import.failureQuota',
        'import.failureServer', 'import.failureTimeout', 'import.failureNoProvider',
        'import.failureNothingExtracted', 'import.failureQueueWrite', 'import.failureUnknown',
      ]);
    });
  });

  describe('a record\'s totals', () => {
    beforeEach(() => { fixture.detectChanges(); });

    it('renders a record written before the per-currency figures in the account\'s base', () => {
      const legacy = { ...mockHistory[0], totalIncome: 0, totalExpenses: 215 };

      expect(component.totalLines(legacy, 'income')).toEqual(['TWD 0']);
      expect(component.totalLines(legacy, 'expenses')).toEqual(['-\u2060TWD 215']);
    });

    it('renders one line per currency that has a figure, for a record that carries them', () => {
      const mixed: ImportHistory = {
        ...mockHistory[0],
        totalsByCurrency: [
          { currency: 'JPY', income: 500, expenses: 179 },
          { currency: 'USD', income: 0, expenses: 4.53 },
        ],
      };

      expect(component.totalLines(mixed, 'expenses')).toEqual(['-\u2060JPY 179', '-\u2060USD 4.53']);
      expect(component.totalLines(mixed, 'income')).toEqual(['+\u2060JPY 500']);
    });

    it('still gives a record with nothing on one side a zero line there', () => {
      const oneWay: ImportHistory = {
        ...mockHistory[0],
        totalsByCurrency: [{ currency: 'JPY', income: 0, expenses: 179 }],
      };

      expect(component.totalLines(oneWay, 'income')).toEqual(['TWD 0']);
    });

    it('renders a zero on both sides for a record with neither total', () => {
      const bare = {
        ...mockHistory[0],
        totalIncome: undefined,
        totalExpenses: undefined
      } as unknown as ImportHistory;

      expect(component.totalLines(bare, 'income')).toEqual(['TWD 0']);
      expect(component.totalLines(bare, 'expenses')).toEqual(['TWD 0']);
    });
  });
});

describe('ImportHistoryComponent transaction shortcut', () => {
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let historyService: jasmine.SpyObj<ImportHistoryService>;
  let router: jasmine.SpyObj<Router>;

  const baseRecord: ImportHistory = {
    id: 'import1',
    userId: 'user1',
    importedAt: { seconds: 1704067200, nanoseconds: 0, toDate: () => new Date(1704067200 * 1000) } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName: 'transactions.csv',
    fileSize: 2048,
    transactionCount: 3,
    successCount: 3,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 0,
    totalExpenses: 300,
    duplicatesSkipped: 0,
    status: 'completed'
  };

  function itemWith(transactionIds: string[] | undefined): ImportHistory {
    return { ...baseRecord, transactionIds };
  }

  function render(items: ImportHistory[]): void {
    historyService.getImportHistory.and.returnValue(of(items));
    fixture.detectChanges();
  }

  function actionButtons(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('mat-card-actions button'));
  }

  beforeEach(async () => {
    historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    historyService.getImportHistory.and.returnValue(of([]));
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);
    router = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: TranslationService, useValue: translation },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: router },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
  });

  it("heads the empty state one level under the page's own heading", () => {
    render([]);

    const outline = headingOutline(fixture.nativeElement);
    expect(outline).toEqual(['h1 import.history', 'h2 import.noHistory']);
  });

  it("heads each record as an h2, one level under the page's own heading", () => {
    render([itemWith(undefined), { ...itemWith(undefined), id: 'import2', fileName: 'receipt.jpg' }]);

    expect(headingOutline(fixture.nativeElement)).toEqual(['h1 import.history', 'h2 transactions.csv', 'h2 receipt.jpg']);
  });

  it('renders each record\'s day and time of day through the locale formatter', () => {
    render([itemWith(undefined)]);

    const subtitle = fixture.nativeElement.querySelector('mat-card-subtitle') as HTMLElement;
    expect(subtitle.textContent?.trim()).toBe('2024-01-01 00:00');
  });

  it('renders each record\'s file size through the locale formatter the upload area reads', () => {
    render([itemWith(undefined)]);

    const chips = Array.from(fixture.nativeElement.querySelectorAll('.chips mat-chip'))
      .map(chip => (chip as HTMLElement).textContent?.trim());
    expect(chips).toContain('2048 B');
  });

  it('shows no shortcut for a record without transaction ids', () => {
    render([itemWith(undefined)]);

    expect(actionButtons().length).toBe(1);
  });

  it('a single-transaction record gets a direct view button that navigates with the tx param', () => {
    render([itemWith(['tx-1'])]);

    const buttons = actionButtons();
    expect(buttons.length).toBe(2);
    const viewButton = buttons.find(b => b.textContent?.includes('import.viewTransaction'));
    expect(viewButton).withContext('a view-transaction button').toBeTruthy();

    viewButton!.click();

    expect(router.navigate).toHaveBeenCalledWith(['/transactions'], { queryParams: { tx: 'tx-1' } });
  });

  it('a batch record gets a menu with one entry per created transaction, each navigating with its id', () => {
    render([itemWith(['tx-1', 'tx-2', 'tx-3'])]);

    const buttons = actionButtons();
    expect(buttons.length).toBe(2);
    const trigger = buttons.find(b => b.textContent?.includes('import.viewTransactions'));
    expect(trigger).withContext('a view-transactions menu trigger').toBeTruthy();

    trigger!.click();
    fixture.detectChanges();

    const items = document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-panel button[mat-menu-item]');
    expect(items.length).toBe(3);

    items[1].click();

    expect(router.navigate).toHaveBeenCalledWith(['/transactions'], { queryParams: { tx: 'tx-2' } });
  });

  it('reads an older record\'s row error by its reason, whatever else it kept on it', () => {
    const stored = { row: 2, message: 'INVALID_TRANSACTION_AMOUNT', originalValue: 'Coffee' } as ImportError;
    render([{ ...baseRecord, status: 'partial', errorCount: 1, errors: [stored] }]);

    const lines = Array.from(fixture.nativeElement.querySelectorAll('.errors li'))
      .map(li => (li as HTMLElement).textContent?.trim());
    expect(lines).toEqual(['import.rowFailedAmount']);
  });

  /**
   * The history stamps one card per record, so its View transaction and
   * Delete name the record they act on by what its header shows: the file's
   * name and when it was imported. Two photos from an iPhone are both
   * image.jpg, so the name alone would read the same on both cards. Each
   * name holds the words its button shows (WCAG 2.5.3), read without regard
   * to case in the reader's own locale.
   */
  const recordNames = {
    en: [
      ['View transaction from image.jpg (2024-01-01 00:00)', 'Delete image.jpg (2024-01-01 00:00) from import history'],
      ['View transaction from image.jpg (2024-02-03 09:30)', 'Delete image.jpg (2024-02-03 09:30) from import history'],
    ],
    ja: [
      ['「image.jpg」（2024-01-01 00:00）の取引を表示', '「image.jpg」（2024-01-01 00:00）をインポート履歴から削除'],
      ['「image.jpg」（2024-02-03 09:30）の取引を表示', '「image.jpg」（2024-02-03 09:30）をインポート履歴から削除'],
    ],
    tc: [
      ['查看交易：「image.jpg」（2024-01-01 00:00）', '從匯入歷史刪除「image.jpg」（2024-01-01 00:00）'],
      ['查看交易：「image.jpg」（2024-02-03 09:30）', '從匯入歷史刪除「image.jpg」（2024-02-03 09:30）'],
    ],
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each record's View transaction and Delete by its file and when it came in, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(catalogTranslator(locale));
      const at = (millis: number) => ({ toDate: () => new Date(millis) }) as Timestamp;
      const records: ImportHistory[] = [
        { ...baseRecord, id: 'import1', fileName: 'image.jpg', importedAt: at(Date.UTC(2024, 0, 1)), transactionIds: ['tx-1'] },
        { ...baseRecord, id: 'import2', fileName: 'image.jpg', importedAt: at(Date.UTC(2024, 1, 3, 9, 30)), transactionIds: ['tx-2'] },
      ];
      render(records);

      const cards = Array.from(fixture.nativeElement.querySelectorAll('mat-card.history-item')) as HTMLElement[];
      expect(cards.length).withContext('one card per record').toBe(2);
      const shown = [t('import.viewTransaction'), t('common.delete')];
      const dates = ['2024-01-01 00:00', '2024-02-03 09:30'];

      cards.forEach((card, c) => {
        const buttons = Array.from(card.querySelectorAll<HTMLButtonElement>('mat-card-actions button'));
        expect(buttons.length).withContext(`card ${c}: View transaction and Delete`).toBe(2);
        const names = buttons.map(accessibleName);
        buttons.forEach((button, i) => {
          expect(button.textContent).withContext(`card ${c}'s button ${i} shows its words`).toContain(shown[i]);
          expect(names[i]).withContext(`"${names[i]}" names the file`).toContain('image.jpg');
          expect(names[i]).withContext(`"${names[i]}" says when it came in`).toContain(dates[c]);
          expect(holdsShownWords(names[i], shown[i], locale))
            .withContext(`"${names[i]}" holds "${shown[i]}" whole`)
            .toBeTrue();
        });
        expect(names).withContext(`card ${c}, pinned`).toEqual([...recordNames[locale][c]]);
        expect(names).toEqual([
          t('import.viewTransactionFrom', { name: 'image.jpg', date: dates[c] }),
          t('import.deleteFromHistory', { name: 'image.jpg', date: dates[c] }),
        ]);
      });
    });
  }

  const countedNames = {
    en: '3 images (first.jpg and others)',
    ja: '画像3枚（first.jpg ほか）',
    tc: '3 張圖片（first.jpg 等）',
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`heads a record made from several images by its count, in the catalog's words, and names its buttons by the same, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(catalogTranslator(locale));
      const at = (millis: number) => ({ toDate: () => new Date(millis) }) as Timestamp;
      render([{
        ...baseRecord, id: 'import1', source: 'image', fileType: 'receipt_image',
        fileName: 'first.jpg', imageCount: 3, importedAt: at(Date.UTC(2024, 0, 1)), transactionIds: ['tx-1'],
      }]);

      const name = t('import.imagesRecordName', { count: 3, name: 'first.jpg' });
      expect(name).withContext('pinned').toBe(countedNames[locale]);
      const card = fixture.nativeElement.querySelector('mat-card.history-item') as HTMLElement;
      expect(card.querySelector('h2')?.textContent?.trim()).toBe(name);
      const buttons = Array.from(card.querySelectorAll<HTMLButtonElement>('mat-card-actions button'));
      expect(buttons.map(accessibleName)).toEqual([
        t('import.viewTransactionFrom', { name, date: '2024-01-01 00:00' }),
        t('import.deleteFromHistory', { name, date: '2024-01-01 00:00' }),
      ]);
    });
  }

  it('heads a record stored before the count was kept by the name it was stored under, in every language', () => {
    const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
    translation.t.and.callFake(catalogTranslator('ja'));
    render([
      { ...baseRecord, id: 'import1', fileName: '3 images' },
      { ...baseRecord, id: 'import2', fileName: '2 images (a.png, ...)' },
      { ...baseRecord, id: 'import3', fileName: 'one.jpg', imageCount: 1 },
    ]);

    const heads = Array.from(fixture.nativeElement.querySelectorAll('mat-card.history-item h2') as NodeListOf<HTMLElement>)
      .map(h => h.textContent?.trim());
    expect(heads).toEqual(['3 images', '2 images (a.png, ...)', 'one.jpg']);
  });

  /**
   * A record that created several transactions opens them from a menu, and
   * its trigger shows how many. Two receipts that each made two transactions
   * would both read "View transactions (2)", so the trigger names its record
   * as its siblings do, by the file and when it came in, around the words it
   * shows.
   */
  const triggerNames = {
    en: [
      'View transactions (2) from image.jpg (2024-01-01 00:00)',
      'View transactions (2) from image.jpg (2024-02-03 09:30)',
    ],
    ja: [
      '「image.jpg」（2024-01-01 00:00）の2件の取引を表示',
      '「image.jpg」（2024-02-03 09:30）の2件の取引を表示',
    ],
    tc: [
      '查看 2 筆交易：「image.jpg」（2024-01-01 00:00）',
      '查看 2 筆交易：「image.jpg」（2024-02-03 09:30）',
    ],
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each record's View transactions menu by its file and when it came in, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(catalogTranslator(locale));
      const at = (millis: number) => ({ toDate: () => new Date(millis) }) as Timestamp;
      render([
        { ...baseRecord, id: 'import1', fileName: 'image.jpg', importedAt: at(Date.UTC(2024, 0, 1)), transactionIds: ['tx-1', 'tx-2'] },
        { ...baseRecord, id: 'import2', fileName: 'image.jpg', importedAt: at(Date.UTC(2024, 1, 3, 9, 30)), transactionIds: ['tx-3', 'tx-4'] },
      ]);

      const triggers = Array.from(
        fixture.nativeElement.querySelectorAll('mat-card.history-item mat-card-actions button[aria-haspopup]')
      ) as HTMLButtonElement[];
      expect(triggers.length).withContext('one menu trigger per record').toBe(2);
      const shown = t('import.viewTransactions', { count: 2 });
      const dates = ['2024-01-01 00:00', '2024-02-03 09:30'];

      const names = triggers.map((trigger, c) => {
        const name = accessibleName(trigger);
        expect(trigger.textContent).withContext(`card ${c}'s trigger shows its words`).toContain(shown);
        expect(name).withContext(`"${name}" names the file`).toContain('image.jpg');
        expect(name).withContext(`"${name}" says when it came in`).toContain(dates[c]);
        expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
        return name;
      });

      expect(names).withContext('pinned').toEqual([...triggerNames[locale]]);
      expect(names).toEqual(dates.map(date => t('import.viewTransactionsFrom', { count: 2, name: 'image.jpg', date })));
    });
  }
});

describe('ImportHistoryComponent overflow', () => {
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let historyService: jasmine.SpyObj<ImportHistoryService>;
  let host: HTMLElement;

  /** #451's narrowest reported width. */
  const HOST_WIDTH_PX = 343;

  const recordNamed = (fileName: string): ImportHistory => ({
    id: 'import1',
    userId: 'user1',
    importedAt: { seconds: 1704067200, nanoseconds: 0, toDate: () => new Date(1704067200 * 1000) } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName,
    fileSize: 2048,
    transactionCount: 1,
    successCount: 1,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 0,
    totalExpenses: 10,
    duplicatesSkipped: 0,
    status: 'completed'
  });

  beforeEach(async () => {
    historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: TranslationService, useValue: translation },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.width = `${HOST_WIDTH_PX}px`;
    document.body.appendChild(host);
  });

  afterEach(() => {
    host?.remove();
  });

  it('wraps a share-sheet attachment id instead of carrying the card past its own width', () => {
    historyService.getImportHistory.and.returnValue(of([recordNamed('x'.repeat(60))]));
    fixture.detectChanges();

    const card = host.querySelector('.history-item') as HTMLElement;
    const title = host.querySelector('.history-item .mat-mdc-card-title') as HTMLElement;

    expect(card.scrollWidth)
      .withContext(`card scrollWidth vs clientWidth at ${HOST_WIDTH_PX}px`)
      .toBeLessThanOrEqual(card.clientWidth + 1);
    expect(title.getBoundingClientRect().right)
      .withContext('title right edge vs card right edge')
      .toBeLessThanOrEqual(card.getBoundingClientRect().right + 1);
  });

  it('wraps an error message carrying an unbroken URL instead of carrying the card past its own width', () => {
    const longUrl = `https://${'a'.repeat(82)}`;
    const record = recordNamed('receipt.jpg');
    record.errors = [{ message: `Error fetching from ${longUrl}` }];
    historyService.getImportHistory.and.returnValue(of([record]));
    fixture.detectChanges();

    const card = host.querySelector('.history-item') as HTMLElement;
    const errorItem = host.querySelector('.errors li') as HTMLElement;

    expect(card.scrollWidth)
      .withContext(`card scrollWidth vs clientWidth at ${HOST_WIDTH_PX}px`)
      .toBeLessThanOrEqual(card.clientWidth + 1);
    expect(errorItem.getBoundingClientRect().right)
      .withContext('error li right edge vs card right edge')
      .toBeLessThanOrEqual(card.getBoundingClientRect().right + 1);
  });

  it('keeps every tile of a record with photo counters inside the card at 343px', () => {
    const face = "Verdana, 'DejaVu Sans', sans-serif";
    host.style.fontFamily = face;
    for (const token of [
      '--mat-sys-title-large-font',
      '--mat-sys-title-medium-font',
      '--mat-sys-body-large-font',
      '--mat-sys-body-medium-font',
      '--mat-sys-body-small-font',
      '--mat-sys-label-large-font',
    ]) {
      host.style.setProperty(token, face);
    }
    const record = { ...recordNamed('receipt.jpg'), duplicatesSkipped: 2, receiptsSkipped: 1, receiptsFailed: 2 };
    historyService.getImportHistory.and.returnValue(of([record]));
    fixture.detectChanges();

    const card = host.querySelector('.history-item') as HTMLElement;
    const tiles = Array.from(host.querySelectorAll('.history-item .stat')) as HTMLElement[];
    expect(tiles.length).withContext('tiles drawn').toBe(6);

    const cardRect = card.getBoundingClientRect();
    expect(card.scrollWidth)
      .withContext(`card scrollWidth vs clientWidth at ${HOST_WIDTH_PX}px`)
      .toBeLessThanOrEqual(card.clientWidth + 1);
    for (const tile of tiles) {
      const tileRect = tile.getBoundingClientRect();
      const name = tile.querySelector('.label')?.textContent?.trim();
      expect(tileRect.right).withContext(`${name} tile right edge vs card right edge`)
        .toBeLessThanOrEqual(cardRect.right + 1);
      for (const part of Array.from(tile.querySelectorAll('.label, .value')) as HTMLElement[]) {
        const rect = part.getBoundingClientRect();
        expect(rect.left).withContext(`${name} ${part.className} left edge vs its tile`)
          .toBeGreaterThanOrEqual(tileRect.left - 1);
        expect(rect.right).withContext(`${name} ${part.className} right edge vs its tile`)
          .toBeLessThanOrEqual(tileRect.right + 1);
      }
    }
  });
});

describe('ImportHistoryComponent, colours as painted', () => {
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let historyService: jasmine.SpyObj<ImportHistoryService>;

  const THEMES = ['light', 'dark'] as const;
  const STATUSES = [
    ['completed', '--color-success'],
    ['partial', '--color-warning'],
    ['failed', '--color-error'],
  ] as const;

  const record = (id: string, overrides: Partial<ImportHistory>): ImportHistory => ({
    id,
    userId: 'user1',
    importedAt: { seconds: 1704067200, nanoseconds: 0, toDate: () => new Date(1704067200 * 1000) } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName: `${id}.csv`,
    fileSize: 2048,
    transactionCount: 10,
    successCount: 10,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 5000,
    totalExpenses: 1000,
    duplicatesSkipped: 2,
    status: 'completed',
    ...overrides,
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const cards = () => Array.from(el().querySelectorAll('.history-item')) as HTMLElement[];

  beforeEach(async () => {
    historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    historyService.getImportHistory.and.returnValue(of([
      record('done', {
        status: 'completed',
        errors: [{ message: 'one' }, { message: 'two' }, { message: 'three' }, { message: 'four' }],
        receiptsSkipped: 1,
        receiptsFailed: 2,
        typesFlagged: 2,
        typesFlipped: 1,
      }),
      record('some', { status: 'partial' }),
      record('none', { status: 'failed', errorType: 'server', successCount: 0 }),
    ]));
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: TranslationService, useValue: translation },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
    el().style.backgroundColor = 'var(--surface-background)';
    fixture.detectChanges();
  });

  it('paints each status chip from its status tokens, the label at AA on the chip, in both themes', () => {
    for (const theme of THEMES) {
      withTheme(theme, () => {
        for (const [status, token] of STATUSES) {
          const chip = el().querySelector(`mat-chip.${status}`) as HTMLElement;
          expect(chip).withContext(`${theme} ${status} chip`).toBeTruthy();
          settleAnimations(document);
          expect(getComputedStyle(chip).backgroundColor)
            .withContext(`${theme} ${status} chip fill`)
            .toBe(tokenValue(`${token}-light`, 'background-color'));
          expectPainted(
            chip.querySelector('.mdc-evolution-chip__text-label'),
            `${token}-text`,
            `${theme} ${status} chip label`
          );
        }
      });
    }
  });

  it('paints each status icon in its status text token at 3:1 or better on the card, in both themes', () => {
    for (const theme of THEMES) {
      withTheme(theme, () => {
        STATUSES.forEach(([status, token], index) => {
          expectPainted(
            cards()[index].querySelector('mat-icon[mat-card-avatar]'),
            `${token}-text`,
            `${theme} ${status} icon`,
            3
          );
        });
      });
    }
  });

  it('sits each record on --surface-card behind an edge in --border-primary, its name and date in the text tokens, in both themes', () => {
    const card = cards()[0];
    for (const theme of THEMES) {
      withTheme(theme, () => {
        expect(paintedBackground(card))
          .withContext(`${theme} card`)
          .toEqual(channels(tokenValue('--surface-card', 'background-color')).rgb);
        expect(getComputedStyle(card).borderTopStyle).withContext(`${theme} the edge is drawn`).toBe('solid');
        expect(getComputedStyle(card).borderTopColor).withContext(`${theme} edge`).toBe(tokenValue('--border-primary'));
        expectPainted(card.querySelector('.mat-mdc-card-title'), '--text-primary', `${theme} name`);
        expectPainted(card.querySelector('mat-card-subtitle'), '--text-muted', `${theme} date`);
      });
    }
  });

  it("draws one edge under high contrast, the card's own border, at 3:1 on the card and 1px thick, with Material's edge left off", () => {
    const card = cards()[0];
    withAppCascade(() => {
      expectEdgeFirmInHighContrast(card, 'border-top-color', "a record's border", '--border-primary');
      for (const { name, classes } of PALETTES.filter(palette => palette.classes.includes('high-contrast'))) {
        inPalette(classes, () => {
          const material = getComputedStyle(card, '::after');
          expect(channels(material.borderTopColor).alpha)
            .withContext(`${name}: Material's own edge, which the card opts out of`)
            .toBe(0);
          expect(getComputedStyle(card).borderTopStyle).withContext(`${name}: the border's style`).toBe('solid');
        });
      }
    });
  });

  it("keeps each record's name in its own look on the h2 that carries it: Material's card title, on a plain card's line height beside its avatar, in --text-primary, breaking anywhere, in both themes", () => {
    const titles = cards().map(card => card.querySelector('.mat-mdc-card-title') as HTMLElement);
    expect(titles.length).withContext('a name on each of the three records').toBe(3);
    for (const theme of THEMES) {
      withTheme(theme, () => {
        settleAnimations(document);
        for (const title of titles) {
          const style = getComputedStyle(title);
          const at = `${theme} ${title.textContent?.trim()}`;
          expect(style.fontSize).withContext(`${at}: size`).toBe(tokenValue('--mat-sys-title-large-size', 'font-size'));
          expect(style.fontWeight).withContext(`${at}: weight`).toBe(tokenValue('--mat-sys-title-large-weight', 'font-weight'));
          withAppCascade(() => {
            expect(getComputedStyle(title).lineHeight)
              .withContext(`${at}: line height, a plain card's, where Material's rule beside an avatar gives normal`)
              .toBe(tokenValue('--mat-sys-title-large-line-height', 'line-height'));
          });
          expect(style.margin).withContext(`${at}: margin`).toBe('0px');
          expect(style.color).withContext(`${at}: colour`).toBe(tokenValue('--text-primary'));
          expect(style.overflowWrap)
            .withContext(`${at}: breaks anywhere, as a shared file's name is one unbroken run`)
            .toBe('anywhere');
        }
      });
    }
  });

  it('reads every stat at AA on its tile, each figure in its own token, in both themes', () => {
    const card = cards()[0];
    const stat = (selector: string) => card.querySelector(`.stat${selector} .value`) as HTMLElement;
    for (const theme of THEMES) {
      withTheme(theme, () => {
        expectPainted(card.querySelector('.stat .label'), '--text-muted', `${theme} label`);
        expectPainted(card.querySelector('.stat .value'), '--text-primary', `${theme} count`);
        expectPainted(stat('.income'), '--color-income-text', `${theme} income`);
        expectPainted(stat('.expense'), '--color-expense-text', `${theme} expense`);
        expectPainted(stat('.skipped'), '--color-warning-text', `${theme} skipped`);
        const photos = Array.from(card.querySelectorAll('.stat.photos .value')) as HTMLElement[];
        expect(photos.length).withContext(`${theme} photo tiles drawn`).toBe(2);
        photos.forEach((figure, index) => {
          expectPainted(figure, '--color-warning-text', `${theme} photo figure ${index + 1}`);
        });
        const types = Array.from(card.querySelectorAll('.stat.types .value')) as HTMLElement[];
        expect(types.length).withContext(`${theme} type tiles drawn`).toBe(2);
        types.forEach((figure, index) => {
          expectPainted(figure, '--text-primary', `${theme} type figure ${index + 1}`);
        });
      });
    }
  });

  it('reads the errors callout and a failure line at AA, in the error text token, in both themes', () => {
    const errors = cards()[0].querySelector('.errors') as HTMLElement;
    for (const theme of THEMES) {
      withTheme(theme, () => {
        expectPainted(errors.querySelector('.error-title'), '--color-error-text', `${theme} callout title`);
        expectPainted(errors.querySelector('li'), '--color-error-text', `${theme} callout item`);
        expectPainted(errors.querySelector('li.more'), '--text-muted', `${theme} callout overflow line`);
        expectPainted(cards()[2].querySelector('.failure-class'), '--color-error-text', `${theme} failure line`);
      });
    }
  });
});

describe('ImportHistoryComponent, error lines in the reader\'s language', () => {
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let historyService: jasmine.SpyObj<ImportHistoryService>;

  const record = (overrides: Partial<ImportHistory>): ImportHistory => ({
    id: 'import1',
    userId: 'user1',
    importedAt: { seconds: 1704067200, nanoseconds: 0, toDate: () => new Date(1704067200 * 1000) } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName: 'statement.csv',
    fileSize: 2048,
    transactionCount: 1,
    successCount: 0,
    skippedCount: 0,
    errorCount: 1,
    totalIncome: 0,
    totalExpenses: 0,
    duplicatesSkipped: 0,
    status: 'partial',
    ...overrides,
  });

  /** A row the confirm loop refused, in the shape it writes one now. */
  const rowError = (transactionId: string, overrides: Partial<ImportError> = {}): ImportError => ({
    transactionId,
    message: 'Failed to get document because the client is offline.',
    code: 'unavailable',
    originalValue: 'Coffee',
    ...overrides,
  });

  function render(items: ImportHistory[]): string[] {
    historyService.getImportHistory.and.returnValue(of(items));
    fixture.detectChanges();
    return Array.from(fixture.nativeElement.querySelectorAll('.errors li'))
      .map(li => (li as HTMLElement).textContent?.trim() ?? '');
  }

  beforeEach(async () => {
    historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
  });

  /** A failed receipt attempt's record, as the attempt service writes one. */
  const failedAttempt = (errorType: ImportHistory['errorType'], message: string): ImportHistory => record({
    source: 'image',
    fileType: 'receipt_image',
    fileName: 'receipt.jpg',
    status: 'failed',
    errorType,
    errors: [{ message }],
  });

  it('says a failed receipt attempt\'s failure in the reader\'s language, not the English it stored', () => {
    const lines = render([failedAttempt('network', 'Cloud AI is not reachable.')]);

    expect(lines).toEqual(['import.errorCloudUnavailable']);
    expect(fixture.nativeElement.textContent).not.toContain('Cloud AI is not reachable.');
  });

  it('reads a drain filed as no provider by that class and the no-provider sentence (pin)', () => {
    const { failure, diagnostics, message } = classifyReceiptFailure(
      new ReceiptProcessingError(
        { engine: 'cloud', provider: null, durationMs: 1, errorType: 'network', retryable: true },
        new Error(AI_CLOUD_UNAVAILABLE)
      ),
      { providerAbsent: true }
    );
    const lines = render([record({
      source: 'image',
      fileType: 'receipt_image',
      fileName: 'unread.jpg',
      status: 'failed',
      errors: [{ message }],
      ...provenanceOf('queue', diagnostics, failure),
    })]);

    const failureClass = fixture.nativeElement.querySelector('.failure-class') as HTMLElement | null;
    expect(failureClass?.textContent?.trim()).toBe('import.failureNoProvider');
    expect(lines).toEqual(['import.errorNoProvider']);

    const chips = Array.from(fixture.nativeElement.querySelectorAll('.chips mat-chip'))
      .map(chip => (chip as HTMLElement).textContent?.trim() ?? '');
    expect(chips.length).withContext('chips drawn').toBe(3);
    expect(chips.some(text => text.includes('import.engine'))).withContext('engine chip').toBeFalse();
    expect(chips.some(text => text.includes('import.duration'))).withContext('duration chip').toBeFalse();
  });

  it('reads a partly kept capture by its own sentence, not as a failure to try again', () => {
    const lines = render([failedAttempt('unknown', 'Only part of the capture could be stored for later.')]);

    expect(lines).toEqual(['import.errorQueueWritePartial']);
  });

  it('reads a real connection failure by its class', () => {
    const lines = render([failedAttempt(
      'network', 'Network error. Please check your internet connection and try again.')]);

    expect(lines).toEqual(['errors.network']);
  });

  it('falls back to the stored line for a row error with no message, rather than throwing', () => {
    const stored = { originalValue: 'Coffee' } as ImportError;
    const lines = render([record({ errors: [stored] })]);

    expect(lines).toEqual(['']);
  });

  it('reads a refused row by its reason rather than by the client\'s prose', () => {
    const lines = render([record({ errors: [rowError('row-1')] })]);

    expect(lines).toEqual(['import.rowFailedConnection']);
  });

  it('lists three errors and counts the rest from the catalog', () => {
    const errors = ['a', 'b', 'c', 'd', 'e'].map(id => rowError(id));
    const lines = render([record({ errorCount: 5, errors })]);

    expect(lines).toEqual([
      'import.rowFailedConnection',
      'import.rowFailedConnection',
      'import.rowFailedConnection',
      'import.moreErrors:{"others":2}',
    ]);
  });

  /** failImport's shape: no errorType, nothing naming a row. */
  const wholeImportFailure = (error: ImportError): ImportHistory =>
    record({ status: 'failed', errors: [error] });

  function cardText(): string {
    return (fixture.nativeElement.querySelector('.history-item') as HTMLElement | null)?.textContent ?? '';
  }

  it('reads a whole import the rules refused as a dropped connection, not the English it stored', () => {
    const stored = 'Missing or insufficient permissions.';
    const lines = render([wholeImportFailure({ message: stored, code: 'permission-denied' })]);

    expect(lines).toEqual(['import.wholeFailedConnection']);
    expect(cardText()).not.toContain(stored);
  });

  it('reads a whole import refused offline as a dropped connection', () => {
    const stored = 'Failed to get document because the client is offline.';
    const lines = render([wholeImportFailure({ message: stored, code: 'unavailable' })]);

    expect(lines).toEqual(['import.wholeFailedConnection']);
    expect(cardText()).not.toContain(stored);
  });

  it('reads a whole import refused with any other code as unknown, whatever its prose says', () => {
    const stored = 'Function setDoc() failed: network';
    const lines = render([wholeImportFailure({ message: stored, code: 'invalid-argument' })]);

    expect(lines).toEqual(['import.wholeFailedUnknown']);
    expect(cardText()).not.toContain(stored);
  });

  it('reads a whole import that failed with no code as unknown', () => {
    const stored = 'Import failed';
    const lines = render([wholeImportFailure({ message: stored })]);

    expect(lines).toEqual(['import.wholeFailedUnknown']);
    expect(cardText()).not.toContain(stored);
  });

  it('reads a whole-import record written before the code was kept as unknown, not as its English', () => {
    const stored = 'Missing or insufficient permissions.';
    const lines = render([wholeImportFailure({ message: stored })]);

    expect(lines).toEqual(['import.wholeFailedUnknown']);
    expect(cardText()).not.toContain(stored);
  });

  it('finds every sentence an error line can read in the English catalog', () => {
    const keys = new Set([
      ...Object.values(FAILURE_SENTENCE_KEYS),
      ...OWN_SENTENCE_KEYS.values(),
      ...Object.values(ROW_FAILURE_KEYS),
      ...Object.values(WHOLE_IMPORT_FAILURE_KEYS),
    ]);
    const missing = [...keys].filter(key => {
      const value = key === undefined ? undefined : leafValue(en, key);
      return typeof value !== 'string' || value.trim() === '';
    });

    expect(keys.size).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('still reads a record whose every row was refused by each row\'s reason (pin)', () => {
    const lines = render([record({
      status: 'failed',
      errorCount: 3,
      errors: [
        rowError('row-1'),
        rowError('row-2', { message: 'INVALID_TRANSACTION_AMOUNT' }),
        { message: 'network error', originalValue: 'Tea' },
      ],
    })]);

    expect(lines).toEqual(['import.rowFailedConnection', 'import.rowFailedAmount', 'import.rowFailedConnection']);
  });

  it('keeps a completed record\'s bare message as it was stored (pin)', () => {
    const lines = render([record({ status: 'completed', errorCount: 0, errors: [{ message: 'Import failed' }] })]);

    expect(lines).toEqual(['Import failed']);
  });

  it('shows no failure class for a whole-import record (pin)', () => {
    const lines = render([wholeImportFailure({ message: 'Import failed' })]);

    expect(lines.length).withContext('the card rendered its error line').toBe(1);
    expect(fixture.nativeElement.querySelector('.failure-class')).toBeNull();
  });

  describe('the figures of a record that was never counted', () => {
    const statsGrid = () => fixture.nativeElement.querySelector('.stats-grid') as HTMLElement | null;

    it('shows no figures for a whole-import failure, and still says why it failed', () => {
      const lines = render([wholeImportFailure({
        message: 'Missing or insufficient permissions.',
        code: 'permission-denied',
      })]);

      expect(lines).toEqual(['import.wholeFailedConnection']);
      expect(statsGrid()).withContext('the tiles').toBeNull();
      expect(fixture.nativeElement.querySelector('.stat')).withContext('a tile').toBeNull();
    });

    it('shows no figures for a record left pending, whose counts were never written', () => {
      render([record({ status: 'pending', fileName: 'pending.csv', successCount: 0, errorCount: 0 })]);

      expect(fixture.nativeElement.querySelector('.mat-mdc-card-title')?.textContent?.trim()).toBe('pending.csv');
      expect(statsGrid()).withContext('the tiles').toBeNull();
    });

    it('shows its figures for a completed record, even one that carries a bare error line (pin)', () => {
      render([record({ status: 'completed', successCount: 10, errorCount: 0, errors: [{ message: 'Import failed' }] })]);

      const tiles = Array.from((statsGrid() as HTMLElement).querySelectorAll('.stat'));
      expect(tiles.length).withContext('tiles drawn').toBeGreaterThanOrEqual(3);
      expect(tiles[0].querySelector('.value')?.textContent?.trim()).toBe('10');
    });

    it('shows its figures for a failed attempt that has a class, where nothing landed and 0 is true (pin)', () => {
      render([failedAttempt('no_provider', 'No AI provider is set.')]);

      const tiles = Array.from((statsGrid() as HTMLElement).querySelectorAll('.stat'));
      expect(tiles[0].querySelector('.value')?.textContent?.trim()).toBe('0');
    });

    it('shows its figures for a failed record whose errors name rows, since its counts were taken (pin)', () => {
      render([record({ status: 'failed', successCount: 0, errorCount: 2, errors: [rowError('row-1'), rowError('row-2')] })]);

      expect(statsGrid()).withContext('the tiles').not.toBeNull();
    });

    it('shows its figures for a failed record whose errors name a row only by its description (pin)', () => {
      render([record({ status: 'failed', successCount: 0, errorCount: 1, errors: [{ message: 'network error', originalValue: 'Tea' }] })]);

      expect(statsGrid()).withContext('the tiles').not.toBeNull();
    });

    it('shows its figures when one error among several names a row (pin)', () => {
      render([record({
        status: 'failed',
        successCount: 0,
        errorCount: 2,
        errors: [{ message: 'Import failed' }, rowError('row-1')],
      })]);

      expect(statsGrid()).withContext('the tiles').not.toBeNull();
    });

    it('shows its figures for a failed record that holds no error line at all (pin)', () => {
      render([record({ status: 'failed', successCount: 0, errorCount: 0 })]);

      expect(statsGrid()).withContext('the tiles').not.toBeNull();
    });
  });

  describe("the sign before each side's money", () => {
    const sides = () => ['income', 'expense'].map(side =>
      Array.from(fixture.nativeElement.querySelectorAll(`.stat.${side} .value`) as NodeListOf<HTMLElement>)
        .map(value => value.textContent?.trim()));

    it('writes a side with nothing on it as a bare zero, on a failed attempt where nothing landed', () => {
      render([failedAttempt('no_provider', 'No AI provider is set.')]);

      expect(sides()).toEqual([['TWD 0'], ['TWD 0']]);
    });

    it('writes no sign before a zero side beside a signed one, on a record of one currency', () => {
      render([record({ status: 'completed', totalsByCurrency: [{ currency: 'JPY', income: 0, expenses: 179 }] })]);

      expect(sides()).toEqual([['TWD 0'], ['-\u2060JPY 179']]);
    });

    it('signs each side that holds money, income with + and expenses with -, a line per currency', () => {
      render([record({
        status: 'completed',
        totalsByCurrency: [
          { currency: 'JPY', income: 500, expenses: 179 },
          { currency: 'USD', income: 0, expenses: 4.53 },
        ],
      })]);

      expect(sides()).toEqual([['+\u2060JPY 500'], ['-\u2060JPY 179', '-\u2060USD 4.53']]);
    });

    it("signs a record written before the per-currency figures by its own totals, in the account's base", () => {
      render([record({ status: 'completed', totalIncome: 12, totalExpenses: 0 })]);

      expect(sides()).toEqual([['+\u2060TWD 12'], ['TWD 0']]);
    });
  });

  describe('the counts a record carries', () => {
    /** A completed record whose counts were taken, with nothing else on it. */
    const counted = (overrides: Partial<ImportHistory> = {}): ImportHistory => record({
      status: 'completed',
      successCount: 4,
      errorCount: 0,
      ...overrides,
    });
    const tiles = () => Array.from(fixture.nativeElement.querySelectorAll('.stat')) as HTMLElement[];
    const tileLabelled = (key: string) =>
      tiles().find(tile => tile.querySelector('.label')?.textContent?.trim() === key);
    const figureOf = (tile: HTMLElement | undefined) => tile?.querySelector('.value')?.textContent?.trim();

    it('shows the photos the quota kept off, and the photos that failed to upload, each on a tile of its own', () => {
      render([counted({ receiptsSkipped: 1, receiptsFailed: 2 })]);

      const kept = tileLabelled('import.statPhotosSkipped');
      const failed = tileLabelled('import.statPhotosFailed');
      expect(kept).withContext('the tile of photos the quota kept off').toBeTruthy();
      expect(failed).withContext('the tile of photos that failed to upload').toBeTruthy();
      expect(figureOf(kept)).withContext('photos not attached').toBe('1');
      expect(figureOf(failed)).withContext('photos not uploaded').toBe('2');
      expect(kept).withContext('one tile each').not.toBe(failed);
    });

    it('labels the duplicates tile by what it counts', () => {
      render([counted({ duplicatesSkipped: 3 })]);

      const duplicates = fixture.nativeElement.querySelector('.stat.skipped') as HTMLElement | null;
      expect(duplicates?.querySelector('.label')?.textContent?.trim()).toBe('import.duplicatesSkipped');
      expect(figureOf(duplicates ?? undefined)).toBe('3');
    });

    it('draws no photo tile for a record that kept every photo (pin)', () => {
      render([
        counted({ fileName: 'whole.csv' }),
        counted({ fileName: 'zeros.csv', receiptsSkipped: 0, receiptsFailed: 0 }),
      ]);

      expect(fixture.nativeElement.querySelectorAll('.stat.income').length).withContext('grids drawn').toBe(2);
      expect(fixture.nativeElement.querySelector('.stat.photos')).withContext('a photo tile').toBeNull();
      expect(tileLabelled('import.statPhotosSkipped')).withContext('the quota tile').toBeUndefined();
      expect(tileLabelled('import.statPhotosFailed')).withContext('the upload tile').toBeUndefined();
    });

    it('draws only the tile of the counter that is there', () => {
      render([counted({ receiptsFailed: 2 })]);

      expect(figureOf(tileLabelled('import.statPhotosFailed'))).withContext('the upload tile').toBe('2');
      expect(tileLabelled('import.statPhotosSkipped')).withContext('the quota tile').toBeUndefined();
    });

    it('shows how many rows had their type flagged, and how many of those were flipped', () => {
      render([counted({ typesFlagged: 3, typesFlipped: 2 })]);

      const flagged = tileLabelled('import.statTypeFlagged');
      const flipped = tileLabelled('import.statTypeFlipped');
      expect(flagged).withContext('the tile of rows whose type was flagged').toBeTruthy();
      expect(flipped).withContext('the tile of rows whose type was changed').toBeTruthy();
      expect(figureOf(flagged)).withContext('type flagged').toBe('3');
      expect(figureOf(flipped)).withContext('type changed').toBe('2');
      expect(flagged).withContext('one tile each').not.toBe(flipped);
    });

    it('draws the flagged tile alone when every flagged row kept its side', () => {
      render([counted({ typesFlagged: 2 })]);

      expect(figureOf(tileLabelled('import.statTypeFlagged'))).withContext('the flagged tile').toBe('2');
      expect(tileLabelled('import.statTypeFlipped')).withContext('the changed tile').toBeUndefined();
    });

    it('draws no type tile for a record none of whose rows was flagged (pin)', () => {
      render([
        counted({ fileName: 'unflagged.csv' }),
        counted({ fileName: 'zeros.csv', typesFlagged: 0, typesFlipped: 0 }),
      ]);

      expect(fixture.nativeElement.querySelectorAll('.stat.income').length).withContext('grids drawn').toBe(2);
      expect(fixture.nativeElement.querySelector('.stat.types')).withContext('a type tile').toBeNull();
      expect(tileLabelled('import.statTypeFlagged')).withContext('the flagged tile').toBeUndefined();
      expect(tileLabelled('import.statTypeFlipped')).withContext('the changed tile').toBeUndefined();
    });

    /**
     * Every optional number of `ImportCompletion`, the shape the importer
     * builds and the service stores. A count added there fails this file's
     * compile until `EVERY_COUNT` lists its tile's label, and the case below
     * until the page draws it, so no count a completed record carries is
     * written and never read (ADR 0145).
     */
    type RecordCount = {
      [K in keyof ImportCompletion as undefined extends ImportCompletion[K]
        ? NonNullable<ImportCompletion[K]> extends number ? K : never
        : never]-?: string;
    };
    const EVERY_COUNT: RecordCount = {
      receiptsSkipped: 'import.statPhotosSkipped',
      receiptsFailed: 'import.statPhotosFailed',
      typesFlagged: 'import.statTypeFlagged',
      typesFlipped: 'import.statTypeFlipped',
    };

    it('draws a tile for every optional count a completed record can carry', () => {
      const counts = Object.keys(EVERY_COUNT) as (keyof RecordCount)[];
      const figures = Object.fromEntries(counts.map((count, index) => [count, index + 7])) as Record<keyof RecordCount, number>;
      render([counted(figures)]);

      expect(counts.length).withContext('counts listed').toBeGreaterThan(0);
      for (const count of counts) {
        const tile = tileLabelled(EVERY_COUNT[count]);
        expect(tile).withContext(`the tile of ${count}`).toBeTruthy();
        expect(figureOf(tile)).withContext(`the figure of ${count}`).toBe(String(figures[count]));
      }
    });
  });
});

/** The card at a 320px viewport, the narrowest screen the app is laid out for: about 288px wide, each stat box 117px. Below it the header's own minimum width, not an action or a figure, decides whether the card scrolls, and how far below it a sweep starts depends on the machine's face. */
const NARROWEST_SCREEN_CARD_PX = 288;

describe("ImportHistoryComponent, a record's actions as the card narrows at the largest text size (real template)", () => {
  let host: HTMLElement | undefined;

  const face = "Verdana, 'DejaVu Sans', sans-serif";
  /** A card this wide holds both actions on one row in any of the three languages at text size 1.3, with room to spare. */
  const WIDEST_CARD_TRIED = 2000;
  /** How many steps the sweep goes on past the first shared row, to hold the per-step checks there too. */
  const STEPS_PAST_THE_SHARED_ROW = 10;
  const STEP = 8;

  const severalTransactions: ImportHistory = {
    id: 'import1',
    userId: 'user1',
    importedAt: { toDate: () => new Date(2026, 10, 19, 11, 23) } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName: 'statement.csv',
    fileSize: 2048,
    transactionCount: 24,
    successCount: 24,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 0,
    totalExpenses: 10,
    duplicatesSkipped: 0,
    status: 'completed',
    transactionIds: Array.from({ length: 24 }, (_, index) => `tx${index}`),
  };

  beforeEach(async () => {
    const historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    historyService.getImportHistory.and.returnValue(of([severalTransactions]));

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ]
    }).compileComponents();
  });

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-font-scale');
    host?.remove();
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`holds the Delete label to one line and both actions inside the card as it narrows, moving Delete to a row of its own once the pair no longer fits, the card not scrolling sideways down to the narrowest a 320px screen gives, in ${locale}`, () => {
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
      const fixture = TestBed.createComponent(ImportHistoryComponent);
      host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-title-large-font', '--mat-sys-body-medium-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      document.body.appendChild(host);
      fixture.detectChanges();

      const card = host.querySelector('.history-item') as HTMLElement;
      const view = host.querySelector('mat-card-actions button:not(.record-delete)') as HTMLElement;
      const remove = host.querySelector('mat-card-actions .record-delete') as HTMLElement;
      expect(view).withContext('a record with several transactions has a menu trigger').not.toBeNull();

      const actions = host.querySelector('mat-card-actions') as HTMLElement;
      host.style.width = `${WIDEST_CARD_TRIED}px`;
      const widestAction = Math.max(view.getBoundingClientRect().width, remove.getBoundingClientRect().width);
      host.style.width = `${Math.ceil(widestAction)}px`;
      const padding = getComputedStyle(actions);
      const actionsRoom = actions.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight);
      const aroundTheActions = host.getBoundingClientRect().width - actionsRoom;
      const narrowest = Math.ceil(widestAction + aroundTheActions);

      const sharesARow = () => remove.getBoundingClientRect().top < view.getBoundingClientRect().bottom - 1;
      const splitLabel: number[] = [];
      const pastTheCard: number[] = [];
      const scrolls: number[] = [];
      const apartAgain: number[] = [];
      let sharedAt: number | null = null;
      for (let cardWidth = narrowest; cardWidth <= WIDEST_CARD_TRIED; cardWidth += STEP) {
        host.style.width = `${cardWidth}px`;
        const cardRight = card.getBoundingClientRect().right;
        if (textLines(remove) !== 1) splitLabel.push(cardWidth);
        if (view.getBoundingClientRect().right > cardRight + 1 || remove.getBoundingClientRect().right > cardRight + 1) {
          pastTheCard.push(cardWidth);
        }
        if (cardWidth >= NARROWEST_SCREEN_CARD_PX && card.scrollWidth > card.clientWidth + 1) scrolls.push(cardWidth);
        if (sharedAt === null) {
          if (sharesARow()) sharedAt = cardWidth;
        } else if (!sharesARow()) {
          apartAgain.push(cardWidth);
        }
        if (sharedAt !== null && cardWidth >= Math.max(sharedAt + STEPS_PAST_THE_SHARED_ROW * STEP, NARROWEST_SCREEN_CARD_PX + STEP)) break;
      }

      if (sharedAt === null) {
        fail(`the two actions never share a row, from ${narrowest}px, the narrowest card that holds the wider one alone, up to ${WIDEST_CARD_TRIED}px`);
        return;
      }
      expect(sharedAt)
        .withContext(`the first card width at which the two actions share a row, against ${narrowest}px, the narrowest that holds the wider one alone: below it they must be on different rows`)
        .toBeGreaterThan(narrowest);
      expect(apartAgain).withContext(`card widths above ${sharedAt}px, where the two actions first share a row, at which they are on different rows again`).toEqual([]);
      expect(splitLabel).withContext('card widths at which the Delete label is on more than one line').toEqual([]);
      expect(pastTheCard).withContext('card widths at which an action runs past the card').toEqual([]);
      expect(scrolls).withContext(`card widths from ${NARROWEST_SCREEN_CARD_PX}px, the narrowest a 320px screen gives, at which the card scrolls sideways`).toEqual([]);
    });
  }
});

describe("ImportHistoryComponent, a record's file-type and engine glyphs as the text size grows (real template)", () => {
  let fixture: ComponentFixture<ImportHistoryComponent>;

  const scanned: ImportHistory = {
    id: 'import1',
    userId: 'user1',
    importedAt: { toDate: () => new Date(2026, 10, 19, 11, 23) } as Timestamp,
    source: 'image',
    fileType: 'receipt_image',
    fileName: 'receipt.jpg',
    fileSize: 2048,
    transactionCount: 1,
    successCount: 1,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 0,
    totalExpenses: 10,
    duplicatesSkipped: 0,
    status: 'completed',
    engine: 'cloud',
  };

  const chips = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('mat-chip.kind-chip'));
  const glyphOf = (chip: HTMLElement) => chip.querySelector('mat-icon') as HTMLElement;
  const labelOf = (chip: HTMLElement) => chip.querySelector('.mdc-evolution-chip__text-label') as HTMLElement;

  beforeEach(async () => {
    const historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    historyService.getImportHistory.and.returnValue(of([scanned]));

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        { provide: TranslationService, useValue: catalogTranslationStub('en') },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
    fixture.detectChanges();
  });

  it('draws each in an 18px square at the default text size and 1.3 times it at Extra large, whole inside its chip and the line of its words', () => {
    expect(chips().map(chip => glyphOf(chip).textContent?.trim()))
      .withContext("a scanned receipt's file-type glyph and its engine's")
      .toEqual(['receipt_long', 'cloud']);
    const atDefault = chips().map(chip => overflowOf(chip));
    for (const chip of chips()) expectGlyphSquare(glyphOf(chip), 18, `${glyphOf(chip).textContent?.trim()}, default text size`);

    atExtraLarge(fixture);

    chips().forEach((chip, index) => {
      const name = `${glyphOf(chip).textContent?.trim()}, Extra large`;
      expectGlyphSquare(glyphOf(chip), 23.4, name);
      expectIconHeld(labelOf(chip), glyphOf(chip), `${name}, in the line of its words`);
      expectIconHeld(chip, glyphOf(chip), `${name}, in its chip`, atDefault[index]);
    });
  });

  it('sets each below the line its words stand on by two ninths of its size, 4px at the default text size and 5.2px at Extra large', () => {
    const drop = (chip: HTMLElement) => parseFloat(getComputedStyle(glyphOf(chip)).verticalAlign);
    expect(chips().length).withContext('the two kind chips').toBe(2);
    for (const chip of chips()) expect(drop(chip)).withContext('default text size, px').toBeCloseTo(-4, 1);

    atExtraLarge(fixture);

    for (const chip of chips()) expect(drop(chip)).withContext('Extra large, px').toBeCloseTo(-5.2, 1);
  });
});

describe("ImportHistoryComponent, a record's signed totals as the card narrows at the largest text size (real template)", () => {
  let host: HTMLElement | undefined;
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let historyService: jasmine.SpyObj<ImportHistoryService>;

  const face = "Verdana, 'DejaVu Sans', sans-serif";
  const FLOOR_PX = 12;
  const WIDEST_CARD_SWEPT = 1400;
  const STEP = 8;
  /** A sweep lays the card out up to 175 times and fits every figure at each, past Jasmine's default 5 s on a loaded runner. */
  const FULL_SWEEP_TIMEOUT_MS = 30000;

  const INTL = { en: 'en-US', ja: 'ja-JP', tc: 'zh-TW' } as const;

  const record: ImportHistory = {
    id: 'import1',
    userId: 'user1',
    importedAt: { toDate: () => new Date(2026, 10, 19, 11, 23) } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName: 'statement.csv',
    fileSize: 2048,
    transactionCount: 3,
    successCount: 3,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 78000,
    totalExpenses: 25200,
    totalsByCurrency: [{ currency: 'USD', income: 78000, expenses: 25200 }],
    duplicatesSkipped: 0,
    status: 'completed',
  };

  beforeEach(async () => {
    historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    historyService.getImportHistory.and.returnValue(of([record]));

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ]
    }).compileComponents();
  });

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-font-scale');
    host?.remove();
  });

  /** Renders the page in `locale` at text size 1.3, each currency formatted as `locale` writes it, and returns the card. */
  function renderIn(locale: keyof typeof INTL): HTMLElement {
    document.documentElement.style.setProperty('--app-font-scale', '1.3');
    TestBed.overrideProvider(CurrencyService, {
      useValue: {
        formatCurrency: (amount: number, currency: string) =>
          new Intl.NumberFormat(INTL[locale], { style: 'currency', currency }).format(amount),
      },
    });
    TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
    fixture = TestBed.createComponent(ImportHistoryComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.fontFamily = face;
    for (const token of ['--mat-sys-title-large-font', '--mat-sys-body-medium-font', '--mat-sys-label-large-font']) {
      host.style.setProperty(token, face);
    }
    document.body.appendChild(host);
    fixture.detectChanges();
    return host.querySelector('.history-item') as HTMLElement;
  }

  /** One fitted figure, the side it stands on and the box it must stay inside. */
  interface Figure {
    name: string;
    sign: '+' | '-';
    box: HTMLElement;
    value: HTMLElement;
  }

  /** Every fitted figure of both sides, in order: one per currency a side carries. */
  function figuresOf(card: HTMLElement): Figure[] {
    return (['income', 'expense'] as const).flatMap(side => {
      const box = card.querySelector<HTMLElement>(`.stat.${side}`)!;
      return Array.from(box.querySelectorAll<HTMLElement>('.value')).map((value, index) => ({
        name: `${side} ${index + 1}`,
        sign: side === 'income' ? ('+' as const) : ('-' as const),
        box,
        value,
      }));
    });
  }

  /**
   * Narrows the host `STEP` at a time from `WIDEST_CARD_SWEPT` and, at every
   * width where a figure is above the directive's floor, holds it to one
   * line inside its box with its sign joined to its first digit, and, down
   * to `NARROWEST_SCREEN_CARD_PX`, the card to no sideways scroll; then that
   * each figure started at the
   * stylesheet's own size and scaled down.
   */
  function holdEveryFigure(label: string, card: HTMLElement, figures: Figure[]): void {
    const sizes = figures.map(() => [] as number[]);
    const floorAt: (number | null)[] = figures.map(() => null);
    const widestOverridden: boolean[] = [];
    for (let cardWidth = WIDEST_CARD_SWEPT; cardWidth >= 2 * STEP; cardWidth -= STEP) {
      host!.style.width = `${cardWidth}px`;
      figures.forEach(({ name, sign, box, value }, index) => {
        if (floorAt[index] !== null) return;
        fit(value);
        const fontPx = parseFloat(getComputedStyle(value).fontSize);
        sizes[index].push(fontPx);
        if (sizes[index].length === 1) widestOverridden[index] = value.style.fontSize !== '';
        if (fontPx <= FLOOR_PX) {
          floorAt[index] = cardWidth;
          return;
        }

        const at = `${label} ${name} at ${cardWidth}px, ${fontPx}px type`;
        expect(textLines(value)).withContext(`${at}: one line`).toBe(1);
        const range = document.createRange();
        range.selectNodeContents(value);
        const text = range.getBoundingClientRect();
        const bounds = box.getBoundingClientRect();
        expect(text.right).withContext(`${at}: the figure ends inside its box`).toBeLessThanOrEqual(bounds.right + 1);
        expect(text.left).withContext(`${at}: the figure starts inside its box`).toBeGreaterThanOrEqual(bounds.left - 1);
        expect(value.textContent?.trim()[0]).withContext(`${at}: the sign leads the figure`).toBe(sign);
        expect(value.textContent?.trim()[1]).withContext(`${at}: the sign joined to its first digit`).toBe('\u2060');
        if (cardWidth >= NARROWEST_SCREEN_CARD_PX) {
          expect(card.scrollWidth).withContext(`${at}: the card does not scroll sideways`).toBeLessThanOrEqual(card.clientWidth + 1);
        }
      });
      if (floorAt.every(at => at !== null)) break;
    }

    figures.forEach(({ name }, index) => {
      const widest = sizes[index][0];
      const narrowest = Math.min(...sizes[index]);
      expect(widestOverridden[index]).withContext(`${label} ${name}: at the widest step the figure is the stylesheet's own size`).toBeFalse();
      expect(narrowest).withContext(`${label} ${name}: the figure scaled down as the card narrowed`).toBeLessThan(widest);
    });
  }

  /** Marks one figure for the directive and runs its pass now, as a resize would on the next frame. */
  function fit(value: HTMLElement): void {
    const directive = fixture.debugElement
      .queryAll(By.directive(FitTextDirective))
      .find(found => found.nativeElement === value)
      ?.injector.get(FitTextDirective);
    expect(directive).withContext('appFitText on the figure').toBeTruthy();
    if (!directive) return;
    const registry = TestBed.inject(FitTextRegistry);
    registry.markDirty(directive);
    registry.flush();
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`keeps each signed total on one line inside its box, its sign beside its first digit, at every width above the directive's 12px floor, the card not scrolling sideways down to the narrowest a 320px screen gives, and where a figure too long for the box at 12px can still break, in ${locale}`, () => {
      const card = renderIn(locale);
      const format = new Intl.NumberFormat(INTL[locale], { style: 'currency', currency: 'USD' });
      const figures = figuresOf(card);
      expect(figures.map(figure => figure.value.textContent?.trim()))
        .withContext('the two figures, signed and joined')
        .toEqual([`+\u2060${format.format(78000)}`, `-\u2060${format.format(25200)}`]);

      holdEveryFigure(locale, card, figures);
    }, FULL_SWEEP_TIMEOUT_MS);
  }

  it('fits each currency of a side carrying two, each on one line inside its box, the card not scrolling sideways down to the narrowest a 320px screen gives, as the card narrows', () => {
    historyService.getImportHistory.and.returnValue(of([{
      ...record,
      totalsByCurrency: [
        { currency: 'USD', income: 78000, expenses: 25200 },
        { currency: 'JPY', income: 123456789, expenses: 98765432 },
      ],
    }]));
    const card = renderIn('en');
    const figures = figuresOf(card);
    const format = (amount: number, currency: string) =>
      new Intl.NumberFormat(INTL.en, { style: 'currency', currency }).format(amount);
    expect(figures.map(figure => [figure.name, figure.value.textContent?.trim()]))
      .withContext('one fitted figure per currency on each side')
      .toEqual([
        ['income 1', `+\u2060${format(78000, 'USD')}`],
        ['income 2', `+\u2060${format(123456789, 'JPY')}`],
        ['expense 1', `-\u2060${format(25200, 'USD')}`],
        ['expense 2', `-\u2060${format(98765432, 'JPY')}`],
      ]);

    holdEveryFigure('two currencies', card, figures);
  }, FULL_SWEEP_TIMEOUT_MS);

  it("reads the two currencies of a side at one size, the size its longer line needs, when only the shorter line's pass runs", () => {
    historyService.getImportHistory.and.returnValue(of([{
      ...record,
      totalsByCurrency: [
        { currency: 'USD', income: 12, expenses: 9 },
        { currency: 'JPY', income: 123456789, expenses: 98765432 },
      ],
    }]));
    const card = renderIn('en');
    const figures = figuresOf(card);
    let shrunkAt: number | null = null;

    for (let cardWidth = WIDEST_CARD_SWEPT; cardWidth >= NARROWEST_SCREEN_CARD_PX; cardWidth -= STEP) {
      host!.style.width = `${cardWidth}px`;
      for (const side of ['income', 'expense'] as const) {
        const [short, long] = figures.filter(figure => figure.name.startsWith(side)).map(figure => figure.value);
        fit(short);
        const sizes = [short, long].map(value => parseFloat(getComputedStyle(value).fontSize));
        expect(sizes[0]).withContext(`${side} at ${cardWidth}px: the short line at the long line's size`).toBe(sizes[1]);
        if (long.style.fontSize && sizes[1] > FLOOR_PX) shrunkAt ??= cardWidth;
      }
    }

    expect(shrunkAt).withContext('a width where the long line was fitted above the floor, and the short one with it').not.toBeNull();
  }, FULL_SWEEP_TIMEOUT_MS);
});

describe("ImportHistoryComponent, a record's time of day in its header at a phone's width (real template)", () => {
  let historyService: jasmine.SpyObj<ImportHistoryService>;
  let host: HTMLElement | undefined;

  const face = "Verdana, 'DejaVu Sans', sans-serif";
  const importedAt = new Date(2026, 10, 19, 11, 23);

  /**
   * The card's width on a wide phone, 430 less the shell's 16px gutters (the
   * page pads nothing, so the host is the card), and the narrowest the sweep
   * goes: 32px under a 320px phone's card, so the header still wraps within
   * the sweep and the case reads where it would break.
   */
  const NARROWEST_CARD_SWEPT = 256;
  const CARD_ON_A_430_PHONE = 398;

  const record: ImportHistory = {
    id: 'import1',
    userId: 'user1',
    importedAt: { toDate: () => importedAt } as Timestamp,
    source: 'image',
    fileType: 'receipt_image',
    fileName: 'IMG_2041.jpg',
    fileSize: 2048,
    transactionCount: 1,
    successCount: 1,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 0,
    totalExpenses: 10,
    duplicatesSkipped: 0,
    status: 'completed',
  };

  /** The lines the words `words` of `element`'s text are laid out on, wherever its text nodes split. */
  function linesOf(element: Element, words: string): number {
    const nodes: Text[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
    const whole = nodes.map(node => node.data).join('');
    const start = whole.indexOf(words);
    expect(start).withContext(`"${whole}" holds "${words}"`).toBeGreaterThanOrEqual(0);
    const at = (offset: number): [Text, number] => {
      let passed = 0;
      for (const node of nodes) {
        if (offset <= passed + node.data.length) return [node, offset - passed];
        passed += node.data.length;
      }
      return [nodes[nodes.length - 1], nodes[nodes.length - 1].data.length];
    };
    const range = document.createRange();
    range.setStart(...at(start));
    range.setEnd(...at(start + words.length));
    const tops = new Set<number>();
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width > 0) tops.add(Math.round(rect.top));
    }
    return tops.size;
  }

  beforeEach(async () => {
    historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    historyService.getImportHistory.and.returnValue(of([record]));

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ]
    }).compileComponents();
  });

  afterEach(() => {
    host?.remove();
  });

  it('stands at the shell\'s left edge, pads nothing inline and caps its width at 800px', () => {
    const fixture = TestBed.createComponent(ImportHistoryComponent);
    expectStandsAtShellEdge(fixture, '.import-history', '800px');
  });

  it('keeps the time of day and its AM or PM on one line at every card width from a 320px phone to a 430px one, in en', () => {
    const fixture = TestBed.createComponent(ImportHistoryComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.fontFamily = face;
    for (const token of ['--mat-sys-title-large-font', '--mat-sys-body-medium-font', '--mat-sys-title-small-font']) {
      host.style.setProperty(token, face);
    }
    document.body.appendChild(host);
    fixture.detectChanges();

    const time = TestBed.inject(LocaleFormatService).formatTime(importedAt);
    expect(time).withContext('en writes its period after the time').toMatch(/^11:23\sAM$/);
    const subtitle = host.querySelector('mat-card-subtitle') as HTMLElement;
    const card = host.querySelector('.history-item') as HTMLElement;
    const wrapped: number[] = [];
    const broken: number[] = [];
    const overflowing: number[] = [];
    for (let cardWidth = NARROWEST_CARD_SWEPT; cardWidth <= CARD_ON_A_430_PHONE; cardWidth += 2) {
      host.style.width = `${cardWidth}px`;
      expect(card.getBoundingClientRect().width).withContext('the card takes the width set').toBeCloseTo(cardWidth, 0);
      if (textLines(subtitle) > 1) wrapped.push(cardWidth);
      if (linesOf(subtitle, time) > 1) broken.push(cardWidth);
      if (subtitle.getBoundingClientRect().right > card.getBoundingClientRect().right + 1) overflowing.push(cardWidth);
    }

    expect(wrapped.length).withContext('the header wraps somewhere in the sweep, so the case reads a break').toBeGreaterThan(0);
    expect(broken).withContext('card widths at which the time breaks before its period').toEqual([]);
    expect(overflowing).withContext('card widths at which the header runs past its card').toEqual([]);
  });

  it('keeps the time of day on one line beside the longer MM/DD/YYYY day, from a 320px phone to a 430px one, in en', () => {
    TestBed.overrideProvider(AuthService, {
      useValue: { currentUser: () => ({ preferences: { baseCurrency: 'TWD', dateFormat: 'MM/DD/YYYY' } }) },
    });
    const fixture = TestBed.createComponent(ImportHistoryComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.fontFamily = face;
    for (const token of ['--mat-sys-title-large-font', '--mat-sys-body-medium-font', '--mat-sys-title-small-font']) {
      host.style.setProperty(token, face);
    }
    document.body.appendChild(host);
    fixture.detectChanges();

    const time = TestBed.inject(LocaleFormatService).formatTime(importedAt);
    const subtitle = host.querySelector('mat-card-subtitle') as HTMLElement;
    expect(subtitle.textContent?.replace(/\s+/g, ' ').trim()).toBe(`11/19/2026 ${time}`.replace(/\s+/g, ' '));
    const card = host.querySelector('.history-item') as HTMLElement;
    const wrapped: number[] = [];
    const broken: number[] = [];
    const overflowing: number[] = [];
    for (let cardWidth = NARROWEST_CARD_SWEPT; cardWidth <= CARD_ON_A_430_PHONE; cardWidth += 2) {
      host.style.width = `${cardWidth}px`;
      if (textLines(subtitle) > 1) wrapped.push(cardWidth);
      if (linesOf(subtitle, time) > 1) broken.push(cardWidth);
      if (subtitle.getBoundingClientRect().right > card.getBoundingClientRect().right + 1) overflowing.push(cardWidth);
    }

    expect(wrapped.length).withContext('the header wraps somewhere in the sweep, so the case reads a break').toBeGreaterThan(0);
    expect(broken).withContext('card widths at which the time breaks before its period').toEqual([]);
    expect(overflowing).withContext('card widths at which the header runs past its card').toEqual([]);
  });
});

describe("ImportHistoryComponent, a record's day in the account's Date format (real template)", () => {
  const importedAt = new Date(2026, 2, 4, 11, 23);
  const record = (id: string, transactionIds: string[]): ImportHistory => ({
    id,
    userId: 'user1',
    importedAt: { toDate: () => importedAt } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName: `${id}.csv`,
    fileSize: 2048,
    transactionCount: transactionIds.length,
    successCount: transactionIds.length,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 0,
    totalExpenses: 10,
    duplicatesSkipped: 0,
    status: 'completed',
    transactionIds,
  });

  let fixture: ComponentFixture<ImportHistoryComponent>;

  beforeEach(async () => {
    const historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    historyService.getImportHistory.and.returnValue(of([record('one', ['t1']), record('many', ['t1', 't2'])]));

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: TranslationService, useValue: { ...createTranslationStub(), getIntlLocale: () => 'en-US' } },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ preferences: { baseCurrency: 'TWD', dateFormat: 'MM/DD/YYYY' } }) },
        },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
    fixture.detectChanges();
  });

  it("writes a record's day in the stored pattern and its time in the language's", () => {
    const time = TestBed.inject(LocaleFormatService).formatTime(importedAt);
    const stamp = { toDate: () => importedAt } as Timestamp;
    const subtitle = (fixture.nativeElement as HTMLElement).querySelector('mat-card-subtitle');

    expect(fixture.componentInstance.formatDay(stamp)).toBe('03/04/2026');
    expect(fixture.componentInstance.formatTimeOfDay(stamp)).toBe(time);
    expect(subtitle?.textContent?.replace(/\s+/g, ' ').trim()).toBe(`03/04/2026 ${time}`.replace(/\s+/g, ' '));
  });

  it('names its three buttons by that day and that time', () => {
    const when = `03/04/2026 ${TestBed.inject(LocaleFormatService).formatTime(importedAt)}`;
    const keys = ['import.viewTransactionFrom', 'import.viewTransactionsFrom', 'import.deleteFromHistory'];
    const labels = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[aria-label]'))
      .map(node => node.getAttribute('aria-label') ?? '')
      .filter(label => keys.some(key => label.startsWith(`${key}:`)));

    expect(fixture.componentInstance.formatDate({ toDate: () => importedAt } as Timestamp)).toBe(when);
    expect(keys.every(key => labels.some(label => label.startsWith(`${key}:`))))
      .withContext(`each of the three buttons is on the page: ${labels.join(' | ')}`)
      .toBeTrue();
    for (const label of labels) {
      expect(label).toContain(`"date":${JSON.stringify(when)}`);
    }
  });
});

describe("ImportHistoryComponent, the count tile's label over its figure in each catalog's words (real template)", () => {
  let historyService: jasmine.SpyObj<ImportHistoryService>;

  const counted = (id: string, successCount: number): ImportHistory => ({
    id,
    userId: 'user1',
    importedAt: { toDate: () => new Date(2026, 10, 19, 11, 23) } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName: `${id}.csv`,
    fileSize: 2048,
    transactionCount: successCount,
    successCount,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 0,
    totalExpenses: 10,
    duplicatesSkipped: 0,
    status: 'completed',
  });

  const labelsOverFigures = {
    en: [['Transaction', '1'], ['Transactions', '24']],
    ja: [['取引件数', '1'], ['取引件数', '24']],
    tc: [['交易筆數', '1'], ['交易筆數', '24']],
  } as const;

  beforeEach(async () => {
    historyService = jasmine.createSpyObj('ImportHistoryService', ['getImportHistory']);
    historyService.getImportHistory.and.returnValue(of([counted('one', 1), counted('many', 24)]));

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        { provide: ImportHistoryService, useValue: historyService },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideNoMotion()
      ]
    }).compileComponents();
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`labels each record's count with words that read alone above its figure, no counter left waiting for a number, in ${locale}`, () => {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
      const fixture = TestBed.createComponent(ImportHistoryComponent);
      fixture.detectChanges();

      const tiles = Array.from(fixture.nativeElement.querySelectorAll('.stats-grid > .stat:first-child')) as HTMLElement[];
      const read = tiles.map(tile => [
        tile.querySelector('.label')?.textContent?.trim() ?? '',
        tile.querySelector('.value')?.textContent?.trim() ?? '',
      ]);

      expect(read.length).withContext('one count tile per record').toBe(2);
      for (const [label] of read) {
        expect(label).withContext(`"${label}" opens on a counter, which reads only after a number`).not.toMatch(/^[件筆]/);
      }
      expect(read).withContext('pinned').toEqual(labelsOverFigures[locale].map(pair => [...pair]));
    });
  }

  const unstoredLabels = { en: 'Transactions', ja: '取引件数', tc: '交易筆數' } as const;

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`labels the count of a record that stored no count in words, never its catalog key, in ${locale}`, () => {
      const unstored: Partial<ImportHistory> = counted('unstored', 3);
      delete unstored.successCount;
      historyService.getImportHistory.and.returnValue(of([unstored as ImportHistory]));
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
      const fixture = TestBed.createComponent(ImportHistoryComponent);
      fixture.detectChanges();

      const tile = fixture.nativeElement.querySelector('.stats-grid > .stat:first-child') as HTMLElement | null;
      expect(tile).withContext('the record still shows its figures').not.toBeNull();
      expect(tile?.querySelector('.label')?.textContent?.trim())
        .withContext('a record the rules let through without successCount, as a restore or an outside write can leave it')
        .toBe(unstoredLabels[locale]);
    });
  }
});

describe("ImportHistoryComponent, focus after a record's Delete, confirmed in the app's own confirm, takes its card and the Delete focus went back to off the list (real template)", () => {
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let records: Subject<ImportHistory[]>;
  let deleteRecord: jasmine.Spy;

  /** A completed import of the file `fileName`. */
  function imported(id: string, fileName: string): ImportHistory {
    return {
      id,
      userId: 'user1',
      importedAt: { toDate: () => new Date(2026, 10, 19, 11, 23) } as Timestamp,
      source: 'csv',
      fileType: 'generic_csv',
      fileName,
      fileSize: 2048,
      transactionCount: 2,
      successCount: 2,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 0,
      totalExpenses: 10,
      duplicatesSkipped: 0,
      status: 'completed',
    };
  }

  const march = imported('import1', 'march.csv');
  const receipt = imported('import2', 'receipt-one.png');
  const april = imported('import3', 'april.csv');

  const el = () => fixture.nativeElement as HTMLElement;

  /** The page with these records listed. */
  function render(list: ImportHistory[]): void {
    fixture = TestBed.createComponent(ImportHistoryComponent);
    fixture.detectChanges();
    answer(list);
  }

  /** The records' listener answers with `list`, as Firestore's does at once for a delete made here. */
  function answer(list: ImportHistory[]): void {
    records.next(list);
    fixture.detectChanges();
    TestBed.tick();
  }

  /** The Delete of the card of the file `fileName`, by the words it shows. */
  function deleteOf(fileName: string): HTMLElement {
    const card = Array.from(el().querySelectorAll<HTMLElement>('.history-item'))
      .find(each => each.querySelector('[mat-card-title]')?.textContent?.trim() === fileName);
    expect(card).withContext(`the card of ${fileName}`).toBeDefined();
    const button = Array.from(card!.querySelectorAll<HTMLElement>('mat-card-actions button'))
      .find(each => each.textContent?.includes('common.delete'));
    expect(button).withContext(`the Delete of ${fileName}`).toBeDefined();
    return button!;
  }

  /**
   * Presses the Delete of the card of the file `fileName` and then the
   * confirm's Delete. A synthetic click moves no focus, so the Delete is
   * focused first, as a press focuses it; the confirm gives focus back to
   * it while its card is still listed.
   */
  async function confirmDeleteOf(fileName: string, id: string): Promise<void> {
    const dialog = TestBed.inject(MatDialog);
    const button = deleteOf(fileName);
    button.focus();
    button.click();
    fixture.detectChanges();
    TestBed.tick();
    const ref = dialog.openDialogs[dialog.openDialogs.length - 1];
    expect(ref).withContext('the confirm').toBeDefined();
    await firstValueFrom(ref.afterOpened());
    expect(document.getElementById(ref.id)?.contains(document.activeElement))
      .withContext('focus, in the confirm')
      .toBeTrue();
    const closed = firstValueFrom(ref.afterClosed());
    document.getElementById(ref.id)!.querySelectorAll<HTMLElement>('mat-dialog-actions button')[1].click();
    TestBed.tick();
    expect(await closed).withContext('the delete, confirmed').toBeTrue();
    fixture.detectChanges();
    TestBed.tick();

    expect(deleteRecord).toHaveBeenCalledOnceWith(id);
    expect(document.activeElement)
      .withContext("focus, back on the card's Delete while its card is listed")
      .toBe(button);
  }

  beforeEach(async () => {
    records = new Subject<ImportHistory[]>();
    deleteRecord = jasmine.createSpy('deleteImportHistory').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        {
          provide: ImportHistoryService,
          useValue: { getImportHistory: () => records.asObservable(), deleteImportHistory: deleteRecord },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideAppDialogs(),
        provideNoMotion()
      ]
    }).compileComponents();
  });

  afterEach(closeEveryDialog);

  it('hands focus to the Delete of the card now in its place', async () => {
    render([march, receipt, april]);

    await confirmDeleteOf('receipt-one.png', 'import2');
    answer([march, april]);

    expect(document.activeElement).withContext("the Delete of april.csv's card").toBe(deleteOf('april.csv'));
  });

  it('hands focus to the Delete of the card before it when the last card goes', async () => {
    render([march, receipt, april]);

    await confirmDeleteOf('april.csv', 'import3');
    answer([march, receipt]);

    expect(document.activeElement).withContext("the Delete of receipt-one.png's card").toBe(deleteOf('receipt-one.png'));
  });

  it("hands focus to the empty state's Start import when the only card goes", async () => {
    render([receipt]);

    await confirmDeleteOf('receipt-one.png', 'import2');
    answer([]);

    const start = el().querySelector<HTMLElement>('app-empty-state button');
    expect(start?.textContent).withContext("the empty state's button").toContain('import.startImport');
    expect(document.activeElement).withContext("the empty state's Start import").toBe(start);
  });

  it('leaves focus the reader has moved on before the card goes where they put it', async () => {
    render([march, receipt, april]);

    await confirmDeleteOf('receipt-one.png', 'import2');
    const back = el().querySelector<HTMLElement>('[header-leading]')!;
    back.focus();
    answer([march, april]);

    expect(document.activeElement).withContext('Back, where the reader put focus').toBe(back);
  });
});

describe('ImportHistoryComponent, focus after Clear history, confirmed in the app\'s own confirm, takes the list and the button focus went back to (real template)', () => {
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let records: Subject<ImportHistory[]>;
  let clearImportHistory: jasmine.Spy;

  const entry: ImportHistory = {
    id: 'import1',
    userId: 'user1',
    importedAt: { toDate: () => new Date(2026, 10, 19, 11, 23) } as Timestamp,
    source: 'csv',
    fileType: 'generic_csv',
    fileName: 'march.csv',
    fileSize: 2048,
    transactionCount: 2,
    successCount: 2,
    skippedCount: 0,
    errorCount: 0,
    totalIncome: 0,
    totalExpenses: 10,
    duplicatesSkipped: 0,
    status: 'completed',
  };

  const el = () => fixture.nativeElement as HTMLElement;

  function clearButton(): HTMLElement {
    return Array.from(el().querySelectorAll<HTMLElement>('button'))
      .find(each => each.textContent?.includes('import.clearHistory'))!;
  }

  function answer(list: ImportHistory[]): void {
    records.next(list);
    fixture.detectChanges();
    TestBed.tick();
  }

  async function press(confirmIndex: number): Promise<void> {
    const dialog = TestBed.inject(MatDialog);
    const trigger = clearButton();
    trigger.focus();
    trigger.click();
    fixture.detectChanges();
    TestBed.tick();
    const ref = dialog.openDialogs[dialog.openDialogs.length - 1];
    await firstValueFrom(ref.afterOpened());
    const closed = firstValueFrom(ref.afterClosed());
    document.getElementById(ref.id)!.querySelectorAll<HTMLElement>('mat-dialog-actions button')[confirmIndex].click();
    TestBed.tick();
    await closed;
    await fixture.whenStable();
    fixture.detectChanges();
    TestBed.tick();
  }

  beforeEach(async () => {
    records = new Subject<ImportHistory[]>();
    clearImportHistory = jasmine.createSpy('clearImportHistory').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        {
          provide: ImportHistoryService,
          useValue: { getImportHistory: () => records.asObservable(), clearImportHistory },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CurrencyService, useValue: currencyStub },
        { provide: AuthService, useValue: authStub },
        provideAppDialogs(),
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
    fixture.detectChanges();
    answer([entry]);
  });

  afterEach(closeEveryDialog);

  it("hands focus to the empty state's Start import once the list has emptied", async () => {
    await press(1);
    expect(clearImportHistory).toHaveBeenCalledTimes(1);

    answer([]);

    const start = el().querySelector<HTMLElement>('app-empty-state button');
    expect(start?.textContent).toContain('import.startImport');
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(start);
  });

  it('moves nothing when the clear fails', async () => {
    clearImportHistory.and.rejectWith(new Error('fail'));
    const button = clearButton();

    await press(1);

    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(button);
  });

  it('moves nothing when the confirm is cancelled', async () => {
    const button = clearButton();

    await press(0);

    expect(clearImportHistory).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(button);
  });
});

/** A dotted catalog key's value in one catalog tree, or undefined. */
function leafValue(tree: object, key: string): unknown {
  return key.split('.').reduce<unknown>((node, segment) => {
    return node !== null && typeof node === 'object'
      ? (node as Record<string, unknown>)[segment]
      : undefined;
  }, tree);
}
